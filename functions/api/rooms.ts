// Cloudflare Pages Function backed by SQLite (Cloudflare D1)
// Routes: GET /api/rooms | POST /api/rooms | PUT /api/rooms (join, up to 22 players)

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
  "Access-Control-Allow-Methods": "GET, POST, PUT, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
};

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), { status, headers: JSON_HEADERS });
}

async function hashPass(password: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(password));
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export async function onRequestOptions(): Promise<Response> {
  return new Response(null, { status: 204, headers: JSON_HEADERS });
}

export async function onRequestGet(ctx: PagesContext): Promise<Response> {
  const db = ctx.env.DB;
  if (!db) return json({ error: "D1 SQLite database binding (DB) not configured" }, 503);

  const url = new URL(ctx.request.url);
  const singleCode = (url.searchParams.get("code") ?? "").trim().toUpperCase();
  if (singleCode) {
    const r = await db
      .prepare(
        `SELECT id, name, code, visibility, host, mode, max_drivers, partner_name, track_id, transport, created_at
         FROM rooms
         WHERE code = ?
         LIMIT 1`
      )
      .bind(singleCode)
      .first<Record<string, unknown>>();
    if (!r) return json({ error: `Room "${singleCode}" not found` }, 404);
    const { results: players } = await db
      .prepare(`SELECT username, seat FROM room_players WHERE room_id = ? ORDER BY seat ASC`)
      .bind(r.id)
      .all<{ username: string; seat: number }>();
    return json({
      room: {
        id: r.id,
        name: r.name,
        code: r.code,
        visibility: r.visibility,
        host: r.host,
        mode: r.mode,
        maxDrivers: Number(r.max_drivers),
        humanPlayers: players.map((p) => p.username),
        partnerName: r.partner_name ?? "",
        trackId: r.track_id ?? "monza_park",
        transport: r.transport ?? "webrtc_p2p",
        createdAt: Number(r.created_at),
      },
    });
  }

  const { results: rooms } = await db
    .prepare(
      `SELECT id, name, code, visibility, host, mode, max_drivers, partner_name, track_id, transport, created_at
       FROM rooms
       WHERE visibility = 'public'
       ORDER BY created_at DESC
       LIMIT 30`
    )
    .all<Record<string, unknown>>();

  const out = [];
  for (const r of rooms) {
    const { results: players } = await db
      .prepare(`SELECT username FROM room_players WHERE room_id = ? ORDER BY seat ASC`)
      .bind(r.id)
      .all<{ username: string }>();
    out.push({
      id: r.id,
      name: r.name,
      code: r.code,
      visibility: r.visibility,
      host: r.host,
      mode: r.mode,
      maxDrivers: Number(r.max_drivers),
      humanPlayers: players.map((p) => p.username),
      partnerName: r.partner_name ?? "",
      trackId: r.track_id ?? "monza_park",
      transport: r.transport ?? "webrtc_p2p",
      createdAt: Number(r.created_at),
    });
  }
  return json({ rooms: out });
}

export async function onRequestPost(ctx: PagesContext): Promise<Response> {
  const db = ctx.env.DB;
  if (!db) return json({ error: "D1 SQLite database binding (DB) not configured" }, 503);

  const body = (await ctx.request.json()) as Record<string, unknown>;
  const code = String(body.code ?? "").trim().toUpperCase().replace(/[^A-Z0-9_-]/g, "");
  if (!code) return json({ error: "Room code required" }, 400);

  const id = String(body.id ?? `room-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`);
  const name = String(body.name ?? `${body.host ?? "Driver"}'s Server`).slice(0, 48);
  const visibility = body.visibility === "private" ? "private" : "public";
  const host = String(body.host ?? "Host").slice(0, 24);
  const mode = String(body.mode ?? "gp_race");
  const maxDrivers = Math.max(2, Math.min(22, Math.round(Number(body.maxDrivers ?? 22))));
  const partnerName = String(body.partnerName ?? "").slice(0, 24);
  const trackId = String(body.trackId ?? "monza_park");
  const transport = String(body.transport ?? "webrtc_p2p");
  const createdAt = Date.now();
  const passTrim = String(body.password ?? "").trim();
  const passHash = passTrim ? await hashPass(passTrim) : null;

  await db
    .prepare(
      `INSERT INTO rooms (id, name, code, visibility, password_hash, host, mode, max_drivers, partner_name, track_id, transport, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(code) DO UPDATE SET
         name=excluded.name, visibility=excluded.visibility, password_hash=excluded.password_hash,
         mode=excluded.mode, max_drivers=excluded.max_drivers, partner_name=excluded.partner_name,
         track_id=excluded.track_id, transport=excluded.transport`
    )
    .bind(id, name, code, visibility, passHash, host, mode, maxDrivers, partnerName, trackId, transport, createdAt)
    .run();

  const saved = await db
    .prepare(`SELECT id FROM rooms WHERE code = ?`)
    .bind(code)
    .first<{ id: string }>();
  const roomId = saved?.id ?? id;

  await db
    .prepare(
      `INSERT OR IGNORE INTO room_players (room_id, username, seat, joined_at) VALUES (?, ?, 1, ?)`
    )
    .bind(roomId, host, createdAt)
    .run();

  if (partnerName) {
    await db
      .prepare(
        `INSERT OR IGNORE INTO room_players (room_id, username, seat, joined_at) VALUES (?, ?, 2, ?)`
      )
      .bind(roomId, partnerName, createdAt)
      .run();
  }

  return json({
    room: {
      id: roomId,
      name,
      code,
      visibility,
      host,
      mode,
      maxDrivers,
      humanPlayers: partnerName ? [host, partnerName] : [host],
      partnerName,
      trackId,
      transport,
      createdAt,
    },
  });
}

export async function onRequestPut(ctx: PagesContext): Promise<Response> {
  const db = ctx.env.DB;
  if (!db) return json({ error: "D1 SQLite database binding (DB) not configured" }, 503);

  const body = (await ctx.request.json()) as Record<string, unknown>;
  const code = String(body.code ?? "").trim().toUpperCase();
  const username = String(body.username ?? "Guest").trim().slice(0, 24) || "Guest";
  const password = String(body.password ?? "").trim();
  if (!code) return json({ error: "Room code required" }, 400);

  const room = await db
    .prepare(`SELECT * FROM rooms WHERE code = ?`)
    .bind(code)
    .first<Record<string, unknown>>();
  if (!room) return json({ error: `Room "${code}" not found` }, 404);

  if (room.visibility === "private" && room.password_hash) {
    const incomingHash = await hashPass(password);
    if (incomingHash !== room.password_hash) {
      return json({ error: "Incorrect private server password" }, 403);
    }
  }

  const { results: players } = await db
    .prepare(`SELECT username, seat FROM room_players WHERE room_id = ? ORDER BY seat ASC`)
    .bind(room.id)
    .all<{ username: string; seat: number }>();

  const maxDrivers = Math.max(2, Math.min(22, Number(room.max_drivers ?? 22)));
  const alreadyIn = players.some((p) => p.username.toLowerCase() === username.toLowerCase());
  if (!alreadyIn) {
    if (players.length >= maxDrivers) {
      return json({ error: `Room is full (${players.length}/${maxDrivers} players)` }, 409);
    }
    const maxSeat = players.reduce((m, p) => Math.max(m, Number(p.seat) || 0), 0);
    await db
      .prepare(`INSERT OR IGNORE INTO room_players (room_id, username, seat, joined_at) VALUES (?, ?, ?, ?)`)
      .bind(room.id, username, maxSeat + 1, Date.now())
      .run();
    players.push({ username, seat: maxSeat + 1 });
  }

  return json({
    room: {
      id: room.id,
      name: room.name,
      code: room.code,
      visibility: room.visibility,
      host: room.host,
      mode: room.mode,
      maxDrivers,
      humanPlayers: players.map((p) => p.username),
      partnerName: room.partner_name || (players[1]?.username ?? ""),
      trackId: room.track_id ?? "monza_park",
      transport: room.transport ?? "webrtc_p2p",
      createdAt: Number(room.created_at),
    },
  });
}
