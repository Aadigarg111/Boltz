// Real Chromium regression for the dictation entry point; generated local speech only.
'use strict';
const {chromium}=require('playwright'),assert=require('node:assert/strict'),http=require('node:http');
const fs=require('node:fs'),fsp=require('node:fs/promises'),os=require('node:os'),path=require('node:path');
const {createHash}=require('node:crypto'),{synth}=require('../api/engine.cjs');
const dist=path.resolve(process.argv[2]||'dist');
const types={'.html':'text/html; charset=utf-8','.js':'application/javascript','.css':'text/css','.wasm':'application/wasm','.bin':'application/octet-stream','.svg':'image/svg+xml','.woff2':'font/woff2','.png':'image/png','.webmanifest':'application/manifest+json'};
const server=http.createServer(async(req,res)=>{
 try{
  const url=new URL(req.url,'http://localhost'),file=path.resolve(dist,'.'+decodeURIComponent(url.pathname));
  if(!file.startsWith(dist+path.sep)){res.writeHead(403).end();return;}
  const data=await fsp.readFile(file);
  res.writeHead(200,{'Content-Type':types[path.extname(file)]||'application/octet-stream','Content-Length':data.length});
  res.end(data);
 }catch{res.writeHead(404).end();}
});
const speech='Let us meet tomorrow morning.';
function captureFile(temp){
 // Generate privately with the project's existing Flite TTS, then pad to let
 // Chromium's recording open/finish without clipping; no committed audio fixture.
 const original=synth(speech),header=Buffer.from(original.subarray(0,44));
 const pcm=Buffer.concat([Buffer.alloc(16000),original.subarray(44),Buffer.alloc(32000)]);
 header.writeUInt32LE(36+pcm.length,4);header.writeUInt32LE(pcm.length,40);
 const file=path.join(temp,'synthetic.wav');fs.writeFileSync(file,Buffer.concat([header,pcm]));return file;
}
function validTamper(bytes){
 // Same-size, still-valid WebAssembly is important: size/magic/validate alone
 // cannot detect this mismatch. Flip an expendable data/custom section byte.
 const bad=Buffer.from(bytes);
 for(let i=bad.length-1;i>bad.length-4096;i--){
  bad[i]^=1;
  if(WebAssembly.validate(bad)){assert.notEqual(createHash('sha256').update(bad).digest('hex'),createHash('sha256').update(bytes).digest('hex'));return bad;}
  bad[i]^=1;
 }
 throw Error('Could not produce same-size valid-but-unpinned WASM test asset');
}
const waitReady=page=>page.waitForFunction(()=>/^Ready/.test(document.querySelector('#status')?.textContent||'')&&!document.querySelector('#mic')?.disabled,{},{timeout:150000});
async function dictate(page){
 await page.locator('#mic').click();
 await page.waitForFunction(()=>document.querySelector('#status')?.textContent==='Listening…',{},{timeout:15000});
 await page.waitForFunction(()=>{
  const t=document.querySelector('#elapsed')?.textContent||'';
  const [m,s]=t.split(':').map(Number);return m*60+s>=4;
 },{},{timeout:15000});
 await page.locator('#mic').click();
 await page.waitForFunction(()=>!document.querySelector('#mic')?.disabled&&document.querySelector('#mic span')?.textContent==='Start dictation'&&!document.body.classList.contains('on'),{},{timeout:60000});
 assert.match(await page.locator('#out').inputValue(),/let us meet tomorrow morning/i,'Real Chromium mic/worker path must transcribe the synthetic sentence');
}
(async()=>{
 const temp=fs.mkdtempSync(path.join(os.tmpdir(),'boltz-model-loader-'));
 let listening=false;
 try{
  const capture=captureFile(temp),fast=fs.readFileSync(path.join(dist,'fast.wasm')),standard=fs.readFileSync(path.join(dist,'tinyasr.wasm')),badStandard=validTamper(standard);
  assert.equal(badStandard.length,standard.length);
  assert(WebAssembly.validate(badStandard),'tampered fixture must still validate as WASM');
  await new Promise(r=>server.listen(0,'127.0.0.1',r));listening=true;
  const base='http://127.0.0.1:'+server.address().port;
  async function withPage(test){
   const browser=await chromium.launch({executablePath:process.env.BOLTZ_CHROMIUM_EXECUTABLE||undefined,args:['--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream','--use-file-for-fake-audio-capture='+capture+'%noloop']});
   try{
    const context=await browser.newContext({viewport:{width:390,height:850},serviceWorkers:'block',permissions:['microphone']});
    await context.route('**/*',route=>route.request().url().startsWith(base+'/')?route.continue():route.abort());
    const page=await context.newPage(),errors=[],requested=[];
    page.on('pageerror',e=>errors.push(e.message));
    page.on('request',r=>{const name=new URL(r.url()).pathname;if(name.endsWith('.wasm'))requested.push(name);});
    try{await test(page,requested);assert.deepEqual(errors,[]);}
    finally{await context.close();}
   }finally{await browser.close();}
  }
  // Missing optimized asset uses the pinned standard engine and performs real inference.
  await withPage(async(page,requested)=>{
   await page.route('**/fast.wasm',r=>r.fulfill({status:404,body:'Missing'}));
   await page.goto(base+'/dictate.html?lang=en',{waitUntil:'domcontentloaded'});
   await waitReady(page);assert.deepEqual(requested,['/fast.wasm','/tinyasr.wasm']);
   await dictate(page);
   console.log('PASS missing fast WASM → pinned standard → real synthetic speech');
  });
  // Truncated optimized asset is rejected even though HTTP status is successful.
  await withPage(async(page,requested)=>{
   await page.route('**/fast.wasm',r=>r.fulfill({status:200,contentType:'application/wasm',body:fast.subarray(0,fast.length/2)}));
   await page.goto(base+'/dictate.html?lang=en',{waitUntil:'domcontentloaded'});
   await waitReady(page);assert.deepEqual(requested,['/fast.wasm','/tinyasr.wasm']);
   await dictate(page);
   console.log('PASS truncated fast WASM → pinned standard → real synthetic speech');
  });
  // Both assets unusable: never instantiate even same-size valid-but-unpinned WASM.
  await withPage(async(page,requested)=>{
   let corrupted=true;
   await page.route('**/fast.wasm',r=>r.fulfill({status:404,body:'Missing'}));
   await page.route('**/tinyasr.wasm',r=>corrupted?r.fulfill({status:200,contentType:'application/wasm',body:badStandard}):r.continue());
   await page.goto(base+'/dictate.html?lang=en',{waitUntil:'domcontentloaded'});
   await page.waitForFunction(()=>document.querySelector('#status')?.textContent.includes('Tap to retry'),{},{timeout:90000});
   assert.match(await page.locator('#status').textContent(),/integrity check failed/i);
   assert.equal(await page.locator('#mic').isEnabled(),true);
   assert.deepEqual(requested,['/fast.wasm','/tinyasr.wasm']);
   corrupted=false;await page.locator('#mic').click();await waitReady(page);
   assert.deepEqual(requested,['/fast.wasm','/tinyasr.wasm','/fast.wasm','/tinyasr.wasm']);
   console.log('PASS valid-but-unpinned standard WASM rejected; retry loads restored pin');
  });
  // Supported intact optimized engine remains the first path; no extra fallback download.
  await withPage(async(page,requested)=>{
   const supported=await page.evaluate(data=>WebAssembly.validate(Uint8Array.from(atob(data),c=>c.charCodeAt(0))),fast.toString('base64'));
   await page.goto(base+'/dictate.html?lang=en',{waitUntil:'domcontentloaded'});
   await waitReady(page);
   assert.deepEqual(requested,supported?['/fast.wasm']:['/fast.wasm','/tinyasr.wasm']);
   console.log('PASS intact engine uses fast when supported, otherwise the pinned standard');
  });
 }finally{
  if(listening)await new Promise(r=>server.close(r));
  fs.rmSync(temp,{recursive:true,force:true});
 }
})().catch(error=>{console.error(error);process.exitCode=1;});
