function roman(text) {
 const consonants=Object.fromEntries([...('कखगघङचछजझञटठडढणतथदधनपफबभमयरलवशषसहक़ख़ग़ज़ड़ढ़फ़')].map((x,i)=>[x,'k kh g gh n ch chh j jh n t th d dh n t th d dh n p ph b bh m y r l v sh sh s h q kh g z d dh f'.split(' ')[i]]))
 const signs={'ा':'a','ि':'i','ी':'i','ु':'u','ू':'u','े':'e','ै':'ai','ो':'o','ौ':'au','ृ':'ri','ं':'n','ँ':'n','्':'','अ':'a','आ':'aa','इ':'i','ई':'ee','उ':'u','ऊ':'oo','ए':'e','ऐ':'ai','ओ':'o','औ':'au','।':'.'}
 const common={'मैं':'main','में':'mein','है':'hai','हैं':'hain','कल':'kal','आज':'aaj','मुझे':'mujhe','ठीक':'theek','भाई':'bhai','नहीं':'nahi','करना':'karna','करते':'karte','करेंगे':'karenge','किया':'kiya','क्या':'kya','साथ':'saath','अच्छा':'achha','हूँ':'hoon','हूं':'hoon','करो':'karo','प्लीज':'please','मीटिंग':'meeting','बजे':'baje','भेज':'bhej','दो':'do','आप':'aap','को':'ko','एक':'ek','हम':'hum','तुम':'tum','हो':'ho','कब':'kab','कहाँ':'kahan','कहां':'kahan','कैसे':'kaise','क्यों':'kyun','कौन':'kaun','कितने':'kitne','कितनी':'kitni','बात':'baat','कर':'kar','सकते':'sakte','मिल':'mil','समय':'samay','पर':'par'}
 return text.replace(/[ऀ-ॣ]+/gu,word=>common[word]||[...word.replace(/़/g,'')].map((c,i,a)=>consonants[c]?consonants[c]+((consonants[a[i+1]]||a[i+1]==='ं')&&a[i+1]!=='्'?'a':''):signs[c]??c).join('')).replace(/।/g,'.')
}
// TinyASR supplies sentence boundaries. Fill in missing marks without
// splitting abbreviations, decimals or the user's own line breaks.
function polish(text,language){
 const period=language==='hi'||language==='mr'?'।':language==='ur'?'۔':'.'
 const question=language==='ur'?'؟':'?'
 const questions={
  en:/^(?:(?:hey|hi|hello|so|well|please|okay|ok)[, ]+)?(?:(?:can|could|will|would|should|shall|may|do|does|did|have|has|is|are|was|were|am|couldn't|can't|don't|isn't|aren't) (?:i|you|he|she|it|we|they|there|this|that|the|my|our|your|anyone|someone)\b|(?:what|where|when|why|who|how|which)(?:['’]s\b| (?:time|day|date|much|many|long|far|soon|can|will|did|does|do|is|are|am|has|have|was|were|would|could|should)\b))/i,
  hi:/^(?:क्या|क्यों|कैसे|कहाँ|कहां|कब|कौन)\s|\s(?:कब|कहाँ|कहां|क्यों|कैसे|कितने|कितनी|क्या)(?:\s|$)/u,
  hinglish:/^(?:kya|kyun|kaise|kahan|kab|kaun) |\b(?:kab|kahan|kyun|kaise|kitne|kitni|kya)\b/i,
  mr:/^(?:काय|कुठे|कधी|कोण|कसे)\s|\s(?:का|कधी|कुठे|कसे)(?:\s|$)/u,
  ur:/^(?:کیا|کیوں|کب|کون|کہاں|کیسے)\s|\s(?:کہاں|کب|کیسے|کیا)(?:\s|$)/u,
  ru:/^(?:как|когда|почему|где|кто|зачем|куда|сколько|можно ли|можешь ли|не могли бы вы)\s/iu,
  uk:/^(?:як|коли|чому|де|хто|навіщо|куди|скільки|чи)\s/iu
 }
 const sentences=text.split(/([.!?।؟۔\uE000]+(?=\s|$)|\n+)/u)
 for(let i=0;i<sentences.length;i+=2){
  let line=sentences[i]
  if(!line)continue
  if(language==='en'){
   line=line.replace(/\bi(?= |$|['’](?:ll|m|ve|d)\b)/g,'I')
    .replace(/^(\s*)(hey|hi|hello|well|yes|no|okay|ok|thanks|actually|however|also|finally|unfortunately) (?=(?:can|will|would|could|how|what|when|where|let|please|thanks|we|you|i|this|that|it|there|here|the)\b)/i,'$1$2, ')
    .replace(/ (but|so) (?=(?:i|we|you|she|he|it|they) )/gi,(match,word,offset,s)=>/[,;:]$/.test(s.slice(0,offset))?match:', '+word+' ')
  }
  if(!i||!sentences[i-1].includes('\n'))line=line.replace(/^(\s*[“"‘(]*)(\p{Ll})/u,(_,prefix,ch)=>prefix+ch.toUpperCase())
  sentences[i]=line
  const mark=sentences[i+1]
  if(mark&&(!/^[.।۔]$/.test(mark)))continue
  if(!/[\p{L}\p{M}\p{N}]$/u.test(line))continue
  const phrase=line.trimStart()
  const asking=questions[language]?.test(phrase)||(language==='hinglish'&&questions.en.test(phrase))
  if(asking||!mark)sentences[i+1]=asking?question:period
 }
 return sentences.join('')
}
function clean(input,settings={}){
 const {style='clean',language='en',dictionary='',snippets='',filler=true,commands=true}=settings
 let s=input.trim()
 if(style==='raw')return s
 if(filler)s=s.replace(/(^|[^\p{L}\p{M}\p{N}'’_-])(?:u+m+|u+h+|e+r+m+|h+m+m+|अम्म+|उम्म+|हम्म+)(?![\p{L}\p{M}\p{N}'’_-])[,.:;!?।]*/giu,'$1')
 if(language==='hinglish')s=roman(s)
 if(commands)s=s.replace(/\b(new paragraph|new line|full stop|question mark|exclamation mark|comma|bullet point)\b[,.]?/gi,(_,k)=>({'new paragraph':'\n\n','new line':'\n','full stop':'\uE000','question mark':'?','exclamation mark':'!','comma':',','bullet point':'\n• '})[k.toLowerCase()])
 s=s.replace(/[ \t]+/g,' ').replace(/ *\n */g,'\n').replace(/ +([,.?!।\uE000])/g,'$1').replace(/([,.?!।\uE000])[,]+/g,'$1').replace(/^[,;: ]+/,'').trim()
 for(const lines of [dictionary,snippets]){
  for(const line of lines.split('\n')){
   const [key,...rest]=line.split('='),v=rest.join('=').trim().replace(/\\n/g,'\n')
   if(!key.trim()||!v)continue
   const k=key.trim().replace(/[.*+?^${}()|[\]\\]/g,'\\$&')
   if(s.replace(/[.!?।]$/,'').toLowerCase()===key.trim().toLowerCase())return v
   s=s.replace(new RegExp('(^|[^\\p{L}\\p{M}\\p{N}])'+k+'(?![\\p{L}\\p{M}\\p{N}])','giu'),(_,prefix)=>prefix+v)
  }
 }
 if(style!=='clean')s=s.replace(/\uE000/g,'.')
 if(style==='chat')return s.replace(/[.।]$/,'')
 if(style==='list')return s.split(/(?:[.!?।]+\s+|\n+|\s+next item\s+)/i).filter(Boolean).map(t=>'• '+t.replace(/^•\s*|[.।]$/g,'')).join('\n')
 return polish(s,language).replace(/\uE000/g,'.')
}
if(typeof module!=='undefined')module.exports=clean
