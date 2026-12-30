importScripts('audio-tools-core.js');
self.onmessage=({data:{arrays,rate,options}})=>{try{const result=AudioLabCore.samples(arrays,rate,0,arrays[0].length,options);postMessage(result,[result.buffer]);}catch(e){postMessage({error:e.message});}};
