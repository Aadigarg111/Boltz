const assert=require('node:assert/strict'),fs=require('node:fs'),z=require('node:zlib'),{execFileSync}=require('node:child_process');
const C=require('../web/studio-core.js'),SpeechEngine=require('../web/engine.js');
const fake={n:0,start(){this.n++},push(){},finish(){return this.n===1?'one':'two'},cancel(){}};
const audio=new Float32Array(C.WINDOW+800);
const updates=[];
const cues=C.recognize(fake,audio,'en',x=>updates.push(x));
assert.deepEqual(cues,[{start:0,end:12,text:'one'},{start:12,end:12.05,text:'two'}]);
assert.equal(updates.at(-1).progress,1);
assert.equal(C.stamp(3661.123),'01:01:01,123');
assert.equal(C.exportCues(cues,'txt'),'one\ntwo');
assert.equal(C.exportCues(cues,'srt'),'1\n00:00:00,000 --> 00:00:12,000\none\n\n2\n00:00:12,000 --> 00:00:12,050\ntwo\n');
assert.match(C.exportCues([{start:0,end:1,text:'<script>& -->'}],'vtt'),/&lt;script&gt;&amp; →/);
assert.equal(C.exportCues([{start:0,end:1,text:' '}],'srt'),'');
console.log('Chunk bounds, progress and exports passed');
if(process.argv.includes('--speech')){
 const modelDir=process.env.BOLTZ_MODELS||'web/models';
 const unpack=n=>z.gunzipSync(fs.readFileSync(modelDir+'/'+n+'.gz'));
 const model=new SpeechEngine(fs.readFileSync('web/fast.wasm'),unpack('silero_vad.onnx'),unpack('en-ru-uk.tzf'),unpack('tinypar.tpar'));
 const pcm=execFileSync('ffmpeg',['-v','error','-f','lavfi','-i','flite=text=Let us meet tomorrow morning.:voice=kal16','-af','apad=pad_dur=2','-ac','1','-ar','16000','-f','s16le','pipe:1']);
 const speech=Float32Array.from(new Int16Array(pcm.buffer,pcm.byteOffset,pcm.length/2),x=>x/32768);
 const actual=C.recognize(model,speech,'en');
 console.log(C.exportCues(actual,'vtt'));
 assert.match(C.exportCues(actual,'txt'),/meet tomorrow morning/i);
 console.log('Actual locally generated speech and TinyASR captions passed');
}
