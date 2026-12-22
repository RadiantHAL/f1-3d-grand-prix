// Cloudflare Pages Function proxy for Groq Race Engineer API
// Route: GET/POST /api/engineer — reads GROQ_API_KEY from Cloudflare Pages secrets (never exposed to clients)

interface Env {
  GROQ_API_KEY?: string;
  GROQ_MODEL?: string;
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

  const model =
    typeof body.model === "string" && body.model.trim().length > 0
      ? body.model.trim()
      : (ctx.env.GROQ_MODEL ?? DEFAULT_MODEL).trim() || DEFAULT_MODEL;
  const temperature = Number.isFinite(Number(body.temperature))
    ? Math.max(0, Math.min(1.2, Number(body.temperature)))
    : 0.4;
  const maxTokens = Number.isFinite(Number(body.max_tokens))
    ? Math.max(16, Math.min(512, Math.round(Number(body.max_tokens))))
    : 220;

  try {
    const res = await fetch("https://api.groq.com/openai/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        messages,
        temperature,
        max_tokens: maxTokens,
        reasoning_effort: model.includes("gpt-oss") ? "low" : undefined,
        stream: false,
      }),
    });
    const text = await res.text();
    return new Response(text, { status: res.status, headers: JSON_HEADERS });
  } catch (err) {
    return json(
      { error: err instanceof Error ? err.message : "Groq upstream error" },
      502
    );
  }
}
