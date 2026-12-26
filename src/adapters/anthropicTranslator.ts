import { randomUUID } from "node:crypto";

export interface AnthropicRequest {
  model?: string;
  system?: string | Array<{ type: string; text?: string }>;
  messages: Array<{
    role: "user" | "assistant";
    content: string | Array<{ type: string; text?: string; id?: string; name?: string; input?: unknown; tool_use_id?: string; content?: string }>;
  }>;
  max_tokens?: number;
  temperature?: number;
  top_p?: number;
  stop_sequences?: string[];
  tools?: Array<{ name: string; description?: string; input_schema?: Record<string, unknown> }>;
  stream?: boolean;
}

export function anthropicToOpenAiRequest(body: AnthropicRequest): Record<string, unknown> {
  const messages: Array<Record<string, unknown>> = [];

  if (typeof body.system === "string" && body.system.trim()) {
    messages.push({ role: "system", content: body.system });
  } else if (Array.isArray(body.system)) {
    const joined = body.system.map((b) => b.text || "").join("\n").trim();
    if (joined) messages.push({ role: "system", content: joined });
  }

  for (const m of body.messages || []) {
    if (typeof m.content === "string") {
      messages.push({ role: m.role, content: m.content });
      continue;
    }
    const textParts: string[] = [];
    const toolCalls: Array<Record<string, unknown>> = [];
    for (const block of m.content || []) {
      if (block.type === "text" && block.text) {
        textParts.push(block.text);
      } else if (block.type === "tool_use" && block.name) {
        toolCalls.push({
          id: block.id || `call_${randomUUID().slice(0, 8)}`,
          type: "function",
          function: { name: block.name, arguments: JSON.stringify(block.input ?? {}) },
        });
      } else if (block.type === "tool_result" && block.tool_use_id) {
        messages.push({
          role: "tool",
          tool_call_id: block.tool_use_id,
          content: typeof block.content === "string" ? block.content : JSON.stringify(block.content ?? ""),
        });
      }
    }
    if (textParts.length > 0 || toolCalls.length > 0) {
      messages.push({
        role: m.role,
        content: textParts.join("\n") || null,
        ...(toolCalls.length > 0 ? { tool_calls: toolCalls } : {}),
      });
    }
  }

  const tools = body.tools?.map((t) => ({
    type: "function",
    function: {
      name: t.name,
      description: t.description || "",
      parameters: t.input_schema || { type: "object", properties: {} },
    },
  }));

  return {
    model: body.model || "auto",
    messages,
    max_tokens: body.max_tokens ?? 1024,
    temperature: body.temperature,
    top_p: body.top_p,
    stop: body.stop_sequences,
    ...(tools && tools.length > 0 ? { tools } : {}),
    stream: false,
  };
}

export function openAiToAnthropicResponse(
  openaiJson: {
    id?: string;
    model?: string;
    choices?: Array<{
      message?: {
        content?: string | null;
        tool_calls?: Array<{ id?: string; function?: { name?: string; arguments?: string } }>;
      };
      finish_reason?: string | null;
    }>;
    usage?: { prompt_tokens?: number; completion_tokens?: number };
  },
  fallbackModel: string
): Record<string, unknown> {
  const choice = openaiJson.choices?.[0];
  const msg = choice?.message;
  const content: Array<Record<string, unknown>> = [];

  if (msg?.content) {
    content.push({ type: "text", text: msg.content });
  }
  for (const tc of msg?.tool_calls || []) {
    let parsedInput: unknown = {};
    try {
      parsedInput = tc.function?.arguments ? JSON.parse(tc.function.arguments) : {};
    } catch {
      parsedInput = { raw: tc.function?.arguments ?? "" };
    }
    content.push({
      type: "tool_use",
      id: tc.id || `toolu_${randomUUID().slice(0, 8)}`,
      name: tc.function?.name || "tool",
      input: parsedInput,
    });
  }
  if (content.length === 0) {
    content.push({ type: "text", text: "" });
  }

  const finishMap: Record<string, string> = {
    stop: "end_turn",
    length: "max_tokens",
    tool_calls: "tool_use",
  };

  return {
    id: `msg_${(openaiJson.id || randomUUID()).replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 24)}`,
    type: "message",
    role: "assistant",
    model: openaiJson.model || fallbackModel,
    content,
    stop_reason: finishMap[choice?.finish_reason || "stop"] || "end_turn",
    stop_sequence: null,
    usage: {
      input_tokens: openaiJson.usage?.prompt_tokens ?? 0,
      output_tokens: openaiJson.usage?.completion_tokens ?? 0,
    },
  };
}
