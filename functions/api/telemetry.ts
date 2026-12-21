// Cloudflare Pages Function backed by SQLite (Cloudflare D1)
// Route: POST /api/telemetry — single round-trip upsert + peer fetch for cross-network car sync

interface D1PreparedStatement {
  bind(...values: unknown[]): D1PreparedStatement;
  all<T = Record<string, unknown>>(): Promise<{ results: T[] }>;
  run(): Promise<{ success: boolean }>;
}

interface D1Database {
  prepare(query: string): D1PreparedStatement;
}

interface Env {
  DB?: D1Database;
}

interface PagesContext {
  request: Request;
  env: Env;
}

const JSON_HEADERS = {
  "Content-Type": "application/json",
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
};

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), { status, headers: JSON_HEADERS });
}

async function ensureTelemetryTable(db: D1Database): Promise<void> {
  await db
    .prepare(
      `CREATE TABLE IF NOT EXISTS room_telemetry (
        code TEXT NOT NULL,
        username TEXT NOT NULL,
        seat INTEGER NOT NULL DEFAULT 1,
        team_id TEXT NOT NULL DEFAULT 'rossa',
        x REAL NOT NULL DEFAULT 0,
        y REAL NOT NULL DEFAULT 0,
        z REAL NOT NULL DEFAULT 0,
        yaw REAL NOT NULL DEFAULT 0,
        speed REAL NOT NULL DEFAULT 0,
        lap INTEGER NOT NULL DEFAULT 1,
        total_progress REAL NOT NULL DEFAULT 0,
        tire TEXT NOT NULL DEFAULT 'soft',
        updated_at INTEGER NOT NULL,
        PRIMARY KEY (code, username)
      )`
    )
    .run();
}

export async function onRequestOptions(): Promise<Response> {
  return new Response(null, { status: 204, headers: JSON_HEADERS });
}

export async function onRequestPost(ctx: PagesContext): Promise<Response> {
  const db = ctx.env.DB;
  if (!db) return json({ error: "D1 SQLite database binding (DB) not configured" }, 503);

  await ensureTelemetryTable(db);
  const body = (await ctx.request.json()) as Record<string, unknown>;
  const code = String(body.code ?? "").trim().toUpperCase();
  const username = String(body.username ?? "").trim().slice(0, 24);
  if (!code || !username) {
    return json({ error: "code and username required" }, 400);
  }

  const now = Date.now();
  const seat = Math.max(1, Math.min(22, Math.round(Number(body.seat ?? 1))));
  const teamId = String(body.teamId ?? "rossa").slice(0, 32);
  const x = Number.isFinite(Number(body.x)) ? Number(body.x) : 0;
  const y = Number.isFinite(Number(body.y)) ? Number(body.y) : 0;
  const z = Number.isFinite(Number(body.z)) ? Number(body.z) : 0;
  const yaw = Number.isFinite(Number(body.yaw)) ? Number(body.yaw) : 0;
  const speed = Number.isFinite(Number(body.speed)) ? Number(body.speed) : 0;
  const lap = Math.max(1, Math.round(Number(body.lap ?? 1)));
  const totalProgress = Number.isFinite(Number(body.totalProgress)) ? Number(body.totalProgress) : 0;
  const tire = String(body.tire ?? "soft").slice(0, 16);

  await db
    .prepare(
      `INSERT OR REPLACE INTO room_telemetry
       (code, username, seat, team_id, x, y, z, yaw, speed, lap, total_progress, tire, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .bind(code, username, seat, teamId, x, y, z, yaw, speed, lap, totalProgress, tire, now)
    .run();

  const cutoff = now - 15_000;
  const { results } = await db
    .prepare(
      `SELECT username, seat, team_id, x, y, z, yaw, speed, lap, total_progress, tire, updated_at
       FROM room_telemetry
       WHERE code = ? AND LOWER(username) != LOWER(?) AND updated_at > ?`
    )
    .bind(code, username, cutoff)
    .all<Record<string, unknown>>();

  const peers = results.map((r) => ({
    username: String(r.username),
    seat: Number(r.seat),
    teamId: String(r.team_id),
    x: Number(r.x),
    y: Number(r.y),
    z: Number(r.z),
    yaw: Number(r.yaw),
    speed: Number(r.speed),
    lap: Number(r.lap),
    totalProgress: Number(r.total_progress),
    tire: String(r.tire),
    updatedAt: Number(r.updated_at),
  }));

  return json({ ok: true, peers });
}
