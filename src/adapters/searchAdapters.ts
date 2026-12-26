import type { AdapterCallContext } from "./openaiCompatible.js";
import { buildBaseUrl, fetchWithTimeout, jsonError } from "./multimodalHelpers.js";

export interface NormalizedSearchResult {
  title: string;
  url: string;
  snippet: string;
  source: string;
  publishedAt?: string;
}

function getQueryAndLimit(payload: unknown): { query: string; limit: number } {
  const input = (payload || {}) as { query?: string; limit?: number };
  return {
    query: (input.query || "").trim(),
    limit: Math.min(Math.max(input.limit ?? 8, 1), 25),
  };
}

export async function callDuckDuckGoSearch(ctx: AdapterCallContext): Promise<Response> {
  const { query, limit } = getQueryAndLimit(ctx.payload);
  if (!query) return jsonError("Missing search query.", 400, "invalid_request");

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
  const { query, limit } = getQueryAndLimit(ctx.payload);
  if (!query) return jsonError("Missing search query.", 400, "invalid_request");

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
    query?: { search?: Array<{ title: string; snippet: string; timestamp?: string }> };
  };
  const results: NormalizedSearchResult[] = (data.query?.search || []).map((item) => ({
    title: item.title,
    url: `https://en.wikipedia.org/wiki/${encodeURIComponent(item.title.replace(/ /g, "_"))}`,
    snippet: item.snippet.replace(/<[^>]+>/g, ""),
    source: "wikipedia",
    publishedAt: item.timestamp,
  }));

  return new Response(JSON.stringify({ query, provider: ctx.provider.id, results }), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  });
}

export async function callSearxngSearch(ctx: AdapterCallContext): Promise<Response> {
  const { query, limit } = getQueryAndLimit(ctx.payload);
  if (!query) return jsonError("Missing search query.", 400, "invalid_request");
  const categories = (ctx.payload as { categories?: string })?.categories;

  const base = buildBaseUrl(ctx.provider.baseUrl, ctx.customBaseUrl);
  const cat = categories ? `&categories=${encodeURIComponent(categories)}` : "";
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

export async function callHnAlgoliaSearch(ctx: AdapterCallContext): Promise<Response> {
  const { query, limit } = getQueryAndLimit(ctx.payload);
  if (!query) return jsonError("Missing search query.", 400, "invalid_request");

  const base = buildBaseUrl(ctx.provider.baseUrl, ctx.customBaseUrl);
  const res = await fetchWithTimeout(
    `${base}/search?query=${encodeURIComponent(query)}&hitsPerPage=${limit}&tags=story`,
    { method: "GET", headers: { "User-Agent": "ZeroPool-Gateway/1.0" } },
    Math.min(ctx.timeoutMs, 10_000)
  );
  if (!res.ok) return jsonError(`HN Algolia returned HTTP ${res.status}`, res.status);

  const data = (await res.json()) as {
    hits?: Array<{
      objectID?: string;
      title?: string;
      url?: string;
      points?: number;
      num_comments?: number;
      created_at?: string;
    }>;
  };
  const results: NormalizedSearchResult[] = (data.hits || []).map((h) => ({
    title: h.title || "HN Story",
    url: h.url || `https://news.ycombinator.com/item?id=${h.objectID ?? ""}`,
    snippet: `${h.points ?? 0} points · ${h.num_comments ?? 0} comments on Hacker News`,
    source: "hackernews",
    publishedAt: h.created_at,
  }));

  return new Response(JSON.stringify({ query, provider: ctx.provider.id, results }), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  });
}

export async function callArxivSearch(ctx: AdapterCallContext): Promise<Response> {
  const { query, limit } = getQueryAndLimit(ctx.payload);
  if (!query) return jsonError("Missing search query.", 400, "invalid_request");

  const base = buildBaseUrl(ctx.provider.baseUrl, ctx.customBaseUrl);
  const res = await fetchWithTimeout(
    `${base}?search_query=all:${encodeURIComponent(query)}&start=0&max_results=${limit}`,
    { method: "GET", headers: { "User-Agent": "ZeroPool-Gateway/1.0" } },
    Math.min(ctx.timeoutMs, 12_000)
  );
  if (!res.ok) return jsonError(`arXiv API returned HTTP ${res.status}`, res.status);

  const xml = await res.text();
  const entries = xml.match(/<entry>[\s\S]*?<\/entry>/g) || [];
  const results: NormalizedSearchResult[] = entries.slice(0, limit).map((e) => {
    const title = (e.match(/<title>([\s\S]*?)<\/title>/)?.[1] || "").replace(/\s+/g, " ").trim();
    const url = (e.match(/<id>([\s\S]*?)<\/id>/)?.[1] || "").trim();
    const summary = (e.match(/<summary>([\s\S]*?)<\/summary>/)?.[1] || "").replace(/\s+/g, " ").trim();
    const published = (e.match(/<published>([\s\S]*?)<\/published>/)?.[1] || "").trim();
    return { title, url, snippet: summary.slice(0, 400), source: "arxiv", publishedAt: published };
  });

  return new Response(JSON.stringify({ query, provider: ctx.provider.id, results }), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  });
}

export async function callOpenAlexSearch(ctx: AdapterCallContext): Promise<Response> {
  const { query, limit } = getQueryAndLimit(ctx.payload);
  if (!query) return jsonError("Missing search query.", 400, "invalid_request");

  const base = buildBaseUrl(ctx.provider.baseUrl, ctx.customBaseUrl);
  const res = await fetchWithTimeout(
    `${base}/works?search=${encodeURIComponent(query)}&per-page=${limit}`,
    { method: "GET", headers: { "User-Agent": "ZeroPool-Gateway/1.0 (mailto:opensource@zeropool.local)" } },
    Math.min(ctx.timeoutMs, 10_000)
  );
  if (!res.ok) return jsonError(`OpenAlex returned HTTP ${res.status}`, res.status);

  const data = (await res.json()) as {
    results?: Array<{
      id?: string;
      display_name?: string;
      doi?: string;
      publication_year?: number;
      cited_by_count?: number;
    }>;
  };
  const results: NormalizedSearchResult[] = (data.results || []).map((w) => ({
    title: w.display_name || "Untitled Paper",
    url: w.doi || w.id || "",
    snippet: `Published ${w.publication_year ?? "N/A"} · Cited by ${w.cited_by_count ?? 0}`,
    source: "openalex",
    publishedAt: w.publication_year ? String(w.publication_year) : undefined,
  }));

  return new Response(JSON.stringify({ query, provider: ctx.provider.id, results }), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  });
}

export async function callGithubSearch(ctx: AdapterCallContext): Promise<Response> {
  const { query, limit } = getQueryAndLimit(ctx.payload);
  if (!query) return jsonError("Missing search query.", 400, "invalid_request");

  const base = buildBaseUrl(ctx.provider.baseUrl, ctx.customBaseUrl);
  const headers: Record<string, string> = {
    "User-Agent": "ZeroPool-Gateway/1.0",
    Accept: "application/vnd.github+json",
  };
  if (ctx.apiKey) headers.Authorization = `Bearer ${ctx.apiKey}`;

  const res = await fetchWithTimeout(
    `${base}/search/repositories?q=${encodeURIComponent(query)}&per_page=${limit}&sort=stars`,
    { method: "GET", headers },
    Math.min(ctx.timeoutMs, 10_000)
  );
  if (!res.ok) return jsonError(`GitHub Search returned HTTP ${res.status}`, res.status);

  const data = (await res.json()) as {
    items?: Array<{
      full_name?: string;
      html_url?: string;
      description?: string;
      stargazers_count?: number;
      updated_at?: string;
    }>;
  };
  const results: NormalizedSearchResult[] = (data.items || []).map((r) => ({
    title: r.full_name || "Repository",
    url: r.html_url || "",
    snippet: `${r.description || "No description"} (${r.stargazers_count ?? 0} stars)`,
    source: "github",
    publishedAt: r.updated_at,
  }));

  return new Response(JSON.stringify({ query, provider: ctx.provider.id, results }), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  });
}
