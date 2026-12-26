import type { MiddlewareHandler } from "hono";
import type { KeyRepo } from "../db/keyRepo.js";
import type { ApiKeyRecord, Modality } from "../types.js";

interface WindowBucket {
  minuteHits: number[];
  dayKey: string;
  dayCount: number;
}

const rateBuckets = new Map<string, WindowBucket>();

function extractBearer(authHeader: string | undefined): string | null {
  if (!authHeader) return null;
  const parts = authHeader.trim().split(/\s+/);
  if (parts.length === 2 && parts[0]?.toLowerCase() === "bearer") {
    return parts[1] ?? null;
  }
  return null;
}

function checkRateLimit(record: ApiKeyRecord): { ok: boolean; reason?: string; retryAfter?: number } {
  const now = Date.now();
  const dayKey = new Date(now).toISOString().slice(0, 10);
  let bucket = rateBuckets.get(record.id);
  if (!bucket) {
    bucket = { minuteHits: [], dayKey, dayCount: 0 };
    rateBuckets.set(record.id, bucket);
  }
  if (bucket.dayKey !== dayKey) {
    bucket.dayKey = dayKey;
    bucket.dayCount = 0;
  }
  bucket.minuteHits = bucket.minuteHits.filter((t) => now - t < 60_000);

  if (bucket.minuteHits.length >= record.rpmLimit) {
    const oldest = bucket.minuteHits[0] ?? now;
    const retryAfter = Math.max(1, Math.ceil((60_000 - (now - oldest)) / 1000));
    return { ok: false, reason: `RPM limit exceeded (${record.rpmLimit}/min).`, retryAfter };
  }
  if (bucket.dayCount >= record.rpdLimit) {
    return { ok: false, reason: `Daily request limit exceeded (${record.rpdLimit}/day).` };
  }

  bucket.minuteHits.push(now);
  bucket.dayCount += 1;
  return { ok: true };
}

export function createApiKeyAuth(keyRepo: KeyRepo): MiddlewareHandler<{
  Variables: { apiKey: ApiKeyRecord };
}> {
  return async (c, next) => {
    const rawKey =
      extractBearer(c.req.header("authorization")) || c.req.header("x-api-key") || null;

    if (!rawKey) {
      return c.json(
        { error: { message: "Missing API key. Pass Authorization: Bearer zp_...", code: "missing_api_key" } },
        401
      );
    }

    const record = keyRepo.findByRawKey(rawKey);
    if (!record || !record.enabled) {
      return c.json(
        { error: { message: "Invalid or revoked API key.", code: "invalid_api_key" } },
        401
      );
    }

    if (record.expiresAt && Date.parse(record.expiresAt) < Date.now()) {
      return c.json(
        { error: { message: "API key has expired.", code: "expired_api_key" } },
        401
      );
    }

    if (record.monthlyQuota > 0 && record.usedRequests >= record.monthlyQuota) {
      return c.json(
        { error: { message: `API key quota exceeded (${record.monthlyQuota}).`, code: "quota_exceeded" } },
        429
      );
    }

    const rl = checkRateLimit(record);
    if (!rl.ok) {
      if (rl.retryAfter) c.header("Retry-After", String(rl.retryAfter));
      return c.json({ error: { message: rl.reason, code: "rate_limit_exceeded" } }, 429);
    }

    c.set("apiKey", record);
    await next();
  };
}

export function requireScope(modality: Modality): MiddlewareHandler<{
  Variables: { apiKey: ApiKeyRecord };
}> {
  return async (c, next) => {
    const key = c.get("apiKey");
    if (!key.scopes.includes(modality)) {
      return c.json(
        {
          error: {
            message: `This API key is not scoped for modality "${modality}".`,
            code: "insufficient_scope",
          },
        },
        403
      );
    }
    await next();
  };
}
