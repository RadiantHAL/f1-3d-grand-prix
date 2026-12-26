import { resolveCarCollisions, type Car, type Controls } from "../../src/game/Car";
import { buildObservationVector, trafficNear } from "../../src/game/autonomousAI/ObservationBuilder";
import { decodeAction, fuelShort, newDriverState, type DriverState } from "../../src/game/autonomousAI/decodeAction";
import { distancesAhead, getRacingLine, lineAhead, lineIndex } from "../../src/game/autonomousAI/RacingLine";
import { AUTONOMOUS_DECISION_SECS, type AutonomousCategory } from "../../src/game/autonomousAI/types";
import { DT, expertAction9, expertControls, getTrack, makeCar, placeCar, wrapAngle } from "./world";

const STEPS_PER_DECISION = Math.round(AUTONOMOUS_DECISION_SECS / DT);
/** resolveCarCollisions intensities at which the game calls VSC and a red flag. */
export const VSC_HIT = 0.55;
export const RED_FLAG_HIT = 0.85;
export const F1_DIFFICULTY_LEVELS = [0.0, 0.25, 0.5, 0.75, 1.0] as const;

export interface EnvOptions {
  sessionMode: 0 | 1;
  opponents: number;
  /** Flying lap from a fixed point, for measuring lap time. */
  evaluate: boolean;
  trace: boolean;
  /** Optional fixed difficulty_level (0..1) for F1; undefined samples uniformly. */
  difficultyLevel?: number;
}

export interface EpisodeEnd {
  reason: "wall" | "offtrack" | "spin" | "stall" | "contact" | "lap" | "timeout";
  trackId: string;
  sessionMode: number;
  opponents: number;
  lapTime: number | null;
  redFlagHits: number;
  overtakes: number;
  distance: number;
  /** Where the episode ended, to find the corners that cause DNFs. */
  progressPct: number;
  x: number;
  z: number;
  speed: number;
  terminalObs?: number[];
  trace?: number[][];
}

export class RacingEnv {
  private car!: Car;
  private others: Car[] = [];
  private lanes: number[] = [];
  private paces: number[] = [];
  private ahead: boolean[] = [];
  private cars: Car[] = [];
  private trackId = "";
  private time = 0;
  private slow = 0;
  private prevS = 0;
  private state: DriverState = newDriverState();
  private totalLaps = 999;
  private ranDry = false;
  private lapStart = -1;
  private distance = 0;
  private redFlagHits = 0;
  private overtakes = 0;
  private difficultyLevel = 0.5;
  private trace: number[][] = [];
  private cumulative = new Map<string, number[]>();
  private random: () => number;

  constructor(
    private readonly category: AutonomousCategory,
    private readonly trackList: string[],
    public options: EnvOptions,
    private readonly index: number,
    seed: number
  ) {
    let s = seed * 2654435761 + index * 97531 + 1;
    this.random = () => {
      s = (s * 48271) % 2147483647;
      return s / 2147483647;
    };
    this.reset();
  }

  private get track() {
    return getTrack(this.trackId);
  }

  /** Distance along the racing line for a track progress value. */
  private lineDistance(progress: number): number {
    const line = getRacingLine(this.track);
    let cum = this.cumulative.get(this.trackId);
    if (!cum) {
      cum = [0];
      for (let i = 1; i <= line.points.length; i++) {
        const a = line.points[i - 1];
        const b = line.points[i % line.points.length];
        cum.push(cum[i - 1] + Math.hypot(b.x - a.x, b.z - a.z));
      }
      this.cumulative.set(this.trackId, cum);
    }
    const u = (((progress % 1) + 1) % 1) * line.points.length;
    const i = Math.floor(u) % line.points.length;
    return cum[i] + (cum[i + 1] - cum[i]) * (u - Math.floor(u));
  }

  public reset(): void {
    const o = this.options;
    this.trackId = o.evaluate
      ? this.trackList[this.index % this.trackList.length]
      : this.trackList[Math.floor(this.random() * this.trackList.length)];
    const track = this.track;
    const line = getRacingLine(track);
    // Cars are reused across tracks: placeCar resets their state.
    const needed = 1 + o.opponents;
    while (this.cars.length < needed) {
      const i = this.cars.length;
      this.cars.push(makeCar(this.category, track, this.index + i, i === 0));
    }
    const cars = this.cars;
    this.car = cars[0];
    this.others = cars.slice(1, 1 + o.opponents);
    if (this.category === "f1") {
      this.difficultyLevel =
        o.difficultyLevel !== undefined
          ? o.difficultyLevel
          : o.evaluate
            ? F1_DIFFICULTY_LEVELS[this.index % F1_DIFFICULTY_LEVELS.length]
            : F1_DIFFICULTY_LEVELS[Math.floor(this.random() * F1_DIFFICULTY_LEVELS.length)];
      this.car.aiDifficultyLevel = this.difficultyLevel;
    }

    const start = o.evaluate
      ? (o.opponents ? 0.9 : 0.92) - 0.012 * Math.floor(this.index / this.trackList.length)
      : this.random();
    const onLine = lineAhead(line, start, 0);
    const jitter = o.evaluate ? 0 : (this.random() - 0.5) * 8;
    const lateral = Math.max(-(track.halfWidth - 2), Math.min(track.halfWidth - 2, onLine.offset + jitter));
    const speed = o.evaluate ? Math.min(40, onLine.speed) : onLine.speed * (0.35 + 0.6 * this.random());
    placeCar(this.car, track, start, speed, lateral);
    this.car.ers = o.evaluate ? 100 : 10 + 90 * this.random();
    // Race running has a real lap count and sometimes a nearly empty tank.
    this.totalLaps = o.sessionMode === 1 ? 999 : o.evaluate ? 3 : 3 + Math.floor(this.random() * 3);
    this.car.fuel = o.sessionMode === 1 ? 15 : o.evaluate ? 70 : 4 + 96 * this.random();
    this.car.setup = { ...this.car.setup, fuelMix: "standard", ersLevel: 2 };

    this.lanes = [];
    this.paces = [];
    this.others.forEach((other, i) => {
      // Traffic ahead on a short, clear road; slower than the line so it can be passed.
      const p = start + (18 + i * 22 + this.random() * 6) / track.totalLen;
      const lane = (i % 2 ? 1 : -1) * (2 + this.random() * 3);
      const at = lineAhead(line, p, 0);
      const lat = Math.max(-(track.halfWidth - 2), Math.min(track.halfWidth - 2, at.offset + lane));
      const pace = 0.62 + this.random() * 0.25;
      placeCar(other, track, p % 1, Math.min(speed, at.speed * pace), lat);
      this.lanes.push(lane);
      this.paces.push(pace);
    });
    this.ahead = this.others.map(() => true);

    this.time = 0;
    this.slow = 0;
    this.state = newDriverState();
    this.state.throttle = 1;
    this.ranDry = false;
    this.prevS = this.lineDistance(start);
    this.lapStart = -1;
    this.distance = 0;
    this.redFlagHits = 0;
    this.overtakes = 0;
    this.trace = [];
  }

  public observe(): number[] {
    const built = buildObservationVector({
      car: this.car,
      track: this.track,
      others: this.others,
      sessionMode: this.options.sessionMode,
      weather: "dry",
      totalLaps: this.totalLaps,
      category: this.category,
      difficultyLevel: this.category === "f1" ? this.difficultyLevel : undefined,
    }, this.state);
    if (!built.valid) throw new Error(built.reason ?? "invalid observation");
    return Array.from(built.obs);
  }

  public expertAction(): number[] {
    return expertAction9(this.car, this.track, this.options.sessionMode);
  }

  private lateralRatio(): number {
    const q = this.track.query(this.car.x, this.car.z, this.car.trackY);
    return ((this.car.x - q.closestX) * q.nx + (this.car.z - q.closestZ) * q.nz) / this.track.halfWidth;
  }

  public step(action: number[]): { obs: number[]; reward: number; done: boolean; end: EpisodeEnd | null } {
    const track = this.track;
    const car = this.car;
    const line = getRacingLine(track);
    const prev = { ...this.state };
    const d = decodeAction(action, this.state, {
      lateralRatio: this.lateralRatio(),
      ers: car.ers,
      traffic: trafficNear(car, this.others),
      saveFuel: fuelShort(car, track.totalLen, this.totalLaps, this.state.fuelMode === 0),
    });
    car.setup = { ...car.setup, fuelMix: d.fuelMix, ersLevel: d.ersLevel };
    const before = track.query(car.x, car.z, car.trackY).progress;
    const boostWasLegal = car.ersLockReason === null;
    let reward = 0;
    let reason: EpisodeEnd["reason"] | null = null;
    let lapTime: number | null = null;

    const all = [car, ...this.others];
    const otherControls: Controls[] = this.others.map((o, i) => this.trafficControls(o, i));
    for (let s = 0; s < STEPS_PER_DECISION && !reason; s++) {
      const laps = car.completedLaps;
      car.update(DT, d.controls, track, this.totalLaps, this.time, all, 0, "dry");
      this.others.forEach((o, i) => o.update(DT, otherControls[i], track, this.totalLaps, this.time, all, i + 1, "dry"));
      this.time += DT;
      if (all.length > 1) {
        for (const ev of resolveCarCollisions(all)) {
          if (!ev.involvesPlayer) continue;
          if (ev.intensity > RED_FLAG_HIT) this.redFlagHits++;
          if (ev.intensity > VSC_HIT) reason = "contact";
          else reward -= 0.15;
        }
      }
      if (car.completedLaps > laps) {
        if (this.lapStart >= 0) {
          lapTime = this.time - this.lapStart;
          if (this.options.evaluate) reason = reason ?? "lap";
        }
        this.lapStart = this.time;
      }
      const q = track.query(car.x, car.z, car.trackY);
      if (q.dist > track.barrierDist - 1.1) reason = "wall";
      else if (car.surface === "Gravel" || car.surface === "OffTrack" || car.surface === "Barrier") reason = "offtrack";
      else if (Math.abs(wrapAngle(Math.atan2(-track.pointAtProgress(q.progress).tz, track.pointAtProgress(q.progress).tx) - car.yaw)) > 1.75)
        reason = "spin";
    }

    const q = track.query(car.x, car.z, car.trackY);
    const sNow = this.lineDistance(q.progress);
    let ds = sNow - this.prevS;
    if (ds > line.length / 2) ds -= line.length;
    if (ds < -line.length / 2) ds += line.length;
    this.prevS = sNow;
    this.distance += ds;

    // Progress along the racing line, not raw speed.
    const diff = this.category === "f1" ? this.difficultyLevel : 1.0;
    const isF1 = this.category === "f1";
    const here = lineAhead(line, q.progress, 0);
    const lateral = (car.x - q.closestX) * q.nx + (car.z - q.closestZ) * q.nz;
    const offLine = Math.abs(lateral - here.offset);
    reward += (isF1 ? 0.045 + 0.025 * diff : 0.06) * ds;
    reward -= 0.05; // every tick costs time
    if (isF1 && diff < 0.75) {
      const targetPaceScale = 0.78 + 0.24 * diff;
      if (car.speed > here.speed * targetPaceScale + 3) {
        reward -= 0.025 * (1 - diff);
      }
    }
    if (ds > 0.3) {
      reward += 0.03 * Math.max(0, 1 - offLine / 5);
      const from = lineIndex(line, before);
      const to = lineIndex(line, q.progress);
      for (let i = from; i !== to && offLine < 3; i = (i + 1) % line.points.length) {
        if (line.points[i].apex) reward += isF1 ? 0.4 * (0.5 + 0.75 * diff) : 0.4;
        if ((to - i + line.points.length) % line.points.length > 20) break;
      }
    }
    // Smooth inputs: penalise asking for a big step away from the last action.
    const jump =
      (action[0] - prev.steer) ** 2 +
      ((action[1] + 1) / 2 - prev.throttle) ** 2 +
      ((action[2] + 1) / 2 - prev.brake) ** 2;
    reward -= 0.015 * Math.min(jump, 4);
    if (this.state.fuelMode !== prev.fuelMode) reward -= 0.05;
    if (this.state.ersMode !== prev.ersMode) reward -= 0.05;

    // Fuel and energy strategy.
    const dist = distancesAhead(line, q.progress);
    const straight = Math.abs(car.steeringState) < 0.3 && dist.straight > 60 && dist.brake > 40;
    const slowSector = dist.straight < 30 || dist.brake < 40;
    const quali = this.options.sessionMode === 1;
    const rivalNear = this.others.some((o) => Math.hypot(o.x - car.x, o.z - car.z) < 30);
    if (car.boosting) {
      if (straight) reward += quali || rivalNear ? 0.04 : 0.01;
      else if (Math.abs(car.steeringState) > 0.5 || dist.brake < 25) reward -= 0.05;
      if (!quali && !rivalNear && this.state.ersMode === 2) reward -= 0.02;
    }
    if (quali) {
      if (this.state.fuelMode === 2 && straight) reward += 0.012;
      if (this.state.fuelMode === 0) reward -= 0.012;
    } else {
      if (slowSector && this.state.fuelMode === 0) reward += 0.006;
      if (slowSector && this.state.ersMode === 0) reward += 0.004;
      if (!rivalNear && this.state.fuelMode === 2) reward -= 0.008;
      reward += 0.004 * (car.ers / 100);
    }
    if (car.fuel <= 0.1 && !this.ranDry) {
      this.ranDry = true;
      reward -= 5;
    }
    if (car.hasErs() && car.ers <= 3 && dist.straight > 100) reward -= 0.03;

    // Running within about half a metre of the run-off at speed.
    if (car.speed > 40 && q.dist > track.halfWidth + track.kerbWidth - 1.5) reward -= 0.06;

    // Do not dive into the back of a car: lift or move over while there is room.
    // For F1 difficulty >= 0.50 reward slipstream/tow on straights; >= 0.75 reward inside-line defense.
    for (const o of this.others) {
      const dx = o.x - car.x;
      const dz = o.z - car.z;
      const f = dx * Math.cos(car.yaw) - dz * Math.sin(car.yaw);
      const r = dx * Math.sin(car.yaw) + dz * Math.cos(car.yaw);
      const closing = car.speed - o.speed;
      if (f > 0 && f < 6 + 0.5 * closing && Math.abs(r) < 3 && closing > 2) reward -= 0.012 * Math.min(closing, 25);
      else if (Math.abs(f) < 5 && Math.abs(r) < 3) reward -= 0.08;
      if (isF1 && diff >= 0.5 && straight && f > 7 && f < 45 && Math.abs(r) < 2.4) {
        reward += 0.03 * (diff >= 0.75 ? 1.35 : 1.0);
      }
      if (
        isF1 &&
        diff >= 0.75 &&
        f < -2 &&
        f > -22 &&
        Math.abs(r) < 5 &&
        o.speed > car.speed &&
        dist.brake < 90 &&
        Math.abs(lateral) < track.halfWidth * 0.65
      ) {
        reward += 0.025 * diff;
      }
    }
    if (isF1 && dist.brake > 0 && dist.brake < 45 && car.brakePct > 10) {
      const speedErr = Math.abs(car.speed - here.speed);
      if (speedErr < 8) reward += 0.015 * diff * (1 - speedErr / 8);
    }

    // Clean passes.
    this.others.forEach((o, i) => {
      const gap = (o.totalProgress - car.totalProgress) * track.totalLen;
      if (this.ahead[i] && gap < -6) {
        this.ahead[i] = false;
        this.overtakes++;
        reward += isF1 && diff >= 0.75 ? 3 + 2.5 * ((diff - 0.5) / 0.5) : 3;
      }
    });

    this.slow = car.speed < 6 ? this.slow + AUTONOMOUS_DECISION_SECS : 0;
    if (!reason && this.slow > 3) reason = "stall";
    const limit = this.options.evaluate ? 220 : 30;
    if (!reason && this.time >= limit) reason = "timeout";

    if (reason === "wall" || reason === "offtrack" || reason === "spin" || reason === "contact" || reason === "stall") {
      // Faster crashes cost more, so braking late is never worth the gamble.
      reward -= 15 + Math.abs(car.speed) * 0.12;
    }

    if (this.options.trace) {
      this.trace.push([
        this.distance,
        car.speed,
        d.controls.throttleAxis ?? 0,
        d.controls.brakeAxis ?? 0,
        this.state.fuelMode,
        this.state.ersMode,
        q.progress * track.totalLen,
      ]);
    }

    let obs = this.observe();
    let end: EpisodeEnd | null = null;
    if (reason) {
      end = {
        reason,
        trackId: this.trackId,
        sessionMode: this.options.sessionMode,
        opponents: this.others.length,
        lapTime,
        redFlagHits: this.redFlagHits,
        overtakes: this.overtakes,
        distance: this.distance,
        progressPct: Math.round(q.progress * 1000) / 10,
        x: Math.round(car.x * 10) / 10,
        z: Math.round(car.z * 10) / 10,
        speed: Math.round(car.speed * 10) / 10,
        terminalObs: reason === "timeout" ? obs : undefined,
        trace: this.options.trace ? this.trace : undefined,
      };
      this.reset();
      obs = this.observe();
    }
    return { obs, reward, done: reason !== null, end };
  }

  private trafficControls(o: Car, i: number): Controls {
    // A driver alongside leaves a car's width instead of turning in.
    const ox = this.car.x - o.x;
    const oz = this.car.z - o.z;
    const side = ox * Math.sin(o.yaw) + oz * Math.cos(o.yaw);
    const along = Math.abs(ox * Math.cos(o.yaw) - oz * Math.sin(o.yaw)) < 9 && Math.abs(side) < 7;
    const c = expertControls(o, this.track, this.paces[i], this.lanes[i] - (along ? Math.sign(side) * 4 : 0));
    // Traffic lifts rather than driving into the car in front, including the learner.
    const dx = this.car.x - o.x;
    const dz = this.car.z - o.z;
    const f = dx * Math.cos(o.yaw) - dz * Math.sin(o.yaw);
    const r = dx * Math.sin(o.yaw) + dz * Math.cos(o.yaw);
    if (f > 0 && f < 9 && Math.abs(r) < 3 && o.speed > this.car.speed) c.throttle = false;
    c.boost = false;
    return c;
  }
}
