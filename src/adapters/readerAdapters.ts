import type { AdapterCallContext } from "./openaiCompatible.js";
import { buildBaseUrl, fetchWithTimeout, jsonError } from "./multimodalHelpers.js";
import { isSafePublicUrl } from "../utils/urlGuard.js";

function ssrfBlockedResponse(): Response {
  const res = jsonError("Blocked unsafe private/internal target URL (SSRF guard).", 403, "ssrf_blocked");
  res.headers.set("X-ZeroPool-Guard", "ssrf");
  return res;
}

function htmlToCleanMarkdown(html: string): string {
  const withoutScripts = html
    .replace(/<script[\s\S]*?<\/script>/gi, "")
    .replace(/<style[\s\S]*?<\/style>/gi, "")
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, "");

  const titleMatch = withoutScripts.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const title = titleMatch ? titleMatch[1]!.replace(/\s+/g, " ").trim() : "";

  const body = withoutScripts
    .replace(/<h1[^>]*>([\s\S]*?)<\/h1>/gi, "\n# $1\n")
    .replace(/<h2[^>]*>([\s\S]*?)<\/h2>/gi, "\n## $1\n")
    .replace(/<h3[^>]*>([\s\S]*?)<\/h3>/gi, "\n### $1\n")
    .replace(/<li[^>]*>([\s\S]*?)<\/li>/gi, "\n- $1")
    .replace(/<p[^>]*>([\s\S]*?)<\/p>/gi, "\n$1\n")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

  return title ? `# ${title}\n\n${body}` : body;
}

export async function callJinaReader(ctx: AdapterCallContext): Promise<Response> {
  const input = (ctx.payload || {}) as { url?: string; max_chars?: number };
  const targetUrl = (input.url || "").trim();
  if (!/^https?:\/\//i.test(targetUrl)) {
    return jsonError("Missing or invalid http(s) url for reader.", 400, "invalid_request");
  }
  if (!isSafePublicUrl(targetUrl)) {
    return ssrfBlockedResponse();
  }

  const base = buildBaseUrl(ctx.provider.baseUrl, ctx.customBaseUrl);
  const headers: Record<string, string> = {
    "User-Agent": "ZeroPool-Reader/1.0",
    "X-Return-Format": "markdown",
    Accept: "text/plain, text/markdown",
  };
  if (ctx.apiKey) headers.Authorization = `Bearer ${ctx.apiKey}`;

  const res = await fetchWithTimeout(
    `${base}/${targetUrl}`,
    { method: "GET", headers },
    Math.min(ctx.timeoutMs, 20_000)
  );
  if (!res.ok) {
    return jsonError(`Jina Reader returned HTTP ${res.status}`, res.status);
  }

  const text = await res.text();
  const maxChars = Math.min(Math.max(input.max_chars ?? 30_000, 500), 120_000);
  const content = text.slice(0, maxChars);

  return new Response(
    JSON.stringify({
      url: targetUrl,
      provider: ctx.provider.id,
      format: "markdown",
      characters: content.length,
      truncated: text.length > maxChars,
      content,
    }),
    { status: 200, headers: { "Content-Type": "application/json" } }
  );
}

export async function callDirectHtmlReader(ctx: AdapterCallContext): Promise<Response> {
  const input = (ctx.payload || {}) as { url?: string; max_chars?: number };
  const targetUrl = (input.url || "").trim();
  if (!/^https?:\/\//i.test(targetUrl)) {
    return jsonError("Missing or invalid http(s) url for reader.", 400, "invalid_request");
  }
  if (!isSafePublicUrl(targetUrl)) {
    return ssrfBlockedResponse();
  }

  const res = await fetchWithTimeout(
    targetUrl,
    {
      method: "GET",
      headers: {
        "User-Agent": "ZeroPool-Reader/1.0 (+https://github.com/NetherMite-Dev/ZeroPool)",
        Accept: "text/html, text/plain, application/json",
      },
    },
    Math.min(ctx.timeoutMs, 15_000)
  );
  if (!res.ok) {
    return jsonError(`Direct fetch returned HTTP ${res.status}`, res.status);
  }

  const ctype = res.headers.get("content-type") || "";
  const raw = await res.text();
  const markdown = ctype.includes("html") ? htmlToCleanMarkdown(raw) : raw;
  const maxChars = Math.min(Math.max(input.max_chars ?? 30_000, 500), 120_000);
  const content = markdown.slice(0, maxChars);

  return new Response(
    JSON.stringify({
      url: targetUrl,
      provider: ctx.provider.id,
      format: "markdown",
      characters: content.length,
      truncated: markdown.length > maxChars,
      content,
    }),
    { status: 200, headers: { "Content-Type": "application/json" } }
  );
}
