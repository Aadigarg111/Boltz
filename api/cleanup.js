// Vercel function: accepts short transcripts only. No client-supplied keys,
// model IDs, URLs, service prompts, field contents or microphone streams.
const origins=new Set(['https://boltz.aadigarg.in','https://app.boltz.invalid','boltz://app'])
const limits=new Map()
let running=0
module.exports=async function cleanup(req,res){
 res.setHeader('Cache-Control','no-store')
 res.setHeader('Vary','Origin')
 const origin=req.headers.origin
 if(!origins.has(origin))return res.status(403).end()
 res.setHeader('Access-Control-Allow-Origin',origin)
 res.setHeader('Access-Control-Allow-Headers','Content-Type')
 res.setHeader('Access-Control-Allow-Methods','POST, OPTIONS')
 if(req.method==='OPTIONS')return res.status(204).end()
 if(req.method!=='POST')return res.status(405).end()
 if(!/^application\/json\b/i.test(req.headers['content-type']||''))return res.status(415).end()
 const {text,language}=req.body||{}
 if(typeof text!=='string'||!text.trim()||text.length>1000||language!=='en')return res.status(400).end()
 const now=Date.now()
 for(const [ip,entry] of limits)if(now>=entry.until)limits.delete(ip)
 const ip=req.headers['x-vercel-forwarded-for']||req.socket.remoteAddress
 if(!limits.has(ip)){
  if(limits.size>=5000)return res.status(429).end()
  limits.set(ip,{until:now+60000,count:0})
 }
 if(++limits.get(ip).count>12)return res.status(429).end()
 if(running>=2)return res.status(429).end()
 running++
 try{
  const {correct}=require('../server/grammar.cjs')
  return res.status(200).json({text:await correct(text)})
 }catch(error){
  // Neither the input nor a model exception containing it belongs in logs.
  console.warn('Grammar engine unavailable',error.code==='MODULE_NOT_FOUND'?'runtime':error.code==='ENOENT'?'model':'inference')
  return res.status(503).end()
 }finally{running--}
}
