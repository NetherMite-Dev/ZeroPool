import type { AdapterCallContext } from "./openaiCompatible.js";
import { buildBaseUrl, fetchWithTimeout, jsonError } from "./multimodalHelpers.js";

export async function callMyMemoryTranslate(ctx: AdapterCallContext): Promise<Response> {
  const input = (ctx.payload || {}) as {
    text?: string;
    q?: string;
    source?: string;
    target?: string;
    email?: string;
  };
  const text = (input.text || input.q || "").trim();
  const source = (input.source || "en").trim();
  const target = (input.target || "es").trim();
  if (!text) return jsonError("Missing text to translate.", 400, "invalid_request");

  const base = buildBaseUrl(ctx.provider.baseUrl, ctx.customBaseUrl);
  const de = input.email ? `&de=${encodeURIComponent(input.email)}` : "";
  const url = `${base}/get?q=${encodeURIComponent(text)}&langpair=${encodeURIComponent(`${source}|${target}`)}${de}`;

  const res = await fetchWithTimeout(
    url,
    { method: "GET", headers: { "User-Agent": "ZeroPool-Gateway/3.0" } },
    Math.min(ctx.timeoutMs, 10_000)
  );
  if (!res.ok) return jsonError(`MyMemory returned HTTP ${res.status}`, res.status);

  const data = (await res.json()) as {
    responseStatus?: number;
    quotaFinished?: boolean;
    responseData?: { translatedText?: string; match?: number };
  };

  // MyMemory trap: exhausted quota can still return HTTP 200 with quotaFinished: true
  if (data.quotaFinished || (data.responseStatus && data.responseStatus !== 200)) {
    return jsonError("MyMemory daily translation quota exhausted.", 429, "quota_exceeded");
  }

  return new Response(
    JSON.stringify({
      provider: ctx.provider.id,
      source,
      target,
      translatedText: data.responseData?.translatedText || "",
      match: data.responseData?.match ?? null,
    }),
    { status: 200, headers: { "Content-Type": "application/json" } }
  );
}

export async function callLibreTranslate(ctx: AdapterCallContext): Promise<Response> {
  const input = (ctx.payload || {}) as {
    text?: string;
    q?: string;
    source?: string;
    target?: string;
  };
  const q = (input.text || input.q || "").trim();
  const source = (input.source || "auto").trim();
  const target = (input.target || "en").trim();
  if (!q) return jsonError("Missing text to translate.", 400, "invalid_request");

  const base = buildBaseUrl(ctx.provider.baseUrl, ctx.customBaseUrl);
  const res = await fetchWithTimeout(
    `${base}/translate`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "User-Agent": "ZeroPool-Gateway/3.0",
      },
      body: JSON.stringify({ q, source, target, format: "text" }),
    },
    Math.min(ctx.timeoutMs, 12_000)
  );
  if (!res.ok) return jsonError(`LibreTranslate returned HTTP ${res.status}`, res.status);

  const data = (await res.json()) as { translatedText?: string; detectedLanguage?: { language?: string } };
  return new Response(
    JSON.stringify({
      provider: ctx.provider.id,
      source: data.detectedLanguage?.language || source,
      target,
      translatedText: data.translatedText || "",
    }),
    { status: 200, headers: { "Content-Type": "application/json" } }
  );
}
