import type Database from "better-sqlite3";
import type { ProviderRuntimeState } from "../types.js";
import { decryptSecret, encryptSecret } from "../utils/crypto.js";

interface StateRow {
  provider_id: string;
  enabled: number;
  health_score: number;
  ewma_latency_ms: number;
  consecutive_failures: number;
  circuit_open_until: number;
  last_checked_at: number;
  last_http_status: number;
  last_error: string | null;
  total_requests: number;
  total_failures: number;
  byok_encrypted: string | null;
  custom_base_url: string | null;
}

function mapState(row: StateRow): ProviderRuntimeState {
  return {
    providerId: row.provider_id,
    enabled: row.enabled === 1,
    healthScore: Math.round(row.health_score * 10) / 10,
    ewmaLatencyMs: Math.round(row.ewma_latency_ms),
    consecutiveFailures: row.consecutive_failures,
    circuitOpenUntil: row.circuit_open_until,
    lastCheckedAt: row.last_checked_at,
    lastHttpStatus: row.last_http_status,
    lastError: row.last_error,
    totalRequests: row.total_requests,
    totalFailures: row.total_failures,
    hasByokKey: Boolean(row.byok_encrypted),
    customBaseUrl: row.custom_base_url,
  };
}

export class ProviderStateRepo {
  constructor(
    private readonly db: Database.Database,
    private readonly encryptionSecret: string
  ) {}

  ensure(providerId: string, defaultEnabled = true): ProviderRuntimeState {
    const existing = this.db
      .prepare("SELECT * FROM provider_state WHERE provider_id = ?")
      .get(providerId) as StateRow | undefined;
    if (existing) return mapState(existing);

    this.db
      .prepare(
        `INSERT INTO provider_state (provider_id, enabled, health_score, ewma_latency_ms)
         VALUES (?, ?, 80, 800)`
      )
      .run(providerId, defaultEnabled ? 1 : 0);

    const created = this.db
      .prepare("SELECT * FROM provider_state WHERE provider_id = ?")
      .get(providerId) as StateRow;
    return mapState(created);
  }

  getAll(): Map<string, ProviderRuntimeState> {
    const rows = this.db.prepare("SELECT * FROM provider_state").all() as StateRow[];
    const map = new Map<string, ProviderRuntimeState>();
    for (const row of rows) map.set(row.provider_id, mapState(row));
    return map;
  }

  setEnabled(providerId: string, enabled: boolean): void {
    this.ensure(providerId);
    this.db
      .prepare("UPDATE provider_state SET enabled = ? WHERE provider_id = ?")
      .run(enabled ? 1 : 0, providerId);
  }

  setCustomBaseUrl(providerId: string, baseUrl: string | null): void {
    this.ensure(providerId);
    this.db
      .prepare("UPDATE provider_state SET custom_base_url = ? WHERE provider_id = ?")
      .run(baseUrl ? baseUrl.trim().replace(/\/$/, "") : null, providerId);
  }

  setByokKey(providerId: string, rawKey: string | null): void {
    this.ensure(providerId);
    const encrypted = rawKey && rawKey.trim() ? encryptSecret(rawKey.trim(), this.encryptionSecret) : null;
    this.db
      .prepare("UPDATE provider_state SET byok_encrypted = ? WHERE provider_id = ?")
      .run(encrypted, providerId);
  }

  getByokKey(providerId: string): string | null {
    const row = this.db
      .prepare("SELECT byok_encrypted FROM provider_state WHERE provider_id = ?")
      .get(providerId) as { byok_encrypted: string | null } | undefined;
    if (!row?.byok_encrypted) return null;
    try {
      return decryptSecret(row.byok_encrypted, this.encryptionSecret);
    } catch {
      return null;
    }
  }

  recordOutcome(
    providerId: string,
    outcome: {
      ok: boolean;
      latencyMs: number;
      httpStatus: number;
      error?: string | null;
      isProbe?: boolean;
      circuitThreshold: number;
      circuitCooldownMs: number;
    }
  ): void {
    const current = this.ensure(providerId);
    const now = Date.now();
    const alpha = 0.25;
    const ewma =
      current.lastCheckedAt === 0
        ? Math.max(50, outcome.latencyMs)
        : current.ewmaLatencyMs * (1 - alpha) + Math.max(50, outcome.latencyMs) * alpha;

    const healthDelta = outcome.ok ? 8 : -20;
    const nextHealth = Math.max(0, Math.min(100, current.healthScore + healthDelta));
    const nextFailures = outcome.ok ? 0 : current.consecutiveFailures + 1;
    const circuitOpenUntil =
      !outcome.ok && nextFailures >= outcome.circuitThreshold
        ? now + outcome.circuitCooldownMs
        : outcome.ok
        ? 0
        : current.circuitOpenUntil;

    const reqInc = outcome.isProbe ? 0 : 1;
    const failInc = !outcome.isProbe && !outcome.ok ? 1 : 0;

    this.db
      .prepare(
        `UPDATE provider_state
         SET health_score = ?, ewma_latency_ms = ?, consecutive_failures = ?,
             circuit_open_until = ?, last_checked_at = ?, last_http_status = ?,
             last_error = ?, total_requests = total_requests + ?, total_failures = total_failures + ?
         WHERE provider_id = ?`
      )
      .run(
        nextHealth,
        ewma,
        nextFailures,
        circuitOpenUntil,
        now,
        outcome.httpStatus,
        outcome.ok ? null : outcome.error ?? `HTTP ${outcome.httpStatus}`,
        reqInc,
        failInc,
        providerId
      );
  }
}
