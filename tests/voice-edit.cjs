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
 await cleanup({...req,headers:{origin:'https://other.invalid'}},res);assert.equal(res.code,403)
 await cleanup({...req,method:'OPTIONS'},res);assert.equal(res.code,204)
 await cleanup({...req,body:{text:'x'.repeat(1001),language:'en'}},res);assert.equal(res.code,400)
 await cleanup({...req,body:{text:'Test',language:'hi'}},res);assert.equal(res.code,400)
 const {safeEdit}=require('../server/grammar.cjs')
 assert(!safeEdit('I need 3.','I need 4.'))
 assert(!safeEdit('Do not cancel.','Do cancel.'))
 assert(!safeEdit('I want apples.','I think I want apples.'))
 assert(!safeEdit('Call Aadi.','Call Aditi.'))
 for(const [before,after] of [
  ['We is ready.', 'We are ready.'],
  ['I has a dog.', 'I have a dog.'],
  ['She have two cats.', 'She has two cats.'],
  ['I I need three apples.', 'I need three apples.'],
  ['Contact me at a@example.com.','Contact me at a@example.com.'],
  ['We is ready.\nI has a dog.', 'We are ready.\nI have a dog.']
 ]){
  await cleanup({...req,body:{text:before,language:'en'}},res)
  assert.equal(res.code,200);assert.equal(res.data.text,after)
 }
 global.fetch=async()=>({ok:false})
 await assert.rejects(improveText('hi','en',new AbortController().signal))
 console.log('Voice commands, origin, language, real T5 inference, output guards and failure tests passed')
}
test().catch(e=>{console.error(e);process.exitCode=1})
