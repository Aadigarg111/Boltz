'use strict';
const $=id=>document.getElementById(id),limit=20*1024*1024,maxPixels=16000000,maxSide=8192,totalLimit=40*1024*1024,maxPages=12;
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

let pages=[],busy=false,revision=0,pdfURL=null;
function status(s){$('status').textContent=s}
function clearOutput(){revision++;if(pdfURL)URL.revokeObjectURL(pdfURL);pdfURL=null;$('download').hidden=true;$('download').removeAttribute('href');$('result').textContent='No PDF created.';$('progress').value=0}
function state(){ $('files').disabled=busy;$('settings').disabled=!pages.length;for(const id of ['size','orientation','margin','quality','make'])$(id).disabled=busy;$('cancel').hidden=!busy;for(const b of $('pages').querySelectorAll('button'))b.disabled=busy||b.dataset.edge==='true'}
function render(){let ol=$('pages');ol.replaceChildren();for(let [i,p] of pages.entries()){let li=document.createElement('li'),img=document.createElement('img'),detail=document.createElement('div'),name=document.createElement('strong'),info=document.createElement('span'),actions=document.createElement('div');img.src=p.thumb;img.alt='Preview of page '+(i+1);detail.className='detail';name.textContent=(i+1)+'. '+p.file.name;info.textContent=p.w+' × '+p.h+' · '+(p.file.size/1024).toFixed(1)+' KB';detail.append(name,info);actions.className='actions';for(let [label,delta] of [['Up',-1],['Down',1],['Remove',0]]){let b=document.createElement('button');b.type='button';b.textContent=label;b.setAttribute('aria-label',label+' page '+(i+1));b.dataset.edge=String(delta!==0&&(i+delta<0||i+delta>=pages.length));b.onclick=()=>{if(busy)return;clearOutput();if(delta===0){URL.revokeObjectURL(p.thumb);pages.splice(i,1)}else{[pages[i],pages[i+delta]]=[pages[i+delta],pages[i]]}render()};actions.append(b)}li.append(img,detail,actions);ol.append(li)}state()}
function asBlob(canvas,quality){return new Promise((resolve,reject)=>canvas.toBlob(b=>b&&b.type==='image/jpeg'?resolve(b):reject(Error('JPEG encoding failed.')),'image/jpeg',quality))}
async function decode(file){if(!file.size||file.size>limit)throw Error('File exceeds 20 MB.');const buf=await file.arrayBuffer(),info=inspectImage(buf),img=await createImageBitmap(new Blob([buf],{type:info.mime}));try{dimensions(img.width,img.height);return img}catch(e){img.close();throw e}}
async function jpeg(img,max,quality){let scale=Math.min(1,max/Math.max(img.width,img.height)),cv=document.createElement('canvas');cv.width=Math.max(1,Math.round(img.width*scale));cv.height=Math.max(1,Math.round(img.height*scale));let ctx=cv.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,cv.width,cv.height);ctx.drawImage(img,0,0,cv.width,cv.height);try{let blob=await asBlob(cv,quality);return {blob,w:cv.width,h:cv.height}}finally{cv.width=cv.height=1}}
$('files').onchange=async()=>{if(busy)return;let files=Array.from($('files').files);$('files').value='';if(!files.length)return;clearOutput();let total=pages.reduce((n,p)=>n+p.file.size,0),errors=[];busy=true;state();let token=revision;try{for(let file of files){if(revision!==token)break;if(pages.length>=maxPages){errors.push('Maximum 12 pages reached.');break}if(total+file.size>totalLimit){errors.push(file.name+': combined 40 MB limit.');continue}status('Preparing '+file.name+' locally…');let img;try{img=await decode(file);let t=await jpeg(img,200,.7);if(revision!==token)break;pages.push({file,w:img.width,h:img.height,thumb:URL.createObjectURL(t.blob)});total+=file.size}catch(e){errors.push(file.name+': '+e.message)}finally{img?.close()}}}finally{busy=false;render();status(errors.length?errors.join(' '):pages.length+' image(s) ready.')}}
function pdfDocument(images,paper,orientation,margin){
 let [pw,ph]=paper==='letter'?[612,792]:[595.28,841.89];if(orientation==='landscape')[pw,ph]=[ph,pw];
 const chunks=[],offsets=[0],enc=new TextEncoder();let offset=0;
 function write(v){let b=typeof v==='string'?enc.encode(v):new Uint8Array(v);chunks.push(b);offset+=b.byteLength}
 function obj(id,body,stream){offsets[id]=offset;write(id+' 0 obj\n'+body+'\n');if(stream){write('stream\n');write(stream);write('\nendstream\n')}write('endobj\n')}
 write('%PDF-1.4\n');write(new Uint8Array([37,226,227,207,211,10]));obj(1,'<< /Type /Catalog /Pages 2 0 R >>');obj(2,'<< /Type /Pages /Count '+images.length+' /Kids ['+images.map((_,i)=>(3+i*3)+' 0 R').join(' ')+'] >>');
 images.forEach((im,i)=>{let p=3+i*3,c=p+1,j=p+2,s=Math.min((pw-2*margin)/im.w,(ph-2*margin)/im.h),w=im.w*s,h=im.h*s,x=(pw-w)/2,y=(ph-h)/2;obj(p,'<< /Type /Page /Parent 2 0 R /MediaBox [0 0 '+pw+' '+ph+'] /Resources << /XObject << /Pic '+j+' 0 R >> >> /Contents '+c+' 0 R >>');const commands=enc.encode('q\n'+[w,0,0,h,x,y].map(v=>v.toFixed(3)).join(' ')+' cm\n/Pic Do\nQ\n');obj(c,'<< /Length '+commands.length+' >>',commands);obj(j,'<< /Type /XObject /Subtype /Image /Width '+im.w+' /Height '+im.h+' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length '+im.bytes.byteLength+' >>',im.bytes)});
 let start=offset;write('xref\n0 '+offsets.length+'\n0000000000 65535 f \n');for(let i=1;i<offsets.length;i++)write(String(offsets[i]).padStart(10,'0')+' 00000 n \n');write('trailer\n<< /Size '+offsets.length+' /Root 1 0 R >>\nstartxref\n'+start+'\n%%EOF\n');return new Blob(chunks,{type:'application/pdf'})
}
for(let id of ['size','orientation','margin','quality'])$(id).oninput=()=>{clearOutput();$('q').textContent=$('quality').value+'%'};
$('cancel').onclick=()=>{clearOutput();status('Cancelling after current image…')};
$('make').onclick=async()=>{if(busy||!pages.length)return;clearOutput();let token=revision,images=[],size=$('size').value,orientation=$('orientation').value,margin=Number($('margin').value),quality=Number($('quality').value)/100,total=0;busy=true;state();try{for(let i=0;i<pages.length;i++){if(token!==revision)return;status('Encoding page '+(i+1)+' of '+pages.length+'…');let img=await decode(pages[i].file);try{let j=await jpeg(img,1800,quality),bytes=await j.blob.arrayBuffer();total+=bytes.byteLength;if(total>32*1024*1024)throw Error('Encoded output exceeds 32 MB. Use lower quality or fewer pages.');images.push({w:j.w,h:j.h,bytes})}finally{img.close()}$('progress').value=100*(i+1)/pages.length}if(token!==revision)return;let pdf=pdfDocument(images,size,orientation,margin);pdfURL=URL.createObjectURL(pdf);$('download').href=pdfURL;$('download').download='boltz-document.pdf';$('download').hidden=false;$('result').textContent=pages.length+' pages · '+(pdf.size/1024).toFixed(1)+' KB · '+size.toUpperCase()+' '+orientation;status('PDF ready to download.')}catch(e){if(token===revision)status(e.message||'PDF failed.')}finally{busy=false;state();if(token!==revision)status('Cancelled. Your chosen images are still here.')}};
window.addEventListener('pagehide',e=>{if(e.persisted)return;clearOutput();for(const p of pages)URL.revokeObjectURL(p.thumb)});
