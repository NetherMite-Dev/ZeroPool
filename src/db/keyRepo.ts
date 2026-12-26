import type Database from "better-sqlite3";
import { randomUUID } from "node:crypto";
import type { ApiKeyRecord, Modality } from "../types.js";
import { generateApiKey, hashToken } from "../utils/crypto.js";

interface ApiKeyRow {
  id: string;
  name: string;
  prefix: string;
  key_hash: string;
  scopes_json: string;
  rpm_limit: number;
  rpd_limit: number;
  monthly_quota: number;
  used_requests: number;
  enabled: number;
  expires_at: string | null;
  created_at: string;
  last_used_at: string | null;
}

function mapRow(row: ApiKeyRow): ApiKeyRecord {
  return {
    id: row.id,
    name: row.name,
    prefix: row.prefix,
    keyHash: row.key_hash,
    scopes: JSON.parse(row.scopes_json) as Modality[],
    rpmLimit: row.rpm_limit,
    rpdLimit: row.rpd_limit,
    monthlyQuota: row.monthly_quota,
    usedRequests: row.used_requests,
    enabled: row.enabled === 1,
    expiresAt: row.expires_at,
    createdAt: row.created_at,
    lastUsedAt: row.last_used_at,
  };
}

export class KeyRepo {
  constructor(private readonly db: Database.Database) {}

  create(input: {
    name: string;
    scopes: Modality[];
    rpmLimit?: number;
    rpdLimit?: number;
    monthlyQuota?: number;
    expiresAt?: string | null;
  }): { record: ApiKeyRecord; rawKey: string } {
    const id = randomUUID();
    const { rawKey, prefix, keyHash } = generateApiKey();
    const createdAt = new Date().toISOString();

    this.db
      .prepare(
        `INSERT INTO api_keys
         (id, name, prefix, key_hash, scopes_json, rpm_limit, rpd_limit, monthly_quota, used_requests, enabled, expires_at, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, 1, ?, ?)`
      )
      .run(
        id,
        input.name.trim(),
        prefix,
        keyHash,
        JSON.stringify(input.scopes),
        input.rpmLimit ?? 60,
        input.rpdLimit ?? 2000,
        input.monthlyQuota ?? 50000,
        input.expiresAt ?? null,
        createdAt
      );

    const row = this.db.prepare("SELECT * FROM api_keys WHERE id = ?").get(id) as ApiKeyRow;
    return { record: mapRow(row), rawKey };
  }

  list(): ApiKeyRecord[] {
    const rows = this.db
      .prepare("SELECT * FROM api_keys ORDER BY created_at DESC")
      .all() as ApiKeyRow[];
    return rows.map(mapRow);
  }

  findByRawKey(rawKey: string): ApiKeyRecord | null {
    const keyHash = hashToken(rawKey);
    const row = this.db
      .prepare("SELECT * FROM api_keys WHERE key_hash = ?")
      .get(keyHash) as ApiKeyRow | undefined;
    return row ? mapRow(row) : null;
  }

  incrementUsage(id: string): void {
    this.db
      .prepare(
        "UPDATE api_keys SET used_requests = used_requests + 1, last_used_at = ? WHERE id = ?"
      )
      .run(new Date().toISOString(), id);
  }

  update(
    id: string,
    patch: {
      name?: string;
      scopes?: Modality[];
      rpmLimit?: number;
      rpdLimit?: number;
      monthlyQuota?: number;
      enabled?: boolean;
      expiresAt?: string | null;
    }
  ): ApiKeyRecord | null {
    const existing = this.db
      .prepare("SELECT * FROM api_keys WHERE id = ?")
      .get(id) as ApiKeyRow | undefined;
    if (!existing) return null;

    this.db
      .prepare(
        `UPDATE api_keys
         SET name = ?, scopes_json = ?, rpm_limit = ?, rpd_limit = ?, monthly_quota = ?, enabled = ?, expires_at = ?
         WHERE id = ?`
      )
      .run(
        patch.name ?? existing.name,
        patch.scopes ? JSON.stringify(patch.scopes) : existing.scopes_json,
        patch.rpmLimit ?? existing.rpm_limit,
        patch.rpdLimit ?? existing.rpd_limit,
        patch.monthlyQuota ?? existing.monthly_quota,
        patch.enabled !== undefined ? (patch.enabled ? 1 : 0) : existing.enabled,
        patch.expiresAt !== undefined ? patch.expiresAt : existing.expires_at,
        id
      );

    const updated = this.db.prepare("SELECT * FROM api_keys WHERE id = ?").get(id) as ApiKeyRow;
    return mapRow(updated);
  }

  delete(id: string): boolean {
    const res = this.db.prepare("DELETE FROM api_keys WHERE id = ?").run(id);
    return res.changes > 0;
  }
}
