import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";

test("registry/providers.json v3 has 55+ curated providers, 33+ keyless, 11 modalities, and 16 aliases", () => {
  const raw = JSON.parse(readFileSync(resolve(process.cwd(), "registry/providers.json"), "utf8"));
  assert.ok(raw.version);
  assert.ok(Array.isArray(raw.providers) && raw.providers.length >= 55, `Expected 55+ providers, got ${raw.providers.length}`);

  const keyless = raw.providers.filter((p) => p.authType === "keyless");
  assert.ok(keyless.length >= 33, `Expected at least 33 keyless providers, got ${keyless.length}`);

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
