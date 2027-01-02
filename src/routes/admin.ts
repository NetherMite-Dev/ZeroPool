import { Hono } from "hono";
import { z } from "zod";
import type { Modality, ProviderEntry } from "../types.js";
import type { KeyRepo } from "../db/keyRepo.js";
import type { LogRepo } from "../db/logRepo.js";
import type { ProviderStateRepo } from "../db/providerStateRepo.js";
import type { RegistryManager } from "../registry/registryManager.js";
import type { HealthProber } from "../services/healthProber.js";
import type { GatewayService } from "../services/gateway.js";
import type { ResponseCache } from "../services/cache.js";
import type { MetaPoolService } from "../services/metaPool.js";
import { createAdminAuth } from "../middleware/adminAuth.js";

const ALL_MODALITIES = [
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
] as const;

const httpUrlSchema = z
  .string()
  .url()
  .refine((u) => /^https?:\/\//i.test(u), { message: "URL must use http:// or https://" });

const createKeySchema = z.object({
  name: z.string().trim().min(1).max(80),
  scopes: z.array(z.enum(ALL_MODALITIES)).min(1),
  rpmLimit: z.number().int().min(1).max(10_000).optional(),
  rpdLimit: z.number().int().min(1).max(1_000_000).optional(),
  monthlyQuota: z.number().int().min(0).max(10_000_000).optional(),
  expiresAt: z.string().nullable().optional(),
});

const patchKeySchema = z.object({
  enabled: z.boolean().optional(),
  name: z.string().trim().min(1).max(80).optional(),
  scopes: z.array(z.enum(ALL_MODALITIES)).min(1).optional(),
  rpmLimit: z.number().int().min(1).max(10_000).optional(),
  rpdLimit: z.number().int().min(1).max(1_000_000).optional(),
  monthlyQuota: z.number().int().min(0).max(10_000_000).optional(),
});

const patchProviderSchema = z.object({
  enabled: z.boolean().optional(),
  customBaseUrl: httpUrlSchema.nullable().optional(),
  byokKey: z.string().nullable().optional(),
});

const createCustomProviderSchema = z.object({
  id: z.string().regex(/^[a-z0-9-]+$/).min(2).max(50),
  name: z.string().trim().min(2).max(80),
  baseUrl: httpUrlSchema,
  authType: z.enum(["keyless", "local-no-key", "byok-optional"]).default("keyless"),
  modalities: z.array(z.enum(ALL_MODALITIES)).min(1),
  defaultModel: z.string().trim().min(1).max(120).default("default"),
  byokKey: z.string().optional(),
  notes: z.string().max(300).optional(),
});

function clampInt(raw: string | undefined, fallback: number, min: number, max: number): number {
  const n = Number.parseInt(raw || "", 10);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

export function createAdminRoutes(deps: {
  adminToken: string;
  keyRepo: KeyRepo;
  logRepo: LogRepo;
  stateRepo: ProviderStateRepo;
  registry: RegistryManager;
  prober: HealthProber;
  gateway: GatewayService;
  cache: ResponseCache;
  metaPool: MetaPoolService;
}) {
  const app = new Hono();
  app.use("*", createAdminAuth(deps.adminToken));

  app.get("/overview", (c) => {
    const doc = deps.registry.getDocument();
    const states = deps.stateRepo.getAll();
    const stats = deps.logRepo.stats();
    const keys = deps.keyRepo.list();
    const healthyCount = doc.providers.filter((p) => {
      const s = states.get(p.id);
      return s?.enabled && s.healthScore >= 50 && s.circuitOpenUntil <= Date.now();
    }).length;

    return c.json({
      stats,
      cache: deps.cache.stats(),
      registry: deps.registry.getSyncStatus(),
      metaPool: deps.metaPool.stats(),
      activeKeys: keys.filter((k) => k.enabled).length,
      totalKeys: keys.length,
      totalProviders: doc.providers.length,
      healthyProviders: healthyCount,
      aliases: doc.aliases,
    });
  });

  app.get("/metapool", (c) => {
    const q = c.req.query("q");
    const category = c.req.query("category");
    const source = c.req.query("source");
    const limit = clampInt(c.req.query("limit"), 60, 1, 500);
    const offset = clampInt(c.req.query("offset"), 0, 0, 100_000);
    return c.json({
      stats: deps.metaPool.stats(),
      items: deps.metaPool.search({ q, category, source, limit, offset }),
    });
  });

  app.post("/metapool/sync", async (c) => {
    const result = await deps.metaPool.syncAllFeeds();
    return c.json(result);
  });

  app.get("/keys", (c) => c.json({ keys: deps.keyRepo.list() }));

  app.post("/keys", async (c) => {
    const parsed = createKeySchema.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) {
      return c.json({ error: { message: "Invalid key payload.", details: parsed.error.flatten() } }, 400);
    }
    const { record, rawKey } = deps.keyRepo.create(parsed.data);
    return c.json({ key: record, rawKey }, 201);
  });

  app.patch("/keys/:id", async (c) => {
    const parsed = patchKeySchema.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) {
      return c.json({ error: { message: "Invalid key update payload.", details: parsed.error.flatten() } }, 400);
    }
    const updated = deps.keyRepo.update(c.req.param("id"), parsed.data);
    if (!updated) return c.json({ error: { message: "Key not found." } }, 404);
    return c.json({ key: updated });
  });

  app.delete("/keys/:id", (c) => {
    const ok = deps.keyRepo.delete(c.req.param("id"));
    if (!ok) return c.json({ error: { message: "Key not found." } }, 404);
    return c.json({ deleted: true });
  });

  app.get("/providers", (c) => {
    const doc = deps.registry.getDocument();
    const states = deps.stateRepo.getAll();
    const providers = doc.providers.map((p) => {
      const envSet = Boolean(p.envKeyName && process.env[p.envKeyName]);
      return {
        ...p,
        runtime: states.get(p.id) ?? null,
        envKeyConfigured: envSet,
      };
    });
    return c.json({ providers, sync: deps.registry.getSyncStatus() });
  });

  app.post("/providers", async (c) => {
    const parsed = createCustomProviderSchema.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) {
      return c.json({ error: { message: "Invalid custom provider payload.", details: parsed.error.flatten() } }, 400);
    }
    const d = parsed.data;
    const entry: ProviderEntry = {
      id: d.id,
      name: d.name,
      adapter: "openai-compatible",
      baseUrl: d.baseUrl.replace(/\/+$/, ""),
      authType: d.authType,
      placeholderKey: "unused",
      priority: 15,
      modalities: d.modalities,
      models: [{ id: d.defaultModel, name: d.defaultModel, modalities: d.modalities }],
      healthCheckPath: "/models",
      rateLimitNote: "Custom user-added endpoint.",
      docsUrl: d.baseUrl,
      lastVerified: new Date().toISOString().slice(0, 10),
      status: "active",
      notes: d.notes || "Added via ZeroPool dashboard.",
      isCustom: true,
    };
    const saved = deps.registry.addCustomProvider(entry);
    if (d.byokKey) deps.stateRepo.setByokKey(saved.id, d.byokKey);
    return c.json({ provider: saved }, 201);
  });

  app.delete("/providers/:id", (c) => {
    const deleted = deps.registry.removeCustomProvider(c.req.param("id"));
    if (!deleted) {
      return c.json({ error: { message: "Custom provider not found (built-in providers can be disabled, not deleted)." } }, 404);
    }
    return c.json({ deleted: true });
  });

  app.patch("/providers/:id", async (c) => {
    const id = c.req.param("id");
    if (!deps.registry.getProvider(id)) {
      return c.json({ error: { message: "Provider not found." } }, 404);
    }
    const parsed = patchProviderSchema.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) {
      return c.json({ error: { message: "Invalid provider update.", details: parsed.error.flatten() } }, 400);
    }
    if (parsed.data.enabled !== undefined) deps.stateRepo.setEnabled(id, parsed.data.enabled);
    if (parsed.data.customBaseUrl !== undefined) {
      deps.stateRepo.setCustomBaseUrl(id, parsed.data.customBaseUrl);
    }
    if (parsed.data.byokKey !== undefined) {
      deps.stateRepo.setByokKey(id, parsed.data.byokKey);
    }
    return c.json({ providerId: id, runtime: deps.stateRepo.ensure(id) });
  });

  app.post("/providers/probe", async (c) => {
    await deps.prober.probeAll();
    return c.json({ probed: true });
  });

  app.post("/registry/sync", async (c) => {
    const result = await deps.registry.syncFromRemote();
    return c.json(result);
  });

  app.post("/cache/clear", (c) => {
    const cleared = deps.cache.clear();
    return c.json({ cleared });
  });

  app.get("/logs", (c) => {
    const limit = clampInt(c.req.query("limit"), 100, 1, 500);
    return c.json({ logs: deps.logRepo.recent(limit) });
  });

  app.post("/playground", async (c) => {
    const body = (await c.req.json().catch(() => ({}))) as {
      modality: Modality;
      model?: string;
      payload: unknown;
      race?: boolean;
    };
    if (!ALL_MODALITIES.includes(body.modality)) {
      return c.json({ error: { message: "Invalid modality." } }, 400);
    }
    return deps.gateway.execute({
      modality: body.modality,
      requestedModel: body.model,
      payload: body.payload,
      apiKey: null,
      forceRace: Boolean(body.race),
    });
  });

  return app;
}
