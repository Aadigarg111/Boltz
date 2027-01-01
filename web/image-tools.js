'use strict';
const $=id=>document.getElementById(id);
const limit=20*1024*1024, maxPixels=16000000,maxSide=8192;
let bitmap=null,src=null,outputURL=null,revision=0,loading=0;
const invalid=()=>{throw Error('Unsupported or malformed image.')};
function dimensions(w,h){if(!Number.isInteger(w)||!Number.isInteger(h)||w<1||h<1||w>maxSide||h>maxSide||w*h>maxPixels)throw Error('Image dimensions exceed the safe limit.');return {w,h}}
function inspectImage(buf){
 const b=new Uint8Array(buf),v=new DataView(buf),ascii=(i,n)=>String.fromCharCode(...b.slice(i,i+n)),u24=i=>b[i]+b[i+1]*256+b[i+2]*65536;
 if(b.length<24)invalid();
 if(b[0]===137&&ascii(1,3)==='PNG'&&ascii(12,4)==='IHDR'){
  for(let i=8;i+12<=b.length;){let n=v.getUint32(i);if(n>b.length-i-12)invalid();if(ascii(i+4,4)==='acTL')throw Error('Animated PNG is not supported.');i+=n+12}
  return {...dimensions(v.getUint32(16),v.getUint32(20)),mime:'image/png'};
 }
 if(b[0]===255&&b[1]===216){
  let i=2;
  while(i+4<b.length){if(b[i++]!==255)invalid();while(b[i]===255)i++;let m=b[i++];if(m===218||m===217)break;if(m===1||(m>=208&&m<=215))continue;if(i+2>b.length)invalid();let n=v.getUint16(i);if(n<2||i+n>b.length)invalid();if([192,193,194,195,197,198,199,201,202,203,205,206,207].includes(m)){if(n<8)invalid();return {...dimensions(v.getUint16(i+5),v.getUint16(i+3)),mime:'image/jpeg'}}i+=n}
  invalid();
 }
 if(ascii(0,4)==='RIFF'&&ascii(8,4)==='WEBP'){
  if(v.getUint32(4,true)+8>b.length)invalid();let found=null;
  for(let i=12;i+8<=b.length;){let n=v.getUint32(i+4,true),k=ascii(i,4),p=i+8;if(p+n>b.length)invalid();
   if(k==='ANIM'||k==='ANMF')throw Error('Animated WebP is not supported.');
   if(k==='VP8X'){if(n<10)invalid();if(b[p]&2)throw Error('Animated WebP is not supported.');found=dimensions(u24(p+4)+1,u24(p+7)+1)}
   if(k==='VP8 '){if(n<10||b[p+3]!==157||b[p+4]!==1||b[p+5]!==42)invalid();let d=dimensions(v.getUint16(p+6,true)&16383,v.getUint16(p+8,true)&16383);if(!found)found=d}
   if(k==='VP8L'){if(n<5||b[p]!==47)invalid();let a=v.getUint32(p+1,true),d=dimensions((a&16383)+1,((a>>>14)&16383)+1);if(!found)found=d}
   i=p+n+(n&1)
  }if(found)return {...found,mime:'image/webp'};
 }
 invalid();
}
// Orthonormal 2×2 transforms in canvas (downward-y) coordinates. Compose on
// the left so every control acts on the current preview, not on hidden source axes.
const identity=[1,0,0,1],left=[0,-1,1,0],right=[0,1,-1,0],flipH=[-1,0,0,1],flipV=[1,0,0,-1];
let transform=identity.slice();
function multiply([a,b,c,d],[e,f,g,h]){return [a*e+c*f,b*e+d*f,a*g+c*h,b*g+d*h]}
const swapped=()=>transform[0]===0;
const oriented=({w,h})=>swapped()?{w:h,h:w}:{w,h};
const isIdentity=()=>transform.every((n,i)=>n===identity[i]);
function render(canvas,c,d,type){
 canvas.width=d.w;canvas.height=d.h;
 const ctx=canvas.getContext('2d');
 if(type==='image/jpeg'){ctx.fillStyle='#fff';ctx.fillRect(0,0,d.w,d.h)}
 const axes=swapped()?{w:d.h,h:d.w}:d;
 ctx.translate(d.w/2,d.h/2);ctx.transform(...transform,0,0);
 ctx.drawImage(bitmap,c.x,c.y,c.w,c.h,-axes.w/2,-axes.h/2,axes.w,axes.h);
}
function clearExport(){
 revision++;
 if(outputURL)URL.revokeObjectURL(outputURL);
 outputURL=null;$('download').hidden=true;$('download').removeAttribute('href');
 $('result').textContent='Nothing exported yet.';
}
const status=s=>$('status').textContent=s;
function readInt(id){let v=$(id).valueAsNumber;if(!Number.isInteger(v))throw Error('Enter whole pixel values.');return v}
function crop(){
 let x=readInt('x'),y=readInt('y'),w=readInt('cw'),h=readInt('ch');
 if(x<0||y<0||w<1||h<1||x+w>bitmap.width||y+h>bitmap.height)throw Error('Crop must stay inside the source image.');
 return {x,y,w,h};
}
function nativeSize(c){let d=oriented(c);$('w').value=d.w;$('h').value=d.h}
function setCropFields(c){for(const [id,n] of Object.entries({x:c.x,y:c.y,cw:c.w,ch:c.h}))$(id).value=n}
function setCrop(){
 const c={x:0,y:0,w:bitmap.width,h:bitmap.height};
 setCropFields(c);nativeSize(c);$('preset').value='full';
 $('x').max=bitmap.width-1;$('y').max=bitmap.height-1;$('cw').max=bitmap.width;$('ch').max=bitmap.height;
 preview();
}
function preview(){
 clearExport();
 if(!bitmap)return;
 try{
  const c=crop(),d=oriented(c),scale=Math.min(1,800/d.w,450/d.h),canvas=$('preview');
  render(canvas,c,{w:Math.max(1,Math.round(d.w*scale)),h:Math.max(1,Math.round(d.h*scale))});
  canvas.hidden=false;$('preview-info').hidden=false;
  $('preview-info').textContent=d.w+' × '+d.h+' px crop · '+(isIdentity()?'Original orientation':'Transformed orientation');
  $('generate').disabled=false;status('Ready. Adjust crop, orientation and output settings.');
 }catch(e){status(e.message);$('preview').hidden=$('preview-info').hidden=true;$('generate').disabled=true}
}
function centeredCrop(value){
 if(!bitmap||value==='custom')return;
 if(value==='full'){setCrop();return;}
 let [a,b]=value.split(':').map(Number);
 if(!Number.isInteger(a)||!Number.isInteger(b)||a<1||b<1)return;
 // The controls describe the final oriented image, but source coordinates stay
 // fixed. Choose the largest exact ratio in whole pixels where possible.
 if(swapped())[a,b]=[b,a];
 const k=Math.floor(Math.min(bitmap.width/a,bitmap.height/b));
 let w,h;
 if(k>=1){w=a*k;h=b*k}
 else if(bitmap.width*b>=bitmap.height*a){h=bitmap.height;w=Math.max(1,Math.min(bitmap.width,Math.round(h*a/b)))}
 else{w=bitmap.width;h=Math.max(1,Math.min(bitmap.height,Math.round(w*b/a)))}
 const c={x:Math.floor((bitmap.width-w)/2),y:Math.floor((bitmap.height-h)/2),w,h};
 setCropFields(c);if($('lock').checked)nativeSize(c);preview();
}
function changeOrientation(action){
 if(!bitmap)return;
 const oldSwap=swapped();
 transform=action?multiply(action,transform):identity.slice();
 if(oldSwap!==swapped()){
  const w=$('w').value,h=$('h').value;$('w').value=h;$('h').value=w;
  if($('preset').value!=='full')$('preset').value='custom';
 }
 preview();
}
$('file').addEventListener('change',async()=>{
 const token=++loading;clearExport();
 if(bitmap)bitmap.close();bitmap=null;src=null;transform=identity.slice();
 $('preview').hidden=$('preview-info').hidden=true;
 $('controls').disabled=$('export').disabled=true;
 $('source').textContent='Up to 20 MB, 16 megapixels, 8192 pixels per side. Animated input is not supported.';
 const file=$('file').files[0];if(!file){status('Select an image.');return}
 try{
  if(!file.size||file.size>limit)throw Error('Choose an image below 20 MB.');
  status('Decoding image locally…');
  const buf=await file.arrayBuffer(),info=inspectImage(buf);
  const img=await createImageBitmap(new Blob([buf],{type:info.mime}));
  if(token!==loading){img.close();return}
  try{dimensions(img.width,img.height)}catch(e){img.close();throw e}
  bitmap=img;src=file;
  $('source').textContent=file.name+' · '+img.width+' × '+img.height+' · '+(file.size/1024).toFixed(1)+' KB';
  $('controls').disabled=$('export').disabled=false;setCrop();
 }catch(e){if(token===loading)status(e.message||'Image could not be decoded.')}
});
$('preset').onchange=()=>centeredCrop($('preset').value);
for(const id of ['x','y','cw','ch'])$(id).addEventListener('input',()=>{
 $('preset').value='custom';try{const c=crop();if($('lock').checked)nativeSize(c)}catch{}preview();
});
for(const id of ['w','h'])$(id).addEventListener('input',()=>{
 clearExport();if($('lock').checked&&bitmap)try{
  const d=oriented(crop());
  if(id==='w')$('h').value=Math.max(1,Math.round(readInt('w')*d.h/d.w));
  else $('w').value=Math.max(1,Math.round(readInt('h')*d.w/d.h));
 }catch{}
});
$('lock').addEventListener('change',()=>{
 clearExport();if($('lock').checked&&bitmap)try{const d=oriented(crop());$('h').value=Math.max(1,Math.round(readInt('w')*d.h/d.w))}catch{}
});
$('reset').onclick=()=>{if(bitmap)setCrop()};
$('rotate-left').onclick=()=>changeOrientation(left);
$('rotate-right').onclick=()=>changeOrientation(right);
$('flip-h').onclick=()=>changeOrientation(flipH);
$('flip-v').onclick=()=>changeOrientation(flipV);
$('reset-orientation').onclick=()=>changeOrientation(null);
$('format').onchange=()=>{clearExport();$('quality').disabled=$('format').value==='image/png'};
$('quality').oninput=()=>{clearExport();$('q').textContent=$('quality').value+'%'};
$('generate').onclick=async()=>{
 clearExport();const token=revision;if(!bitmap)return;
 try{
  const c=crop(),d=dimensions(readInt('w'),readInt('h')),type=$('format').value,cv=document.createElement('canvas');
  status('Creating export locally…');render(cv,c,d,type);
  const blob=await new Promise(resolve=>cv.toBlob(resolve,type,Number($('quality').value)/100));
  cv.width=cv.height=1;if(token!==revision)return;
  if(!blob||blob.type!==type)throw Error('This browser cannot encode the selected format.');
  outputURL=URL.createObjectURL(blob);
  const ext={'image/png':'png','image/jpeg':'jpg','image/webp':'webp'}[type];
  $('download').href=outputURL;$('download').download=(src.name.replace(/\.[^.]+$/,'')||'image')+'-boltz.'+ext;
  $('download').hidden=false;
  $('result').textContent=d.w+' × '+d.h+' · '+type+' · '+(blob.size/1024).toFixed(1)+' KB ('+Math.round(blob.size/src.size*100)+'% of original)';
  status('Export ready.');
 }catch(e){if(token===revision)status(e.message||'Export failed.')}
};
window.addEventListener('pagehide',e=>{if(e.persisted)return;loading++;if(bitmap)bitmap.close();bitmap=null;src=null;clearExport()});
