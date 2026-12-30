'use strict';
const fs=require('node:fs'),path=require('node:path'),z=require('node:zlib'),{spawnSync}=require('node:child_process');
const root=path.join(__dirname,'../web'), Engine=require('../web/engine.js');
const languages={en:'en-ru-uk',ru:'en-ru-uk',uk:'en-ru-uk',hi:'hi-mr-ur',mr:'hi-mr-ur',ur:'hi-mr-ur'};
const read=n=>fs.readFileSync(path.join(root,n)), unpack=n=>z.gunzipSync(read('models/'+n+'.gz'));
let engine,loaded;
function transcribe(bytes,lang){
 const pack=languages[lang];
 if(!engine||loaded!==pack){engine=new Engine(read('tinyasr.wasm'),unpack('silero_vad.onnx'),unpack(pack+'.tzf'),unpack('tinypar.tpar'));loaded=pack;}
 const pcm=new Float32Array(bytes.length/2);
 for(let i=0;i<pcm.length;i++)pcm[i]=bytes.readInt16LE(i*2)/32768;
 engine.start(lang);
 try{for(let i=0;i<pcm.length;i+=1600)engine.push(pcm.subarray(i,i+1600));return engine.finish();}finally{engine.cancel();}
}
function synth(text){
 // Fixed, private RAM-backed directory; text never appears in process arguments.
 if(!fs.existsSync('/dev/shm'))throw Error('TTS requires Linux shared memory');
 const temp=fs.mkdtempSync('/dev/shm/boltz-');
 let p;
 try{
  const file=path.join(temp,'speech.txt');fs.writeFileSync(file,text,{mode:0o600});
  p=spawnSync('ffmpeg',['-nostdin','-hide_banner','-loglevel','error','-f','lavfi','-i','flite=textfile='+file+':voice=kal16','-ar','16000','-ac','1','-f','s16le','pipe:1'],{timeout:20000,maxBuffer:8*1024*1024});
 }finally{fs.rmSync(temp,{recursive:true,force:true});}
 if(p.error||p.status!==0||!p.stdout?.length)throw Error('TTS unavailable');
 const b=p.stdout,h=Buffer.alloc(44);h.write('RIFF');h.writeUInt32LE(36+b.length,4);h.write('WAVEfmt ',8);h.writeUInt32LE(16,16);h.writeUInt16LE(1,20);h.writeUInt16LE(1,22);h.writeUInt32LE(16000,24);h.writeUInt32LE(32000,28);h.writeUInt16LE(2,32);h.writeUInt16LE(16,34);h.write('data',36);h.writeUInt32LE(b.length,40);return Buffer.concat([h,b]);
}
module.exports={transcribe,synth,languages};
