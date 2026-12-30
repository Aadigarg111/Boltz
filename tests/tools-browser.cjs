'use strict';
const {chromium}=require('playwright'),assert=require('node:assert/strict'),http=require('node:http'),fs=require('node:fs/promises'),path=require('node:path');
const dist=path.resolve(process.argv[2]||'dist'),types={'.html':'text/html; charset=utf-8','.css':'text/css','.js':'application/javascript','.svg':'image/svg+xml','.woff2':'font/woff2','.png':'image/png'};
const server=http.createServer(async(req,res)=>{try{
 const u=new URL(req.url,'http://localhost'),file=path.resolve(dist,'.'+(u.pathname==='/'?'/index.html':decodeURIComponent(u.pathname)));
 if(!file.startsWith(dist+path.sep)){res.writeHead(403).end();return;}
 const data=await fs.readFile(file);res.writeHead(200,{'Content-Type':types[path.extname(file)]||'application/octet-stream'});res.end(data);
}catch {res.writeHead(404).end();}});
const planned=[['studio.html','Boltz Studio · Local transcription'],['image-tools.html','Boltz Image Lab · Private image tools'],['developers.html','Developers — Boltz'],['audio-tools.html','Boltz Audio Lab · Private audio tools'],['document-tools.html','Boltz Document Lab · Images to PDF']];
(async()=>{
 await new Promise(r=>server.listen(0,'127.0.0.1',r));const base='http://127.0.0.1:'+server.address().port;
 const browser=await chromium.launch();
 try{
  for(const width of [320,390,768,1280,1440]){
   const c=await browser.newContext({viewport:{width,height:900}});await c.route('**/*',r=>r.request().url().startsWith(base+'/')?r.continue():r.abort());
   const p=await c.newPage(),errors=[];p.on('pageerror',e=>errors.push(e.message));
   try{
    await p.goto(base+'/tools.html',{waitUntil:'load'});
    await p.waitForFunction(()=>![...document.querySelectorAll('.readiness')].some(e=>e.textContent==='CHECKING'));
    assert.equal(await p.locator('#cards .card').count(),6);
    assert(await p.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth+1),'Horizontal overflow at '+width);
    const ready=[...await p.locator('#cards .card[data-ready=true]').all()];
    let expected=1;
    for(const [file,title] of planned){
     let exists=false;try{const body=await fs.readFile(path.join(dist,file),'utf8');exists=body.match(/<title\b[^>]*>([^<]*)<\/title>/i)?.[1].trim()===title;}catch{}
     const card=p.locator('#cards .card[data-page="'+file+'"]');
     assert.equal(await card.getAttribute('data-ready'),String(exists));
     if(exists){expected++;assert.equal(await card.locator('a.open').getAttribute('href'),'/'+file);}
     else{assert.equal(await card.locator('a').count(),0,'Unavailable tool must not have a broken link');}
    }
    assert.equal(ready.length,expected);
    await p.keyboard.press('Tab');assert.equal(await p.evaluate(()=>document.activeElement.className),'skip');await p.keyboard.press('Enter');assert.equal(await p.evaluate(()=>document.activeElement.id),'main');
    await p.locator('[data-filter=media]').click();assert.equal(await p.locator('#cards .card:visible').count(),2);await p.locator('[data-filter=documents]').click();assert.equal(await p.locator('#cards .card:visible h3').textContent(),'Document Lab');
    await p.locator('#query').fill('definitely nonexistent');assert.equal(await p.locator('#empty').isVisible(),true);
    await p.locator('#reset').click();assert.equal(await p.locator('#cards .card:visible').count(),6);
    await p.locator('#query').fill('hinglish');assert.equal(await p.locator('#cards .card:visible h3').textContent(),'Live dictation');
    await p.locator('#query').fill('');await p.locator('#available').check();assert.equal(await p.locator('#cards .card:visible').count(),expected);
    assert.equal(await p.locator('#cards .featured a.open').getAttribute('href'),'dictate.html');
    assert.deepEqual(errors,[]);console.log('PASS Tools '+width+'px: '+expected+' actual linked tools; filter, search, skip link, unavailable gating');
   }finally{await c.close();}
  }
  // A static host may serve a generic landing page with status 200 for a missing component.
  // This negative fixture proves that a wrong-title response cannot enable a link.
  const c=await browser.newContext();await c.route('**/*',r=>r.request().url().startsWith(base+'/')?r.continue():r.abort());
  const p=await c.newPage();await p.route('**/studio.html',r=>r.fulfill({status:200,contentType:'text/html',body:'<!doctype html><title>Not the studio</title>'}));
  await p.goto(base+'/tools.html');await p.waitForFunction(()=>document.querySelector('[data-page="studio.html"] .readiness').textContent!=='CHECKING');
  assert.equal(await p.locator('[data-page="studio.html"] a').count(),0);
  await c.close();console.log('PASS 200 wrong-title fallback remains unavailable');
 }finally{await browser.close();await new Promise(r=>server.close(r));}
})().catch(e=>{console.error(e);server.close();process.exitCode=1});
