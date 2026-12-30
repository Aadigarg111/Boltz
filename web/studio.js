const $=id=>document.getElementById(id), file=$('file'), player=$('player'), status=$('status'), progress=$('progress'), cues=[];
let worker=null, objectURL=null, generation=0, busy=false;
const controls=()=>{$('go').disabled=busy||!file.files[0];$('cancel').disabled=!busy;file.disabled=$('lang').disabled=busy;};
function exportsState(){const disabled=!cues.some(c=>c.text.trim());$('copy').disabled=disabled;document.querySelectorAll('[data-format]').forEach(b=>b.disabled=disabled);$('count').textContent=cues.length+' cue'+(cues.length===1?'':'s');}
function clear(){cues.length=0;$('cues').replaceChildren();exportsState();progress.value=0;}
function end(){worker?.terminate();worker=null;busy=false;controls();}
function abort(){generation++;end();status.textContent='Cancelled. Completed cues remain editable and exportable.';}
$('cancel').onclick=abort;
file.onchange=()=>{
  generation++;end();clear();
  if(objectURL)URL.revokeObjectURL(objectURL);objectURL=null;player.removeAttribute('src');player.hidden=true;
  const f=file.files[0];$('filename').textContent=f?f.name:'Choose a browser-supported audio file';
  if(f&&f.size>StudioCore.MAX_BYTES){status.textContent='File exceeds 50 MB.';file.value='';controls();return;}
  if(f){objectURL=URL.createObjectURL(f);player.src=objectURL;player.hidden=false;status.textContent='Ready. Choose a language and transcribe.';}else status.textContent='Select a recording.';
  controls();
};
function addCue(c){
  if(!cues.length)$('cues').replaceChildren();
  cues.push(c);
  const row=document.createElement('div');row.className='cue';
  const seek=document.createElement('button');seek.className='secondary';seek.textContent=StudioCore.stamp(c.start,'.').slice(0,-4)+' – '+StudioCore.stamp(c.end,'.').slice(0,-4);
  seek.onclick=()=>{player.currentTime=c.start;player.play().catch(()=>{});};
  const edit=document.createElement('textarea');edit.value=c.text;edit.setAttribute('aria-label','Caption '+cues.length);edit.oninput=()=>{c.text=edit.value;exportsState();};
  row.append(seek,edit);$('cues').append(row);exportsState();
}
$('go').onclick=async()=>{
  const f=file.files[0];if(!f||busy)return;
  const id=++generation;clear();busy=true;controls();status.textContent='Decoding your recording…';
  let ctx;
  try{
    if(f.size>StudioCore.MAX_BYTES||!f.size)throw Error('Invalid file size');
    ctx=new AudioContext();
    const decoded=await ctx.decodeAudioData(await f.arrayBuffer());
    if(id!==generation)return;
    if(!decoded.duration||decoded.duration>StudioCore.MAX_SECONDS)throw Error('Audio must be between 0 and 5 minutes');
    const render=new OfflineAudioContext(1,Math.ceil(decoded.duration*StudioCore.RATE),StudioCore.RATE);
    const source=render.createBufferSource();source.buffer=decoded;source.connect(render.destination);source.start();
    const mono=new Float32Array((await render.startRendering()).getChannelData(0));
    if(id!==generation)return;
    worker=new Worker('studio-worker.js');
    worker.onerror=()=>{if(id===generation){end();status.textContent='Worker failed. A current browser and voice pack are required.';}};
    worker.onmessage=({data:d})=>{
      if(id!==generation)return;
      if(d.type==='status')status.textContent=d.text;
      if(d.type==='cue'){progress.value=Math.floor(d.progress*100);if(d.cue)addCue(d.cue);status.textContent='Transcribing locally · '+progress.value+'%';}
      if(d.type==='done'){end();progress.value=100;status.textContent=cues.length?'Done. Review and export your captions.':'No speech recognized. Try clearer audio or another language.';}
      if(d.type==='error'){end();status.textContent='Could not finish: '+d.text+' · Completed cues are retained.';}
    };
    worker.postMessage({audio:mono,language:$('lang').value},[mono.buffer]);
  }catch(e){if(id===generation){end();status.textContent='Cannot transcribe this file: '+e.message;}}
  finally{ctx?.close().catch(()=>{});}
};
$('copy').onclick=async()=>{try{await navigator.clipboard.writeText(StudioCore.exportCues(cues,'txt'));status.textContent='Transcript copied.';}catch{status.textContent='Clipboard unavailable; use TXT download.';}};
document.querySelectorAll('[data-format]').forEach(b=>b.onclick=()=>{
  const fmt=b.dataset.format,url=URL.createObjectURL(new Blob([StudioCore.exportCues(cues,fmt)],{type:fmt==='vtt'?'text/vtt':'text/plain;charset=utf-8'}));
  const a=document.createElement('a');a.href=url;a.download='boltz-transcript.'+fmt;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
});
exportsState();controls();
