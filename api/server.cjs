'use strict';
const http=require('node:http'),fs=require('node:fs'),path=require('node:path'),{Worker}=require('node:worker_threads');
const p=require('./platform.cjs');
const languages=new Set(['en','ru','uk','hi','mr','ur']);
const db=p.open();
const max=15*16000*2;
const maxPending=4,pendingKeys=new Set();
let busy=false;
let worker;
function infer(type,payload,lang){
 return new Promise((resolve,reject)=>{
  if(!worker){worker=new Worker(path.join(__dirname,'worker.cjs'));const owned=worker;owned.on('error',()=>{if(worker===owned)worker=undefined;});owned.on('exit',()=>{if(worker===owned)worker=undefined;});}
  const w=worker;
  const cleanup=()=>{clearTimeout(timer);w.off('message',onMessage);w.off('error',onError);w.off('exit',onExit);};
  const fail=()=>{cleanup();worker=undefined;w.terminate();reject(Error('Engine unavailable'));};
  const onMessage=m=>{cleanup();if(m.error)reject(Error('Engine unavailable'));else resolve(m.result);};
  const onError=()=>fail(),onExit=()=>fail();
  const timer=setTimeout(fail,45000);
  w.once('message',onMessage);w.once('error',onError);w.once('exit',onExit);w.postMessage({type,payload,lang});
 });
}
function json(res,status,body){if(status>=400)res.setHeader('Connection','close');res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify(body));}
function unavailable(res){res.setHeader('Retry-After','2');return json(res,503,{error:'Engine busy'});}
function read(req,limit){return new Promise((resolve,reject)=>{
 let n=0,done=false;const chunks=[];
 const finish=(error)=>{if(done)return;done=true;clearTimeout(timer);req.off('data',data);req.off('end',end);req.off('aborted',aborted);if(error){req.pause();reject(error);}else resolve(Buffer.concat(chunks));};
 const fail=status=>{const e=Error(status===408?'Body timeout':'Body too large');e.status=status;finish(e);};
 const data=c=>{n+=c.length;if(n>limit)fail(413);else chunks.push(c);};
 const end=()=>finish(),aborted=()=>{const e=Error('Body aborted');e.status=400;finish(e);};
 const timer=setTimeout(()=>fail(408),8000);timer.unref();
 req.on('data',data);req.once('end',end);req.on('error',aborted);req.once('aborted',aborted);
});}
async function route(req,res){
 // Browser DNS-rebinding and cross-origin requests should never reach a loopback API.
 const port=server.address().port;
 if(![`localhost:${port}`,`127.0.0.1:${port}`].includes(req.headers.host))return json(res,400,{error:'Invalid Host'});
 if(req.headers.origin&&![`http://localhost:${port}`,`http://127.0.0.1:${port}`].includes(req.headers.origin))return json(res,403,{error:'Cross-origin request denied'});
 if(typeof req.url!=='string'||!req.url.startsWith('/')||req.url.startsWith('//')||req.url.includes('\\'))return json(res,400,{error:'Invalid request target'});
 res.setHeader('X-Content-Type-Options','nosniff');
 if(req.method==='GET'&&req.url==='/health')return json(res,200,{status:'up',note:'Inference readiness checked per call'});
 if(req.method==='GET'&&req.url==='/'){res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','Content-Security-Policy':"default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'"});return res.end(fs.readFileSync(path.join(__dirname,'dashboard.html')));}
 const token=/^Bearer (bz_[0-9a-f]{64})$/.exec(req.headers.authorization||'');
 const key=p.lookup(db,token?.[1]);
 if(!key)return json(res,401,{error:'Invalid API key'});
 if(!p.rate(db,key)){res.setHeader('Retry-After','60');return json(res,429,{error:'Rate limit'});}
 if(req.method==='GET'&&req.url==='/v1/usage')return json(res,200,p.usage(db,key));
 const url=new URL(req.url,'http://localhost');
 const type=url.pathname==='/v1/transcribe'?'stt':url.pathname==='/v1/speech'?'tts':null;
 if(req.method!=='POST'||!type)return json(res,404,{error:'Not found'});
 // Keep uploads bounded independently of inference. One stalled upload cannot
 // hold the only worker hostage; each key has at most one pending request.
 if(busy||pendingKeys.size>=maxPending||pendingKeys.has(key.id))return unavailable(res);
 pendingKeys.add(key.id);let amount=0,m=null,locked=false;
 try{
  const lang=url.searchParams.get('language')||'en';
  if(type==='stt'&&!languages.has(lang))return json(res,400,{error:'Unsupported language'});
  const expected=type==='stt'?'application/octet-stream':'application/json';
  if((req.headers['content-type']||'').split(';')[0].trim()!==expected)return json(res,415,{error:'Expected '+expected});
  const limit=type==='stt'?max:8192;
  if(Number(req.headers['content-length'])>limit){res.setHeader('Connection','close');return json(res,413,{error:'Body too large'});}
  const b=await read(req,limit);
  let payload;
  if(type==='stt'){if(!b.length||b.length%2)return json(res,400,{error:'Expected mono signed PCM16LE at 16000Hz'});amount=Math.ceil(b.length/32000);payload=b;}
  else{let j;try{j=JSON.parse(b);}catch{return json(res,400,{error:'Invalid JSON'});}if(typeof j?.text!=='string'||!j.text.trim()||[...j.text].length>1000||!/^[\x20-\x7e\r\n\t]+$/.test(j.text))return json(res,400,{error:'Expected 1–1000 English ASCII characters'});payload=j.text;amount=[...payload].length;}
  if(req.aborted||res.destroyed)return;
  if(!p.lookup(db,token[1]))return json(res,401,{error:'Invalid API key'});
  // More than one upload may finish nearly together. Recheck immediately before
  // reservation and claim the worker synchronously (no await between them).
  if(busy)return unavailable(res);
  m=p.reserve(db,key,type,amount);
  if(!m)return json(res,429,{error:'Monthly quota exceeded'});
  busy=locked=true;
  const out=await infer(type,payload,lang);
  m=null;
  if(type==='stt')return json(res,200,{text:out,language:lang,audioSeconds:payload.length/32000});
  const wav=Buffer.from(out);res.writeHead(200,{'Content-Type':'audio/wav','Content-Length':wav.length,'Cache-Control':'no-store'});res.end(wav);
 }catch(e){if(m)p.refund(db,key,type,amount,m);if(!res.headersSent&&!res.destroyed){if(e.status)res.setHeader('Connection','close');json(res,e.status||503,{error:e.status===408?'Body timeout':e.status===413?'Body too large':e.status===400?'Invalid body':'Engine unavailable'});}}
 finally{if(locked)busy=false;pendingKeys.delete(key.id);}
}
const server=http.createServer((req,res)=>{route(req,res).catch(()=>{if(!res.headersSent&&!res.destroyed)json(res,503,{error:'Service unavailable'});else if(!res.destroyed)res.destroy();});});
server.requestTimeout=25000;server.headersTimeout=10000;server.maxConnections=32;
server.listen(Number(process.env.PORT||8787),'127.0.0.1',()=>console.log('Boltz API listening on '+server.address().port));
