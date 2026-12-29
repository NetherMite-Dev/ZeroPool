import type { AppConfig } from "../config.js";
import type { ApiKeyRecord, Modality, ProviderEntry, RoutingCandidate } from "../types.js";
import type { RegistryManager } from "../registry/registryManager.js";
import type { ProviderStateRepo } from "../db/providerStateRepo.js";
import type { LogRepo } from "../db/logRepo.js";
import type { KeyRepo } from "../db/keyRepo.js";
import type { ResponseCache } from "./cache.js";
import { resolveRoutingPlan } from "../routing/router.js";
import { dispatchAdapter } from "../adapters/index.js";
import { jsonError } from "../adapters/multimodalHelpers.js";

const DEFAULT_CACHE_TTL: Partial<Record<Modality, number>> = {
  search: 5 * 60_000,
  reader: 10 * 60_000,
  embedding: 30 * 60_000,
  translate: 30 * 60_000,
  tools: 3 * 60_000,
};

export class GatewayService {
  constructor(
    private readonly config: AppConfig,
    private readonly registry: RegistryManager,
    private readonly stateRepo: ProviderStateRepo,
    private readonly logRepo: LogRepo,
    private readonly keyRepo: KeyRepo,
    private readonly cache: ResponseCache
  ) {}

  private resolveProviderKey(provider: ProviderEntry): string | null {
    const dbKey = this.stateRepo.getByokKey(provider.id);
    if (dbKey) return dbKey;
    if (provider.envKeyName && process.env[provider.envKeyName]) {
      return process.env[provider.envKeyName] ?? null;
    }
    return null;
  }

  private async raceTopTwo(
    pair: [RoutingCandidate, RoutingCandidate],
    input: {
      modality: Modality;
      payload: unknown;
      formData?: FormData;
    }
  ): Promise<{ winner: RoutingCandidate; response: Response; latencyMs: number } | null> {
    const attempts = pair.map(async (candidate) => {
      const started = Date.now();
      const res = await dispatchAdapter({
        provider: candidate.provider,
        customBaseUrl: candidate.state.customBaseUrl,
        apiKey: this.resolveProviderKey(candidate.provider),
        model: candidate.model,
        modality: input.modality,
        payload: input.payload,
        formData: input.formData,
        timeoutMs: this.config.requestTimeoutMs,
      });
      const latencyMs = Date.now() - started;
      this.stateRepo.recordOutcome(candidate.provider.id, {
        ok: res.ok,
        latencyMs,
        httpStatus: res.status,
        error: res.ok ? null : `HTTP ${res.status}`,
        circuitThreshold: this.config.circuitBreakerThreshold,
        circuitCooldownMs: this.config.circuitBreakerCooldownMs,
      });
      if (!res.ok) throw new Error(`${candidate.provider.id} HTTP ${res.status}`);
      return { winner: candidate, response: res, latencyMs };
    });

    try {
      return await Promise.any(attempts);
    } catch {
      return null;
    }
  }

  async execute(input: {
    modality: Modality;
    requestedModel?: string;
    payload: unknown;
    formData?: FormData;
    apiKey: ApiKeyRecord | null;
    forceRace?: boolean;
    cacheHeader?: string | null;
  }): Promise<Response> {
    const startedAll = Date.now();
    const isStream = Boolean((input.payload as { stream?: boolean } | null)?.stream);
    const defaultTtl = DEFAULT_CACHE_TTL[input.modality];
    const cacheAllowed =
      !isStream &&
      !input.formData &&
      input.cacheHeader !== "bypass" &&
      (defaultTtl !== undefined || input.cacheHeader === "true");

    const cacheKey = cacheAllowed
      ? this.cache.makeKey(input.modality, input.requestedModel || "default", input.payload)
      : null;

    if (cacheKey) {
      const cached = this.cache.get(cacheKey);
      if (cached) {
        if (input.apiKey) this.keyRepo.incrementUsage(input.apiKey.id);
        this.logRepo.insert({
          apiKeyId: input.apiKey?.id ?? null,
          apiKeyName: input.apiKey?.name ?? null,
          modality: input.modality,
          requestedModel: input.requestedModel || "default",
          providerId: cached.providerId,
          resolvedModel: cached.resolvedModel,
          statusCode: 200,
          latencyMs: Date.now() - startedAll,
          attempts: 0,
          ok: true,
          errorMessage: null,
        });
        return new Response(cached.body, {
          status: 200,
          headers: {
            "Content-Type": cached.contentType,
            "X-ZeroPool-Provider": cached.providerId,
            "X-ZeroPool-Model": cached.resolvedModel,
            "X-ZeroPool-Cache": "HIT",
            "X-ZeroPool-Attempts": "0",
            "X-ZeroPool-Latency-Ms": String(Date.now() - startedAll),
          },
        });
      }
    }

    const states = this.stateRepo.getAll();
    const { candidates: plan, strategy } = resolveRoutingPlan({
      registry: this.registry.getDocument(),
      states,
      modality: input.modality,
      requestedModel: input.requestedModel,
      allowLocal: this.config.allowLocalProviders,
      hasKey: (p) => Boolean(this.resolveProviderKey(p)),
    });

    if (plan.length === 0) {
      this.logRepo.insert({
        apiKeyId: input.apiKey?.id ?? null,
        apiKeyName: input.apiKey?.name ?? null,
        modality: input.modality,
        requestedModel: input.requestedModel || "default",
        providerId: "none",
        resolvedModel: "none",
        statusCode: 503,
        latencyMs: Date.now() - startedAll,
        attempts: 0,
        ok: false,
        errorMessage: `No healthy providers available for modality: ${input.modality}`,
      });
      return jsonError(
        `No healthy providers available for modality "${input.modality}". Check provider status or add a BYOK key in the dashboard.`,
        503,
        "no_providers"
      );
    }

    // Parallel hedged race for latency-critical requests
    if ((input.forceRace || strategy === "race") && plan.length >= 2 && !isStream) {
      const raced = await this.raceTopTwo([plan[0]!, plan[1]!], input);
      if (raced) {
        return this.finalizeSuccess({
          res: raced.response,
          providerId: raced.winner.provider.id,
          resolvedModel: raced.winner.model,
          attempts: 2,
          latencyMs: raced.latencyMs,
          raced: true,
          cacheKey,
          cacheTtl: defaultTtl ?? 3 * 60_000,
          input,
        });
      }
    }

    const errors: string[] = [];
    const maxAttempts = Math.min(plan.length, 4);

    for (let i = 0; i < maxAttempts; i++) {
      const candidate = plan[i]!;
      const attemptStart = Date.now();
      try {
        const res = await dispatchAdapter({
          provider: candidate.provider,
          customBaseUrl: candidate.state.customBaseUrl,
          apiKey: this.resolveProviderKey(candidate.provider),
          model: candidate.model,
          modality: input.modality,
          payload: input.payload,
          formData: input.formData,
          timeoutMs: this.config.requestTimeoutMs,
        });

        const latencyMs = Date.now() - attemptStart;
        if (res.headers.get("x-zeropool-guard") === "ssrf") {
          this.logRepo.insert({
            apiKeyId: input.apiKey?.id ?? null,
            apiKeyName: input.apiKey?.name ?? null,
            modality: input.modality,
            requestedModel: input.requestedModel || "default",
            providerId: candidate.provider.id,
            resolvedModel: candidate.model,
            statusCode: res.status,
            latencyMs,
            attempts: i + 1,
            ok: false,
            errorMessage: "Blocked by SSRF guard",
          });
          return res;
        }

        const ok = res.ok;

        this.stateRepo.recordOutcome(candidate.provider.id, {
          ok,
          latencyMs,
          httpStatus: res.status,
          error: ok ? null : `HTTP ${res.status}`,
          circuitThreshold: this.config.circuitBreakerThreshold,
          circuitCooldownMs: this.config.circuitBreakerCooldownMs,
        });

        if (ok) {
          return this.finalizeSuccess({
            res,
            providerId: candidate.provider.id,
            resolvedModel: candidate.model,
            attempts: i + 1,
            latencyMs,
            raced: false,
            cacheKey,
            cacheTtl: defaultTtl ?? 3 * 60_000,
            input,
          });
        }

        const errText = await res.text().catch(() => `HTTP ${res.status}`);
        errors.push(`${candidate.provider.id}: ${errText.slice(0, 140)}`);

        if (res.status === 400 || res.status === 413) {
          this.logRepo.insert({
            apiKeyId: input.apiKey?.id ?? null,
            apiKeyName: input.apiKey?.name ?? null,
            modality: input.modality,
            requestedModel: input.requestedModel || "default",
            providerId: candidate.provider.id,
            resolvedModel: candidate.model,
            statusCode: res.status,
            latencyMs,
            attempts: i + 1,
            ok: false,
            errorMessage: errText.slice(0, 200),
          });
          return new Response(errText, {
            status: res.status,
            headers: { "Content-Type": "application/json" },
          });
        }
      } catch (err) {
        const latencyMs = Date.now() - attemptStart;
        const msg = String((err as Error)?.message ?? err);
        this.stateRepo.recordOutcome(candidate.provider.id, {
          ok: false,
          latencyMs,
          httpStatus: 0,
          error: msg,
          circuitThreshold: this.config.circuitBreakerThreshold,
          circuitCooldownMs: this.config.circuitBreakerCooldownMs,
        });
        errors.push(`${candidate.provider.id}: ${msg}`);
      }
    }

    const totalLatency = Date.now() - startedAll;
    this.logRepo.insert({
      apiKeyId: input.apiKey?.id ?? null,
      apiKeyName: input.apiKey?.name ?? null,
      modality: input.modality,
      requestedModel: input.requestedModel || "default",
      providerId: plan[0]!.provider.id,
      resolvedModel: plan[0]!.model,
      statusCode: 502,
      latencyMs: totalLatency,
      attempts: maxAttempts,
      ok: false,
      errorMessage: errors.join(" | ").slice(0, 500),
    });

    return jsonError(
      `All ${maxAttempts} attempted provider(s) failed: ${errors.join(" | ")}`,
      502,
      "all_providers_failed"
    );
  }

  private async finalizeSuccess(ctx: {
    res: Response;
    providerId: string;
    resolvedModel: string;
    attempts: number;
    latencyMs: number;
    raced: boolean;
    cacheKey: string | null;
    cacheTtl: number;
    input: {
      modality: Modality;
      requestedModel?: string;
      apiKey: ApiKeyRecord | null;
    };
  }): Promise<Response> {
    if (ctx.input.apiKey) this.keyRepo.incrementUsage(ctx.input.apiKey.id);
    this.logRepo.insert({
      apiKeyId: ctx.input.apiKey?.id ?? null,
      apiKeyName: ctx.input.apiKey?.name ?? null,
      modality: ctx.input.modality,
      requestedModel: ctx.input.requestedModel || "default",
      providerId: ctx.providerId,
      resolvedModel: ctx.resolvedModel,
      statusCode: ctx.res.status,
      latencyMs: ctx.latencyMs,
      attempts: ctx.attempts,
      ok: true,
      errorMessage: null,
    });

    const headers = new Headers(ctx.res.headers);
    headers.set("X-ZeroPool-Provider", ctx.providerId);
    headers.set("X-ZeroPool-Model", ctx.resolvedModel);
    headers.set("X-ZeroPool-Attempts", String(ctx.attempts));
    headers.set("X-ZeroPool-Latency-Ms", String(ctx.latencyMs));
    headers.set("X-ZeroPool-Cache", "MISS");
    if (ctx.raced) headers.set("X-ZeroPool-Raced", "true");

    if (ctx.cacheKey) {
      const text = await ctx.res.text();
      this.cache.set(
        ctx.cacheKey,
        {
          body: text,
          contentType: headers.get("content-type") || "application/json",
          providerId: ctx.providerId,
          resolvedModel: ctx.resolvedModel,
        },
        ctx.cacheTtl
      );
      return new Response(text, { status: ctx.res.status, headers });
    }

    return new Response(ctx.res.body, { status: ctx.res.status, headers });
  }
}
