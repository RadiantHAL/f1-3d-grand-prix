import "./dom-stub";
import { MaterialLibrary } from "../../src/engine3d";
import { forwardFromYaw, rightFromYaw, wrapAngle } from "../../src/engine3d/Math3D";
import { Car, type Controls } from "../../src/game/Car";
import { CAR_CATALOG } from "../../src/game/CarCatalog";
import { Track } from "../../src/game/Track";
import { TRACK_PRESETS, type TrackSpec } from "../../src/game/TrackPresets";
import { distancesAhead, getRacingLine, lineAhead } from "../../src/game/autonomousAI/RacingLine";
import type { AutonomousCategory } from "../../src/game/autonomousAI/types";

export const DT = 1 / 60;
const mats = new MaterialLibrary();

/** The game has no NASCAR circuit physics yet, so that category trains on this oval. */
const OVAL: TrackSpec = {
  ...TRACK_PRESETS[0],
  id: "nascar_training_oval" as TrackSpec["id"],
  name: "Training Oval",
  halfWidth: 15,
  barrierDist: 25.5,
  drsZones: [],
  elevationProfile: undefined,
  controlPoints: [
    [-120, -70], [0, -75], [120, -70], [185, -40], [200, 0], [185, 40],
    [120, 70], [0, 75], [-120, 70], [-185, 40], [-200, 0], [-185, -40],
  ],
};

const tracks = new Map<string, Track>();
export function getTrack(id: string): Track {
  let t = tracks.get(id);
  if (!t) {
    const spec = id === OVAL.id ? OVAL : TRACK_PRESETS.find((s) => s.id === id);
    if (!spec) throw new Error(`Unknown track ${id}`);
    t = new Track(spec);
    tracks.set(id, t);
  }
  return t;
}

export function trackIds(category: AutonomousCategory): string[] {
  return category === "nascar" ? [OVAL.id] : TRACK_PRESETS.map((t) => t.id);
}

export function makeCar(category: AutonomousCategory, track: Track, team: number, isEgo: boolean): Car {
  const cls = category === "rally" || category === "gt" ? category : "f1";
  const spec = CAR_CATALOG[team % CAR_CATALOG.length];
  const car = new Car(isEgo ? "EGO" : `AI${team}`, isEgo, spec, team % 6, track, mats, "soft", cls);
  car.physics = { ...car.physics, penaltiesEnabled: false };
  return car;
}

export function placeCar(car: Car, track: Track, progress: number, speed: number, lateral: number): void {
  car.setRollingStart(progress, speed, track);
  const p = track.pointAtProgress(progress);
  car.x += p.nx * lateral;
  car.z += p.nz * lateral;
  car.boosting = false;
  car.drsActive = false;
  car.inSlipstream = false;
  car.surface = "Asphalt";
  car.throttlePct = 0;
  car.brakePct = 0;
  car.gLat = 0;
  car.gLong = 0;
  car.frontWingDamage = 0;
  car.rearWingDamage = 0;
  car.suspensionDamage = 0;
  (car as unknown as { smoothSteer: number }).smoothSteer = 0;
  car.syncTransform();
}

/**
 * Scripted pure-pursuit driver on the racing line. It stands in for human laps
 * until some are recorded, and drives the traffic in race training.
 */
export function expertControls(car: Car, track: Track, pace: number, laneM: number): Controls {
  const q = track.query(car.x, car.z, car.trackY);
  const line = getRacingLine(track);
  const v = Math.max(0, car.speed);
  const look = 12 + 0.22 * v;
  const p = lineAhead(line, q.progress, look);
  const pt = track.pointAtProgress(q.progress + look / track.totalLen);
  const lane = Math.max(
    -(track.halfWidth - 2) - p.offset,
    Math.min(track.halfWidth - 2 - p.offset, laneM)
  );
  const err = wrapAngle(Math.atan2(-(p.z + pt.nz * lane - car.z), p.x + pt.nx * lane - car.x) - car.yaw);
  const maxYaw = 2.85 * Math.max(0.2, Math.min(v / 14, 1)) * (1 - Math.min(v / 130, 0.35));
  const want = Math.max(-1, Math.min(1, (2 * v * Math.sin(err)) / look / maxYaw));
  const target = Math.min(lineAhead(line, q.progress, 0).speed, lineAhead(line, q.progress, 10).speed) * pace;
  const dist = distancesAhead(line, q.progress);
  const brake = Math.max(0, Math.min(1, (v - target - 1) / 6));
  // Feed-forward to hold speed against drag, plus a correction towards the target.
  const throttle = brake > 0 ? 0 : Math.max(0, Math.min(1, 0.0078 * v + 0.2 * (target - v)));
  return {
    left: want > 0.15,
    right: want < -0.15,
    throttle: throttle > 0,
    brake: brake > 0,
    boost: car.hasErs() && car.ers > 10 && dist.straight > 60 && dist.brake > 60 && Math.abs(want) < 0.25,
    steerAxis: want,
    throttleAxis: throttle,
    brakeAxis: brake,
  };
}

/** Fuel and boost modes a sensible driver would pick: 0, 1 or 2 for each. */
export function expertModes(car: Car, track: Track, sessionMode: number, boost: boolean): [number, number] {
  const dist = distancesAhead(getRacingLine(track), track.query(car.x, car.z, car.trackY).progress);
  const straight = dist.straight > 60 && dist.brake > 40;
  if (sessionMode === 1) return [straight ? 2 : 1, boost ? 2 : 0];
  return [car.fuel < 20 ? 0 : 1, boost ? 1 : 0];
}

/** The expert in the policy's own action format. */
export function expertAction9(car: Car, track: Track, sessionMode: number): number[] {
  const c = expertControls(car, track, 1, 0);
  const [fuel, ers] = expertModes(car, track, sessionMode, c.boost);
  const out = [-(c.steerAxis ?? 0), (c.throttleAxis ?? 0) * 2 - 1, (c.brakeAxis ?? 0) * 2 - 1, 0, 0, 0, 0, 0, 0];
  out[3 + fuel] = 1;
  out[6 + ers] = 1;
  return out;
}

export { forwardFromYaw, rightFromYaw, wrapAngle };
