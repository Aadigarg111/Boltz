'use strict';
const {parentPort}=require('node:worker_threads'),engine=require('./engine.cjs');
parentPort.on('message',({type,payload,lang})=>{try{parentPort.postMessage({result:type==='stt'?engine.transcribe(Buffer.from(payload),lang):engine.synth(payload)});}catch{parentPort.postMessage({error:true});}});
