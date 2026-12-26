import type { AppConfig } from "../config.js";
import type { RegistryManager } from "../registry/registryManager.js";
import type { ProviderStateRepo } from "../db/providerStateRepo.js";
import { fetchWithTimeout } from "../adapters/multimodalHelpers.js";

export class HealthProber {
  private timer: NodeJS.Timeout | null = null;
  private running = false;

  constructor(
    private readonly config: AppConfig,
    private readonly registry: RegistryManager,
    private readonly stateRepo: ProviderStateRepo
  ) {}

  start(): void {
    if (!this.config.healthProbeEnabled || this.timer) return;
    setTimeout(() => void this.probeAll(), 3000);
    this.timer = setInterval(() => void this.probeAll(), this.config.healthProbeIntervalMs);
  }

  stop(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  async probeAll(): Promise<void> {
    if (this.running) return;
    this.running = true;
    try {
      const providers = this.registry.getDocument().providers;
      const tasks = providers.map(async (p) => {
        const state = this.stateRepo.ensure(p.id);
        if (!state.enabled) return;
        if (p.authType === "local-no-key" && !this.config.allowLocalProviders) return;
        if (p.authType === "byok-optional") {
          const envKey = p.envKeyName ? process.env[p.envKeyName] : undefined;
          if (!state.hasByokKey && !envKey) return;
        }

        const base = (state.customBaseUrl || p.baseUrl).replace(/\/+$/, "");
        const checkUrl = `${base}${p.healthCheckPath || "/"}`;
        const byok =
          this.stateRepo.getByokKey(p.id) ||
          (p.envKeyName ? process.env[p.envKeyName] ?? null : null);
        const token = byok || p.placeholderKey;
        const started = Date.now();
        try {
          const res = await fetchWithTimeout(
            checkUrl,
            {
              method: "GET",
              headers: {
                "User-Agent": "ZeroPool-HealthProbe/1.0",
                ...(token ? { Authorization: `Bearer ${token}` } : {}),
              },
            },
            8000
          );
          const latencyMs = Date.now() - started;
          const ok = res.ok || res.status === 429;
          this.stateRepo.recordOutcome(p.id, {
            ok,
            latencyMs,
            httpStatus: res.status,
            error: ok ? null : `HTTP ${res.status}`,
            isProbe: true,
            circuitThreshold: this.config.circuitBreakerThreshold,
            circuitCooldownMs: this.config.circuitBreakerCooldownMs,
          });
        } catch (err) {
          this.stateRepo.recordOutcome(p.id, {
            ok: false,
            latencyMs: Date.now() - started,
            httpStatus: 0,
            error: String((err as Error)?.message ?? err),
            isProbe: true,
            circuitThreshold: this.config.circuitBreakerThreshold,
            circuitCooldownMs: this.config.circuitBreakerCooldownMs,
          });
        }
      });
      await Promise.allSettled(tasks);
    } finally {
      this.running = false;
    }
  }
}
