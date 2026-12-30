// Boltz v0.5 local developer SDK. Node 24; no dependencies.
import { Buffer } from 'node:buffer';

const LANGUAGES = new Set(['en','ru','uk','hi','mr','ur']);
const MAX_PCM = 480000, MAX_WAV = 8*1024*1024+44;
const MAX_JSON = 64*1024;

export class BoltzError extends Error {
  constructor(code, message, {status=null,retryAfter=null}={}) {
    super(message); this.name='BoltzError'; this.code=code; this.status=status; this.retryAfter=retryAfter;
  }
}
const invalid = message => new BoltzError('INVALID_INPUT', message);
function bytes(input) {
  if (!(input instanceof Uint8Array)) throw invalid('Use raw PCM or WAV as Uint8Array/Buffer');
  return Buffer.from(input.buffer,input.byteOffset,input.byteLength);
}
function pcm(input) {
  const b=bytes(input);
  if (!b.length || b.length>MAX_PCM || b.length%2) throw invalid('PCM must contain 1–240000 signed 16-bit samples (at most 15 seconds)');
  if(b.length>=12 && b.toString('ascii',0,4)==='RIFF' && b.toString('ascii',8,12)==='WAVE') throw invalid('Use wavToPcm16le() to strip and validate WAV headers');
  return b;
}
function parseWave(input) {
  const b=bytes(input);
  if(b.length<44 || b.length>MAX_WAV || b.toString('ascii',0,4)!=='RIFF'||b.toString('ascii',8,12)!=='WAVE'||b.readUInt32LE(4)+8!==b.length) throw invalid('Invalid or oversized RIFF/WAVE file');
  let fmt=false,data=null,offset=12;
  while(offset+8<=b.length) {
    const name=b.toString('ascii',offset,offset+4),size=b.readUInt32LE(offset+4);
    const start=offset+8,end=start+size,padded=end+(size%2);
    if(padded>b.length)throw invalid('Truncated WAV chunk');
    if(name==='fmt '){
      if(fmt||size<16||b.readUInt16LE(start)!==1||b.readUInt16LE(start+2)!==1||b.readUInt32LE(start+4)!==16000||b.readUInt32LE(start+8)!==32000||b.readUInt16LE(start+12)!==2||b.readUInt16LE(start+14)!==16)throw invalid('Expected mono PCM16LE WAV at 16000 Hz');
      fmt=true;
    }
    if(name==='data'){
      if(!fmt||data||!size||size%2)throw invalid('Invalid WAV data chunk');
      data=b.subarray(start,end);
    }
    offset=padded;
  }
  if(offset!==b.length||!data)throw invalid('Missing WAV data or malformed trailing bytes');
  return data;
}
export function wavToPcm16le(input) {
  const b=parseWave(input);
  if (b.length>MAX_PCM) throw invalid('WAV exceeds the API’s 15-second transcription cap');
  return Buffer.from(b);
}
function speakable(text){
  if(typeof text!=='string'||!text.trim()||text.length>1000||!(/^[\x20-\x7e\r\n\t]+$/).test(text))throw invalid('TTS requires 1–1000 English ASCII characters');
  return text;
}
function deadline(ms,signal) {
  if(signal!==undefined&&!(signal instanceof AbortSignal))throw invalid('signal must be an AbortSignal');
  const timeout=AbortSignal.timeout(ms);
  return {signal:signal?AbortSignal.any([signal,timeout]):timeout,timeout,external:signal};
}
function interrupted(d){
  return d.timeout.aborted&&!d.external?.aborted
    ?new BoltzError('TIMEOUT','Local Boltz request timed out')
    :new BoltzError('CANCELLED','Local Boltz request cancelled');
}
async function bounded(response,limit) {
  if(Number(response.headers.get('content-length'))>limit){await response.body?.cancel();throw new BoltzError('BAD_RESPONSE','Response is too large');}
  if(!response.body)throw new BoltzError('BAD_RESPONSE','Missing response body');
  const reader=response.body.getReader(),parts=[];
  let n=0;
  try{
    while(true){const {done,value}=await reader.read();if(done)break;n+=value.byteLength;if(n>limit){await reader.cancel();throw new BoltzError('BAD_RESPONSE','Response is too large');}parts.push(value);}
  }finally{reader.releaseLock();}
  return Buffer.concat(parts,n);
}
function statusMessage(status) {
  switch(status){case 400:return 'Invalid request';case 401:return 'Invalid or revoked API key';case 403:return 'Request denied';case 408:return 'Upload timeout';case 413:return 'Request too large';case 415:return 'Unsupported content format';case 429:return 'Quota exceeded or rate limit';case 503:return 'Speech engine busy or unavailable';default:return 'Unexpected HTTP response';}
}
export class BoltzClient {
  #url; #key; #timeout;
  constructor({key,baseUrl='http://127.0.0.1:8787',timeoutMs=60000}={}) {
    if(typeof key!=='string'||!/^bz_[0-9a-f]{64}$/.test(key))throw invalid('An administrator-issued Boltz API key is required');
    let url;try{url=new URL(baseUrl);}catch{throw invalid('Invalid local API URL');}
    if(url.protocol!=='http:'||!['127.0.0.1','localhost'].includes(url.hostname)||!url.port||url.username||url.password||url.pathname!=='/'||url.search||url.hash)throw invalid('Only the local HTTP preview at localhost or 127.0.0.1 with explicit port is supported');
    url.hostname='127.0.0.1'; this.#url=url.origin; this.#key=key;
    if(!Number.isSafeInteger(timeoutMs)||timeoutMs<1||timeoutMs>120000)throw invalid('timeoutMs must be between 1 and 120000');
    this.#timeout=timeoutMs;
  }
  async #request(path,{method='GET',body,contentType,signal,kind='json'}={}) {
    const d=deadline(this.#timeout,signal);
    if(d.signal.aborted)throw interrupted(d);
    try {
      const headers={Authorization:'Bearer '+this.#key,Accept:kind==='wav'?'audio/wav':'application/json'};
      if(contentType)headers['Content-Type']=contentType;
      const response=await fetch(this.#url+path,{method,body,headers,signal:d.signal,redirect:'error',cache:'no-store'});
      if(!response.ok){
        await response.body?.cancel();
        const raw=response.headers.get('Retry-After'),retryAfter=raw&&/^\d{1,6}$/.test(raw)?Number(raw):null;
        throw new BoltzError('HTTP_'+response.status,statusMessage(response.status),{status:response.status,retryAfter});
      }
      const content=response.headers.get('content-type')?.split(';')[0].trim();
      if(content!==(kind==='wav'?'audio/wav':'application/json')){await response.body?.cancel();throw new BoltzError('BAD_RESPONSE','Unexpected response format');}
      const result=await bounded(response,kind==='wav'?MAX_WAV:MAX_JSON);
      if(kind==='wav'){try{parseWave(result);}catch{throw new BoltzError('BAD_RESPONSE','Invalid WAV response');}return result;}
      try{return JSON.parse(result);}catch{throw new BoltzError('BAD_RESPONSE','Invalid JSON response');}
    }catch(e){
      if(d.signal.aborted)throw interrupted(d);
      if(e instanceof BoltzError)throw e;
      throw new BoltzError('NETWORK','Could not reach the local Boltz API');
    }
  }
  async transcribe(input,{language='en',signal}={}) {
    if(!LANGUAGES.has(language))throw invalid('Unsupported transcription language');
    const audio=pcm(input);
    const r=await this.#request('/v1/transcribe?language='+language,{method:'POST',body:audio,contentType:'application/octet-stream',signal});
    if(typeof r?.text!=='string'||r.language!==language||!Number.isFinite(r.audioSeconds)||Math.abs(r.audioSeconds-audio.length/32000)>0.001)throw new BoltzError('BAD_RESPONSE','Invalid transcript response');
    return r;
  }
  async speech(text,{signal}={}) {
    return this.#request('/v1/speech',{method:'POST',body:JSON.stringify({text:speakable(text)}),contentType:'application/json',signal,kind:'wav'});
  }
  async usage({signal}={}) {
    const r=await this.#request('/v1/usage',{signal});
    if(!r||typeof r.plan!=='string'||!/^\d{4}-\d{2}$/.test(r.month)||!Number.isSafeInteger(r.used?.sttSeconds)||r.used.sttSeconds<0||!Number.isSafeInteger(r.used?.ttsChars)||r.used.ttsChars<0||!Number.isSafeInteger(r.limits?.sttSeconds)||!Number.isSafeInteger(r.limits?.ttsChars)||!Number.isSafeInteger(r.limits?.rpm))throw new BoltzError('BAD_RESPONSE','Invalid usage response');
    return r;
  }
}
export async function voiceTurn(client,input,{respond,language='en',signal,timeoutMs=120000}={}) {
  if(!(client instanceof BoltzClient)||typeof respond!=='function')throw invalid('A Boltz client and caller-supplied response callback are required');
  if(!Number.isSafeInteger(timeoutMs)||timeoutMs<1||timeoutMs>180000)throw invalid('Invalid turn timeout');
  const d=deadline(timeoutMs,signal);
  const transcript=await client.transcribe(input,{language,signal:d.signal}).catch(e=>{if(d.signal.aborted)throw interrupted(d);throw e;});
  if(d.signal.aborted)throw interrupted(d);
  let remove;let reply;
  try{
    const cancel=new Promise((_,reject)=>{const listener=()=>reject(interrupted(d));remove=()=>d.signal.removeEventListener('abort',listener);d.signal.addEventListener('abort',listener,{once:true});if(d.signal.aborted)listener();});
    reply=await Promise.race([Promise.resolve().then(()=>respond(transcript.text,{signal:d.signal,transcript})),cancel]);
  }catch(e){if(d.signal.aborted)throw interrupted(d);throw new BoltzError('CALLBACK','Caller response callback failed');}finally{remove?.();}
  if(d.signal.aborted)throw interrupted(d);
  const wav=await client.speech(reply,{signal:d.signal}).catch(e=>{if(d.signal.aborted)throw interrupted(d);throw e;});
  return {transcript,reply,wav};
}
