import Database from "better-sqlite3";

export function openDatabase(dbPath: string): Database.Database {
  const db = new Database(dbPath);
  db.pragma("journal_mode = WAL");
  db.pragma("foreign_keys = ON");
  db.pragma("busy_timeout = 5000");

  db.exec(`
    CREATE TABLE IF NOT EXISTS api_keys (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      prefix TEXT NOT NULL,
      key_hash TEXT NOT NULL UNIQUE,
      scopes_json TEXT NOT NULL,
      rpm_limit INTEGER NOT NULL DEFAULT 60,
      rpd_limit INTEGER NOT NULL DEFAULT 2000,
      monthly_quota INTEGER NOT NULL DEFAULT 50000,
      used_requests INTEGER NOT NULL DEFAULT 0,
      enabled INTEGER NOT NULL DEFAULT 1,
      expires_at TEXT,
      created_at TEXT NOT NULL,
      last_used_at TEXT
    );

    CREATE TABLE IF NOT EXISTS provider_state (
      provider_id TEXT PRIMARY KEY,
      enabled INTEGER NOT NULL DEFAULT 1,
      health_score REAL NOT NULL DEFAULT 80,
      ewma_latency_ms REAL NOT NULL DEFAULT 800,
      consecutive_failures INTEGER NOT NULL DEFAULT 0,
      circuit_open_until INTEGER NOT NULL DEFAULT 0,
      last_checked_at INTEGER NOT NULL DEFAULT 0,
      last_http_status INTEGER NOT NULL DEFAULT 0,
      last_error TEXT,
      total_requests INTEGER NOT NULL DEFAULT 0,
      total_failures INTEGER NOT NULL DEFAULT 0,
      byok_encrypted TEXT,
      custom_base_url TEXT
    );

    CREATE TABLE IF NOT EXISTS custom_providers (
      id TEXT PRIMARY KEY,
      entry_json TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS meta_endpoints (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      category TEXT NOT NULL DEFAULT 'General',
      url TEXT NOT NULL UNIQUE,
      source_feed TEXT NOT NULL,
      protocol TEXT NOT NULL DEFAULT 'rest-json',
      health_score REAL NOT NULL DEFAULT 80,
      auth_drift INTEGER NOT NULL DEFAULT 0,
      cors TEXT NOT NULL DEFAULT 'unknown',
      last_synced_at TEXT NOT NULL,
      last_probed_at TEXT
    );

    CREATE TABLE IF NOT EXISTS request_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      api_key_id TEXT,
      api_key_name TEXT,
      modality TEXT NOT NULL,
      requested_model TEXT NOT NULL,
      provider_id TEXT NOT NULL,
      resolved_model TEXT NOT NULL,
      status_code INTEGER NOT NULL,
      latency_ms INTEGER NOT NULL,
      attempts INTEGER NOT NULL DEFAULT 1,
      ok INTEGER NOT NULL DEFAULT 1,
      error_message TEXT,
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_logs_created_at ON request_logs (created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_logs_provider_id ON request_logs (provider_id);
    CREATE INDEX IF NOT EXISTS idx_logs_api_key_id ON request_logs (api_key_id);
    CREATE INDEX IF NOT EXISTS idx_meta_category ON meta_endpoints (category);
    CREATE INDEX IF NOT EXISTS idx_meta_source ON meta_endpoints (source_feed);
  `);

  return db;
}
