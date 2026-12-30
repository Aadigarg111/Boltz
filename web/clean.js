function roman(text) {
 const consonants=Object.fromEntries([...('कखगघङचछजझञटठडढणतथदधनपफबभमयरलवशषसहक़ख़ग़ज़ड़ढ़फ़')].map((x,i)=>[x,'k kh g gh n ch chh j jh n t th d dh n t th d dh n p ph b bh m y r l v sh sh s h q kh g z d dh f'.split(' ')[i]]))
 const signs={'ा':'a','ि':'i','ी':'i','ु':'u','ू':'u','े':'e','ै':'ai','ो':'o','ौ':'au','ृ':'ri','ं':'n','ँ':'n','्':'','अ':'a','आ':'aa','इ':'i','ई':'ee','उ':'u','ऊ':'oo','ए':'e','ऐ':'ai','ओ':'o','औ':'au','।':'.'}
 const common={'मैं':'main','में':'mein','है':'hai','हैं':'hain','कल':'kal','आज':'aaj','मुझे':'mujhe','ठीक':'theek','भाई':'bhai','नहीं':'nahi','करना':'karna','करते':'karte','करेंगे':'karenge','किया':'kiya','क्या':'kya','साथ':'saath','अच्छा':'achha','हूँ':'hoon','हूं':'hoon','करो':'karo','प्लीज':'please','मीटिंग':'meeting','बजे':'baje','भेज':'bhej','दो':'do','आप':'aap','को':'ko','एक':'ek'}
 return text.replace(/[ऀ-ॣ]+/gu,word=>common[word]||[...word.replace(/़/g,'')].map((c,i,a)=>consonants[c]?consonants[c]+((consonants[a[i+1]]||a[i+1]==='ं')&&a[i+1]!=='्'?'a':''):signs[c]??c).join('')).replace(/।/g,'.')
}
function clean(input,settings={}){
 const {style='clean',language='en',dictionary='',snippets='',filler=true,commands=true}=settings
 let s=input.trim()
 if(style==='raw')return s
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
   s=s.replace(new RegExp('(^|[^\\\\p{L}\\\\p{M}\\\\p{N}])'+k+'(?![\\\\p{L}\\\\p{M}\\\\p{N}])','giu'),(_,prefix)=>prefix+v)
  }
 }
 if(style==='chat')return s.replace(/[.।]$/,'')
 if(style==='list')return s.split(/(?:[.!?।]+\s+|\n+|\s+next item\s+)/i).filter(Boolean).map(t=>'• '+t.replace(/^•\s*|[.।]$/g,'')).join('\n')
 s=s.replace(/^([a-z])/,c=>c.toUpperCase())
 if(s&&/[\p{L}\d]$/u.test(s))s+=language==='hi'||language==='mr'?'।':language==='ur'?'۔':'.'
 return s
}
if(typeof module!=='undefined')module.exports=clean
