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
function clearExport(){revision++;if(outputURL)URL.revokeObjectURL(outputURL);outputURL=null;$('download').hidden=true;$('download').removeAttribute('href');$('result').textContent='Nothing exported yet.'}
function status(s){$('status').textContent=s}
function readInt(id){let v=$(id).valueAsNumber;if(!Number.isInteger(v))throw Error('Enter whole pixel values.');return v}
function crop(){let x=readInt('x'),y=readInt('y'),w=readInt('cw'),h=readInt('ch');if(x<0||y<0||w<1||h<1||x+w>bitmap.width||y+h>bitmap.height)throw Error('Crop must stay inside the source image.');return {x,y,w,h}}
function setCrop(){for(let [id,n] of Object.entries({x:0,y:0,cw:bitmap.width,ch:bitmap.height,w:bitmap.width,h:bitmap.height}))$(id).value=n; $('x').max=bitmap.width-1;$('y').max=bitmap.height-1;$('cw').max=bitmap.width;$('ch').max=bitmap.height;preview()}
function preview(){clearExport();if(!bitmap)return;try{let c=crop(),scale=Math.min(1,800/c.w,450/c.h),canvas=$('preview');canvas.width=Math.max(1,Math.round(c.w*scale));canvas.height=Math.max(1,Math.round(c.h*scale));canvas.getContext('2d').drawImage(bitmap,c.x,c.y,c.w,c.h,0,0,canvas.width,canvas.height);canvas.hidden=false;status('Ready. Adjust crop and output settings.')}catch(e){status(e.message);$('preview').hidden=true}}
$('file').addEventListener('change',async()=>{let token=++loading;clearExport();if(bitmap)bitmap.close();bitmap=null;src=null;$('preview').hidden=true;$('controls').disabled=$('export').disabled=true;let file=$('file').files[0];if(!file){status('Select an image.');return}try{if(!file.size||file.size>limit)throw Error('Choose an image below 20 MB.');status('Decoding image locally…');let buf=await file.arrayBuffer(),info=inspectImage(buf);let img=await createImageBitmap(new Blob([buf],{type:info.mime}));if(token!==loading){img.close();return}try{dimensions(img.width,img.height)}catch(e){img.close();throw e}bitmap=img;src=file;$('source').textContent=file.name+' · '+img.width+' × '+img.height+' · '+(file.size/1024).toFixed(1)+' KB';$('controls').disabled=$('export').disabled=false;setCrop()}catch(e){if(token===loading)status(e.message||'Image could not be decoded.')}});
for(let id of ['x','y','cw','ch'])$(id).addEventListener('input',()=>{try{let c=crop();if($('lock').checked){$('w').value=c.w;$('h').value=c.h}}catch{}preview()});
for(let id of ['w','h'])$(id).addEventListener('input',()=>{clearExport();if($('lock').checked&&bitmap)try{let c=crop();if(id==='w')$('h').value=Math.max(1,Math.round(readInt('w')*c.h/c.w));else $('w').value=Math.max(1,Math.round(readInt('h')*c.w/c.h))}catch{}});
$('lock').addEventListener('change',()=>{clearExport();if($('lock').checked&&bitmap)try{let c=crop();$('h').value=Math.max(1,Math.round(readInt('w')*c.h/c.w))}catch{}});
$('reset').onclick=()=>{if(bitmap)setCrop()};
$('format').onchange=()=>{clearExport();$('quality').disabled=$('format').value==='image/png'};
$('quality').oninput=()=>{clearExport();$('q').textContent=$('quality').value+'%'};
$('generate').onclick=async()=>{clearExport();let token=revision;if(!bitmap)return;try{let c=crop(),d=dimensions(readInt('w'),readInt('h')),type=$('format').value,cv=document.createElement('canvas');cv.width=d.w;cv.height=d.h;let ctx=cv.getContext('2d');if(type==='image/jpeg'){ctx.fillStyle='#fff';ctx.fillRect(0,0,d.w,d.h)}ctx.drawImage(bitmap,c.x,c.y,c.w,c.h,0,0,d.w,d.h);let blob=await new Promise(resolve=>cv.toBlob(resolve,type,Number($('quality').value)/100));cv.width=cv.height=1;if(token!==revision)return;if(!blob||blob.type!==type)throw Error('This browser cannot encode the selected format.');outputURL=URL.createObjectURL(blob);let ext={'image/png':'png','image/jpeg':'jpg','image/webp':'webp'}[type];$('download').href=outputURL;$('download').download=(src.name.replace(/\.[^.]+$/,'')||'image')+'-boltz.'+ext;$('download').hidden=false;$('result').textContent=d.w+' × '+d.h+' · '+type+' · '+(blob.size/1024).toFixed(1)+' KB ('+Math.round(blob.size/src.size*100)+'% of original)';status('Export ready.')}catch(e){status(e.message||'Export failed.')}};
window.addEventListener('pagehide',e=>{if(e.persisted)return;if(bitmap)bitmap.close();clearExport()});