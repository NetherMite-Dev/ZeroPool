# ZeroPool Provider Registry Changelog

All automated nightly syncs and manual registry updates are recorded here.

## 2026.12.26-v2 — Major Multimodal & Provider Expansion (37 Providers, 13 Aliases)
- **Added 6 new keyless providers (15 keyless total):**
  - `jina-reader` (`reader` — 20 RPM completely keyless URL-to-Markdown via `r.jina.ai`)
  - `direct-html-reader` (`reader` — built-in zero-dependency HTML-to-Markdown fallback)
  - `hn-algolia` (`search` — keyless Hacker News Algolia JSON search)
  - `arxiv-search` (`search` — keyless arXiv preprint search)
  - `openalex-search` (`search` — keyless OpenAlex scientific graph search)
  - `github-public-search` (`search` — keyless GitHub repository search)
- **Added 4 new local zero-key runtimes (6 local total):** `llamacpp-local`, `vllm-local`, `jan-local`, `localai-local`
- **Added 12 new optional free-tier/OpenAI-compatible BYOK slots (16 BYOK total):** `gemini-byok`, `sambanova-byok`, `mistral-byok`, `cohere-byok`, `cloudflare-workers-ai-byok`, `cerebras-byok`, `huggingface-byok`, `siliconflow-byok`, `fireworks-byok`, `together-byok`, `moonshot-byok`, `deepinfra-byok`
- **Added 4 new smart aliases (13 total):** `coding`, `reasoning`, `search-papers` (parallel race), `reader-best`, and upgraded `fast` to parallel hedged `race` strategy.

## 2026.12.26 — Initial Verified Registry
- Initial release with 15 providers (9 keyless, 2 local, 4 BYOK) and 9 aliases.
