'use strict';
// Full editor through real staged assets + a deterministic browser fake mic.
// The speech fixture is generated locally in CI; no personal audio is used.
const { chromium }=require('playwright');
const assert=require('node:assert/strict'),http=require('node:http'),fs=require('node:fs/promises'),path=require('node:path');
const {createReadStream}=require('node:fs'),{once}=require('node:events');
const {setTimeout:delay}=require('node:timers/promises');
const dist=path.resolve(process.argv[2]||'dist'),fixture=path.resolve(process.argv[3]||'editor-voice.wav'),out=path.resolve(process.argv[4]||'editor-visual-evidence');
const types={'.html':'text/html; charset=utf-8','.js':'application/javascript','.css':'text/css','.wasm':'application/wasm','.bin':'application/octet-stream','.svg':'image/svg+xml','.woff2':'font/woff2','.png':'image/png','.webmanifest':'application/manifest+json'};
const server=http.createServer(async(req,res)=>{
 try{
  const u=new URL(req.url,'http://127.0.0.1'),file=path.resolve(dist,'.'+(u.pathname==='/'?'/index.html':decodeURIComponent(u.pathname)));
  if(req.method!=='GET'||!file.startsWith(dist+path.sep)){res.writeHead(403).end();return}
  const stat=await fs.stat(file);if(!stat.isFile()){res.writeHead(404).end();return}
  res.writeHead(200,{'Content-Type':types[path.extname(file)]||'application/octet-stream','Content-Length':stat.size,'Cache-Control':'no-store'});
  if(u.pathname.includes('/models/en-ru-uk.tzf.gz.bin')){
   // Slow the real pinned language pack slightly to make progress observable.
   // Never substitute fabricated speech model bytes.
   for await(const chunk of createReadStream(file,{highWaterMark:512*1024})){
    if(res.destroyed)return;if(!res.write(chunk))await once(res,'drain');await delay(20);
   }res.end();
  }else res.end(await fs.readFile(file));
 }catch{if(!res.headersSent)res.writeHead(404);res.end()}
});
(async()=>{
 await fs.access(fixture);await fs.mkdir(out,{recursive:true});await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const base='http://127.0.0.1:'+server.address().port;
 const browser=await chromium.launch({args:['--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream','--use-file-for-fake-audio-capture='+fixture]});
 const context=await browser.newContext({viewport:{width:320,height:840},permissions:['microphone'],serviceWorkers:'block',reducedMotion:'reduce'});
 const errors=[],outside=[];
 await context.route('**/*',r=>{const req=r.request(),u=req.url();if(req.method()!=='GET'||(!u.startsWith(base+'/')&&!u.startsWith('blob:'+base+'/'))){outside.push(u);return r.abort()}return r.continue()});
 const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));
 const ready=()=>page.waitForFunction(()=>/^Ready/.test(document.querySelector('#status')?.textContent||'')&&!document.querySelector('#mic')?.disabled,{},{timeout:150000});
 const listening=()=>page.waitForFunction(()=>document.querySelector('#status')?.textContent==='Listening…'&&document.body.classList.contains('on'),{},{timeout:20000});
 const liveWords=()=>page.waitForFunction(()=>/meet|tomorrow|morning/i.test(document.querySelector('#out').value)&&document.querySelector('#status').textContent==='Listening…',{},{timeout:60000});
 async function bounds(width){
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'Horizontal overflow '+width);
  const targets=await page.locator('#showHistory,#gear,#language,#style,#erase,#format,#export,#copy,#mic').evaluateAll(es=>es.map(e=>{const r=e.getBoundingClientRect();return {id:e.id,x:r.left,r:r.right,w:r.width,h:r.height}}));
  assert(targets.every(t=>t.x>=-1&&t.r<=width+1&&t.w>=44&&t.h>=44),'Small or clipped control '+width+': '+JSON.stringify(targets));
 }
 try{
  await page.goto(base+'/dictate.html?lang=en',{waitUntil:'domcontentloaded'});
  const observed=await page.waitForFunction(()=>{const p=document.querySelector('#progress'),s=document.querySelector('#status');return !p.hidden&&p.value>0&&p.value<100&&s.textContent.includes(p.value+'%')&&s.textContent.includes(' MB')?s.textContent:false},{},{timeout:90000});
  const loading=await observed.jsonValue();assert.match(loading,/Loading voice pack · \d+%/);
  assert.equal(await page.getByRole('progressbar',{name:'Voice pack download',exact:true}).count(),1);
  assert(await page.locator('#mic').isDisabled());await page.screenshot({path:path.join(out,'loading-320.png')});
  await ready();await bounds(320);
  assert(!await page.locator('#progress').isVisible());
  for(const width of [320,390,768,1280]){await page.setViewportSize({width,height:840});await bounds(width)}
  await page.setViewportSize({width:390,height:840});
  await page.locator('#gear').click();
  const settings=page.getByRole('dialog',{name:'Settings',exact:true});assert(await settings.isVisible());
  assert(await settings.locator('input#remember').isEnabled());
  assert(await settings.evaluate(e=>{const r=e.getBoundingClientRect();return r.left>=0&&r.right<=innerWidth+1&&r.top>=0&&r.bottom<=innerHeight+1}));
  await page.screenshot({path:path.join(out,'settings-390.png')});
  await settings.getByRole('button',{name:'Done',exact:true}).click();assert(!(await settings.isVisible()));
  assert.equal(await page.evaluate(()=>document.activeElement.id),'gear');
  await page.locator('#showHistory').click();const history=page.getByRole('dialog',{name:'History',exact:true});
  assert(await history.isVisible());assert.match(await history.locator('#items').textContent(),/No saved dictations/);
  await history.getByRole('button',{name:'Done',exact:true}).click();assert(!(await history.isVisible()));
  await page.setViewportSize({width:320,height:840});
  await page.locator('#out').fill('Keep this.');
  await page.getByRole('button',{name:'Start dictation',exact:true}).click();await listening();
  const finish=page.getByRole('button',{name:'Finish',exact:true}),cancel=page.getByRole('button',{name:'Cancel',exact:true});
  assert(await finish.isVisible()&&await cancel.isVisible(),'Mobile recording must have named visible actions');
  assert.equal(await finish.innerText(),'Finish');
  const controls=await page.locator('#cancel,#mic,#meter,#elapsed').evaluateAll(es=>es.map(e=>{const r=e.getBoundingClientRect();return {id:e.id,x:r.left,y:r.top,r:r.right,b:r.bottom,w:r.width,h:r.height}}));
  assert(controls.every(e=>e.x>=-1&&e.r<=321),'Recording control clipped');assert(controls.filter(e=>e.id==='cancel'||e.id==='mic').every(e=>e.h>=44&&e.w>=44));
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  await liveWords();const partial=await page.locator('#out').inputValue();assert.match(partial,/Keep this\./);
  assert.equal(await page.locator('#status').textContent(),'Listening…','Live text must arrive before stopping');
  await page.screenshot({path:path.join(out,'recording-320.png')});
  await cancel.click();await page.waitForFunction(()=>document.querySelector('#status').textContent==='Cancelled');
  assert.equal(await page.locator('#out').inputValue(),'Keep this.');
  await page.getByRole('button',{name:'Start dictation',exact:true}).click();await listening();await liveWords();await finish.click();
  await ready();assert.match(await page.locator('#out').inputValue(),/Keep this\.[\s\S]*(meet|tomorrow|morning)/i);
  await page.setViewportSize({width:1280,height:840});await page.screenshot({path:path.join(out,'ready-1280.png')});
  assert.deepEqual(errors,[]);assert.deepEqual(outside,[]);
  console.log('PASS real editor: '+loading+' observed, pinned model ready, touch targets at 4 widths, named dialogs and focus return, synthetic microphone words visible while Listening, mobile Finish/Cancel, cancel preserves prior text, finish retains speech, no external transfer.');
 }finally{await context.close();await browser.close();await new Promise(r=>server.close(r))}
})().catch(e=>{console.error(e);server.close();process.exitCode=1});
