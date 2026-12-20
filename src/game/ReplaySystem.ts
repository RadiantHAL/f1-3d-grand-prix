export interface ReplayCarPose {
  x: number;
  z: number;
  yaw: number;
  speed: number;
}

export interface ReplayFrame {
  time: number;
  cars: ReplayCarPose[];
}

export class ReplaySystem {
  public playing = false;
  public playIndex = 0;
  private frames: ReplayFrame[] = [];
  private recordAccum = 0;
  private readonly maxFrames = 400; // ~20 seconds at 20 Hz
  private readonly sampleInterval = 0.05;

  public reset(): void {
    this.playing = false;
    this.playIndex = 0;
    this.frames = [];
    this.recordAccum = 0;
  }

  public record(dt: number, raceTime: number, cars: readonly ReplayCarPose[]): void {
    if (this.playing) return;
    this.recordAccum += dt;
    if (this.recordAccum < this.sampleInterval) return;
    this.recordAccum = 0;

    this.frames.push({
      time: raceTime,
      cars: cars.map((c) => ({ x: c.x, z: c.z, yaw: c.yaw, speed: c.speed })),
    });
    if (this.frames.length > this.maxFrames) {
      this.frames.shift();
    }
  }

  public startPlayback(): boolean {
    if (this.frames.length < 10) return false;
    this.playing = true;
    this.playIndex = 0;
    return true;
  }

  public stopPlayback(): void {
    this.playing = false;
    this.playIndex = 0;
  }

  public stepPlayback(dt: number): ReplayFrame | null {
    if (!this.playing || this.frames.length === 0) return null;
    this.playIndex += dt / this.sampleInterval;
    if (this.playIndex >= this.frames.length - 1) {
      this.stopPlayback();
      return null;
    }
    return this.frames[Math.floor(this.playIndex)] ?? null;
  }

  public getProgressPct(): number {
    if (this.frames.length <= 1) return 0;
    return Math.min(100, Math.round((this.playIndex / (this.frames.length - 1)) * 100));
  }
}
