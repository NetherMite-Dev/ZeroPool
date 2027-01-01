# ZeroPool Provider Registry Changelog

All automated nightly syncs and manual registry updates are recorded here.

## 2027.01.01 — Nightly Keyless Provider Sync
- **Added `you-com-mcp-free` (`active`, `https://api.you.com/mcp/free`):** Official zero-key Streamable HTTP MCP server exposing `you-search`, `you-extract`, and `you-discover` (100 queries/day per IP keyless). Verified **HTTP 200 in 341ms** on JSON-RPC `tools/list`.
- **Re-probed all 34 existing keyless providers (`lastVerified` -> `2027-01-01`):**
  - **Strong & steady:** `gutendex-search` **388ms** (2nd consecutive fast night), `mymemory-translate` **801ms** (`quotaFinished: false`), `firecrawl-keyless` **413ms**, `kilo-gateway` **270ms**, `ovhcloud-anon` **673ms**, `llm7-io` **461ms** (`experimental`), `pollinations-image-classic` **367ms**, `ai-horde-image` **483ms**, `ai-horde-text` **280ms**, `jina-reader` **478ms**, `github-public-search` **153ms**, `arxiv-search` **245ms**, `pypi-registry` **127ms**, `npm-registry` **227ms**, `osv-vulns` **244ms**, `frankfurter-fx` **244ms**, `open-meteo` **293ms**.
  - **Flagged / Monitoring (0 removed, 0 downgraded):**
    - `wikipedia-rest` (`active`): transient HTTP 429 on shared cloud runner IP.
    - `tavily-keyless` (`experimental`): HTTP 429 `ip_rate_limit_exceeded` (4th night on shared cloud IP).
    - `context-dev-keyless` (`experimental`): HTTP 401 (3rd night on shared cloud IP).
    - `searxng-public` (`experimental`): HTML bot challenge instead of JSON.
    - `binance-market` (`active`): HTTP 451 geo-restriction on US cloud runner IP.
- **Totals (`v2027.01.01`):** 57 curated providers (35 `keyless` [31 `active`, 4 `experimental`, 0 `degraded`], 6 `local-no-key`, 16 `byok-optional`), 16 aliases.

## 2026.12.31 — Nightly Keyless Provider Sync
- **Promoted `gutendex-search` (`degraded` -> `active`):** Recovered from 25.1s timeout to **HTTP 200 in 368ms** on `/books/?ids=1342` (updated `healthCheckPath`).
- **Recovered `mymemory-translate`:** Back to **HTTP 200 (797ms, `quotaFinished: false`)**.
- **Re-probed all 34 keyless providers (`lastVerified` -> `2026-12-31`):**
  - **Strong & fast:** `firecrawl-keyless` **376ms**, `kilo-gateway` **272ms**, `ovhcloud-anon` **807ms**, `llm7-io` **334ms** (`experimental`), `pollinations-image-classic` **405ms**, `ai-horde-image` **404ms**, `ai-horde-text` **288ms**, `jina-reader` **437ms**, `github-public-search` **124ms**, `arxiv-search` **158ms**, `npm-registry` **118ms**, `pypi-registry` **111ms**, `open-meteo` **262ms**, `frankfurter-fx` **234ms**, `osv-vulns` **273ms**, `dictionary-dev` **266ms**.
  - **Flagged / Monitoring (0 removed, 0 downgraded):**
    - `tavily-keyless` (`experimental`): HTTP 429 `ip_rate_limit_exceeded` (3rd consecutive night on shared cloud IP; docs still list `X-Tavily-Access-Mode: keyless`).
    - `context-dev-keyless` (`experimental`): HTTP 401 (`Keyless access isn't available for this request`, 2nd night on shared cloud IP).
    - `searxng-public` (`experimental`): HTML bot challenge instead of JSON.
    - `binance-market` (`active`): HTTP 451 geo-restriction on US cloud runner IP.
- **BYOK tier docs truth-sync (`lastVerified` -> `2026-12-31`):** Updated `rateLimitNote` on `cerebras-byok` (card required, $5 30-day trial), `together-byok` ($15 min credit purchase), `huggingface-byok` ($0.10/mo free credit removed), `cohere-byok` (non-commercial eval only), and `gemini-byok` (EEA/CH/UK Paid Services rule, 2.5 Pro/Flash deprecated). Noted new **keyed** free search APIs (`TinySearch`, `Keenable`, `LangSearch`) excluded from keyless REST tier.
- **Totals (`v2026.12.31`):** 56 curated providers (34 `keyless` [30 `active`, 4 `experimental`, 0 `degraded`], 6 `local-no-key`, 16 `byok-optional`), 16 aliases.

## 2026.12.30 — Nightly Keyless Provider Sync
- **Re-probed all 34 keyless providers (`lastVerified` -> `2026-12-30`):**
  - **Strong & faster:** `ovhcloud-anon` **624ms**, `kilo-gateway` **303ms**, `firecrawl-keyless` **429ms**, `jina-reader` **393ms**, `pollinations-image-classic` **515ms**, `ai-horde-image` **535ms**, `ai-horde-text` **315ms**, `llm7-io` **509ms** (`experimental`), `github-public-search` **123ms**, `arxiv-search` **229ms**, `openalex-search` **299ms**, `open-meteo` **390ms**, `frankfurter-fx` **210ms** (`/v2/currencies`), `npm-registry` **248ms**, `pypi-registry` **160ms**, `osv-vulns` **318ms**, `dictionary-dev` **291ms**.
  - **Flagged / Monitoring (no removals tonight):**
    - `gutendex-search` (`degraded`): timed out after **25.1s** (2nd consecutive night timeout after Dec 29; flagged for pruning if dead next run).
    - `context-dev-keyless` (`experimental`): returned HTTP 401 (`Keyless access isn't available for this request`) on shared cloud IP; monitoring.
    - `tavily-keyless` (`experimental`): HTTP 429 `ip_rate_limit_exceeded` (2nd consecutive night on shared cloud IP).
    - `mymemory-translate` (`active`): HTTP 429 daily anonymous quota exhausted on shared cloud IP (normal on residential IPs at 5K chars/day). Cleaned up stale LibreTranslate reference in `translate-best` alias description.
    - `searxng-public` (`experimental`): returned HTML bot challenge instead of JSON.
    - `binance-market` (`active`): HTTP 451 geo-restriction on US cloud runner IP.
- **New candidate rejected:** `GrexLabs` (`https://www.grexlabs.in/api/v1`) — `/models` returned HTTP 200 (445ms) but `POST /chat/completions` returned HTTP 403 Cloudflare bot challenge (`Just a moment...`). Not added.
- **Totals (`v2026.12.30`):** 56 curated providers (34 `keyless` [29 `active`, 4 `experimental`, 1 `degraded`], 6 `local-no-key`, 16 `byok-optional`), 16 aliases.

## 2026.12.29 — Nightly Keyless Provider Sync
- **Pruned 2 dead keyless providers (3rd consecutive night failure):**
  - `libretranslate-cutie` (timed out >10.7s on Dec 29 after HTTP 503 on Dec 27 & Dec 28)
  - `libretranslate-fedilab` (HTTP 403 Forbidden for 3 consecutive nights)
  - Updated `translate-best` alias (`candidates`: 3 -> 1, `mymemory-translate` remains primary). Candidate replacements `lingva.ml` (HTTP 403 Cloudflare) and `lingva.thedaviddelta.com` (HTTP 503 `DEPLOYMENT_PAUSED`) were probed and rejected.
- **Added 3 newly verified keyless search & reader providers (via `generic-tool` adapter):**
  - `firecrawl-keyless` (`active`, `https://api.firecrawl.dev/v2`) — HTTP 200 (1,462ms) on `POST /v2/search` with zero auth header; daily per-IP keyless allowance + keyless MCP (`https://mcp.firecrawl.dev/v2/mcp`).
  - `tavily-keyless` (`experimental`, `https://api.tavily.com`) — official header-gated keyless access (`X-Tavily-Access-Mode: keyless`) for `/search` and `/extract`; HTTP 429 per-IP rate-limit confirmed on shared cloud IP.
  - `context-dev-keyless` (`experimental`, `https://api.context.dev/v1`) — official zero-key `/v1/search`, `/v1/web/scrape`, and `r.context.dev/<url>`; HTTP 429 per-IP rate-limit confirmed on shared cloud IP.
- **Re-probed all remaining keyless providers (`lastVerified` -> `2026-12-29`):**
  - `ovhcloud-anon` recovered to **HTTP 200 (950ms)** on `/v1/models` (EU OpenAI-compatible text/vision/TTS/STT/embedding).
  - `kilo-gateway` steady **HTTP 200 (528ms)**; `llm7-io` **HTTP 200 (486ms)** (`experimental`).
  - `frankfurter-fx` verified **HTTP 200** on `/v2/currencies` & `/v2/rates` (note: `/v2/latest` is 404; `/v1/latest` is 200).
  - `gutendex-search` timed out (>10.3s, kept `degraded`); `searxng-public` returned HTML challenge instead of JSON (kept `experimental`); `binance-market` HTTP 451 geo-restricted from US cloud IP (kept `active`).
- **Totals (`v2026.12.29`):** 56 curated providers (34 `keyless` [29 `active`, 4 `experimental`, 1 `degraded`], 6 `local-no-key`, 16 `byok-optional`), 16 aliases.

## 2026.12.28 — Nightly Keyless Provider Sync
- **Re-probed all 33 keyless providers** (`lastVerified` -> `2026-12-28`):
  - **2nd consecutive night failure (flagged for pruning/Lingva replacement):**
    - `libretranslate-cutie` (HTTP 503 after 31s)
    - `libretranslate-fedilab` (HTTP 403)
  - **Latency improved:** `gutendex-search` dropped from ~170s (Dec 27) to **20.9s** HTTP 200 (kept `degraded`).
  - **All other 28 `active` + 2 `experimental` endpoints stable** (notably `kilo-gateway` 761ms, `llm7-io` 665ms, `ai-horde-image` 607ms, `ai-horde-text` 621ms, `jina-reader` 715ms, `pollinations-image-classic` 1173ms).
- **New keyless MCP search candidates noted (for future MCP adapter):** You.com MCP (100 req/day keyless), Parallel MCP (variable keyless Launch tier), and Keenable keyless quickstart.

## 2026.12.27 — Nightly Keyless Provider Sync
- **Verified all 33 keyless providers** (`lastVerified` updated to `2026-12-27`) via live HTTP probes and official documentation checks:
  - **Promoted:** `kilo-gateway` (`experimental` -> `active`, HTTP 200 in 650ms; confirmed 200 req/hr per IP anonymous for `:free` models).
  - **Demoted to `degraded`:**
    - `libretranslate-cutie` (HTTP 503 after 31s timeout on nightly probe)
    - `libretranslate-fedilab` (HTTP 403 on nightly probe)
    - `gutendex-search` (HTTP 200 but ~170s latency from probe; `openlibrary-search` remains primary)
  - **Monitoring / Geo Notes:**
    - `ovhcloud-anon`: Official docs (Nov 2026) confirm 2 RPM per IP anonymous; returned HTTP 403 to automated probe UA/datacenter IP.
    - `llm7-io`: HTTP 200 (818ms) with placeholder key `"unused"` for `gpt-oss:20b` & `gemma4:31b`; kept `experimental` as docs encourage keys for paid/higher limits.
    - `binance-market`: Marked active globally; returns HTTP 451 in geo-restricted US/datacenter regions.
  - **Excluded / Keyed (no changes):** Pollinations `gen.pollinations.ai` remains keyed (classic `image.pollinations.ai` remains active keyless at 1 img/45s); GitHub Models remains retired (Jul 30, 2026); Puter.js requires per-user browser sign-in.
- **Active keyless providers:** 28 `active`, 3 `degraded`, 2 `experimental` (33 total keyless; 55 curated total across 11 modalities).

## 2026.12.26-v3 — Plus Ultra 1,000+ Keyless Meta-Pool & 55 Curated Providers (11 Modalities, 16 Aliases)
- **Added 18 newly verified keyless providers (33 keyless, 6 local, 16 BYOK = 55 curated total):**
  - **Translation (`translate`, 3):** `mymemory-translate` (with HTTP 200 `quotaFinished` trap guard), `libretranslate-cutie`, `libretranslate-fedilab`
  - **Academic & Books (`search`, 7):** `crossref-search`, `pubmed-search`, `europepmc-search`, `dblp-search` (`api.dblp.org/v1` post-Dec-17-2026 migration), `doaj-search`, `openlibrary-search`, `gutendex-search`
  - **Dev & Q&A (`search`/`tools`, 4):** `stackexchange-search`, `osv-vulns`, `npm-registry`, `pypi-registry`
  - **Real-Time Grounding (`tools`, 4):** `open-meteo`, `frankfurter-fx` (`v2`), `binance-market`, `dictionary-dev`
- **Added 3 new smart aliases (16 total):** `translate-best`, `search-books`, `tools-best`, and expanded `search-papers` across 7 keyless academic engines.
- **Introduced 1,000+ Keyless Meta-Pool Ingestor (`MetaPoolService`):** Live SQLite-backed aggregator pulling `marcelscruz/public-apis` (~977 no-auth), `freepublicapis.com` (~1,000 health-scored), `searx.space` (~79 clearnet instances), and `aihorde.net` (~175 live image/text models) with SSRF protection and `auth_drift` auto-quarantine on `401/403`.
- **Verified deprecated/keyed exclusions:** Excluded REST Countries (v5 keyed), CoinCap v3 (key/x402), and `s.jina.ai` (keyed).

## 2026.12.26-v2 — Major Multimodal & Provider Expansion (37 Providers, 13 Aliases)
- **Added 6 new keyless providers (15 keyless total):** `jina-reader`, `direct-html-reader`, `hn-algolia`, `arxiv-search`, `openalex-search`, `github-public-search`
- **Added 4 new local zero-key runtimes (6 local total):** `llamacpp-local`, `vllm-local`, `jan-local`, `localai-local`
- **Added 12 new optional free-tier/OpenAI-compatible BYOK slots (16 BYOK total):** `gemini-byok`, `sambanova-byok`, `mistral-byok`, `cohere-byok`, `cloudflare-workers-ai-byok`, `cerebras-byok`, `huggingface-byok`, `siliconflow-byok`, `fireworks-byok`, `together-byok`, `moonshot-byok`, `deepinfra-byok`
- **Added 4 new smart aliases (13 total):** `coding`, `reasoning`, `search-papers` (parallel race), `reader-best`, and upgraded `fast` to parallel hedged `race` strategy.

## 2026.12.26 — Initial Verified Registry
- Initial release with 15 providers (9 keyless, 2 local, 4 BYOK) and 9 aliases.
