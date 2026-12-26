import type { AdapterCallContext } from "./openaiCompatible.js";
import { buildBaseUrl, fetchWithTimeout, jsonError } from "./multimodalHelpers.js";

const DEFAULT_ANON_KEY = "0000000000";

function delay(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

export async function callAiHordeImage(ctx: AdapterCallContext): Promise<Response> {
  const input = (ctx.payload || {}) as { prompt?: string; size?: string };
  const prompt = (input.prompt || "").trim();
  if (!prompt) return jsonError("Missing prompt for image generation.", 400, "invalid_request");

  const [wRaw, hRaw] = (input.size || "512x512").split("x");
  const width = Math.min(Math.max(Math.round((Number.parseInt(wRaw || "512", 10) || 512) / 64) * 64, 256), 1024);
  const height = Math.min(Math.max(Math.round((Number.parseInt(hRaw || "512", 10) || 512) / 64) * 64, 256), 1024);

  const base = buildBaseUrl(ctx.provider.baseUrl, ctx.customBaseUrl);
  const apiKey = ctx.apiKey || ctx.provider.placeholderKey || DEFAULT_ANON_KEY;

  const submitRes = await fetchWithTimeout(
    `${base}/generate/async`,
    {
      method: "POST",
      headers: {
        apikey: apiKey,
        "Content-Type": "application/json",
        "Client-Agent": "ZeroPool:1.0:https://github.com/NetherMite-Dev/ZeroPool",
      },
      body: JSON.stringify({
        prompt,
        models: ctx.model && ctx.model !== "default" ? [ctx.model] : undefined,
        params: { width, height, steps: 20 },
      }),
    },
    15_000
  );

  if (!submitRes.ok) {
    const body = await submitRes.text().catch(() => "");
    return jsonError(`AI Horde submit failed (${submitRes.status}): ${body.slice(0, 200)}`, submitRes.status);
  }

  const submitted = (await submitRes.json()) as { id?: string };
  if (!submitted.id) return jsonError("AI Horde did not return a job ID.", 502);

  const deadline = Date.now() + Math.min(ctx.timeoutMs, 40_000);
  while (Date.now() < deadline) {
    await delay(2500);
    const pollRes = await fetchWithTimeout(
      `${base}/generate/status/${submitted.id}`,
      { method: "GET", headers: { "Client-Agent": "ZeroPool:1.0" } },
      10_000
    );
    if (!pollRes.ok) continue;
    const status = (await pollRes.json()) as {
      done?: boolean;
      faulted?: boolean;
      generations?: Array<{ img?: string }>;
    };
    if (status.faulted) return jsonError("AI Horde job faulted.", 502);
    if (status.done && status.generations?.[0]?.img) {
      return new Response(
        JSON.stringify({
          created: Math.floor(Date.now() / 1000),
          data: [{ url: status.generations[0].img, revised_prompt: prompt }],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }
  }

  return jsonError("AI Horde image job timed out waiting for volunteer worker.", 504, "timeout");
}

export async function callAiHordeText(ctx: AdapterCallContext): Promise<Response> {
  const input = (ctx.payload || {}) as {
    messages?: Array<{ role: string; content: string }>;
    max_tokens?: number;
  };
  const prompt = (input.messages || [])
    .map((m) => `${m.role.toUpperCase()}: ${typeof m.content === "string" ? m.content : ""}`)
    .join("\n") + "\nASSISTANT:";

  const base = buildBaseUrl(ctx.provider.baseUrl, ctx.customBaseUrl);
  const apiKey = ctx.apiKey || ctx.provider.placeholderKey || DEFAULT_ANON_KEY;

  const submitRes = await fetchWithTimeout(
    `${base}/generate/text/async`,
    {
      method: "POST",
      headers: {
        apikey: apiKey,
        "Content-Type": "application/json",
        "Client-Agent": "ZeroPool:1.0:https://github.com/NetherMite-Dev/ZeroPool",
      },
      body: JSON.stringify({
        prompt,
        params: { max_length: Math.min(input.max_tokens ?? 256, 512) },
      }),
    },
    15_000
  );

  if (!submitRes.ok) {
    return jsonError(`AI Horde text submit failed (${submitRes.status})`, submitRes.status);
  }
  const submitted = (await submitRes.json()) as { id?: string };
  if (!submitted.id) return jsonError("AI Horde did not return a text job ID.", 502);

  const deadline = Date.now() + Math.min(ctx.timeoutMs, 35_000);
  while (Date.now() < deadline) {
    await delay(2000);
    const pollRes = await fetchWithTimeout(
      `${base}/generate/text/status/${submitted.id}`,
      { method: "GET", headers: { "Client-Agent": "ZeroPool:1.0" } },
      10_000
    );
    if (!pollRes.ok) continue;
    const status = (await pollRes.json()) as {
      done?: boolean;
      faulted?: boolean;
      generations?: Array<{ text?: string }>;
    };
    if (status.faulted) return jsonError("AI Horde text job faulted.", 502);
    if (status.done && status.generations?.[0]?.text !== undefined) {
      return new Response(
        JSON.stringify({
          id: `chatcmpl-horde-${submitted.id}`,
          object: "chat.completion",
          created: Math.floor(Date.now() / 1000),
          model: ctx.model || "ai-horde",
          choices: [
            {
              index: 0,
              message: { role: "assistant", content: status.generations[0].text.trim() },
              finish_reason: "stop",
            },
          ],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }
  }

  return jsonError("AI Horde text job timed out waiting for volunteer worker.", 504, "timeout");
}
