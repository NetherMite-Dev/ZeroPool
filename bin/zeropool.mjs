#!/usr/bin/env node
import { pathToFileURL } from "node:url";

export const ALL_MODALITIES = [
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
];

const VALUE_FLAGS = new Set(["--scopes", "--rpm", "--rpd", "--quota", "--limit"]);

export function parseCliArgs(argv) {
  const positionals = [];
  const flags = { json: false };

  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (token === "--json") {
      flags.json = true;
    } else if (token === "--help" || token === "-h") {
      flags.help = true;
    } else if (VALUE_FLAGS.has(token)) {
      const next = argv[i + 1];
      if (next === undefined || next.startsWith("--")) {
        throw new Error(`Missing value for ${token}`);
      }
      flags[token.slice(2)] = next;
      i += 1;
    } else if (token.startsWith("--") && token.includes("=")) {
      const eq = token.indexOf("=");
      const key = token.slice(0, eq);
      const val = token.slice(eq + 1);
      if (VALUE_FLAGS.has(key)) {
        flags[key.slice(2)] = val;
      } else {
        throw new Error(`Unknown option: ${key}`);
      }
    } else if (token.startsWith("--")) {
      throw new Error(`Unknown option: ${token}`);
    } else {
      positionals.push(token);
    }
  }

  return { positionals, flags };
}

export function parseScopes(raw) {
  if (!raw) return [...ALL_MODALITIES];
  const scopes = raw
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  if (scopes.length === 0) {
    throw new Error("At least one modality scope is required.");
  }
  const invalid = scopes.filter((s) => !ALL_MODALITIES.includes(s));
  if (invalid.length > 0) {
    throw new Error(`Invalid scope(s): ${invalid.join(", ")}. Allowed: ${ALL_MODALITIES.join(", ")}`);
  }
  return [...new Set(scopes)];
}

export function buildKeyCreatePayload(name, flags = {}) {
  const payload = {
    name: (name || "CLI Key").trim() || "CLI Key",
    scopes: parseScopes(flags.scopes),
  };
  if (flags.rpm !== undefined) {
    const n = Number.parseInt(flags.rpm, 10);
    if (!Number.isFinite(n) || n < 1) throw new Error("--rpm must be a positive integer.");
    payload.rpmLimit = n;
  }
  if (flags.rpd !== undefined) {
    const n = Number.parseInt(flags.rpd, 10);
    if (!Number.isFinite(n) || n < 1) throw new Error("--rpd must be a positive integer.");
    payload.rpdLimit = n;
  }
  if (flags.quota !== undefined) {
    const n = Number.parseInt(flags.quota, 10);
    if (!Number.isFinite(n) || n < 0) throw new Error("--quota must be a non-negative integer.");
    payload.monthlyQuota = n;
  }
  return payload;
}

const HELP_TEXT = `ZeroPool CLI v3.0
Usage:
  zeropool status                             Show gateway health & registry counts
  zeropool providers [--json]                 List curated providers with health & auth type
  zeropool providers enable <id>              Enable a curated or custom provider
  zeropool providers disable <id>             Disable a curated or custom provider
  zeropool aliases [--json]                   List routing aliases & fallback chains
  zeropool logs [limit] [--json]              Show recent gateway request telemetry logs
  zeropool probe                              Trigger immediate health probe
  zeropool sync                               Pull latest registry/providers.json from GitHub
  zeropool metapool sync                      Ingest 1,000+ live keyless endpoints from 4 feeds
  zeropool metapool stats                     Show 1,000+ Meta-Pool counts & feed breakdown
  zeropool metapool search <q> [--json]       Search discovered keyless Meta-Pool endpoints
  zeropool keys list [--json]                 List API keys
  zeropool keys create <name> [options]       Create a scoped API key
      --scopes <csv>                          Comma-separated modalities (default: all 11)
      --rpm <n>  --rpd <n>  --quota <n>       Optional per-key rate & monthly quota limits
  zeropool keys revoke <id>                   Revoke (disable) an API key by ID
  zeropool keys delete <id>                   Permanently delete an API key by ID
  zeropool cache clear                        Clear response cache

Env: ZEROPOOL_URL (default http://127.0.0.1:8787), ZEROPOOL_ADMIN_TOKEN`;

async function call(path, method = "GET", body) {
  const base = (process.env.ZEROPOOL_URL || "http://127.0.0.1:8787").replace(/\/+$/, "");
  const token = process.env.ZEROPOOL_ADMIN_TOKEN || process.env.ADMIN_TOKEN || "";
  const headers = {
    ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
    ...(token ? { "X-Admin-Token": token } : {}),
  };
  let res;
  try {
    res = await fetch(`${base}${path}`, {
      method,
      headers,
      signal: AbortSignal.timeout(15_000),
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });
  } catch (err) {
    console.error(`Error: unable to reach ${base} (${err.message || err})`);
    process.exit(1);
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    console.error(`Error (${res.status}):`, data?.error?.message || JSON.stringify(data));
    process.exit(1);
  }
  return data;
}

export async function runCli(argv = process.argv.slice(2)) {
  let parsed;
  try {
    parsed = parseCliArgs(argv);
  } catch (err) {
    console.error(`Error: ${err.message}`);
    process.exit(1);
  }

  const { positionals, flags } = parsed;
  const [cmd, sub, ...rest] = positionals;
  const arg = rest.join(" ");

  if (!cmd || flags.help) {
    console.log(HELP_TEXT);
    return;
  }

  if (cmd === "status") {
    console.log(JSON.stringify(await call("/health"), null, 2));
  } else if (cmd === "providers" && (sub === "enable" || sub === "disable")) {
    const id = rest[0];
    if (!id) {
      console.error(`Usage: zeropool providers ${sub} <provider-id>`);
      process.exit(1);
    }
    const res = await call(`/api/admin/providers/${encodeURIComponent(id)}`, "PATCH", {
      enabled: sub === "enable",
    });
    console.log(JSON.stringify(res, null, 2));
  } else if (cmd === "providers" && !sub) {
    const { providers } = await call("/api/admin/providers");
    if (flags.json) {
      console.log(JSON.stringify(providers, null, 2));
      return;
    }
    for (const p of providers) {
      const score = p.runtime?.healthScore ?? "-";
      const en = p.runtime?.enabled ? "ON " : "OFF";
      console.log(`${en}  ${p.id.padEnd(28)} ${p.authType.padEnd(14)} ${String(score).padStart(4)}%  ${p.modalities.join(",")}`);
    }
  } else if (cmd === "aliases") {
    const { aliases } = await call("/api/admin/overview");
    if (flags.json) {
      console.log(JSON.stringify(aliases, null, 2));
      return;
    }
    for (const [name, targets] of Object.entries(aliases || {})) {
      console.log(`${name.padEnd(20)} -> ${(targets || []).join(" -> ")}`);
    }
  } else if (cmd === "logs") {
    const rawLimit = flags.limit ?? sub ?? "25";
    const limit = Math.max(1, Math.min(500, Number.parseInt(rawLimit, 10) || 25));
    const { logs } = await call(`/api/admin/logs?limit=${limit}`);
    if (flags.json) {
      console.log(JSON.stringify(logs, null, 2));
      return;
    }
    for (const row of logs || []) {
      const ts = String(row.createdAt || row.created_at || "").slice(0, 19).replace("T", " ");
      const status = String(row.statusCode ?? row.status_code ?? "-").padStart(3);
      const ms = `${row.latencyMs ?? row.latency_ms ?? 0}ms`.padStart(6);
      console.log(`${ts}  ${status}  ${ms}  ${String(row.modality || "-").padEnd(10)} ${String(row.providerId || row.provider_id || "-").padEnd(22)} ${row.requestedModel || row.requested_model || ""}`);
    }
  } else if (cmd === "probe") {
    console.log(JSON.stringify(await call("/api/admin/providers/probe", "POST"), null, 2));
  } else if (cmd === "sync") {
    console.log(JSON.stringify(await call("/api/admin/registry/sync", "POST"), null, 2));
  } else if (cmd === "metapool" && sub === "sync") {
    console.log(JSON.stringify(await call("/api/admin/metapool/sync", "POST"), null, 2));
  } else if (cmd === "metapool" && sub === "stats") {
    const { stats } = await call("/api/admin/metapool?limit=1");
    console.log(JSON.stringify(stats, null, 2));
  } else if (cmd === "metapool" && sub === "search") {
    const limit = Math.max(1, Math.min(200, Number.parseInt(flags.limit || "25", 10) || 25));
    const qs = arg ? `?q=${encodeURIComponent(arg)}&limit=${limit}` : `?limit=${limit}`;
    const { items } = await call(`/api/admin/metapool${qs}`);
    if (flags.json) {
      console.log(JSON.stringify(items, null, 2));
      return;
    }
    for (const ep of items) {
      console.log(`${String(ep.healthScore).padStart(3)}%  ${ep.id.padEnd(24)} [${ep.category}] ${ep.name} -> ${ep.url}`);
    }
  } else if (cmd === "cache" && sub === "clear") {
    console.log(JSON.stringify(await call("/api/admin/cache/clear", "POST"), null, 2));
  } else if (cmd === "keys" && sub === "list") {
    const { keys } = await call("/api/admin/keys");
    if (flags.json) {
      console.log(JSON.stringify(keys, null, 2));
      return;
    }
    for (const k of keys) {
      console.log(`${k.enabled ? "ACTIVE " : "REVOKED"}  ${k.id}  ${k.prefix}...  ${k.name.padEnd(22)} ${k.usedRequests}/${k.monthlyQuota || "inf"}  [${k.scopes.join(",")}]`);
    }
  } else if (cmd === "keys" && sub === "create") {
    let payload;
    try {
      payload = buildKeyCreatePayload(arg, flags);
    } catch (err) {
      console.error(`Error: ${err.message}`);
      process.exit(1);
    }
    const res = await call("/api/admin/keys", "POST", payload);
    if (flags.json) {
      console.log(JSON.stringify(res, null, 2));
      return;
    }
    console.log(`Created key "${res.key.name}" (${res.key.id}):\n${res.rawKey}`);
  } else if (cmd === "keys" && sub === "revoke") {
    const id = rest[0];
    if (!id) {
      console.error("Usage: zeropool keys revoke <key-id>");
      process.exit(1);
    }
    const res = await call(`/api/admin/keys/${encodeURIComponent(id)}`, "PATCH", { enabled: false });
    console.log(JSON.stringify(res, null, 2));
  } else if (cmd === "keys" && sub === "delete") {
    const id = rest[0];
    if (!id) {
      console.error("Usage: zeropool keys delete <key-id>");
      process.exit(1);
    }
    const res = await call(`/api/admin/keys/${encodeURIComponent(id)}`, "DELETE");
    console.log(JSON.stringify(res, null, 2));
  } else {
    console.error("Unknown command. Run with --help.");
    process.exit(1);
  }
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  await runCli();
}
