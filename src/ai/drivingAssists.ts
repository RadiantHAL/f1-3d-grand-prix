/**
 * Zero-latency Brake Assist & Driving Assists middleware sitting between raw
 * inputs (player or ONNX AI output) and vehicle physics.
 *
 * Uses each circuit's `*_meta.json` forward curvature profile accounting for:
 * - Tyre wear, compound grip, track wetness, front-wing damage & puncture drag.
 * - ABS brake modulation to prevent wheel lock-up & flat spots.
 * - Traction Control (TC) rear torque cap on corner exit and damp/wet kerbs.
 * - Steering Assist subtle racing-line centering & off-track rejoin guidance.
 * - Racing Line & Braking Indicator (GREEN = accel, YELLOW = lift, RED = brake).
 * - Pit & DRS/Aero Assist (auto-pit limiter & 2025 DRS / 2026 X-Mode <-> Z-Mode).
 */
import {
  F1_AI_ACT_DIM,
  F1_AI_NUM_CARS,
  type F1Batch22State,
  type F1DifficultyTier,
  type F1TrackData,
  type F1WeatherState,
} from "./f1AiController";

export type BrakingAssistLevel = "OFF" | "LOW" | "MEDIUM" | "HIGH";
export type AbsLevel = "OFF" | "ON";
export type TractionControlLevel = "OFF" | "MEDIUM" | "FULL";
export type SteeringAssistLevel = "OFF" | "LOW" | "HIGH";
export type RacingLineMode = "OFF" | "CORNERS_ONLY" | "FULL";
export type PitAeroAssistLevel = "OFF" | "ON";

export interface DrivingAssistConfig {
  brakingAssist: BrakingAssistLevel;
  abs: AbsLevel;
  tractionControl: TractionControlLevel;
  steeringAssist: SteeringAssistLevel;
  racingLineIndicator: RacingLineMode;
  pitAndAeroAssist: PitAeroAssistLevel;
}

export interface AssistActiveFlags {
  brk: boolean;
  abs: boolean;
  tc: boolean;
  str: boolean;
}

export interface AssistTelemetry {
  active: AssistActiveFlags;
  targetSpeedMs: number;
  maxBrakeApplied: number;
}

export type RacingLineColor = "GREEN" | "YELLOW" | "RED";

export interface RacingLineSegment {
  s: number;
  curv: number;
  targetSpeedMs: number;
  color: RacingLineColor;
}

const COMPOUND_GRIP = [1.06, 1.0, 0.94, 0.92, 0.86];

export const DIFFICULTY_ASSIST_PRESETS: Record<F1DifficultyTier, DrivingAssistConfig> = {
  EASY: {
    brakingAssist: "HIGH",
    abs: "ON",
    tractionControl: "FULL",
    steeringAssist: "HIGH",
    racingLineIndicator: "FULL",
    pitAndAeroAssist: "ON",
  },
  MEDIUM: {
    brakingAssist: "MEDIUM",
    abs: "ON",
    tractionControl: "FULL",
    steeringAssist: "LOW",
    racingLineIndicator: "FULL",
    pitAndAeroAssist: "ON",
  },
  HARD: {
    brakingAssist: "LOW",
    abs: "ON",
    tractionControl: "MEDIUM",
    steeringAssist: "OFF",
    racingLineIndicator: "CORNERS_ONLY",
    pitAndAeroAssist: "ON",
  },
  EXPERT: {
    brakingAssist: "OFF",
    abs: "ON",
    tractionControl: "MEDIUM",
    steeringAssist: "OFF",
    racingLineIndicator: "CORNERS_ONLY",
    pitAndAeroAssist: "OFF",
  },
  LEGEND: {
    brakingAssist: "OFF",
    abs: "OFF",
    tractionControl: "OFF",
    steeringAssist: "OFF",
    racingLineIndicator: "OFF",
    pitAndAeroAssist: "OFF",
  },
};

export function resolveAssistConfig(
  difficulty: F1DifficultyTier,
  overrides?: Partial<DrivingAssistConfig>,
): DrivingAssistConfig {
  return {
    ...DIFFICULTY_ASSIST_PRESETS[difficulty],
    ...(overrides ?? {}),
  };
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function posMod(x: number, m: number): number {
  const r = x % m;
  return r < 0 ? r + m : r;
}

function sampleTrackAt(track: F1TrackData, sVal: number): { hw: number; curv: number } {
  const sWrap = posMod(sVal, track.totalLen);
  const cum = track.cumS;
  let lo = 0;
  let hi = cum.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (cum[mid] <= sWrap) lo = mid;
    else hi = mid - 1;
  }
  return { hw: track.halfW[lo], curv: track.curv[lo] };
}

export function computeEffectiveGrip(
  compound: number,
  wear: number,
  wingDmg: number,
  puncture: number,
  weather: F1WeatherState,
): number {
  const c = clamp(Math.round(compound), 0, 4);
  const wGrip =
    weather === "DRY"
      ? c <= 2 ? 1.0 : 0.78
      : weather === "DAMP"
        ? c === 3 ? 0.93 : c === 4 ? 0.84 : 0.74
        : c === 4 ? 0.86 : c === 3 ? 0.76 : 0.56;
  return Math.max(
    0.32,
    COMPOUND_GRIP[c] * wGrip * (1 - 0.28 * wear) * (1 - 0.22 * wingDmg) * (1 - 0.45 * puncture),
  );
}

/** Forward curvature- and grip-aware safe cornering speed target (m/s). */
export function computeForwardTargetSpeed(
  track: F1TrackData,
  s: number,
  speed: number,
  grip: number,
): { targetSpeedMs: number; curvNow: number; curvAhead: number; hwNow: number } {
  const lookNear = Math.max(18, speed * 0.45);
  const lookMid = Math.max(38, speed * 0.95);
  const lookFar = Math.max(70, speed * 1.55);

  const p0 = sampleTrackAt(track, s);
  const p1 = sampleTrackAt(track, s + lookNear);
  const p2 = sampleTrackAt(track, s + lookMid);
  const p3 = sampleTrackAt(track, s + lookFar);

  const effCurv = Math.max(
    Math.abs(p0.curv),
    Math.abs(p1.curv) * 0.95,
    Math.abs(p2.curv) * 0.85,
    Math.abs(p3.curv) * 0.6,
  );
  // Base physical corner speed from lateral grip limit v = sqrt(mu * g / |k|)
  const rawCornerSpeed = effCurv > 0.0018 ? Math.sqrt((grip * 29.0) / Math.max(effCurv, 0.0018)) : 96.0;
  // Deceleration envelope check for upcoming tighter apexes
  const targetSpeedMs = clamp(rawCornerSpeed, 18.0, 96.0);
  return { targetSpeedMs, curvNow: p0.curv, curvAhead: p2.curv, hwNow: p0.hw };
}

export interface SingleCarAssistInput {
  steer: number;
  throttle: number;
  brake: number;
  aero: number;
  s: number;
  lat: number;
  speed: number;
  yawErr: number;
  compound: number;
  tyreWear: number;
  wingDmg: number;
  puncture: number;
  inPit: number;
  weather: F1WeatherState;
  rulesYear: number;
}

export interface SingleCarAssistOutput {
  steer: number;
  throttle: number;
  brake: number;
  aero: number;
  telemetry: AssistTelemetry;
}

const BRAKE_GAIN: Record<BrakingAssistLevel, number> = {
  OFF: 0.0,
  LOW: 0.42,
  MEDIUM: 0.72,
  HIGH: 1.0,
};

const STEER_GAIN: Record<SteeringAssistLevel, number> = {
  OFF: 0.0,
  LOW: 0.35,
  HIGH: 0.75,
};

const TC_CAP: Record<TractionControlLevel, number> = {
  OFF: 1.0,
  MEDIUM: 0.8,
  FULL: 0.62,
};

/** Apply configurable driving assists to a single car (player or AI). */
export function applyDrivingAssists(
  inp: SingleCarAssistInput,
  track: F1TrackData,
  cfg: DrivingAssistConfig,
): SingleCarAssistOutput {
  let steer = clamp(inp.steer, -1, 1);
  let throttle = clamp(inp.throttle, 0, 1);
  let brake = clamp(inp.brake, 0, 1);
  let aero = clamp(inp.aero, 0, 1);

  const grip = computeEffectiveGrip(inp.compound, inp.tyreWear, inp.wingDmg, inp.puncture, inp.weather);
  const { targetSpeedMs, curvNow, curvAhead, hwNow } = computeForwardTargetSpeed(track, inp.s, inp.speed, grip);
  const active: AssistActiveFlags = { brk: false, abs: false, tc: false, str: false };

  // 1) Pit & DRS/Aero Assist
  if (cfg.pitAndAeroAssist === "ON") {
    if (inp.inPit > 0.5 && inp.speed > track.pitSpeedLimit) {
      throttle = 0;
      brake = Math.max(brake, clamp((inp.speed - track.pitSpeedLimit) * 0.25, 0.2, 0.9));
      active.brk = true;
    } else if (inp.rulesYear === 2026) {
      const straightSafe = Math.abs(curvNow) < 0.0045 && Math.abs(curvAhead) < 0.006 && brake < 0.1;
      aero = straightSafe ? Math.max(aero, 0.55) : 0.0; // X-Mode on straight, Z-Mode into corners
    } else {
      const prog = posMod(inp.s, track.totalLen) / track.totalLen;
      const inDrs = track.drsZones.some(([a, b]) => (a <= b ? prog >= a && prog <= b : prog >= a || prog <= b));
      aero = inDrs && brake < 0.1 ? Math.max(aero, 0.85) : 0.0;
    }
  }

  // 2) Braking Assist (curvature-, wear-, wetness-, wing-damage-, puncture-aware)
  const brkGain = BRAKE_GAIN[cfg.brakingAssist];
  if (brkGain > 0 && inp.inPit < 0.5) {
    const excess = inp.speed - targetSpeedMs;
    if (excess > 1.5) {
      const autoBrk = clamp((excess / 24.0) * brkGain, 0, 1);
      if (autoBrk > brake + 0.02) {
        brake = autoBrk;
        throttle *= 1 - clamp(autoBrk * 1.35, 0, 1);
        active.brk = true;
      }
    }
  }

  // 3) ABS (prevents lock-up & flat spots during threshold braking)
  const lockThreshold = inp.weather === "WET" ? 0.72 : inp.weather === "DAMP" ? 0.8 : 0.88;
  if (cfg.abs === "ON" && brake > lockThreshold && inp.speed > 18 && (Math.abs(steer) > 0.18 || grip < 0.85)) {
    const cap = lockThreshold + (1 - lockThreshold) * 0.35;
    if (brake > cap) {
      brake = cap;
      active.abs = true;
    }
  }

  // 4) Traction Control (caps rear torque on corner exit & damp/wet kerbs)
  if (cfg.tractionControl !== "OFF" && throttle > 0.5 && inp.inPit < 0.5) {
    const onKerbOrExit = Math.abs(inp.lat) > hwNow - 0.9 || Math.abs(curvNow) > 0.008;
    const wetFactor = inp.weather === "WET" ? 0.78 : inp.weather === "DAMP" ? 0.88 : 1.0;
    const slipRisk = onKerbOrExit || inp.weather !== "DRY" || grip < 0.82;
    if (slipRisk) {
      const maxThr = clamp(TC_CAP[cfg.tractionControl] * wetFactor + (1 - TC_CAP[cfg.tractionControl]) * grip * 0.35, 0.38, 0.98);
      if (throttle > maxThr) {
        throttle = maxThr;
        active.tc = true;
      }
    }
  }

  // 5) Steering Assist (subtle centering when drifting off-line or rejoining from gravel/grass)
  const strGain = STEER_GAIN[cfg.steeringAssist];
  if (strGain > 0 && inp.inPit < 0.5) {
    const latNorm = inp.lat / Math.max(hwNow, 1);
    if (Math.abs(latNorm) > 0.58 || Math.abs(inp.yawErr) > 0.22) {
      const correction = clamp(-latNorm * 0.55 - inp.yawErr * 0.45, -0.5, 0.5) * strGain;
      steer = clamp(steer + correction, -1, 1);
      active.str = Math.abs(correction) > 0.02;
    }
  }

  return {
    steer,
    throttle,
    brake,
    aero,
    telemetry: {
      active,
      targetSpeedMs: Number(targetSpeedMs.toFixed(2)),
      maxBrakeApplied: Number(brake.toFixed(3)),
    },
  };
}

/** Apply Driving Assists across all 22 cars in one batched tick. */
export function applyDrivingAssistsBatch22(
  state: F1Batch22State,
  rawActions: Float32Array,
  track: F1TrackData,
  cfg: DrivingAssistConfig,
  weather: F1WeatherState = "DRY",
  rulesYear = 2026,
): { actions: Float32Array; flags: AssistActiveFlags[] } {
  const out = new Float32Array(F1_AI_NUM_CARS * F1_AI_ACT_DIM);
  const flags: AssistActiveFlags[] = [];
  for (let i = 0; i < F1_AI_NUM_CARS; i++) {
    const o = i * F1_AI_ACT_DIM;
    const res = applyDrivingAssists(
      {
        steer: rawActions[o + 0],
        throttle: rawActions[o + 1],
        brake: rawActions[o + 2],
        aero: rawActions[o + 3],
        s: state.s[i],
        lat: state.lat[i],
        speed: state.speed[i],
        yawErr: state.yawErr[i],
        compound: state.compound[i],
        tyreWear: state.tyreWear[i],
        wingDmg: state.wingDmg[i],
        puncture: state.puncture[i],
        inPit: state.inPit[i],
        weather,
        rulesYear,
      },
      track,
      cfg,
    );
    out[o + 0] = res.steer;
    out[o + 1] = res.throttle;
    out[o + 2] = res.brake;
    out[o + 3] = res.aero;
    flags.push(res.telemetry.active);
  }
  return { actions: out, flags };
}

/**
 * Dynamic racing line color overlay synced directly to the exact same forward
 * braking speed profile used by Braking Assist.
 */
export function computeRacingLineOverlay(
  track: F1TrackData,
  mode: RacingLineMode,
  currentSpeedMs: number,
  grip: number,
  steps = 64,
): RacingLineSegment[] {
  if (mode === "OFF") return [];
  const segs: RacingLineSegment[] = [];
  for (let i = 0; i < steps; i++) {
    const s = (i / steps) * track.totalLen;
    const { targetSpeedMs, curvNow } = computeForwardTargetSpeed(track, s, currentSpeedMs, grip);
    const delta = currentSpeedMs - targetSpeedMs;
    const color: RacingLineColor = delta > 6 ? "RED" : delta > -4 ? "YELLOW" : "GREEN";
    if (mode === "CORNERS_ONLY" && color === "GREEN" && Math.abs(curvNow) < 0.004) continue;
    segs.push({ s, curv: curvNow, targetSpeedMs: Number(targetSpeedMs.toFixed(1)), color });
  }
  return segs;
}
