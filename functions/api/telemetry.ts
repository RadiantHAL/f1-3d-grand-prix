// Cloudflare Pages Function backed by SQLite (Cloudflare D1)
// Route: POST /api/telemetry — single round-trip upsert + peer fetch + host weather/clock sync

interface D1PreparedStatement {
  bind(...values: unknown[]): D1PreparedStatement;
  first<T = Record<string, unknown>>(): Promise<T | null>;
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
      `CREATE TABLE IF NOT EXISTS room_telemetry_v4 (
        code TEXT NOT NULL,
        username TEXT NOT NULL,
        seat INTEGER NOT NULL DEFAULT 1,
        team_id TEXT NOT NULL DEFAULT 'rossa',
        is_host INTEGER NOT NULL DEFAULT 0,
        x REAL NOT NULL DEFAULT 0,
        y REAL NOT NULL DEFAULT 0,
        z REAL NOT NULL DEFAULT 0,
        yaw REAL NOT NULL DEFAULT 0,
        speed REAL NOT NULL DEFAULT 0,
        lap INTEGER NOT NULL DEFAULT 1,
        lap_time REAL NOT NULL DEFAULT 0,
        best_lap REAL,
        total_progress REAL NOT NULL DEFAULT 0,
        tire TEXT NOT NULL DEFAULT 'soft',
        weather TEXT NOT NULL DEFAULT 'dry',
        session_time_left REAL NOT NULL DEFAULT 0,
        race_time REAL NOT NULL DEFAULT 0,
        session_idx INTEGER NOT NULL DEFAULT 0,
        phase_kind TEXT NOT NULL DEFAULT '',
        ai_snapshot TEXT,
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
  const seat = Number(body.seat) === 2 ? 2 : 1;
  const teamId = String(body.teamId ?? "rossa").slice(0, 32);
  const isHost = body.isHost ? 1 : 0;
  const x = Number.isFinite(Number(body.x)) ? Number(body.x) : 0;
  const y = Number.isFinite(Number(body.y)) ? Number(body.y) : 0;
  const z = Number.isFinite(Number(body.z)) ? Number(body.z) : 0;
  const yaw = Number.isFinite(Number(body.yaw)) ? Number(body.yaw) : 0;
  const speed = Number.isFinite(Number(body.speed)) ? Number(body.speed) : 0;
  const lap = Math.max(1, Math.round(Number(body.lap ?? 1)));
  const lapTime = Number.isFinite(Number(body.lapTime)) ? Number(body.lapTime) : 0;
  const bestLapRaw = body.bestLap;
  const bestLap =
    bestLapRaw !== null && bestLapRaw !== undefined && Number.isFinite(Number(bestLapRaw)) && Number(bestLapRaw) > 0
      ? Number(bestLapRaw)
      : null;
  const totalProgress = Number.isFinite(Number(body.totalProgress)) ? Number(body.totalProgress) : 0;
  const tire = String(body.tire ?? "soft").slice(0, 16);
  const wRaw = String(body.weather ?? "dry");
  const weather = wRaw === "wet" || wRaw === "damp" ? wRaw : "dry";
  const sessionTimeLeft = Number.isFinite(Number(body.sessionTimeLeft))
    ? Number(body.sessionTimeLeft)
    : 0;
  const raceTime = Number.isFinite(Number(body.raceTime)) ? Number(body.raceTime) : 0;
  const sessionIdx = Number.isFinite(Number(body.sessionIdx))
    ? Math.max(0, Math.round(Number(body.sessionIdx)))
    : 0;
  const phaseKind = String(body.phaseKind ?? "")
    .replace(/[^a-z0-9_]/gi, "")
    .slice(0, 24);

  let aiSnapshotText: string | null = null;
  if (isHost && body.aiSnapshot !== undefined && body.aiSnapshot !== null) {
    const rawSnap =
      typeof body.aiSnapshot === "string"
        ? body.aiSnapshot
        : Array.isArray(body.aiSnapshot)
          ? JSON.stringify(body.aiSnapshot)
          : null;
    if (rawSnap && rawSnap.length <= 16_384) {
      aiSnapshotText = rawSnap;
    }
  }

  await db
    .prepare(
      `INSERT OR REPLACE INTO room_telemetry_v4
       (code, username, seat, team_id, is_host, x, y, z, yaw, speed, lap, lap_time, best_lap, total_progress, tire, weather, session_time_left, race_time, session_idx, phase_kind, ai_snapshot, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .bind(
      code,
      username,
      seat,
      teamId,
      isHost,
      x,
      y,
      z,
      yaw,
      speed,
      lap,
      lapTime,
      bestLap,
      totalProgress,
      tire,
      weather,
      sessionTimeLeft,
      raceTime,
      sessionIdx,
      phaseKind,
      aiSnapshotText,
      now
    )
    .run();

  const cutoff = now - 15_000;
  const { results } = await db
    .prepare(
      `SELECT username, seat, team_id, is_host, x, y, z, yaw, speed, lap, lap_time, best_lap, total_progress, tire, weather, session_time_left, race_time, session_idx, phase_kind, updated_at
       FROM room_telemetry_v4
       WHERE code = ? AND LOWER(username) != LOWER(?) AND updated_at > ?`
    )
    .bind(code, username, cutoff)
    .all<Record<string, unknown>>();

  const peers = results.map((r) => ({
    username: String(r.username),
    seat: Number(r.seat) === 2 ? 2 : 1,
    teamId: String(r.team_id),
    isHost: Boolean(r.is_host),
    x: Number(r.x),
    y: Number(r.y),
    z: Number(r.z),
    yaw: Number(r.yaw),
    speed: Number(r.speed),
    lap: Number(r.lap),
    lapTime: Number(r.lap_time ?? 0),
    bestLap: r.best_lap !== null && r.best_lap !== undefined ? Number(r.best_lap) : null,
    totalProgress: Number(r.total_progress),
    tire: String(r.tire),
    weather: String(r.weather ?? "dry"),
    sessionTimeLeft: Number(r.session_time_left ?? 0),
    raceTime: Number(r.race_time ?? 0),
    sessionIdx: Number(r.session_idx ?? 0),
    phaseKind: String(r.phase_kind ?? ""),
    updatedAt: Number(r.updated_at),
  }));

  const hostRow = await db
    .prepare(
      `SELECT weather, session_time_left, race_time, session_idx, phase_kind, ai_snapshot, updated_at
       FROM room_telemetry_v4
       WHERE code = ? AND is_host = 1 AND updated_at > ?
       ORDER BY updated_at DESC
       LIMIT 1`
    )
    .bind(code, cutoff)
    .first<Record<string, unknown>>();

  let parsedAiSnapshot: unknown[] | null = null;
  if (hostRow && typeof hostRow.ai_snapshot === "string" && hostRow.ai_snapshot.length > 0) {
    try {
      const parsed: unknown = JSON.parse(hostRow.ai_snapshot);
      if (Array.isArray(parsed)) parsedAiSnapshot = parsed;
    } catch {
      parsedAiSnapshot = null;
    }
  }

  const hostSync = hostRow
    ? {
        weather:
          hostRow.weather === "wet" || hostRow.weather === "damp"
            ? hostRow.weather
            : "dry",
        sessionTimeLeft: Number(hostRow.session_time_left ?? 0),
        raceTime: Number(hostRow.race_time ?? 0),
        sessionIdx: Number(hostRow.session_idx ?? 0),
        phaseKind: String(hostRow.phase_kind ?? ""),
        aiSnapshot: parsedAiSnapshot,
        updatedAt: Number(hostRow.updated_at),
      }
    : null;

  return json({ ok: true, peers, hostSync });
}
