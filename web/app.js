const $=id=>document.getElementById(id), desktop=window.boltz, android=window.Voice, bubble=!!android&&location.search==='?bubble', ime=!!android&&(bubble||location.search==='?keyboard'), native=!!(android||desktop)
const keys=['style','language','filler','commands','remember','dictionary','snippets','auto']
const read=key=>{try{return JSON.parse(localStorage.getItem('bz-'+key))}catch{return null}}
const save=(key,v)=>{try{localStorage.setItem('bz-'+key,JSON.stringify(v))}catch{statusText('Local storage unavailable')}}
const field=k=>$(k).type==='checkbox'?'checked':'value'
const settings=()=>Object.fromEntries(keys.map(k=>[k,$(k)[field(k)]]))
const statusText=t=>$('status').textContent=t
const out=$('out'),mic=$('mic')
const meter=$('meter'),levels=new Array(22).fill(0)
for(const v of levels)meter.append(document.createElement('i'))
function count(){
 const value=out.value.trim(),words=value?value.split(/\s+/u).length:0
 $('counts').textContent=words+' word'+(words===1?'':'s')+' · '+out.value.length+' characters'
}
out.oninput=count
function wave(a){
 let power=0
 for(let i=0;i<a.length;i+=4)power+=a[i]*a[i]
 levels.shift();levels.push(Math.min(1,2.05*Math.sqrt(Math.sqrt(power*4/a.length))))
 for(let i=0;i<levels.length;i++)meter.children[i].style.height=(2+levels[i]*20)+'px'
}
let volatilePack=false,recordID=0,waiting=false
const readyMessage=()=>volatilePack?'Ready · Low storage, pack available for this session only':!native&&!navigator.serviceWorker?.controller?'Ready · Keep this tab open while the app caches':'Ready offline'
let state='idle',active='',worker,stream,context,node,shortcut=null,startText='',timer,generation=0,raw=''
function mode(next,msg){
 state=next;statusText(msg);desktop?.mode(next)
 if(next!=='loading')$('progress').hidden=true
 if(bubble&&next==='recording')$('live').textContent='Listening…'
 const recording=state==='recording',busy=state!=='ready'
 document.body.classList.toggle('on',recording)
 mic.disabled=busy&&!recording&&!(bubble&&state==='loading')
 $('cancel').hidden=!recording
 $('elapsed').hidden=meter.hidden=!recording
 $('style').disabled=recording||state==='finishing'
 $('export').disabled=recording||state==='finishing'
 count()
 mic.classList.remove('waiting')
 if(bubble){
   document.body.classList.toggle('quiet',read('live')===false)
   android.expand(recording)
   document.body.dataset.state=state
   mic.setAttribute('aria-label', recording?'Insert dictation':state==='failed'?'Retry':'Dictate with Boltz')
   if(state==='failed'||msg==='No speech detected'||msg.startsWith('Microphone unavailable'))android.notice(msg)
 }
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
const preference=new URLSearchParams(location.search).get('lang')
if(!native&&Array.from($('language').options).some(o=>o.value===preference)){
 $('language').value=preference
 save('language',preference)
}
const packs={'en-ru-uk':'en-ru-uk.tzf.gz','hi-mr-ur':'hi-mr-ur.tzf.gz'}
async function resource(path,signal){
 const res=await fetch(path,signal?{signal}:undefined)
 if(!res.ok)throw Error('Cannot load '+path)
 return new Uint8Array(await res.arrayBuffer())
}
// These engine pins must match scripts/engine.sha256. Browser and packaged
// runtimes use the same verified bytes; the standard engine is not a bypass.
const enginePins={
 'fast.wasm':{size:881201,sha:'02f5b68c069a71596817992adfdfeb1657e979b39fdb9463c48ecbef7acf1e1d'},
 'tinyasr.wasm':{size:885977,sha:'feaf674f85b66ff80243397f3c10f103d5eef92ffae277490601ea45af2eb0e7'}
}
async function verifiedEngine(name){
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),25000)
 try{
  const bytes=await resource(name,controller.signal),pin=enginePins[name]
  if(bytes.byteLength!==pin.size)throw Error('Incomplete speech engine: '+name)
  if(!globalThis.crypto?.subtle)throw Error('Cannot verify speech engine in this browser')
  const digest=new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))
  const hex=Array.from(digest,b=>b.toString(16).padStart(2,'0')).join('')
  if(hex!==pin.sha)throw Error('Speech engine integrity check failed: '+name)
  if(!WebAssembly.validate(bytes))throw Error('Speech engine not supported: '+name)
  return bytes
 }finally{clearTimeout(timer)}
}
async function loadEngine(){
 try{return await verifiedEngine('fast.wasm')}
 catch{return verifiedEngine('tinyasr.wasm')}
}
const sizes={'silero_vad.onnx.gz':1936861,'tinypar.tpar.gz':714848,'en-ru-uk.tzf.gz':33400935,'hi-mr-ur.tzf.gz':31845599}
function tracker(gen,pack){
 const total=sizes[pack]+1936861+714848,loaded={}
 let last=-1
 return (name,n)=>{
  if(gen!==generation||state!=='loading')return
  loaded[name]=n
  const bytes=Object.values(loaded).reduce((a,b)=>a+b,0),pct=Math.floor(bytes*100/total)
  if(pct===last)return
  last=pct
  $('progress').hidden=false;$('progress').value=pct
  statusText(pct===100?'100% · Starting speech recognition…':'Loading voice pack · '+pct+'% · '+(bytes/1e6).toFixed(1)+' / '+(total/1e6).toFixed(1)+' MB')
 }
}
async function download(key,name,track){
 const controller=new AbortController()
 let timer
 function reset(){clearTimeout(timer);timer=setTimeout(()=>controller.abort(),25000)}
 reset()
 try{
  const r=await fetch(key,{signal:controller.signal})
  if(!r.ok)throw Error('Download failed ('+r.status+')')
  const reader=r.body.getReader(),data=new Uint8Array(sizes[name])
  let n=0
  while(true){
   const {done,value}=await reader.read()
   if(done)break
   reset();data.set(value,n);n+=value.length;track(name,n)
  }
  if(n!==data.length||data[0]!==31)throw Error('Incomplete download')
  return data
 }catch(e){throw controller.signal.aborted?Error('Download stalled'):e}
 finally{clearTimeout(timer)}
}
async function model(name,track){
 let data
 if(native)data=await resource('models/'+name+'.bin')
 else{
  const cache=await window.caches?.open('boltz-voice-2').catch(()=>null),key='./models/'+name+'.bin'
  const found=await cache?.match(key)
  if(found)data=new Uint8Array(await found.arrayBuffer())
  if(data?.length===sizes[name]&&data[0]===31)track(name,data.length)
  else{
   data=await download(key,name,track)
   if(!cache){volatilePack=true;return data}
   try{await cache.put(key,new Response(data))}
   catch(error){
    if(error.name!=='QuotaExceededError'){volatilePack=true;return data}
    // Evict only an unused Boltz pack. Never clear user history or unrelated caches.
    if(name.includes('.tzf')){
      for(const f of Object.values(packs))if(f!==name)await cache.delete('./models/'+f+'.bin')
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
   if(d.type==='audio')postMessage({type:'text',id:d.id,text:engine.push(d.data)})
   if(d.type==='finish')postMessage({type:'done',id:d.id,text:engine.finish()})
   if(d.type==='cancel')engine.cancel()
  }catch(e){postMessage({type:'error',text:e.message})}
 }
}
function fail(message){
 waiting=false;endAudio();volatilePack=false;active='';worker?.terminate();worker=null;mode('failed',message+' · Tap to retry')
 mic.disabled=false;mic.querySelector('span').textContent='Retry'
}
async function prepare(){
 const gen=++generation
 const key=['hi','hinglish','mr','ur'].includes($('language').value)?'hi-mr-ur':'en-ru-uk'
 if(active===key&&worker){mode('ready',readyMessage());return}
 volatilePack=false;active='';worker?.terminate();worker=null
 mode('loading','Loading voice pack…')
 try{
  const track=tracker(gen,packs[key])
  if(!native)track('start',0)
  const [wasm, ...files]=await Promise.all([loadEngine(),model('silero_vad.onnx.gz',track),model(packs[key],track),model('tinypar.tpar.gz',track)])
  if(gen!==generation)return
  const url=URL.createObjectURL(new Blob([SpeechEngine.toString(),'\n(',workerBody.toString(),')()'],{type:'text/javascript'}))
  const w=worker=new Worker(url)
  w.onerror=()=>{if(w===worker)fail('Update your browser or Android System WebView')}
  w.onmessage=({data:d})=>{
   if(w!==worker)return
   if(d.type==='ready'){URL.revokeObjectURL(url);active=key;mode('ready',readyMessage());if(waiting){waiting=false;start()}return}
   if(d.type==='error'){fail(d.text);return}
   if(d.id!==recordID||(state!=='recording'&&state!=='finishing'))return
   if(d.type==='text'&&d.text){
    if(bubble){
     $('live').textContent=$('language').value==='hinglish'?roman(d.text):d.text
     $('live').scrollTop=$('live').scrollHeight
    }
    out.value=startText+d.text;out.scrollTop=out.scrollHeight}
   if(d.type==='done')complete(d.text)
  }
  w.postMessage({type:'load',wasm,files},[wasm,...files].map(b=>b.buffer))
 }catch(e){if(gen===generation)fail(native?'Model unavailable. Check your installation.':'Connect once to load the voice pack. '+e.message)}
}
function push(a){if(state==='recording'){wave(a);worker.postMessage({type:'audio',id:recordID,data:a},[a.buffer])}}
window.stopRecording=()=>stop(true)
if(bubble)document.addEventListener('click',()=>{if(read('vibrate')!==false)android.buzz?.()},true)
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
async function start(global=null){
 if(state!=='ready')return
 recordID++;levels.fill(0);wave(new Float32Array(4));shortcut=global;mode('starting','Opening microphone…');$('language').disabled=true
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
  if(!native&&document.hidden){endAudio();mode('ready','Cancelled');return}
  worker.postMessage({type:'start',lang:$('language').value==='hinglish'?'hi':$('language').value})
  startText=global||ime?'':out.value+(out.value?'\n':'')
  out.value=startText;mode('recording','Listening…')
  const begin=performance.now()
  const tick=()=>{
   const secs=Math.floor((performance.now()-begin)/1000)
   $('elapsed').textContent=Math.floor(secs/60)+':'+String(secs%60).padStart(2,'0')
  }
  tick();timer=setInterval(tick,250)

 }catch(e){endAudio();mode('ready','Microphone unavailable. '+e.message)}
}
function stop(cancel=false){
 if(state!=='recording')return
 endAudio()
 worker.postMessage({id:recordID,type:cancel?'cancel':'finish'})
 if(cancel){out.value=startText.trimEnd();mode('ready','Cancelled')}
 else mode('finishing','Finishing…')
}
function complete(text){
 raw=text
 const opts=settings(),s=clean(text,opts)
 out.value=startText+s
 mode('ready',s?readyMessage():'No speech detected')
 if(!s)return
 if(opts.remember)save('history',[s,...read('history')||[]].slice(0,android?300:30))
 if(ime){if(android.insert(s))out.value='';else statusText('No active text field')}
 if(shortcut&&opts.auto)desktop.paste(s,shortcut).then(statusText).catch(()=>statusText('Paste failed. Copy the transcript manually.'))
}
mic.onclick=()=>bubble&&state==='loading'?(waiting=!waiting,mic.classList.toggle('waiting',waiting)):state==='failed'?prepare():state==='recording'?stop():start()
$('cancel').onclick=()=>stop(true)
$('format').onclick=()=>{out.value=clean(out.value,settings());count()}
$('export').hidden=!!android||!!desktop
$('export').onclick=()=>{
 if(!out.value.trim())return statusText('Add text before exporting')
 const a=document.createElement('a')
 a.href=URL.createObjectURL(new Blob([out.value],{type:'text/plain;charset=utf-8'}))
 a.download='Boltz-'+new Date().toISOString().slice(0,10)+'.txt';a.click()
 setTimeout(()=>URL.revokeObjectURL(a.href),30000)
}
$('erase').onclick=()=>{out.value='';raw='';count()}
$('copy').onclick=async()=>{try{if(!out.value)return statusText('Add text before copying');if(android)android.copy(out.value);else await navigator.clipboard.writeText(out.value);statusText('Copied')}catch{out.select();statusText('Select Copy in the text menu')}}
$('gear').onclick=()=>$('panel').showModal()
$('showHistory').onclick=()=>{
 const items=$('items');items.replaceChildren()
 const history=read('history')||[]
 if(!history.length)items.textContent='No saved dictations. Enable local history in Settings.'
 for(const t of history){
  const b=document.createElement('button');b.textContent=t;b.onclick=()=>{out.value=t;count();$('historyPanel').close()};items.append(b)
 }
 $('historyPanel').showModal()
}
$('clearHistory').onclick=()=>{save('history',[]);$('items').textContent='History deleted.'}
document.addEventListener('keydown',e=>{if(e.key==='Escape')stop(true)})
if(native)$('home').removeAttribute('href')
if(desktop){
 $('hint').textContent=desktop.shortcut+' · Toggle dictation from another app'
 $('autoLabel').hidden=false;$('desktopNote').textContent='Auto-paste replaces your clipboard. Keep the intended field focused until the text appears.'
 desktop.toggle(id=>state==='recording'?stop():id!=null&&start(id))
}
if(android){
 $('remember').parentNode.lastChild.textContent=' Save the last 300 transcripts on this phone'
 if(!ime&&android.supportsBubble()){
  $('floatSetup').hidden=false
  $('enable').textContent='Alternative: Boltz voice keyboard'
  window.checkFloating=()=>{
   const enabled=android.enabled()
   $('configure').textContent=enabled?'Manage':'Set up'
   $('floatState').textContent=enabled?'Enabled · Tap the mic above your keyboard.':'Keep your current keyboard.'
  }
  checkFloating()
  $('configure').onclick=()=>$('guide').showModal()
  $('later').onclick=()=>$('guide').close()
  $('openSettings').onclick=()=>{$('guide').close();android.floatingSetup()}
 }
 $('enable').hidden=ime;$('enable').onclick=()=>android.setup()
 if(ime){
  document.body.className=bubble?'bubble':'ime';$('other').hidden=$('backspace').hidden=bubble
  if(bubble){$('cancel').textContent='×';$('cancel').setAttribute('aria-label','Cancel recording')}
  $('other').onclick=()=>{stop(true);android.switchKeyboard()};$('backspace').onclick=()=>android.remove()
  window.keyboardHidden=()=>{
   waiting=false;mic.classList.remove('waiting');recordID++;stop(true);out.value=''
   if(state==='finishing')mode('ready',readyMessage())
  }
  window.keyboardShown=()=>{restore();if(state==='ready')prepare()}
 }
}
if(!native){
 window.addEventListener('pagehide',()=>stop(true))
 document.addEventListener('visibilitychange',()=>{if(document.hidden&&state==='recording')stop()})
}
if(!native&&'serviceWorker' in navigator){
 navigator.serviceWorker.addEventListener('controllerchange',()=>{if(state==='ready')statusText(readyMessage())})
 navigator.serviceWorker.register('./sw.js').catch(()=>statusText('Browser could not cache the app'))
}
prepare()
