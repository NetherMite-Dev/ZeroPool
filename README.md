# ZeroPool v2.0

**One self-hosted API key and unified endpoint for 37 multimodal AI providers — keyless-first, nightly-updated, OpenAI + Anthropic compatible.**

ZeroPool pools **37 curated providers** (15 truly keyless, 6 local zero-key runtimes, and 16 optional free-tier BYOK slots) behind a single self-hosted TypeScript/Hono gateway with SQLite-backed scoped API keys, smart aliases, parallel hedged request racing, LRU response caching, circuit breakers, a zero-CDN admin dashboard, and a built-in CLI.

## What's New in v2.0

- **37 Providers across 9 Modalities**: Expanded from 20 to 37 providers covering `text`, `vision`, `image`, `audio`, `stt`, `video`, `embedding`, `search`, and the new `reader` modality.
- **Anthropic Messages API Compatibility (`POST /v1/messages`)**: Point Claude Code, Anthropic SDKs, or any Claude-compatible client straight at ZeroPool (`ANTHROPIC_BASE_URL=http://localhost:8787`) with automatic translation of `system`, `messages`, `tool_use`, `tool_result`, and `usage`.
- **Keyless Web-to-Markdown Reader (`POST /v1/reader`)**: Extract clean LLM-ready Markdown from any URL via **Jina Reader** (20 RPM keyless) with automatic fallback to ZeroPool's built-in HTML-to-Markdown reader.
- **4 New Keyless Research & Tech Search Engines**: Native adapters for **Hacker News Algolia**, **arXiv**, **OpenAlex**, and **GitHub Public Search** alongside SearXNG, DuckDuckGo Instant, and Wikipedia.
- **Parallel Hedged Racing (`race` strategy & `X-ZeroPool-Race: true`)**: Fire the top two healthy providers simultaneously and return whichever responds first (`X-ZeroPool-Raced: true`).
- **In-Memory LRU TTL Response Cache**: 500-entry cache for deterministic `search`, `reader`, `embedding`, and low-temperature chat calls (`X-ZeroPool-Cache: HIT|MISS`) with dashboard stats and one-click clear.
- **Runtime Custom Providers**: Add or delete your own OpenAI-compatible endpoints live from the dashboard (`POST /api/admin/providers`) without editing JSON files.
- **Zero-Dependency CLI (`zeropool`)**: Check pool health, filter providers, trigger probes/syncs, mint API keys, and clear cache from your terminal.

## Quick Start

### 1. Run with Docker Compose (Recommended)

```bash
git clone https://github.com/NetherMite-Dev/ZeroPool.git
cd ZeroPool
cp .env.example .env
# Edit .env and set ZEROPOOL_ADMIN_TOKEN + ZEROPOOL_MASTER_SECRET
docker compose up -d
```

Open the dashboard at `http://localhost:8787`, enter your `ZEROPOOL_ADMIN_TOKEN`, and mint a scoped API key (`zp_live_...`).

### 2. Run Locally with Node.js 18+

```bash
npm install
cp .env.example .env
npm run dev
```

## Unified API Endpoints

All `/v1/*` routes accept either `Authorization: Bearer zp_live_...` or `x-api-key: zp_live_...`.

| Endpoint | Modality | Description |
| :--- | :--- | :--- |
| `POST /v1/chat/completions` | `text` / `vision` | OpenAI-compatible chat completions (streaming & non-streaming) |
| `POST /v1/messages` | `text` / `vision` | Anthropic Messages API compatibility (works with Claude Code) |
| `POST /v1/images/generations` | `image` | Image generation (Pollinations, AI Horde, LLM7, BYOK) |
| `POST /v1/audio/speech` | `audio` | Text-to-Speech synthesis |
| `POST /v1/audio/transcriptions` | `stt` | Speech-to-Text transcription |
| `POST /v1/videos/generations` | `video` | Video generation |
| `POST /v1/embeddings` | `embedding` | Vector embeddings |
| `POST /v1/search` | `search` | Keyless web, tech, and academic paper search |
| `POST /v1/reader` | `reader` | Keyless URL-to-Markdown extraction |
| `GET /v1/models` | — | Lists all active aliases and `provider/model` IDs |

### Power Headers

- `X-ZeroPool-Race: true` — Force parallel hedged racing across the top 2 healthy candidates.
- `X-ZeroPool-Cache: bypass` — Skip cache lookup for a fresh upstream call.
- Response metadata headers: `X-ZeroPool-Provider`, `X-ZeroPool-Model`, `X-ZeroPool-Latency-Ms`, `X-ZeroPool-Cache`, `X-ZeroPool-Raced`.

## Smart Routing Aliases (13)

| Alias | Modality | Strategy | Purpose |
| :--- | :--- | :--- | :--- |
| `auto` | `text` | `health-weighted` | Best available general-purpose keyless/local/BYOK LLM |
| `fast` | `text` | `race` | Hedged parallel race for lowest time-to-response |
| `coding` | `text` | `health-weighted` | Code-specialized models (Kilo Gateway, OVHcloud, Gemini, Groq, etc.) |
| `reasoning` | `text` | `priority-order` | High-reasoning models (DeepSeek, Qwen, GPT-OSS) |
| `vision` | `vision` | `health-weighted` | Multimodal image-understanding models |
| `image-best` | `image` | `health-weighted` | Pollinations Classic → AI Horde → LLM7 → BYOK |
| `audio-best` | `audio` | `health-weighted` | Keyless & local TTS |
| `stt-best` | `stt` | `health-weighted` | Whisper transcription |
| `video-best` | `video` | `priority-order` | Keyless/free video generation |
| `embed-best` | `embedding` | `health-weighted` | Multilingual & code embeddings |
| `search-best` | `search` | `priority-order` | General web & tech search (SearXNG, DDG, HN, Wikipedia) |
| `search-papers` | `search` | `race` | Academic research search (arXiv → OpenAlex → Wikipedia) |
| `reader-best` | `reader` | `priority-order` | URL-to-Markdown (Jina Reader 20 RPM keyless → built-in HTML reader) |

You can also pin any exact upstream directly using `provider/model` (for example `ovhcloud-anon/qwen-3-5-397b` or `arxiv-search/arxiv-query`).

## Provider Pool Breakdown (37 Providers)

- **15 Truly Keyless Providers** (zero signup, zero API key required):
  OVHcloud AI Endpoints (Anonymous), Kilo Gateway, LLM7.io, Pollinations Image Classic, AI Horde (Text & Image), Jina Reader, Built-in HTML Reader, SearXNG Public JSON, DuckDuckGo Instant, Wikipedia Search, Hacker News Algolia, arXiv Academic Search, OpenAlex Scholarly Search, GitHub Public Search.
- **6 Local Zero-Key Runtimes** (auto-connects if running locally):
  Ollama, LM Studio, llama.cpp Server, vLLM, LocalAI, Jan Local Server.
- **16 Optional Free-Tier / BYOK Providers** (encrypted with AES-256-GCM when you add a free key):
  Google Gemini, Groq, SambaNova, Mistral, Pollinations Unified, OpenRouter, NVIDIA NIM, Cohere Trial, Cloudflare Workers AI, Cerebras, Hugging Face Router, SiliconFlow, Fireworks, Together, Moonshot/Kimi, DeepInfra.

## Drop-in Client Examples

### Claude Code / Anthropic SDK

```bash
export ANTHROPIC_BASE_URL="http://localhost:8787"
export ANTHROPIC_API_KEY="zp_live_your_key_here"
```

### OpenAI JavaScript / TypeScript SDK

```ts
import OpenAI from "openai";

const client = new OpenAI({
  baseURL: "http://localhost:8787/v1",
  apiKey: "zp_live_your_key_here",
});

const res = await client.chat.completions.create({
  model: "fast",
  messages: [{ role: "user", content: "Summarize ZeroPool in one sentence." }],
});
console.log(res.choices[0].message.content);
```

### Built-in CLI

```bash
export ZEROPOOL_URL="http://localhost:8787"
export ZEROPOOL_ADMIN_TOKEN="your_admin_token"

npx zeropool status
npx zeropool providers
npx zeropool probe
npx zeropool sync
npx zeropool keys create "dev-laptop"
npx zeropool cache clear
```

## Nightly Registry Maintenance

ZeroPool keeps its provider pool fresh through two complementary layers:
1. **Remote Registry Auto-Sync**: The server periodically pulls `registry/providers.json` from GitHub, validates it, and hot-reloads new keyless providers without restarting.
2. **Background Health Prober & Circuit Breakers**: Continuously scores every provider's latency and error rate, automatically opening circuit breakers on flaky upstreams and routing traffic around outages.

## Validation & Tests

```bash
node scripts/validate-registry.mjs
node --test tests/core.test.mjs
```

## License

MIT License — see [LICENSE](LICENSE).
