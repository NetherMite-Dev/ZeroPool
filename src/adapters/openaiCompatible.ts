import type { Modality, ProviderEntry } from "../types.js";
import { buildBaseUrl, fetchWithTimeout, jsonError } from "./multimodalHelpers.js";

export interface AdapterCallContext {
  provider: ProviderEntry;
  customBaseUrl: string | null;
  apiKey: string | null;
  model: string;
  modality: Modality;
  payload: unknown;
  formData?: FormData;
  timeoutMs: number;
}

export async function callOpenAiCompatible(ctx: AdapterCallContext): Promise<Response> {
  const base = buildBaseUrl(ctx.provider.baseUrl, ctx.customBaseUrl);
  const token = ctx.apiKey || ctx.provider.placeholderKey || "unused";
  const headers: Record<string, string> = {
    Authorization: `Bearer ${token}`,
    "User-Agent": "ZeroPool-Gateway/1.0",
  };

  let endpoint = "/chat/completions";
  if (ctx.modality === "embedding") endpoint = "/embeddings";
  else if (ctx.modality === "image") endpoint = "/images/generations";
  else if (ctx.modality === "audio") endpoint = "/audio/speech";
  else if (ctx.modality === "stt") endpoint = "/audio/transcriptions";
  else if (ctx.modality === "video") endpoint = "/videos/generations";

  if (ctx.modality === "stt" && ctx.formData) {
    const fd = new FormData();
    for (const [k, v] of ctx.formData.entries()) {
      fd.append(k, k === "model" ? ctx.model : v);
    }
    if (!fd.has("model")) fd.append("model", ctx.model);
    return fetchWithTimeout(
      `${base}${endpoint}`,
      { method: "POST", headers, body: fd },
      ctx.timeoutMs
    );
  }

  const bodyObj =
    ctx.payload && typeof ctx.payload === "object"
      ? { ...(ctx.payload as Record<string, unknown>), model: ctx.model }
      : { model: ctx.model };

  headers["Content-Type"] = "application/json";
  const res = await fetchWithTimeout(
    `${base}${endpoint}`,
    {
      method: "POST",
      headers,
      body: JSON.stringify(bodyObj),
    },
    ctx.timeoutMs
  );

  if (!res.ok) {
    const text = await res.text().catch(() => "");
    return jsonError(
      `Upstream ${ctx.provider.id} returned ${res.status}: ${text.slice(0, 300)}`,
      res.status
    );
  }
  return res;
}
