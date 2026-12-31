'use strict';
// Render the exact source landing into real Chromium at desktop and mobile
// widths. No speech/model load, external calls, or fake asset generation.
const {chromium}=require('playwright');
const assert=require('node:assert/strict'),http=require('node:http'),fs=require('node:fs/promises'),path=require('node:path');
const root=path.resolve('web'),out=path.resolve(process.argv[2]||'visual-evidence');
const types={'.html':'text/html; charset=utf-8','.css':'text/css','.js':'application/javascript','.png':'image/png','.svg':'image/svg+xml','.woff2':'font/woff2'};
const server=http.createServer(async(req,res)=>{try{
 const u=new URL(req.url,'http://127.0.0.1'),file=path.resolve(root,'.'+(u.pathname==='/'?'/index.html':u.pathname));
 if(!file.startsWith(root+path.sep))throw Error('invalid');
 const body=await fs.readFile(file);res.writeHead(200,{'Content-Type':types[path.extname(file)]||'application/octet-stream'});res.end(body);
}catch{res.writeHead(404).end()}});
(async()=>{
 await fs.mkdir(out,{recursive:true});await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const base='http://127.0.0.1:'+server.address().port;
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
 try{
  for(const width of [390,1280]){
   const c=await browser.newContext({viewport:{width,height:900},reducedMotion:'reduce'});await c.route('**/*',r=>r.request().url().startsWith(base+'/')?r.continue():r.abort());
   const page=await c.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
   try{
    await page.goto(base+'/',{waitUntil:'load'});await page.evaluate(()=>document.fonts.ready);
    assert.equal(await page.locator('.marks a').count(),6);
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    await page.screenshot({path:path.join(out,'hero-'+width+'.png'),animations:'disabled'});
    await page.locator('#downloads').screenshot({path:path.join(out,'platforms-'+width+'.png'),animations:'disabled'});
    const cards=await page.locator('.marks a').evaluateAll(es=>es.map(e=>{const r=e.getBoundingClientRect();return {title:e.textContent,w:Math.round(r.width),h:Math.round(r.height)}}));
    assert(cards.every(c=>c.w>=44&&c.h>=44));assert.deepEqual(errors,[]);
    console.log('Visual evidence '+width+'px '+JSON.stringify(cards));
   }finally{await c.close()}
  }
 }finally{await browser.close();await new Promise(r=>server.close(r))}
})().catch(e=>{console.error(e);server.close();process.exitCode=1});
