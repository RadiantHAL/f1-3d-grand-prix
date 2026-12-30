export type MpGameMode = "gp_race" | "race_weekend" | "team_career" | "driver_only" | "mario_kart";
export type MpDiscipline =
  | "f1"
  | "f2"
  | "f3"
  | "indycar"
  | "formula_e"
  | "gt3"
  | "gt4"
  | "cup"
  | "nascar"
  | "tcr"
  | "supercars"
  | "lmp2"
  | "rally"
  | "endurance";
export type MpVisibility = "public" | "private";
export type MpTransportMode = "webrtc_p2p" | "supabase_realtime" | "local_db";

export interface MpRoomSettings {
  gameMode?: MpGameMode;
  discipline?: MpDiscipline;
  f1Era?: 2025 | 2026;
  laps?: number;
  aiGridFill?: boolean;
  practiceCount: 0 | 1 | 2 | 3;
  qualiCount: 0 | 1 | 2 | 3;
  aiDifficulty: string;
  aiDifficultyLevel?: number;
  aiMode?: "STD" | "AGGRO + TOW" | string;
  sprintEnabled: boolean;
  formationLapEnabled: boolean;
  weatherMode: string;
  weatherSeed?: number;
  forecastAccuracy?: "perfect" | "approximate";
  resolvedWeather?: "dry" | "damp" | "wet";
  safetyCarId?: string;
  rulebookId?: "F1" | "GT" | "ENDURANCE" | "RALLY" | "NASCAR";
  startedAt?: number;
  trackId: string;
}

export type MpAiCarSnapshot = [
  teamId: string,
  seat: number,
  x: number,
  y: number,
  z: number,
  yaw: number,
  speed: number,
  lap: number,
  lapTime: number,
  bestLap: number | null,
  totalProgress: number,
  tire: string,
  tireWear: number,
  pitting: number,
  finished: number
];

export interface MpHostSync {
  weather: "dry" | "damp" | "wet";
  sessionTimeLeft: number;
  raceTime: number;
  sessionIdx?: number;
  phaseKind?: string;
  aiSnapshot?: MpAiCarSnapshot[] | null;
  updatedAt: number;
}

export interface MpPeerTelemetry {
  username: string;
  seat: number;
  teamId: string;
  isHost?: boolean;
  x: number;
  y: number;
  z: number;
  yaw: number;
  speed: number;
  lap: number;
  lapTime: number;
  bestLap: number | null;
  totalProgress: number;
  tire: string;
  weather?: string;
  sessionTimeLeft?: number;
  raceTime?: number;
  updatedAt: number;
}

export interface MpPlayerChoiceState {
  teamId: string;
  seat?: 1 | 2;
  teamLocked?: boolean;
  vehicleId: string;
  vehicleCategory?: string;
  vehicleName?: string;
  carClass?: string;
  ready: boolean;
}

export interface MpServerRoom {
  id: string;
  name: string;
  code: string;
  visibility: MpVisibility;
  password?: string;
  host: string;
  mode: MpGameMode;
  maxDrivers: number; // 2..22
  humanPlayers: string[];
  partnerName: string;
  trackId: string;
  transport: MpTransportMode;
  createdAt: number;
  status?: "waiting" | "started";
  settings?: MpRoomSettings | null;
  playerStates?: Record<string, MpPlayerChoiceState>;
}

export interface MpDbConfig {
  supabaseUrl: string;
  supabaseAnonKey: string;
}

const DB_ROOMS_KEY = "f1_mp_db_rooms_v1";
const DB_TELEMETRY_KEY = "f1_mp_db_telemetry_v1";
const DB_CFG_KEY = "f1_mp_db_cfg_v1";
const DB_HOST_TOKENS_KEY = "f1_mp_host_tokens_v1";

const sessionHostTokens = new Map<string, string>();

function saveHostToken(code: string, token: string): void {
  const key = code.trim().toUpperCase();
  sessionHostTokens.set(key, token);
  const tokens = safeReadJson<Record<string, string>>(DB_HOST_TOKENS_KEY, {});
  tokens[key] = token;
  safeWriteJson(DB_HOST_TOKENS_KEY, tokens);
}

function getHostToken(code: string): string {
  const key = code.trim().toUpperCase();
  const inMem = sessionHostTokens.get(key);
  if (inMem) return inMem;
  const tokens = safeReadJson<Record<string, string>>(DB_HOST_TOKENS_KEY, {});
  return tokens[key] ?? "";
}

function safeReadJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function safeWriteJson(key: string, val: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(val));
  } catch {
    // Ignore storage quota errors
  }
}

function defaultSeedRooms(): MpServerRoom[] {
  return [
    {
      id: "seed-monza-pub",
      name: "Monza Public GP — Open Grid",
      code: "MONZA-01",
      visibility: "public",
      host: "RACE_CTRL",
      mode: "gp_race",
      maxDrivers: 22,
      humanPlayers: ["RACE_CTRL"],
      partnerName: "",
      trackId: "monza",
      transport: "webrtc_p2p",
      createdAt: Date.now() - 300_000,
    },
    {
      id: "seed-spa-coop",
      name: "Spa Co-op Team Career",
      code: "SPA-COOP",
      visibility: "public",
      host: "APEX_LEAD",
      mode: "team_career",
      maxDrivers: 16,
      humanPlayers: ["APEX_LEAD"],
      partnerName: "PARTNER_2",
      trackId: "spa",
      transport: "supabase_realtime",
      createdAt: Date.now() - 180_000,
    },
    {
      id: "seed-mario-pub",
      name: "Mario Kart Chaos (No Flags)",
      code: "MK-CHAOS",
      visibility: "public",
      host: "TURBO_K",
      mode: "mario_kart",
      maxDrivers: 12,
      humanPlayers: ["TURBO_K"],
      partnerName: "",
      trackId: "monaco",
      transport: "webrtc_p2p",
      createdAt: Date.now() - 90_000,
    },
  ];
}

export class MultiplayerBackend {
  private bc: BroadcastChannel | null = null;
  private peerConn: RTCPeerConnection | null = null;
  private dataChannel: RTCDataChannel | null = null;
  private activeRoom: MpServerRoom | null = null;
  private onPeerMsg: ((msg: unknown) => void) | null = null;
  private lastBroadcastAt = 0;

  public cfg: MpDbConfig;

  constructor() {
    const stored = safeReadJson<Partial<MpDbConfig>>(DB_CFG_KEY, {});
    const env = (import.meta as unknown as { env?: Record<string, string | undefined> }).env ?? {};
    this.cfg = {
      supabaseUrl: (stored.supabaseUrl || env.VITE_SUPABASE_URL || "").trim().replace(/\/+$/, ""),
      supabaseAnonKey: (stored.supabaseAnonKey || env.VITE_SUPABASE_ANON_KEY || "").trim(),
    };
    const existing = safeReadJson<MpServerRoom[]>(DB_ROOMS_KEY, []);
    if (existing.length === 0) {
      safeWriteJson(DB_ROOMS_KEY, defaultSeedRooms());
    }
  }

  public saveConfig(url: string, anonKey: string): void {
    this.cfg = {
      supabaseUrl: url.trim().replace(/\/+$/, ""),
      supabaseAnonKey: anonKey.trim(),
    };
    safeWriteJson(DB_CFG_KEY, this.cfg);
  }

  public hasSupabase(): boolean {
    return Boolean(this.cfg.supabaseUrl && this.cfg.supabaseAnonKey);
  }

  public getDeploymentGuide(): string {
    return (
      "Best Deployment: Cloudflare Pages + Cloudflare D1 (SQLite) for up to 22-player lobbies " +
      "(zero raw WebSocket server needed — WebRTC DataChannels handle P2P sync, optional Durable Objects for 22-player relay)."
    );
  }

  public async listPublicServers(): Promise<MpServerRoom[]> {
    const localRooms = safeReadJson<MpServerRoom[]>(DB_ROOMS_KEY, []);
    let merged = [...localRooms];

    // 1) Try Cloudflare D1 (SQLite) Pages Function first when deployed
    try {
      const d1Res = await fetch("/api/rooms", { headers: { Accept: "application/json" } });
      if (d1Res.ok) {
        const payload = (await d1Res.json()) as { rooms?: MpServerRoom[] };
        if (Array.isArray(payload.rooms) && payload.rooms.length > 0) {
          const seen = new Set(payload.rooms.map((x) => x.code));
          merged = [...payload.rooms, ...localRooms.filter((x) => !seen.has(x.code))];
        }
      }
    } catch {
      // Running locally without Pages Functions — fall back silently
    }

    if (this.hasSupabase()) {
      try {
        const res = await fetch(
          `${this.cfg.supabaseUrl}/rest/v1/f1_rooms?visibility=eq.public&order=created_at.desc&limit=25`,
          {
            headers: {
              apikey: this.cfg.supabaseAnonKey,
              Authorization: `Bearer ${this.cfg.supabaseAnonKey}`,
            },
          }
        );
        if (res.ok) {
          const rows = (await res.json()) as Array<Record<string, unknown>>;
          const remote: MpServerRoom[] = rows.map((r) => ({
            id: String(r.id ?? r.code ?? Math.random().toString(36).slice(2)),
            name: String(r.name ?? "Public F1 Server"),
            code: String(r.code ?? "F1-PUB"),
            visibility: r.visibility === "private" ? "private" : "public",
            host: String(r.host ?? "HOST"),
            mode: (r.mode as MpGameMode) || "gp_race",
            maxDrivers: Math.max(2, Math.min(22, Number(r.max_drivers ?? 22))),
            humanPlayers: Array.isArray(r.human_players)
              ? r.human_players.map(String)
              : [String(r.host ?? "HOST")],
            partnerName: String(r.partner_name ?? ""),
            trackId: String(r.track_id ?? "monza"),
            transport: (r.transport as MpTransportMode) || "supabase_realtime",
            createdAt: Number(new Date(String(r.created_at ?? Date.now())).getTime()) || Date.now(),
          }));
          const seen = new Set(remote.map((x) => x.code));
          merged = [...remote, ...merged.filter((x) => !seen.has(x.code))];
        }
      } catch {
        // Fall back to local DB silently
      }
    }

    return merged
      .filter((r) => r.visibility === "public")
      .sort((a, b) => b.createdAt - a.createdAt);
  }

  public async createRoom(input: Omit<MpServerRoom, "id" | "createdAt">): Promise<MpServerRoom> {
    const cleanCode = input.code.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, "") || `F1-${Math.floor(100 + Math.random() * 899)}`;
    const room: MpServerRoom = {
      ...input,
      code: cleanCode,
      maxDrivers: Math.max(2, Math.min(22, Math.round(input.maxDrivers))),
      id: `room-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      createdAt: Date.now(),
    };

    // Sync to Cloudflare D1 (SQLite) when deployed BEFORE mutating local room store
    let res: Response | null = null;
    try {
      res = await fetch("/api/rooms", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(room),
      });
    } catch {
      // Offline / Vite dev without Functions — fall through to local fallback DB write
    }
    if (res) {
      if (res.status === 409) {
        const err = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(err.error || `Room "${room.code}" already exists`);
      }
      if (res.ok) {
        const payload = (await res.json().catch(() => ({}))) as { hostToken?: string };
        if (payload.hostToken) saveHostToken(room.code, payload.hostToken);
      }
    }

    const existing = safeReadJson<MpServerRoom[]>(DB_ROOMS_KEY, []).filter((r) => r.code !== room.code);
    existing.unshift(room);
    safeWriteJson(DB_ROOMS_KEY, existing.slice(0, 40));

    if (this.hasSupabase()) {
      try {
        await fetch(`${this.cfg.supabaseUrl}/rest/v1/f1_rooms`, {
          method: "POST",
          headers: {
            apikey: this.cfg.supabaseAnonKey,
            Authorization: `Bearer ${this.cfg.supabaseAnonKey}`,
            "Content-Type": "application/json",
            Prefer: "return=minimal",
          },
          body: JSON.stringify({
            id: room.id,
            name: room.name,
            code: room.code,
            visibility: room.visibility,
            password_hash: room.password ? btoa(room.password) : null,
            host: room.host,
            mode: room.mode,
            max_drivers: room.maxDrivers,
            human_players: room.humanPlayers,
            partner_name: room.partnerName,
            track_id: room.trackId,
            transport: room.transport,
          }),
        });
      } catch {
        // Stored locally in fallback DB
      }
    }

    return room;
  }

  public async fetchRoomByCode(code: string): Promise<MpServerRoom | null> {
    const cleanCode = code.trim().toUpperCase();
    if (!cleanCode) return null;
    try {
      const res = await fetch(`/api/rooms?code=${encodeURIComponent(cleanCode)}`, {
        headers: { Accept: "application/json" },
        cache: "no-store",
      });
      if (res.ok) {
        const payload = (await res.json()) as { room?: MpServerRoom };
        if (payload.room) return payload.room;
      }
    } catch {
      // Fallback to local DB when running offline / Vite dev without Pages Functions
    }
    const all = safeReadJson<MpServerRoom[]>(DB_ROOMS_KEY, []);
    return all.find((r) => r.code.toUpperCase() === cleanCode) ?? null;
  }

  public async syncTelemetry(
    payload: Omit<MpPeerTelemetry, "updatedAt"> & {
      code: string;
      sessionIdx?: number;
      phaseKind?: string;
      aiSnapshot?: MpAiCarSnapshot[];
    }
  ): Promise<{ peers: MpPeerTelemetry[]; hostSync: MpHostSync | null }> {
    const cleanCode = payload.code.trim().toUpperCase();
    if (!cleanCode || !payload.username.trim()) return { peers: [], hostSync: null };
    try {
      const res = await fetch("/api/telemetry", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        cache: "no-store",
        body: JSON.stringify({ ...payload, code: cleanCode }),
      });
      if (!res.ok) return { peers: [], hostSync: null };
      const data = (await res.json()) as {
        peers?: MpPeerTelemetry[];
        hostSync?: MpHostSync | null;
      };
      return {
        peers: Array.isArray(data.peers) ? data.peers : [],
        hostSync: data.hostSync ?? null,
      };
    } catch {
      return { peers: [], hostSync: null };
    }
  }

  public async updatePlayerState(
    code: string,
    username: string,
    state: MpPlayerChoiceState
  ): Promise<{ ok: boolean; playerStates?: Record<string, MpPlayerChoiceState>; error?: string }> {
    const cleanCode = code.trim().toUpperCase();
    const userKey = username.trim().toLowerCase();
    if (!cleanCode || !userKey) return { ok: false, error: "Missing room or driver name" };

    // Try Cloudflare D1 first so exclusive 409 lock is authoritative cross-network
    try {
      const res = await fetch("/api/rooms", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          code: cleanCode,
          playerState: { username: username.trim(), ...state },
        }),
      });
      if (res.ok) {
        const payload = (await res.json()) as { playerStates?: Record<string, MpPlayerChoiceState> };
        this.notifyRoomUpdated(cleanCode);
        return { ok: true, playerStates: payload.playerStates };
      }
      if (res.status === 409 || res.status === 400 || res.status === 404) {
        const ct = res.headers.get("content-type") ?? "";
        if (ct.includes("application/json")) {
          const err = (await res.json().catch(() => ({}))) as { error?: string };
          if (err.error) {
            return { ok: false, error: err.error };
          }
        }
        // Non-JSON 404 (e.g. Vite dev server without Pages Functions) — fall through to local DB
      }
    } catch {
      // Offline / local fallback below
    }

    // Local fallback DB (checks exclusivity ONLY for F1 discipline)
    const all = safeReadJson<MpServerRoom[]>(DB_ROOMS_KEY, []);
    let conflict: string | null = null;
    let localStates: Record<string, MpPlayerChoiceState> = {};
    const targetSeat = state.seat === 2 ? 2 : 1;
    const next = all.map((r) => {
      if (r.code.toUpperCase() !== cleanCode) return r;
      const activeDisc = (r.settings?.discipline ?? "f1").toLowerCase();
      const curStates = r.playerStates ?? {};
      if (activeDisc === "f1") {
        for (const [otherUser, otherState] of Object.entries(curStates)) {
          if (otherUser.toLowerCase() === userKey) continue;
          const otherSeat = otherState.seat === 2 ? 2 : 1;
          if (otherState.teamId === state.teamId && otherSeat === targetSeat) {
            conflict = otherUser;
            return r;
          }
        }
      }
      localStates = {
        ...curStates,
        [userKey]: { ...state, seat: targetSeat },
      };
      return { ...r, playerStates: localStates };
    });
    if (conflict) {
      return { ok: false, error: `Driver already taken by ${conflict}` };
    }
    safeWriteJson(DB_ROOMS_KEY, next);
    this.notifyRoomUpdated(cleanCode);
    return { ok: true, playerStates: localStates };
  }

  public notifyRoomEvent(code: string, type: string): void {
    const cleanCode = code.trim().toUpperCase();
    if (!cleanCode || typeof BroadcastChannel === "undefined") return;
    try {
      const msg = { type, code: cleanCode, t: Date.now() };
      if (this.bc && this.activeRoom?.code.toUpperCase() === cleanCode) {
        this.bc.postMessage(msg);
      } else {
        const tmp = new BroadcastChannel(`f1_rtc_room_${cleanCode}`);
        tmp.postMessage(msg);
        tmp.close();
      }
    } catch {
      // Ignore BroadcastChannel errors
    }
  }

  public notifyRoomUpdated(code: string): void {
    this.notifyRoomEvent(code, "room-updated");
  }

  public async updateRoomMeta(
    code: string,
    host: string,
    patch: {
      status?: "waiting" | "started";
      mode?: MpGameMode;
      settings?: MpRoomSettings;
      trackId?: string;
      maxDrivers?: number;
    }
  ): Promise<boolean> {
    const cleanCode = code.trim().toUpperCase();
    if (!cleanCode) return false;
    // Update local fallback DB immediately
    const all = safeReadJson<MpServerRoom[]>(DB_ROOMS_KEY, []);
    const next = all.map((r) => {
      if (r.code.toUpperCase() !== cleanCode) return r;
      return {
        ...r,
        status: patch.status ?? r.status,
        mode: patch.mode ?? r.mode,
        settings: patch.settings ?? r.settings,
        trackId: patch.trackId ?? r.trackId,
        maxDrivers: patch.maxDrivers ?? r.maxDrivers,
      };
    });
    safeWriteJson(DB_ROOMS_KEY, next);
    this.notifyRoomUpdated(cleanCode);
    try {
      const hostToken = getHostToken(cleanCode);
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (hostToken) headers["X-Host-Token"] = hostToken;
      const res = await fetch("/api/rooms", {
        method: "PATCH",
        headers,
        body: JSON.stringify({ code: cleanCode, host, hostToken: hostToken || undefined, ...patch }),
      });
      return res.ok;
    } catch {
      return false;
    }
  }

  public async joinRoom(
    code: string,
    password: string,
    username: string
  ): Promise<{ ok: boolean; room?: MpServerRoom; msg: string }> {
    const cleanCode = code.trim().toUpperCase();
    if (!cleanCode) return { ok: false, msg: "Enter a room code." };

    // 1) Try Cloudflare D1 (SQLite) Pages Function first
    try {
      const d1Res = await fetch("/api/rooms", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code: cleanCode, password, username }),
      });
      if (d1Res.ok) {
        const payload = (await d1Res.json()) as { room?: MpServerRoom };
        if (payload.room) {
          return { ok: true, room: payload.room, msg: `Joined ${payload.room.name} (${payload.room.code}) [SQLite D1].` };
        }
      } else if (d1Res.status === 403 || d1Res.status === 409) {
        const err = (await d1Res.json().catch(() => ({}))) as { error?: string };
        return { ok: false, msg: err.error || "Cannot join room." };
      }
    } catch {
      // Running locally without Pages Functions — fall back silently
    }

    const all = safeReadJson<MpServerRoom[]>(DB_ROOMS_KEY, []);
    let found = all.find((r) => r.code.toUpperCase() === cleanCode);

    if (!found && this.hasSupabase()) {
      try {
        const res = await fetch(
          `${this.cfg.supabaseUrl}/rest/v1/f1_rooms?code=eq.${encodeURIComponent(cleanCode)}&limit=1`,
          {
            headers: {
              apikey: this.cfg.supabaseAnonKey,
              Authorization: `Bearer ${this.cfg.supabaseAnonKey}`,
            },
          }
        );
        if (res.ok) {
          const rows = (await res.json()) as Array<Record<string, unknown>>;
          if (rows[0]) {
            const r = rows[0];
            found = {
              id: String(r.id ?? cleanCode),
              name: String(r.name ?? cleanCode),
              code: String(r.code ?? cleanCode),
              visibility: r.visibility === "private" ? "private" : "public",
              password: r.password_hash ? atob(String(r.password_hash)) : undefined,
              host: String(r.host ?? "HOST"),
              mode: (r.mode as MpGameMode) || "gp_race",
              maxDrivers: Math.max(2, Math.min(22, Number(r.max_drivers ?? 22))),
              humanPlayers: Array.isArray(r.human_players) ? r.human_players.map(String) : [],
              partnerName: String(r.partner_name ?? ""),
              trackId: String(r.track_id ?? "monza"),
              transport: (r.transport as MpTransportMode) || "supabase_realtime",
              createdAt: Date.now(),
            };
          }
        }
      } catch {
        // Ignore network error
      }
    }

    if (!found) {
      return {
        ok: false,
        msg: `Room "${cleanCode}" not found yet. Ask the host to click "Create & Host Server" first and share the exact code.`,
      };
    }
    if (found.visibility === "private" && found.password && found.password !== password) {
      return { ok: false, msg: "Incorrect private server password." };
    }
    if (!found.humanPlayers.includes(username)) {
      found.humanPlayers.push(username);
      if (!found.partnerName && (found.mode === "team_career" || found.mode === "driver_only")) {
        found.partnerName = username;
      }
      safeWriteJson(
        DB_ROOMS_KEY,
        all.map((r) => (r.code === found!.code ? { ...found!, playerStates: r.playerStates ?? found!.playerStates } : r))
      );
      this.notifyRoomUpdated(cleanCode);
    }
    return { ok: true, room: found, msg: `Joined ${found.name} (${found.code}).` };
  }

  public deleteRoom(id: string): void {
    const next = safeReadJson<MpServerRoom[]>(DB_ROOMS_KEY, []).filter((r) => r.id !== id);
    safeWriteJson(DB_ROOMS_KEY, next);
  }

  public connectTransport(room: MpServerRoom, onPeerMsg?: (msg: unknown) => void): string {
    this.disconnect();
    this.activeRoom = room;
    this.onPeerMsg = onPeerMsg ?? null;

    // Cross-tab / same-browser ultra-low-latency signaling channel
    if (typeof BroadcastChannel !== "undefined") {
      this.bc = new BroadcastChannel(`f1_rtc_room_${room.code}`);
      this.bc.onmessage = (ev) => {
        if (this.onPeerMsg) this.onPeerMsg(ev.data);
        // Handle WebRTC SDP signaling offer/answer automatically when two tabs join
        const d = ev.data as { type?: string; sdp?: RTCSessionDescriptionInit } | null;
        if (d?.type === "rtc-offer" && d.sdp && this.peerConn && this.peerConn.signalingState === "stable") {
          void this.peerConn
            .setRemoteDescription(d.sdp)
            .then(() => this.peerConn!.createAnswer())
            .then((ans) => this.peerConn!.setLocalDescription(ans))
            .then(() => {
              this.bc?.postMessage({ type: "rtc-answer", sdp: this.peerConn?.localDescription });
            })
            .catch(() => {});
        } else if (d?.type === "rtc-answer" && d.sdp && this.peerConn && this.peerConn.signalingState === "have-local-offer") {
          void this.peerConn.setRemoteDescription(d.sdp).catch(() => {});
        }
      };
    }

    // Replace raw WebSocket with WebRTC DataChannel (UDP-like unordered, 0 retransmits)
    if (room.transport === "webrtc_p2p" && typeof RTCPeerConnection !== "undefined") {
      try {
        this.peerConn = new RTCPeerConnection({
          iceServers: [{ urls: "stun:stun.l.google.com:19302" }],
        });
        this.dataChannel = this.peerConn.createDataChannel("f1-telemetry", {
          ordered: false,
          maxRetransmits: 0,
        });
        this.dataChannel.onmessage = (ev) => {
          try {
            const parsed = JSON.parse(String(ev.data));
            if (this.onPeerMsg) this.onPeerMsg(parsed);
          } catch {
            // Ignore malformed packet
          }
        };
        this.peerConn.ondatachannel = (ev) => {
          ev.channel.onmessage = (mev) => {
            try {
              const parsed = JSON.parse(String(mev.data));
              if (this.onPeerMsg) this.onPeerMsg(parsed);
            } catch {
              // Ignore
            }
          };
        };
        void this.peerConn
          .createOffer()
          .then((offer) => this.peerConn!.setLocalDescription(offer))
          .then(() => {
            this.bc?.postMessage({ type: "rtc-offer", sdp: this.peerConn?.localDescription });
          })
          .catch(() => {});
        return `WebRTC DataChannel (UDP P2P) ACTIVE • Room ${room.code}`;
      } catch {
        return `BroadcastChannel Fallback ACTIVE • Room ${room.code}`;
      }
    }

    if (room.transport === "supabase_realtime") {
      return this.hasSupabase()
        ? `Supabase Postgres + Realtime ACTIVE • Room ${room.code}`
        : `Local DB + BroadcastChannel ACTIVE (Add Supabase keys for cloud sync) • Room ${room.code}`;
    }

    return `Local DB + BroadcastChannel ACTIVE • Room ${room.code}`;
  }

  public broadcastState(payload: Record<string, unknown>): void {
    if (!this.activeRoom) return;
    const now = performance.now();
    if (now - this.lastBroadcastAt < 65) return; // ~15 Hz telemetry packets
    this.lastBroadcastAt = now;

    const packet = { ...payload, roomCode: this.activeRoom.code, t: Date.now() };
    const encoded = JSON.stringify(packet);

    if (this.dataChannel && this.dataChannel.readyState === "open") {
      try {
        this.dataChannel.send(encoded);
      } catch {
        // Ignore send drop
      }
    }
    if (this.bc) {
      try {
        this.bc.postMessage(packet);
      } catch {
        // Ignore
      }
    }
    // Keep latest telemetry snapshot in DB
    safeWriteJson(DB_TELEMETRY_KEY, packet);
  }

  public disconnect(): void {
    try {
      this.dataChannel?.close();
      this.peerConn?.close();
      this.bc?.close();
    } catch {
      // Ignore close errors
    }
    this.dataChannel = null;
    this.peerConn = null;
    this.bc = null;
    this.activeRoom = null;
    this.onPeerMsg = null;
  }
}
