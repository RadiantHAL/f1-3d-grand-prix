// Cloudflare Pages Function proxy for Groq Race Engineer API
// Route: GET/POST /api/engineer — reads GROQ_API_KEY from Cloudflare Pages secrets (never exposed to clients)

interface Env {
  GROQ_API_KEY?: string;
  GROQ_MODEL?: string; // fast model
  GROQ_DEEP_MODEL?: string;
}

interface PagesContext {
  request: Request;
  env: Env;
}

const JSON_HEADERS = {
  "Content-Type": "application/json",
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
};

const DEFAULT_MODEL = "openai/gpt-oss-20b";
const DEEP_MODEL = "qwen/qwen3.8-27b";
const DEEP_TIMEOUT_MS = 2500;
const FAST_TIMEOUT_MS = 6000;

const ROUTINE = /\b(gap|interval|lap count|what lap|laps? (left|remaining)|position|status|radio check|hello|thanks|copy)\b/i;
const DEEP = /\b(strategy|weather|rain|forecast|tyres?|tires?|compound|pit|box|undercut|overcut|stint|degradation|cliff|double.?stack|why|should (i|we))\b/i;

/** Routine wins only when nothing strategic is also asked. */
export function routeIntent(question: string): "fast" | "deep" {
  if (DEEP.test(question)) return "deep";
  if (ROUTINE.test(question)) return "fast";
  return question.trim().split(/\s+/).length > 14 ? "deep" : "fast";
}

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), { status, headers: JSON_HEADERS });
}

export async function onRequestOptions(): Promise<Response> {
  return new Response(null, { status: 204, headers: JSON_HEADERS });
}

export async function onRequestGet(ctx: PagesContext): Promise<Response> {
  const configured = Boolean(ctx.env.GROQ_API_KEY && ctx.env.GROQ_API_KEY.trim().length > 0);
  return json({
    ok: true,
    provider: "groq",
    configured,
    model: (ctx.env.GROQ_MODEL ?? DEFAULT_MODEL).trim() || DEFAULT_MODEL,
  });
}

export async function onRequestPost(ctx: PagesContext): Promise<Response> {
  const apiKey = (ctx.env.GROQ_API_KEY ?? "").trim();
  if (!apiKey) {
    return json({ error: "GROQ_API_KEY secret not configured on server" }, 503);
  }

  let body: Record<string, unknown>;
  try {
    body = (await ctx.request.json()) as Record<string, unknown>;
  } catch {
    return json({ error: "Invalid JSON body" }, 400);
  }

  const messages = Array.isArray(body.messages) ? body.messages : [];
  if (messages.length === 0) {
    return json({ error: "messages array required" }, 400);
  }

  // The server picks the model from intent; client-sent model names are ignored.
  const last = [...(messages as Array<{ role?: string; content?: unknown }>)].reverse().find((m) => m?.role === "user");
  const fast = (ctx.env.GROQ_MODEL ?? "").trim() || DEFAULT_MODEL;
  const deep = (ctx.env.GROQ_DEEP_MODEL ?? "").trim() || DEEP_MODEL;
  const models = routeIntent(String(last?.content ?? "")) === "deep" ? [deep, fast] : [fast];
  const temperature = Number.isFinite(Number(body.temperature))
    ? Math.max(0, Math.min(1.2, Number(body.temperature)))
    : 0.4;
  const maxTokens = Number.isFinite(Number(body.max_tokens))
    ? Math.max(16, Math.min(512, Math.round(Number(body.max_tokens))))
    : 220;

  let failure = "Groq upstream error";
  for (const [n, model] of models.entries()) {
    const isLast = n === models.length - 1;
    try {
      const res = await fetch("https://api.groq.com/openai/v1/chat/completions", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
        signal: AbortSignal.timeout(isLast ? FAST_TIMEOUT_MS : DEEP_TIMEOUT_MS),
        body: JSON.stringify({
          model,
          messages,
          temperature,
          max_tokens: maxTokens,
          reasoning_effort: model.includes("gpt-oss") ? "low" : model.includes("qwen") ? "none" : undefined,
          stream: false,
        }),
      });
      const text = await res.text();
      if (!res.ok && !isLast) continue;
      return new Response(text, { status: res.status, headers: JSON_HEADERS });
    } catch (err) {
      failure = err instanceof Error ? err.message : failure;
    }
  }
  return json({ error: failure }, 502);
}
