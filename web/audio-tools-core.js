(function(root){
const RATE=48000, MAX_SECONDS=300, MAX_BYTES=50*1024*1024;
function clipBounds(start,end,frames,rate){
  if(!Number.isFinite(start)||!Number.isFinite(end)||start<0||end<=start)throw Error('Choose a valid start and end time.');
  const lo=Math.round(start*rate),hi=Math.min(frames,Math.round(end*rate));
  if(lo>=hi||hi-lo<1||end>frames/rate+0.000001)throw Error('Trim range is outside the recording.');
  return [lo,hi];
}
function silenceBounds(channels,rate,lo,hi,thresholdDb=-45,padSeconds=.05){
  const threshold=10**(thresholdDb/20), block=Math.max(1,Math.round(rate*.01));let first=-1,last=-1;
  for(let i=lo;i<hi;i+=block){
    const stop=Math.min(i+block,hi);let peak=0;
    for(const c of channels)for(let j=i;j<stop;j++)peak=Math.max(peak,Math.abs(c[j]));
    if(peak>=threshold){if(first<0)first=i;last=stop;}
  }
  if(first<0)throw Error('No sound above the selected silence threshold.');
  const pad=Math.round(padSeconds*rate);
  return [Math.max(lo,first-pad),Math.min(hi,last+pad)];
}
function samples(channels,rate,lo,hi,{mono=false,normalize=false,gainDb=0}={}){
  if(!Array.isArray(channels)||channels.length<1||channels.length>2||!Number.isInteger(rate)||rate<1||!Number.isInteger(lo)||!Number.isInteger(hi)||lo<0||hi<=lo||channels.some(c=>!(c instanceof Float32Array)||c.length<hi))throw Error('Invalid PCM data');
  if(!Number.isFinite(gainDb)||gainDb< -24||gainDb>12)throw Error('Gain must be between −24 and +12 dB.');
  const count=mono?1:channels.length;
  const read=(i,c)=>mono&&channels.length===2?(channels[0][i]+channels[1][i])/2:channels[c][i];
  let peak=0;
  if(normalize)for(let i=lo;i<hi;i++)for(let c=0;c<count;c++)peak=Math.max(peak,Math.abs(read(i,c)));
  const scale=(normalize&&peak>0?0.891250938/peak:1)*10**(gainDb/20),frames=hi-lo,bytes=44+frames*count*2;
  const buffer=new ArrayBuffer(bytes), v=new DataView(buffer);
  const ascii=(offset,s)=>{for(let i=0;i<s.length;i++)v.setUint8(offset+i,s.charCodeAt(i));};
  ascii(0,'RIFF'); v.setUint32(4,bytes-8,true);ascii(8,'WAVE');ascii(12,'fmt ');
  v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,count,true);v.setUint32(24,rate,true);v.setUint32(28,rate*count*2,true);v.setUint16(32,count*2,true);v.setUint16(34,16,true);ascii(36,'data');v.setUint32(40,bytes-44,true);
  let clipped=0, at=44;
  for(let i=lo;i<hi;i++)for(let c=0;c<count;c++){
    const raw=read(i,c)*scale;if(Math.abs(raw)>1)clipped++;
    const n=Math.min(1,Math.max(-1,raw));v.setInt16(at,Math.round(n<0?n*32768:n*32767),true);at+=2;
  }
  return {buffer,frames,channels:count,duration:frames/rate,clipped};
}
const core={RATE,MAX_SECONDS,MAX_BYTES,clipBounds,silenceBounds,samples};
if(typeof module!=='undefined')module.exports=core;else root.AudioLabCore=core;
})(globalThis);
