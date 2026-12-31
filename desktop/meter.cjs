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
