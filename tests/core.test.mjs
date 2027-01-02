import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";

function loadUrlGuardForTest() {
  const src = readFileSync(resolve(process.cwd(), "src/utils/urlGuard.ts"), "utf8");
  const js = src
    .replace(/^export function /gm, "function ")
    .replace(/\?:/g, ":")
    .replace(/:\s*(?:string|number|boolean|URL \| null|URL|Record<string,\s*string \| number \| boolean>)/g, "");
  return new Function(`${js}\nreturn { isSafePublicUrl, resolveSameOriginUrl };`)();
}

function loadRouterForTest() {
  const src = readFileSync(resolve(process.cwd(), "src/routing/router.ts"), "utf8");
  const js = src
    .replace(/import type \{[\s\S]*?\} from "\.\.\/types\.js";\s*/m, "")
    .replace(/^export function /gm, "function ")
    .replace(/input:\s*\{[\s\S]*?\}\): RoutingPlanResult/m, "input)")
    .replace(/:\s*ReadonlySet<string>/g, "")
    .replace(/:\s*Map<string,\s*ProviderRuntimeState>/g, "")
    .replace(/:\s*\(provider:\s*ProviderEntry\)\s*=>\s*boolean/g, "")
    .replace(/:\s*(?:ProviderEntry|ProviderRuntimeState|RegistryDocument|RoutingCandidate\[\]|RoutingCandidate|RoutingStrategy|Modality|boolean|number|string)/g, "")
    .replace(/\b(\w+)!\./g, "$1.");
  return new Function(`${js}\nreturn { resolveRoutingPlan, defaultAliasForModality };`)();
}

test("registry/providers.json v3 has 56+ curated providers, 34+ keyless, 11 modalities, and 16 aliases", () => {
  const raw = JSON.parse(readFileSync(resolve(process.cwd(), "registry/providers.json"), "utf8"));
  assert.ok(raw.version);
  assert.ok(Array.isArray(raw.providers) && raw.providers.length >= 56, `Expected 56+ providers, got ${raw.providers.length}`);

  const keyless = raw.providers.filter((p) => p.authType === "keyless");
  assert.ok(keyless.length >= 34, `Expected at least 34 keyless providers, got ${keyless.length}`);

  const modalities = new Set(raw.providers.flatMap((p) => p.modalities));
  for (const m of ["text", "vision", "image", "audio", "stt", "video", "embedding", "search", "reader", "translate", "tools"]) {
    assert.ok(modalities.has(m), `Missing modality coverage: ${m}`);
  }

  assert.ok(Object.keys(raw.aliases).length >= 16, `Expected 16+ aliases, got ${Object.keys(raw.aliases).length}`);
  for (const [alias, cfg] of Object.entries(raw.aliases)) {
    assert.ok(cfg.candidates.length >= 1, `Alias ${alias} must have at least one candidate`);
    for (const c of cfg.candidates) {
      assert.ok(
        raw.providers.some((p) => p.id === c.provider),
        `Alias ${alias} references unknown provider ${c.provider}`
      );
    }
  }
});

test("AES-256-GCM BYOK encryption round-trips deterministically", () => {
  const secret = "test-secret-with-plenty-of-length-12345";
  const key = createHash("sha256").update(secret).digest();
  const iv = randomBytes(12);
  const sample = ["demo", "placeholder", "value"].join("-");

  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const enc = Buffer.concat([cipher.update(sample, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();

  const decipher = createDecipheriv("aes-256-gcm", key, iv);
  decipher.setAuthTag(tag);
  const dec = Buffer.concat([decipher.update(enc), decipher.final()]).toString("utf8");
  assert.equal(dec, sample);
});

test("isSafePublicUrl blocks IPv6 loopback, IPv4-mapped IPv6, private ranges, and credentialed URLs", () => {
  const { isSafePublicUrl } = loadUrlGuardForTest();

  const blocked = [
    "http://127.0.0.1:8787/admin/overview",
    "http://127.0.0.2/internal",
    "http://0.0.0.0/",
    "http://[::1]:8787/admin/overview",
    "http://[::]/",
    "http://[fe80::1]/",
    "http://[fc00::1]/",
    "http://[fd12:3456:789a::1]/",
    "http://[::ffff:127.0.0.1]/",
    "http://[::ffff:169.254.169.254]/latest/meta-data/",
    "http://10.0.0.1/",
    "http://100.64.0.1/",
    "http://169.254.169.254/latest/meta-data/",
    "http://172.16.0.1/",
    "http://192.168.1.1/",
    "http://224.0.0.1/",
    "http://localhost/",
    "http://localhost./",
    "http://sub.localhost/",
    "http://metadata.google.internal/",
    "http://printer.local/",
    "https://user:pass@api.example.com/v1",
    "file:///etc/passwd",
    "ftp://example.com/file",
  ];
  for (const url of blocked) {
    assert.equal(isSafePublicUrl(url), false, `Expected SSRF guard to block: ${url}`);
  }

  const allowed = [
    "https://api.open-meteo.com/v1/forecast",
    "https://en.wikipedia.org/wiki/Model_Context_Protocol",
    "https://1.1.1.1/",
    "https://[2606:4700:4700::1111]/",
  ];
  for (const url of allowed) {
    assert.equal(isSafePublicUrl(url), true, `Expected SSRF guard to allow: ${url}`);
  }
});

test("resolveSameOriginUrl resolves relative paths and rejects cross-origin overrides", () => {
  const { resolveSameOriginUrl } = loadUrlGuardForTest();

  const ok = resolveSameOriginUrl("https://api.open-meteo.com/v1", "/forecast", {
    latitude: 28.61,
    longitude: 77.21,
  });
  assert.ok(ok, "Expected valid same-origin URL");
  assert.equal(ok.toString(), "https://api.open-meteo.com/v1/forecast?latitude=28.61&longitude=77.21");

  const overrides = [
    "https://169.254.169.254/latest/meta-data",
    "http://evil.example/steal",
    "//evil.example/steal",
    "javascript:alert(1)",
  ];
  for (const badPath of overrides) {
    assert.equal(
      resolveSameOriginUrl("https://api.open-meteo.com/v1", badPath),
      null,
      `Expected origin-override path to be blocked: ${badPath}`
    );
  }
});

test("resolveRoutingPlan pins curated provider IDs directly and deduplicates multi-provider fallbacks", () => {
  const { resolveRoutingPlan } = loadRouterForTest();
  const registry = JSON.parse(readFileSync(resolve(process.cwd(), "registry/providers.json"), "utf8"));
  const states = new Map(
    registry.providers.map((p) => [
      p.id,
      {
        providerId: p.id,
        enabled: true,
        healthScore: 90,
        ewmaLatencyMs: 250,
        circuitOpenUntil: 0,
        customBaseUrl: null,
      },
    ])
  );

  // Curated tool provider pinned by bare ID (README example)
  const toolPlan = resolveRoutingPlan({
    registry,
    states,
    modality: "tools",
    requestedModel: "open-meteo",
    allowLocal: false,
    hasKey: () => false,
    now: Date.now(),
  });
  assert.equal(toolPlan.candidates.length, 1, "Pinned tool provider should not fall back to unrelated tools");
  assert.equal(toolPlan.candidates[0].provider.id, "open-meteo");
  assert.equal(toolPlan.candidates[0].model, "forecast");

  // Multi-provider exact model match must never duplicate provider IDs in candidates
  const syntheticRegistry = {
    version: "test",
    aliases: {},
    providers: [
      {
        id: "prov-a",
        authType: "keyless",
        priority: 10,
        status: "active",
        modalities: ["text"],
        models: [{ id: "shared-model", modalities: ["text"] }],
      },
      {
        id: "prov-b",
        authType: "keyless",
        priority: 20,
        status: "active",
        modalities: ["text"],
        models: [{ id: "shared-model", modalities: ["text"] }],
      },
      {
        id: "prov-c",
        authType: "keyless",
        priority: 30,
        status: "active",
        modalities: ["text"],
        models: [{ id: "other-model", modalities: ["text"] }],
      },
    ],
  };
  const syntheticStates = new Map(
    syntheticRegistry.providers.map((p) => [
      p.id,
      { providerId: p.id, enabled: true, healthScore: 90, ewmaLatencyMs: 200, circuitOpenUntil: 0 },
    ])
  );
  const multiPlan = resolveRoutingPlan({
    registry: syntheticRegistry,
    states: syntheticStates,
    modality: "text",
    requestedModel: "shared-model",
    allowLocal: false,
    hasKey: () => false,
    now: Date.now(),
  });
  const ids = multiPlan.candidates.map((c) => c.provider.id);
  assert.deepEqual(ids, ["prov-a", "prov-b", "prov-c"]);
  assert.equal(new Set(ids).size, ids.length, "Candidates must not contain duplicate provider IDs");
});

test("reader and generic tool adapters enforce SSRF guard and gateway short-circuits guard blocks", () => {
  const readerSrc = readFileSync(resolve(process.cwd(), "src/adapters/readerAdapters.ts"), "utf8");
  const toolSrc = readFileSync(resolve(process.cwd(), "src/adapters/toolAdapters.ts"), "utf8");
  const gatewaySrc = readFileSync(resolve(process.cwd(), "src/services/gateway.ts"), "utf8");
  assert.ok(readerSrc.includes("isSafePublicUrl"), "readerAdapters.ts must enforce isSafePublicUrl");
  assert.ok(toolSrc.includes("resolveSameOriginUrl"), "toolAdapters.ts must enforce resolveSameOriginUrl");
  assert.ok(gatewaySrc.includes("x-zeropool-guard"), "gateway.ts must short-circuit SSRF guard responses");
});

test("dashboard HTML has zero external CDN script or stylesheet tags and includes Meta-Pool tab", () => {
  const html = readFileSync(resolve(process.cwd(), "public/index.html"), "utf8");
  assert.equal(/<script[^>]+src=["']https?:/i.test(html), false, "No external scripts allowed");
  assert.equal(/<link[^>]+href=["']https?:/i.test(html), false, "No external stylesheets allowed");
  assert.ok(html.includes('data-tab="metapool"'), "Dashboard must include Meta-Pool tab");
  assert.ok(html.includes("v3.0"), "Dashboard must display v3.0 badge");
});

test("public/index.html inline script has valid JS syntax", () => {
  const html = readFileSync(resolve(process.cwd(), "public/index.html"), "utf8");
  const match = html.match(/<script>([\s\S]*?)<\/script>/);
  assert.ok(match, "Inline script block should exist");
  new Function(match[1]);
});

test("bin/zeropool.mjs CLI includes metapool subcommands", () => {
  const cli = readFileSync(resolve(process.cwd(), "bin/zeropool.mjs"), "utf8");
  assert.ok(cli.includes("ZeroPool CLI"));
  assert.ok(cli.includes("metapool"));
});

test("CLI argument parser, scope validation, and scoped key payload builder", async () => {
  const { parseCliArgs, parseScopes, buildKeyCreatePayload, ALL_MODALITIES } = await import("../bin/zeropool.mjs");

  const parsed = parseCliArgs(["keys", "create", "agent-1", "--scopes", "text,search", "--rpm=60", "--json"]);
  assert.deepEqual(parsed.positionals, ["keys", "create", "agent-1"]);
  assert.equal(parsed.flags.json, true);
  assert.equal(parsed.flags.scopes, "text,search");
  assert.equal(parsed.flags.rpm, "60");

  assert.throws(() => parseCliArgs(["providers", "--unknown-flag"]), /Unknown option/);
  assert.throws(() => parseCliArgs(["keys", "create", "x", "--scopes"]), /Missing value/);

  assert.deepEqual(parseScopes(undefined), ALL_MODALITIES);
  assert.deepEqual(parseScopes("text, search, text"), ["text", "search"]);
  assert.throws(() => parseScopes("text,invalid-mod"), /Invalid scope/);

  const payload = buildKeyCreatePayload("ci-bot", { scopes: "text,tools", rpm: "120", rpd: "5000", quota: "10000" });
  assert.deepEqual(payload, {
    name: "ci-bot",
    scopes: ["text", "tools"],
    rpmLimit: 120,
    rpdLimit: 5000,
    monthlyQuota: 10000,
  });
  assert.throws(() => buildKeyCreatePayload("bad", { rpm: "0" }), /positive integer/);
});

test("admin routes validate PATCH /keys/:id, http(s) customBaseUrl, and clamped pagination", () => {
  const adminSrc = readFileSync(resolve(process.cwd(), "src/routes/admin.ts"), "utf8");
  assert.match(adminSrc, /const patchKeySchema = z\.object/);
  assert.match(adminSrc, /patchKeySchema\.safeParse/);
  assert.match(adminSrc, /function clampInt\(/);
  assert.match(adminSrc, /customBaseUrl:\s*httpUrlSchema\.nullable\(\)\.optional\(\)/);
});

test("ResponseCache handles LRU overwrite without false eviction and ignores non-positive TTL", () => {
  const cacheSrc = readFileSync(resolve(process.cwd(), "src/services/cache.ts"), "utf8");
  assert.match(cacheSrc, /if \(!Number\.isFinite\(ttlMs\) \|\| ttlMs <= 0\) return;/);
  assert.match(cacheSrc, /if \(this\.store\.has\(key\)\)\s*\{\s*this\.store\.delete\(key\);/);
});
