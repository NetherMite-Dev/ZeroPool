export type Modality =
  | "text"
  | "vision"
  | "image"
  | "audio"
  | "stt"
  | "video"
  | "embedding"
  | "search"
  | "reader"
  | "translate"
  | "tools";

export type AdapterType =
  | "openai-compatible"
  | "pollinations-image-classic"
  | "ai-horde-image"
  | "ai-horde-text"
  | "duckduckgo-search"
  | "searxng-search"
  | "wikipedia-search"
  | "hn-algolia-search"
  | "arxiv-search"
  | "openalex-search"
  | "github-search"
  | "jina-reader"
  | "direct-html-reader"
  | "mymemory-translate"
  | "libretranslate"
  | "crossref-search"
  | "pubmed-search"
  | "europepmc-search"
  | "dblp-search"
  | "doaj-search"
  | "openlibrary-search"
  | "gutendex-search"
  | "stackexchange-search"
  | "generic-tool";

export type AuthType = "keyless" | "local-no-key" | "byok-optional";
export type ProviderStatus = "active" | "degraded" | "experimental" | "disabled";
export type RoutingStrategy =
  | "health-weighted"
  | "latency-first"
  | "priority-order"
  | "round-robin"
  | "race";

export interface ProviderModel {
  id: string;
  name?: string;
  modalities: Modality[];
  contextWindow?: number;
}

export interface ProviderEntry {
  id: string;
  name: string;
  adapter: AdapterType;
  baseUrl: string;
  authType: AuthType;
  placeholderKey?: string;
  priority?: number;
  modalities: Modality[];
  models: ProviderModel[];
  healthCheckPath?: string;
  rateLimitNote: string;
  docsUrl: string;
  envKeyName?: string;
  lastVerified: string;
  status: ProviderStatus;
  notes?: string;
  isCustom?: boolean;
}

export interface AliasCandidate {
  provider: string;
  model: string;
}

export interface AliasConfig {
  modality: Modality;
  strategy: RoutingStrategy;
  description?: string;
  candidates: AliasCandidate[];
}

export interface RegistryDocument {
  version: string;
  updatedAt: string;
  aliases: Record<string, AliasConfig>;
  providers: ProviderEntry[];
}

export interface ProviderRuntimeState {
  providerId: string;
  enabled: boolean;
  healthScore: number;
  ewmaLatencyMs: number;
  consecutiveFailures: number;
  circuitOpenUntil: number;
  lastCheckedAt: number;
  lastHttpStatus: number;
  lastError: string | null;
  totalRequests: number;
  totalFailures: number;
  hasByokKey: boolean;
  customBaseUrl: string | null;
}

export interface ApiKeyRecord {
  id: string;
  name: string;
  prefix: string;
  keyHash: string;
  scopes: Modality[];
  rpmLimit: number;
  rpdLimit: number;
  monthlyQuota: number;
  usedRequests: number;
  enabled: boolean;
  expiresAt: string | null;
  createdAt: string;
  lastUsedAt: string | null;
}

export interface RequestLogRecord {
  id?: number;
  apiKeyId: string | null;
  apiKeyName: string | null;
  modality: Modality;
  requestedModel: string;
  providerId: string;
  resolvedModel: string;
  statusCode: number;
  latencyMs: number;
  attempts: number;
  ok: boolean;
  errorMessage: string | null;
  createdAt: string;
}

export interface RoutingCandidate {
  provider: ProviderEntry;
  model: string;
  state: ProviderRuntimeState;
  score: number;
}

export interface RoutingPlanResult {
  candidates: RoutingCandidate[];
  strategy: RoutingStrategy;
}

export interface MetaEndpointRecord {
  id: string;
  name: string;
  description: string;
  category: string;
  url: string;
  sourceFeed: string;
  protocol: "rest-json" | "searxng" | "ai-horde" | "gradio-space";
  healthScore: number;
  authDrift: boolean;
  cors: string;
  lastSyncedAt: string;
  lastProbedAt: string | null;
}
