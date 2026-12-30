// Local audio transcription helpers. Each cue covers an independently recognized
// 12-second audio window; timestamps are approximate, not word-aligned.
(function(root){
  const RATE=16000, WINDOW=12*RATE, MAX_SECONDS=300, MAX_BYTES=50*1024*1024;
  function recognize(engine, audio, language, onCue=()=>{}, startFrame=0){
    if(!Number.isInteger(startFrame)||startFrame<0||startFrame>audio.length||
        (startFrame!==audio.length&&startFrame%WINDOW!==0))throw Error('Invalid resume checkpoint');
    const cues=[];
    for(let i=startFrame;i<audio.length;i+=WINDOW){
      const end=Math.min(i+WINDOW,audio.length);
      engine.start(language);
      try{
        for(let j=i;j<end;j+=1600)engine.push(audio.subarray(j,Math.min(j+1600,end)));
        const text=engine.finish().trim();
        if(text){const cue={start:i/RATE,end:end/RATE,text}; cues.push(cue);}
        onCue({cue:text?cues[cues.length-1]:null,progress:end/audio.length,processedFrames:end,totalFrames:audio.length});
      }finally{engine.cancel();}
    }
    return cues;
  }
  function stamp(seconds, separator=','){
    const ms=Math.max(0,Math.round(seconds*1000));
    const two=n=>String(n).padStart(2,'0');
    return [two(Math.floor(ms/3600000)),two(Math.floor(ms/60000)%60),two(Math.floor(ms/1000)%60)].join(':')+separator+String(ms%1000).padStart(3,'0');
  }
  function exportCues(cues,format){
    const valid=cues.filter(c=>c.text.trim());
    if(format==='txt')return valid.map(c=>c.text.trim()).join('\n');
    if(format!=='srt'&&format!=='vtt')throw Error('Unsupported format');
    const s=format==='vtt'?'.':',';
    const blocks=valid.map((c,i)=>{
      // Encode reserved markup in VTT; avoid delimiter injection in both formats.
      let t=c.text.trim().replace(/\r/g,'').replace(/\n{2,}/g,'\n').replace(/-->/g,'→');
      if(format==='vtt')t=t.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
      return (format==='srt'?(i+1)+'\n':'')+stamp(c.start,s)+' --> '+stamp(c.end,s)+'\n'+t;
    });
    return (format==='vtt'?'WEBVTT\n\n':'')+blocks.join('\n\n')+(blocks.length?'\n':'');
  }
  const core={RATE,WINDOW,MAX_SECONDS,MAX_BYTES,recognize,stamp,exportCues};
  if(typeof module!=='undefined')module.exports=core;else root.StudioCore=core;
})(globalThis);
