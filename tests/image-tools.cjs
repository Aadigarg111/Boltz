'use strict';
const { chromium }=require('playwright');
const assert=require('node:assert/strict'),http=require('node:http'),fs=require('node:fs'),path=require('node:path');
const root=path.resolve('web');
const types={'.html':'text/html','.css':'text/css','.js':'application/javascript','.png':'image/png','.woff2':'font/woff2','.svg':'image/svg+xml'};
const server=http.createServer((req,res)=>{
 const p=path.join(root,new URL(req.url,'http://localhost').pathname);
 if(req.method!=='GET'||!p.startsWith(root+path.sep)||!fs.existsSync(p)){res.writeHead(404).end();return}
 res.setHeader('Content-Type',types[path.extname(p)]||'application/octet-stream');res.end(fs.readFileSync(p));
});
const red=[255,0,0,255],green=[0,255,0,255],blue=[0,0,255,255],yellow=[255,255,0,255];
(async()=>{
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const origin='http://127.0.0.1:'+server.address().port,browser=await chromium.launch({headless:true});
 try{
  const page=await browser.newPage({viewport:{width:360,height:850}}),bad=[],errors=[];
  page.on('pageerror',e=>errors.push(e.message));page.on('request',r=>{if((!r.url().startsWith(origin+'/')&&!r.url().startsWith('blob:'))||r.method()!=='GET')bad.push(r.url())});
  await page.route('**/*',r=>r.request().url().startsWith(origin+'/')||r.request().url().startsWith('blob:')?r.continue():r.abort());
  await page.goto(origin+'/image-tools.html');
  const loadImage=async (name,buffer)=>{
   await page.locator('#file').setInputFiles({name,mimeType:'image/png',buffer});
   await page.waitForFunction(()=>!document.querySelector('#controls').disabled);
  };
  const fixture=Buffer.from(await page.evaluate(()=>{
   let c=document.createElement('canvas');c.width=100;c.height=80;let x=c.getContext('2d');x.fillStyle='#ff0000';x.fillRect(0,0,50,80);x.fillStyle='#0000ff';x.fillRect(50,0,50,80);return c.toDataURL('image/png').split(',')[1];
  }),'base64');
  async function exported(format){
   await page.locator('#format').selectOption(format);
   await page.locator('#generate').click();await page.locator('#download').waitFor({state:'visible'});
   const [download]=await Promise.all([page.waitForEvent('download'),page.locator('#download').click()]);
   const bytes=Array.from(fs.readFileSync(await download.path()));
   const out=await page.evaluate(async({bytes,format})=>{
    const b=new Blob([new Uint8Array(bytes)],{type:format}),im=await createImageBitmap(b),c=document.createElement('canvas');c.width=im.width;c.height=im.height;const ctx=c.getContext('2d');ctx.drawImage(im,0,0);
    const corners=[[.25,.25],[.75,.25],[.25,.75],[.75,.75]].map(([x,y])=>Array.from(ctx.getImageData(Math.floor(x*im.width),Math.floor(y*im.height),1,1).data));
    return {type:b.type,w:im.width,h:im.height,corners,size:b.size};
   },{bytes,format});
   return {...out,bytes,filename:download.suggestedFilename()};
  }
  const outputSize=async(w,h)=>{
   assert.equal(await page.locator('#w').inputValue(),String(w));assert.equal(await page.locator('#h').inputValue(),String(h));
  };
  const pixels=async(expected,w,h)=>{
   const preview=await page.locator('#preview').evaluate(c=>{
    const ctx=c.getContext('2d');return [[.25,.25],[.75,.25],[.25,.75],[.75,.75]].map(([x,y])=>Array.from(ctx.getImageData(Math.floor(x*c.width),Math.floor(y*c.height),1,1).data));
   });
   assert.deepEqual(preview,expected,'Preview must match transformed output orientation');
   const out=await exported('image/png');assert.equal(out.w,w);assert.equal(out.h,h);assert.deepEqual(out.corners,expected);
  };
  // Keep existing crop, aspect-lock, output signatures and exact color coverage.
  await loadImage('fixture.png',fixture);
  await page.locator('#x').fill('50');await page.locator('#cw').fill('50');await page.locator('#w').fill('25');await outputSize(25,40);
  for(const format of ['image/png','image/jpeg','image/webp']){
   const out=await exported(format);assert(out.filename.startsWith('fixture-boltz.'));assert.equal(out.type,format);assert.equal(out.w,25);assert.equal(out.h,40);assert(out.corners.every(p=>p[2]>220&&p[0]<40&&p[1]<40));assert(out.size>0&&out.bytes.length>0);
   if(format==='image/png')assert.equal(Buffer.from(out.bytes.slice(1,4)).toString(),'PNG');
   if(format==='image/jpeg')assert.equal(out.bytes[0]*256+out.bytes[1],65535-39);
   if(format==='image/webp')assert.equal(Buffer.from(out.bytes.slice(8,12)).toString(),'WEBP');
  }
  // Unequal dimensions and four individually colored quadrants reveal rotation
  // direction, flip axes, transform ordering, and accidental distortion.
  const pattern=Buffer.from(await page.evaluate(()=>{
   const c=document.createElement('canvas');c.width=100;c.height=80;const x=c.getContext('2d');
   for(const [color,left,top] of [['#ff0000',0,0],['#00ff00',50,0],['#0000ff',0,40],['#ffff00',50,40]]){x.fillStyle=color;x.fillRect(left,top,50,40);}
   return c.toDataURL('image/png').split(',')[1];
  }),'base64');
  await loadImage('orientation.png',pattern);await outputSize(100,80);
  await pixels([red,green,blue,yellow],100,80);
  await page.locator('#rotate-right').click();assert.equal(await page.locator('#download').isVisible(),false,'Stale download invalidated on transform');
  await outputSize(80,100);await pixels([blue,red,yellow,green],80,100);
  await page.locator('#flip-h').click();await pixels([red,blue,green,yellow],80,100);
  await page.locator('#flip-v').click();await pixels([green,yellow,red,blue],80,100);
  await page.locator('#reset-orientation').click();await outputSize(100,80);await pixels([red,green,blue,yellow],100,80);
  await page.locator('#rotate-left').click();await outputSize(80,100);await pixels([green,yellow,red,blue],80,100);
  await page.locator('#rotate-right').click();await outputSize(100,80);await pixels([red,green,blue,yellow],100,80);
  // Centered presets operate on displayed orientation and retain source coordinates.
  await page.locator('#preset').selectOption('1:1');assert.equal(await page.locator('#x').inputValue(),'10');assert.equal(await page.locator('#cw').inputValue(),'80');await outputSize(80,80);
  await page.locator('#rotate-right').click();await page.locator('#preset').selectOption('16:9');
  assert.equal(await page.locator('#x').inputValue(),'27');assert.equal(await page.locator('#y').inputValue(),'0');assert.equal(await page.locator('#cw').inputValue(),'45');assert.equal(await page.locator('#ch').inputValue(),'80');
  await outputSize(80,45);await page.locator('#w').fill('40');await outputSize(40,23);
  await page.locator('#flip-h').click();await outputSize(40,23);
  let out=await exported('image/png');assert.equal(out.w,40);assert.equal(out.h,23);
  await page.locator('#reset').click();await outputSize(80,100);
  await page.locator('#lock').uncheck();await page.locator('#w').fill('30');await page.locator('#h').fill('20');
  await page.locator('#rotate-right').click();await outputSize(20,30);
  await page.locator('#x').fill('100');assert(await page.locator('#generate').isDisabled());
  await page.locator('#reset').click();assert(await page.locator('#generate').isEnabled());
  // Rotation must preserve PNG transparency and JPEG's documented white fill.
  const transparent=Buffer.from(await page.evaluate(()=>{
   const c=document.createElement('canvas');c.width=40;c.height=40;const x=c.getContext('2d');x.fillStyle='#ff0000';x.fillRect(0,0,20,20);return c.toDataURL('image/png').split(',')[1];
  }),'base64');
  await loadImage('alpha.png',transparent);await page.locator('#rotate-right').click();
  out=await exported('image/png');assert.deepEqual(out.corners[1],red);assert.equal(out.corners[0][3],0);assert.equal(out.corners[2][3],0);
  out=await exported('image/jpeg');assert(out.corners[0].every(v=>v>240));assert(out.corners[1][0]>230&&out.corners[1][1]<30);
  for(const width of [320,360,390,768,1440]){
   await page.setViewportSize({width,height:850});assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'Overflow at '+width);
   assert(await page.locator('#rotate-right').evaluate(e=>e.getBoundingClientRect().height>=44),'Transform target too small');
  }
  const oversized=Buffer.from(fixture);oversized.writeUInt32BE(100000,16);await page.locator('#file').setInputFiles({name:'bomb.png',mimeType:'image/png',buffer:oversized});await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('safe limit'));assert(await page.locator('#reset').isDisabled());assert(await page.locator('#generate').isDisabled());
  await page.locator('#file').setInputFiles({name:'bad.jpg',mimeType:'image/jpeg',buffer:Buffer.alloc(64)});await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('malformed'));
  assert.equal(bad.length,0);assert.deepEqual(errors,[]);
  console.log('PASS: crop/resize, exact PNG/JPEG/WebP downloads, four-color rotation + composable view-relative flipping, orientation-aware presets and aspect lock, PNG alpha/JPEG white fill, stale-download invalidation, limits, no uploads, five mobile/desktop widths');
 }finally{await browser.close();server.close()}
})().catch(e=>{console.error(e);process.exit(1)});
