// Run on the audio thread. Deliver 32 ms at a time, independent of UI rendering.
class BoltzCapture extends AudioWorkletProcessor {
 constructor(){
  super()
  this.samples=new Float32Array(512)
  this.offset=0
 }
 process([input]){
  if(!input[0])return true
  for(const sample of input[0]){
   this.samples[this.offset++]=sample
   if(this.offset===this.samples.length){
    this.port.postMessage(this.samples,[this.samples.buffer])
    this.samples=new Float32Array(512)
    this.offset=0
   }
  }
  return true
 }
}
registerProcessor('boltz-capture',BoltzCapture)
