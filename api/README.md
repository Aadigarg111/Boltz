# Boltz Developer API v0.5 local preview

A self-hosted, single-process prototype that performs actual speech-to-text and text-to-speech. No purchased services, API vendor keys, subscriptions or public customer endpoints are used. This is **not yet a production voice agent**: a consumer can use the batch endpoints for a turn-based speech → their own agent/LLM → speech pipeline; websocket streaming, interruption, first-token latency, neural multilingual voices, observability and scaling are later milestones.

## Run (Linux, Node.js 24, FFmpeg built with libflite)
From the repository root:

```bash
bash scripts/models.sh
node api/keys.cjs create free
# Copy the key privately; this is the only moment plaintext is shown.
export BOLTZ_KEY='bz_...'
node api/server.cjs
```

Open http://127.0.0.1:8787 for a developer usage console. A key administrator can create `starter`, `developer` or `scale` keys for internal trials (no payment or real subscription), list IDs/plans, or revoke by ID using `node api/keys.cjs revoke ID`. Set BOLTZ_API_DATA to a protected persistent directory; default api-data/ is gitignored. No external connections or cloud model requests occur at inference time. Node 24's built-in SQLite stores SHA-256 digests of high-entropy 256-bit keys and monthly counters; do not put real keys in commands/scripts, frontend code or logs. Avoid shell history by reading the key privately.

```bash
# Format a local recording; user must have rights to process it.
ffmpeg -i sample.wav -ac 1 -ar 16000 -f s16le speech.pcm
curl --fail -H "Authorization: Bearer $BOLTZ_KEY" \
  -H 'Content-Type: application/octet-stream' --data-binary @speech.pcm \
  'http://127.0.0.1:8787/v1/transcribe?language=en'
curl --fail -H "Authorization: Bearer $BOLTZ_KEY" \
  -H 'Content-Type: application/json' -d '{"text":"Hello, how can I help?"}' \
  http://127.0.0.1:8787/v1/speech -o reply.wav
curl --fail -H "Authorization: Bearer $BOLTZ_KEY" http://127.0.0.1:8787/v1/usage
```

See [OpenAPI contract](openapi.json). STT supports explicit en, ru, uk, hi, mr, ur using the existing TinyASR bundles. PCM format is caller-supplied; 15s hard cap, 16kHz mono signed little-endian PCM, avoid sending headers. TTS uses verified Flite `kal16` English voice, accepts up to 1,000 ASCII characters per request, and returns 16kHz PCM WAV. It is an intentionally basic synthetic voice; not comparable to premium neural TTS. If engines are missing or time out, 503 is returned, never fabricated content.

Run `node api/test.cjs` for HTTP integration smoke and quota/rate/revocation tests. It generates a local synthetic spoken sentence, sends the resulting PCM to the actual STT API, and asserts the transcript. Test requires installed FFmpeg/libflite and pinned model files.

### Reproduce local performance and test proposed costs

```bash
node --test api/benchmark.test.cjs
node api/benchmark.cjs --warm-runs 3
# Optional illustration using your own monthly fixed cost and effective STT worker utilization:
node api/benchmark.cjs --warm-runs 3 --monthly-inr 2248 --utilization 0.20
```

The benchmark starts a separate loopback HTTP service on an ephemeral port, creates a temporary private metering database and key, generates a fixed **synthetic English** utterance via `/v1/speech`, validates its PCM WAV, and submits it through `/v1/transcribe`. It checks the actual `/v1/usage` counters against expected charges. The temporary database is removed on normal completion/error; no customer recordings, external services, persistent keys or production data are used. The JSON report includes first TTS worker-call time, cold STT model-load time, individual warm runs, mean latency, real-time factor (RTF), synthetic transcript match and Linux service RSS (not transient FFmpeg child memory). RTF below 1 is faster than playback. This short synthetic fixture measures the API entry point, **not** human-speech accuracy, multilingual accuracy, concurrency or hosted performance; compare with diverse consented recordings and longer inputs before rollout.

The optional capacity calculation requires both inputs: monthly INR and effective worker utilization (fraction above zero and at most one, not CPU percentage). It uses the measured mean warm RTF: audio minutes = 43,200 × utilization ÷ RTF and fixed INR/minute = supplied cost ÷ audio minutes. This is a single STT worker/30-day hypothetical, not a hosting price, production SLA or paid subscription. It excludes synthesis, retries, taxes, payment processing, network, support and other bottlenecks.


## Identity, metering, security
- Free: 15 STT minutes + 5k TTS chars, 10 authenticated requests/min.
- Starter: 150 min + 20k chars, 20 rpm.
- Developer: 500 min + 60k chars, 40 rpm.
- Scale: 1,500 min + 150k chars, 60 rpm. All usage windows are UTC calendar months.
- No billing exists. Plans are administrator-assigned and quota-only, not entitlements purchased by a customer.
- STT charged in whole seconds, rounded up per request; TTS counts input characters. Atomic reservation prevents over-quota concurrency; failed inference refunds the reservation. A process crash after reservation can leave metering consumed and requires reconciliation before actual billing.
- Inference uses one bounded worker (one active request), 45s timeout, 20s TTS child timeout, 8 MiB synthesis cap; 503/429 are retriable. Audio remains in memory; TTS uses a private RAM-backed temporary text file removed on normal completion/error, but hard crashes can leave volatile residue; protect the host and clear abandoned files. No text, audio, transcript or API key is logged by server. Counters, key IDs, digests and rate counters persist until administrator deletes them.
- Service **only binds loopback**, with no CORS, TLS, customer signup, or public billing. Before public deployment add TLS reverse proxy, authentication abuse throttling, request ID/idempotency and reliable usage reconciliations, secret management, workspace/accounts, trusted admin UI, encrypted backups, deletion/retention policy, consent and abuse checks, operational monitoring and capacity tests. Keep free offline local app functional separately.
- Use dedicated Linux CPU worker(s) and persistent database for hosted service, not a stateless Vercel function. Vercel can host marketing/docs separately. No deployment is included.

## Licensing and attribution
Existing pinned model/engine revision [c2e03f2](https://github.com/dkaraush/tinyasr/tree/c2e03f26442ab2e4b9e14c3919a85eede2f86d84) explicitly states [Apache-2.0](https://github.com/dkaraush/tinyasr/blob/c2e03f26442ab2e4b9e14c3919a85eede2f86d84/LICENSE) covers model files; preserve existing web notices, Silero MIT notices and training-data attribution. Upstream licensing has changed over time: recheck exact revisions before substituting models or distributing binaries. TTS uses locally installed [CMU Flite](https://github.com/festvox/flite), [COPYING](https://github.com/festvox/flite/blob/master/COPYING) and [FFmpeg flite filter](https://ffmpeg.org/ffmpeg-filters.html#flite), not re-distributed engine binaries or voice files. Review the specific bundled voice and dependency license notices before commercial distribution; do not assume rights to any external premium voice. No voice cloning.

## India pricing hypothesis (not a live checkout)
| Plan | Proposed INR/month | STT min | TTS chars |
|---|---:|---:|---:|
| Free | ₹0 | 15 | 5,000 |
| Starter | ₹199 | 150 | 20,000 |
| Developer | ₹599 | 500 | 60,000 |
| Scale | ₹1,499 | 1,500 | 150,000 |

Potential later PAYG: ₹0.80/STT minute, ₹3.50/1,000 TTS chars, ₹99 minimum top-up. Not implemented; quota currently hard stops.
[Sarvam official pricing](https://www.sarvam.ai/api-pricing) benchmark ₹0.49/STT min, ₹2/1,000 Flash TTS chars. This is **market comparison only**, not Boltz backend: [Sarvam licensing](https://docs.sarvam.ai/api/getting-started/commercial-licensing) prohibits standalone resale. At those benchmark unit rates full usage would cost ₹113.50 / ₹365 / ₹1,035 respectively. At [Razorpay standard 2% plus GST on fee](https://razorpay.com/pricing/), estimated collected after 2.36% fee ₹194.30 / ₹584.86 / ₹1,463.62, before business taxes/refunds/hosting/support. Free maximum benchmark cost ₹17.35. Taxes extra where applicable; no commercial guarantee.

[AWS Lightsail pricing](https://aws.amazon.com/lightsail/pricing/) lists Linux public IPv4 4GB/2vCPU $24/month (~₹2,248 at Dec 30 2026 NSE ₹93.6496/USD), 8GB $44 (~₹4,121). Check live region, tax, bandwidth and quote before purchase; Mumbai transfer quotas may be lower and [burstable CPU baseline](https://docs.aws.amazon.com/lightsail/latest/userguide/baseline-cpu-performance.html) matters.

**Measured local performance, not a hosted SLA:** on this development environment, a 120-character English synthetic utterance (7.226 seconds WAV) took 0.256s synthesis, 13.824s cold STT and 13.454s warm STT; process RSS 223 MiB. Warm real-time factor ~1.86 (slower than playback). It omitted some words; no WER claim. At a hypothetical same RTF and 20% effective sustained 30-day utilization, one worker processes ~4,645 audio minutes/month, about ₹0.48/min at ₹2,248 fixed instance cost; at 5% utilization ~1,161 minutes, ₹1.94/min. Neither represents measured Lightsail capacity and both omit TTS, retries, payment, taxes, network, monitoring, support and idle. Optimize/model benchmark before paid rollout; 15s per-request cap is intentional. Streaming is not provided.

Billing milestone: merchant KYC and account/plan eligibility, published terms/refunds/privacy, authenticated payment workflow, signed webhook with replay protection, idempotent verified event ledger, sandbox integration tests then explicit live activation. Don't store card data. Keep server-side authoritative entitlements and fail closed.
