const $=s=>document.getElementById(s)
function draw(){
 const canvas=$('silk'),ctx=canvas.getContext('2d'),w=canvas.clientWidth,h=canvas.clientHeight,dpr=Math.min(devicePixelRatio,2)
 canvas.width=w*dpr;canvas.height=h*dpr;ctx.scale(dpr,dpr)
 const mobile=w<650
 const ribbons=[
 [0.78,.20,.31,1.6,266,83,79],
 [0.69,.32,.48,-.3,228,92,74],
 [0.84,.32,.34,2.5,250,89,66],
 [0.88,.25,.20,-1.1,237,92,61],
 [0.99,.23,.27,2.2,258,85,58]]
 ribbons.forEach(([base,amp,edge,phase,hue,sat,light],idx)=>{
 const point=(x,t)=>{
  const u=x/w,e=Math.pow(Math.abs(2*u-1),1.25),k=mobile?.71:1
  const y=base+(.18+idx*.015)*t+amp*k*(.4+.6*e)*Math.sin(5*u+phase+1.95*t)+.105*Math.cos(10.4*u+phase-2.45*t)+.06*Math.sin(17*u+phase+t*.6)-edge*e*k+.055*Math.sin(u*8+phase-t*3)
  return h*y
 }
 for(let i=0;i<115;i++){
  const t=i/114
  ctx.beginPath()
  for(let x=-2;x<w+5;x+=4)ctx.lineTo(x,point(x,t))
  const color=hue+Math.round(15*Math.sin(phase+t*3))
  ctx.strokeStyle='hsla('+color+','+sat+'%,'+(light+t*14)+'%,'+(.17+.44*Math.sin(t*Math.PI)**2)+')'
  ctx.lineWidth=.75;ctx.stroke()
  if(i%4===0){
   ctx.lineTo(w,h);ctx.lineTo(0,h);ctx.closePath()
   ctx.fillStyle='hsla('+color+','+sat+'%,'+light+'%,0.021)';ctx.fill()
  }
 }
 })
 const g=ctx.createLinearGradient(0,0,0,h)
 g.addColorStop(0,'#f9f9ff');g.addColorStop(.38,'#f9f9ff00');g.addColorStop(1,'#ffffff00')
 ctx.fillStyle=g;ctx.fillRect(0,0,w,h)
}
draw();let delay
window.addEventListener('resize',()=>{clearTimeout(delay);delay=setTimeout(draw,90)})
for(let i=0;i<32;i++){
 const bar=document.createElement('i')
 bar.style.height=4+Math.round(24*Math.abs(Math.sin(.42*i))*Math.abs(Math.cos(.8*i)))+'px'
 bar.style.animationDelay=-i*.185+'s';$('wave').append(bar)
}
const t=$('dictation'),play=$('play')
let playing=false
play.onclick=()=>{
 if(playing)return
 playing=true;play.classList.add('playing')
 const sample="Um, let's meet at uh, five for coffee."
 let i=0
 const id=setInterval(()=>{
  t.textContent=sample.slice(0,++i)
  play.lastElementChild.textContent='0:0'+Math.min(4,Math.floor(i/10))
  if(i===sample.length){
   clearInterval(id)
   setTimeout(()=>{play.classList.remove('playing');t.textContent=clean(sample);playing=false;play.lastElementChild.textContent='0:04'},450)
  }
 },88)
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
langs.forEach((b,i)=>b.onclick=()=>{langs.forEach(x=>x.setAttribute('aria-pressed',x===b));$('phrase').textContent=phrases[i];$('tryLanguage').lastChild.textContent='Try '+b.textContent;selected=['en','hi','hinglish','mr','ur','uk','ru'][i]})
$('tryLanguage').onclick=()=>{try{localStorage.setItem('bz-language',JSON.stringify(selected))}catch{}}
$('menu').onclick=()=>{$('menu').setAttribute('aria-expanded',$('nav').classList.toggle('open'))}
$('nav').onclick=()=>{$('nav').classList.remove('open');$('menu').setAttribute('aria-expanded','false')}
for(const link of document.querySelectorAll('[data-file]')){
 const name=link.dataset.file
 if(window.files?.[name]){link.href=window.files[name];link.insertAdjacentHTML('beforeend','<svg><use href="#get"/></svg>')}
 else link.insertAdjacentText('beforeend','Preview')
}
