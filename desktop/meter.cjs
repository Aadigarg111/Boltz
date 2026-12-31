// The recorder sends normalized levels only. The overlay has no microphone access.
const {ipcRenderer}=require('electron')
window.addEventListener('DOMContentLoaded',()=>{
 const waveform=document.getElementById('waveform')
 const bars=Array.from({length:24},(_,i)=>{
  const bar=document.createElement('i')
  bar.style.background='hsl('+(190+4*i)+' 96% 74%)'
  waveform.append(bar)
  return bar
 })
 const levels=bars.map(()=>0)
 ipcRenderer.on('level',(_,level)=>{
  if(level===null)levels.fill(0)
  else{levels.shift();levels.push(level)}
  bars.forEach((bar,i)=>bar.style.height=3+levels[i]*25+'px')
 })
})
window.addEventListener('DOMContentLoaded',()=>{
 const talk=document.getElementById('talk'),action=document.getElementById('action')
 const post=type=>ipcRenderer.send('bar',type)
 let state='idle',pointer=null
 ipcRenderer.on('bar-state',(_,next,label)=>{
  state=next
  const busy=['recording','starting','finishing'].includes(state)
  document.body.classList.toggle('recording',state==='recording')
  document.getElementById('label').textContent=label
  action.textContent=busy?'×':'⋯'
  action.title=busy?'Cancel':'Open Boltz'
  talk.title=busy?'Finish':'Hold to dictate or click for hands-free'
 })
 action.onclick=()=>post(action.title==='Cancel'?'esc':'open')
 talk.onpointerdown=e=>{
  if(!e.isPrimary||e.button!==0)return
  if(state==='recording')return post('finish')
  if(state!=='ready')return
  pointer=e.pointerId;talk.setPointerCapture(pointer);post('press')
 }
 talk.onpointerup=e=>{if(pointer===e.pointerId){pointer=null;post('release')}}
 talk.onlostpointercapture=talk.onpointercancel=e=>{if(pointer===e.pointerId){pointer=null;post('esc')}}
})
