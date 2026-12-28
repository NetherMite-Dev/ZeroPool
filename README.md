# ZeroPool v3.0 — Plus Ultra Multimodal AI & 1,000+ Keyless Meta-Pool Gateway

**Self-hosted, OpenAI & Anthropic-compatible multimodal AI & tool gateway** pooling **55 curated providers** (33 keyless, 6 local zero-key, 16 optional BYOK) plus a **live 1,000+ Keyless Meta-Pool Ingestor** across **11 modalities** — all behind one scoped API key, smart routing aliases, hedged racing, LRU caching, and a zero-CDN admin dashboard.

---

## What's New in v3.0 ("Plus Ultra")

- **55 Curated Core Providers (33 Keyless · 6 Local · 16 BYOK)** across **11 Modalities**:
  - `text`, `vision`, `image`, `audio` (TTS), `stt` (Whisper), `video`, `embedding`, `search`, `reader`, **`translate`**, and **`tools`**.
- **1,000+ Live Keyless Meta-Pool Ingestor (`MetaPoolService` + SQLite `meta_endpoints`)**:
  - Automatically ingests, normalizes, and deduplicates **4 live machine-readable feeds**:
    1. `marcelscruz/public-apis` (~977 `Auth: ""` keyless APIs)
    2. `freepublicapis.com` (~1,000 live-tested public APIs with health scores)
    3. `searx.space` (~79 clearnet HTTP-200 SearXNG search instances)
    4. `aihorde.net` (~175 live volunteer image & text AI models)
  - Built-in **SSRF guard** (blocks localhost, RFC1918, link-local, `.internal`/`.local`) and **`auth_drift` auto-quarantine** (automatically quarantines any meta-pool endpoint that starts returning `401` or `403`).
- **3 New Endpoints**:
  - `POST /v1/translate` — Keyless machine translation via **MyMemory** (with HTTP 200 `quotaFinished: true` trap detection) and **LibreTranslate** mirrors.
  - `GET /v1/tools` — Search and filter both curated grounding tools and 1,000+ discovered Meta-Pool endpoints.
  - `POST /v1/tools/call` — SSRF-guarded proxy to curated tools (Open-Meteo, Frankfurter FX v2, Binance Market, OSV.dev, npm, PyPI, Free Dictionary) or any discovered `endpointId` from the Meta-Pool.
- **18 Newly Verified Keyless Core Providers**:
  - **Translation:** `mymemory-translate`, `libretranslate-cutie`, `libretranslate-fedilab`
  - **Academic & Books:** `crossref-search`, `pubmed-search`, `europepmc-search`, `dblp-search` (`api.dblp.org/v1`), `doaj-search`, `openlibrary-search`, `gutendex-search`
  - **Dev & Grounding Tools:** `stackexchange-search`, `osv-vulns`, `npm-registry`, `pypi-registry`, `open-meteo`, `frankfurter-fx`, `binance-market`, `dictionary-dev`
- **16 Smart Routing Aliases** including `translate-best`, `search-books`, `tools-best`, and a 7-engine `search-papers` academic pool.
- **Zero-CDN v3.0 Dashboard & CLI**: New **1,000+ Meta-Pool** explorer tab + `zeropool metapool sync|stats|search`.

---

## Quick Start

### 1. Docker (Recommended)
```bash
git clone https://github.com/NetherMite-Dev/ZeroPool.git
cd ZeroPool
cp .env.example .env
# Edit ADMIN_TOKEN and ENCRYPTION_SECRET in .env
docker compose up -d --build
```

### 2. Local Node.js (Node >= 18.18)
```bash
npm install
npm run dev
# Dashboard -> http://127.0.0.1:8787
```

---

## Unified API Endpoints

| Endpoint | Modality | Compatible With |
| :--- | :--- | :--- |
| `POST /v1/chat/completions` | `text`, `vision` | OpenAI JS/Python SDKs, Cursor, Cline, LiteLLM |
| `POST /v1/messages` | `text` | Claude Code & Anthropic SDKs (`ANTHROPIC_BASE_URL`) |
| `POST /v1/images/generations` | `image` | OpenAI Images API (Pollinations Classic + AI Horde) |
| `POST /v1/audio/speech` | `audio` | OpenAI TTS API (OVHcloud Riva TTS + BYOK) |
| `POST /v1/audio/transcriptions` | `stt` | OpenAI Whisper API (OVHcloud Whisper + Groq BYOK) |
| `POST /v1/videos/generations` | `video` | Video generation routing |
| `POST /v1/embeddings` | `embedding` | OpenAI Embeddings (BGE-M3 & Qwen3 keyless) |
| `POST /v1/search` | `search` | 15 keyless web, academic, dev & book search engines |
| `POST /v1/reader` | `reader` | Keyless URL-to-Markdown (Jina Reader + HTML fallback) |
| `POST /v1/translate` | `translate` | MyMemory + LibreTranslate keyless translation |
| `GET /v1/tools` | `tools` | Search curated tools + 1,000+ Meta-Pool endpoints |
| `POST /v1/tools/call` | `tools` | SSRF-guarded execution for curated & Meta-Pool tools |
| `GET /v1/models` | all | Lists all 16 aliases + 55 curated providers/models |

---

## Examples

### OpenAI SDK (JS/TS)
```ts
import OpenAI from "openai";

const client = new OpenAI({
  baseURL: "http://127.0.0.1:8787/v1",
  apiKey: "zp_live_your_key",
});

const res = await client.chat.completions.create({
  model: "fast", // parallel hedged race across fastest healthy providers
  messages: [{ role: "user", content: "Explain circuit breakers in 3 bullets." }],
});
```

### Claude Code / Anthropic SDK
```bash
export ANTHROPIC_BASE_URL="http://127.0.0.1:8787"
export ANTHROPIC_API_KEY="zp_live_your_key"
```

### Keyless Translate, Academic Search & 1,000+ Meta-Pool Tools
```bash
# Translate text without an API key
curl http://127.0.0.1:8787/v1/translate \
  -H "Authorization: Bearer zp_live_your_key" \
  -H "Content-Type: application/json" \
  -d '{"text": "ZeroPool routes across 1,000+ keyless APIs.", "source": "en", "target": "ja"}'

# Search 1,000+ synced keyless Meta-Pool endpoints
curl "http://127.0.0.1:8787/v1/tools?q=weather&limit=10" \
  -H "Authorization: Bearer zp_live_your_key"

# Call a curated keyless grounding tool (Open-Meteo)
curl http://127.0.0.1:8787/v1/tools/call \
  -H "Authorization: Bearer zp_live_your_key" \
  -H "Content-Type: application/json" \
  -d '{"provider": "open-meteo", "path": "/forecast", "query": {"latitude": 28.61, "longitude": 77.21, "current_weather": true}}'
```

### ZeroPool CLI
```bash
export ZEROPOOL_URL="http://127.0.0.1:8787"
export ZEROPOOL_ADMIN_TOKEN="your_admin_token"

npx zeropool status
npx zeropool providers
npx zeropool metapool sync      # Ingest 1,000+ live keyless endpoints
npx zeropool metapool stats     # Show feed counts & categories
npx zeropool metapool search weather
npx zeropool keys create "my-agent"
```

---

## Security & Reliability

- **Encrypted BYOK Storage:** Optional provider keys are encrypted at rest with AES-256-GCM.
- **Scoped API Keys:** Per-key modality scopes across all 11 modalities, plus RPM, RPD, and monthly quota enforcement.
- **SSRF Guard & Auth-Drift Quarantine:** Meta-Pool tool calls block private/loopback/internal hosts and automatically quarantine endpoints returning `401`/`403`.
- **Zero-CDN Admin Dashboard:** `public/index.html` ships 100% self-contained with zero external scripts or stylesheets.

## License

MIT — see [LICENSE](./LICENSE).
