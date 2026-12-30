// TinyASR's single-threaded WebAssembly C ABI. One model and one session at a time.
class SpeechEngine {
  constructor(bytes,vad,model,para) {
    const x=this.x=new WebAssembly.Instance(new WebAssembly.Module(bytes),{env:{now:()=>performance.now()/1000}}).exports
    this.err=x.tinyasr_alloc(512)
    const m=this.write(model), v=this.write(vad)
    this.model=x.tinyasr_load(m,model.length,v,vad.length,this.err,512)
    x.tinyasr_dealloc(m,model.length);x.tinyasr_dealloc(v,vad.length)
    if(!this.model) throw Error(this.read(this.err)||'Model unavailable')
    if(para){ const p=this.write(para);x.tinyasr_set_para(this.model,p,para.length,this.err,512);x.tinyasr_dealloc(p,para.length) }
  }
  write(bytes){
    const p=this.x.tinyasr_alloc(bytes.length)
    new Uint8Array(this.x.memory.buffer,p,bytes.length).set(bytes)
    return p
  }
  read(p){
    if(!p)return ''
    const all=new Uint8Array(this.x.memory.buffer)
    return new TextDecoder().decode(all.subarray(p,all.indexOf(0,p)))
  }
  start(lang){
    this.cancel()
    const x=this.x, code=new TextEncoder().encode(lang+'\0'),p=this.write(code)
    this.session=x.tinyasr_session_new(this.model,p,x.tinyasr_clock(),1,0,this.err,512)
    x.tinyasr_dealloc(p,code.length)
    if(!this.session)throw Error(this.read(this.err)||'Language unavailable')
    this.words=[];this.live=[]
  }
  events(p){
    for(const e of JSON.parse(this.read(p)||'[]')){
      if(e.type==='commit'){this.words.push(...e.words);this.live=[]}
      if(e.type==='replace'){this.words=e.words;this.live=[]}
      if(e.type==='partial')this.live=[...e.open,...e.tail]
    }
    return this.words.concat(this.live).map(w=>(w.join?'':' ')+w.text).join('').trim()
  }
  push(audio){
    const x=this.x,p=this.write(new Uint8Array(audio.buffer,audio.byteOffset,audio.byteLength))
    try{return this.events(x.tinyasr_session_push(this.session,p,audio.length))}
    finally{x.tinyasr_dealloc(p,audio.byteLength)}
  }
  cancel(){if(this.session)this.x.tinyasr_session_free(this.session);this.session=0}
  finish(){try{return this.events(this.x.tinyasr_session_finish(this.session))}finally{this.cancel()}}
}
if(typeof module!=='undefined')module.exports=SpeechEngine
