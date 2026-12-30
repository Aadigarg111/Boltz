const $=s=>document.getElementById(s)
for(let i=0;i<42;i++){
 const bar=document.createElement('i')
 bar.style.height=4+Math.round(31*Math.abs(Math.sin(.28*i))*Math.abs(Math.cos(.87*i)))+'px'
 bar.style.animationDelay=-i*.185+'s';bar.style.background='#ff712e';$('wave').append(bar)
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
 clearInterval(interval);interval=null;$('rec').textContent='●  DEMO'
 if(utterance){speechSynthesis.cancel();utterance=null}
 play.classList.remove('playing');play.setAttribute('aria-label','Play sample transcription')
 t.textContent=clean(sample);play.lastElementChild.textContent='0:04'
}
play.onclick=()=>{
 if(interval)return reset()
 $('rec').textContent='●  PLAYING';play.classList.add('playing');play.setAttribute('aria-label','Stop sample transcription')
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
