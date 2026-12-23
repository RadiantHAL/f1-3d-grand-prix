import type { Car, Controls } from "../Car";
import type { Track } from "../Track";
import { actionFromDriver, advanceState, newDriverState, type Mode } from "./decodeAction";
import { buildObservationVector, type ObservationContext } from "./ObservationBuilder";
import { AUTONOMOUS_DECISION_SECS, AUTONOMOUS_SCHEMA_VERSION } from "./types";

export interface RecordedSample {
  o: number[];
  a: number[];
  /** For the overlay: distance, speed, throttle, brake, fuel mode, boost mode. */
  t: [number, number, number, number, number, number];
}

export interface RecordedLap {
  schemaVersion: number;
  source: "human" | "expert";
  trackId: string;
  category: string;
  sessionMode: 0 | 1;
  lapTime: number;
  samples: RecordedSample[];
}

/** Records clean, complete laps as (observation -> controls) pairs. */
export class LapRecorder {
  public readonly laps: RecordedLap[] = [];
  private samples: RecordedSample[] = [];
  private window: { o: number[]; dist: number; speed: number; sum: number[]; frames: number } | null = null;
  private readonly state = newDriverState();
  private since = 0;
  private dirty = true; // the first, partial lap is never kept
  private lapsSeen = -1;
  private trackId = "";
  private lastLapTime = 0;

  constructor(private readonly source: RecordedLap["source"] = "human") {}

  /** Call once per physics step for the recorded car, before `car.update`. */
  public record(dt: number, ctx: ObservationContext, controls: Controls): void {
    const { car, track } = ctx;
    this.checkLap(car, track, ctx);
    if (car.pitting || car.inPitLane || car.waitingInGarage || ctx.weather !== "dry") this.dirty = true;
    const surface = car.surface;
    if (surface === "Gravel" || surface === "OffTrack" || surface === "Barrier") this.dirty = true;

    // One sample per decision: what the driver saw at its start, and the average
    // input over it, so keyboard taps become smooth analog targets.
    if (!this.window) {
      const built = buildObservationVector(ctx, this.state);
      if (!built.valid) {
        this.dirty = true;
        return;
      }
      this.window = {
        o: Array.from(built.obs, (x) => Math.round(x * 1e4) / 1e4),
        dist: Math.round(track.query(car.x, car.z, car.trackY).progress * track.totalLen),
        speed: Math.round(car.speed * 100) / 100,
        sum: new Array<number>(9).fill(0),
        frames: 0,
      };
      this.since = 0;
    }
    actionFromDriver(controls, car).forEach((x, i) => (this.window!.sum[i] += x));
    this.window.frames++;
    this.since += dt;
    if (this.since < AUTONOMOUS_DECISION_SECS - 1e-9) return;

    const w = this.window;
    this.window = null;
    const mean = w.sum.map((x) => x / w.frames);
    const pick = (from: number): Mode => {
      const part = mean.slice(from, from + 3);
      return part.indexOf(Math.max(...part)) as Mode;
    };
    const fuel = pick(3);
    const ers = pick(6);
    const a = [...mean.slice(0, 3).map((x) => Math.round(x * 1e4) / 1e4), 0, 0, 0, 0, 0, 0];
    a[3 + fuel] = 1;
    a[6 + ers] = 1;
    advanceState(this.state, mean[0], (mean[1] + 1) / 2, (mean[2] + 1) / 2, fuel, ers);
    this.samples.push({ o: w.o, a, t: [w.dist, w.speed, (mean[1] + 1) / 2, (mean[2] + 1) / 2, fuel, ers] });
  }

  private checkLap(car: Car, track: Track, ctx: ObservationContext): void {
    if (track.spec.id !== this.trackId) {
      this.trackId = track.spec.id;
      this.lapsSeen = car.completedLaps;
      this.samples = [];
        this.window = null;
      this.dirty = true;
      return;
    }
    if (car.completedLaps === this.lapsSeen) {
      // A restart or garage exit resets the clock without finishing a lap.
      if (car.lapTime < this.lastLapTime - 0.5) {
        this.samples = [];
        this.window = null;
        this.dirty = true;
      }
      this.lastLapTime = car.lapTime;
      return;
    }
    this.lastLapTime = car.lapTime;
    const forwardOne = car.completedLaps === this.lapsSeen + 1;
    if (forwardOne && !this.dirty && car.lastLap !== null && this.samples.length > 100) {
      this.laps.push({
        schemaVersion: AUTONOMOUS_SCHEMA_VERSION,
        source: this.source,
        trackId: track.spec.id,
        category: car.vehicleClass,
        sessionMode: ctx.sessionMode,
        lapTime: car.lastLap,
        samples: this.samples,
      });
    }
    this.lapsSeen = car.completedLaps;
    this.samples = [];
        this.window = null;
    // Restarts and teleports reset the counter; only a normal lap starts clean.
    this.dirty = !forwardOne;
  }

  /** A collision or other incident spoils the lap in progress. */
  public invalidate(): void {
    this.dirty = true;
  }

  public toJsonl(): string {
    return this.laps.map((l) => JSON.stringify(l)).join("\n") + "\n";
  }
}
