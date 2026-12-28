import { serve } from "@hono/node-server";
import { Hono } from "hono";
import { cors } from "hono/cors";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { loadConfig } from "./config.js";
import { openDatabase } from "./db/database.js";
import { KeyRepo } from "./db/keyRepo.js";
import { LogRepo } from "./db/logRepo.js";
import { ProviderStateRepo } from "./db/providerStateRepo.js";
import { CustomProviderRepo } from "./db/customProviderRepo.js";
import { RegistryManager } from "./registry/registryManager.js";
import { HealthProber } from "./services/healthProber.js";
import { ResponseCache } from "./services/cache.js";
import { GatewayService } from "./services/gateway.js";
import { MetaPoolService } from "./services/metaPool.js";
import { createHealthRoutes } from "./routes/health.js";
import { createV1Routes } from "./routes/v1.js";
import { createAdminRoutes } from "./routes/admin.js";

const config = loadConfig();
const db = openDatabase(config.dbPath);

const keyRepo = new KeyRepo(db);
const logRepo = new LogRepo(db);
const stateRepo = new ProviderStateRepo(db, config.encryptionSecret);
const customRepo = new CustomProviderRepo(db);
const cache = new ResponseCache(500);
const metaPool = new MetaPoolService(db);
const registry = new RegistryManager(
  config.registryPath,
  config.registryRemoteUrl,
  config.allowLocalProviders,
  stateRepo,
  customRepo
);
const prober = new HealthProber(config, registry, stateRepo);
const gateway = new GatewayService(config, registry, stateRepo, logRepo, keyRepo, cache);

const app = new Hono();

app.use(
  "*",
  cors({
    origin: config.corsOrigins.includes("*") ? "*" : config.corsOrigins,
    allowMethods: ["GET", "POST", "PATCH", "DELETE", "OPTIONS"],
    allowHeaders: [
      "Content-Type",
      "Authorization",
      "X-API-Key",
      "X-Admin-Token",
      "X-ZeroPool-Race",
      "X-ZeroPool-Cache",
      "anthropic-version",
    ],
  })
);

app.route("/", createHealthRoutes({ registry, stateRepo, logRepo }));
app.route("/v1", createV1Routes({ keyRepo, registry, stateRepo, gateway, metaPool }));
app.route(
  "/api/admin",
  createAdminRoutes({
    adminToken: config.adminToken,
    keyRepo,
    logRepo,
    stateRepo,
    registry,
    prober,
    gateway,
    cache,
    metaPool,
  })
);

const dashboardHtml = readFileSync(resolve(process.cwd(), "public/index.html"), "utf8");
app.get("/", (c) => c.html(dashboardHtml));

if (config.adminToken === "change-me-in-production") {
  console.warn("[ZeroPool] WARNING: Using default ADMIN_TOKEN. Set a strong value in .env.");
}

const syncTimer = config.registryAutoSync
  ? setInterval(() => void registry.syncFromRemote(), config.registrySyncIntervalMs)
  : null;

prober.start();

const server = serve(
  { fetch: app.fetch, port: config.port, hostname: config.host },
  (info) => {
    const sync = registry.getSyncStatus();
    const meta = metaPool.stats();
    console.log(
      `[ZeroPool v3.0] Listening on http://${info.address}:${info.port} | Registry v${sync.version} (${sync.keylessCount} keyless · ${sync.localCount} local · ${sync.byokCount} BYOK · ${sync.customCount} custom) | Meta-Pool: ${meta.total} endpoints`
    );
  }
);

function shutdown() {
  console.log("[ZeroPool] Shutting down...");
  prober.stop();
  if (syncTimer) clearInterval(syncTimer);
  server.close(() => {
    db.close();
    process.exit(0);
  });
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
