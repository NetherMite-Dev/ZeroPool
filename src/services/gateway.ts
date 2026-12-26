import type { AppConfig } from "../config.js";
import type { ApiKeyRecord, Modality, ProviderEntry } from "../types.js";
import type { RegistryManager } from "../registry/registryManager.js";
import type { ProviderStateRepo } from "../db/providerStateRepo.js";
import type { LogRepo } from "../db/logRepo.js";
import type { KeyRepo } from "../db/keyRepo.js";
import { resolveRoutingPlan } from "../routing/router.js";
import { dispatchAdapter } from "../adapters/index.js";
import { jsonError } from "../adapters/multimodalHelpers.js";

export class GatewayService {
  constructor(
    private readonly config: AppConfig,
    private readonly registry: RegistryManager,
    private readonly stateRepo: ProviderStateRepo,
    private readonly logRepo: LogRepo,
    private readonly keyRepo: KeyRepo
  ) {}

  private resolveProviderKey(provider: ProviderEntry): string | null {
    const dbKey = this.stateRepo.getByokKey(provider.id);
    if (dbKey) return dbKey;
    if (provider.envKeyName && process.env[provider.envKeyName]) {
      return process.env[provider.envKeyName] ?? null;
    }
    return null;
  }

  async execute(input: {
    modality: Modality;
    requestedModel?: string;
    payload: unknown;
    formData?: FormData;
    apiKey: ApiKeyRecord | null;
  }): Promise<Response> {
    const startedAll = Date.now();
    const states = this.stateRepo.getAll();
    const plan = resolveRoutingPlan({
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
          if (input.apiKey) this.keyRepo.incrementUsage(input.apiKey.id);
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
            ok: true,
            errorMessage: null,
          });

          const headers = new Headers(res.headers);
          headers.set("X-ZeroPool-Provider", candidate.provider.id);
          headers.set("X-ZeroPool-Model", candidate.model);
          headers.set("X-ZeroPool-Attempts", String(i + 1));
          headers.set("X-ZeroPool-Latency-Ms", String(latencyMs));
          return new Response(res.body, { status: res.status, headers });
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
}
