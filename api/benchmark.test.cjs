'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {parseArgs,capacity,parseWav,normalize}=require('./benchmark.cjs');
test('benchmark flags validate ranges and paired inputs',()=>{
 assert.deepEqual(parseArgs([]),{warmRuns:3,monthlyInr:null,utilization:null,helpRequested:false});
 assert.deepEqual(parseArgs(['--warm-runs','2','--monthly-inr','2248','--utilization','.2']),{warmRuns:2,monthlyInr:2248,utilization:.2,helpRequested:false});
 for(const args of [['--warm-runs','0'],['--warm-runs','1.5'],['--warm-runs','11'],['--monthly-inr','2248'],['--monthly-inr','-1'],['--monthly-inr','Infinity'],['--monthly-inr','2248','--utilization','0'],['--monthly-inr','2248','--utilization','1.1'],['--utilization','.2'],['--warm-runs'],['--foo'],['--monthly-inr','']]) assert.throws(()=>parseArgs(args));
 assert(parseArgs(['--help']).helpRequested);
});
test('capacity uses measured RTF and explicit utilization, no implicit quote',()=>{
 const v=capacity(2248,.2,1.86);
 assert.equal(v.estimatedAudioMinutes,4645.16);assert.equal(v.estimatedFixedInrPerAudioMinute,.4839);
 assert.equal(capacity(0,1,1).estimatedAudioMinutes,43200);
 assert.equal(capacity(0,1,1).estimatedFixedInrPerAudioMinute,0);
 for(const args of [[-1,.2,1], [NaN,.2,1],[1,0,1],[1,2,1],[1,.2,0],[1,.2,Infinity]])assert.throws(()=>capacity(...args));
});
test('PCM WAV contract validates fields and refuses malformed or odd-length payloads',()=>{
 const b=Buffer.alloc(48);b.write('RIFF');b.writeUInt32LE(40,4);b.write('WAVEfmt ',8);b.writeUInt32LE(16,16);b.writeUInt16LE(1,20);b.writeUInt16LE(1,22);b.writeUInt32LE(16000,24);b.writeUInt32LE(32000,28);b.writeUInt16LE(2,32);b.writeUInt16LE(16,34);b.write('data',36);b.writeUInt32LE(4,40);
 assert.deepEqual(parseWav(b),Buffer.alloc(4));
 for(const [offset,n] of [[4,0],[16,15],[20,2],[22,2],[24,8000],[28,0],[32,1],[34,8],[40,2]]){const invalid=Buffer.from(b);invalid.writeUInt16LE(n,offset);assert.throws(()=>parseWav(invalid));}
 assert.throws(()=>parseWav(b.subarray(0,47)));
 assert.equal(normalize(' Let us meet TOMORROW morning.  '),'let us meet tomorrow morning');
});
