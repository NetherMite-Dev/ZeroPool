# ZeroPool

![License: MIT](https://img.shields.io/badge/license-MIT-10b981)
![Node](https://img.shields.io/badge/node-%3E%3D18.18-10b981)
![Docker](https://img.shields.io/badge/docker-ready-38bdf8)
![Registry](https://img.shields.io/badge/registry-daily%20synced-f59e0b)

**One self-hosted API key and OpenAI-compatible endpoint pooling daily-updated keyless multimodal AI providers — with automatic failover, circuit breakers, optional BYOK slots, and a built-in web dashboard.**

ZeroPool turns fragmented free/keyless endpoints across text, vision, image generation, TTS, STT, video, embeddings, and web search into a single reliable gateway you control.

```mermaid
flowchart LR
  Client["Your App / SDK<br/>(Bearer zp_...)"] --> Auth["API Key Auth<br/>Scopes · RPM/RPD · Quotas"]
  Auth --> Router["Health-Weighted Router<br/>Aliases & provider/model pinning"]
  Router --> CB["Circuit Breaker & Failover"]
  CB --> Keyless["Keyless Pool<br/>OVHcloud · Pollinations · AI Horde<br/>Kilo · LLM7 · DDG · Wikipedia · SearXNG"]
  CB --> Local["Local Zero-Key<br/>Ollama · LM Studio"]
  CB --> BYOK["Optional BYOK<br/>Pollinations · Groq · OpenRouter · NIM"]
  Registry["Nightly Registry Sync<br/>registry/providers.json"] -.auto-pull.-> Router
  Prober["Background Health Prober"] -.EWMA & health score.-> Router
```

## Features

- **Unified Multimodal `/v1` API**:
  - `POST /v1/chat/completions` (text & vision, OpenAI-compatible)
  - `POST /v1/images/generations`
  - `POST /v1/audio/speech` (TTS)
  - `POST /v1/audio/transcriptions` (STT / Whisper)
  - `POST /v1/videos/generations`
  - `POST /v1/embeddings`
  - `POST /v1/search` (normalized JSON search results)
  - `GET /v1/models` (aliases + live provider models with health scores)
- **Self-Hosted API Key System**: Generate `zp_...` keys (stored only as SHA-256 hashes in SQLite WAL) with per-key modality scopes, RPM/RPD sliding-window limits, monthly quotas, and expiry dates.
- **Keyless-First with Optional BYOK**: Works out of the box with zero upstream keys. Plug in free-tier keys (`Groq`, `OpenRouter`, `Pollinations`, `NVIDIA NIM`) in the dashboard—stored encrypted at rest with AES-256-GCM.
- **Smart Routing & Automatic Failover**: Call virtual aliases (`auto`, `fast`, `vision`, `image-best`, `audio-best`, `stt-best`, `video-best`, `embed-best`, `search-best`) or pin directly via `provider/model`. Unhealthy providers trip their circuit breaker automatically and traffic fails over cleanly.
- **Zero-CDN Admin Dashboard & Playground**: Built-in single-file web UI at `/` for managing keys, provider health, BYOK keys, live request logs, and interactive testing.
- **Nightly Maintained Registry**: Instances auto-pull `registry/providers.json` from GitHub, keeping keyless endpoints fresh while pruning dead or paywalled ones.

## Quickstart (Docker)

```bash
git clone https://github.com/NetherMite-Dev/ZeroPool.git
cd ZeroPool
cp .env.example .env
# Edit .env and set a strong ADMIN_TOKEN
docker compose up -d --build
```

Open `http://localhost:8787`, sign in with your `ADMIN_TOKEN`, and generate your first `zp_...` API key.

## Quickstart (Local Node.js)

```bash
npm install
cp .env.example .env
npm run build
npm start
```

## Using ZeroPool with OpenAI SDK

```ts
import OpenAI from "openai";

const client = new OpenAI({
  baseURL: "http://localhost:8787/v1",
  apiKey: "YOUR_ZEROPOOL_KEY",
});

// Smart auto-routing alias
const chat = await client.chat.completions.create({
  model: "auto",
  messages: [{ role: "user", content: "Explain circuit breakers in 2 lines." }],
});

// Direct provider/model pinning
const image = await client.images.generate({
  model: "pollinations-image-classic/flux",
  prompt: "minimal geometric glass cube on slate background",
  size: "768x768",
});
```

## Scripts

```bash
npm run registry:validate   # Validate registry/providers.json schema & alias refs
npm run registry:probe      # Live-probe keyless providers
npm test                    # Run automated unit tests
```

## Security Notes

- Treat public keyless endpoints as **non-private**: never send sensitive personal data, passwords, or private production secrets through third-party keyless providers.
- Always change `ADMIN_TOKEN` before exposing ZeroPool on a network.
- Enable local runtimes (`Ollama`, `LM Studio`) with `ALLOW_LOCAL_PROVIDERS=true` in `.env` for fully private local inference.

## License

MIT © [NetherMite-Dev](https://github.com/NetherMite-Dev)
