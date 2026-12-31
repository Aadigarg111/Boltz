// Real browser regression smoke tests. Run with the staged web build, not source assets.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs/promises');
const path = require('node:path');
const dist = path.resolve(process.argv[2] || 'dist');
const types = {'.html':'text/html; charset=utf-8','.js':'application/javascript','.css':'text/css','.wasm':'application/wasm','.bin':'application/octet-stream','.svg':'image/svg+xml','.woff2':'font/woff2','.png':'image/png','.webmanifest':'application/manifest+json'};
const widths=[320,360,390,768,900,1280,1440];
const server=http.createServer(async(req,res)=>{
 try {
  const url=new URL(req.url,'http://localhost');
  const file=path.resolve(dist,'.'+(url.pathname==='/'?'/index.html':decodeURIComponent(url.pathname)));
  if(!file.startsWith(dist+path.sep)) {res.writeHead(403).end();return;}
  const stat=await fs.stat(file);
  if(!stat.isFile()){res.writeHead(404).end();return;}
  res.writeHead(200,{'Content-Type':types[path.extname(file)]||'application/octet-stream','Content-Length':stat.size});
  res.end(await fs.readFile(file));
 } catch {res.writeHead(404).end();}
});
(async()=>{
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const base='http://127.0.0.1:'+server.address().port;
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,args:['--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream']});
 async function pageFor(width){
  const context=await browser.newContext({viewport:{width,height:850},serviceWorkers:'block',permissions:['microphone']});
  // Only localhost requests are permitted: tests never fetch releases or send data externally.
  await context.route('**/*',route=>route.request().url().startsWith(base+'/')?route.continue():route.abort());
  const page=await context.newPage(),errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  return {page,context,errors};
 }
 const waitReady=async page=>{await page.waitForFunction(()=>/^Ready/.test(document.querySelector('#status')?.textContent||'')&&!document.querySelector('#mic')?.disabled,{},{timeout:150000});};
 try {
  for(const width of widths){
   const {page,context,errors}=await pageFor(width);
   try {
    await page.goto(base+'/',{waitUntil:'load'});
    const m=await page.evaluate(()=>({scroll:document.documentElement.scrollWidth,viewport:document.documentElement.clientWidth,cta:[...document.querySelectorAll('.cta a')].map(e=>({x:e.getBoundingClientRect().left,r:e.getBoundingClientRect().right,h:e.getBoundingClientRect().height})),links:[...document.querySelectorAll('[data-file]')].map(e=>e.getAttribute('href'))}));
    assert(m.scroll<=m.viewport+1,'Horizontal overflow at '+width+': '+JSON.stringify(m));
    assert(m.cta.every(x=>x.x>=-1&&x.r<=m.viewport+1&&x.h>=44),'CTA clipped or too small at '+width);
    const surfaces=await page.evaluate(()=>{const read=s=>{const el=document.querySelector(s),style=getComputedStyle(el);return {background:style.backgroundImage,filter:style.backdropFilter,border:style.borderTopColor,outline:style.outlineStyle};};return {nav:read('#nav'),card:read('.glass'),sample:read('.sample'),cta:read('.cta .blue')};});
    assert.match(surfaces.nav.background,/linear-gradient/);
    assert.match(surfaces.card.background,/radial-gradient/);
    assert.match(surfaces.sample.background,/radial-gradient/);
    assert.match(surfaces.cta.background,/linear-gradient/);
    assert.match(surfaces.card.filter,/blur\(/);
    assert.match(surfaces.sample.filter,/blur\(/);
    if(width<=760){
     assert(parseFloat(surfaces.card.filter.match(/blur\(([0-9.]+)/)[1])<=10,'Mobile card blur budget');
     assert(parseFloat(surfaces.sample.filter.match(/blur\(([0-9.]+)/)[1])<=10,'Mobile sample blur budget');
    }
    if(width===1280){
     await page.emulateMedia({reducedMotion:'reduce'});
     assert.equal(await page.locator('.art img').evaluate(e=>getComputedStyle(e).animationName),'none');
     await page.emulateMedia({reducedMotion:'no-preference'});
    }
    const badge=page.locator('.release-badge'),credit=page.locator('footer .maker-credit');
    assert.equal(await badge.evaluate(e=>e.tagName),'DIV');
    assert.equal(await badge.getAttribute('href'),null);
    assert.equal(await badge.locator('a,button,[tabindex]').count(),0,'Native-preview sticker is not interactive');
    assert.equal(await badge.locator('.release-badge-count').textContent(),'02');
    assert.equal(await badge.locator('strong').textContent(),'New native previews');
    assert.equal(await badge.locator('.release-badge-copy>span').textContent(),'Windows & Android');
    assert.equal(await credit.getAttribute('href'),'https://aadigarg.in');
    assert.equal((await credit.textContent()).trim(),'Made by Aadi');
    for(const element of [badge,credit]){
     assert(await element.isVisible(),'Launch badge and maker link must be visible');
     const box=await element.boundingBox();
     assert(box&&box.x>=-1&&box.x+box.width<=m.viewport+1&&box.height>=44,'Badge or maker link clipped or too small at '+width);
    }
    assert.equal(m.links.length,5);
    const root='https://github.com/Aadigarg111/Boltz/releases/download/';
    assert.deepEqual(m.links,[
     root+'v0.5.0/Boltz-Setup-x64.exe',
     root+'v0.3.0/Boltz-macOS-arm64.zip',
     root+'v0.3.0/Boltz-macOS-x64.zip',
     root+'v0.3.0/Boltz-Linux-x64.tar.gz',
     root+'v0.5.0/Boltz-Android.apk'
    ],'Every download must point to its exact published preview');
    assert.match(await page.locator('#windows').textContent(),/0\.4\.0/);
    assert.match(await page.locator('#android-app').textContent(),/0\.5\.0/);
    assert.match(await page.locator('#downloads .note').textContent(),/temporary signing key.*uninstalling removes local data/);
    assert.equal(await page.locator('a[href*="tools.html"],a[href*="studio.html"],a[href*="developers.html"],[data-product-link]').count(),0);
    assert.equal(await page.locator('.cta a[href="dictate.html"]').count(),1);
    assert.equal(await page.locator('.marks a').count(),6);
    assert(await page.locator('.art img').evaluate(img=>img.naturalWidth>0),'Waveform illustration');
    assert(await page.locator('h1').evaluate(h=>h.getBoundingClientRect().height<parseFloat(getComputedStyle(h).lineHeight)*2.1),'Hero must fit on two lines');
    assert(await page.locator('.skip-link').evaluate(e=>e.getBoundingClientRect().width===1&&getComputedStyle(e).clipPath!=='none'),'Unfocused skip link must stay visually hidden');
    await page.keyboard.press('Tab');
    assert.equal(await page.evaluate(()=>document.activeElement.className),'skip-link','Skip navigation should be first');
    assert(await page.locator('.skip-link').evaluate(e=>e.getBoundingClientRect().width>44&&getComputedStyle(e).clipPath==='none'),'Focused skip link must be visible');
    await page.keyboard.press('Enter');
    assert.equal(await page.evaluate(()=>document.activeElement.id),'main-content','Skip link destination');
    await page.locator('[data-example="1"]').click();
    assert.equal(await page.locator('#written').textContent(),'Kal meeting hai.');
    await page.locator('#cards button').nth(2).click();
    assert.equal(await page.locator('#tryLanguage').getAttribute('href'),'dictate.html?lang=hinglish');
    assert.equal(await page.locator('#cards button').nth(2).getAttribute('aria-pressed'),'true');
    if(width<=980){
     await page.locator('#menu').click();
     assert.equal(await page.locator('#menu').getAttribute('aria-expanded'),'true');
     assert(await page.locator('#nav a[href="#languages"]').isVisible());assert(await page.locator('#nav a[href="#downloads"]').isVisible());
     await page.locator('#menu').click();
     assert.equal(await page.locator('#menu').getAttribute('aria-expanded'),'false');
    }else{
     assert(await page.locator('#nav a[href="#languages"]').isVisible());assert(await page.locator('#nav a[href="#downloads"]').isVisible());
    }
    if(width===1280){
     await page.locator('#play').click();
     assert(await page.locator('#play').evaluate(e=>e.classList.contains('playing')));
     await page.waitForFunction(()=>!document.querySelector('#play').classList.contains('playing'),{},{timeout:10000});
     assert.equal(await page.locator('#dictation').textContent(),'Hey, can we meet at five?');
    }
    await page.locator('.marks a[href="#ios"]').click();
    assert(await page.locator('#ios').evaluate(d=>d.open));
    assert.deepEqual(errors,[]);
    console.log('PASS landing viewport '+width+'px; downloads, interactive examples, voice-only navigation, platform links, keyboard navigation');
   } finally { await context.close(); }
  }
  const {page,context,errors}=await pageFor(390);
  try {
   // Exercise a genuine failed pack request, then retry the real WASM/model load.
   let blocked=true;
   await page.route('**/models/en-ru-uk.tzf.gz.bin',route=>blocked?route.abort():route.continue());
   await page.goto(base+'/dictate.html?lang=en',{waitUntil:'domcontentloaded'});
   await page.waitForFunction(()=>document.querySelector('#status')?.textContent.includes('Tap to retry'),{},{timeout:70000});
   assert.equal(await page.locator('#mic').isEnabled(),true,'A failed load must offer retry');
   assert.equal(await page.locator('#progress').isVisible(),false);
   blocked=false;
   await page.locator('#mic').click();
   await waitReady(page);
   assert.equal(await page.locator('#out').isEditable(),true);
   await page.locator('#out').fill('Um, can you uh, send the file today?');
   await page.locator('#format').click();
   assert.equal(await page.locator('#out').inputValue(),'Can you send the file today?');
   await page.locator('#mic').click();
   await page.waitForFunction(()=>document.querySelector('#status')?.textContent==='Listening…',{},{timeout:15000});
   await page.waitForFunction(()=>[...document.querySelectorAll('#meter i')].some(e=>parseFloat(e.style.height)>5));
   await page.locator('#cancel').click();
   assert.equal(await page.locator('#out').inputValue(),'Can you send the file today?');
   await page.waitForFunction(()=>document.querySelector('#status')?.textContent==='Cancelled',{},{timeout:15000});
   assert.equal(await page.locator('#mic').isEnabled(),true);
   await page.locator('#mic').hover();
   await page.mouse.down();
   await page.waitForFunction(()=>state==='recording');
   await page.waitForTimeout(400);
   await page.mouse.up();
   await page.waitForFunction(()=>state==='ready');
   // The user may release before the permission prompt is answered.
   await page.evaluate(()=>{
    navigator.mediaDevices.getUserMedia=()=>new Promise(resolve=>{
     window.allow=()=>resolve({getTracks:()=>[{stop:()=>window.closedMic=true}]});
    });
   });
   await page.locator('#mic').hover();
   await page.mouse.down();
   await page.waitForFunction(()=>!!window.allow);
   await page.waitForTimeout(320);
   await page.mouse.up();
   await page.evaluate(()=>window.allow());
   await page.waitForFunction(()=>window.closedMic&&state==='ready');
   await page.locator('#language').selectOption('hinglish');
   await waitReady(page);
   assert.equal(await page.locator('#language').inputValue(),'hinglish');
   assert.deepEqual(errors,[]);
   console.log('PASS editor 390px: forced pack failure, retry, actual English/Hindi pack initialization, cleanup, simulated microphone start/cancel');
  } finally { await context.close(); }
  {
   const {page,context,errors}=await pageFor(224);
   try {
    await page.setViewportSize({width:224,height:88});
    await page.addInitScript(()=>{
     window.chimes=0;
     window.Voice={
      startSession:id=>window.micResult(id,true),stop(){},expand(){},notice(){},recovery(){},
      chime:()=>window.chimes++,insert:s=>{window.sent=s;return false},
      retryPaste:()=>{window.retried=true;return true}
     };
    });
    await page.goto(base+'/dictate.html?bubble');
    await waitReady(page);
    await page.evaluate(()=>window.bubbleGesture('tap'));
    await page.waitForFunction(()=>state==='recording');
    assert.equal(await page.evaluate(()=>window.chimes),1);
    await page.locator('#cancel').click();
    assert(await page.evaluate(()=>state==='ready'&&!window.sent));
    await page.evaluate(()=>window.bubbleGesture('hold'));
    await page.waitForFunction(()=>state==='recording');
    await page.evaluate(()=>{
     // Substitute a fixed recognition result for this bridge-level test.
     worker.postMessage=()=>{};
     window.bubbleGesture('release');
     if(state!=='finishing')throw Error('Hold did not end on release');
     return complete('command uppercase hello world');
    });
    assert.equal(await page.evaluate(()=>window.sent),'HELLO WORLD');
    await page.setViewportSize({width:224,height:48});
    await page.locator('#retryPaste').click();
    assert(await page.evaluate(()=>window.retried&&!document.body.classList.contains('recovery')));
    assert.deepEqual(errors,[]);
    console.log('PASS Android bridge tap, hold, chime, cancel, voice command and Paste retry');
   } finally {await context.close();}
  }
 } finally {await browser.close();await new Promise(r=>server.close(r));}
})().catch(error=>{console.error(error);server.close();process.exitCode=1;});
