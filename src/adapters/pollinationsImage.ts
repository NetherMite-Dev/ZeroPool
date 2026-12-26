import type { AdapterCallContext } from "./openaiCompatible.js";
import { buildBaseUrl, fetchWithTimeout, jsonError } from "./multimodalHelpers.js";

export async function callPollinationsImageClassic(ctx: AdapterCallContext): Promise<Response> {
  const input = (ctx.payload || {}) as {
    prompt?: string;
    size?: string;
    response_format?: "url" | "b64_json";
    seed?: number;
  };
  const prompt = (input.prompt || "").trim();
  if (!prompt) return jsonError("Missing prompt for image generation.", 400, "invalid_request");

  const [wRaw, hRaw] = (input.size || "768x768").split("x");
  const width = Math.min(Math.max(Number.parseInt(wRaw || "768", 10) || 768, 256), 768);
  const height = Math.min(Math.max(Number.parseInt(hRaw || "768", 10) || 768, 256), 768);
  const seed = Number.isFinite(input.seed) ? input.seed : Math.floor(Math.random() * 1_000_000);

  const base = buildBaseUrl(ctx.provider.baseUrl, ctx.customBaseUrl);
  const imageUrl = `${base}/prompt/${encodeURIComponent(prompt)}?width=${width}&height=${height}&seed=${seed}&nologo=true`;

  if (input.response_format === "b64_json") {
    const imgRes = await fetchWithTimeout(
      imageUrl,
      { method: "GET", headers: { "User-Agent": "ZeroPool-Gateway/1.0" } },
      ctx.timeoutMs
    );
    if (!imgRes.ok) {
      return jsonError(`Pollinations Classic returned HTTP ${imgRes.status}`, imgRes.status);
    }
    const buf = Buffer.from(await imgRes.arrayBuffer());
    return new Response(
      JSON.stringify({
        created: Math.floor(Date.now() / 1000),
        data: [{ b64_json: buf.toString("base64"), revised_prompt: prompt }],
      }),
      { status: 200, headers: { "Content-Type": "application/json" } }
    );
  }

  return new Response(
    JSON.stringify({
      created: Math.floor(Date.now() / 1000),
      data: [{ url: imageUrl, revised_prompt: prompt }],
    }),
    { status: 200, headers: { "Content-Type": "application/json" } }
  );
}
