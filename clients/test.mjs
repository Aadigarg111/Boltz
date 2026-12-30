import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {createRequire} from 'node:module';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {once} from 'node:events';
import http from 'node:http';
import {BoltzClient, BoltzError, wavToPcm16le, voiceTurn} from './boltz.mjs';

const dir=await mkdtemp(join(tmpdir(),'boltz-sdk-'));
process.env.BOLTZ_API_DATA=dir;
const require=createRequire(import.meta.url);
const p=require('../api/platform.cjs'),db=p.open();
const account=p.create(db,'developer');
db.close();
const server=spawn(process.execPath,['api/server.cjs'],{env:{...process.env,PORT:'0'},stdio:['ignore','pipe','inherit']});
const serverExit=once(server,'exit');
let stub,stubClose;
const rejects=code=>error=>error instanceof BoltzError&&error.code===code;
try {
  const port=await new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>reject(Error('API start timed out')),10000);
    server.stdout.on('data',data=>{const m=/listening on (\d+)/.exec(data.toString());if(m){clearTimeout(timer);resolve(m[1]);}});
    server.on('error',e=>{clearTimeout(timer);reject(e);});
    server.on('exit',()=>{clearTimeout(timer);reject(Error('API closed'));});
  });
  const baseUrl='http://127.0.0.1:'+port,client=new BoltzClient({key:account.key,baseUrl});
  assert.throws(()=>new BoltzClient({key:account.key,baseUrl:'https://example.com'}),rejects('INVALID_INPUT'));
  assert.throws(()=>new BoltzClient({key:'fake',baseUrl}),rejects('INVALID_INPUT'));
  await assert.rejects(client.transcribe(new Uint8Array([1])),rejects('INVALID_INPUT'));
  await assert.rejects(client.transcribe(new Uint8Array(480002)),rejects('INVALID_INPUT'));
  await assert.rejects(client.transcribe(new Uint8Array([1,2]),{language:'xx'}),rejects('INVALID_INPUT'));
  await assert.rejects(client.speech('你好'),rejects('INVALID_INPUT'));
  await assert.rejects(client.speech('x'.repeat(1001)),rejects('INVALID_INPUT'));
  const closed=new AbortController();closed.abort();
  await assert.rejects(client.usage({signal:closed.signal}),rejects('CANCELLED'));
  await assert.rejects(new BoltzClient({key:'bz_'+'1'.repeat(64),baseUrl}).usage(),rejects('HTTP_401'));
  let usage=await client.usage();assert.equal(usage.used.sttSeconds,0);assert.equal(usage.used.ttsChars,0);
  const question='Let us meet tomorrow morning.';
  const inputWav=await client.speech(question);
  assert.equal(inputWav.toString('ascii',0,4),'RIFF');
  await assert.rejects(client.transcribe(inputWav),rejects('INVALID_INPUT'));
  const corrupt=Buffer.from(inputWav);corrupt.writeUInt32LE(44100,24);
  assert.throws(()=>wavToPcm16le(corrupt),rejects('INVALID_INPUT'));
  assert.throws(()=>wavToPcm16le(inputWav.subarray(0,40)),rejects('INVALID_INPUT'));
  const audio=wavToPcm16le(inputWav);let calls=0;
  const result=await voiceTurn(client,audio,{respond:(text,{signal,transcript})=>{
    calls++;assert.equal(signal.aborted,false);assert.equal(transcript.text,text);
    assert.match(text,/let us meet tomorrow morning/i);
    return 'Of course. See you tomorrow.';
  }});
  assert.equal(calls,1);assert.equal(result.wav.toString('ascii',0,4),'RIFF');assert(wavToPcm16le(result.wav).length>0);
  usage=await client.usage();assert.equal(usage.used.sttSeconds,Math.ceil(audio.length/32000));assert.equal(usage.used.ttsChars,question.length+result.reply.length);

  // A deliberately stalled loopback server exercises client cancellation and no redirects.
  let redirected=0;
  stub=http.createServer((req,res)=>{
    if(req.url==='/v1/usage'){
      if(req.headers.authorization==='Bearer bz_'+'2'.repeat(64)){res.writeHead(302,{Location:'/leak'});res.end();}
      else {res.writeHead(200,{'Content-Type':'application/json'});res.write('{');}
    }else{redirected++;res.end();}
  });
  stub.listen(0,'127.0.0.1');await once(stub,'listening');
  const stubUrl='http://127.0.0.1:'+stub.address().port;
  const slow=new BoltzClient({key:account.key,baseUrl:stubUrl,timeoutMs:100});
  await assert.rejects(slow.usage(),rejects('TIMEOUT'));
  const stop=new AbortController(),wait=new BoltzClient({key:account.key,baseUrl:stubUrl,timeoutMs:3000});
  const request=wait.usage({signal:stop.signal});setTimeout(()=>stop.abort(),100);
  await assert.rejects(request,rejects('CANCELLED'));
  await assert.rejects(new BoltzClient({key:'bz_'+'2'.repeat(64),baseUrl:stubUrl}).usage(),rejects('NETWORK'));assert.equal(redirected,0);
  console.log('PASS: SDK real local TTS→STT→caller callback→TTS; metering, WAV validation, cancellation, deadlines, no redirects, controlled auth/format errors');
} finally {
  if(stub){stubClose=once(stub,'close');stub.close();stub.closeAllConnections();await stubClose;}
  if(server.exitCode===null)server.kill();
  await serverExit;
  await rm(dir,{recursive:true,force:true});
}
