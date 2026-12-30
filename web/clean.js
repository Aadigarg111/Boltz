// Hinglish is Hindi recognition followed by a deliberately small, deterministic
// Roman-script formatter, not a mixed-language speech recognition model.
const romanConsonants={...Object.fromEntries([...('कखगघङचछजझञटठडढणतथदधनपफबभमयरलवशषसहळ')].map((x,i)=>[x,'k kh g gh n ch chh j jh n t th d dh n t th d dh n p ph b bh m y r l v sh sh s h l'.split(' ')[i]])),
 'क़':'q','ख़':'kh','ग़':'g','ज़':'z','ड़':'d','ढ़':'dh','फ़':'f','य़':'y','ऱ':'r','ऩ':'n','ऴ':'l'}
const romanSigns={'ा':'a','ि':'i','ी':'i','ु':'u','ू':'u','े':'e','ै':'ai','ो':'o','ौ':'au','ृ':'ri','ॄ':'ri','ॅ':'e','ॉ':'o','ॆ':'e','ॊ':'o','ं':'n','ँ':'n','ः':'h','्':'','़':'','अ':'a','आ':'aa','इ':'i','ई':'ee','उ':'u','ऊ':'oo','ऋ':'ri','ॠ':'ri','ए':'e','ऐ':'ai','ओ':'o','औ':'au','ऍ':'e','ऑ':'o','ऎ':'e','ऒ':'o','ऽ':"'",'ॐ':'om','।':'.'}
const romanCommon=Object.fromEntries(Object.entries({'मैं':'main','में':'mein','है':'hai','हैं':'hain','कल':'kal','आज':'aaj','मुझे':'mujhe','ठीक':'theek','भाई':'bhai','नहीं':'nahi','करना':'karna','करते':'karte','करेंगे':'karenge','किया':'kiya','क्या':'kya','साथ':'saath','अच्छा':'achha','हूँ':'hoon','हूं':'hoon','करो':'karo','प्लीज':'please','मीटिंग':'meeting','बजे':'baje','भेज':'bhej','दो':'do','आप':'aap','को':'ko','एक':'ek',
 'फ़ाइल':'file','फाइल':'file','फ़ोन':'phone','फोन':'phone','ज़ूम':'zoom','ऑफ़िस':'office','ऑफिस':'office','कॉल':'call','ईमेल':'email'}).map(([word,value])=>[word.normalize('NFD'),value]))
function roman(text) {
 function sound(token){
  if(!token)return
  return romanConsonants[token]??(token.endsWith('़')?romanConsonants[token.slice(0,-1)]:undefined)
 }
 return text.replace(/[ऀ-ॣ]+/gu,raw=>{
  // Normalize only Devanagari; NFD makes precomposed/decomposed nukta spellings identical.
  const word=raw.normalize('NFD')
  if(Object.hasOwn(romanCommon,word))return romanCommon[word]
  const letters=[]
  for(const c of word){
   if(c==='़'&&sound(letters.at(-1)))letters[letters.length-1]+=c
   else letters.push(c)
  }
  return letters.map((c,i)=>{
   const value=sound(c),next=letters[i+1]
   return value?value+(sound(next)||next==='ं'?'a':''):romanSigns[c]??c
  }).join('')
 }).replace(/[०-९]/g,d=>String(d.codePointAt(0)-0x966)).replace(/।/g,'.')
}
function clean(input,settings={}){
 const {style='clean',language='en',dictionary='',snippets='',filler=true,commands=true}=settings
 let s=input.trim()
 // Verbatim disables cleanup, not the language's selected script. Keep live and final Hinglish in Roman letters.
 if(style==='raw')return language==='hinglish'?roman(s):s
 if(filler)s=s.replace(/(^|[^\p{L}\p{M}\p{N}'’_-])(?:u+m+|u+h+|e+r+m+|h+m+m+|अम्म+|उम्म+|हम्म+)(?![\p{L}\p{M}\p{N}'’_-])[,.:;!?।]*/giu,'$1')
 if(language==='hinglish')s=roman(s)
 if(commands)s=s.replace(/\b(new paragraph|new line|full stop|question mark|exclamation mark|comma|bullet point)\b[,.]?/gi,(_,k)=>({'new paragraph':'\n\n','new line':'\n','full stop':'.','question mark':'?','exclamation mark':'!','comma':',','bullet point':'\n• '})[k.toLowerCase()])
 s=s.replace(/[ \t]+/g,' ').replace(/ *\n */g,'\n').replace(/ +([,.?!।])/g,'$1').replace(/([,.?!।])[,]+/g,'$1').replace(/^[,;: ]+/,'').trim()
 for(const lines of [dictionary,snippets]){
  for(const line of lines.split('\n')){
   const [key,...rest]=line.split('='),v=rest.join('=').trim().replace(/\\n/g,'\n')
   if(!key.trim()||!v)continue
   const k=key.trim().replace(/[.*+?^${}()|[\]\\]/g,'\\$&')
   if(s.replace(/[.!?।]$/,'').toLowerCase()===key.trim().toLowerCase())return v
   s=s.replace(new RegExp('(^|[^\\p{L}\\p{M}\\p{N}])'+k+'(?![\\p{L}\\p{M}\\p{N}])','giu'),(_,prefix)=>prefix+v)
  }
 }
 if(style==='chat')return s.replace(/[.।]$/,'')
 if(style==='list')return s.split(/(?:[.!?।]+\s+|\n+|\s+next item\s+)/i).filter(Boolean).map(t=>'• '+t.replace(/^•\s*|[.।]$/g,'')).join('\n')
 s=s.replace(/^([a-z])/,c=>c.toUpperCase())
 if(s&&/[\p{L}\d]$/u.test(s))s+=language==='hi'||language==='mr'?'।':language==='ur'?'۔':'.'
 return s
}
if(typeof module!=='undefined')module.exports=clean
