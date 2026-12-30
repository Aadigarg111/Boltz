'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{spawn}=require('node:child_process');
const base=fs.mkdtempSync(path.join(os.tmpdir(),'boltz-api-test-'));process.env.BOLTZ_API_DATA=base;
const p=require('./platform.cjs');const db=p.open(),a=p.create(db,'developer'),b=p.create(db,'free'),r=p.create(db,'free');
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
 // An authenticated stalled upload cannot indefinitely block the sole worker slot.
 await new Promise((resolve,reject)=>{
  const request=http.request({hostname:'127.0.0.1',port,path:'/v1/transcribe',method:'POST',headers:{...headers,'Content-Type':'application/octet-stream','Content-Length':'100'}},response=>{response.resume();response.on('end',()=>{try{assert.equal(response.statusCode,408);resolve();}catch(e){reject(e)}});});
  request.on('error',reject);request.write(Buffer.alloc(2));
  setTimeout(()=>request.destroy(),12000).unref();
 });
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
