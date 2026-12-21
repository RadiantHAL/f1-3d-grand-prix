import { CarTelemetrySnapshot, CategorySafetyRules } from "./types";

export class SafetyCarManager {
  public active = false;
  public inThisLap = false;
  public timer = 0;
  public duration = 26;
  public progress = 0;
  public speed = 0;
  public lappedCarsWaveByReleased = false;

  public reset(): void {
    this.active = false;
    this.inThisLap = false;
    this.timer = 0;
    this.duration = 26;
    this.progress = 0;
    this.speed = 0;
    this.lappedCarsWaveByReleased = false;
  }

  public deploy(leaderProgress: number, durationSecs = 26): boolean {
    if (this.active) return false;
    this.active = true;
    this.inThisLap = false;
    this.duration = Math.max(12, durationSecs);
    this.timer = this.duration;
    this.progress = (((leaderProgress % 1) + 1) + 0.03) % 1;
    this.speed = 34;
    this.lappedCarsWaveByReleased = false;
    return true;
  }

  public recall(): void {
    this.reset();
  }

  public update(
    dt: number,
    trackTotalLen: number,
    leaderProgress: number,
    rules: CategorySafetyRules,
    cars: readonly CarTelemetrySnapshot[]
  ): { justInThisLap: boolean; justRecalled: boolean; waveByIndices: number[] } {
    if (!this.active) {
      return { justInThisLap: false, justRecalled: false, waveByIndices: [] };
    }

    const prevInLap = this.inThisLap;
    this.timer = Math.max(0, this.timer - dt);
    if (this.timer <= 8.5 && this.timer > 0) {
      this.inThisLap = true;
    }
    const justInThisLap = !prevInLap && this.inThisLap;

    const waveByIndices: number[] = [];
    if (justInThisLap && rules.allowLappedCarWaveBy && !this.lappedCarsWaveByReleased) {
      this.lappedCarsWaveByReleased = true;
      const maxLaps = Math.max(0, ...cars.map((c) => c.completedLaps));
      for (const c of cars) {
        if (!c.finished && !c.inPitLane && c.completedLaps < maxLaps) {
          waveByIndices.push(c.index);
        }
      }
    }

    if (this.timer <= 0) {
      this.recall();
      return { justInThisLap: false, justRecalled: true, waveByIndices };
    }

    const lp = ((leaderProgress % 1) + 1) % 1;
    let gap = this.progress - lp;
    if (gap < -0.5) gap += 1;
    if (gap > 0.5) gap -= 1;

    const base = rules.scTargetSpeedMs;
    const targetSpeed = gap > 0.055 ? base - 5.5 : gap < 0.015 ? base + 6.5 : base;
    this.speed += (targetSpeed - this.speed) * Math.min(2.5 * dt, 1);

    const dp = (this.speed * dt) / Math.max(trackTotalLen, 100);
    this.progress = (this.progress + dp) % 1;

    return { justInThisLap, justRecalled: false, waveByIndices };
  }
}
