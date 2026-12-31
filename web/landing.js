const $=id=>document.getElementById(id)
for(let i=0;i<57;i++){
 const bar=document.createElement('i')
 bar.style.height=5+Math.round(38*Math.abs(Math.sin(.215*i))*Math.abs(Math.cos(.72*i)))+'px'
 bar.style.animationDelay=-i*.183+'s'
 bar.style.background='hsl('+(189+i*1.68)+' 98% 74%)'
 $('wave').append(bar)
}
const t=$('dictation'),play=$('play'),sample='hey um can we meet at five'
let interval,utterance
function reset(){
 clearInterval(interval);interval=null
 if(utterance){speechSynthesis.cancel();utterance=null}
 play.classList.remove('playing');play.setAttribute('aria-label','Play dictation example')
 t.textContent=clean(sample);$('duration').textContent='0:04'
}
play.onclick=()=>{
 if(interval)return reset()
 play.classList.add('playing');play.setAttribute('aria-label','Stop dictation example')
 if(window.speechSynthesis){
  const voice=speechSynthesis.getVoices().find(v=>v.localService&&v.lang.startsWith('en'))
  if(voice){
   utterance=new SpeechSynthesisUtterance(sample)
   utterance.voice=voice;utterance.rate=.9
   speechSynthesis.speak(utterance)
  }
 }
 const start=performance.now()
 interval=setInterval(()=>{
  const elapsed=performance.now()-start
  t.textContent=sample.slice(0,1+Math.floor(elapsed/125))
  $('duration').textContent='0:0'+Math.floor(elapsed/1000)
  if(elapsed>=4000)reset()
 },75)
}
$('copySample').onclick=async()=>{
 const button=$('copySample'),icon=button.querySelector('svg').outerHTML
 try{
  await navigator.clipboard.writeText(t.textContent)
  button.innerHTML='<svg viewBox="0 0 24 24"><path d="m4 12 5 5 11-11"/></svg>'
  button.disabled=true
  setTimeout(()=>{button.innerHTML=icon;button.disabled=false},1400)
 }catch{getSelection().selectAllChildren(t)}
}
document.querySelector('a[href="#ios"]').onclick=()=>$('ios').open=true
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&$('nav').classList.contains('open')){$('menu').click();$('menu').focus()}})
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
