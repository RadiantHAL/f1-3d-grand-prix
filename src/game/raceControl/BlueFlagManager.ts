import { CarTelemetrySnapshot, CategorySafetyRules } from "./types";

export class BlueFlagManager {
  public readonly activeCarIndices = new Set<number>();
  private readonly ignoredTimers = new Map<number, number>();
  private readonly penalizedCars = new Set<number>();

  public reset(): void {
    this.activeCarIndices.clear();
    this.ignoredTimers.clear();
    this.penalizedCars.clear();
  }

  public update(
    dt: number,
    cars: readonly CarTelemetrySnapshot[],
    rules: CategorySafetyRules,
    isTimedSession: boolean,
    redFlagActive: boolean,
    safetyCarActive: boolean
  ): { penaltyEvents: Array<{ carIndex: number; code: string; seconds: number }> } {
    this.activeCarIndices.clear();
    const penaltyEvents: Array<{ carIndex: number; code: string; seconds: number }> = [];

    if (!rules.allowBlueFlags || isTimedSession || redFlagActive || safetyCarActive) {
      this.ignoredTimers.clear();
      return { penaltyEvents };
    }

    for (let i = 0; i < cars.length; i++) {
      const target = cars[i];
      if (target.finished || target.inPitLane || target.pitting) continue;

      let flagged = false;
      for (let j = 0; j < cars.length; j++) {
        if (i === j) continue;
        const faster = cars[j];
        if (faster.finished || faster.inPitLane || faster.pitting) continue;
        if (faster.completedLaps > target.completedLaps) {
          const tFrac = ((target.totalProgress % 1) + 1) % 1;
          const fFrac = ((faster.totalProgress % 1) + 1) % 1;
          let gap = tFrac - fFrac;
          if (gap < -0.5) gap += 1;
          if (gap > 0.5) gap -= 1;
          if (gap > 0 && gap < 0.045) {
            flagged = true;
            break;
          }
        }
      }

      if (flagged) {
        this.activeCarIndices.add(target.index);
        const nextWait = (this.ignoredTimers.get(target.index) ?? 0) + dt;
        this.ignoredTimers.set(target.index, nextWait);
        if (
          rules.blueFlagYieldTimeSecs > 0 &&
          rules.blueFlagPenaltySecs > 0 &&
          nextWait >= rules.blueFlagYieldTimeSecs &&
          !this.penalizedCars.has(target.index)
        ) {
          this.penalizedCars.add(target.index);
          penaltyEvents.push({
            carIndex: target.index,
            code: target.code,
            seconds: rules.blueFlagPenaltySecs,
          });
        }
      } else {
        this.ignoredTimers.delete(target.index);
        this.penalizedCars.delete(target.index);
      }
    }

    return { penaltyEvents };
  }
}
