const assert=require('node:assert/strict')
const {voiceEdit,improveText}=require('../web/voice-edit.js')
const cleanup=require('../api/cleanup.js')
assert.equal(voiceEdit('Command, uppercase hello world.'),'HELLO WORLD')
assert.equal(voiceEdit('Command bullet list tea next item milk.'),'• tea\n• milk')
assert.equal(voiceEdit('replace Monday with Friday.','Meet Monday.'),'Meet Friday.')
assert.equal(voiceEdit('replace July with May.','Meet Monday.'),null)
assert.equal(voiceEdit('lowercase','BOLTZ'),'boltz')
assert.equal(voiceEdit('delete last word','First second'),'First')
assert.equal(voiceEdit('send this email','Test'),null)
const req={headers:{origin:'https://boltz.aadigarg.in','content-type':'application/json'},method:'POST',body:{text:'I I need 3.',language:'en'},socket:{remoteAddress:'localhost'}}
const res={setHeader(){},status(code){this.code=code;return this},end(){},json(data){this.data=data}}
async function test(){
 const env=process.env
 delete env.AI_GATEWAY_API_KEY;delete env.VERCEL_OIDC_TOKEN
 await cleanup({...req,headers:{origin:'https://other.invalid'}},res);assert.equal(res.code,403)
 await cleanup(req,res);assert.equal(res.code,503)
 env.AI_GATEWAY_API_KEY='test-only'
 let reply='I need 3.'
 global.fetch=async(url,opts)=>{
  if(url.endsWith('/models'))return {ok:true,json:async()=>({data:[{id:'nvidia/nemotron-3.5-lightning-free',pricing:{input:'0',output:'0'}}]})}
  assert.equal(opts.headers.Authorization,'Bearer test-only')
  return {ok:true,json:async()=>({choices:[{finish_reason:'stop',message:{content:reply}}]})}
 }
 await cleanup(req,res);assert.equal(res.code,200);assert.equal(res.data.text,reply)
 reply='I need 4.';await cleanup(req,res);assert.equal(res.code,502)
 global.fetch=async()=>({ok:false})
 await assert.rejects(improveText('hi','en',new AbortController().signal))
 console.log('Voice commands, backend origin, key, AI output and failure tests passed')
}
test().catch(e=>{console.error(e);process.exitCode=1})
