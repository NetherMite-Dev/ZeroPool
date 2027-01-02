import { createHash } from "node:crypto";

interface CacheItem {
  body: string;
  contentType: string;
  providerId: string;
  resolvedModel: string;
  expiresAt: number;
}

export class ResponseCache {
  private readonly store = new Map<string, CacheItem>();
  private hits = 0;
  private misses = 0;

  constructor(private readonly maxEntries = 500) {}

  makeKey(modality: string, requestedModel: string, payload: unknown): string {
    const raw = JSON.stringify({ modality, requestedModel, payload });
    return createHash("sha256").update(raw).digest("hex");
  }

  get(key: string): CacheItem | null {
    const item = this.store.get(key);
    if (!item) {
      this.misses += 1;
      return null;
    }
    if (Date.now() > item.expiresAt) {
      this.store.delete(key);
      this.misses += 1;
      return null;
    }
    // Refresh LRU order
    this.store.delete(key);
    this.store.set(key, item);
    this.hits += 1;
    return item;
  }

  set(key: string, item: Omit<CacheItem, "expiresAt">, ttlMs: number): void {
    if (!Number.isFinite(ttlMs) || ttlMs <= 0) return;
    if (this.store.has(key)) {
      this.store.delete(key);
    } else if (this.store.size >= this.maxEntries) {
      const oldestKey = this.store.keys().next().value;
      if (oldestKey) this.store.delete(oldestKey);
    }
    this.store.set(key, { ...item, expiresAt: Date.now() + ttlMs });
  }

  clear(): number {
    const count = this.store.size;
    this.store.clear();
    return count;
  }

  stats(): { entries: number; hits: number; misses: number; hitRate: number } {
    const now = Date.now();
    for (const [k, item] of this.store) {
      if (now > item.expiresAt) this.store.delete(k);
    }
    const total = this.hits + this.misses;
    return {
      entries: this.store.size,
      hits: this.hits,
      misses: this.misses,
      hitRate: total > 0 ? Math.round((this.hits / total) * 1000) / 10 : 0,
    };
  }
}
