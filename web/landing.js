const $=s=>document.getElementById(s)
// Draw the sound field only when the hero changes size.
function draw(){
 const c=$('silk'),w=c.clientWidth,h=c.clientHeight,d=Math.min(devicePixelRatio,2),ctx=c.getContext('2d')
 c.width=w*d;c.height=h*d;ctx.scale(d,d)
 const grad=ctx.createLinearGradient(0,0,w,0)
 ;['#8f3eff','#c195ff','#6550ff','#575cef','#249eff','#62e7ff','#3ddfd4'].forEach((col,i)=>grad.addColorStop(i/6,col))
 ctx.globalCompositeOperation='lighter'
 const mobile=w<710
 function point(x,t,k){
  const u=x/w,side=u<.5?0:1,v=side?1-u:u
  const amp=Math.pow(Math.max(0,1-v*2),.85)
  const curve=Math.sin(v*14-1.02+side*.86+t*1.85+k*2.2)
  const bend=Math.cos(v*22+side*1.5-t*3.2+k*.6)
  const y=.565+amp*((mobile?.25:.27)*curve+.077*bend+(t-.5)*.41)+.038*Math.sin(10*u+t*3+k*2)
  return h*(y-.026*k)
 }
 let seed=3919
 const random=()=>((seed=Math.imul(seed,16807)>>>0)/4294967296)
 for(let k=0;k<3;k++){
  for(let i=0;i<60;i++){
   const t=i/59
   ctx.beginPath()
   for(let x=-2;x<=w+5;x+=4)ctx.lineTo(x,point(x,t,k))
   ctx.strokeStyle=grad
   ctx.globalAlpha=(k===0?.32:k===1?.18:.105)*(.2+.8*Math.pow(Math.cos(t*Math.PI),2))
   ctx.lineWidth=i===0?1.6:.8;ctx.stroke()
   if(i%7===0){ctx.globalAlpha=.017;ctx.lineWidth=15;ctx.stroke()}
  }
 }
 ctx.fillStyle=grad
 for(let i=0;i<w*2;i++){
   const x=random()*w,r=random(),y=point(x,random(),i%3)+h*(random()-.5)*.53
   ctx.globalAlpha=r*r*.64;ctx.fillRect(x,y,r*1.5,r*1.5)
 }
}
let pending
new ResizeObserver(()=>{cancelAnimationFrame(pending);pending=requestAnimationFrame(draw)}).observe($('silk'))
for(let i=0;i<42;i++){
 const bar=document.createElement('i')
 bar.style.height=4+Math.round(31*Math.abs(Math.sin(.28*i))*Math.abs(Math.cos(.87*i)))+'px'
 bar.style.animationDelay=-i*.185+'s';bar.style.background='hsl('+(270-i*2.45)+' 88% 76%)';$('wave').append(bar)
 if(i%2===0){const b=bar.cloneNode();b.style.background='';b.style.height=(parseInt(bar.style.height)*.61)+'px';$('signal').append(b)}
}
for(const row of ['QWERTYUIOP','ASDFGHJKL','ZXCVBNM']){
 const div=document.createElement('div')
 for(const k of row){const key=document.createElement('span');key.textContent=k;div.append(key)}
 $('keys').append(div)
}
const t=$('dictation'),play=$('play'),sample='Um, let’s meet at uh, five for coffee.'
let interval,utterance
function reset(){
 clearInterval(interval);interval=null
 if(utterance){speechSynthesis.cancel();utterance=null}
 play.classList.remove('playing');play.setAttribute('aria-label','Play sample transcription')
 t.textContent=clean(sample);play.lastElementChild.textContent='0:04'
}
play.onclick=()=>{
 if(interval)return reset()
 play.classList.add('playing');play.setAttribute('aria-label','Stop sample transcription')
 // Only the fixed example is spoken, never a visitor's text.
 if(window.speechSynthesis){
  const voice=speechSynthesis.getVoices().find(v=>v.localService&&v.lang.startsWith('en'))
  if(voice){
   utterance=new SpeechSynthesisUtterance(sample)
   utterance.voice=voice;utterance.rate=.98
   speechSynthesis.speak(utterance)
  }
 }
 const start=performance.now()
 interval=setInterval(()=>{
  const elapsed=performance.now()-start
  t.textContent=sample.slice(0,Math.floor(elapsed/90))
  play.lastElementChild.textContent='0:0'+Math.floor(elapsed/1000)
  if(elapsed>=4000){utterance=null;reset()}
 },75)
}
$('copySample').onclick=async()=>{try{await navigator.clipboard.writeText(t.textContent);$('copySample').textContent='Copied'}catch{getSelection().selectAllChildren(t)}setTimeout(()=>$('copySample').innerHTML='<svg><use href="#copy"/></svg>',1400)}
const ex=[['Um, can you uh, send the file today?',{}],['कल meeting है।',{language:'hinglish'}],['Coffee next item milk next item bread.',{style:'list'}]]
let chosen=0
$('spoken').oninput=()=>$('written').textContent=clean($('spoken').value,ex[chosen][1])
const examples=document.querySelectorAll('[data-example]')
examples.forEach((b,i)=>b.onclick=()=>{chosen=i;examples.forEach(x=>x.setAttribute('aria-pressed',x===b));$('spoken').value=ex[i][0];$('spoken').oninput()})
examples[0].click()
const phrases=['Can we talk tomorrow?','क्या हम कल बात कर सकते हैं?','Kal baat kar sakte hain?','आपण उद्या बोलू शकतो का?','کیا ہم کل بات کر سکتے ہیں؟','Можемо поговорити завтра?','Можем поговорить завтра?']
const langs=document.querySelectorAll('#cards button')
let selected='en'
langs.forEach((b,i)=>b.onclick=()=>{langs.forEach(x=>x.setAttribute('aria-pressed',x===b));$('phrase').textContent=phrases[i];$('tryLanguage').lastChild.textContent='Try '+b.textContent;selected=['en','hi','hinglish','mr','ur','uk','ru'][i];$('tryLanguage').href='dictate.html?lang='+selected})
$('tryLanguage').onclick=()=>{try{localStorage.setItem('bz-language',JSON.stringify(selected))}catch{}}
$('menu').onclick=()=>{$('menu').setAttribute('aria-expanded',$('nav').classList.toggle('open'))}
$('nav').onclick=()=>{$('nav').classList.remove('open');$('menu').setAttribute('aria-expanded','false')}
for(const link of document.querySelectorAll('[data-file]')){
 const name=link.dataset.file
 if(window.files?.[name]){link.href=window.files[name];link.insertAdjacentHTML('beforeend','<svg><use href="#get"/></svg>')}
 else link.insertAdjacentText('beforeend','Preview')
}
