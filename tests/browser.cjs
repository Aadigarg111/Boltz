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
 const browser=await chromium.launch({args:['--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream']});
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
    assert.equal(m.links.length,6);
    assert(m.links.every(x=>x?.startsWith('https://github.com/Aadigarg111/Boltz/releases/download/')),'Bad release link');
    assert.equal(await page.locator('#nav a[href="tools.html"]').count(),1);
    assert.equal(await page.locator('#nav a[href="developers.html"]').count(),1);
    assert.equal(await page.locator('.cta a[href="dictate.html"]').count(),1);
    const productRoutes=[['studio.html','Boltz Studio · Local transcription','Audio Studio'],['image-tools.html','Boltz Image Lab · Private image tools','Image Lab'],['audio-tools.html','Boltz Audio Lab · Private audio tools','Audio Lab'],['document-tools.html','Boltz Document Lab · Images to PDF','Document Lab'],['developers.html','Developers — Boltz','Build with Boltz']];
    assert.deepEqual(await page.locator('[data-product-link]').evaluateAll(els=>els.map(e=>e.getAttribute('href'))),productRoutes.map(x=>x[0]));
    const productBoxes=await page.locator('[data-product-link]').evaluateAll(els=>els.map(e=>{const r=e.getBoundingClientRect();return {x:r.left,y:r.top,r:r.right,b:r.bottom,w:r.width,h:r.height,overflow:e.scrollWidth>e.clientWidth+1}}));
    assert(productBoxes.every(b=>b.x>=-1&&b.r<=width+1&&b.w>=44&&b.h>=44&&!b.overflow),'Workspace cards clipped at '+width);
    for(let i=0;i<productBoxes.length;i++)for(let j=i+1;j<productBoxes.length;j++){
      const a=productBoxes[i],b=productBoxes[j];assert(a.r<=b.x+1||b.r<=a.x+1||a.b<=b.y+1||b.b<=a.y+1,'Workspace overlap at '+width);
    }
    for(const [, ,name] of productRoutes)assert.equal(await page.getByRole('link',{name,exact:true}).count(),1,'Missing accessible product name '+name);
    for(const [file,title] of [['tools.html','Tools — Boltz'],...productRoutes]){
      const res=await page.request.get(base+'/'+file);assert.equal(res.status(),200,'Missing real tool '+file);
      assert((await res.text()).includes('<title>'+title+'</title>'),'Wrong page '+file);
    }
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
     assert(await page.locator('#nav a[href="tools.html"]').isVisible());assert(await page.locator('#nav a[href="developers.html"]').isVisible());
     await page.locator('#menu').click();
     assert.equal(await page.locator('#menu').getAttribute('aria-expanded'),'false');
     if(width===390){await page.locator('#menu').click();await page.locator('#nav a[href="tools.html"]').click();await page.waitForURL(base+'/tools.html');assert.equal(await page.title(),'Tools — Boltz');await page.goBack();}
    }else{
     assert(await page.locator('#nav a[href="tools.html"]').isVisible());assert(await page.locator('#nav a[href="developers.html"]').isVisible());
    }
    if(width===1280){
     await page.locator('#play').click();
     assert(await page.locator('#play').evaluate(e=>e.classList.contains('playing')));
     await page.waitForFunction(()=>!document.querySelector('#play').classList.contains('playing'),{},{timeout:10000});
     assert.equal(await page.locator('#dictation').textContent(),'Let’s meet at five for coffee.');
    }
    if(width===390){
      for(const [file,title,name] of productRoutes){
        await page.getByRole('link',{name,exact:true}).click();
        await page.waitForURL(base+'/'+file);assert.equal(await page.title(),title,'Wrong product entry '+name);
        await page.goBack();
      }
    }
    assert.deepEqual(errors,[]);
    console.log('PASS landing viewport '+width+'px; downloads, interactive examples, five real product links, card bounds, keyboard navigation');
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
   await page.locator('#cancel').click();
   await page.waitForFunction(()=>document.querySelector('#status')?.textContent==='Cancelled',{},{timeout:15000});
   assert.equal(await page.locator('#mic').isEnabled(),true);
   await page.locator('#language').selectOption('hinglish');
   await waitReady(page);
   assert.equal(await page.locator('#language').inputValue(),'hinglish');
   assert.deepEqual(errors,[]);
   console.log('PASS editor 390px: forced pack failure, retry, actual English/Hindi pack initialization, cleanup, simulated microphone start/cancel');
  } finally { await context.close(); }
 } finally {await browser.close();await new Promise(r=>server.close(r));}
})().catch(error=>{console.error(error);server.close();process.exitCode=1;});
