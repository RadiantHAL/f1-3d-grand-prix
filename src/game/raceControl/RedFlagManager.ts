export class RedFlagManager {
  public active = false;
  public remainingSecs = 0;
  public frozenRaceTime: number | null = null;
  public reason = "";

  public reset(): void {
    this.active = false;
    this.remainingSecs = 0;
    this.frozenRaceTime = null;
    this.reason = "";
  }

  public deploy(currentRaceTime: number, reason: string, holdDurationSecs = 18): boolean {
    if (this.active) return false;
    this.active = true;
    this.remainingSecs = Math.max(5, holdDurationSecs);
    this.frozenRaceTime = currentRaceTime;
    this.reason = reason;
    return true;
  }

  public resume(): number | null {
    const frozen = this.frozenRaceTime;
    this.reset();
    return frozen;
  }

  public update(dt: number): { readyToResume: boolean } {
    if (!this.active) return { readyToResume: false };
    this.remainingSecs = Math.max(0, this.remainingSecs - dt);
    return { readyToResume: this.remainingSecs <= 0 };
  }
}
