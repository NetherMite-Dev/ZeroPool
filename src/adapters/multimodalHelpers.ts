export async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs: number
): Promise<Response> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    return await fetch(url, {
      ...init,
      signal: ctrl.signal,
    });
  } finally {
    clearTimeout(timer);
  }
}

export function jsonError(message: string, status: number, code = "upstream_error"): Response {
  return new Response(
    JSON.stringify({
      error: {
        message,
        type: "zeropool_error",
        code,
      },
    }),
    {
      status,
      headers: { "Content-Type": "application/json" },
    }
  );
}

export function buildBaseUrl(defaultBase: string, customBase: string | null): string {
  return (customBase || defaultBase).replace(/\/+$/, "");
}
