import type { AdapterCallContext } from "./openaiCompatible.js";
import { buildBaseUrl, fetchWithTimeout, jsonError } from "./multimodalHelpers.js";

export interface NormalizedSearchResult {
  title: string;
  url: string;
  snippet: string;
  source: string;
}

export async function callDuckDuckGoSearch(ctx: AdapterCallContext): Promise<Response> {
  const input = (ctx.payload || {}) as { query?: string; limit?: number };
  const query = (input.query || "").trim();
  if (!query) return jsonError("Missing search query.", 400, "invalid_request");
  const limit = Math.min(Math.max(input.limit ?? 8, 1), 20);

  const base = buildBaseUrl(ctx.provider.baseUrl, ctx.customBaseUrl);
  const res = await fetchWithTimeout(
    `${base}/?q=${encodeURIComponent(query)}&format=json&no_html=1&skip_disambig=1`,
    { method: "GET", headers: { "User-Agent": "ZeroPool-Gateway/1.0" } },
    Math.min(ctx.timeoutMs, 10_000)
  );
  if (!res.ok) return jsonError(`DuckDuckGo API returned HTTP ${res.status}`, res.status);

  const data = (await res.json()) as {
    Heading?: string;
    AbstractText?: string;
    AbstractURL?: string;
    RelatedTopics?: Array<{ Text?: string; FirstURL?: string }>;
  };

  const results: NormalizedSearchResult[] = [];
  if (data.AbstractText && data.AbstractURL) {
    results.push({
      title: data.Heading || query,
      url: data.AbstractURL,
      snippet: data.AbstractText,
      source: "duckduckgo",
    });
  }
  for (const topic of data.RelatedTopics || []) {
    if (results.length >= limit) break;
    if (topic.Text && topic.FirstURL) {
      results.push({
        title: topic.Text.slice(0, 80),
        url: topic.FirstURL,
        snippet: topic.Text,
        source: "duckduckgo",
      });
    }
  }

  return new Response(JSON.stringify({ query, provider: ctx.provider.id, results }), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  });
}

export async function callWikipediaSearch(ctx: AdapterCallContext): Promise<Response> {
  const input = (ctx.payload || {}) as { query?: string; limit?: number };
  const query = (input.query || "").trim();
  if (!query) return jsonError("Missing search query.", 400, "invalid_request");
  const limit = Math.min(Math.max(input.limit ?? 8, 1), 20);

  const base = buildBaseUrl(ctx.provider.baseUrl, ctx.customBaseUrl);
  const url = `${base}?action=query&list=search&srsearch=${encodeURIComponent(query)}&srlimit=${limit}&format=json`;
  const res = await fetchWithTimeout(
    url,
    {
      method: "GET",
      headers: { "User-Agent": "ZeroPool-Gateway/1.0 (https://github.com/NetherMite-Dev/ZeroPool)" },
    },
    Math.min(ctx.timeoutMs, 10_000)
  );
  if (!res.ok) return jsonError(`Wikipedia API returned HTTP ${res.status}`, res.status);

  const data = (await res.json()) as {
    query?: { search?: Array<{ title: string; snippet: string }> };
  };
  const results: NormalizedSearchResult[] = (data.query?.search || []).map((item) => ({
    title: item.title,
    url: `https://en.wikipedia.org/wiki/${encodeURIComponent(item.title.replace(/ /g, "_"))}`,
    snippet: item.snippet.replace(/<[^>]+>/g, ""),
    source: "wikipedia",
  }));

  return new Response(JSON.stringify({ query, provider: ctx.provider.id, results }), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  });
}

export async function callSearxngSearch(ctx: AdapterCallContext): Promise<Response> {
  const input = (ctx.payload || {}) as { query?: string; limit?: number; categories?: string };
  const query = (input.query || "").trim();
  if (!query) return jsonError("Missing search query.", 400, "invalid_request");
  const limit = Math.min(Math.max(input.limit ?? 8, 1), 20);

  const base = buildBaseUrl(ctx.provider.baseUrl, ctx.customBaseUrl);
  const cat = input.categories ? `&categories=${encodeURIComponent(input.categories)}` : "";
  const res = await fetchWithTimeout(
    `${base}/search?q=${encodeURIComponent(query)}&format=json${cat}`,
    { method: "GET", headers: { "User-Agent": "ZeroPool-Gateway/1.0" } },
    Math.min(ctx.timeoutMs, 10_000)
  );
  if (!res.ok) return jsonError(`SearXNG returned HTTP ${res.status}`, res.status);

  const data = (await res.json()) as {
    results?: Array<{ title?: string; url?: string; content?: string }>;
  };
  const results: NormalizedSearchResult[] = (data.results || [])
    .slice(0, limit)
    .map((r) => ({
      title: r.title || "",
      url: r.url || "",
      snippet: r.content || "",
      source: "searxng",
    }));

  return new Response(JSON.stringify({ query, provider: ctx.provider.id, results }), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  });
}
