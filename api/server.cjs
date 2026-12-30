'use strict';
const http=require('node:http'),fs=require('node:fs'),path=require('node:path'),{Worker}=require('node:worker_threads');
const p=require('./platform.cjs');
const languages=new Set(['en','ru','uk','hi','mr','ur']);
const db=p.open();
const max=15*16000*2;
let busy=false,pending=0;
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
function json(res,status,body){res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify(body));}
function read(req,limit){return new Promise((resolve,reject)=>{let n=0;const chunks=[];req.on('data',c=>{n+=c.length;if(n>limit){chunks.length=0;const e=Error('Body too large');e.status=413;reject(e);}else chunks.push(c);});req.on('end',()=>resolve(Buffer.concat(chunks)));req.on('error',reject);req.on('aborted',reject);});}
const server=http.createServer(async(req,res)=>{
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
 if(busy||pending>=1){res.setHeader('Retry-After','2');return json(res,503,{error:'Engine busy'});}
 pending++;let amount=0,m=null,locked=false;
 try{
  const lang=url.searchParams.get('language')||'en';
  if(type==='stt'&&!languages.has(lang))return json(res,400,{error:'Unsupported language'});
  const expected=type==='stt'?'application/octet-stream':'application/json';
  if((req.headers['content-type']||'').split(';')[0].trim()!==expected)return json(res,415,{error:'Expected '+expected});
  const limit=type==='stt'?max:8192;
  if(Number(req.headers['content-length'])>limit)return json(res,413,{error:'Body too large'});
  const b=await read(req,limit);
  let payload;
  if(type==='stt'){if(!b.length||b.length%2)return json(res,400,{error:'Expected mono signed PCM16LE at 16000Hz'});amount=Math.ceil(b.length/32000);payload=b;}
  else{let j;try{j=JSON.parse(b);}catch{return json(res,400,{error:'Invalid JSON'});}if(typeof j?.text!=='string'||!j.text.trim()||[...j.text].length>1000||!/^[\x20-\x7e\r\n\t]+$/.test(j.text))return json(res,400,{error:'Expected 1–1000 English ASCII characters'});payload=j.text;amount=[...payload].length;}
  m=p.reserve(db,key,type,amount);
  if(!m)return json(res,429,{error:'Monthly quota exceeded'});
  busy=locked=true;
  const out=await infer(type,payload,lang);
  m=null;
  if(type==='stt')return json(res,200,{text:out,language:lang,audioSeconds:payload.length/32000});
  const wav=Buffer.from(out);res.writeHead(200,{'Content-Type':'audio/wav','Content-Length':wav.length,'Cache-Control':'no-store'});res.end(wav);
 }catch(e){if(m)p.refund(db,key,type,amount,m);if(!res.headersSent)json(res,e.status||503,{error:e.status?'Body too large':'Engine unavailable'});}
 finally{if(locked)busy=false;pending--;}
});
server.requestTimeout=25000;server.headersTimeout=10000;server.maxConnections=32;
server.listen(Number(process.env.PORT||8787),'127.0.0.1',()=>console.log('Boltz API listening on '+server.address().port));
