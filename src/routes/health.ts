import { Hono } from "hono";
import type { RegistryManager } from "../registry/registryManager.js";
import type { ProviderStateRepo } from "../db/providerStateRepo.js";
import type { LogRepo } from "../db/logRepo.js";

export function createHealthRoutes(deps: {
  registry: RegistryManager;
  stateRepo: ProviderStateRepo;
  logRepo: LogRepo;
}) {
  const app = new Hono();

  app.get("/health", (c) =>
    c.json({
      status: "ok",
      service: "zeropool",
      registry: deps.registry.getSyncStatus(),
      uptimeSec: Math.round(process.uptime()),
    })
  );

  app.get("/ready", (c) => {
    const states = Array.from(deps.stateRepo.getAll().values());
    const enabled = states.filter((s) => s.enabled).length;
    return c.json({ ready: enabled > 0, enabledProviders: enabled });
  });

  app.get("/metrics", (c) => {
    const stats = deps.logRepo.stats();
    const lines = [
      `# HELP zeropool_requests_total Total gateway requests logged`,
      `# TYPE zeropool_requests_total counter`,
      `zeropool_requests_total ${stats.totalRequests}`,
      `# HELP zeropool_success_rate_percent Overall request success rate`,
      `# TYPE zeropool_success_rate_percent gauge`,
      `zeropool_success_rate_percent ${stats.successRate}`,
      `# HELP zeropool_avg_latency_ms Average request latency in milliseconds`,
      `# TYPE zeropool_avg_latency_ms gauge`,
      `zeropool_avg_latency_ms ${stats.avgLatencyMs}`,
    ];
    return c.text(lines.join("\n") + "\n", 200, { "Content-Type": "text/plain; version=0.0.4" });
  });

  return app;
}
