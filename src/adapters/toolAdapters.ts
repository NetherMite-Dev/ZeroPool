import type { AdapterCallContext } from "./openaiCompatible.js";
import type { NormalizedSearchResult } from "./searchAdapters.js";
import { buildBaseUrl, fetchWithTimeout, jsonError } from "./multimodalHelpers.js";
import { isSafePublicUrl, resolveSameOriginUrl } from "../utils/urlGuard.js";

const UA = "ZeroPool-Gateway/3.0 (+https://github.com/NetherMite-Dev/ZeroPool)";

function getQueryAndLimit(payload: unknown): { query: string; limit: number } {
  const input = (payload || {}) as { query?: string; q?: string; limit?: number };
  return {
    query: (input.query || input.q || "").trim(),
    limit: Math.min(Math.max(input.limit ?? 8, 1), 25),
  };
}

export async function callCrossrefSearch(ctx: AdapterCallContext): Promise<Response> {
  const { query, limit } = getQueryAndLimit(ctx.payload);
  if (!query) return jsonError("Missing search query.", 400, "invalid_request");
  const base = buildBaseUrl(ctx.provider.baseUrl, ctx.customBaseUrl);
  const res = await fetchWithTimeout(
    `${base}/works?query=${encodeURIComponent(query)}&rows=${limit}`,
    { method: "GET", headers: { "User-Agent": UA } },
    Math.min(ctx.timeoutMs, 12_000)
  );
  if (!res.ok) return jsonError(`Crossref returned HTTP ${res.status}`, res.status);
  const data = (await res.json()) as {
    message?: { items?: Array<{ title?: string[]; URL?: string; DOI?: string; publisher?: string }> };
  };
  const results: NormalizedSearchResult[] = (data.message?.items || []).map((item) => ({
    title: item.title?.[0] || item.DOI || "Crossref Work",
    url: item.URL || (item.DOI ? `https://doi.org/${item.DOI}` : ""),
    snippet: `${item.publisher || "Crossref"} · DOI: ${item.DOI || "N/A"}`,
    source: "crossref",
  }));
  return new Response(JSON.stringify({ query, provider: ctx.provider.id, results }), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  });
}

export async function callPubmedSearch(ctx: AdapterCallContext): Promise<Response> {
  const { query, limit } = getQueryAndLimit(ctx.payload);
  if (!query) return jsonError("Missing search query.", 400, "invalid_request");
  const base = buildBaseUrl(ctx.provider.baseUrl, ctx.customBaseUrl);
  const res = await fetchWithTimeout(
    `${base}/esearch.fcgi?db=pubmed&term=${encodeURIComponent(query)}&retmax=${limit}&retmode=json`,
    { method: "GET", headers: { "User-Agent": UA } },
    Math.min(ctx.timeoutMs, 12_000)
  );
  if (!res.ok) return jsonError(`PubMed returned HTTP ${res.status}`, res.status);
  const data = (await res.json()) as { esearchresult?: { idlist?: string[] } };
  const results: NormalizedSearchResult[] = (data.esearchresult?.idlist || []).map((pmid) => ({
    title: `PubMed Article PMID ${pmid}`,
    url: `https://pubmed.ncbi.nlm.nih.gov/${pmid}/`,
    snippet: `NCBI PubMed indexed biomedical record (PMID: ${pmid})`,
    source: "pubmed",
  }));
  return new Response(JSON.stringify({ query, provider: ctx.provider.id, results }), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  });
}

export async function callEuropePmcSearch(ctx: AdapterCallContext): Promise<Response> {
  const { query, limit } = getQueryAndLimit(ctx.payload);
  if (!query) return jsonError("Missing search query.", 400, "invalid_request");
  const base = buildBaseUrl(ctx.provider.baseUrl, ctx.customBaseUrl);
  const res = await fetchWithTimeout(
    `${base}/search?query=${encodeURIComponent(query)}&pageSize=${limit}&format=json`,
    { method: "GET", headers: { "User-Agent": UA } },
    Math.min(ctx.timeoutMs, 12_000)
  );
  if (!res.ok) return jsonError(`Europe PMC returned HTTP ${res.status}`, res.status);
  const data = (await res.json()) as {
    resultList?: { result?: Array<{ title?: string; pmid?: string; doi?: string; journalTitle?: string; pubYear?: string }> };
  };
  const results: NormalizedSearchResult[] = (data.resultList?.result || []).map((r) => ({
    title: r.title || "Europe PMC Article",
    url: r.doi ? `https://doi.org/${r.doi}` : r.pmid ? `https://europepmc.org/article/MED/${r.pmid}` : "",
    snippet: `${r.journalTitle || "Europe PMC"} (${r.pubYear || "N/A"})`,
    source: "europepmc",
    publishedAt: r.pubYear,
  }));
  return new Response(JSON.stringify({ query, provider: ctx.provider.id, results }), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  });
}

export async function callDblpSearch(ctx: AdapterCallContext): Promise<Response> {
  const { query, limit } = getQueryAndLimit(ctx.payload);
  if (!query) return jsonError("Missing search query.", 400, "invalid_request");
  const base = buildBaseUrl(ctx.provider.baseUrl, ctx.customBaseUrl);
  const res = await fetchWithTimeout(
    `${base}?q=${encodeURIComponent(query)}&h=${limit}&format=json&app=ZeroPool_3.0`,
    { method: "GET", headers: { "User-Agent": UA } },
    Math.min(ctx.timeoutMs, 12_000)
  );
  if (!res.ok) return jsonError(`DBLP returned HTTP ${res.status}`, res.status);
  const data = (await res.json()) as {
    result?: { hits?: { hit?: Array<{ info?: { title?: string; ee?: string; url?: string; venue?: string; year?: string } }> } };
  };
  const results: NormalizedSearchResult[] = (data.result?.hits?.hit || []).map((h) => ({
    title: h.info?.title || "DBLP Publication",
    url: h.info?.ee || h.info?.url || "",
    snippet: `${h.info?.venue || "CS Publication"} (${h.info?.year || "N/A"})`,
    source: "dblp",
    publishedAt: h.info?.year,
  }));
  return new Response(JSON.stringify({ query, provider: ctx.provider.id, results }), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  });
}

export async function callDoajSearch(ctx: AdapterCallContext): Promise<Response> {
  const { query, limit } = getQueryAndLimit(ctx.payload);
  if (!query) return jsonError("Missing search query.", 400, "invalid_request");
  const base = buildBaseUrl(ctx.provider.baseUrl, ctx.customBaseUrl);
  const res = await fetchWithTimeout(
    `${base}/${encodeURIComponent(query)}?pageSize=${limit}`,
    { method: "GET", headers: { "User-Agent": UA } },
    Math.min(ctx.timeoutMs, 12_000)
  );
  if (!res.ok) return jsonError(`DOAJ returned HTTP ${res.status}`, res.status);
  const data = (await res.json()) as {
    results?: Array<{ bibjson?: { title?: string; abstract?: string; link?: Array<{ url?: string }>; year?: string } }>;
  };
  const results: NormalizedSearchResult[] = (data.results || []).map((r) => ({
    title: r.bibjson?.title || "DOAJ Article",
    url: r.bibjson?.link?.[0]?.url || "",
    snippet: (r.bibjson?.abstract || "Open Access journal article").slice(0, 300),
    source: "doaj",
    publishedAt: r.bibjson?.year,
  }));
  return new Response(JSON.stringify({ query, provider: ctx.provider.id, results }), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  });
}

export async function callOpenLibrarySearch(ctx: AdapterCallContext): Promise<Response> {
  const { query, limit } = getQueryAndLimit(ctx.payload);
  if (!query) return jsonError("Missing search query.", 400, "invalid_request");
  const base = buildBaseUrl(ctx.provider.baseUrl, ctx.customBaseUrl);
  const res = await fetchWithTimeout(
    `${base}/search.json?q=${encodeURIComponent(query)}&limit=${limit}`,
    { method: "GET", headers: { "User-Agent": UA } },
    Math.min(ctx.timeoutMs, 12_000)
  );
  if (!res.ok) return jsonError(`Open Library returned HTTP ${res.status}`, res.status);
  const data = (await res.json()) as {
    docs?: Array<{ title?: string; key?: string; author_name?: string[]; first_publish_year?: number }>;
  };
  const results: NormalizedSearchResult[] = (data.docs || []).map((d) => ({
    title: d.title || "Book",
    url: d.key ? `https://openlibrary.org${d.key}` : "",
    snippet: `${(d.author_name || ["Unknown author"]).join(", ")} (${d.first_publish_year ?? "N/A"})`,
    source: "openlibrary",
    publishedAt: d.first_publish_year ? String(d.first_publish_year) : undefined,
  }));
  return new Response(JSON.stringify({ query, provider: ctx.provider.id, results }), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  });
}

export async function callGutendexSearch(ctx: AdapterCallContext): Promise<Response> {
  const { query, limit } = getQueryAndLimit(ctx.payload);
  if (!query) return jsonError("Missing search query.", 400, "invalid_request");
  const base = buildBaseUrl(ctx.provider.baseUrl, ctx.customBaseUrl);
  const res = await fetchWithTimeout(
    `${base}/books/?search=${encodeURIComponent(query)}`,
    { method: "GET", headers: { "User-Agent": UA } },
    Math.min(ctx.timeoutMs, 12_000)
  );
  if (!res.ok) return jsonError(`Gutendex returned HTTP ${res.status}`, res.status);
  const data = (await res.json()) as {
    results?: Array<{ id?: number; title?: string; authors?: Array<{ name?: string }>; download_count?: number }>;
  };
  const results: NormalizedSearchResult[] = (data.results || []).slice(0, limit).map((b) => ({
    title: b.title || "Gutenberg Ebook",
    url: b.id ? `https://www.gutenberg.org/ebooks/${b.id}` : "",
    snippet: `${b.authors?.map((a) => a.name).join(", ") || "Unknown"} · ${b.download_count ?? 0} downloads`,
    source: "gutendex",
  }));
  return new Response(JSON.stringify({ query, provider: ctx.provider.id, results }), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  });
}

export async function callStackExchangeSearch(ctx: AdapterCallContext): Promise<Response> {
  const { query, limit } = getQueryAndLimit(ctx.payload);
  if (!query) return jsonError("Missing search query.", 400, "invalid_request");
  const base = buildBaseUrl(ctx.provider.baseUrl, ctx.customBaseUrl);
  const res = await fetchWithTimeout(
    `${base}/search/advanced?order=desc&sort=relevance&q=${encodeURIComponent(query)}&site=stackoverflow&pagesize=${limit}`,
    { method: "GET", headers: { "User-Agent": UA } },
    Math.min(ctx.timeoutMs, 12_000)
  );
  if (!res.ok) return jsonError(`Stack Exchange returned HTTP ${res.status}`, res.status);
  const data = (await res.json()) as {
    items?: Array<{ title?: string; link?: string; score?: number; answer_count?: number }>;
  };
  const results: NormalizedSearchResult[] = (data.items || []).map((i) => ({
    title: i.title || "Stack Overflow Question",
    url: i.link || "",
    snippet: `Score: ${i.score ?? 0} · ${i.answer_count ?? 0} answers`,
    source: "stackoverflow",
  }));
  return new Response(JSON.stringify({ query, provider: ctx.provider.id, results }), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  });
}

export async function callGenericTool(ctx: AdapterCallContext): Promise<Response> {
  const input = (ctx.payload || {}) as {
    path?: string;
    method?: "GET" | "POST";
    query?: Record<string, string | number | boolean>;
    body?: unknown;
  };
  const base = buildBaseUrl(ctx.provider.baseUrl, ctx.customBaseUrl);
  const targetUrl = resolveSameOriginUrl(base, input.path, input.query);
  if (!targetUrl) {
    const res = jsonError("Invalid tool path or cross-origin override blocked (SSRF guard).", 403, "ssrf_blocked");
    res.headers.set("X-ZeroPool-Guard", "ssrf");
    return res;
  }
  const allowPrivate = ctx.provider.authType === "local-no-key" || Boolean(ctx.provider.isCustom);
  if (!allowPrivate && !isSafePublicUrl(targetUrl.toString())) {
    const res = jsonError("Blocked unsafe private/internal target URL (SSRF guard).", 403, "ssrf_blocked");
    res.headers.set("X-ZeroPool-Guard", "ssrf");
    return res;
  }
  const url = targetUrl.toString();
  const method = input.method === "POST" ? "POST" : "GET";

  const res = await fetchWithTimeout(
    url,
    {
      method,
      headers: {
        "User-Agent": UA,
        Accept: "application/json",
        ...(method === "POST" ? { "Content-Type": "application/json" } : {}),
      },
      ...(method === "POST" && input.body !== undefined ? { body: JSON.stringify(input.body) } : {}),
    },
    Math.min(ctx.timeoutMs, 12_000)
  );
  const text = await res.text();
  if (!res.ok) return jsonError(`${ctx.provider.name} returned HTTP ${res.status}: ${text.slice(0, 140)}`, res.status);
  return new Response(text, {
    status: 200,
    headers: { "Content-Type": res.headers.get("content-type") || "application/json" },
  });
}
