// A deterministic turn-based voice agent starter. Replace only respond() with your own logic.
import {readFile,writeFile,stat} from 'node:fs/promises';
import {BoltzClient,BoltzError,wavToPcm16le,voiceTurn} from '../clients/boltz.mjs';
const [input,output]=process.argv.slice(2);
if(!input||!output){console.error('Usage: node examples/voice-turn.mjs input.wav reply.wav');process.exitCode=1;}else{
 const stop=new AbortController();process.once('SIGINT',()=>stop.abort());
 try{
  const info=await stat(input);if(!info.isFile()||info.size>8*1024*1024+44)throw new BoltzError('INVALID_INPUT','Input must be a local WAV file within 8 MiB');
  const pcm=wavToPcm16le(await readFile(input));
  const client=new BoltzClient({key:process.env.BOLTZ_KEY});
  const result=await voiceTurn(client,pcm,{signal:stop.signal,respond(text){
   // Explicit starter rules, not an LLM or a neural conversation service.
   if(/tomorrow|meeting|meet/i.test(text))return 'Thanks. I have heard your request about a meeting.';
   if(/hello|hi there/i.test(text))return 'Hello. How can I help?';
   return 'I heard you. Please tell me a little more.';
  }});
  // Do not overwrite an existing recording.
  await writeFile(output,result.wav,{flag:'wx',mode:0o600});
  console.log('Reply WAV saved.');
 }catch(error){console.error(error instanceof BoltzError?error.code+': '+error.message:'Could not read input or write the new reply file.');process.exitCode=1;}
}
