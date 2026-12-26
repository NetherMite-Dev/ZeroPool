import { Hono } from "hono";
import { z } from "zod";
import type { Modality } from "../types.js";
import type { KeyRepo } from "../db/keyRepo.js";
import type { LogRepo } from "../db/logRepo.js";
import type { ProviderStateRepo } from "../db/providerStateRepo.js";
import type { RegistryManager } from "../registry/registryManager.js";
import type { HealthProber } from "../services/healthProber.js";
import type { GatewayService } from "../services/gateway.js";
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
] as const;

const createKeySchema = z.object({
  name: z.string().min(1).max(80),
  scopes: z.array(z.enum(ALL_MODALITIES)).min(1),
  rpmLimit: z.number().int().min(1).max(10_000).optional(),
  rpdLimit: z.number().int().min(1).max(1_000_000).optional(),
  monthlyQuota: z.number().int().min(0).max(10_000_000).optional(),
  expiresAt: z.string().nullable().optional(),
});

const patchProviderSchema = z.object({
  enabled: z.boolean().optional(),
  customBaseUrl: z.string().nullable().optional(),
  byokKey: z.string().nullable().optional(),
});

export function createAdminRoutes(deps: {
  adminToken: string;
  keyRepo: KeyRepo;
  logRepo: LogRepo;
  stateRepo: ProviderStateRepo;
  registry: RegistryManager;
  prober: HealthProber;
  gateway: GatewayService;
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
      registry: deps.registry.getSyncStatus(),
      activeKeys: keys.filter((k) => k.enabled).length,
      totalKeys: keys.length,
      totalProviders: doc.providers.length,
      healthyProviders: healthyCount,
      aliases: doc.aliases,
    });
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
    const body = (await c.req.json().catch(() => ({}))) as {
      enabled?: boolean;
      name?: string;
      scopes?: Modality[];
      rpmLimit?: number;
      rpdLimit?: number;
      monthlyQuota?: number;
    };
    const updated = deps.keyRepo.update(c.req.param("id"), body);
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

  app.patch("/providers/:id", async (c) => {
    const id = c.req.param("id");
    if (!deps.registry.getProvider(id)) {
      return c.json({ error: { message: "Provider not found." } }, 404);
    }
    const parsed = patchProviderSchema.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) {
      return c.json({ error: { message: "Invalid provider update." } }, 400);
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

  app.get("/logs", (c) => {
    const limit = Number.parseInt(c.req.query("limit") || "100", 10) || 100;
    return c.json({ logs: deps.logRepo.recent(limit) });
  });

  app.post("/playground", async (c) => {
    const body = (await c.req.json().catch(() => ({}))) as {
      modality: Modality;
      model?: string;
      payload: unknown;
    };
    if (!ALL_MODALITIES.includes(body.modality)) {
      return c.json({ error: { message: "Invalid modality." } }, 400);
    }
    return deps.gateway.execute({
      modality: body.modality,
      requestedModel: body.model,
      payload: body.payload,
      apiKey: null,
    });
  });

  return app;
}
