# ZeroPool v3.0

Self-hosted, OpenAI- and Anthropic-compatible multimodal AI and tool gateway. It pools 57 curated providers (35 keyless, 6 local zero-key, 16 optional BYOK) alongside a live 1,000+ keyless Meta-Pool ingestor across 11 modalities, behind scoped API keys, routing aliases, hedged racing, LRU caching, and a zero-CDN admin dashboard.

## What's New in v3.0

- **57 curated providers (35 keyless, 6 local, 16 BYOK)** across **11 modalities**: `text`, `vision`, `image`, `audio` (TTS), `stt` (Whisper), `video`, `embedding`, `search`, `reader`, `translate`, and `tools`.
- **1,000+ keyless Meta-Pool ingestor (`MetaPoolService` + SQLite `meta_endpoints`)**:
  - Ingests, normalizes, and deduplicates 4 machine-readable feeds:
    1. `marcelscruz/public-apis` (~977 `Auth: ""` keyless APIs)
    2. `freepublicapis.com` (~1,000 live-tested public APIs with health scores)
    3. `searx.space` (~79 clearnet HTTP-200 SearXNG search instances)
    4. `aihorde.net` (~175 live volunteer image and text AI models)
  - Built-in **SSRF guard** (blocks localhost, RFC1918, link-local, `.internal`/`.local`) and **`auth_drift` auto-quarantine** (quarantines endpoints that begin returning `401` or `403`).
- **3 new endpoints**:
  - `POST /v1/translate`: Keyless translation via MyMemory (with HTTP 200 `quotaFinished: true` detection) and LibreTranslate mirrors.
  - `GET /v1/tools`: Search and filter curated grounding tools and discovered Meta-Pool endpoints.
  - `POST /v1/tools/call`: SSRF-guarded proxy to curated tools (Open-Meteo, Frankfurter FX v2, Binance Market, OSV.dev, npm, PyPI, Free Dictionary) or any discovered `endpointId`.
- **18 added keyless core providers**:
  - Translation: `mymemory-translate`, `libretranslate-cutie`, `libretranslate-fedilab`
  - Academic & books: `crossref-search`, `pubmed-search`, `europepmc-search`, `dblp-search` (`api.dblp.org/v1`), `doaj-search`, `openlibrary-search`, `gutendex-search`
  - Dev & grounding tools: `stackexchange-search`, `osv-vulns`, `npm-registry`, `pypi-registry`, `open-meteo`, `frankfurter-fx`, `binance-market`, `dictionary-dev`
- **16 routing aliases** including `translate-best`, `search-books`, `tools-best`, and a 7-engine `search-papers` academic pool.
- **Zero-CDN v3.0 dashboard & full CLI**: Meta-Pool explorer tab plus CLI management for providers, aliases, logs, scoped keys, and `--json` output.

## Quick Start

### Docker
```bash
git clone https://github.com/NetherMite-Dev/ZeroPool.git
cd ZeroPool
cp .env.example .env
# Edit ADMIN_TOKEN and ENCRYPTION_SECRET in .env
docker compose up -d --build
```

### Local Node.js (Node >= 18.18)
```bash
npm install
npm run dev
# Dashboard -> http://127.0.0.1:8787
```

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
| `GET /v1/models` | all | Lists all 16 aliases + 57 curated providers/models |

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

### Keyless Translate, Academic Search & Meta-Pool Tools
```bash
# Translate text without an API key
curl http://127.0.0.1:8787/v1/translate \
  -H "Authorization: Bearer zp_live_your_key" \
  -H "Content-Type: application/json" \
  -d '{"text": "ZeroPool routes across 1,000+ keyless APIs.", "source": "en", "target": "ja"}'

# Search synced keyless Meta-Pool endpoints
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
npx zeropool providers --json
npx zeropool providers disable pollinations-text
npx zeropool aliases
npx zeropool logs 20
npx zeropool metapool sync      # Ingest 1,000+ live keyless endpoints
npx zeropool metapool stats     # Show feed counts & categories
npx zeropool metapool search weather
npx zeropool keys create "my-agent" --scopes text,search,tools --rpm 60
npx zeropool keys revoke <key-id>
```

## Security & Reliability

- **Encrypted BYOK storage:** Optional provider keys are encrypted at rest with AES-256-GCM.
- **Scoped API keys:** Per-key modality scopes across all 11 modalities, plus RPM, RPD, and monthly quota limits.
- **SSRF guard & auth-drift quarantine:** Meta-Pool tool calls block private, loopback, and internal hosts and quarantine endpoints returning `401` or `403`.
- **Zero-CDN admin dashboard:** `public/index.html` ships self-contained with zero external scripts or stylesheets.

## License

MIT — see [LICENSE](./LICENSE).
