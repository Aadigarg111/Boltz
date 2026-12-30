// Run against staged site using pinned Playwright from CI.
const { chromium }=require('playwright'),assert=require('node:assert/strict'),http=require('node:http'),fs=require('node:fs/promises'),path=require('node:path');
const dist=path.resolve(process.argv[2]||'dist');
const mime={'.html':'text/html; charset=utf-8','.js':'application/javascript','.css':'text/css','.woff2':'font/woff2','.svg':'image/svg+xml'};
const server=http.createServer(async(req,res)=>{try{const name=decodeURIComponent(new URL(req.url,'http://localhost').pathname),file=path.resolve(dist,'.'+name);if(!file.startsWith(dist+path.sep)){res.writeHead(403).end();return}const bytes=await fs.readFile(file);res.writeHead(200,{'Content-Type':mime[path.extname(file)]||'application/octet-stream'}).end(bytes)}catch{res.writeHead(404).end()}});
(async()=>{
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const base='http://127.0.0.1:'+server.address().port;
 const browser=await chromium.launch();
 try{
  for(const width of [320,360,390,768,900,1280,1440]){
   const context=await browser.newContext({viewport:{width,height:850},serviceWorkers:'block',permissions:['clipboard-read','clipboard-write']});
   const page=await context.newPage(),errors=[],requests=[],failed=[];
   page.on('pageerror',e=>errors.push(e.message));page.on('request',r=>requests.push(r.url()));page.on('response',r=>{if(!r.ok())failed.push(r.url())});
   // Never request an external URL or a local speech API.
   await context.route('**/*',route=>route.request().url().startsWith(base+'/')?route.continue():route.abort());
   try{
    await page.goto(base+'/developers.html',{waitUntil:'networkidle'});
    await page.evaluate(()=>document.fonts.ready);
    assert.equal(await page.title(),'Developers — Boltz');
    const dimensions=await page.evaluate(()=>({screen:document.documentElement.clientWidth,scroll:document.documentElement.scrollWidth}));
    assert(dimensions.scroll<=dimensions.screen+1,'Page overflow: '+width+' '+JSON.stringify(dimensions));
    assert.equal(await page.locator('.endpoint').count(),3);assert.equal(await page.locator('.pricing article').count(),4);
    const expectPaths=['/v1/transcribe','/v1/speech','/v1/usage'];
    assert.deepEqual(await page.locator('.method code').allTextContents(),expectPaths);
    assert.equal(await page.locator('.copy').count(),6);
    for(const button of await page.locator('.copy').all()){
     const id=await button.getAttribute('data-copy'),expected=await page.locator('#'+id).textContent();
     await button.click();
     // Clipboard.writeText is asynchronous. Wait for the actual success signal
     // from the UI before asserting both the label and exact clipboard contents.
     await page.locator(`.copy[data-copy="${id}"][data-copied="true"]`).waitFor({state:'visible',timeout:5000});
     assert.equal(await button.textContent(),'Copied');
     assert.equal(await page.evaluate(()=>navigator.clipboard.readText()),expected,'Clipboard mismatch '+id);
    }
    assert.match(await page.locator('#stt-code').textContent(),/--data-binary @speech\.pcm/);
    assert.match(await page.locator('#tts-code').textContent(),/reply\.wav/);
    assert.match(await page.locator('#key-code').textContent(),/node api\/keys\.cjs create free/);
    assert.equal(await page.locator('a[href*="127.0.0.1"]').count(),0);
    await page.locator('nav a[href="#plans"]').click();assert.equal(await page.evaluate(()=>location.hash),'#plans');
    assert(await page.locator('#plans h2').isVisible());
    const links=await page.locator('a[href]').evaluateAll(els=>els.map(e=>e.getAttribute('href')));
    assert(links.includes('https://github.com/Aadigarg111/Boltz/blob/main/api/openapi.json'));
    assert(links.includes('https://github.com/Aadigarg111/Boltz/blob/main/api/README.md'));
    assert.deepEqual(errors,[]);assert.deepEqual(failed,[]);
    assert(requests.every(r=>r.startsWith(base+'/')&&!r.includes('/v1/')),'Unexpected network request');
    await page.locator('header a.logo').click();await page.waitForURL(base+'/index.html');
    console.log('PASS developer docs '+width+'px: responsive, all six clipboard examples exact, API paths, navigation, no API calls or JS errors');
   }finally{await context.close()}
  }
 }finally{await browser.close();await new Promise(r=>server.close(r))}
})().catch(e=>{console.error(e);server.close();process.exitCode=1});
