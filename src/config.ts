import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { resolve } from "node:path";

export interface AppConfig {
  port: number;
  host: string;
  dataDir: string;
  dbPath: string;
  adminToken: string;
  encryptionSecret: string;
  registryPath: string;
  registryRemoteUrl: string;
  registryAutoSync: boolean;
  registrySyncIntervalMs: number;
  healthProbeEnabled: boolean;
  healthProbeIntervalMs: number;
  requestTimeoutMs: number;
  circuitBreakerThreshold: number;
  circuitBreakerCooldownMs: number;
  allowLocalProviders: boolean;
  corsOrigins: string[];
}

function parseBool(value: string | undefined, fallback: boolean): boolean {
  if (value === undefined) return fallback;
  return ["1", "true", "yes", "on"].includes(value.toLowerCase());
}

function parseIntEnv(value: string | undefined, fallback: number): number {
  const n = Number.parseInt(value ?? "", 10);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

function resolveOrCreateSecret(dataDir: string, envValue: string | undefined): string {
  if (envValue && envValue.length >= 16) return envValue;
  const secretFile = resolve(dataDir, ".secret");
  if (existsSync(secretFile)) {
    const existing = readFileSync(secretFile, "utf8").trim();
    if (existing.length >= 32) return existing;
  }
  const generated = randomBytes(32).toString("hex");
  writeFileSync(secretFile, generated, { mode: 0o600 });
  return generated;
}

export function loadConfig(): AppConfig {
  const dataDir = resolve(process.cwd(), process.env.DATA_DIR || "./data");
  if (!existsSync(dataDir)) {
    mkdirSync(dataDir, { recursive: true });
  }

  const corsRaw = (process.env.CORS_ORIGINS || "*").trim();
  const corsOrigins = corsRaw === "*" ? ["*"] : corsRaw.split(",").map((s) => s.trim()).filter(Boolean);

  return {
    port: parseIntEnv(process.env.PORT, 8787),
    host: process.env.HOST || "0.0.0.0",
    dataDir,
    dbPath: resolve(dataDir, "zeropool.db"),
    adminToken: process.env.ADMIN_TOKEN || "change-me-in-production",
    encryptionSecret: resolveOrCreateSecret(dataDir, process.env.ENCRYPTION_SECRET),
    registryPath: resolve(process.cwd(), process.env.REGISTRY_PATH || "./registry/providers.json"),
    registryRemoteUrl:
      process.env.REGISTRY_REMOTE_URL ||
      "https://raw.githubusercontent.com/NetherMite-Dev/ZeroPool/main/registry/providers.json",
    registryAutoSync: parseBool(process.env.REGISTRY_AUTO_SYNC, true),
    registrySyncIntervalMs: parseIntEnv(process.env.REGISTRY_SYNC_INTERVAL_MS, 6 * 60 * 60 * 1000),
    healthProbeEnabled: parseBool(process.env.HEALTH_PROBE_ENABLED, true),
    healthProbeIntervalMs: parseIntEnv(process.env.HEALTH_PROBE_INTERVAL_MS, 5 * 60 * 1000),
    requestTimeoutMs: parseIntEnv(process.env.REQUEST_TIMEOUT_MS, 45_000),
    circuitBreakerThreshold: parseIntEnv(process.env.CIRCUIT_BREAKER_THRESHOLD, 3),
    circuitBreakerCooldownMs: parseIntEnv(process.env.CIRCUIT_BREAKER_COOLDOWN_MS, 2 * 60 * 1000),
    allowLocalProviders: parseBool(process.env.ALLOW_LOCAL_PROVIDERS, false),
    corsOrigins,
  };
}
