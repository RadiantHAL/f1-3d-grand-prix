// Cloudflare Pages Function backed by SQLite (Cloudflare D1)
// Routes: GET /api/rooms | POST /api/rooms | PUT /api/rooms (join) | PATCH /api/rooms (host settings/start)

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
  "Access-Control-Allow-Methods": "GET, POST, PUT, PATCH, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, X-Host-Token",
};

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), { status, headers: JSON_HEADERS });
}

function generateHostToken(): string {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function timingSafeEqualStr(a: string, b: string): boolean {
  if (a.length !== b.length || a.length === 0) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

async function ensureRoomMetaTable(db: D1Database): Promise<void> {
  await db
    .prepare(
      `CREATE TABLE IF NOT EXISTS room_meta (
        code TEXT PRIMARY KEY,
        status TEXT NOT NULL DEFAULT 'waiting',
        settings_json TEXT,
        host_token_hash TEXT,
        updated_at INTEGER NOT NULL
      )`
    )
    .run();
  try {
    await db.prepare(`ALTER TABLE room_meta ADD COLUMN host_token_hash TEXT`).run();
  } catch {
    // Column already exists on migrated D1 databases
  }
}

async function ensurePlayerStateTable(db: D1Database): Promise<void> {
  await db
    .prepare(
      `CREATE TABLE IF NOT EXISTS room_player_state (
        code TEXT NOT NULL,
        username TEXT NOT NULL,
        team_id TEXT NOT NULL DEFAULT 'rossa',
        vehicle_id TEXT NOT NULL DEFAULT 'auto',
        ready INTEGER NOT NULL DEFAULT 0,
        meta_json TEXT,
        updated_at INTEGER NOT NULL,
        PRIMARY KEY (code, username)
      )`
    )
    .run();
  try {
    await db.prepare(`ALTER TABLE room_player_state ADD COLUMN meta_json TEXT`).run();
  } catch {
    // Column already exists on migrated D1 databases
  }
}

interface PlayerChoiceState {
  teamId: string;
  seat: 1 | 2;
  teamLocked?: boolean;
  vehicleId: string;
  vehicleCategory?: string;
  vehicleName?: string;
  carClass?: string;
  ready: boolean;
}

async function loadPlayerStates(
  db: D1Database,
  code: string
): Promise<Record<string, PlayerChoiceState>> {
  await ensurePlayerStateTable(db);
  const { results } = await db
    .prepare(
      `SELECT username, team_id, vehicle_id, ready, meta_json
       FROM room_player_state
       WHERE code = ?`
    )
    .bind(code)
    .all<{
      username: string;
      team_id: string;
      vehicle_id: string;
      ready: number;
      meta_json?: string | null;
    }>();
  const out: Record<string, PlayerChoiceState> = {};
  for (const row of results) {
    const vTag = String(row.vehicle_id || "");
    const isLegacySeatTag =
      vTag === "auto" || vTag === "" || vTag.startsWith("seat_1") || vTag.startsWith("seat_2");
    const meta = parseSettingsJson(row.meta_json) ?? {};
    const seat: 1 | 2 =
      Number(meta.seat) === 2 || vTag.startsWith("seat_2") ? 2 : 1;
    const teamLocked =
      typeof meta.teamLocked === "boolean" ? meta.teamLocked : vTag.endsWith("_lock");
    out[String(row.username).toLowerCase()] = {
      teamId: String(row.team_id || "rossa"),
      seat,
      teamLocked,
      vehicleId: isLegacySeatTag ? "f1" : vTag,
      vehicleCategory: typeof meta.vehicleCategory === "string" ? meta.vehicleCategory : undefined,
      vehicleName: typeof meta.vehicleName === "string" ? meta.vehicleName : undefined,
      carClass: typeof meta.carClass === "string" ? meta.carClass : undefined,
      ready: Boolean(row.ready),
    };
  }
  return out;
}

function parseSettingsJson(raw: unknown): Record<string, unknown> | null {
  if (typeof raw !== "string" || !raw) return null;
  try {
    const obj = JSON.parse(raw) as unknown;
    return obj && typeof obj === "object" ? (obj as Record<string, unknown>) : null;
  } catch {
    return null;
  }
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
    await ensureRoomMetaTable(db);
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
    const meta = await db
      .prepare(`SELECT status, settings_json FROM room_meta WHERE code = ? LIMIT 1`)
      .bind(singleCode)
      .first<{ status?: string; settings_json?: string | null }>();
    const playerStates = await loadPlayerStates(db, singleCode);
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
        status: meta?.status === "started" ? "started" : "waiting",
        settings: parseSettingsJson(meta?.settings_json),
        playerStates,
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

  const existingRoom = await db
    .prepare(`SELECT id FROM rooms WHERE code = ? LIMIT 1`)
    .bind(code)
    .first<{ id: string }>();
  if (existingRoom) {
    return json({ error: `Room "${code}" already exists` }, 409);
  }

  try {
    await db
      .prepare(
        `INSERT INTO rooms (id, name, code, visibility, password_hash, host, mode, max_drivers, partner_name, track_id, transport, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .bind(id, name, code, visibility, passHash, host, mode, maxDrivers, partnerName, trackId, transport, createdAt)
      .run();
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (/UNIQUE|constraint|already exists/i.test(msg)) {
      return json({ error: `Room "${code}" already exists` }, 409);
    }
    throw err;
  }

  const roomId = id;
  const hostToken = generateHostToken();
  const hostTokenHash = await hashPass(hostToken);
  const settingsObj =
    body.settings && typeof body.settings === "object"
      ? { ...(body.settings as Record<string, unknown>) }
      : null;
  if (settingsObj && typeof settingsObj.safetyCarId === "string") {
    settingsObj.safetyCarId = settingsObj.safetyCarId.trim().slice(0, 64);
  }

  try {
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

    await ensureRoomMetaTable(db);
    await ensurePlayerStateTable(db);
    await db.prepare(`DELETE FROM room_player_state WHERE code = ?`).bind(code).run();
    await db
      .prepare(
        `INSERT OR REPLACE INTO room_meta (code, status, settings_json, host_token_hash, updated_at)
         VALUES (?, 'waiting', ?, ?, ?)`
      )
      .bind(code, settingsObj ? JSON.stringify(settingsObj) : null, hostTokenHash, createdAt)
      .run();
  } catch (err) {
    // Roll back partial room creation so the room code is never left orphaned without a host token
    await db.prepare(`DELETE FROM room_player_state WHERE code = ?`).bind(code).run().catch(() => {});
    await db.prepare(`DELETE FROM room_meta WHERE code = ?`).bind(code).run().catch(() => {});
    await db.prepare(`DELETE FROM room_players WHERE room_id = ?`).bind(roomId).run().catch(() => {});
    await db.prepare(`DELETE FROM rooms WHERE id = ?`).bind(roomId).run().catch(() => {});
    throw err;
  }

  return json(
    {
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
        status: "waiting",
        settings: settingsObj,
        playerStates: {},
      },
      hostToken,
    },
    201
  );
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

  await ensureRoomMetaTable(db);
  const meta = await db
    .prepare(`SELECT status, settings_json FROM room_meta WHERE code = ? LIMIT 1`)
    .bind(code)
    .first<{ status?: string; settings_json?: string | null }>();
  const playerStates = await loadPlayerStates(db, code);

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
      status: meta?.status === "started" ? "started" : "waiting",
      settings: parseSettingsJson(meta?.settings_json),
      playerStates,
    },
  });
}

export async function onRequestPatch(ctx: PagesContext): Promise<Response> {
  const db = ctx.env.DB;
  if (!db) return json({ error: "D1 SQLite database binding (DB) not configured" }, 503);

  await ensureRoomMetaTable(db);
  await ensurePlayerStateTable(db);
  const body = (await ctx.request.json()) as Record<string, unknown>;
  const code = String(body.code ?? "").trim().toUpperCase();
  if (!code) return json({ error: "Room code required" }, 400);

  const room = await db
    .prepare(`SELECT id, host, track_id, max_drivers FROM rooms WHERE code = ? LIMIT 1`)
    .bind(code)
    .first<{ id: string; host: string; track_id: string; max_drivers: number }>();
  if (!room) return json({ error: `Room "${code}" not found` }, 404);

  // Any joined player may update their own vehicle pick & ready lock-in state
  if (body.playerState && typeof body.playerState === "object") {
    const ps = body.playerState as Record<string, unknown>;
    const username = String(ps.username ?? "").trim().slice(0, 24);
    if (!username) return json({ error: "username required in playerState" }, 400);
    const teamId = String(ps.teamId ?? "rossa").slice(0, 32);
    const seat: 1 | 2 = Number(ps.seat) === 2 ? 2 : 1;
    const teamLocked = Boolean(ps.teamLocked);
    const rawVehicleId = String(ps.vehicleId ?? "").trim().slice(0, 64);
    const vehicleCategory =
      typeof ps.vehicleCategory === "string" ? ps.vehicleCategory.trim().slice(0, 24) : undefined;
    const vehicleName =
      typeof ps.vehicleName === "string" ? ps.vehicleName.trim().slice(0, 64) : undefined;
    const carClass =
      typeof ps.carClass === "string" ? ps.carClass.trim().slice(0, 24) : undefined;
    const ready = Boolean(ps.ready ?? ps.isReady) ? 1 : 0;

    const metaRow = await db
      .prepare(`SELECT settings_json FROM room_meta WHERE code = ? LIMIT 1`)
      .bind(code)
      .first<{ settings_json?: string | null }>();
    const roomSettings = parseSettingsJson(metaRow?.settings_json);
    const activeDisc = String(roomSettings?.discipline ?? "f1").toLowerCase();

    // Enforce exclusive (teamId, seat) ONLY for F1 discipline
    if (activeDisc === "f1") {
      const existingStates = await loadPlayerStates(db, code);
      for (const [otherUser, otherState] of Object.entries(existingStates)) {
        if (otherUser.toLowerCase() === username.toLowerCase()) continue;
        if (otherState.teamId === teamId && otherState.seat === seat) {
          return json(
            { error: `Driver already taken by ${otherUser}`, takenBy: otherUser },
            409
          );
        }
      }
    }

    const storedVehicleId =
      rawVehicleId && rawVehicleId !== "f1" ? rawVehicleId : `seat_${seat}${teamLocked ? "_lock" : ""}`;
    const metaJson = JSON.stringify({
      seat,
      teamLocked,
      vehicleCategory,
      vehicleName,
      carClass,
    });

    await db
      .prepare(
        `INSERT OR REPLACE INTO room_player_state (code, username, team_id, vehicle_id, ready, meta_json, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      )
      .bind(code, username.toLowerCase(), teamId, storedVehicleId, ready, metaJson, Date.now())
      .run();
    const playerStates = await loadPlayerStates(db, code);
    return json({ ok: true, playerStates });
  }

  const hostReq = String(body.host ?? "").trim().toLowerCase();
  const incomingToken = (
    ctx.request.headers.get("X-Host-Token") ??
    (typeof body.hostToken === "string" ? body.hostToken : "")
  ).trim();

  const existing = await db
    .prepare(`SELECT status, settings_json, host_token_hash FROM room_meta WHERE code = ? LIMIT 1`)
    .bind(code)
    .first<{ status?: string; settings_json?: string | null; host_token_hash?: string | null }>();

  if (
    room.host.toLowerCase() !== hostReq ||
    !incomingToken ||
    !existing?.host_token_hash ||
    !timingSafeEqualStr(await hashPass(incomingToken), existing.host_token_hash)
  ) {
    return json({ error: "Valid host token required to update settings or start the race" }, 403);
  }

  const nextStatus =
    body.status === "started" || body.status === "waiting"
      ? body.status
      : existing?.status === "started"
        ? "started"
        : "waiting";
  const rawNextSettings =
    body.settings && typeof body.settings === "object"
      ? { ...(body.settings as Record<string, unknown>) }
      : parseSettingsJson(existing?.settings_json);
  if (rawNextSettings && typeof rawNextSettings.safetyCarId === "string") {
    rawNextSettings.safetyCarId = rawNextSettings.safetyCarId.trim().slice(0, 64);
  }
  if (rawNextSettings && rawNextSettings.rulebookId !== undefined) {
    const rb = String(rawNextSettings.rulebookId).trim().toUpperCase();
    rawNextSettings.rulebookId =
      rb === "F1" || rb === "GT" || rb === "ENDURANCE" || rb === "RALLY" || rb === "NASCAR"
        ? rb
        : "F1";
  }

  await db
    .prepare(
      `UPDATE room_meta SET status = ?, settings_json = ?, updated_at = ? WHERE code = ?`
    )
    .bind(nextStatus, rawNextSettings ? JSON.stringify(rawNextSettings) : null, Date.now(), code)
    .run();

  if (
    typeof body.trackId === "string" ||
    typeof body.maxDrivers === "number" ||
    typeof body.mode === "string"
  ) {
    const nextTrack = typeof body.trackId === "string" && body.trackId.trim() ? body.trackId.trim() : room.track_id;
    const nextMax =
      typeof body.maxDrivers === "number"
        ? Math.max(2, Math.min(22, Math.round(body.maxDrivers)))
        : Number(room.max_drivers);
    if (typeof body.mode === "string" && body.mode.trim()) {
      await db
        .prepare(`UPDATE rooms SET track_id = ?, max_drivers = ?, mode = ? WHERE code = ?`)
        .bind(nextTrack, nextMax, body.mode.trim().slice(0, 32), code)
        .run();
    } else {
      await db
        .prepare(`UPDATE rooms SET track_id = ?, max_drivers = ? WHERE code = ?`)
        .bind(nextTrack, nextMax, code)
        .run();
    }
  }

  return json({ ok: true, status: nextStatus, settings: rawNextSettings, mode: body.mode });
}
