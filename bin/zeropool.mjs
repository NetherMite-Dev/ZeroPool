#!/usr/bin/env node
const BASE = (process.env.ZEROPOOL_URL || "http://127.0.0.1:8787").replace(/\/+$/, "");
const TOKEN = process.env.ZEROPOOL_ADMIN_TOKEN || process.env.ADMIN_TOKEN || "";

async function call(path, method = "GET", body) {
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: {
      "Content-Type": "application/json",
      ...(TOKEN ? { "X-Admin-Token": TOKEN } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    console.error(`Error (${res.status}):`, data?.error?.message || JSON.stringify(data));
    process.exit(1);
  }
  return data;
}

const [cmd, sub, arg] = process.argv.slice(2);

if (!cmd || cmd === "--help" || cmd === "-h") {
  console.log(`ZeroPool CLI
Usage:
  zeropool status                 Show gateway health & registry counts
  zeropool providers              List providers with health & auth type
  zeropool probe                  Trigger immediate health probe
  zeropool sync                   Pull latest registry/providers.json from GitHub
  zeropool keys list              List API keys
  zeropool keys create <name>     Create a full-access API key
  zeropool cache clear            Clear response cache

Env: ZEROPOOL_URL (default http://127.0.0.1:8787), ZEROPOOL_ADMIN_TOKEN`);
  process.exit(0);
}

if (cmd === "status") {
  console.log(JSON.stringify(await call("/health"), null, 2));
} else if (cmd === "providers") {
  const { providers } = await call("/api/admin/providers");
  for (const p of providers) {
    const score = p.runtime?.healthScore ?? "-";
    const en = p.runtime?.enabled ? "ON " : "OFF";
    console.log(`${en}  ${p.id.padEnd(28)} ${p.authType.padEnd(14)} ${String(score).padStart(4)}%  ${p.modalities.join(",")}`);
  }
} else if (cmd === "probe") {
  console.log(JSON.stringify(await call("/api/admin/providers/probe", "POST"), null, 2));
} else if (cmd === "sync") {
  console.log(JSON.stringify(await call("/api/admin/registry/sync", "POST"), null, 2));
} else if (cmd === "cache" && sub === "clear") {
  console.log(JSON.stringify(await call("/api/admin/cache/clear", "POST"), null, 2));
} else if (cmd === "keys" && sub === "list") {
  const { keys } = await call("/api/admin/keys");
  for (const k of keys) {
    console.log(`${k.enabled ? "ACTIVE " : "REVOKED"}  ${k.prefix}...  ${k.name.padEnd(22)} ${k.usedRequests}/${k.monthlyQuota || "inf"}  [${k.scopes.join(",")}]`);
  }
} else if (cmd === "keys" && sub === "create") {
  const name = arg || "CLI Key";
  const res = await call("/api/admin/keys", "POST", {
    name,
    scopes: ["text", "vision", "image", "audio", "stt", "video", "embedding", "search", "reader"],
  });
  console.log(`Created key "${res.key.name}":\n${res.rawKey}`);
} else {
  console.error("Unknown command. Run with --help.");
  process.exit(1);
}
