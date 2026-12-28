import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const REGISTRY_PATH = resolve(process.cwd(), "registry/providers.json");
const VALID_ADAPTERS = new Set([
  "openai-compatible",
  "pollinations-image-classic",
  "ai-horde-image",
  "ai-horde-text",
  "duckduckgo-search",
  "searxng-search",
  "wikipedia-search",
  "hn-algolia-search",
  "arxiv-search",
  "openalex-search",
  "github-search",
  "jina-reader",
  "direct-html-reader",
  "mymemory-translate",
  "libretranslate",
  "crossref-search",
  "pubmed-search",
  "europepmc-search",
  "dblp-search",
  "doaj-search",
  "openlibrary-search",
  "gutendex-search",
  "stackexchange-search",
  "generic-tool",
]);
const VALID_MODALITIES = new Set([
  "text",
  "vision",
  "image",
  "audio",
  "stt",
  "video",
  "embedding",
  "search",
  "reader",
  "translate",
  "tools",
]);
const VALID_AUTH = new Set(["keyless", "local-no-key", "byok-optional"]);
const VALID_STATUS = new Set(["active", "degraded", "experimental", "disabled"]);

function validateRegistry(data) {
  const errors = [];
  if (!data || typeof data !== "object") return ["Registry must be a JSON object."];
  if (!data.version || typeof data.version !== "string") errors.push("Missing version string.");
  if (!data.updatedAt || typeof data.updatedAt !== "string") errors.push("Missing updatedAt string.");
  if (!Array.isArray(data.providers) || data.providers.length === 0) {
    errors.push("providers must be a non-empty array.");
    return errors;
  }

  const seenIds = new Set();
  for (const p of data.providers) {
    const label = p?.id || "(unknown)";
    if (!p.id || !/^[a-z0-9-]+$/.test(p.id)) errors.push(`[${label}] Invalid id.`);
    if (seenIds.has(p.id)) errors.push(`[${label}] Duplicate provider id.`);
    seenIds.add(p.id);
    if (!p.name) errors.push(`[${label}] Missing name.`);
    if (!VALID_ADAPTERS.has(p.adapter)) errors.push(`[${label}] Unknown adapter: ${p.adapter}`);
    if (!p.baseUrl || !/^https?:\/\//.test(p.baseUrl)) errors.push(`[${label}] Invalid baseUrl.`);
    if (!VALID_AUTH.has(p.authType)) errors.push(`[${label}] Invalid authType: ${p.authType}`);
    if (!VALID_STATUS.has(p.status)) errors.push(`[${label}] Invalid status: ${p.status}`);
    if (!Array.isArray(p.modalities) || p.modalities.length === 0) {
      errors.push(`[${label}] modalities must be non-empty.`);
    } else {
      for (const m of p.modalities) {
        if (!VALID_MODALITIES.has(m)) errors.push(`[${label}] Invalid modality: ${m}`);
      }
    }
    if (!Array.isArray(p.models) || p.models.length === 0) {
      errors.push(`[${label}] models must be non-empty.`);
    }
    for (const req of ["rateLimitNote", "docsUrl", "lastVerified"]) {
      if (!p[req] || typeof p[req] !== "string") errors.push(`[${label}] Missing ${req}.`);
    }
  }

  if (!data.aliases || typeof data.aliases !== "object") {
    errors.push("Missing aliases object.");
  } else {
    for (const [aliasName, alias] of Object.entries(data.aliases)) {
      if (!VALID_MODALITIES.has(alias.modality)) {
        errors.push(`[alias:${aliasName}] Invalid modality: ${alias.modality}`);
      }
      for (const c of alias.candidates || []) {
        if (!seenIds.has(c.provider)) {
          errors.push(`[alias:${aliasName}] Unknown candidate provider: ${c.provider}`);
        }
      }
    }
  }

  return errors;
}

async function probeProviders(data) {
  const results = [];
  for (const p of data.providers) {
    if (p.authType !== "keyless" || p.status === "disabled") continue;
    const url = `${p.baseUrl.replace(/\/$/, "")}${p.healthCheckPath || "/"}`;
    const started = Date.now();
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 8000);
      const res = await fetch(url, {
        method: "GET",
        headers: {
          "User-Agent": "ZeroPool-Registry-Validator/3.0",
          ...(p.placeholderKey ? { Authorization: `Bearer ${p.placeholderKey}` } : {}),
        },
        signal: ctrl.signal,
      });
      clearTimeout(timer);
      results.push({ id: p.id, status: res.status, ok: res.ok, ms: Date.now() - started });
    } catch (err) {
      results.push({ id: p.id, status: 0, ok: false, ms: Date.now() - started, error: String(err?.message || err) });
    }
  }
  return results;
}

const raw = JSON.parse(readFileSync(REGISTRY_PATH, "utf8"));
const errors = validateRegistry(raw);
if (errors.length > 0) {
  console.error("Registry validation failed:");
  for (const e of errors) console.error("  -", e);
  process.exit(1);
}

const byAuth = raw.providers.reduce((acc, p) => {
  acc[p.authType] = (acc[p.authType] || 0) + 1;
  return acc;
}, {});
console.log(
  `Registry valid: v${raw.version} (${raw.providers.length} providers: ${JSON.stringify(byAuth)}, ${Object.keys(raw.aliases).length} aliases).`
);

if (process.argv.includes("--probe")) {
  console.log("Probing keyless providers...");
  const probeResults = await probeProviders(raw);
  for (const r of probeResults) {
    console.log(`  ${r.ok ? "OK  " : "WARN"} ${r.id.padEnd(28)} HTTP ${String(r.status).padStart(3)}  ${r.ms}ms${r.error ? ` (${r.error})` : ""}`);
  }
}
