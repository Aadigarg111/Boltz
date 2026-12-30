const Engine=require('../web/engine.js'),fs=require('fs'),z=require('zlib'),assert=require('node:assert/strict')
const read=name=>fs.readFileSync('web/'+name),unpack=name=>z.gunzipSync(read('models/'+name+'.gz'))
for(const [model,langs] of [['en-ru-uk',['en','ru','uk']],['hi-mr-ur',['hi','mr','ur']]]){
const engine=new Engine(read('tinyasr.wasm'),unpack('silero_vad.onnx'),unpack(model+'.tzf'),unpack('tinypar.tpar'))
for(const lang of langs){
engine.start(lang)
engine.push(new Float32Array(4096))
assert.equal(engine.finish(),'')
console.log(lang,'ready')
}
if(process.argv[2]&&model.startsWith('en')){
const buf=fs.readFileSync(process.argv[2])
const pcm=Float32Array.from(new Int16Array(buf.buffer,buf.byteOffset,buf.length/2),x=>x/32768)
engine.start('en')
for(let pass=0;pass<3;pass++){engine.start('en');const start=performance.now();let first=false;for(let i=0;i<pcm.length;i+=1600){let t=engine.push(pcm.subarray(i,i+1600));if(!first&&t){console.log('first',t,(i+1600)/16,performance.now()-start);first=true}};console.log('pass',pass,performance.now()-start)
const end=performance.now();const s=engine.finish(); console.log('final ms',performance.now()-end);console.log(s);assert.match(s,/what your country can do for you/i)
}}}
