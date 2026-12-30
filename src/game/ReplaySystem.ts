export interface ReplayCarPose {
  x: number;
  z: number;
  yaw: number;
  speed: number;
  steerAngle?: number;
  braking?: boolean;
  bodyPitch?: number;
  bodyRoll?: number;
}

export interface ReplayFrame {
  time: number;
  cars: ReplayCarPose[];
}

export type PhotoFilter = "none" | "vivid" | "noir" | "sunset" | "broadcast";

/**
 * Rolling 60-second Instant Replay Buffer (20 Hz, 1200 frames) with rewind/scrub,
 * auto-cutting TV Broadcast camera poses, and Photo Mode PNG export.
 */
export class ReplaySystem {
  public playing = false;
  public playIndex = 0;
  public photoMode = false;
  public photoFov = 50;
  public photoFilter: PhotoFilter = "none";
  private frames: ReplayFrame[] = [];
  private recordAccum = 0;
  private readonly maxFrames = 1200; // 60 seconds at 20 Hz
  private readonly sampleInterval = 0.05;

  public reset(): void {
    this.playing = false;
    this.playIndex = 0;
    this.frames = [];
    this.recordAccum = 0;
  }

  public record(dt: number, raceTime: number, cars: readonly ReplayCarPose[]): void {
    if (this.playing || this.photoMode) return;
    this.recordAccum += dt;
    if (this.recordAccum < this.sampleInterval) return;
    this.recordAccum = 0;

    this.frames.push({
      time: raceTime,
      cars: cars.map((c) => ({
        x: c.x,
        z: c.z,
        yaw: c.yaw,
        speed: c.speed,
        steerAngle: c.steerAngle ?? 0,
        braking: Boolean(c.braking),
        bodyPitch: c.bodyPitch ?? 0,
        bodyRoll: c.bodyRoll ?? 0,
      })),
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

  public seek(pct: number): ReplayFrame | null {
    if (this.frames.length === 0) return null;
    const clamped = Math.max(0, Math.min(100, pct)) / 100;
    this.playIndex = clamped * (this.frames.length - 1);
    return this.frames[Math.floor(this.playIndex)] ?? null;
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

  public getBroadcastCameraPose(carX: number, carY: number, carZ: number, yaw: number, raceTime: number) {
    const cut = Math.floor(raceTime / 5) % 3;
    if (cut === 0) {
      return { x: carX + Math.sin(yaw + 0.6) * 14, y: carY + 3.2, z: carZ + Math.cos(yaw + 0.6) * 14 };
    }
    if (cut === 1) {
      return { x: carX - Math.sin(yaw) * 20, y: carY + 9.5, z: carZ - Math.cos(yaw) * 20 };
    }
    return { x: carX + Math.cos(yaw) * 9, y: carY + 1.4, z: carZ - Math.sin(yaw) * 9 };
  }

  public capturePhotoPng(canvas: HTMLCanvasElement, filename = "f1-photo.png"): string | null {
    try {
      const url = canvas.toDataURL("image/png");
      const a = document.createElement("a");
      a.href = url;
      a.download = filename;
      a.click();
      return url;
    } catch {
      return null;
    }
  }

  public getFrameCount(): number {
    return this.frames.length;
  }
}
