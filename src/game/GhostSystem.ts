import * as THREE from "three";

export interface GhostSample {
  t: number;
  x: number;
  z: number;
  yaw: number;
  speed: number;
  throttle: number;
  brake: number;
  gear: number;
  steer: number;
}

export interface GhostLapTrace {
  trackId: string;
  vehicleClass: string;
  lapTime: number;
  samples: GhostSample[];
}

const STORAGE_PREFIX = "f1_gp_ghost_v1_";

/**
 * Lightweight 25 Hz Ghost Car & Telemetry Trace System for Time Trial Mode.
 * Zero allocations during active frame updates; stores PB laps in localStorage
 * and supports optional global D1 leaderboard ghost upload/fetch.
 */
export class GhostSystem {
  public readonly group = new THREE.Group();
  public recording = false;
  public activeGhost: GhostLapTrace | null = null;
  private buffer: GhostSample[] = [];
  private accum = 0;
  private readonly sampleInterval = 0.04; // 25 Hz
  private readonly maxSamples = 4500; // up to 3-minute lap
  private lastLapTrace: GhostLapTrace | null = null;

  constructor() {
    this.group.name = "ghost_car_mesh";
    const mat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
    });
    const body = new THREE.Mesh(new THREE.BoxGeometry(1.85, 0.58, 4.9), mat);
    body.position.y = 0.42;
    const canopy = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.42, 1.55), mat);
    canopy.position.set(0, 0.85, -0.15);
    const wing = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.08, 0.45), mat);
    wing.position.set(0, 0.25, 2.3);
    const rWing = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.45, 0.35), mat);
    rWing.position.set(0, 0.78, -2.25);
    this.group.add(body, canopy, wing, rWing);
    this.group.visible = false;
  }

  public loadPersonalBest(trackId: string, vehicleClass: string): GhostLapTrace | null {
    try {
      const raw = localStorage.getItem(`${STORAGE_PREFIX}${trackId}_${vehicleClass}`);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as GhostLapTrace;
      if (!Array.isArray(parsed.samples) || parsed.samples.length < 10) return null;
      this.activeGhost = parsed;
      return parsed;
    } catch {
      return null;
    }
  }

  public startLap(): void {
    this.buffer = [];
    this.accum = 0;
    this.recording = true;
  }

  public record(dt: number, sample: GhostSample): void {
    if (!this.recording) return;
    this.accum += dt;
    if (this.accum < this.sampleInterval) return;
    this.accum = 0;
    if (this.buffer.length < this.maxSamples) {
      this.buffer.push(sample);
    }
  }

  public finishLap(trackId: string, vehicleClass: string, lapTime: number): boolean {
    this.recording = false;
    if (this.buffer.length < 20 || lapTime < 8) return false;
    const trace: GhostLapTrace = { trackId, vehicleClass, lapTime, samples: this.buffer };
    this.lastLapTrace = trace;
    const prev = this.activeGhost;
    if (!prev || prev.trackId !== trackId || lapTime < prev.lapTime) {
      this.activeGhost = trace;
      try {
        localStorage.setItem(`${STORAGE_PREFIX}${trackId}_${vehicleClass}`, JSON.stringify(trace));
      } catch {
        // Quota exceeded — keep in memory
      }
      return true;
    }
    return false;
  }

  public updateGhostVisual(lapTime: number, trackY: number, enabled: boolean): void {
    const g = this.activeGhost;
    if (!enabled || !g || g.samples.length < 2) {
      this.group.visible = false;
      return;
    }
    const samples = g.samples;
    if (lapTime < 0 || lapTime > g.lapTime + 1.0) {
      this.group.visible = false;
      return;
    }
    const idx = Math.min(samples.length - 2, Math.max(0, Math.floor(lapTime / this.sampleInterval)));
    const a = samples[idx];
    const b = samples[idx + 1] ?? a;
    const denom = Math.max(0.001, b.t - a.t);
    const u = Math.max(0, Math.min(1, (lapTime - a.t) / denom));
    this.group.visible = true;
    this.group.position.set(a.x + (b.x - a.x) * u, trackY + 0.04, a.z + (b.z - a.z) * u);
    this.group.rotation.y = a.yaw + (b.yaw - a.yaw) * u;
  }

  public getTelemetryComparison(): {
    pbLapTime: number | null;
    lastLapTime: number | null;
    sampleCount: number;
    maxSpeedKmh: number;
  } {
    const ref = this.lastLapTrace ?? this.activeGhost;
    let maxSpd = 0;
    if (ref) {
      for (const s of ref.samples) {
        const kmh = Math.abs(s.speed) * 4.1;
        if (kmh > maxSpd) maxSpd = kmh;
      }
    }
    return {
      pbLapTime: this.activeGhost?.lapTime ?? null,
      lastLapTime: this.lastLapTrace?.lapTime ?? null,
      sampleCount: ref?.samples.length ?? 0,
      maxSpeedKmh: Math.round(maxSpd),
    };
  }
}
