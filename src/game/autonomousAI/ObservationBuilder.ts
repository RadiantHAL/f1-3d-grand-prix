import { forwardFromYaw, rightFromYaw, wrapAngle } from "../../engine3d/Math3D";
import type { Car } from "../Car";
import { getNascarTrackById } from "../NascarTrackCatalog";
import type { Track } from "../Track";
import { distancesAhead, getRacingLine, lineAhead } from "./RacingLine";
import type { DriverState, TrafficNear } from "./decodeAction";
import { obsDimForCategory, type AutonomousCategory } from "./types";

export interface ObservationContext {
  car: Car;
  track: Track;
  others: readonly Car[];
  /** 0 = race, 1 = qualifying / timed session. */
  sessionMode: 0 | 1;
  weather: "dry" | "damp" | "wet";
  /** Session length; 100 or more means untimed or timed running. */
  totalLaps: number;
  /** Explicit policy category (defaults to car/track inference). */
  category?: AutonomousCategory;
  /** Normalized F1 AI difficulty level (0.0 to 1.0); ignored for non-F1 classes. */
  difficultyLevel?: number;
}

/** Nearest car ahead and alongside, in this car's own frame. */
export function trafficNear(car: Car, others: readonly Car[]): TrafficNear {
  const fwd = forwardFromYaw(car.yaw);
  const right = rightFromYaw(car.yaw);
  let ahead: TrafficNear["ahead"] = null;
  let alongside: number | null = null;
  for (const o of others) {
    if (o === car || o.pitting || o.waitingInGarage) continue;
    const dx = o.x - car.x;
    const dz = o.z - car.z;
    const f = dx * fwd.x + dz * fwd.z;
    const r = dx * right.x + dz * right.z;
    if (Math.abs(f) < 4.5 && Math.abs(r) < 6) {
      if (alongside === null || Math.abs(r) < Math.abs(alongside)) alongside = r;
    } else if (f > 0 && f < 30 && Math.abs(r) < 4 && (!ahead || f < ahead.gap)) {
      ahead = { gap: f, side: r, closing: car.speed - o.speed };
    }
  }
  return { ahead, alongside };
}

const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);

export function buildObservationVector(
  ctx: ObservationContext,
  state: DriverState
): { obs: Float32Array; valid: boolean; reason: string | null } {
  const { car, track, others, sessionMode, weather, totalLaps } = ctx;
  const q = track.query(car.x, car.z, car.trackY);
  const line = getRacingLine(track);
  const hw = Math.max(1, track.halfWidth);
  const fwd = forwardFromYaw(car.yaw);
  const right = rightFromYaw(car.yaw);
  const forwardSpeed = car.vx * fwd.x + car.vz * fwd.z;
  const sideSpeed = car.vx * right.x + car.vz * right.z;

  const lateral = (car.x - q.closestX) * q.nx + (car.z - q.closestZ) * q.nz;
  const here = lineAhead(line, q.progress, 0);
  const near = lineAhead(line, q.progress, 8);
  const headingErr = wrapAngle(Math.atan2(-(near.z - here.z), near.x - here.x) - car.yaw);
  /** Angle from the nose to the racing line `d` metres ahead (+ = turn left). */
  const aim = (d: number): number => {
    const p = lineAhead(line, q.progress, d);
    return wrapAngle(Math.atan2(-(p.z - car.z), p.x - car.x) - car.yaw);
  };
  const dist = distancesAhead(line, q.progress);

  // Nearest traffic in the car's own frame.
  let gapAhead = 1;
  let latAhead = 0;
  let closingAhead = 0;
  let gapBehind = 1;
  let closingBehind = 0;
  let alongLeft = 0;
  let alongRight = 0;
  for (const o of others) {
    if (o === car || o.pitting || o.waitingInGarage) continue;
    const dx = o.x - car.x;
    const dz = o.z - car.z;
    const f = dx * fwd.x + dz * fwd.z;
    const r = dx * right.x + dz * right.z;
    if (Math.abs(f) < 7 && Math.abs(r) < 9) {
      const closeness = 1 - Math.abs(r) / 9;
      if (r < 0) alongLeft = Math.max(alongLeft, closeness);
      else alongRight = Math.max(alongRight, closeness);
    }
    if (f > 0 && f < 80 && Math.abs(r) < 12 && f / 80 < gapAhead) {
      gapAhead = f / 80;
      latAhead = r / hw;
      closingAhead = (car.speed - o.speed) / 30;
    } else if (f < 0 && f > -50 && Math.abs(r) < 12 && -f / 50 < gapBehind) {
      gapBehind = -f / 50;
      closingBehind = (o.speed - car.speed) / 30;
    }
  }

  // Fuel: how many laps the tank lasts at standard mix, against laps still to run.
  const lapsForFuel = totalLaps >= 100 ? 20 : Math.max(totalLaps, 3);
  const burnPerLap = (2.4 / lapsForFuel) * (track.totalLen / 75);
  const fuelLaps = car.fuel / Math.max(0.1, burnPerLap);
  const lapsLeft = totalLaps >= 100 ? 1 : Math.max(0, totalLaps - car.completedLaps);
  const oneHot = (m: number): number[] => [0, 1, 2].map((i) => (i === m ? 1 : 0));

  const v = [
    car.speed / 90,
    car.gLong / 6,
    car.steeringState,
    car.throttlePct / 100,
    car.brakePct / 100,
    car.gLat / 6,
    Math.atan2(sideSpeed, Math.max(5, Math.abs(forwardSpeed))) / 0.5,
    Math.sin(headingErr),
    Math.cos(headingErr),
    (lateral - here.offset) / hw,
    lateral / hw,
    (hw + lateral) / hw,
    (hw - lateral) / hw,
    ...[20, 50, 100, 150].map((d) => lineAhead(line, q.progress, d).curvature * 40),
    ...[10, 20, 35, 60].map((d) => aim(d) / 0.6),
    ...[0, 20, 50, 100].map((d) => (lineAhead(line, q.progress, d).speed - car.speed) / 40),
    dist.brake / 200,
    dist.straight / 400,
    car.ers / 100,
    car.hasDrs() && q.isDrsZone ? 1 : 0,
    car.hasErs() && car.ersLockReason === null ? 1 : 0,
    car.boosting ? 1 : 0,
    car.tireWear / 100,
    sessionMode,
    q.surface === "Kerb" ? 1 : 0,
    q.surface === "Gravel" || q.surface === "OffTrack" || q.surface === "Barrier" ? 1 : 0,
    weather === "wet" ? 0.6 : weather === "damp" ? 0.78 : 1,
    gapAhead,
    latAhead,
    closingAhead,
    alongLeft,
    alongRight,
    gapBehind,
    closingBehind,
    car.vehicleClass === "rally" ? 1 : car.vehicleClass === "gt" || car.vehicleClass === "endurance" ? 0.5 : 0,
    car.fuel / 100,
    lapsLeft / 5,
    (fuelLaps - lapsLeft) / 5,
    ...oneHot(state.fuelMode),
    ...oneHot(state.ersMode),
    state.steer,
    state.throttle,
    state.brake,
    state.fuelHeld,
    state.ersHeld,
  ];

  const cat: AutonomousCategory =
    ctx.category ??
    (car.vehicleClass === "nascar" ||
    track.spec.id.startsWith("nascar_") ||
    Boolean(getNascarTrackById(track.spec.id))
      ? "nascar"
      : car.vehicleClass === "rally"
        ? "rally"
        : car.vehicleClass === "gt"
          ? "gt"
          : "f1");
  if (cat === "f1") {
    v.push(clamp(ctx.difficultyLevel ?? car.aiDifficultyLevel ?? 0.25, 0, 1));
  }

  const expectedDim = obsDimForCategory(cat);
  const obs = new Float32Array(expectedDim);
  if (v.length !== expectedDim) {
    return { obs, valid: false, reason: `Observation has ${v.length} features (expected ${expectedDim})` };
  }
  for (let i = 0; i < v.length; i++) {
    if (!Number.isFinite(v[i])) {
      return { obs, valid: false, reason: `Non-finite observation at index ${i}` };
    }
    obs[i] = clamp(v[i], -5, 5);
  }
  return { obs, valid: true, reason: null };
}
