import type {
  Modality,
  ProviderEntry,
  ProviderRuntimeState,
  RegistryDocument,
  RoutingCandidate,
  RoutingPlanResult,
  RoutingStrategy,
} from "../types.js";

let roundRobinCursor = 0;

function isProviderUsable(
  provider: ProviderEntry,
  state: ProviderRuntimeState,
  allowLocal: boolean,
  hasKey: (provider: ProviderEntry) => boolean,
  now: number
): boolean {
  if (!state.enabled) return false;
  if (provider.authType === "local-no-key" && !allowLocal && !provider.isCustom) return false;
  if (provider.authType === "byok-optional" && !hasKey(provider)) return false;
  if (state.circuitOpenUntil > now) return false;
  return true;
}

function scoreCandidate(
  provider: ProviderEntry,
  state: ProviderRuntimeState,
  strategy: RoutingStrategy
): number {
  const priorityBonus = Math.max(0, 40 - (provider.priority ?? 20));
  const statusPenalty =
    provider.status === "experimental" ? -12 : provider.status === "degraded" ? -25 : 0;

  if (strategy === "latency-first" || strategy === "race") {
    const latencyPenalty = Math.min(80, state.ewmaLatencyMs / 60);
    return state.healthScore * 0.65 - latencyPenalty + priorityBonus * 0.4 + statusPenalty;
  }
  if (strategy === "priority-order") {
    return priorityBonus * 2 + state.healthScore * 0.25 + statusPenalty;
  }
  const latencyScore = Math.max(0, 30 - state.ewmaLatencyMs / 150);
  return state.healthScore * 0.9 + latencyScore + priorityBonus * 0.5 + statusPenalty;
}

export function resolveRoutingPlan(input: {
  registry: RegistryDocument;
  states: Map<string, ProviderRuntimeState>;
  modality: Modality;
  requestedModel?: string;
  allowLocal: boolean;
  hasKey: (provider: ProviderEntry) => boolean;
  now?: number;
}): RoutingPlanResult {
  const { registry, states, modality, allowLocal, hasKey } = input;
  const now = input.now ?? Date.now();
  const modelReq = (input.requestedModel || "").trim();

  if (modelReq.includes("/")) {
    const slashIdx = modelReq.indexOf("/");
    const provId = modelReq.slice(0, slashIdx);
    const exactModel = modelReq.slice(slashIdx + 1);
    const pinned = registry.providers.find((p) => p.id === provId);
    if (pinned && pinned.modalities.includes(modality)) {
      const state = states.get(pinned.id);
      if (state && isProviderUsable(pinned, state, allowLocal, hasKey, now)) {
        const primary: RoutingCandidate = {
          provider: pinned,
          model: exactModel,
          state,
          score: 999,
        };
        const fallbacks =
          modality === "tools"
            ? []
            : resolveFallbackPool(
                registry,
                states,
                modality,
                new Set([pinned.id]),
                allowLocal,
                hasKey,
                now
              );
        return { candidates: [primary, ...fallbacks], strategy: "priority-order" };
      }
    }
  }

  if (modelReq && !modelReq.includes("/")) {
    const pinnedById = registry.providers.find((p) => p.id === modelReq);
    if (pinnedById && pinnedById.modalities.includes(modality)) {
      const state = states.get(pinnedById.id);
      if (state && isProviderUsable(pinnedById, state, allowLocal, hasKey, now)) {
        const defaultModel =
          pinnedById.models.find((m) => m.modalities.includes(modality))?.id ??
          pinnedById.models[0]?.id ??
          "default";
        const primary: RoutingCandidate = {
          provider: pinnedById,
          model: defaultModel,
          state,
          score: 999,
        };
        const fallbacks =
          modality === "tools"
            ? []
            : resolveFallbackPool(
                registry,
                states,
                modality,
                new Set([pinnedById.id]),
                allowLocal,
                hasKey,
                now
              );
        return { candidates: [primary, ...fallbacks], strategy: "priority-order" };
      }
    }
  }

  const aliasKey = modelReq || defaultAliasForModality(modality);
  const alias = registry.aliases[aliasKey];
  if (alias && alias.modality === modality) {
    const pool: RoutingCandidate[] = [];
    for (const c of alias.candidates) {
      const provider = registry.providers.find((p) => p.id === c.provider);
      const state = provider ? states.get(provider.id) : undefined;
      if (!provider || !state) continue;
      if (!isProviderUsable(provider, state, allowLocal, hasKey, now)) continue;
      pool.push({
        provider,
        model: c.model,
        state,
        score: scoreCandidate(provider, state, alias.strategy),
      });
    }
    if (pool.length > 0) {
      if (alias.strategy === "round-robin") {
        const shift = roundRobinCursor++ % pool.length;
        return {
          candidates: [...pool.slice(shift), ...pool.slice(0, shift)],
          strategy: alias.strategy,
        };
      }
      if (alias.strategy === "priority-order") {
        return { candidates: pool, strategy: alias.strategy };
      }
      return { candidates: pool.sort((a, b) => b.score - a.score), strategy: alias.strategy };
    }
  }

  if (modelReq) {
    const matched: RoutingCandidate[] = [];
    for (const p of registry.providers) {
      if (!p.modalities.includes(modality)) continue;
      const state = states.get(p.id);
      if (!state || !isProviderUsable(p, state, allowLocal, hasKey, now)) continue;
      if (p.models.some((m) => m.id === modelReq)) {
        matched.push({
          provider: p,
          model: modelReq,
          state,
          score: scoreCandidate(p, state, "health-weighted"),
        });
      }
    }
    if (matched.length > 0) {
      const sortedMatched = matched.sort((a, b) => b.score - a.score);
      const excludeIds = new Set(sortedMatched.map((c) => c.provider.id));
      const fallbacks = resolveFallbackPool(
        registry,
        states,
        modality,
        excludeIds,
        allowLocal,
        hasKey,
        now
      );
      return {
        candidates: [...sortedMatched, ...fallbacks],
        strategy: "health-weighted",
      };
    }
  }

  return {
    candidates: resolveFallbackPool(registry, states, modality, new Set(), allowLocal, hasKey, now),
    strategy: "health-weighted",
  };
}

function resolveFallbackPool(
  registry: RegistryDocument,
  states: Map<string, ProviderRuntimeState>,
  modality: Modality,
  excludeProviderIds: ReadonlySet<string>,
  allowLocal: boolean,
  hasKey: (provider: ProviderEntry) => boolean,
  now: number
): RoutingCandidate[] {
  const candidates: RoutingCandidate[] = [];
  for (const p of registry.providers) {
    if (excludeProviderIds.has(p.id)) continue;
    if (!p.modalities.includes(modality)) continue;
    const state = states.get(p.id);
    if (!state || !isProviderUsable(p, state, allowLocal, hasKey, now)) continue;
    const model =
      p.models.find((m) => m.modalities.includes(modality))?.id ?? p.models[0]?.id ?? "default";
    candidates.push({
      provider: p,
      model,
      state,
      score: scoreCandidate(p, state, "health-weighted"),
    });
  }
  return candidates.sort((a, b) => b.score - a.score);
}

export function defaultAliasForModality(modality: Modality): string {
  switch (modality) {
    case "text":
      return "auto";
    case "vision":
      return "vision";
    case "image":
      return "image-best";
    case "audio":
      return "audio-best";
    case "stt":
      return "stt-best";
    case "video":
      return "video-best";
    case "embedding":
      return "embed-best";
    case "search":
      return "search-best";
    case "reader":
      return "reader-best";
    case "translate":
      return "translate-best";
    case "tools":
      return "tools-best";
  }
}
