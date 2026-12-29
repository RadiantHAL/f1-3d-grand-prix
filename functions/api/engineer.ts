// Cloudflare Pages Function proxy for Groq Race Engineer API
// Route: GET/POST /api/engineer — reads GROQ_API_KEY from Cloudflare Pages secrets (never exposed to clients)

interface Env {
  GROQ_API_KEY?: string;
  GROQ_MODEL?: string; // fast model
  GROQ_DEEP_MODEL?: string;
  ALLOWED_ORIGINS?: string;
}

interface PagesContext {
  request: Request;
  env: Env;
}

const MAX_BODY_BYTES = 16_384;
const MAX_MESSAGES = 12;
const MAX_MSG_CHARS = 4_000;
const MAX_TOTAL_CHARS = 8_000;
const RATE_WINDOW_MS = 60_000;
const RATE_LIMIT_WINDOW = 15;
const BURST_WINDOW_MS = 10_000;
const RATE_LIMIT_BURST = 4;

const ipBuckets = new Map<string, number[]>();

export function resetRateLimitForTests(): void {
  ipBuckets.clear();
}

export function isAllowedOrigin(origin: string | null, requestUrl: string, env: Env): boolean {
  if (!origin) return true; // non-browser or same-origin callers omitting Origin
  let parsed: URL;
  try {
    parsed = new URL(origin);
  } catch {
    return false;
  }
  const reqOrigin = new URL(requestUrl).origin;
  if (origin === reqOrigin) return true;
  if (origin === "https://f1-3d-grand-prix.pages.dev") return true;
  if (parsed.protocol === "https:" && parsed.hostname.endsWith(".f1-3d-grand-prix.pages.dev")) return true;
  if (
    parsed.protocol === "http:" &&
    (parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1")
  ) {
    return true;
  }
  const extra = (env.ALLOWED_ORIGINS ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  return extra.includes(origin);
}

function corsHeaders(origin: string | null, requestUrl: string, env: Env): Record<string, string> {
  const base: Record<string, string> = {
    "Content-Type": "application/json",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    Vary: "Origin",
  };
  if (origin && isAllowedOrigin(origin, requestUrl, env)) {
    base["Access-Control-Allow-Origin"] = origin;
  }
  return base;
}

function clientIp(request: Request): string {
  const cfIp = request.headers.get("CF-Connecting-IP")?.trim();
  if (cfIp) return cfIp;
  const xff = request.headers.get("X-Forwarded-For")?.split(",")[0]?.trim();
  return xff || "unknown";
}

function checkRateLimit(ip: string, now = Date.now()): { ok: boolean; retryAfterSec: number } {
  if (ipBuckets.size > 500) {
    for (const [k, stamps] of ipBuckets) {
      const recent = stamps.filter((t) => now - t < RATE_WINDOW_MS);
      if (recent.length === 0) ipBuckets.delete(k);
      else ipBuckets.set(k, recent);
    }
  }
  const stamps = (ipBuckets.get(ip) ?? []).filter((t) => now - t < RATE_WINDOW_MS);
  const burst = stamps.filter((t) => now - t < BURST_WINDOW_MS);
  if (burst.length >= RATE_LIMIT_BURST) {
    const waitMs = Math.max(1000, BURST_WINDOW_MS - (now - burst[0]));
    ipBuckets.set(ip, stamps);
    return { ok: false, retryAfterSec: Math.ceil(waitMs / 1000) };
  }
  if (stamps.length >= RATE_LIMIT_WINDOW) {
    const waitMs = Math.max(1000, RATE_WINDOW_MS - (now - stamps[0]));
    ipBuckets.set(ip, stamps);
    return { ok: false, retryAfterSec: Math.ceil(waitMs / 1000) };
  }
  stamps.push(now);
  ipBuckets.set(ip, stamps);
  return { ok: true, retryAfterSec: 0 };
}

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

function json(data: unknown, status = 200, headers?: Record<string, string>, extra?: Record<string, string>): Response {
  return new Response(JSON.stringify(data), { status, headers: { ...headers, ...extra } });
}

export async function onRequestOptions(ctx: PagesContext): Promise<Response> {
  const origin = ctx.request.headers.get("Origin");
  if (!isAllowedOrigin(origin, ctx.request.url, ctx.env)) {
    return new Response(null, { status: 403, headers: { Vary: "Origin" } });
  }
  return new Response(null, { status: 204, headers: corsHeaders(origin, ctx.request.url, ctx.env) });
}

export async function onRequestGet(ctx: PagesContext): Promise<Response> {
  const origin = ctx.request.headers.get("Origin");
  if (!isAllowedOrigin(origin, ctx.request.url, ctx.env)) {
    return json({ error: "Origin not allowed" }, 403, corsHeaders(null, ctx.request.url, ctx.env));
  }
  const configured = Boolean(ctx.env.GROQ_API_KEY && ctx.env.GROQ_API_KEY.trim().length > 0);
  return json(
    {
      ok: true,
      provider: "groq",
      configured,
      model: (ctx.env.GROQ_MODEL ?? DEFAULT_MODEL).trim() || DEFAULT_MODEL,
    },
    200,
    corsHeaders(origin, ctx.request.url, ctx.env)
  );
}

export async function onRequestPost(ctx: PagesContext): Promise<Response> {
  const origin = ctx.request.headers.get("Origin");
  const headers = corsHeaders(origin, ctx.request.url, ctx.env);
  if (!isAllowedOrigin(origin, ctx.request.url, ctx.env)) {
    return json({ error: "Origin not allowed" }, 403, headers);
  }

  const rl = checkRateLimit(clientIp(ctx.request));
  if (!rl.ok) {
    return json(
      { error: "Rate limit exceeded. Please wait before retrying." },
      429,
      headers,
      { "Retry-After": String(rl.retryAfterSec) }
    );
  }

  const contentLength = Number(ctx.request.headers.get("Content-Length") ?? 0);
  if (Number.isFinite(contentLength) && contentLength > MAX_BODY_BYTES) {
    return json({ error: `Payload too large (max ${MAX_BODY_BYTES} bytes)` }, 413, headers);
  }

  let rawBody: string;
  try {
    rawBody = await ctx.request.text();
  } catch {
    return json({ error: "Failed to read request body" }, 400, headers);
  }
  if (new TextEncoder().encode(rawBody).length > MAX_BODY_BYTES) {
    return json({ error: `Payload too large (max ${MAX_BODY_BYTES} bytes)` }, 413, headers);
  }

  let body: Record<string, unknown>;
  try {
    body = JSON.parse(rawBody) as Record<string, unknown>;
  } catch {
    return json({ error: "Invalid JSON body" }, 400, headers);
  }

  const messages = Array.isArray(body.messages) ? body.messages : [];
  if (messages.length === 0) {
    return json({ error: "messages array required" }, 400, headers);
  }
  if (messages.length > MAX_MESSAGES) {
    return json({ error: `Too many messages (max ${MAX_MESSAGES})` }, 400, headers);
  }
  let totalChars = 0;
  for (const m of messages as Array<{ content?: unknown }>) {
    const content = typeof m?.content === "string" ? m.content : "";
    if (content.length > MAX_MSG_CHARS) {
      return json({ error: `Message exceeds ${MAX_MSG_CHARS} characters` }, 413, headers);
    }
    totalChars += content.length;
    if (totalChars > MAX_TOTAL_CHARS) {
      return json({ error: `Total message content exceeds ${MAX_TOTAL_CHARS} characters` }, 413, headers);
    }
  }

  const apiKey = (ctx.env.GROQ_API_KEY ?? "").trim();
  if (!apiKey) {
    return json({ error: "GROQ_API_KEY secret not configured on server" }, 503, headers);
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
      return new Response(text, { status: res.status, headers });
    } catch (err) {
      failure = err instanceof Error ? err.message : failure;
    }
  }
  return json({ error: failure }, 502, headers);
}
