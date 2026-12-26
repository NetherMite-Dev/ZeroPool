import type Database from "better-sqlite3";
import type { Modality, RequestLogRecord } from "../types.js";

interface LogRow {
  id: number;
  api_key_id: string | null;
  api_key_name: string | null;
  modality: Modality;
  requested_model: string;
  provider_id: string;
  resolved_model: string;
  status_code: number;
  latency_ms: number;
  attempts: number;
  ok: number;
  error_message: string | null;
  created_at: string;
}

export class LogRepo {
  constructor(private readonly db: Database.Database) {}

  insert(entry: Omit<RequestLogRecord, "id" | "createdAt">): void {
    this.db
      .prepare(
        `INSERT INTO request_logs
         (api_key_id, api_key_name, modality, requested_model, provider_id, resolved_model, status_code, latency_ms, attempts, ok, error_message, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        entry.apiKeyId,
        entry.apiKeyName,
        entry.modality,
        entry.requestedModel,
        entry.providerId,
        entry.resolvedModel,
        entry.statusCode,
        Math.round(entry.latencyMs),
        entry.attempts,
        entry.ok ? 1 : 0,
        entry.errorMessage,
        new Date().toISOString()
      );
  }

  recent(limit = 100): RequestLogRecord[] {
    const safeLimit = Math.min(Math.max(limit, 1), 500);
    const rows = this.db
      .prepare("SELECT * FROM request_logs ORDER BY id DESC LIMIT ?")
      .all(safeLimit) as LogRow[];
    return rows.map((r) => ({
      id: r.id,
      apiKeyId: r.api_key_id,
      apiKeyName: r.api_key_name,
      modality: r.modality,
      requestedModel: r.requested_model,
      providerId: r.provider_id,
      resolvedModel: r.resolved_model,
      statusCode: r.status_code,
      latencyMs: r.latency_ms,
      attempts: r.attempts,
      ok: r.ok === 1,
      errorMessage: r.error_message,
      createdAt: r.created_at,
    }));
  }

  stats(): {
    totalRequests: number;
    successRate: number;
    avgLatencyMs: number;
    last24hRequests: number;
    byModality: Array<{ modality: string; count: number }>;
  } {
    const totals = this.db
      .prepare(
        `SELECT COUNT(*) AS total,
                SUM(CASE WHEN ok = 1 THEN 1 ELSE 0 END) AS ok_count,
                COALESCE(AVG(latency_ms), 0) AS avg_latency
         FROM request_logs`
      )
      .get() as { total: number; ok_count: number | null; avg_latency: number };

    const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
    const recent = this.db
      .prepare("SELECT COUNT(*) AS cnt FROM request_logs WHERE created_at >= ?")
      .get(since) as { cnt: number };

    const byModality = this.db
      .prepare(
        "SELECT modality, COUNT(*) AS count FROM request_logs GROUP BY modality ORDER BY count DESC"
      )
      .all() as Array<{ modality: string; count: number }>;

    const okCount = totals.ok_count ?? 0;
    return {
      totalRequests: totals.total,
      successRate: totals.total > 0 ? Math.round((okCount / totals.total) * 1000) / 10 : 100,
      avgLatencyMs: Math.round(totals.avg_latency),
      last24hRequests: recent.cnt,
      byModality,
    };
  }
}
