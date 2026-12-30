importScripts('engine.js','studio-core.js');
const packs={en:'en-ru-uk',ru:'en-ru-uk',uk:'en-ru-uk',hi:'hi-mr-ur',mr:'hi-mr-ur',ur:'hi-mr-ur'};
async function bytes(url,model=false){
  const cache=model?await self.caches?.open('boltz-voice-2').catch(()=>null):null;
  const hit=await cache?.match(url);
  if(hit){const data=new Uint8Array(await hit.arrayBuffer());if(data[0]===31&&data[1]===139)return data;}
  const r=await fetch(url,{signal:AbortSignal.timeout(120000)});
  if(!r.ok)throw Error('Cannot load '+url+' ('+r.status+')');
  const data=new Uint8Array(await r.arrayBuffer());
  if(model){if(data[0]!==31||data[1]!==139)throw Error('Invalid model file');try{await cache?.put(url,new Response(data))}catch{}}
  return data;
}
async function unpack(url){const data=await bytes(url,true);return new Uint8Array(await new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());}
self.onmessage=async({data:{audio,language,startFrame=0}})=>{
 try{
   if(!Object.hasOwn(packs,language)||!(audio instanceof Float32Array)||!audio.length||audio.length>StudioCore.MAX_SECONDS*StudioCore.RATE)throw Error('Invalid audio or language');
   if(!Number.isInteger(startFrame)||startFrame<0||startFrame>=audio.length||startFrame%StudioCore.WINDOW!==0)throw Error('Invalid resume checkpoint');
   postMessage({type:'status',text:'Loading local voice pack. First use needs a connection…'});
   let wasm=await bytes('fast.wasm');if(!WebAssembly.validate(wasm))wasm=await bytes('tinyasr.wasm');
   const [vad,model,para]=await Promise.all(['silero_vad.onnx.gz',packs[language]+'.tzf.gz','tinypar.tpar.gz'].map(n=>unpack('./models/'+n+'.bin')));
   const engine=new SpeechEngine(wasm,vad,model,para);
   postMessage({type:'status',text:'Transcribing on this device…'});
   StudioCore.recognize(engine,audio,language,result=>postMessage({type:'cue',...result}),startFrame);
   postMessage({type:'done'});
 }catch(e){postMessage({type:'error',text:e.message||'Recognition failed'});}
};
