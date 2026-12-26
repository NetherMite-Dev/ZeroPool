# ZeroPool Provider Registry Changelog

All automated nightly syncs and manual registry updates are recorded here.

## 2026.12.26 — Initial Verified Registry
- **Keyless active/experimental providers (9):**
  - `ovhcloud-anon` (text, vision, audio, stt, embedding — EU-hosted anonymous endpoint)
  - `pollinations-image-classic` (image — classic zero-login Flux endpoint)
  - `ai-horde-image` (image — volunteer queue, anonymous key)
  - `ai-horde-text` (text — volunteer queue, anonymous key)
  - `kilo-gateway` (text — experimental keyless free model tier)
  - `llm7-io` (text, image, video — experimental OpenAI-compatible gateway)
  - `duckduckgo-instant` (search — keyless instant answers)
  - `wikipedia-rest` (search — keyless MediaWiki search)
  - `searxng-public` (search — configurable JSON metasearch)
- **Local zero-key runtimes (2, disabled by default):** `ollama-local`, `lmstudio-local`
- **Optional BYOK slots (4):** `pollinations-byok`, `groq-byok`, `openrouter-byok`, `nvidia-nim-byok`
