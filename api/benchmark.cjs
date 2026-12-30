'use strict';
// Reproducible localhost-only benchmark. Never uses customer recordings, keys, or services.
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {spawn}=require('node:child_process'),{performance}=require('node:perf_hooks');
const speech='Let us meet tomorrow morning.';
const defaults={warmRuns:3,monthlyInr:null,utilization:null};
const help='Usage: node api/benchmark.cjs [--warm-runs 1..10] [--monthly-inr AMOUNT --utilization FRACTION]\\nRun on Linux with Node 24, locally installed FFmpeg/libflite and pinned model assets.\\nReports JSON; no external traffic or customer data. --utilization is effective STT worker utilization (0 < u <= 1), not CPU percentage.';
function parseArgs(args){
 const options={...defaults};let helpRequested=false;
 for(let i=0;i<args.length;i++){
  const arg=args[i];
  if(arg==='--help'||arg==='-h'){helpRequested=true;continue;}
  if(!['--warm-runs','--monthly-inr','--utilization'].includes(arg))throw Error('Unknown option: '+arg);
  const raw=args[++i],n=Number(raw);
  if(raw===undefined||!raw.trim()||!Number.isFinite(n))throw Error('Invalid value for '+arg);
  if(arg==='--warm-runs'){if(!Number.isInteger(n)||n<1||n>10)throw Error('Warm runs must be an integer from 1 to 10');options.warmRuns=n;}
  if(arg==='--monthly-inr'){if(n<0)throw Error('Monthly INR must be nonnegative');options.monthlyInr=n;}
  if(arg==='--utilization'){if(n<=0||n>1)throw Error('Utilization must be above 0 and at most 1');options.utilization=n;}
 }
 if(!helpRequested&&(options.monthlyInr===null)!==(options.utilization===null))throw Error('Provide --monthly-inr and --utilization together');
 return {...options,helpRequested};
}
const round=(n,d=3)=>Number(n.toFixed(d));
function capacity(monthlyInr,utilization,rtf){
 if(!Number.isFinite(monthlyInr)||monthlyInr<0||!Number.isFinite(utilization)||utilization<=0||utilization>1||!Number.isFinite(rtf)||rtf<=0)throw Error('Invalid capacity assumptions');
 const minutes=30*24*60*utilization/rtf;
 return {inputMonthlyInr:monthlyInr,inputUtilization:utilization,monthDays:30,warmMeanRealTimeFactor:round(rtf,6),estimatedAudioMinutes:round(minutes,2),estimatedFixedInrPerAudioMinute:round(monthlyInr/minutes,4),scope:'Hypothetical single STT worker only; excludes TTS, retries, idle beyond input utilization, bandwidth, taxes, payments, engineering, support and bottlenecks. Not a hosting quote or SLA.'};
}
function mean(xs){assert(xs.length);return xs.reduce((a,b)=>a+b,0)/xs.length;}
function parseWav(buffer){
 if(buffer.length<46||buffer.toString('ascii',0,4)!=='RIFF'||buffer.readUInt32LE(4)!==buffer.length-8||
 buffer.toString('ascii',8,16)!=='WAVEfmt '||buffer.readUInt32LE(16)!==16||buffer.readUInt16LE(20)!==1||
 buffer.readUInt16LE(22)!==1||buffer.readUInt32LE(24)!==16000||buffer.readUInt32LE(28)!==32000||
 buffer.readUInt16LE(32)!==2||buffer.readUInt16LE(34)!==16||buffer.toString('ascii',36,40)!=='data'||
 buffer.readUInt32LE(40)!==buffer.length-44||(buffer.length-44)%2)throw Error('Unexpected synthetic WAV format');
 return buffer.subarray(44);
}
function normalize(text){return text.toLowerCase().replace(/[^a-z0-9 ]/g,'').replace(/\s+/g,' ').trim();}
function serviceMemory(pid){
 try{
  const status=fs.readFileSync('/proc/'+pid+'/status','utf8'),field=name=>{const m=new RegExp('^'+name+':\\s+(\\d+)\\s+kB','m').exec(status);return m?round(Number(m[1])/1024,2):null;};
  return {rssMiB:field('VmRSS'),peakRssMiB:field('VmHWM'),note:'Linux service process RSS; includes worker thread but excludes transient FFmpeg child process.'};
 }catch{return null;}
}
async function benchmark(options){
 const base=fs.mkdtempSync(path.join(os.tmpdir(),'boltz-api-benchmark-'));
 let proc,exited;
 try{
  // platform reads this path on require; use isolated, private data and a high-entropy ephemeral key.
  process.env.BOLTZ_API_DATA=base;
  const p=require('./platform.cjs'),db=p.open();
  let key;
  try{key=p.create(db,'developer');}finally{db.close();}
  proc=spawn(process.execPath,[path.join(__dirname,'server.cjs')],{env:{...process.env,PORT:'0'},stdio:['ignore','pipe','pipe']});
  const child=proc;
  exited=new Promise(resolve=>child.once('close',resolve));
  let startupLog='',stderr='';
  child.stderr.on('data',data=>{stderr=(stderr+data.toString()).slice(-4096);});
  const port=await new Promise((resolve,reject)=>{
   const timer=setTimeout(()=>{cleanup();reject(Error('Local API startup timeout'));},10000);
   function cleanup(){clearTimeout(timer);child.off('error',error);child.off('exit',exit);child.stdout.off('data',data);}
   function error(err){cleanup();reject(err);}
   function exit(code){cleanup();reject(Error('Local API exited before startup ('+code+'): '+stderr));}
   function data(chunk){startupLog=(startupLog+chunk.toString()).slice(-4096);const m=/Boltz API listening on (\d+)/.exec(startupLog);if(m){cleanup();resolve(Number(m[1]));}}
   child.once('error',error);child.once('exit',exit);child.stdout.on('data',data);
  });
  const url='http://127.0.0.1:'+port;
  async function request(route,init={},binary=false){
   const start=performance.now();
   const response=await fetch(url+route,{...init,redirect:'error',signal:AbortSignal.timeout(55000),headers:{Authorization:'Bearer '+key.key,...init.headers}});
   if(!response.ok)throw Error(route+' returned HTTP '+response.status);
   const payload=binary?Buffer.from(await response.arrayBuffer()):await response.json();
   return {payload,ms:performance.now()-start};
  }
  const ttsReq={method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({text:speech})};
  const tts=[];
  for(let i=0;i<=options.warmRuns;i++){
   const result=await request('/v1/speech',ttsReq,true),pcm=parseWav(result.payload);
   tts.push({ms:result.ms,audioSeconds:pcm.length/32000,pcm});
  }
  // First STT call is cold model load, but the worker is already started by TTS.
  const pcm=tts[0].pcm,seconds=pcm.length/32000,stt=[];
  if(seconds<=0||seconds>15)throw Error('Synthetic fixture exceeds STT duration limit');
  for(let i=0;i<=options.warmRuns;i++){
   const result=await request('/v1/transcribe?language=en',{method:'POST',headers:{'Content-Type':'application/octet-stream'},body:pcm});
   const {text,language,audioSeconds}=result.payload;
   assert.equal(language,'en');assert.equal(audioSeconds,seconds);assert.equal(typeof text,'string');assert(text.trim(),'Synthetic transcript is empty');
   stt.push({ms:result.ms,rtf:result.ms/1000/seconds,text,fixtureMatches:normalize(text)===normalize(speech)});
  }
  const {payload:usage}=await request('/v1/usage');
  const expected={sttSeconds:Math.ceil(seconds)*stt.length,ttsChars:speech.length*tts.length};
  assert.deepEqual(usage.used,expected,'Persisted HTTP usage did not match synthetic requests');
  const warm=stt.slice(1),warmRtf=mean(warm.map(x=>x.rtf)),record=x=>({elapsedMs:round(x.ms),realTimeFactor:round(x.rtf),fixtureMatches:x.fixtureMatches,syntheticTranscript:x.text});
  const report={
   scope:'Local HTTP integration measurement, generated English synthetic sentence only; not broad accuracy, production scale, streaming or hosted SLA.',
   runtime:{node:process.version,platform:process.platform,arch:process.arch,availableLogicalCpus:os.availableParallelism(),service:serviceMemory(child.pid)},
   fixture:{text:speech,language:'en',audioSeconds:round(seconds,6),format:'16000 Hz mono signed PCM16LE'},
   tts:{firstWorkerCallMs:round(tts[0].ms),warmRunsMs:tts.slice(1).map(x=>round(x.ms)),warmMeanMs:round(mean(tts.slice(1).map(x=>x.ms))),note:'HTTP response fully read; synthetic Flite English, first run starts the worker.'},
   stt:{coldModel:record(stt[0]),warmRuns:warm.map(record),warmMeanMs:round(mean(warm.map(x=>x.ms))),warmMeanRealTimeFactor:round(warmRtf,6),note:'HTTP response fully read; first STT loads the English model. RTF < 1 is faster than audio playback; tiny synthetic fixture match is not WER.'},
   usage:{verified:true,expected,observed:usage.used},
   capacity:options.monthlyInr===null?null:capacity(options.monthlyInr,options.utilization,warmRtf)
  };
  return report;
 }finally{
  if(proc){if(proc.exitCode===null&&proc.signalCode===null)proc.kill();await exited;}
  fs.rmSync(base,{recursive:true,force:true});
 }
}
if(require.main===module){
 try{
  const options=parseArgs(process.argv.slice(2));
  if(options.helpRequested)console.log(help.replace(/\\n/g,'\n'));
  else benchmark(options).then(result=>console.log(JSON.stringify(result,null,2))).catch(err=>{console.error(err.message);process.exitCode=1;});
 }catch(err){console.error(err.message);process.exitCode=1;}
}
module.exports={parseArgs,capacity,parseWav,normalize};
