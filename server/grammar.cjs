// T5-Efficient-TINY by visheratin, revision and model hashes in scripts/correction.sh.
const path=require('node:path')
const fs=require('node:fs')
const ort=require('onnxruntime-node')
const {Tokenizer}=require('@huggingface/tokenizers')
let ready
async function load(){
 const file=name=>path.join(process.cwd(),'cleanup-model',name)
 const read=name=>JSON.parse(fs.readFileSync(file(name),'utf8'))
 const tokenizer=new Tokenizer(read('tokenizer.json'),read('tokenizer_config.json'))
 const options={intraOpNumThreads:1,interOpNumThreads:1}
 const [encoder,decoder]=await Promise.all(['encoder_model_quant.onnx','init_decoder_quant.onnx'].map(name=>ort.InferenceSession.create(file(name),options)))
 return {tokenizer,encoder,decoder}
}
function tensor(data){
 return new ort.Tensor('int64',BigInt64Array.from(data,BigInt),[1,data.length])
}
function safeEdit(source,candidate){
 if(!candidate||candidate.includes('<')||candidate.includes('\n'))return false
 // Reject inserted phrases, lost numbers, changed polarity and proper names.
 const words=s=>s.match(/[\p{L}\d'’]+/gu)||[]
 const before=words(source),after=words(candidate)
 if(!after.length||after.length>before.length||after.length<before.length*.6)return false
 const important=s=>s.match(/\d+(?:[.,:]\d+)*|\b(?:no|not|never|without|none|cannot|[a-z]+n['’]t)\b/gi)||[]
 if(JSON.stringify(important(source))!==JSON.stringify(important(candidate)))return false
 for(const word of before.slice(1))if(/[A-Z]/.test(word)&&word!=='I'&&!after.includes(word))return false
 const normalize=s=>s.toLowerCase().replace(/^(?:is|am|are)$/,'be').replace(/^(?:has|have)$/,'have').replace(/^(?:was|were)$/,'was').replace(/(?:es|s)$/,'')
 const original=before.map(normalize)
 const edited=after.map(normalize)
 return original.every(w=>edited.includes(w))&&edited.every(w=>original.includes(w))
}
async function correct(text){
 const {encoder,decoder,tokenizer}=await (ready??=load().catch(e=>{ready=null;throw e}))
 const deadline=Date.now()+4000
 let budget=150
 const result=[]
 for(const sentence of text.split(/(\n+|(?<=[.?!]) +)/)){
  if(!sentence.trim()||sentence.length>300||/[@<>/\\_]|https?:|[^\x20-\x7e‘’“”–—]/i.test(sentence)){
   result.push(sentence);continue
  }
  // Remove common pronoun false starts before decoding.
  const source=sentence.replace(/\b(I|you|he|she|we|they|it)(?: +\1)+\b/gi,'$1')
  const {ids,attention_mask}=tokenizer.encode(source)
  if(ids.length>56||ids.length>budget||ids.includes(2)||Date.now()>=deadline){
   result.push(sentence);continue
  }
  budget-=ids.length
  const mask=tensor(attention_mask)
  const {hidden_states}=await encoder.run({input_ids:tensor(ids),attention_mask:mask})
  const input=[0]
  let answer=sentence
  while(input.length<=ids.length+4&&Date.now()<deadline){
   const {logits}=await decoder.run({input_ids:tensor(input),encoder_attention_mask:mask,encoder_hidden_states:hidden_states},['logits'])
   const row=logits.data.subarray(-logits.dims.at(-1))
   let best=0
   for(let i=1;i<row.length;i++)if(row[i]>row[best])best=i
   if(best===1){
    const edit=tokenizer.decode(input,{skip_special_tokens:true}).trim()
    answer=safeEdit(source,edit)?edit:source
    break
   }
   if(best===0||best===2)break
   input.push(best)
  }
  result.push(answer)
 }
 return result.join('')
}
module.exports={correct,safeEdit}
