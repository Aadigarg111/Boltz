const assert=require('node:assert/strict'),C=require('../web/audio-tools-core.js');
const rate=48000,N=rate*2,a=new Float32Array(N),b=new Float32Array(N);
for(let i=rate/4;i<N-rate/4;i++){a[i]=.25;b[i]=-.125;}
assert.deepEqual(C.clipBounds(.5,1.5,N,rate),[24000,72000]);
assert.deepEqual(C.silenceBounds([a,b],rate,0,N,-45),[9600,86400]);
assert.throws(()=>C.clipBounds(1,3,N,rate));
assert.throws(()=>C.silenceBounds([new Float32Array(100)],rate,0,100,-45));
const s=C.samples([a,b],rate,24000,72000),v=new DataView(s.buffer);
assert.equal(s.duration,1);assert.equal(s.frames,48000);assert.equal(s.buffer.byteLength,192044);assert.equal(v.getUint16(22,true),2);assert.equal(v.getUint32(24,true),48000);assert.equal(v.getInt16(44,true),8192);assert.equal(v.getInt16(46,true),-4096);
const m=C.samples([a,b],rate,24000,72000,{mono:true,normalize:true}),mv=new DataView(m.buffer);
assert.equal(m.buffer.byteLength,96044);assert.equal(m.channels,1);assert.ok(Math.abs(mv.getInt16(44,true)-29204)<3);
assert.throws(()=>C.samples([a],rate,0,100,{gainDb:100}));
console.log('Audio Lab exact trim, WAV PCM headers, silence bounds, mono and normalization passed');
