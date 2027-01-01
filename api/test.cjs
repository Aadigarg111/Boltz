'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{spawn}=require('node:child_process');
const base=fs.mkdtempSync(path.join(os.tmpdir(),'boltz-api-test-'));process.env.BOLTZ_API_DATA=base;
const p=require('./platform.cjs');const db=p.open(),a=p.create(db,'developer'),b=p.create(db,'free'),r=p.create(db,'free');
const slow=p.create(db,'developer'),quick=p.create(db,'developer'),duel=[p.create(db,'developer'),p.create(db,'developer')],slots=Array.from({length:5},()=>p.create(db,'developer'));
assert(!p.lookup(db,'wrong'));assert.equal(p.lookup(db,a.key).plan,'developer');
assert(!db.prepare('SELECT digest FROM keys WHERE id=?').get(a.id).digest.includes(a.key));
assert(p.reserve(db,b,'tts',p.plans.free.ttsChars));assert.equal(p.reserve(db,b,'tts',1),null);
for(let i=0;i<p.plans.free.rpm;i++)assert(p.rate(db,r));assert(!p.rate(db,r));
db.close();
const proc=spawn(process.execPath,[path.join(__dirname,'server.cjs')],{env:{...process.env,PORT:'0'},stdio:['ignore','pipe','inherit']});
(async()=>{
 try{
 const port=await new Promise((resolve,reject)=>{proc.stdout.on('data',d=>{const m=/listening on (\d+)/.exec(d);if(m)resolve(m[1]);});proc.on('exit',reject);setTimeout(()=>reject(Error('startup timeout')),5000).unref();});
 const url='http://127.0.0.1:'+port, headers={Authorization:'Bearer '+a.key};
 const fetcher=(route,opts={})=>fetch(url+route,{...opts,headers:{...headers,...opts.headers}});
 const http=require('node:http');
 function raw(target,fields={},parts=[],method='GET'){return new Promise((resolve,reject)=>{
  const request=http.request({hostname:'127.0.0.1',port,path:target,method,headers:{...headers,...fields}},response=>{response.resume();response.on('end',()=>resolve(response.statusCode));});
  request.on('error',reject);for(const part of parts)request.write(part);request.end();
 });}
 assert.equal(await raw('http://['),400);
 assert.equal(await raw('/health',{Host:'other.example'}),400);
 assert.equal(await raw('/v1/usage',{Origin:'https://other.example'}),403);
 assert.equal((await fetcher('/v1/usage')).status,200);
 assert.equal(await raw('/v1/transcribe',{'Content-Type':'application/octet-stream'},[Buffer.alloc(240000),Buffer.alloc(240002)],'POST'),413);
 // Real HTTP concurrency: synchronize on the persisted rate row, not a timing guess.
 function beginUpload(key,target,contentType,total,first){
  let request;
  const done=new Promise((resolve,reject)=>{
   request=http.request({hostname:'127.0.0.1',port,path:target,method:'POST',headers:{Authorization:'Bearer '+key.key,'Content-Type':contentType,'Content-Length':String(total)}},response=>{
    const chunks=[];response.on('data',c=>chunks.push(c));response.on('end',()=>resolve({status:response.statusCode,body:Buffer.concat(chunks),headers:response.headers}));response.on('error',reject);
   });
   request.on('error',reject);request.setTimeout(12000,()=>request.destroy(Error('upload test timed out')));request.write(first);
  });
  done.catch(()=>{}); // If another assertion fails, cleanup can abort this socket safely.
  return {request,done};
 }
 async function waitAccepted(keys){
  const probe=p.open(),deadline=Date.now()+3000;
  try{
   const seen=()=>keys.every(k=>probe.prepare('SELECT count FROM rates WHERE id=?').get(k.id)?.count>0);
   while(!seen()&&Date.now()<deadline)await new Promise(r=>setTimeout(r,15));
   assert(seen(),'partial uploads did not reach authenticated route');
  }finally{probe.close();}
 }
 const speechArgs=(key,text)=>({method:'POST',headers:{Authorization:'Bearer '+key.key,'Content-Type':'application/json'},body:JSON.stringify({text})});
 const stalled=beginUpload(slow,'/v1/transcribe','application/octet-stream',100,Buffer.alloc(2));
 await waitAccepted([slow]);
 const same=await fetcher('/v1/speech',speechArgs(slow,'No duplicate upload.'));
 assert.equal(same.status,503,'one pending request per key');assert.equal(same.headers.get('retry-after'),'2');await same.json();
 const concurrencySpeech='Let us meet tomorrow morning.';
 const healthy=await fetcher('/v1/speech',speechArgs(quick,concurrencySpeech));
 assert.equal(healthy.status,200,'a stalled upload must not block an unrelated healthy key');
 const healthyWav=Buffer.from(await healthy.arrayBuffer());assert.equal(healthyWav.toString('ascii',0,4),'RIFF');assert(healthyWav.length>32000);
 const timedOut=await stalled.done;assert.equal(timedOut.status,408);assert.match(timedOut.body.toString(),/Body timeout/);
 const stalledUsage=await (await fetcher('/v1/usage',{headers:{Authorization:'Bearer '+slow.key}})).json();
 assert.deepEqual(stalledUsage.used,{sttSeconds:0,ttsChars:0},'stalled/rejected request must not consume quota');
 const healthyUsage=await (await fetcher('/v1/usage',{headers:{Authorization:'Bearer '+quick.key}})).json();
 assert.equal(healthyUsage.used.ttsChars,concurrencySpeech.length);
 // Both clients had valid, admitted partial PCM bodies while the worker was idle.
 // Completing together must claim exactly one inference/reservation, never queue both.
 const audio=healthyWav.subarray(44);
 const racing=duel.map(k=>beginUpload(k,'/v1/transcribe?language=en','application/octet-stream',audio.length,audio.subarray(0,2)));
 await waitAccepted(duel);
 racing.forEach(u=>u.request.end(audio.subarray(2)));
 const outcomes=await Promise.all(racing.map(u=>u.done));
 assert.deepEqual(outcomes.map(x=>x.status).sort(),[200,503]);
 const accepted=outcomes.findIndex(x=>x.status===200),rejected=1-accepted;
 assert.match(JSON.parse(outcomes[accepted].body).text,/let us meet tomorrow morning/i);
 assert.equal(outcomes[rejected].headers['retry-after'],'2');
 const meter=p.open();
 try{
  assert.equal(p.usage(meter,duel[accepted]).used.sttSeconds,Math.ceil(audio.length/32000));
  assert.equal(p.usage(meter,duel[rejected]).used.sttSeconds,0,'busy second body must not reserve quota');
 }finally{meter.close();}
 // Four different stalled keys fill the upload bound; fifth is rejected promptly.
 const bounded=slots.slice(0,4).map(k=>beginUpload(k,'/v1/transcribe','application/octet-stream',100,Buffer.alloc(2)));
 await waitAccepted(slots.slice(0,4));
 const overflow=await fetcher('/v1/speech',speechArgs(slots[4],'Upload limit.'));
 assert.equal(overflow.status,503);await overflow.json();
 bounded.forEach(u=>u.request.destroy());
 await Promise.allSettled(bounded.map(u=>u.done));
 // Socket-abort cleanup is asynchronous; retry boundedly without assuming a timer.
 let recovered;
 for(let i=0;i<10;i++){
  recovered=await fetcher('/v1/speech',speechArgs(slots[4],'Recovered.'));
  if(recovered.status===200)break;
  assert.equal(recovered.status,503);await recovered.json();await new Promise(r=>setTimeout(r,25));
 }
 assert.equal(recovered.status,200,'aborted uploads must release all slots');
 await recovered.arrayBuffer();
 const capMeter=p.open();
 try{
  for(const k of slots.slice(0,4))assert.deepEqual(p.usage(capMeter,k).used,{sttSeconds:0,ttsChars:0});
  assert.equal(p.usage(capMeter,slots[4]).used.ttsChars,'Recovered.'.length);
 }finally{capMeter.close();}
 console.log('PASS: bounded uploads, per-key isolation, one-worker race, aborted-slot cleanup and no false metering');
 assert.equal((await fetcher('/v1/usage')).status,200);
 assert.equal((await fetch(url+'/v1/usage')).status,401);
 assert.equal((await fetch(url+'/v1/usage',{headers:{Authorization:a.key}})).status,401);
 assert.equal((await fetcher('/v1/speech',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+b.key},body:JSON.stringify({text:'x'})})).status,429);
 let limited=false;for(let i=0;i<=2*p.plans.free.rpm;i++){const response=await fetcher('/v1/usage',{headers:{Authorization:'Bearer '+r.key}});if(response.status===429){limited=true;break;}assert.equal(response.status,200);}assert(limited,'HTTP rate limit must reject a burst even across a minute boundary');
 assert.equal((await fetcher('/v1/transcribe?language=xx',{method:'POST',headers:{'Content-Type':'application/octet-stream'},body:Buffer.alloc(2)})).status,400);
 assert.equal((await fetcher('/v1/transcribe',{method:'POST',headers:{'Content-Type':'application/octet-stream'},body:Buffer.alloc(480002)})).status,413);
 const speech='Let us meet tomorrow morning.';
 const wav=await fetcher('/v1/speech',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({text:speech})});
 assert.equal(wav.status,200);assert.equal(wav.headers.get('content-type'),'audio/wav');
 const bfr=Buffer.from(await wav.arrayBuffer());assert.equal(bfr.toString('ascii',0,4),'RIFF');assert(bfr.length>32000);
 const stt=await fetcher('/v1/transcribe?language=en',{method:'POST',headers:{'Content-Type':'application/octet-stream'},body:bfr.subarray(44)});
 assert.equal(stt.status,200);const transcript=await stt.json();assert.match(transcript.text,/let us meet tomorrow morning/i);
 const used=await (await fetcher('/v1/usage')).json();assert.equal(used.used.ttsChars,speech.length);assert.equal(used.used.sttSeconds,Math.ceil((bfr.length-44)/32000));
 const db2=p.open();assert.equal(p.usage(db2,a).used.ttsChars,speech.length);db2.prepare('UPDATE keys SET revoked=1 WHERE id=?').run(a.id);db2.close();
 assert.equal((await fetcher('/v1/usage')).status,401);
 console.log('PASS: authentication, quota, rate, content validation, real TTS WAV, real STT:',transcript.text,'persistent usage, revocation');
 }finally{proc.kill();await new Promise(resolve=>proc.once('exit',resolve));fs.rmSync(base,{recursive:true,force:true});}
})().catch(e=>{console.error(e);process.exitCode=1});
