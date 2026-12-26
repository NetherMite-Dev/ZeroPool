import { Hono } from "hono";
import type { ApiKeyRecord, Modality } from "../types.js";
import type { KeyRepo } from "../db/keyRepo.js";
import type { RegistryManager } from "../registry/registryManager.js";
import type { ProviderStateRepo } from "../db/providerStateRepo.js";
import type { GatewayService } from "../services/gateway.js";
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

  return app;
}
