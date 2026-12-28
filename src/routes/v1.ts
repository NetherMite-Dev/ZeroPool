import { Hono } from "hono";
import type { ApiKeyRecord, Modality } from "../types.js";
import type { KeyRepo } from "../db/keyRepo.js";
import type { RegistryManager } from "../registry/registryManager.js";
import type { ProviderStateRepo } from "../db/providerStateRepo.js";
import type { GatewayService } from "../services/gateway.js";
import { isSafePublicUrl, type MetaPoolService } from "../services/metaPool.js";
import { fetchWithTimeout } from "../adapters/multimodalHelpers.js";
import { createApiKeyAuth, requireScope } from "../middleware/auth.js";
import {
  anthropicToOpenAiRequest,
  openAiToAnthropicResponse,
  type AnthropicRequest,
} from "../adapters/anthropicTranslator.js";

export function createV1Routes(deps: {
  keyRepo: KeyRepo;
  registry: RegistryManager;
  stateRepo: ProviderStateRepo;
  gateway: GatewayService;
  metaPool: MetaPoolService;
}) {
  const app = new Hono<{ Variables: { apiKey: ApiKeyRecord } }>();
  const auth = createApiKeyAuth(deps.keyRepo);

  app.use("*", auth);

  app.get("/models", (c) => {
    const doc = deps.registry.getDocument();
    const states = deps.stateRepo.getAll();
    const data: Array<Record<string, unknown>> = [];

    for (const [alias, cfg] of Object.entries(doc.aliases)) {
      data.push({
        id: alias,
        object: "model",
        owned_by: "zeropool-alias",
        modality: cfg.modality,
        strategy: cfg.strategy,
        description: cfg.description ?? "",
      });
    }

    for (const p of doc.providers) {
      const state = states.get(p.id);
      for (const m of p.models) {
        data.push({
          id: `${p.id}/${m.id}`,
          object: "model",
          owned_by: p.id,
          auth_type: p.authType,
          modalities: m.modalities,
          context_window: m.contextWindow,
          enabled: state?.enabled ?? true,
          health_score: state?.healthScore ?? 80,
        });
      }
    }

    return c.json({ object: "list", registry_version: doc.version, data });
  });

  app.post("/chat/completions", async (c) => {
    const body = (await c.req.json().catch(() => ({}))) as {
      model?: string;
      messages?: Array<{ content?: unknown }>;
    };
    const hasImageInput = (body.messages || []).some(
      (m) => Array.isArray(m.content) && m.content.some((part: any) => part?.type === "image_url")
    );
    const modality: Modality = hasImageInput ? "vision" : "text";
    const key = c.get("apiKey");
    if (!key.scopes.includes(modality) && !key.scopes.includes("text")) {
      return c.json({ error: { message: `Missing scope: ${modality}`, code: "insufficient_scope" } }, 403);
    }
    return deps.gateway.execute({
      modality,
      requestedModel: body.model,
      payload: body,
      apiKey: key,
      forceRace: c.req.header("x-zeropool-race") === "true" || c.req.query("race") === "true",
      cacheHeader: c.req.header("x-zeropool-cache") ?? null,
    });
  });

  // Anthropic Messages API compatibility (Claude Code / Anthropic SDKs)
  app.post("/messages", requireScope("text"), async (c) => {
    const body = (await c.req.json().catch(() => ({}))) as AnthropicRequest;
    const translated = anthropicToOpenAiRequest(body);
    const upstreamRes = await deps.gateway.execute({
      modality: "text",
      requestedModel: body.model || "auto",
      payload: translated,
      apiKey: c.get("apiKey"),
      forceRace: c.req.header("x-zeropool-race") === "true",
      cacheHeader: c.req.header("x-zeropool-cache") ?? null,
    });

    if (!upstreamRes.ok) return upstreamRes;

    const openaiJson = (await upstreamRes.json().catch(() => ({}))) as Record<string, unknown>;
    const anthropicBody = openAiToAnthropicResponse(openaiJson as any, body.model || "auto");
    const headers = new Headers(upstreamRes.headers);
    headers.set("Content-Type", "application/json");
    return new Response(JSON.stringify(anthropicBody), { status: 200, headers });
  });

  app.post("/images/generations", requireScope("image"), async (c) => {
    const body = (await c.req.json().catch(() => ({}))) as { model?: string };
    return deps.gateway.execute({
      modality: "image",
      requestedModel: body.model,
      payload: body,
      apiKey: c.get("apiKey"),
    });
  });

  app.post("/audio/speech", requireScope("audio"), async (c) => {
    const body = (await c.req.json().catch(() => ({}))) as { model?: string };
    return deps.gateway.execute({
      modality: "audio",
      requestedModel: body.model,
      payload: body,
      apiKey: c.get("apiKey"),
    });
  });

  app.post("/audio/transcriptions", requireScope("stt"), async (c) => {
    const formData = await c.req.formData();
    const model = String(formData.get("model") || "stt-best");
    return deps.gateway.execute({
      modality: "stt",
      requestedModel: model,
      payload: {},
      formData,
      apiKey: c.get("apiKey"),
    });
  });

  app.post("/videos/generations", requireScope("video"), async (c) => {
    const body = (await c.req.json().catch(() => ({}))) as { model?: string };
    return deps.gateway.execute({
      modality: "video",
      requestedModel: body.model,
      payload: body,
      apiKey: c.get("apiKey"),
    });
  });

  app.post("/embeddings", requireScope("embedding"), async (c) => {
    const body = (await c.req.json().catch(() => ({}))) as { model?: string };
    return deps.gateway.execute({
      modality: "embedding",
      requestedModel: body.model,
      payload: body,
      apiKey: c.get("apiKey"),
      cacheHeader: c.req.header("x-zeropool-cache") ?? null,
    });
  });

  app.post("/search", requireScope("search"), async (c) => {
    const body = (await c.req.json().catch(() => ({}))) as { model?: string };
    return deps.gateway.execute({
      modality: "search",
      requestedModel: body.model,
      payload: body,
      apiKey: c.get("apiKey"),
      cacheHeader: c.req.header("x-zeropool-cache") ?? null,
    });
  });

  app.post("/reader", requireScope("reader"), async (c) => {
    const body = (await c.req.json().catch(() => ({}))) as { model?: string };
    return deps.gateway.execute({
      modality: "reader",
      requestedModel: body.model,
      payload: body,
      apiKey: c.get("apiKey"),
      cacheHeader: c.req.header("x-zeropool-cache") ?? null,
    });
  });

  app.post("/translate", requireScope("translate"), async (c) => {
    const body = (await c.req.json().catch(() => ({}))) as { model?: string };
    return deps.gateway.execute({
      modality: "translate",
      requestedModel: body.model,
      payload: body,
      apiKey: c.get("apiKey"),
      cacheHeader: c.req.header("x-zeropool-cache") ?? null,
    });
  });

  app.get("/tools", requireScope("tools"), (c) => {
    const q = c.req.query("q");
    const category = c.req.query("category");
    const source = c.req.query("source");
    const limit = Number.parseInt(c.req.query("limit") || "50", 10) || 50;
    const offset = Number.parseInt(c.req.query("offset") || "0", 10) || 0;

    const coreTools = deps.registry
      .getDocument()
      .providers.filter((p) => p.modalities.includes("tools"))
      .map((p) => ({
        id: p.id,
        name: p.name,
        baseUrl: p.baseUrl,
        authType: p.authType,
        models: p.models.map((m) => m.id),
        notes: p.notes ?? "",
      }));

    return c.json({
      object: "list",
      core_tools: coreTools,
      meta_pool_stats: deps.metaPool.stats(),
      meta_endpoints: deps.metaPool.search({ q, category, source, limit, offset }),
    });
  });

  app.post("/tools/call", requireScope("tools"), async (c) => {
    const body = (await c.req.json().catch(() => ({}))) as {
      endpointId?: string;
      model?: string;
      provider?: string;
      method?: string;
      path?: string;
      query?: Record<string, string | number | boolean>;
      body?: unknown;
    };

    if (body.endpointId) {
      const ep = deps.metaPool.getById(body.endpointId);
      if (!ep) {
        return c.json({ error: { message: `Meta-pool endpoint not found: ${body.endpointId}`, code: "not_found" } }, 404);
      }
      if (ep.authDrift) {
        return c.json({ error: { message: `Endpoint quarantined due to auth drift (401/403).`, code: "auth_drift" } }, 403);
      }

      let targetUrl: URL;
      try {
        const base = ep.url.split("#")[0]!;
        targetUrl = body.path ? new URL(body.path.replace(/^\/+/, ""), `${base.replace(/\/+$/, "")}/`) : new URL(base);
        if (body.query && typeof body.query === "object") {
          for (const [k, v] of Object.entries(body.query)) {
            targetUrl.searchParams.set(k, String(v));
          }
        }
      } catch {
        return c.json({ error: { message: "Invalid endpoint URL or path.", code: "invalid_url" } }, 400);
      }

      if (!isSafePublicUrl(targetUrl.toString())) {
        return c.json({ error: { message: "Blocked unsafe private/internal target URL (SSRF guard).", code: "ssrf_blocked" } }, 403);
      }

      const method = body.method?.toUpperCase() === "POST" ? "POST" : "GET";
      const started = Date.now();
      try {
        const upstream = await fetchWithTimeout(
          targetUrl.toString(),
          {
            method,
            headers: {
              Accept: "application/json, text/plain;q=0.9, */*;q=0.5",
              "User-Agent": "ZeroPool-MetaPool/3.0 (+https://github.com/NetherMite-Dev/ZeroPool)",
              ...(method === "POST" && body.body !== undefined ? { "Content-Type": "application/json" } : {}),
            },
            ...(method === "POST" && body.body !== undefined ? { body: JSON.stringify(body.body) } : {}),
          },
          15_000
        );

        deps.metaPool.recordProbeOutcome(ep.id, upstream.status);
        const key = c.get("apiKey");
        if (key) deps.keyRepo.incrementUsage(key.id);

        const contentType = upstream.headers.get("content-type") || "";
        const raw = await upstream.text();
        let data: unknown = raw.slice(0, 32_000);
        if (contentType.includes("json")) {
          try {
            data = JSON.parse(raw);
          } catch {
            // keep text fallback
          }
        }

        return c.json(
          {
            object: "tool_result",
            source: "metapool",
            endpoint_id: ep.id,
            name: ep.name,
            url: targetUrl.toString(),
            status: upstream.status,
            latency_ms: Date.now() - started,
            data,
          },
          upstream.ok ? 200 : 502
        );
      } catch (err) {
        deps.metaPool.recordProbeOutcome(ep.id, 0);
        return c.json(
          { error: { message: `Meta-pool request failed: ${String((err as Error)?.message ?? err)}`, code: "upstream_error" } },
          502
        );
      }
    }

    return deps.gateway.execute({
      modality: "tools",
      requestedModel: body.model || body.provider,
      payload: body,
      apiKey: c.get("apiKey"),
      cacheHeader: c.req.header("x-zeropool-cache") ?? null,
    });
  });

  return app;
}
