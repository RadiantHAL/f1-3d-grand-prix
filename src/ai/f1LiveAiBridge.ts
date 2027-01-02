/**
 * Live browser bridge between `F1Game.ts` and the batched 22-car ONNX Web Worker
 * (`src/workers/f1AiWorker.ts`).
 *
 * Hybrid architecture:
 * - Packs live `Car[]` telemetry into `[22, 32]` driver obs and `[11, 24]` team obs
 *   matching `public/models/ai/f1_ai_schema.json` feature order 1:1.
 * - Runs inference asynchronously in `f1AiWorker.ts` (`onnxruntime-web` WASM) with
 *   non-blocking single in-flight slot and automatic `FALLBACK` when workers/WASM
 *   are unavailable (including headless Node/Bun tests).
 * - Translates raw `[steer, throttle, brake, aero_overtake]` + team strategy outputs
 *   into bounded `HybridAiDirective` hints consumed by `Car.aiControls()`, so the
 *   physics curvature solver always guarantees track limits & safe corner speeds.
 */
import * as Math3D from "../engine3d/Math3D";
import type { Car, TireCompound, TrackWeather } from "../game/Car";
import type { Track } from "../game/Track";
import {
  DRIVER_PERSONALITIES,
  F1_AI_ACT_DIM,
  F1_AI_NUM_CARS,
  F1_AI_NUM_TEAMS,
  F1_AI_OBS_DIM,
  F1_AI_TEAM_ACT_DIM,
  F1_AI_TEAM_OBS_DIM,
  type F1CarAiState,
  type F1DifficultyTier,
  type F1RaceControlState,
  type F1SessionMode,
  type F1WeatherState,
} from "./f1AiController";
import type { AssistActiveFlags } from "./drivingAssists";
import type { AiWorkerResponse } from "../workers/f1AiWorker";

export interface HybridAiDirective {
  laneBiasM: number;
  paceScale: number;
  aeroOvertake: boolean;
  teamPitCompound?: TireCompound | null;
  teamErsLevel?: 1 | 2 | 3;
  strategyConfidence?: number;
  state: F1CarAiState;
}

const COMPOUND_TO_IDX: Record<TireCompound, number> = {
  soft: 0,
  medium: 1,
  hard: 2,
  inter: 3,
  wet: 4,
};

const IDX_TO_COMPOUND: TireCompound[] = ["soft", "medium", "hard", "inter", "wet"];

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function posMod(x: number, m: number): number {
  const r = x % m;
  return r < 0 ? r + m : r;
}

function mapWeather(w: TrackWeather): F1WeatherState {
  if (w === "wet") return "WET";
  if (w === "damp") return "DAMP";
  return "DRY";
}

function mapCompoundFromOutput(val: number, weather: TrackWeather): TireCompound {
  if (weather === "wet") return "wet";
  if (weather === "damp") return "inter";
  const idx = clamp(Math.round(val * 2), 0, 2);
  return IDX_TO_COMPOUND[idx];
}

export class F1LiveAiBridge {
  private worker: Worker | null = null;
  private ready = false;
  private inFlight = false;
  private initialized = false;
  private backend: "ONNX-WASM" | "FALLBACK" = "FALLBACK";
  private difficulty: F1DifficultyTier = "HARD";
  private inferMs = 0;
  private stride = 1;
  private stepCount = 0;
  private frameCount = 0;
  private lastHudPushMs = 0;

  private readonly obs = new Float32Array(F1_AI_NUM_CARS * F1_AI_OBS_DIM);
  private readonly teamObs = new Float32Array(F1_AI_NUM_TEAMS * F1_AI_TEAM_OBS_DIM);
  private readonly prevSteer = new Float32Array(F1_AI_NUM_CARS);
  private readonly prevBrake = new Float32Array(F1_AI_NUM_CARS);
  private readonly prevLap = new Int32Array(F1_AI_NUM_CARS);
  private readonly prevInPit = new Uint8Array(F1_AI_NUM_CARS);
  private readonly resetMask = new Uint8Array(F1_AI_NUM_CARS);
  private readonly kerbStrikes = new Float32Array(F1_AI_NUM_CARS);
  private prevRaceControl: F1RaceControlState = "GREEN";
  private readonly carStates: F1CarAiState[] = new Array(F1_AI_NUM_CARS).fill("PUSH");
  private lastActions: Float32Array | null = null;
  private lastTeamActions: Float32Array | null = null;
  private lastStrategyConfidence: Float32Array | null = null;

  public init(difficulty: F1DifficultyTier = "HARD", seed = 202601): void {
    this.difficulty = difficulty;
    if (this.initialized) return;
    this.initialized = true;

    // Guard for Node/Bun headless tests (no real Web Worker / WASM runtime)
    if (typeof window === "undefined" || typeof Worker === "undefined") {
      this.backend = "FALLBACK";
      return;
    }

    try {
      const worker = new Worker(new URL("../workers/f1AiWorker.ts", import.meta.url), {
        type: "module",
      });
      worker.onmessage = (ev: MessageEvent<AiWorkerResponse>) => {
        const msg = ev.data;
        if (!msg) return;
        if (msg.type === "ready") {
          this.ready = true;
          this.backend = msg.backend ?? "FALLBACK";
          this.inFlight = false;
          this.pushDevHud(true);
        } else if (msg.type === "actions") {
          this.inFlight = false;
          if (msg.backend) this.backend = msg.backend;
          if (typeof msg.inferMs === "number") this.inferMs = msg.inferMs;
          if (typeof msg.stride === "number") this.stride = msg.stride;
          if (msg.actions && msg.actions.length === F1_AI_NUM_CARS * F1_AI_ACT_DIM) {
            this.lastActions = msg.actions;
            for (let i = 0; i < F1_AI_NUM_CARS; i++) {
              this.prevSteer[i] = msg.actions[i * F1_AI_ACT_DIM + 0];
              this.prevBrake[i] = msg.actions[i * F1_AI_ACT_DIM + 2];
            }
          }
          if (msg.teamActions && msg.teamActions.length === F1_AI_NUM_TEAMS * F1_AI_TEAM_ACT_DIM) {
            this.lastTeamActions = msg.teamActions;
          }
          if (msg.strategyConfidence && msg.strategyConfidence.length === F1_AI_NUM_TEAMS) {
            this.lastStrategyConfidence = msg.strategyConfidence;
          }
          this.pushDevHud(false);
        } else if (msg.type === "error") {
          this.inFlight = false;
          this.backend = "FALLBACK";
        }
      };
      worker.onerror = () => {
        this.inFlight = false;
        this.ready = false;
        this.backend = "FALLBACK";
      };
      this.worker = worker;
      worker.postMessage({
        type: "init",
        schemaUrl: "/models/ai/f1_ai_schema_v2.json",
        seed,
        difficulty,
        budgetMs: 4.5,
      });
    } catch {
      this.worker = null;
      this.ready = false;
      this.backend = "FALLBACK";
    }
  }

  public setDifficulty(difficulty: F1DifficultyTier): void {
    this.difficulty = difficulty;
  }

  public tick(
    cars: readonly Car[],
    track: Track,
    weather: TrackWeather,
    rulesYear: 2025 | 2026,
    raceControl: F1RaceControlState,
    sessionMode: F1SessionMode,
    difficulty: F1DifficultyTier,
    totalLaps: number,
  ): void {
    this.difficulty = difficulty;
    if (!this.initialized) {
      this.init(difficulty);
    }
    if (cars.length === 0) return;

    this.frameCount++;
    const count = Math.min(cars.length, F1_AI_NUM_CARS);
    const totalLen = Math.max(track.totalLen, 1);
    const segLen = Math.max(totalLen / Math.max(track.points.length, 1), 0.5);
    const rcNorm =
      raceControl === "YELLOW" ? 0.25 : raceControl === "VSC" ? 0.5 : raceControl === "SC" ? 0.75 : raceControl === "RED" ? 1 : 0;
    const wState = mapWeather(weather);
    const wNorm = wState === "DAMP" ? 0.5 : wState === "WET" ? 1 : 0;
    const sNorm =
      sessionMode === "QUALI_OUTLAP" ? 0.33 : sessionMode === "QUALI_PUSH" ? 0.66 : sessionMode === "RACE_START_LAUNCH" ? 1 : 0;

    // Precompute track progress & lateral offset for fast gap lookups
    const progArr = new Float32Array(count);
    const sArr = new Float32Array(count);
    const latArr = new Float32Array(count);
    const spdArr = new Float32Array(count);
    const yawErrArr = new Float32Array(count);
    const ptNowArr: ReturnType<Track["pointAtProgress"]>[] = new Array(count);

    for (let i = 0; i < count; i++) {
      const car = cars[i];
      const q = track.query(car.x, car.z, car.trackY);
      const pt = track.pointAtProgress(q.progress);
      ptNowArr[i] = pt;
      progArr[i] = q.progress;
      sArr[i] = q.progress * totalLen;
      latArr[i] = (car.x - pt.x) * pt.nx + (car.z - pt.z) * pt.nz;
      spdArr[i] = car.speed;
      const trackYaw = Math.atan2(-pt.tz, pt.tx);
      yawErrArr[i] = Math3D.wrapAngle(car.yaw - trackYaw);
    }

    // Pack [22, 32] driver observations matching f1_ai_schema.json
    this.obs.fill(0);
    for (let i = 0; i < count; i++) {
      const car = cars[i];
      const pt = ptNowArr[i];
      const c0 = clamp((pt.curvature / segLen) * 40, -2, 2);
      const c30 = clamp((track.pointAtProgress((progArr[i] + track.lapFraction(30)) % 1).curvature / segLen) * 40, -2, 2);
      const c70 = clamp((track.pointAtProgress((progArr[i] + track.lapFraction(70)) % 1).curvature / segLen) * 40, -2, 2);
      const c120 = clamp((track.pointAtProgress((progArr[i] + track.lapFraction(120)) % 1).curvature / segLen) * 40, -2, 2);

      let gapA = 120;
      let relLat = 0;
      let relSpd = 0;
      let gapB = 120;
      for (let j = 0; j < count; j++) {
        if (j === i) continue;
        const dsa = posMod(sArr[j] - sArr[i], totalLen);
        if (dsa < gapA) {
          gapA = dsa;
          relLat = latArr[j] - latArr[i];
          relSpd = spdArr[j] - spdArr[i];
        }
        const dsb = posMod(sArr[i] - sArr[j], totalLen);
        if (dsb < gapB) gapB = dsb;
      }

      const wearFrac = clamp(1 - car.tireWear / 100, 0, 1);
      const wc = car.tireWearCorners;
      const flatSpot = wc
        ? clamp((Math.max(wc.fl, wc.fr, wc.rl, wc.rr) - Math.min(wc.fl, wc.fr, wc.rl, wc.rr)) / 25, 0, 1)
        : 0;
      if (Math.abs(latArr[i]) > track.halfWidth - 0.8 && !car.inPitLane && !car.pitting) {
        this.kerbStrikes[i] = Math.min(16, this.kerbStrikes[i] + 0.12);
      } else {
        this.kerbStrikes[i] = Math.max(0, this.kerbStrikes[i] - 0.004);
      }
      const wingDmg = clamp(Math.max(car.frontWingDamage, car.rearWingDamage), 0, 1);
      const punctureFlag = car.getPuncturedCornersWorldPositions().length > 0 ? 1 : 0;
      const ersFrac = clamp(car.ers / 100, 0, 1);
      const compIdx = COMPOUND_TO_IDX[car.tireCompound] ?? 1;

      // Classify live AI state for Dev HUD (`PUSH | SAVE | TOW | DEFEND | BOX | LIMP`)
      let st: F1CarAiState = "PUSH";
      if (car.inPitLane || car.pitting || car.pitRequested) st = "BOX";
      else if (punctureFlag > 0 || wingDmg > 0.45) st = "LIMP";
      else if (ersFrac < 0.18 || wearFrac > 0.72 || rcNorm >= 0.5) st = "SAVE";
      else if (gapA < 42 && Math.abs(relLat) < 3.0) st = "TOW";
      else if (gapB < 18) st = "DEFEND";
      this.carStates[i] = st;

      const o = i * F1_AI_OBS_DIM;
      this.obs[o + 0] = car.speed / 100;
      this.obs[o + 1] = clamp(latArr[i] / Math.max(track.halfWidth, 1), -2, 2);
      this.obs[o + 2] = yawErrArr[i];
      this.obs[o + 3] = c0;
      this.obs[o + 4] = c30;
      this.obs[o + 5] = c70;
      this.obs[o + 6] = c120;
      this.obs[o + 7] = wearFrac;
      this.obs[o + 8] = (car.tireTemp - 90) / 30;
      this.obs[o + 9] = compIdx / 4;
      this.obs[o + 10] = ersFrac;
      this.obs[o + 11] = clamp(car.fuel / 100, 0, 1);
      this.obs[o + 12] = wingDmg;
      this.obs[o + 13] = punctureFlag;
      this.obs[o + 14] = flatSpot;
      this.obs[o + 15] = gapA / 120;
      this.obs[o + 16] = clamp(relLat / 10, -1, 1);
      this.obs[o + 17] = clamp(relSpd / 40, -1, 1);
      this.obs[o + 18] = gapB / 120;
      this.obs[o + 19] = car.inPitLane || car.pitting ? 1 : 0;
      this.obs[o + 20] = rulesYear === 2026 ? 1 : 0;
      this.obs[o + 21] = rcNorm;
      this.obs[o + 22] = wNorm;
      this.obs[o + 23] = sNorm;
      this.obs[o + 24] = this.prevSteer[i];
      this.obs[o + 25] = this.prevBrake[i];
      this.obs[o + 26] = progArr[i];
      this.obs[o + 27] = car.drsActive ? 1 : 0;
      const p = DRIVER_PERSONALITIES[i % DRIVER_PERSONALITIES.length];
      this.obs[o + 28] = p[0];
      this.obs[o + 29] = p[1];
      this.obs[o + 30] = p[2];
      this.obs[o + 31] = p[3];
    }

    // Pack [11, 24] team strategist observations every 15 frames
    const sendTeam = this.frameCount % 15 === 1 || !this.lastTeamActions;
    if (sendTeam) {
      this.teamObs.fill(0);
      for (let t = 0; t < F1_AI_NUM_TEAMS; t++) {
        const c0 = 2 * t;
        const c1 = 2 * t + 1;
        const base = t * F1_AI_TEAM_OBS_DIM;
        const pair = [c0, c1];
        for (let k = 0; k < 2; k++) {
          const ci = pair[k];
          if (ci >= count) continue;
          const car = cars[ci];
          const b = base + k * 9;
          const wcT = car.tireWearCorners;
          const flatT = wcT
            ? clamp((Math.max(wcT.fl, wcT.fr, wcT.rl, wcT.rr) - Math.min(wcT.fl, wcT.fr, wcT.rl, wcT.rr)) / 25, 0, 1)
            : 0;
          this.teamObs[b + 0] = clamp(1 - car.tireWear / 100, 0, 1);
          this.teamObs[b + 1] = clamp((car.tireTemp - 102) / 25, -1, 1);
          this.teamObs[b + 2] = clamp(Math.max(car.frontWingDamage, car.rearWingDamage), 0, 1);
          this.teamObs[b + 3] = flatT;
          this.teamObs[b + 4] = clamp(this.kerbStrikes[ci] / 12, 0, 1);
          this.teamObs[b + 5] = clamp(1 - car.ers / 100, 0, 1);
          this.teamObs[b + 6] = (COMPOUND_TO_IDX[car.tireCompound] ?? 1) / 4;
          this.teamObs[b + 7] = car.getPuncturedCornersWorldPositions().length > 0 ? 1 : 0;
          this.teamObs[b + 8] = car.inPitLane || car.pitting ? 1 : 0;
        }
        const d0 = c0 < count ? cars[c0].totalProgress * totalLen : 0;
        const d1 = c1 < count ? cars[c1].totalProgress * totalLen : 0;
        this.teamObs[base + 18] = clamp((d0 - d1) / 300, -1, 1);
        this.teamObs[base + 19] = clamp((c0 < count ? cars[c0].totalProgress : 0) / Math.max(totalLaps, 1), 0, 1);
        this.teamObs[base + 20] = wNorm;
        this.teamObs[base + 21] = wState === "DRY" ? 0.92 : wState === "WET" ? 0.88 : 0.72; // dynamic weather forecast confidence
        this.teamObs[base + 22] = c0 < count ? clamp(cars[c0].pitStopsCompleted / 3, 0, 1) : 0;
        this.teamObs[base + 23] = c1 < count ? clamp(cars[c1].pitStopsCompleted / 3, 0, 1) : 0;
      }
    }

    if (this.worker && this.ready && !this.inFlight) {
      // Build per-car GRU hidden-state reset mask (lap wrap, pit transition, or SC/VSC restart)
      const rcRestart = (this.prevRaceControl === "SC" || this.prevRaceControl === "VSC") && raceControl === "GREEN";
      let anyReset = false;
      this.resetMask.fill(0);
      for (let i = 0; i < count; i++) {
        const car = cars[i];
        const inPitNow = car.inPitLane || car.pitting ? 1 : 0;
        if (car.lap !== this.prevLap[i] || inPitNow !== this.prevInPit[i] || rcRestart) {
          this.resetMask[i] = 1;
          anyReset = true;
        }
        this.prevLap[i] = car.lap;
        this.prevInPit[i] = inPitNow;
      }
      this.prevRaceControl = raceControl;

      this.inFlight = true;
      this.worker.postMessage({
        type: "step",
        obs: this.obs.slice(),
        teamObs: sendTeam ? this.teamObs.slice() : undefined,
        difficulty,
        substep: this.stepCount++,
        resetHidden: anyReset ? this.resetMask.slice() : undefined,
      });
    } else if (!this.worker) {
      this.pushDevHud(false);
    }
  }

  public getDirective(
    carIdx: number,
    cars: readonly Car[],
    track: Track,
    car: Car,
    weather: TrackWeather,
    totalLaps: number,
  ): HybridAiDirective | undefined {
    if (carIdx < 0 || carIdx >= F1_AI_NUM_CARS) return undefined;
    const actions = this.lastActions;
    if (!actions) return undefined;

    const aBase = carIdx * F1_AI_ACT_DIM;
    const steerOut = actions[aBase + 0];
    const throttleOut = actions[aBase + 1];
    const brakeOut = actions[aBase + 2];
    const aeroOut = actions[aBase + 3];
    if (!Number.isFinite(steerOut) || !Number.isFinite(throttleOut) || !Number.isFinite(brakeOut)) {
      return undefined;
    }

    const laneBiasM = clamp(steerOut * track.halfWidth * 0.35, -track.halfWidth * 0.38, track.halfWidth * 0.38);
    const paceScale = clamp(0.92 + (throttleOut - brakeOut * 0.85) * 0.14, 0.86, 1.06);
    const aeroOvertake = aeroOut > 0.55;

    let teamPitCompound: TireCompound | null = null;
    let teamErsLevel: 1 | 2 | 3 | undefined;
    let strategyConfidence: number | undefined;
    const teamActions = this.lastTeamActions;
    if (teamActions) {
      const teamIdx = Math.floor(carIdx / 2);
      const slot = carIdx % 2;
      if (teamIdx < F1_AI_NUM_TEAMS) {
        const tBase = teamIdx * F1_AI_TEAM_ACT_DIM;
        const pitSig = teamActions[tBase + slot * 4 + 0];
        const compSig = teamActions[tBase + slot * 4 + 1];
        const ersSig = teamActions[tBase + slot * 4 + 2];
        strategyConfidence = this.lastStrategyConfidence?.[teamIdx];

        if (Number.isFinite(ersSig)) {
          teamErsLevel = ersSig > 0.66 ? 3 : ersSig > 0.33 ? 2 : 1;
        }

        // Double-stack guard + strategyConfidence gate (always box on puncture)
        const hasPuncture = car.getPuncturedCornersWorldPositions().length > 0;
        const confOk = hasPuncture || strategyConfidence === undefined || strategyConfidence >= 0.62;
        const mateIdx = teamIdx * 2 + (1 - slot);
        const mate = mateIdx < cars.length ? cars[mateIdx] : undefined;
        const mateBoxing = Boolean(mate && (mate.pitting || mate.pitRequested || mate.inPitLane));
        if (
          pitSig > 0.72 &&
          confOk &&
          car.lap >= 2 &&
          car.lap < totalLaps &&
          !car.pitting &&
          !car.pitRequested &&
          car.pitCooldown <= 0 &&
          !mateBoxing
        ) {
          teamPitCompound = mapCompoundFromOutput(Number.isFinite(compSig) ? compSig : 0.5, weather);
        }
      }
    }

    return {
      laneBiasM,
      paceScale,
      aeroOvertake,
      teamPitCompound,
      teamErsLevel,
      strategyConfidence,
      state: this.carStates[carIdx] ?? "PUSH",
    };
  }

  private pushDevHud(force: boolean): void {
    if (typeof window === "undefined") return;
    const now = typeof performance !== "undefined" ? performance.now() : Date.now();
    if (!force && now - this.lastHudPushMs < 150) return;
    this.lastHudPushMs = now;

    const w = window as unknown as Record<string, unknown>;
    const existing = w.__F1_AI_DEV_STATE__ as { assistFlags?: AssistActiveFlags[] } | undefined;
    w.__F1_AI_DEV_STATE__ = {
      backend: this.backend,
      difficulty: this.difficulty,
      inferMs: this.inferMs,
      stride: this.stride,
      states: this.carStates.slice(),
      assistFlags: existing?.assistFlags,
    };
  }

  public dispose(): void {
    if (this.worker) {
      try {
        this.worker.terminate();
      } catch {
        // Ignore termination errors during teardown
      }
      this.worker = null;
    }
    this.ready = false;
    this.inFlight = false;
    this.initialized = false;
    this.lastActions = null;
    this.lastTeamActions = null;
  }
}
