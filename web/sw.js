// Build replaces the revision with a fingerprint of the shipped static files.
// Source-file development fallback is intentionally separate from published builds.
const revision='__BOLTZ_BUILD_REVISION__';
const key='boltz-shell-'+revision;
const base=['dictate.html','app.js','app.css','clean.js','engine.js','icon.svg','icon.png','font.woff2','manifest.webmanifest','fast.wasm','tinyasr.wasm','offline.html','offline.css','offline.js'];
const tools=['tools.html','tools.css','tools.js','studio.html','studio.css','studio-core.js','studio.js','studio-worker.js','image-tools.html','image-tools.css','image-tools.js','document-tools.html','document-tools.css','document-tools.js','audio-tools.html','audio-tools.css','audio-tools-core.js','audio-tools.js','audio-tools-worker.js','developers.html','developers.css','developers.js','NOTICE.txt','Manrope-LICENSE.txt','Silero-LICENSE.txt','TinyASR-LICENSE.txt'];
const allowed=new Set([...base,...tools]);
const address=name=>new URL(name,self.registration.scope).href;
const marker=address('__boltz_offline_tools_saved__');
const addStatic=(c,names)=>c.addAll(names.map(name=>new Request(address(name),{cache:'reload'})));
const isShell=name=>name.startsWith('boltz-shell-');
let saving=null;
async function saveTools(c){
 if(saving)return saving;
 saving=(async()=>{await addStatic(c,tools);await c.put(marker,new Response('saved'));})();
 try{return await saving;}finally{saving=null;}
}
async function status(c){
 const checks=await Promise.all(tools.map(n=>c.match(address(n))));
 const matches=checks.filter(Boolean).length;
 return {revision,baseReady:(await Promise.all(base.map(n=>c.match(address(n))))).every(Boolean),saved:matches===tools.length&&!!(await c.match(marker)),cached:matches,total:tools.length};
}
self.addEventListener('install',event=>event.waitUntil((async()=>{
 const c=await caches.open(key);
 try{
  await addStatic(c,base);
  // If the user explicitly saved tools before, refresh that snapshot atomically.
  for(const old of await caches.keys()){if(old!==key&&isShell(old)&&await (await caches.open(old)).match(marker)){await saveTools(c);break;}}
 }catch(e){await caches.delete(key);throw e;}
 await self.skipWaiting();
})()));
self.addEventListener('activate',event=>event.waitUntil((async()=>{
 // Only delete our old shell versions after a complete new shell is installed.
 for(const name of await caches.keys())if(isShell(name)&&name!==key)await caches.delete(name);
 await self.clients.claim();
})()));
self.addEventListener('message',event=>{
 const type=event.data?.type,port=event.ports[0];
 if(!port||!['BOLTZ_OFFLINE_STATUS','BOLTZ_OFFLINE_SAVE'].includes(type))return;
 event.waitUntil((async()=>{
  try{const c=await caches.open(key);if(type==='BOLTZ_OFFLINE_SAVE')await saveTools(c);port.postMessage({ok:true,...await status(c)});}
  catch{port.postMessage({ok:false,error:'Could not save the offline tools. Check your connection and device storage, then retry.'});}
 })());
});
self.addEventListener('fetch',event=>{
 const req=event.request,u=new URL(req.url),scope=new URL(self.registration.scope);
 if(req.method!=='GET'||u.origin!==scope.origin||!u.pathname.startsWith(scope.pathname))return;
 const name=u.pathname.slice(scope.pathname.length);
 // Only explicitly listed, same-origin static resources. Never cache arbitrary
 // requests, uploads, user files/transcripts, authorization headers, or /v1 data.
 if(req.headers.has('Authorization'))return;
 const isHome=req.mode==='navigate'&&(name===''||name==='index.html');
 if(!allowed.has(name)&&!isHome)return;
 event.respondWith((async()=>{
  // Never serve cached old release/download links while online.
  try{return await fetch(req,{cache:'no-store'});}catch{
   const c=await caches.open(key);
   const hit=await c.match(address(isHome?'offline.html':name));
   if(hit)return hit;
   if(req.mode==='navigate'){
    // A visit to a tool that was never saved cannot be made offline.
    return new Response('<!doctype html><meta charset="utf-8"><title>Tool not saved</title><h1>This tool is not saved offline.</h1><p>Reconnect and save the tools in <a href="./offline.html">Offline setup</a>.</p>',{status:503,headers:{'Content-Type':'text/html; charset=utf-8'}});
   }
   return Response.error();
  }
 })());
});
