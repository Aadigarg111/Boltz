const $=id=>document.getElementById(id), desktop=window.boltz, android=window.Voice, bubble=!!android&&location.search==='?bubble', ime=!!android&&(bubble||location.search==='?keyboard'), native=!!(android||desktop)
const keys=['style','language','filler','commands','remember','dictionary','snippets','auto','chime','voiceCommands','ai']
const read=key=>{try{return JSON.parse(localStorage.getItem('bz-'+key))}catch{return null}}
const save=(key,v)=>{try{localStorage.setItem('bz-'+key,JSON.stringify(v))}catch{statusText('Local storage unavailable')}}
const field=k=>$(k).type==='checkbox'?'checked':'value'
const settings=()=>Object.fromEntries(keys.map(k=>[k,$(k)[field(k)]]))
const statusText=t=>$('status').textContent=t
const out=$('out'),mic=$('mic')
const meter=$('meter'),levels=new Array(bubble?20:ime?16:48).fill(0)
levels.forEach((_,i)=>{
 const bar=document.createElement('i')
 bar.style.background='hsl('+(202+82*i/levels.length)+' 97% '+(bubble?'75':'62')+'%)'
 meter.append(bar)
})
function count(){
 const value=out.value.trim(),words=value?value.split(/\s+/u).length:0
 $('counts').textContent=words+' word'+(words===1?'':'s')+' · '+out.value.length+' characters'
}
out.oninput=count
function wave(a){
 let power=0
 for(let i=0;i<a.length;i++)power+=a[i]*a[i]
 // Logarithmic amplitude, gated near -58 dB. Only levels reach the overlay.
 const level=Math.min(1,Math.max(0,(10*Math.log10(power/a.length+1e-9)+58)/45))
 levels.shift();levels.push(level)
 for(let i=0;i<levels.length;i++){
  const edge=Math.min(1,(i+1)/6,(levels.length-i)/6)
  meter.children[i].style.height=(3+levels[i]*edge*(ime?22:41))+'px'
 }
 if(state==='recording')desktop?.level?.(level)
}
let volatilePack=false,recordID=0,waiting=false
const readyMessage=()=>volatilePack?'Ready · Low storage, pack available for this session only':!native&&!navigator.serviceWorker?.controller?'Ready · Keep this tab open while the app caches':'Ready offline'
let previousText='',state='idle',active='',worker,stream,context,node,shortcut=null,startText='',timer,generation=0
function mode(next,msg){
 state=next;statusText(msg);desktop?.mode(next)
 if(next!=='loading')$('progress').hidden=true
 if(bubble&&next==='recording')$('live').textContent='Listening…'
 const recording=state==='recording',busy=state!=='ready'
 document.body.classList.toggle('on',recording)
 mic.setAttribute('aria-label',recording?(ime?'Insert dictation':'Finish dictation'):'Start dictation')
 mic.disabled=busy&&!recording&&state!=='starting'&&!(bubble&&state==='loading')
 $('cancel').hidden=!['recording','starting','finishing'].includes(state)
 $('command').hidden=ime||busy||!$('voiceCommands').checked
 $('elapsed').hidden=meter.hidden=!recording
 $('style').disabled=recording||state==='finishing'
 $('export').disabled=recording||state==='finishing'
 count()
 mic.classList.remove('waiting')
 if(bubble){
   document.body.classList.toggle('quiet',read('live')===false)
   android.expand(recording||state==='finishing')
   if(state==='starting')$('cancel').hidden=true
   document.body.dataset.state=state
   mic.setAttribute('aria-label', recording?'Insert dictation':state==='failed'?'Retry':'Dictate with Boltz')
   if(state==='failed'||msg==='No speech detected'||msg.startsWith('Microphone unavailable'))android.notice(msg)
 }
 $('language').disabled=recording||state==='finishing'||state==='starting'
 for(const id of ['erase','format','gear','showHistory'])$(id).disabled=busy
 out.readOnly=busy||ime
 mic.querySelector('span').textContent=recording?(ime?'Insert':'Finish'):(ime?'Speak':'Start dictation')
}
function restore(){
 for(const k of keys){
  const v=read(k)
  if(v!==null)$(k)[field(k)]=v
  $(k).onchange=()=>{save(k,$(k)[field(k)]);if(k==='language')prepare();if(k==='ai')android?.enableCleanup?.($('ai').checked);if(k==='voiceCommands')$('command').hidden=ime||!$('voiceCommands').checked}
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
 mic.disabled=false;mic.setAttribute('aria-label','Retry');mic.querySelector('span').textContent='Retry'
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
    const live=$('language').value==='hinglish'&&$('style').value!=='raw'?roman(d.text):d.text
    if(editing){statusText('Command · '+live);return}
    if(out.value!==startText+live){out.value=startText+live;out.scrollTop=out.scrollHeight;count()}}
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
let editing=false,selection=null,cleanupRequest=null,press=null,androidStart=null
function cue(){
 if(!settings().chime)return
 if(android){android.chime?.();return}
 try{
  // Short UI confirmation through the already-open audio output.
  const tone=context.createOscillator(),envelope=context.createGain(),t=context.currentTime
  tone.frequency.value=740
  tone.frequency.exponentialRampToValueAtTime(1040,t+.09)
  envelope.gain.setValueAtTime(0,t)
  envelope.gain.linearRampToValueAtTime(.065,t+.009)
  envelope.gain.exponentialRampToValueAtTime(.0001,t+.1)
  tone.connect(envelope);envelope.connect(context.destination)
  tone.start(t);tone.stop(t+.11)
 }catch{}
}
function endAudio(){
 clearInterval(timer)
 if(androidStart){androidStart.resolve(false);androidStart=null}
 if(node?.port)node.port.onmessage=null
 else if(node)node.onaudioprocess=null
 node?.disconnect();node=null
 stream?.getTracks().forEach(t=>{t.onended=null;t.stop()});stream=null
 context?.close().catch(()=>{});context=null
 android?.stop()
}
window.micResult=(id,ok)=>{
 if(androidStart?.id===id){androidStart.resolve(ok);androidStart=null}
}
async function start(global=null,command=false){
 if(state!=='ready')return
 const id=++recordID
 previousText=out.value;editing=command
 selection=[out.selectionStart,out.selectionEnd]
 if(selection[0]===selection[1])selection=[0,out.value.length]
 levels.fill(0);wave(new Float32Array(4));shortcut=global
 mode('starting','Opening microphone…')
 try{
  if(android){
   const ok=ime&&android.startSession?await new Promise(resolve=>{
    androidStart={id,resolve};android.startSession(id)
   }):android.start()
   if(id!==recordID)return
   if(!ok)throw Error('Open Boltz to check microphone access and background recording.')
  }else{
   const ctx=context=new AudioContext({sampleRate:16000})
   await ctx.resume()
   if(id!==recordID)return
   const opened=await navigator.mediaDevices.getUserMedia({audio:{channelCount:1,noiseSuppression:true,echoCancellation:true}})
   if(id!==recordID){opened.getTracks().forEach(track=>track.stop());return}
   stream=opened
   const source=ctx.createMediaStreamSource(stream)
   if(ctx.audioWorklet){
    try{
     await ctx.audioWorklet.addModule('capture.js')
     if(id!==recordID)return
     node=new AudioWorkletNode(ctx,'boltz-capture')
     node.port.onmessage=e=>{if(id===recordID)push(e.data)}
    }catch{/* WebViews without worklet module support use the fallback below. */}
   }
   if(id!==recordID)return
   if(!node){
    node=ctx.createScriptProcessor(1024,1,1)
    node.onaudioprocess=e=>{if(id===recordID)push(e.inputBuffer.getChannelData(0).slice())}
   }
   stream.getAudioTracks()[0].onended=()=>{if(id===recordID)stop(true)}
   source.connect(node);node.connect(ctx.destination)
  }
  if(!native&&document.hidden){stop(true);return}
  worker.postMessage({type:'start',lang:$('language').value==='hinglish'?'hi':$('language').value})
  startText=global||ime?'':out.value+(out.value?'\n':'')
  if(!editing)out.value=startText
  mode('recording',editing?'Say an edit, then finish…':'Listening…')
  cue()
  const begin=performance.now()
  const tick=()=>{
   const secs=Math.floor((performance.now()-begin)/1000)
   $('elapsed').textContent=Math.floor(secs/60)+':'+String(secs%60).padStart(2,'0')
  }
  tick();timer=setInterval(tick,250)
 }catch(e){if(id===recordID){endAudio();mode('ready','Microphone unavailable. '+e.message)}}
}
function stop(cancel=false){
 waiting=false;mic.classList.remove('waiting')
 if(!['recording','starting','finishing'].includes(state))return
 if(state==='finishing'&&!cancel)return
 const was=state
 // A release before permission was granted must not leave a live mic.
 cancel=cancel||state==='starting'
 press=null
 if(cancel){
  recordID++;cleanupRequest?.abort();cleanupRequest=null
 }
 endAudio()
 if(was==='recording')worker.postMessage({id:recordID,type:cancel?'cancel':'finish'})
 if(cancel){out.value=previousText;mode('ready','Cancelled')}
 else mode('finishing','Finishing…')
}
async function complete(text){
 const opts=settings(),id=recordID
 const inline=opts.voiceCommands&&opts.style!=='raw'&&/^(?:boltz[,:]? )?command[,:]? +/i.test(text)
 let s,notice
 if(editing||inline){
  const [from,to]=selection
  const edit=voiceEdit(text,editing?previousText.slice(from,to):'')
  if(edit===null){
   out.value=previousText
   const msg='Command not recognized. No changes made.'
   mode('ready',msg);if(ime)android.notice?.(msg)
   return
  }
  if(editing){
   out.value=previousText.slice(0,from)+edit+previousText.slice(to)
   mode('ready','Edit applied');out.setSelectionRange(from,from+edit.length)
   return
  }
  s=edit
 }else{
  s=clean(text,opts)
  if(s&&opts.ai&&opts.style==='clean'&&opts.language==='en'&&s.length<=1000){
   statusText('Cleaning up with AI…')
   const controller=cleanupRequest=new AbortController()
   const limit=setTimeout(()=>controller.abort(),8000)
   try{s=await improveText(s,opts.language,controller.signal)}
   catch{notice='AI unavailable · Used local formatting'}
   finally{clearTimeout(limit);if(controller===cleanupRequest)cleanupRequest=null}
   if(id!==recordID||state!=='finishing')return
  }
 }
 out.value=s?startText+s:previousText
 mode('ready',s?notice||readyMessage():'No speech detected')
 if(!s)return
 if(opts.remember)save('history',[s,...read('history')||[]].slice(0,android?300:30))
 if(ime){
  if(notice)android.notice?.(notice)
  if(android.insert(s)){out.value='';count()}
  else window.pasteFailed?.()
 }
 if(shortcut&&opts.auto){
  try{const msg=await desktop.paste(s,shortcut);if(id===recordID)statusText(notice?notice+' · '+msg:msg)}
  catch{if(id===recordID)statusText('Paste failed. Copy the transcript manually.')}
 }
}
function toggle(){
 if(bubble&&state==='loading'){
  waiting=!waiting;mic.classList.toggle('waiting',waiting)
 }else if(state==='failed')prepare()
 else if(state==='recording'||state==='starting')stop()
 else start()
}
mic.onpointerdown=e=>{
 if(bubble||!e.isPrimary||e.button!==0)return
 if(state==='recording'||state==='starting'){stop();return}
 if(state!=='ready')return
 e.preventDefault();mic.setPointerCapture(e.pointerId)
 press={pointer:e.pointerId,time:performance.now()}
 start()
}
mic.onpointerup=e=>{
 if(press?.pointer!==e.pointerId)return
 const held=performance.now()-press.time>=260
 press=null
 if(held)stop()
}
mic.onlostpointercapture=mic.onpointercancel=e=>{
 if(press?.pointer===e.pointerId){press=null;stop(true)}
}
mic.oncontextmenu=e=>e.preventDefault()
mic.onclick=e=>{if(bubble||!e.detail||state==='failed')toggle()}
$('command').onclick=()=>{
 if(!out.value.trim())return statusText('Add or select text to edit first.')
 start(null,true)
}
$('cancel').onclick=()=>{if(document.body.classList.contains('recovery'))clearRecovery();else stop(true)}
let recoveryTimer
function clearRecovery(){
 clearTimeout(recoveryTimer)
 if(!document.body.classList.contains('recovery'))return
 document.body.classList.remove('recovery')
 $('retryPaste').hidden=$('cancel').hidden=true
 android.recovery?.(false);out.value='';count()
}
window.pasteFailed=()=>{
 if(!ime)return
 if(!bubble){statusText('Insertion failed. Check the active field.');return}
 document.body.classList.add('recovery')
 $('retryPaste').hidden=$('cancel').hidden=false
 android.recovery?.(true)
 clearTimeout(recoveryTimer);recoveryTimer=setTimeout(clearRecovery,15000)
}
$('retryPaste').onclick=()=>{if(android.retryPaste?.())clearRecovery()}
$('format').onclick=()=>{out.value=clean(out.value,settings());count()}
$('export').hidden=!!android||!!desktop
$('export').onclick=()=>{
 if(!out.value.trim())return statusText('Add text before exporting')
 const a=document.createElement('a')
 a.href=URL.createObjectURL(new Blob([out.value],{type:'text/plain;charset=utf-8'}))
 a.download='Boltz-'+new Date().toISOString().slice(0,10)+'.txt';a.click()
 setTimeout(()=>URL.revokeObjectURL(a.href),30000)
}
$('erase').onclick=()=>{out.value='';count()}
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
document.addEventListener('keydown',e=>{if(e.key==='Escape'){clearRecovery();stop(true)}})
if(native)$('home').removeAttribute('href')
if(desktop){
 $('hint').textContent=desktop.shortcut+' · Toggle dictation from another app'
 $('autoLabel').hidden=false;$('desktopNote').textContent='Auto-paste replaces your clipboard. Keep the intended field focused until the text appears.'
 desktop.toggle(id=>{if(id!=null)start(id);else stop()})
 desktop.action?.(type=>stop(type==='cancel'))
 if(desktop.controls){
  const key=$('holdKey')
  $('shortcuts').hidden=false
  for(const name of desktop.controls.choices)key.add(new Option(name,name))
  key.value=desktop.controls.selected
  const update=name=>$('hint').textContent=desktop.controls.choices.includes(name)?'Hold '+name+' to talk · Double-press for hands-free · Esc to cancel':name
  update(key.value)
  desktop.shortcutStatus(update)
  key.onchange=async()=>{if(await desktop.choose(key.value))update(key.value)}
  $('desktopNote').textContent='Windows restores your clipboard after paste. If focus changes or insertion is blocked, copy your words from Boltz.'
 }

}
if(android){
 $('remember').parentNode.lastChild.textContent=' Save the last 300 transcripts on this phone'
 if(!ime&&android.supportsBubble()){
  $('floatSetup').hidden=false
  $('enable').textContent='Alternative: Boltz voice keyboard'
  window.checkFloating=()=>{
   const enabled=android.enabled()&&!!read('consent')&&!!read('done')
   $('configure').textContent=enabled?'Manage':'Set up'
   $('floatState').textContent=enabled?'Hold the mic to dictate or tap for hands-free.':'Complete setup on the Boltz home screen.'
  }
  checkFloating()
  $('configure').onclick=()=>$('guide').showModal()
  $('later').onclick=()=>$('guide').close()
  $('openSettings').onclick=()=>{$('guide').close();android.consent?.(true);save('consent',true);android.floatingSetup()}
 }
 $('enable').hidden=ime;$('enable').onclick=()=>android.setup()
 if(ime){
  document.body.className=bubble?'bubble':'ime';$('other').hidden=$('backspace').hidden=bubble
  if(bubble){$('cancel').textContent='×';$('cancel').setAttribute('aria-label','Cancel recording')}
  $('other').onclick=()=>{stop(true);android.switchKeyboard()};$('backspace').onclick=()=>android.remove()
  window.bubbleGesture=type=>{
   if(type==='cancel'){clearRecovery();stop(true)}
   else if(type==='release')stop()
   else if(type==='hold'||type==='tap'){if(read('vibrate')!==false)android.buzz?.();toggle()}
  }
  window.keyboardHidden=()=>{
   clearRecovery()
   waiting=false;mic.classList.remove('waiting');recordID++;stop(true);out.value=''
   if(state==='finishing')mode('ready',readyMessage())
  }
  window.keyboardShown=()=>{restore();if(state==='ready')prepare()}
  window.addEventListener('storage',e=>{if(e.key?.startsWith('bz-')&&state==='ready'&&!document.body.classList.contains('recovery')){restore();if(e.key==='bz-language')prepare()}})
 }
}
if(!native){
 window.addEventListener('pagehide',()=>stop(true))
 document.addEventListener('visibilitychange',()=>{if(document.hidden&&['starting','recording'].includes(state))stop(true)})
}
if(!native&&'serviceWorker' in navigator){
 navigator.serviceWorker.addEventListener('controllerchange',()=>{if(state==='ready')statusText(readyMessage())})
 navigator.serviceWorker.register('./sw.js').catch(()=>statusText('Browser could not cache the app'))
}
prepare()
