/**
 * 22-car batched F1 AI physics mirror (1:1 parity with `scripts/ai/env_f1_22car.py`),
 * deterministic fallback controller, difficulty scaling, seeded PRNG, car state
 * classifier (`PUSH | SAVE | TOW | DEFEND | BOX | LIMP`), and JSONL telemetry logger.
 */

export const F1_AI_NUM_CARS = 22;
export const F1_AI_NUM_TEAMS = 11;
export const F1_AI_OBS_DIM = 32;
export const F1_AI_ACT_DIM = 4;
export const F1_AI_TEAM_OBS_DIM = 24;
export const F1_AI_TEAM_ACT_DIM = 8;
export const F1_AI_SCHEMA_VERSION = "1.0.0";
export const F1_AI_SCHEMA_V2_VERSION = "2.0.0";

export type F1DifficultyTier = "EASY" | "MEDIUM" | "HARD" | "EXPERT" | "LEGEND";
export type F1SessionMode = "RACE" | "QUALI_OUTLAP" | "QUALI_PUSH" | "RACE_START_LAUNCH";
export type F1RaceControlState = "GREEN" | "YELLOW" | "VSC" | "SC" | "RED";
export type F1WeatherState = "DRY" | "DAMP" | "WET";
export type F1CarAiState = "PUSH" | "SAVE" | "TOW" | "DEFEND" | "BOX" | "LIMP";

export interface F1DifficultyProfile {
  latencySteps: number;
  brakeMargin: number;
  steerNoise: number;
  throttleCap: number;
  decisionLag: number;
}

export const DIFFICULTY_PROFILES: Record<F1DifficultyTier, F1DifficultyProfile> = {
  EASY: { latencySteps: 4, brakeMargin: 0.24, steerNoise: 0.09, throttleCap: 0.86, decisionLag: 6 },
  MEDIUM: { latencySteps: 2, brakeMargin: 0.14, steerNoise: 0.05, throttleCap: 0.93, decisionLag: 4 },
  HARD: { latencySteps: 1, brakeMargin: 0.07, steerNoise: 0.025, throttleCap: 0.97, decisionLag: 2 },
  EXPERT: { latencySteps: 0, brakeMargin: 0.03, steerNoise: 0.012, throttleCap: 0.995, decisionLag: 1 },
  LEGEND: { latencySteps: 0, brakeMargin: 0.0, steerNoise: 0.004, throttleCap: 1.0, decisionLag: 0 },
};

const COMPOUND_GRIP = [1.06, 1.0, 0.94, 0.92, 0.86];
const COMPOUND_WEAR_RATE = [1.38, 1.0, 0.72, 1.15, 1.05];

// Exact parity with DRIVER_PERSONALITIES in scripts/ai/env_f1_22car.py
export const DRIVER_PERSONALITIES: ReadonlyArray<[number, number, number, number]> = [
  [0.92, 0.78, 0.95, 0.88], [0.76, 0.80, 0.72, 0.70],
  [0.88, 0.86, 0.92, 0.82], [0.85, 0.82, 0.88, 0.79],
  [0.84, 0.84, 0.86, 0.74], [0.80, 0.87, 0.81, 0.72],
  [0.82, 0.85, 0.84, 0.80], [0.79, 0.74, 0.78, 0.68],
  [0.90, 0.91, 0.90, 0.92], [0.68, 0.73, 0.66, 0.65],
  [0.77, 0.78, 0.76, 0.73], [0.71, 0.72, 0.69, 0.64],
  [0.78, 0.81, 0.79, 0.75], [0.81, 0.83, 0.77, 0.76],
  [0.74, 0.75, 0.73, 0.69], [0.72, 0.76, 0.70, 0.67],
  [0.70, 0.86, 0.75, 0.78], [0.75, 0.74, 0.72, 0.66],
  [0.83, 0.77, 0.74, 0.81], [0.73, 0.79, 0.71, 0.69],
  [0.76, 0.80, 0.77, 0.74], [0.69, 0.75, 0.68, 0.65],
];

export interface F1TrackData {
  id: string;
  halfW: Float32Array;
  cumS: Float32Array;
  totalLen: number;
  curv: Float32Array;
  direction: string;
  pitEntryP: number;
  pitExitP: number;
  pitSpeedLimit: number;
  drsZones: Array<[number, number]>;
}

export interface F1Batch22State {
  s: Float32Array;
  lat: Float32Array;
  speed: Float32Array;
  yawErr: Float32Array;
  lap: Int32Array;
  tyreWear: Float32Array;
  tyreTemp: Float32Array;
  compound: Int32Array;
  ers: Float32Array;
  fuel: Float32Array;
  wingDmg: Float32Array;
  puncture: Float32Array;
  flatSpot: Float32Array;
  kerbStrikes: Float32Array;
  inPit: Float32Array;
  pitTimer: Float32Array;
  pitStops: Int32Array;
  penaltiesS: Float32Array;
  collisions: Float32Array;
  aeroMode: Float32Array;
  overtakeOn: Float32Array;
  prevSteer: Float32Array;
  prevBrake: Float32Array;
  prevLat: Float32Array;
  totalDist: Float32Array;
  launchClutch: Float32Array;
}

export interface F1AiSchema {
  schemaVersion: string;
  driver: {
    modelPath: string;
    architecture?: string;
    inputName: string;
    hiddenInputName?: string;
    outputName: string;
    hiddenOutputName?: string;
    inputShape: [number, number];
    hiddenShape?: [number, number];
    outputShape: [number, number];
    resetHiddenOn?: string[];
    normalizationBakedInGraph?: boolean;
    features: string[];
    normMean: number[];
    normStd: number[];
  };
  team: {
    modelPath: string;
    architecture?: string;
    inputName: string;
    outputName: string;
    inputShape: [number, number];
    outputShape: [number, number];
    normalizationBakedInGraph?: boolean;
    features: string[];
    normMean: number[];
    normStd: number[];
  };
}

export function validateAiSchema(schema: unknown): { ok: true; schema: F1AiSchema } | { ok: false; reason: string } {
  if (!schema || typeof schema !== "object") return { ok: false, reason: "Schema is missing or not an object" };
  const s = schema as Partial<F1AiSchema>;
  const isV1 = s.schemaVersion === F1_AI_SCHEMA_VERSION;
  const isV2 = s.schemaVersion === F1_AI_SCHEMA_V2_VERSION;
  if (!isV1 && !isV2) {
    return {
      ok: false,
      reason: `Schema version mismatch: got ${String(s.schemaVersion)}, expected ${F1_AI_SCHEMA_VERSION} or ${F1_AI_SCHEMA_V2_VERSION}`,
    };
  }
  if (
    !s.driver ||
    s.driver.inputShape?.[0] !== F1_AI_NUM_CARS ||
    s.driver.inputShape?.[1] !== F1_AI_OBS_DIM ||
    s.driver.outputShape?.[0] !== F1_AI_NUM_CARS ||
    s.driver.outputShape?.[1] !== F1_AI_ACT_DIM
  ) {
    return { ok: false, reason: "Driver tensor shape mismatch" };
  }
  if (isV2) {
    if (
      !s.driver.hiddenInputName ||
      !s.driver.hiddenOutputName ||
      s.driver.hiddenShape?.[0] !== F1_AI_NUM_CARS ||
      !(s.driver.hiddenShape?.[1] > 0)
    ) {
      return { ok: false, reason: "Driver v2 GRU hidden-state shape/names invalid" };
    }
  }
  if (
    !s.team ||
    s.team.inputShape?.[0] !== F1_AI_NUM_TEAMS ||
    s.team.inputShape?.[1] !== F1_AI_TEAM_OBS_DIM ||
    s.team.outputShape?.[0] !== F1_AI_NUM_TEAMS ||
    s.team.outputShape?.[1] !== F1_AI_TEAM_ACT_DIM
  ) {
    return { ok: false, reason: "Team tensor shape mismatch" };
  }
  return { ok: true, schema: s as F1AiSchema };
}

/** Deterministic Mulberry32 PRNG for seeded replays & difficulty steering jitter. */
export function createSeededRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function posMod(x: number, m: number): number {
  const r = x % m;
  return r < 0 ? r + m : r;
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

export function loadTrackDataFromMeta(trackId: string, meta: Record<string, unknown>): F1TrackData {
  const raw = (meta.spline ?? meta.racingLine ?? meta.centerline ?? []) as Array<Record<string, unknown> | number[]>;
  const xy: Array<[number, number]> = [];
  const hwArr: number[] = [];
  for (const item of raw) {
    if (Array.isArray(item) && item.length >= 2) {
      xy.push([Number(item[0]), Number(item[item.length - 1])]);
      hwArr.push(6.5);
    } else if (item && typeof item === "object") {
      const obj = item as Record<string, unknown>;
      const pos = (obj.pos ?? obj.position) as number[] | undefined;
      if (pos && pos.length >= 3) {
        xy.push([Number(pos[0]), Number(pos[2])]);
        const wl = Number(obj.wl ?? 6.5);
        const wr = Number(obj.wr ?? 6.5);
        hwArr.push(clamp(0.5 * (wl + wr), 4.5, 11.0));
      }
    }
  }
  const n = xy.length;
  const cumS = new Float32Array(n);
  const curv = new Float32Array(n);
  const halfW = Float32Array.from(hwArr);
  let totalLen = 0;
  for (let i = 0; i < n; i++) {
    cumS[i] = totalLen;
    const nxt = xy[(i + 1) % n];
    const prv = xy[(i - 1 + n) % n];
    const segLen = Math.hypot(nxt[0] - xy[i][0], nxt[1] - xy[i][1]);
    totalLen += segLen;
    const v1x = xy[i][0] - prv[0];
    const v1z = xy[i][1] - prv[1];
    const v2x = nxt[0] - xy[i][0];
    const v2z = nxt[1] - xy[i][1];
    const l1 = Math.max(Math.hypot(v1x, v1z), 1e-4);
    const l2 = Math.max(Math.hypot(v2x, v2z), 1e-4);
    const cross = (v1x * v2z - v1z * v2x) / (l1 * l2);
    const dot = clamp((v1x * v2x + v1z * v2z) / (l1 * l2), -1, 1);
    curv[i] = Math.atan2(cross, dot) / Math.max(0.5 * (l1 + l2), 0.5);
  }
  const pit = (meta.pitLane ?? {}) as Record<string, unknown>;
  const rawZones = (meta.drsZones ?? [[0.18, 0.3], [0.58, 0.72]]) as Array<[number, number]>;
  const drsZones = rawZones.filter((z) => Array.isArray(z) && z.length === 2).map((z) => [Number(z[0]), Number(z[1])] as [number, number]);
  return {
    id: trackId,
    halfW,
    cumS,
    totalLen,
    curv,
    direction: String(meta.direction ?? "CW"),
    pitEntryP: Number(pit.entryProgress ?? 0.92),
    pitExitP: Number(pit.exitProgress ?? 0.07),
    pitSpeedLimit: Number(pit.speedLimitKmh ?? 80) / 3.6,
    drsZones,
  };
}

function interpTrack(track: F1TrackData, sVal: number): [number, number] {
  const sWrap = posMod(sVal, track.totalLen);
  const cum = track.cumS;
  let lo = 0;
  let hi = cum.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (cum[mid] <= sWrap) lo = mid;
    else hi = mid - 1;
  }
  return [track.halfW[lo], track.curv[lo]];
}

export function makeInitialBatch22State(
  track: F1TrackData,
  rulesYear = 2026,
  sessionMode: F1SessionMode = "RACE",
  weather: F1WeatherState = "DRY",
): F1Batch22State {
  const s = new Float32Array(F1_AI_NUM_CARS);
  const lat = new Float32Array(F1_AI_NUM_CARS);
  const speed = new Float32Array(F1_AI_NUM_CARS);
  const compound = new Int32Array(F1_AI_NUM_CARS);
  const ers = new Float32Array(F1_AI_NUM_CARS);
  const fuel = new Float32Array(F1_AI_NUM_CARS);
  const temp = new Float32Array(F1_AI_NUM_CARS);
  const totalDist = new Float32Array(F1_AI_NUM_CARS);
  const comp0 = weather === "DAMP" ? 3 : weather === "WET" ? 4 : 1;
  for (let i = 0; i < F1_AI_NUM_CARS; i++) {
    s[i] = posMod(track.totalLen - 10 - i * 8, track.totalLen);
    lat[i] = i % 2 === 0 ? -2.2 : 2.2;
    speed[i] = sessionMode === "RACE_START_LAUNCH" ? 0 : 22;
    compound[i] = comp0;
    ers[i] = rulesYear === 2026 ? 0.9 : 0.85;
    fuel[i] = 100;
    temp[i] = 88;
    totalDist[i] = -10 - i * 8;
  }
  return {
    s,
    lat,
    speed,
    yawErr: new Float32Array(F1_AI_NUM_CARS),
    lap: new Int32Array(F1_AI_NUM_CARS),
    tyreWear: new Float32Array(F1_AI_NUM_CARS),
    tyreTemp: temp,
    compound,
    ers,
    fuel,
    wingDmg: new Float32Array(F1_AI_NUM_CARS),
    puncture: new Float32Array(F1_AI_NUM_CARS),
    flatSpot: new Float32Array(F1_AI_NUM_CARS),
    kerbStrikes: new Float32Array(F1_AI_NUM_CARS),
    inPit: new Float32Array(F1_AI_NUM_CARS),
    pitTimer: new Float32Array(F1_AI_NUM_CARS),
    pitStops: new Int32Array(F1_AI_NUM_CARS),
    penaltiesS: new Float32Array(F1_AI_NUM_CARS),
    collisions: new Float32Array(F1_AI_NUM_CARS),
    aeroMode: new Float32Array(F1_AI_NUM_CARS),
    overtakeOn: new Float32Array(F1_AI_NUM_CARS),
    prevSteer: new Float32Array(F1_AI_NUM_CARS),
    prevBrake: new Float32Array(F1_AI_NUM_CARS),
    prevLat: lat.slice(),
    totalDist,
    launchClutch: new Float32Array(F1_AI_NUM_CARS),
  };
}

export interface StepOptions {
  dt?: number;
  rulesYear?: number;
  raceControl?: F1RaceControlState;
  weather?: F1WeatherState;
  sessionMode?: F1SessionMode;
  towAggro?: number;
  boxRequest?: Float32Array;
  targetCompound?: Int32Array;
}

/** Exact TypeScript mirror of `step_physics_22` in `scripts/ai/env_f1_22car.py`. */
export function stepF1Batch22(
  state: F1Batch22State,
  actions: Float32Array, // flat [22 * 4]
  track: F1TrackData,
  opts: StepOptions = {},
): F1Batch22State {
  const dt = opts.dt ?? 0.05;
  const rulesYear = opts.rulesYear ?? 2026;
  const raceControl = opts.raceControl ?? "GREEN";
  const weather = opts.weather ?? "DRY";
  const sessionMode = opts.sessionMode ?? "RACE";
  const towAggro = opts.towAggro ?? 1.0;
  const total = track.totalLen;

  const s = state.s.slice();
  const lat = state.lat.slice();
  const speed = state.speed.slice();
  const yawErr = state.yawErr.slice();
  const lap = state.lap.slice();
  const wear = state.tyreWear.slice();
  const temp = state.tyreTemp.slice();
  const comp = state.compound.slice();
  const ers = state.ers.slice();
  const fuel = state.fuel.slice();
  const wingDmg = state.wingDmg.slice();
  const puncture = state.puncture.slice();
  const flatSpot = state.flatSpot.slice();
  const kerbStrikes = state.kerbStrikes.slice();
  const inPit = state.inPit.slice();
  const pitTimer = state.pitTimer.slice();
  const pitStops = state.pitStops.slice();
  const penalties = state.penaltiesS.slice();
  const collisions = state.collisions.slice();
  const aeroMode = new Float32Array(F1_AI_NUM_CARS);
  const overtakeOn = new Float32Array(F1_AI_NUM_CARS);
  const prevSteer = new Float32Array(F1_AI_NUM_CARS);
  const prevBrake = new Float32Array(F1_AI_NUM_CARS);
  const prevLat = state.lat.slice();
  const totalDist = state.totalDist.slice();
  const launchClutch = state.launchClutch.slice();

  const hw = new Float32Array(F1_AI_NUM_CARS);
  const curv = new Float32Array(F1_AI_NUM_CARS);
  const curvAhead = new Float32Array(F1_AI_NUM_CARS);
  const gapAhead = new Float32Array(F1_AI_NUM_CARS).fill(999);
  const latAhead = new Float32Array(F1_AI_NUM_CARS);
  const speedAhead = new Float32Array(F1_AI_NUM_CARS).fill(99);

  for (let i = 0; i < F1_AI_NUM_CARS; i++) {
    const [hwi, ci] = interpTrack(track, s[i]);
    const [, ca] = interpTrack(track, s[i] + Math.max(25, speed[i] * 0.9));
    hw[i] = hwi;
    curv[i] = ci;
    curvAhead[i] = ca;
    if (inPit[i] <= 0.5) {
      let best = 999;
      let bj = -1;
      for (let j = 0; j < F1_AI_NUM_CARS; j++) {
        if (j === i || inPit[j] > 0.5) continue;
        const ds = posMod(s[j] - s[i], total);
        if (ds < best) {
          best = ds;
          bj = j;
        }
      }
      if (bj >= 0) {
        gapAhead[i] = best;
        latAhead[i] = lat[bj];
        speedAhead[i] = speed[bj];
      }
    }
  }

  const rcGreen = raceControl === "GREEN";
  const rcCap = raceControl === "YELLOW" ? 62 : raceControl === "VSC" ? 52 : raceControl === "SC" ? 40 : raceControl === "RED" ? 0 : 120;
  const pitLimit = track.pitSpeedLimit;

  for (let i = 0; i < F1_AI_NUM_CARS; i++) {
    const steer = clamp(actions[i * 4 + 0], -1, 1);
    const throttle = clamp(actions[i * 4 + 1], 0, 1);
    const brake = clamp(actions[i * 4 + 2], 0, 1);
    const aeroReq = clamp(actions[i * 4 + 3], 0, 1);
    prevSteer[i] = steer;
    prevBrake[i] = brake;

    const c = comp[i];
    const pers = DRIVER_PERSONALITIES[i];
    const wGrip =
      weather === "DRY"
        ? c <= 2 ? 1.0 : 0.78
        : weather === "DAMP"
          ? c === 3 ? 0.93 : c === 4 ? 0.84 : 0.74
          : c === 4 ? 0.86 : c === 3 ? 0.76 : 0.56;
    const wetBonus = weather === "DRY" ? 0 : (pers[2] - 0.7) * 0.14;
    const dirtyOk = gapAhead[i] > 3.5 && gapAhead[i] < 25 && Math.abs(lat[i] - latAhead[i]) < 3.2 && inPit[i] < 0.5;
    const dirtyAir = dirtyOk ? 1 - gapAhead[i] / 25 : 0;
    const rawGrip = Math.max(0.32, COMPOUND_GRIP[c] * (wGrip + wetBonus) * (1 - 0.28 * wear[i]) * (1 - 0.22 * wingDmg[i]) * (1 - 0.45 * puncture[i]));
    const baseGrip = Math.max(0.32, rawGrip * (1 - 0.06 * dirtyAir));

    const towOk = gapAhead[i] > 3.5 && gapAhead[i] < 48 && Math.abs(lat[i] - latAhead[i]) < 2.6 && inPit[i] < 0.5;
    const towGain = towOk ? (0.045 + 0.025 * towAggro) * (1 - gapAhead[i] / 52) : 0;

    const inBraking = brake > 0.18 || Math.abs(curvAhead[i]) > 0.011;
    let aeroBoost = 0;
    let ersDrain = 0;
    if (rulesYear === 2026) {
      const straightOk = Math.abs(curv[i]) < 0.0045 && Math.abs(curvAhead[i]) < 0.006 && !inBraking && inPit[i] < 0.5;
      aeroMode[i] = aeroReq > 0.35 && straightOk && rcGreen ? 1 : 0;
      overtakeOn[i] = aeroReq > 0.62 && gapAhead[i] < 38 && ers[i] > 0.08 && !inBraking && rcGreen && inPit[i] < 0.5 ? 1 : 0;
      aeroBoost = aeroMode[i] * 0.065 + overtakeOn[i] * 0.095;
      ersDrain = overtakeOn[i] * 0.055 * dt;
    } else {
      const prog = posMod(s[i], total) / total;
      let inDrs = false;
      for (const [a, b] of track.drsZones) {
        if (a <= b ? prog >= a && prog <= b : prog >= a || prog <= b) {
          inDrs = true;
          break;
        }
      }
      aeroMode[i] = aeroReq > 0.35 && inDrs && gapAhead[i] < 85 && !inBraking && rcGreen && inPit[i] < 0.5 ? 1 : 0;
      overtakeOn[i] = aeroReq > 0.72 && ers[i] > 0.12 && !inBraking && rcGreen && inPit[i] < 0.5 ? 1 : 0;
      aeroBoost = aeroMode[i] * 0.075 + overtakeOn[i] * 0.055;
      ersDrain = overtakeOn[i] * 0.045 * dt;
    }

    ers[i] = clamp(ers[i] - ersDrain + (brake > 0.15 ? 0.032 * brake * dt : 0.008 * dt), 0, 1);

    let effThrottle = throttle;
    if (sessionMode === "RACE_START_LAUNCH") {
      launchClutch[i] = clamp(launchClutch[i] + dt * 0.65, 0, 1);
      const wheelspinGuard = speed[i] < 18 && throttle > 0.92 ? 0.84 : 1.0;
      effThrottle = throttle * (0.45 + 0.55 * launchClutch[i]) * wheelspinGuard;
    }

    const topSpeed = (rulesYear === 2026 ? 91 : 93) * (1 + aeroBoost + towGain) * (1 - 0.12 * wingDmg[i] - 0.35 * puncture[i]);
    let engineAccel = (12.8 - 0.015 * fuel[i]) * (1 + 0.35 * overtakeOn[i]) * (1 - 0.25 * puncture[i]);
    if (rulesYear === 2026 && speed[i] > 80.5 && overtakeOn[i] < 0.5 && inPit[i] < 0.5) {
      engineAccel *= Math.max(0.68, 1 - (speed[i] - 80.5) * 0.018);
    }
    const drag = 0.00145 * speed[i] * speed[i] * (1 - 0.22 * aeroMode[i]);
    const brakeDec = 28.5 * baseGrip * brake;
    let ax = engineAccel * effThrottle - drag - brakeDec;

    if (opts.boxRequest && opts.boxRequest[i] > 0.5 && inPit[i] < 0.5) {
      const progNow = posMod(s[i], total) / total;
      const ep = track.pitEntryP;
      const xp = track.pitExitP;
      const inEntry = ep > xp ? progNow >= ep - 0.025 || progNow <= 0.01 : progNow >= ep - 0.025 && progNow <= ep + 0.025;
      if (inEntry) {
        inPit[i] = 1;
        pitTimer[i] = 2.5;
      }
    }

    const stopping = inPit[i] > 0.5 && pitTimer[i] > 0;
    if (stopping) {
      pitTimer[i] = Math.max(0, pitTimer[i] - dt);
      speed[i] = 0;
      ax = 0;
      if (pitTimer[i] <= 0) {
        let blockedRelease = false;
        for (let j = 0; j < F1_AI_NUM_CARS; j++) {
          if (j !== i && inPit[j] > 0.5 && pitTimer[j] <= 0) {
            const dBehind = posMod(s[i] - s[j], total);
            if (dBehind > 0 && dBehind < 12) {
              blockedRelease = true;
              break;
            }
          }
        }
        if (blockedRelease) {
          pitTimer[i] = dt;
        } else {
          wear[i] = 0;
          puncture[i] = 0;
          flatSpot[i] = 0;
          wingDmg[i] = Math.max(0, wingDmg[i] - 0.85);
          temp[i] = 85;
          pitStops[i] += 1;
          if (opts.targetCompound) comp[i] = clamp(opts.targetCompound[i], 0, 4);
        }
      }
    } else if (inPit[i] > 0.5 && pitTimer[i] <= 0) {
      const progI = posMod(s[i], total) / total;
      const xp = track.pitExitP;
      if (progI >= xp && progI <= xp + 0.08) {
        inPit[i] = 0;
      } else {
        if (speed[i] > pitLimit + 1.5) penalties[i] += 5 * dt;
        speed[i] = Math.min(speed[i], pitLimit);
      }
    }

    speed[i] = stopping ? 0 : clamp(speed[i] + ax * dt, 0, Math.min(topSpeed, rcCap));

    let latVel = steer * 10.5 * baseGrip - speed[i] * speed[i] * curv[i] * 0.015 * (baseGrip < 0.78 ? 1.35 : 1.0);
    if (gapAhead[i] < 22 && speed[i] - speedAhead[i] > 8 && inPit[i] < 0.5) {
      latVel += (latAhead[i] > 0 ? -2.5 : 2.5) * 0.65;
    }
    lat[i] += latVel * dt;
    yawErr[i] = clamp(steer * 0.28 - curv[i] * speed[i] * 0.012, -0.65, 0.65);

    const ds = speed[i] * dt;
    const sNew = s[i] + ds;
    if (sNew >= total && inPit[i] < 0.5) lap[i] += 1;
    s[i] = posMod(sNew, total);
    totalDist[i] += ds;

    const wallLim = hw[i] + 1.15;
    const hitWall = Math.abs(lat[i]) > wallLim && inPit[i] < 0.5;
    const onKerb = Math.abs(lat[i]) > hw[i] - 0.8 && !hitWall && inPit[i] < 0.5;
    if (onKerb) kerbStrikes[i] += dt;
    lat[i] = clamp(lat[i], -wallLim, wallLim);
    if (hitWall) {
      speed[i] *= 0.9;
      wingDmg[i] = clamp(wingDmg[i] + 0.06 * dt + 0.015, 0, 1);
      collisions[i] += 1;
    }

    const tyreSave = 0.85 + 0.3 * (1 - pers[1]);
    const wearInc = (0.00055 + 0.000018 * speed[i] * speed[i] * (Math.abs(curv[i]) + 0.002)) * COMPOUND_WEAR_RATE[c] * tyreSave * dt;
    if (inPit[i] < 0.5) wear[i] = clamp(wear[i] + wearInc, 0, 0.98);
    const tempTarget = 84 + 0.22 * speed[i] + 240 * Math.abs(curv[i]) * (speed[i] * 0.025) + (onKerb ? 6 : 0);
    temp[i] = clamp(temp[i] + (tempTarget - temp[i]) * (0.18 * dt) + 0.9 * dirtyAir * dt, 65, 132);
    if (brake > 0.92 && speed[i] > 32 && Math.abs(steer) > 0.25) flatSpot[i] = clamp(flatSpot[i] + 0.08 * dt, 0, 1);
    fuel[i] = clamp(fuel[i] - (0.032 + 0.018 * effThrottle) * dt, 0, 100);
  }

  return {
    s, lat, speed, yawErr, lap, tyreWear: wear, tyreTemp: temp, compound: comp, ers, fuel,
    wingDmg, puncture, flatSpot, kerbStrikes, inPit, pitTimer, pitStops, penaltiesS: penalties,
    collisions, aeroMode, overtakeOn, prevSteer, prevBrake, prevLat, totalDist, launchClutch,
  };
}

export function buildDriverObs(
  state: F1Batch22State,
  track: F1TrackData,
  rulesYear = 2026,
  raceControl: F1RaceControlState = "GREEN",
  weather: F1WeatherState = "DRY",
  sessionMode: F1SessionMode = "RACE",
): Float32Array {
  const obs = new Float32Array(F1_AI_NUM_CARS * F1_AI_OBS_DIM);
  const total = track.totalLen;
  const rcNorm = raceControl === "YELLOW" ? 0.25 : raceControl === "VSC" ? 0.5 : raceControl === "SC" ? 0.75 : raceControl === "RED" ? 1 : 0;
  const wNorm = weather === "DAMP" ? 0.5 : weather === "WET" ? 1 : 0;
  const sNorm = sessionMode === "QUALI_OUTLAP" ? 0.33 : sessionMode === "QUALI_PUSH" ? 0.66 : sessionMode === "RACE_START_LAUNCH" ? 1 : 0;

  for (let i = 0; i < F1_AI_NUM_CARS; i++) {
    const [hw, c0] = interpTrack(track, state.s[i]);
    const [, c30] = interpTrack(track, state.s[i] + 30);
    const [, c70] = interpTrack(track, state.s[i] + 70);
    const [, c120] = interpTrack(track, state.s[i] + 120);

    let gapA = 120;
    let relLat = 0;
    let relSpd = 0;
    let gapB = 120;
    for (let j = 0; j < F1_AI_NUM_CARS; j++) {
      if (j === i) continue;
      const dsa = posMod(state.s[j] - state.s[i], total);
      if (dsa < gapA) {
        gapA = dsa;
        relLat = state.lat[j] - state.lat[i];
        relSpd = state.speed[j] - state.speed[i];
      }
      const dsb = posMod(state.s[i] - state.s[j], total);
      if (dsb < gapB) gapB = dsb;
    }

    const o = i * F1_AI_OBS_DIM;
    obs[o + 0] = state.speed[i] / 100;
    obs[o + 1] = state.lat[i] / Math.max(hw, 1);
    obs[o + 2] = state.yawErr[i];
    obs[o + 3] = clamp(c0 * 40, -2, 2);
    obs[o + 4] = clamp(c30 * 40, -2, 2);
    obs[o + 5] = clamp(c70 * 40, -2, 2);
    obs[o + 6] = clamp(c120 * 40, -2, 2);
    obs[o + 7] = state.tyreWear[i];
    obs[o + 8] = (state.tyreTemp[i] - 90) / 30;
    obs[o + 9] = state.compound[i] / 4;
    obs[o + 10] = state.ers[i];
    obs[o + 11] = state.fuel[i] / 100;
    obs[o + 12] = state.wingDmg[i];
    obs[o + 13] = state.puncture[i];
    obs[o + 14] = state.flatSpot[i];
    obs[o + 15] = gapA / 120;
    obs[o + 16] = clamp(relLat / 10, -1, 1);
    obs[o + 17] = clamp(relSpd / 40, -1, 1);
    obs[o + 18] = gapB / 120;
    obs[o + 19] = state.inPit[i];
    obs[o + 20] = rulesYear === 2026 ? 1 : 0;
    obs[o + 21] = rcNorm;
    obs[o + 22] = wNorm;
    obs[o + 23] = sNorm;
    obs[o + 24] = state.prevSteer[i];
    obs[o + 25] = state.prevBrake[i];
    obs[o + 26] = posMod(state.s[i], total) / total;
    obs[o + 27] = state.aeroMode[i];
    const p = DRIVER_PERSONALITIES[i];
    obs[o + 28] = p[0];
    obs[o + 29] = p[1];
    obs[o + 30] = p[2];
    obs[o + 31] = p[3];
  }
  return obs;
}

export function buildTeamObs(
  state: F1Batch22State,
  weather: F1WeatherState = "DRY",
  weatherConf = 0.85,
  totalLaps = 12,
): Float32Array {
  const out = new Float32Array(F1_AI_NUM_TEAMS * F1_AI_TEAM_OBS_DIM);
  const wNorm = weather === "DAMP" ? 0.5 : weather === "WET" ? 1 : 0;
  for (let t = 0; t < F1_AI_NUM_TEAMS; t++) {
    const c0 = 2 * t;
    const c1 = 2 * t + 1;
    const base = t * F1_AI_TEAM_OBS_DIM;
    [c0, c1].forEach((ci, k) => {
      const b = base + k * 9;
      out[b + 0] = state.tyreWear[ci];
      out[b + 1] = clamp((state.tyreTemp[ci] - 102) / 25, -1, 1);
      out[b + 2] = state.wingDmg[ci];
      out[b + 3] = state.flatSpot[ci];
      out[b + 4] = clamp(state.kerbStrikes[ci] / 12, 0, 1);
      out[b + 5] = 1 - state.ers[ci];
      out[b + 6] = state.compound[ci] / 4;
      out[b + 7] = state.puncture[ci];
      out[b + 8] = state.inPit[ci];
    });
    out[base + 18] = clamp((state.totalDist[c0] - state.totalDist[c1]) / 300, -1, 1);
    out[base + 19] = Math.max(state.lap[c0], state.lap[c1]) / Math.max(1, totalLaps);
    out[base + 20] = wNorm;
    out[base + 21] = weatherConf;
    out[base + 22] = state.pitStops[c0] / 4;
    out[base + 23] = state.pitStops[c1] / 4;
  }
  return out;
}

/** Decode Tanh-range ONNX driver output into bounded physics actions + apply difficulty scaling. */
export function decodeDriverActions(
  rawTanh: Float32Array,
  difficulty: F1DifficultyTier,
  rng: () => number,
): Float32Array {
  const prof = DIFFICULTY_PROFILES[difficulty];
  const out = new Float32Array(F1_AI_NUM_CARS * F1_AI_ACT_DIM);
  for (let i = 0; i < F1_AI_NUM_CARS; i++) {
    const o = i * F1_AI_ACT_DIM;
    const jitter = (rng() * 2 - 1) * prof.steerNoise;
    const steer = clamp(rawTanh[o + 0] + jitter, -1, 1);
    const thr = clamp((rawTanh[o + 1] + 1) * 0.5, 0, 1) * prof.throttleCap;
    const brk = clamp((rawTanh[o + 2] + 1) * 0.5 + prof.brakeMargin * 0.25, 0, 1);
    const aero = clamp((rawTanh[o + 3] + 1) * 0.5, 0, 1);
    out[o + 0] = steer;
    out[o + 1] = brk > 0.2 ? thr * 0.15 : thr;
    out[o + 2] = brk;
    out[o + 3] = aero;
  }
  return out;
}

/** Deterministic spline/physics fallback controller (used if ONNX fails or schema mismatches). */
export function computeFallbackDriverActions(
  obs: Float32Array,
  difficulty: F1DifficultyTier = "HARD",
  rng: () => number = () => 0.5,
): Float32Array {
  const prof = DIFFICULTY_PROFILES[difficulty];
  const out = new Float32Array(F1_AI_NUM_CARS * F1_AI_ACT_DIM);
  for (let i = 0; i < F1_AI_NUM_CARS; i++) {
    const o = i * F1_AI_OBS_DIM;
    const speed = obs[o + 0] * 100;
    const latN = obs[o + 1];
    const yawErr = obs[o + 2];
    const curv = obs[o + 3] / 40;
    const curv30 = obs[o + 4] / 40;
    const curv70 = obs[o + 5] / 40;
    const ers = obs[o + 10];
    const gapAhead = obs[o + 15] * 120;
    const relLat = obs[o + 16] * 10;
    const inPit = obs[o + 19];
    const rc = obs[o + 21];

    const maxCurv = Math.max(Math.abs(curv), Math.abs(curv30) * 0.9, Math.abs(curv70) * 0.65);
    let vTgt = clamp(89 / (1 + maxCurv * (42 + prof.brakeMargin * 25)), 22, 92) * prof.throttleCap;
    if (rc >= 0.74) vTgt = Math.min(vTgt, 40);
    else if (rc >= 0.49) vTgt = Math.min(vTgt, 52);
    else if (rc >= 0.24) vTgt = Math.min(vTgt, 62);
    if (inPit > 0.5) vTgt = Math.min(vTgt, 21.5);

    const passBias = gapAhead < 28 && Math.abs(relLat) < 2.2 && inPit < 0.5 ? (relLat >= 0 ? -0.35 : 0.35) : 0;
    const targetLat = clamp(passBias - Math.sign(curv30) * 0.12, -0.62, 0.62);
    const steer = clamp((targetLat - latN) * 1.15 - yawErr * 0.75 + curv30 * 16 + (rng() * 2 - 1) * prof.steerNoise, -1, 1);
    const speedErr = vTgt - speed;
    let thr = clamp(0.55 + speedErr * 0.06, 0, 1);
    const brk = clamp((-speedErr - 2.5) * 0.085, 0, 1);
    if (brk > 0.15) thr = 0;
    const aero = maxCurv < 0.005 && brk < 0.08 && ers > 0.12 && rc < 0.1 ? 0.92 : 0;

    const a = i * F1_AI_ACT_DIM;
    out[a + 0] = steer;
    out[a + 1] = thr;
    out[a + 2] = brk;
    out[a + 3] = aero;
  }
  return out;
}

export function classifyCarStates(
  state: F1Batch22State,
  obs: Float32Array,
  boxRequest?: Float32Array,
): F1CarAiState[] {
  const out: F1CarAiState[] = [];
  for (let i = 0; i < F1_AI_NUM_CARS; i++) {
    const gapAhead = obs[i * F1_AI_OBS_DIM + 15] * 120;
    const gapBehind = obs[i * F1_AI_OBS_DIM + 18] * 120;
    if (state.inPit[i] > 0.5 || (boxRequest && boxRequest[i] > 0.5)) out.push("BOX");
    else if (state.puncture[i] > 0.5 || state.wingDmg[i] > 0.45) out.push("LIMP");
    else if (state.ers[i] < 0.18 || state.tyreWear[i] > 0.78 || state.tyreTemp[i] > 118) out.push("SAVE");
    else if (gapAhead < 42 && state.aeroMode[i] > 0.5) out.push("TOW");
    else if (gapBehind < 24 && DRIVER_PERSONALITIES[i][3] > 0.75) out.push("DEFEND");
    else out.push("PUSH");
  }
  return out;
}

export interface JsonlTelemetryEntry {
  tSec: number;
  trackId: string;
  difficulty: F1DifficultyTier;
  backend: "ONNX-WASM" | "FALLBACK";
  stride: number;
  inferMs: number;
  meanSpeedMs: number;
  totalCollisions: number;
  totalPitStops: number;
  states: F1CarAiState[];
}

export class JsonlTelemetryLogger {
  private lines: string[] = [];
  private maxLines: number;
  constructor(maxLines = 400) {
    this.maxLines = maxLines;
  }
  log(entry: JsonlTelemetryEntry): void {
    if (this.lines.length >= this.maxLines) this.lines.shift();
    this.lines.push(JSON.stringify(entry));
  }
  toJsonl(): string {
    return this.lines.join("\n") + (this.lines.length ? "\n" : "");
  }
  count(): number {
    return this.lines.length;
  }
  clear(): void {
    this.lines = [];
  }
}
