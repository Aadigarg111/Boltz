const $=id=>document.getElementById(id), C=AudioLabCore, fields=['start','end','threshold','silence','reset','channels','gain','normalize','create'];
let data=null, generation=0, srcURL=null,outURL=null,busy=false,wavePeaks=null;
const controls=()=>{for(const id of fields)$(id).disabled=busy||!data;$('file').disabled=busy;};
function revokeOutput(){if(outURL)URL.revokeObjectURL(outURL);outURL=null;$('preview').removeAttribute('src');$('preview').hidden=true;$('download').removeAttribute('href');$('download').hidden=true;$('output').textContent='Nothing exported yet.';}
function range(){return C.clipBounds(Number($('start').value),Number($('end').value),data.length,data.sampleRate);}
function draw(){
 const c=$('wave'),ctx=c.getContext('2d'),w=c.width,h=c.height;ctx.clearRect(0,0,w,h);ctx.fillStyle='#101113';ctx.fillRect(0,0,w,h);ctx.strokeStyle='#46484c';ctx.beginPath();ctx.moveTo(0,h/2);ctx.lineTo(w,h/2);ctx.stroke();
 if(!data)return;
 let lo=0,hi=data.length;try{[lo,hi]=range();}catch{}
 ctx.fillStyle='#ff925e20';ctx.fillRect(lo/data.length*w,0,(hi-lo)/data.length*w,h);
 if(!wavePeaks){
 const arrays=Array.from({length:data.numberOfChannels},(_,i)=>data.getChannelData(i));wavePeaks=[];
 for(let x=0;x<w;x++){const a=Math.floor(x*data.length/w),b=Math.max(a+1,Math.floor((x+1)*data.length/w));let min=0,max=0;
  for(const arr of arrays)for(let j=a;j<Math.min(b,arr.length);j++){min=Math.min(min,arr[j]);max=Math.max(max,arr[j]);}
  wavePeaks.push([min,max]);
 }}
 ctx.beginPath();ctx.strokeStyle='#ff925e';
 for(let x=0;x<w;x++){const [min,max]=wavePeaks[x];ctx.moveTo(x,h/2-max*h*.44);ctx.lineTo(x,h/2-min*h*.44);}
 ctx.stroke();
}
function updateRange(){revokeOutput();if(!data){draw();return;}try{const [lo,hi]=range();$('duration').textContent=((hi-lo)/data.sampleRate).toFixed(3)+' s selected';$('create').disabled=busy;}catch(e){$('duration').textContent=e.message;$('create').disabled=true;}draw();}
$('file').onchange=async()=>{
 const id=++generation,f=$('file').files[0];data=null;wavePeaks=null;revokeOutput();if(srcURL)URL.revokeObjectURL(srcURL);srcURL=null;$('source').hidden=true;$('source').removeAttribute('src');$('details').textContent='Audio details will appear here.';$('duration').textContent='0.000 s selected';controls();draw();if(!f)return;
 if(!f.size||f.size>C.MAX_BYTES){$('status').textContent='File must be between 1 byte and 50 MB.';$('file').value='';return;}
 busy=true;controls();$('filename').textContent=f.name;$('status').textContent='Checking audio duration…';$('progress').hidden=false;$('progress').value=10;let ctx;
 try{
  // Reject an oversized recording from metadata before expensive full decode.
  srcURL=URL.createObjectURL(f);const source=$('source');
  const seconds=await new Promise((resolve,reject)=>{const timeout=setTimeout(()=>finish(Error('Unable to read audio metadata.')),10000);function finish(err){clearTimeout(timeout);source.onloadedmetadata=source.onerror=null;err?reject(err):resolve(source.duration);}source.onloadedmetadata=()=>finish();source.onerror=()=>finish(Error('Unsupported audio format.'));source.src=srcURL;source.load();});
  if(!Number.isFinite(seconds)||seconds<=0||seconds>C.MAX_SECONDS)throw Error('Audio must be between 0 and 5 minutes.');
  $('status').textContent='Decoding locally…';$('progress').value=35;ctx=new AudioContext({sampleRate:C.RATE});
  const decoded=await ctx.decodeAudioData(await f.arrayBuffer());
  if(id!==generation)return;
  if(decoded.duration>C.MAX_SECONDS||decoded.numberOfChannels>2||decoded.numberOfChannels<1)throw Error('Use mono or stereo audio under 5 minutes.');
  data=decoded;source.hidden=false;$('start').value=0;$('end').value=decoded.length/decoded.sampleRate;$('start').max=$('end').max=decoded.duration;
  $('details').textContent=decoded.duration.toFixed(3)+' s · '+decoded.sampleRate/1000+' kHz · '+(decoded.numberOfChannels===1?'Mono':'Stereo');
  $('status').textContent='Ready. Adjust the selection and export settings.';$('progress').value=100;
 }catch(e){if(srcURL)URL.revokeObjectURL(srcURL);srcURL=null;$('source').removeAttribute('src');$('status').textContent='Cannot open audio: '+e.message;}
 finally{ctx?.close().catch(()=>{});busy=false;controls();$('progress').hidden=true;updateRange();}
};
for(const id of ['start','end','channels','gain','normalize'])$(id).oninput=updateRange;
$('reset').onclick=()=>{$('start').value=0;$('end').value=data.duration;updateRange();};
$('silence').onclick=()=>{try{const [lo,hi]=range(), arrays=Array.from({length:data.numberOfChannels},(_,i)=>data.getChannelData(i)),[a,b]=C.silenceBounds(arrays,data.sampleRate,lo,hi,Number($('threshold').value));$('start').value=a/data.sampleRate;$('end').value=b/data.sampleRate;updateRange();$('status').textContent='Quiet edge regions trimmed with 50 ms padding.';}catch(e){$('status').textContent=e.message;}};
$('create').onclick=()=>{
 if(!data||busy)return;let lo,hi;try{[lo,hi]=range();}catch(e){$('output').textContent=e.message;return;}
 revokeOutput();busy=true;controls();$('output').textContent='Encoding WAV locally…';$('progress').hidden=false;$('progress').value=70;
 const mono=$('channels').value==='mono',normalize=$('normalize').checked,gainDb=Number($('gain').value);
 // Let the status paint before PCM encoding. Move the encoding off the UI thread.
 let worker;try{worker=new Worker('audio-tools-worker.js');}catch(e){busy=false;controls();$('progress').hidden=true;$('output').textContent='Cannot start encoding worker.';return;}
 function finish(){worker.terminate();busy=false;controls();$('progress').hidden=true;}
 worker.onerror=()=>{$('output').textContent='Encoding worker failed.';finish();};
 worker.onmessage=({data:d})=>{
  if(d.error){$('output').textContent=d.error;finish();return;}
  const blob=new Blob([d.buffer],{type:'audio/wav'});outURL=URL.createObjectURL(blob);$('preview').src=outURL;$('preview').hidden=false;$('download').href=outURL;$('download').hidden=false;
  $('output').textContent=d.duration.toFixed(3)+' s · '+d.frames+' frames · '+d.channels+' channel'+(d.channels===1?'':'s')+' · '+blob.size+' bytes'+(d.clipped?' · Warning: '+d.clipped+' clipped samples':'');$('progress').value=100;finish();
 };
 const arrays=Array.from({length:data.numberOfChannels},(_,i)=>new Float32Array(data.getChannelData(i).subarray(lo,hi)));
 worker.postMessage({arrays,rate:data.sampleRate,options:{mono,normalize,gainDb}},arrays.map(a=>a.buffer));
};
controls();draw();
