const $=id=>document.getElementById(id), desktop=window.boltz, android=window.Voice, ime=location.search.includes('keyboard'), native=!!(android||desktop)
const keys=['style','language','filler','commands','remember','dictionary','snippets','auto']
const read=key=>{try{return JSON.parse(localStorage.getItem('bz-'+key))}catch{return null}}
const save=(key,v)=>{try{localStorage.setItem('bz-'+key,JSON.stringify(v))}catch{statusText('Local storage unavailable')}}
const field=k=>$(k).type==='checkbox'?'checked':'value'
const settings=()=>Object.fromEntries(keys.map(k=>[k,$(k)[field(k)]]))
const statusText=t=>$('status').textContent=t
const out=$('out'),mic=$('mic')
let volatilePack=false
const readyMessage=()=>volatilePack?'Ready · Low storage, pack available for this session only':'Ready offline'
let state='idle',active='',worker,stream,context,node,shortcut=false,startText='',timer,generation=0,raw=''
function mode(next,msg){
 state=next;statusText(msg)
 const recording=state==='recording',busy=state!=='ready'
 document.body.classList.toggle('on',recording)
 mic.disabled=busy&&!recording
 $('cancel').hidden=!recording
 $('language').disabled=recording||state==='finishing'
 for(const id of ['erase','format','gear','showHistory'])$(id).disabled=busy
 out.readOnly=busy||ime
 mic.querySelector('span').textContent=recording?(ime?'Insert':'Finish'):(ime?'Speak':'Start dictation')
}
function restore(){
 for(const k of keys){
  const v=read(k)
  if(v!==null)$(k)[field(k)]=v
  $(k).onchange=()=>{save(k,$(k)[field(k)]);if(k==='language')prepare()}
 }
}
restore()
const packs={'en-ru-uk':'en-ru-uk.tzf.gz','hi-mr-ur':'hi-mr-ur.tzf.gz'}
async function resource(path){
 const res=await fetch(path)
 if(!res.ok)throw Error('Cannot load '+path)
 return new Uint8Array(await res.arrayBuffer())
}
async function model(name){
 let data
 if(native)data=await resource('models/'+name+'.bin')
 else{
  const cache=await caches.open('boltz-voice-1'),key='./models/'+name
  const found=await cache.match(key)
  if(found)data=new Uint8Array(await found.arrayBuffer())
  else{
   statusText('Downloading the offline language pack…')
   const r=await fetch('https://dkaraush.github.io/tinyasr/models/'+name)
   if(!r.ok)throw Error('Language pack download failed')
   data=new Uint8Array(await r.arrayBuffer())
   if(data[0]!==31)throw Error('Invalid pack')
   try{await cache.put(key,new Response(data))}
   catch(error){
    if(error.name!=='QuotaExceededError')throw error
    // Evict only an unused Boltz pack. Never clear user history or unrelated caches.
    if(name.includes('.tzf')){
      for(const f of Object.values(packs))if(f!==name)await cache.delete('./models/'+f)
    }
    try{await cache.put(key,new Response(data))}catch{volatilePack=true}
   }
  }
 }
 return data
}
function workerBody(){
 let engine
 const unpack=async data=>new Uint8Array(await new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer())
 self.onmessage=async({data:d})=>{
  try{
   if(d.type==='load'){
    const [vad,model,para]=await Promise.all(d.files.map(unpack))
    engine=new SpeechEngine(d.wasm,vad,model,para)
    postMessage({type:'ready'})
   }
   if(d.type==='start')engine.start(d.lang)
   if(d.type==='audio')postMessage({type:'text',text:engine.push(d.data)})
   if(d.type==='finish')postMessage({type:'done',text:engine.finish()})
   if(d.type==='cancel')engine.cancel()
  }catch(e){postMessage({type:'error',text:e.message})}
 }
}
function fail(message){
 endAudio();volatilePack=false;active='';worker?.terminate();worker=null;mode('failed',message+' · Tap to retry')
 mic.disabled=false;mic.querySelector('span').textContent='Retry'
}
async function prepare(){
 const gen=++generation
 const key=['hi','hinglish','mr','ur'].includes($('language').value)?'hi-mr-ur':'en-ru-uk'
 if(active===key&&worker){mode('ready',readyMessage());return}
 volatilePack=false;active='';worker?.terminate();worker=null
 mode('loading','Loading TinyASR…')
 try{
  const [wasm, ...files]=await Promise.all([resource('fast.wasm').then(b=>WebAssembly.validate(b)?b:resource('tinyasr.wasm')),model('silero_vad.onnx.gz'),model(packs[key]),model('tinypar.tpar.gz')])
  if(gen!==generation)return
  const url=URL.createObjectURL(new Blob([SpeechEngine.toString(),'\n(',workerBody.toString(),')()'],{type:'text/javascript'}))
  const w=worker=new Worker(url)
  w.onerror=()=>{if(w===worker)fail('Update your browser or Android System WebView')}
  w.onmessage=({data:d})=>{
   if(w!==worker)return
   if(d.type==='ready'){URL.revokeObjectURL(url);active=key;mode('ready',readyMessage());return}
   if(d.type==='error'){fail(d.text);return}
   if(state!=='recording'&&state!=='finishing')return
   if(d.type==='text'&&d.text){out.value=startText+d.text;out.scrollTop=out.scrollHeight}
   if(d.type==='done')complete(d.text)
  }
  w.postMessage({type:'load',wasm,files},[wasm,...files].map(b=>b.buffer))
 }catch(e){if(gen===generation)fail(native?'Model unavailable. Check your installation.':'Connect once to load the voice pack. '+e.message)}
}
function push(a){if(state==='recording')worker.postMessage({type:'audio',data:a},[a.buffer])}
window.onPcm=s=>{
 if(state!=='recording')return
 const bytes=Uint8Array.from(atob(s),c=>c.charCodeAt(0))
 push(Float32Array.from(new Int16Array(bytes.buffer),x=>x/32768))
}
function endAudio(){
 clearInterval(timer);node?.disconnect();node=null
 stream?.getTracks().forEach(t=>t.stop());stream=null
 context?.close().catch(()=>{});context=null
 android?.stop()
}
async function start(global=false){
 if(state!=='ready')return
 shortcut=global;mode('starting','Opening microphone…');$('language').disabled=true
 try{
  if(android){
   if(!android.start())throw Error('Allow the microphone in the Boltz app and try again.')
  }else{
   context=new AudioContext({sampleRate:16000})
   await context.resume()
   stream=await navigator.mediaDevices.getUserMedia({audio:{channelCount:1,noiseSuppression:true,echoCancellation:true}})
   const source=context.createMediaStreamSource(stream)
   node=context.createScriptProcessor(1024,1,1)
   node.onaudioprocess=e=>push(e.inputBuffer.getChannelData(0).slice())
   source.connect(node);node.connect(context.destination)
  }
  worker.postMessage({type:'start',lang:$('language').value==='hinglish'?'hi':$('language').value})
  startText=global||ime?'':out.value+(out.value?'\n':'')
  out.value=startText;mode('recording','Listening…')
  let secs=0;timer=setInterval(()=>{secs++;statusText('Listening · '+Math.floor(secs/60)+':'+String(secs%60).padStart(2,'0'))},1000)
  desktop?.listening(true)
 }catch(e){endAudio();mode('ready','Microphone unavailable. '+e.message)}
}
function stop(cancel=false){
 if(state!=='recording')return
 endAudio();desktop?.listening(false)
 worker.postMessage({type:cancel?'cancel':'finish'})
 if(cancel){out.value=startText.trimEnd();mode('ready','Cancelled')}
 else mode('finishing','Finishing…')
}
function complete(text){
 raw=text
 const opts=settings(),s=clean(text,opts)
 out.value=startText+s
 mode('ready',s?readyMessage():'No speech detected')
 if(!s)return
 if(opts.remember)save('history',[s,...read('history')||[]].slice(0,30))
 if(ime){if(android.insert(s))out.value='';else statusText('No active text field')}
 if(shortcut&&opts.auto)desktop.paste(s).then(statusText).catch(()=>statusText('Paste failed. Copy the transcript manually.'))
}
mic.onclick=()=>state==='failed'?prepare():state==='recording'?stop():start()
$('cancel').onclick=()=>stop(true)
$('format').onclick=()=>out.value=clean(out.value,settings())
$('erase').onclick=()=>{out.value='';raw=''}
$('copy').onclick=async()=>{try{if(!out.value)return;if(android)android.copy(out.value);else await navigator.clipboard.writeText(out.value);statusText('Copied')}catch{out.select();statusText('Select Copy in the text menu')}}
$('gear').onclick=()=>$('panel').showModal()
$('showHistory').onclick=()=>{
 const items=$('items');items.replaceChildren()
 const history=read('history')||[]
 if(!history.length)items.textContent='No saved dictations. Enable local history in Settings.'
 for(const t of history){
  const b=document.createElement('button');b.textContent=t;b.onclick=()=>{out.value=t;$('historyPanel').close()};items.append(b)
 }
 $('historyPanel').showModal()
}
$('clearHistory').onclick=()=>{save('history',[]);$('items').textContent='History deleted.'}
document.addEventListener('keydown',e=>{if(e.key==='Escape')stop(true)})
if(native)$('home').removeAttribute('href')
if(desktop){
 $('hint').textContent=desktop.shortcut+' · Toggle dictation from another app'
 $('autoLabel').hidden=false;$('desktopNote').textContent='Auto-paste replaces your clipboard. Keep the intended field focused until the text appears.'
 desktop.toggle(()=>state==='recording'?stop():start(true))
}
if(android){
 $('enable').hidden=ime;$('enable').onclick=()=>android.setup()
 if(ime){
  document.body.className='ime';$('other').hidden=$('backspace').hidden=false
  $('other').onclick=()=>{stop(true);android.switchKeyboard()};$('backspace').onclick=()=>android.remove()
  window.keyboardHidden=()=>{stop(true);out.value=''}
  window.keyboardShown=()=>{restore();if(state==='ready')prepare()}
 }
}
if(!native&&'serviceWorker' in navigator)navigator.serviceWorker.register('./sw.js').catch(()=>statusText('Browser could not cache the app'))
prepare()
