# Boltz Node developer starter (v0.5, local preview)

Zero npm dependencies. Requires Node.js 24 and a running loopback Boltz API; follow [the server setup](../api/README.md). This is a turn-based batch client, not streaming or a hosted agent. Keep API keys on your own machine, not in browser bundles or logs.

```js
import { BoltzClient, wavToPcm16le, voiceTurn } from './clients/boltz.mjs';
import { readFile, writeFile } from 'node:fs/promises';

const client = new BoltzClient({key: process.env.BOLTZ_KEY});
const input = wavToPcm16le(await readFile('input.wav'));
const result = await voiceTurn(client,input,{
  respond: async (text,{signal}) => {
    // Your business logic, or your own agent integration can plug in here.
    return text.includes('tomorrow') ? 'See you tomorrow.' : 'Thanks for your message.';
  }
});
await writeFile('reply.wav',result.wav,{flag:'wx',mode:0o600});
```

Create a local key with `node api/keys.cjs create free` and set `BOLTZ_KEY` privately (never commit it). The example command:

```sh
ffmpeg -i my-recording.wav -ac 1 -ar 16000 -c:a pcm_s16le input.wav
node examples/voice-turn.mjs input.wav reply.wav
```

Input must be 16 kHz mono PCM16LE WAV at most 15 seconds (or pass raw PCM16LE bytes directly to `transcribe()`). Supported speech recognition languages: en, ru, uk, hi, mr, ur; TTS is only a basic English ASCII voice, 1–1000 characters. No speculative agent text, external LLM or fees included. You own the response callback and any services you choose to call.

API surface:
- `client.transcribe(pcm,{language,signal})` returns text, language and seconds.
- `client.speech(text,{signal})` returns a verified WAV buffer.
- `client.usage({signal})` returns quota usage and limits.
- `voiceTurn(client,pcm,{respond,language,signal,timeoutMs})` transcribes, calls your callback, synthesizes its response.
- `wavToPcm16le(wav)` validates RIFF/PCM and strips headers.
- `BoltzError` exposes safe code, numeric HTTP status where applicable, and numeric Retry-After seconds. There are no automatic retries (requests may have consumed quota). Calls have a 60s default deadline; callers can pass an AbortSignal. Cancellation stops the client from waiting or beginning the next stage, but the server may finish work and consume quota. Callbacks must respect the provided signal if they launch their own asynchronous operations.

Only loopback HTTP is accepted. Redirection is denied and API keys are stored privately on the client instance. Public hosting, payment, streaming and SDK package publication are deliberately not configured.

`node clients/test.mjs` runs actual local TinyASR and Flite round-trip tests, plus validation, authentication, metering, timeout, cancellation and redirect guards.
