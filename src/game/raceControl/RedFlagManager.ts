export const MAX_RED_FLAGS_PER_RACE = 1;
export const RED_FLAG_START_COOLDOWN_LAPS = 3;
export const RED_FLAG_MIN_RACE_LAPS = 10;

export class RedFlagManager {
  public active = false;
  public remainingSecs = 0;
  public frozenRaceTime: number | null = null;
  public reason = "";
  public redFlagsThisRace = 0;
  public restartStyle: "standing" | "rolling" = "standing";

  public reset(): void {
    this.active = false;
    this.remainingSecs = 0;
    this.frozenRaceTime = null;
    this.reason = "";
    this.redFlagsThisRace = 0;
    this.restartStyle = "standing";
  }

  public canDeploy(
    totalLaps: number,
    leaderCompletedLaps: number,
    physicallyUnpassable = false
  ): boolean {
    if (this.active) return false;
    if (this.redFlagsThisRace >= MAX_RED_FLAGS_PER_RACE) return false;
    if (leaderCompletedLaps < RED_FLAG_START_COOLDOWN_LAPS) return false;
    if (totalLaps < RED_FLAG_MIN_RACE_LAPS && !physicallyUnpassable) return false;
    return true;
  }

  public deploy(
    currentRaceTime: number,
    reason: string,
    holdDurationSecs = 18,
    restartStyle: "standing" | "rolling" = "standing"
  ): boolean {
    if (this.active) return false;
    this.active = true;
    this.remainingSecs = Math.max(5, holdDurationSecs);
    this.frozenRaceTime = currentRaceTime;
    this.reason = reason;
    this.restartStyle = restartStyle;
    this.redFlagsThisRace += 1;
    return true;
  }

  public resume(): number | null {
    const frozen = this.frozenRaceTime;
    this.active = false;
    this.remainingSecs = 0;
    this.frozenRaceTime = null;
    this.reason = "";
    return frozen;
  }

  public update(dt: number): { readyToResume: boolean } {
    if (!this.active) return { readyToResume: false };
    this.remainingSecs = Math.max(0, this.remainingSecs - dt);
    return { readyToResume: this.remainingSecs <= 0 };
  }
}
