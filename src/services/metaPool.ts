import type Database from "better-sqlite3";
import { createHash } from "node:crypto";
import type { MetaEndpointRecord } from "../types.js";
import { fetchWithTimeout } from "../adapters/multimodalHelpers.js";

const USER_AGENT = "ZeroPool-MetaPool/3.0 (+https://github.com/NetherMite-Dev/ZeroPool)";

const FEEDS = {
  marcelscruz: "https://raw.githubusercontent.com/marcelscruz/public-apis/main/db/resources.json",
  freepublicapis: "https://www.freepublicapis.com/api/apis?limit=1000",
  searxSpace: "https://searx.space/data/instances.json",
  aiHordeImage: "https://aihorde.net/api/v2/status/models?type=image",
  aiHordeText: "https://aihorde.net/api/v2/status/models?type=text",
};

function makeEndpointId(sourceFeed: string, url: string): string {
  const hash = createHash("sha256").update(`${sourceFeed}:${url}`).digest("hex").slice(0, 12);
  return `${sourceFeed.replace(/[^a-z0-9]/gi, "").slice(0, 10).toLowerCase()}-${hash}`;
}

function normalizeUrl(raw: string): string | null {
  try {
    const u = new URL(raw.trim());
    if (u.protocol !== "https:" && u.protocol !== "http:") return null;
    return u.toString().replace(/\/+$/, "");
  } catch {
    return null;
  }
}

export function isSafePublicUrl(raw: string): boolean {
  try {
    const u = new URL(raw);
    if (u.protocol !== "https:" && u.protocol !== "http:") return false;
    const host = u.hostname.toLowerCase();
    if (
      host === "localhost" ||
      host === "127.0.0.1" ||
      host === "::1" ||
      host === "0.0.0.0" ||
      host.endsWith(".local") ||
      host.endsWith(".internal") ||
      /^10\./.test(host) ||
      /^192\.168\./.test(host) ||
      /^172\.(1[6-9]|2\d|3[01])\./.test(host) ||
      /^169\.254\./.test(host)
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

export class MetaPoolService {
  constructor(private readonly db: Database.Database) {}

  private upsertMany(items: MetaEndpointRecord[]): number {
    const stmt = this.db.prepare(`
      INSERT INTO meta_endpoints (
        id, name, description, category, url, source_feed, protocol, health_score, auth_drift, cors, last_synced_at, last_probed_at
      ) VALUES (
        @id, @name, @description, @category, @url, @sourceFeed, @protocol, @healthScore, @authDrift, @cors, @lastSyncedAt, @lastProbedAt
      )
      ON CONFLICT(url) DO UPDATE SET
        name = excluded.name,
        description = excluded.description,
        category = excluded.category,
        health_score = CASE WHEN meta_endpoints.auth_drift = 1 THEN 0 ELSE excluded.health_score END,
        last_synced_at = excluded.last_synced_at
    `);
    const tx = this.db.transaction((rows: MetaEndpointRecord[]) => {
      for (const r of rows) {
        stmt.run({ ...r, authDrift: r.authDrift ? 1 : 0 });
      }
    });
    tx(items);
    return items.length;
  }

  async syncAllFeeds(): Promise<{
    totalStored: number;
    bySource: Record<string, { fetched: number; error?: string }>;
  }> {
    const now = new Date().toISOString();
    const bySource: Record<string, { fetched: number; error?: string }> = {};

    const tasks = [
      this.syncMarcelscruz(now).then((n) => (bySource["marcelscruz-public-apis"] = { fetched: n }))
        .catch((e) => (bySource["marcelscruz-public-apis"] = { fetched: 0, error: String(e?.message || e) })),
      this.syncFreePublicApis(now).then((n) => (bySource["freepublicapis"] = { fetched: n }))
        .catch((e) => (bySource["freepublicapis"] = { fetched: 0, error: String(e?.message || e) })),
      this.syncSearxSpace(now).then((n) => (bySource["searx-space"] = { fetched: n }))
        .catch((e) => (bySource["searx-space"] = { fetched: 0, error: String(e?.message || e) })),
      this.syncAiHordeModels(now).then((n) => (bySource["ai-horde-models"] = { fetched: n }))
        .catch((e) => (bySource["ai-horde-models"] = { fetched: 0, error: String(e?.message || e) })),
    ];

    await Promise.allSettled(tasks);
    return { totalStored: this.count(), bySource };
  }

  private async syncMarcelscruz(now: string): Promise<number> {
    const res = await fetchWithTimeout(FEEDS.marcelscruz, { headers: { "User-Agent": USER_AGENT } }, 15_000);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = (await res.json()) as {
      entries?: Array<{
        API?: string;
        Description?: string;
        Auth?: string;
        Cors?: string;
        Link?: string;
        Category?: string;
      }>;
    };
    const items: MetaEndpointRecord[] = [];
    for (const e of data.entries || []) {
      if ((e.Auth || "").trim() !== "") continue;
      const url = normalizeUrl(e.Link || "");
      if (!url || !isSafePublicUrl(url)) continue;
      items.push({
        id: makeEndpointId("marcel", url),
        name: (e.API || "Public API").slice(0, 80),
        description: (e.Description || "").slice(0, 240),
        category: e.Category || "General",
        url,
        sourceFeed: "marcelscruz-public-apis",
        protocol: "rest-json",
        healthScore: 80,
        authDrift: false,
        cors: e.Cors || "unknown",
        lastSyncedAt: now,
        lastProbedAt: null,
      });
    }
    return this.upsertMany(items);
  }

  private async syncFreePublicApis(now: string): Promise<number> {
    const res = await fetchWithTimeout(FEEDS.freepublicapis, { headers: { "User-Agent": USER_AGENT } }, 15_000);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const list = (await res.json()) as Array<{
      id?: number;
      title?: string;
      description?: string;
      endpoint?: string;
      health?: number;
      category?: string;
    }>;
    const items: MetaEndpointRecord[] = [];
    for (const e of Array.isArray(list) ? list : []) {
      const url = normalizeUrl(e.endpoint || "");
      if (!url || !isSafePublicUrl(url)) continue;
      items.push({
        id: makeEndpointId("fpa", url),
        name: (e.title || "Free Public API").slice(0, 80),
        description: (e.description || "").slice(0, 240),
        category: e.category || "Public API",
        url,
        sourceFeed: "freepublicapis",
        protocol: "rest-json",
        healthScore: typeof e.health === "number" ? Math.max(0, Math.min(100, e.health)) : 75,
        authDrift: false,
        cors: "unknown",
        lastSyncedAt: now,
        lastProbedAt: null,
      });
    }
    return this.upsertMany(items);
  }

  private async syncSearxSpace(now: string): Promise<number> {
    const res = await fetchWithTimeout(FEEDS.searxSpace, { headers: { "User-Agent": USER_AGENT } }, 15_000);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = (await res.json()) as {
      instances?: Record<string, { network_type?: string; http?: { status_code?: number }; uptime?: { uptimeDay?: number } }>;
    };
    const items: MetaEndpointRecord[] = [];
    for (const [rawUrl, meta] of Object.entries(data.instances || {})) {
      if (meta.network_type && meta.network_type !== "normal") continue;
      if (meta.http?.status_code && meta.http.status_code !== 200) continue;
      const url = normalizeUrl(rawUrl);
      if (!url || !isSafePublicUrl(url)) continue;
      items.push({
        id: makeEndpointId("searx", url),
        name: `SearXNG (${new URL(url).hostname})`,
        description: "Public SearXNG metasearch instance (probe /search?format=json).",
        category: "Web Search",
        url,
        sourceFeed: "searx-space",
        protocol: "searxng",
        healthScore: Math.round(meta.uptime?.uptimeDay ?? 85),
        authDrift: false,
        cors: "unknown",
        lastSyncedAt: now,
        lastProbedAt: null,
      });
    }
    return this.upsertMany(items);
  }

  private async syncAiHordeModels(now: string): Promise<number> {
    const items: MetaEndpointRecord[] = [];
    for (const [kind, feedUrl] of [
      ["image", FEEDS.aiHordeImage],
      ["text", FEEDS.aiHordeText],
    ] as const) {
      const res = await fetchWithTimeout(feedUrl, { headers: { "User-Agent": USER_AGENT } }, 15_000);
      if (!res.ok) continue;
      const models = (await res.json()) as Array<{ name?: string; count?: number; queued?: number }>;
      for (const m of Array.isArray(models) ? models : []) {
        if (!m.name || (m.count ?? 0) < 1) continue;
        const url = `https://aihorde.net/api/v2/status/models#${kind}/${encodeURIComponent(m.name)}`;
        items.push({
          id: makeEndpointId(`horde${kind}`, m.name),
          name: `AI Horde ${kind.toUpperCase()}: ${m.name}`.slice(0, 80),
          description: `${m.count} active volunteer worker(s), ${m.queued ?? 0} queued. Keyless via 0000000000.`,
          category: kind === "image" ? "AI Image Models" : "AI Text Models",
          url,
          sourceFeed: "ai-horde-models",
          protocol: "ai-horde",
          healthScore: Math.min(100, 70 + (m.count ?? 1) * 5),
          authDrift: false,
          cors: "yes",
          lastSyncedAt: now,
          lastProbedAt: now,
        });
      }
    }
    return this.upsertMany(items);
  }

  count(): number {
    const row = this.db.prepare("SELECT COUNT(*) as c FROM meta_endpoints").get() as { c: number };
    return row?.c ?? 0;
  }

  stats(): {
    total: number;
    healthy: number;
    authDrifted: number;
    bySource: Record<string, number>;
    categories: string[];
  } {
    const total = this.count();
    const healthy = (this.db.prepare("SELECT COUNT(*) as c FROM meta_endpoints WHERE auth_drift = 0 AND health_score >= 50").get() as { c: number }).c;
    const authDrifted = (this.db.prepare("SELECT COUNT(*) as c FROM meta_endpoints WHERE auth_drift = 1").get() as { c: number }).c;
    const srcRows = this.db.prepare("SELECT source_feed, COUNT(*) as c FROM meta_endpoints GROUP BY source_feed").all() as Array<{ source_feed: string; c: number }>;
    const catRows = this.db.prepare("SELECT DISTINCT category FROM meta_endpoints ORDER BY category ASC").all() as Array<{ category: string }>;
    const bySource: Record<string, number> = {};
    for (const r of srcRows) bySource[r.source_feed] = r.c;
    return {
      total,
      healthy,
      authDrifted,
      bySource,
      categories: catRows.map((c) => c.category),
    };
  }

  search(params: { q?: string; category?: string; source?: string; limit?: number; offset?: number }): MetaEndpointRecord[] {
    const where: string[] = ["auth_drift = 0"];
    const args: unknown[] = [];
    if (params.q && params.q.trim()) {
      where.push("(LOWER(name) LIKE ? OR LOWER(description) LIKE ? OR LOWER(url) LIKE ?)");
      const like = `%${params.q.trim().toLowerCase()}%`;
      args.push(like, like, like);
    }
    if (params.category) {
      where.push("category = ?");
      args.push(params.category);
    }
    if (params.source) {
      where.push("source_feed = ?");
      args.push(params.source);
    }
    const limit = Math.min(Math.max(params.limit ?? 50, 1), 200);
    const offset = Math.max(params.offset ?? 0, 0);
    const rows = this.db
      .prepare(
        `SELECT * FROM meta_endpoints WHERE ${where.join(" AND ")} ORDER BY health_score DESC, name ASC LIMIT ? OFFSET ?`
      )
      .all(...args, limit, offset) as Array<Record<string, unknown>>;

    return rows.map((r) => ({
      id: String(r.id),
      name: String(r.name),
      description: String(r.description),
      category: String(r.category),
      url: String(r.url),
      sourceFeed: String(r.source_feed),
      protocol: r.protocol as MetaEndpointRecord["protocol"],
      healthScore: Number(r.health_score),
      authDrift: Boolean(r.auth_drift),
      cors: String(r.cors),
      lastSyncedAt: String(r.last_synced_at),
      lastProbedAt: r.last_probed_at ? String(r.last_probed_at) : null,
    }));
  }

  getById(id: string): MetaEndpointRecord | null {
    const r = this.db.prepare("SELECT * FROM meta_endpoints WHERE id = ?").get(id) as Record<string, unknown> | undefined;
    if (!r) return null;
    return {
      id: String(r.id),
      name: String(r.name),
      description: String(r.description),
      category: String(r.category),
      url: String(r.url),
      sourceFeed: String(r.source_feed),
      protocol: r.protocol as MetaEndpointRecord["protocol"],
      healthScore: Number(r.health_score),
      authDrift: Boolean(r.auth_drift),
      cors: String(r.cors),
      lastSyncedAt: String(r.last_synced_at),
      lastProbedAt: r.last_probed_at ? String(r.last_probed_at) : null,
    };
  }

  recordProbeOutcome(id: string, statusCode: number): void {
    const isAuthDrift = statusCode === 401 || statusCode === 403;
    const score = isAuthDrift ? 0 : statusCode >= 200 && statusCode < 300 ? 95 : 35;
    this.db
      .prepare(
        "UPDATE meta_endpoints SET health_score = ?, auth_drift = ?, last_probed_at = ? WHERE id = ?"
      )
      .run(score, isAuthDrift ? 1 : 0, new Date().toISOString(), id);
  }
}
