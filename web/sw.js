const key='boltz-shell-v5'
self.addEventListener('install',event=>event.waitUntil(caches.open(key).then(c=>c.addAll(['./dictate.html','./app.js','./app.css','./clean.js','./engine.js','./icon.svg','./icon.png','./font.woff2','./manifest.webmanifest','./fast.wasm','./tinyasr.wasm'])).then(()=>self.skipWaiting())))
self.addEventListener('activate',e=>e.waitUntil(self.clients.claim()))
self.addEventListener('fetch',e=>{
 const u=new URL(e.request.url)
 if(u.origin===location.origin&&e.request.method==='GET')e.respondWith(caches.open(key).then(async c=>(await c.match(e.request,{ignoreSearch:u.pathname.endsWith('dictate.html')}))||fetch(e.request)))
})
