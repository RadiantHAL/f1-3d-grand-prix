import { CarTelemetrySnapshot, CategorySafetyRules } from "./types";

export const SC_DEPLOY_GRACE_SECS = 4.5;
export const SC_QUEUE_PROGRESS_WINDOW = 0.08;

export class SafetyCarManager {
  public active = false;
  public inThisLap = false;
  public timer = 0;
  public duration = 26;
  public graceRemaining = 0;
  public progress = 0;
  public speed = 0;
  public lappedCarsWaveByReleased = false;
  public playerInQueue = false;
  public deltaEnforcementActive = false;
  public drsEnabledAfterLap: number | null = null;
  public awaitingControlLineRestart = false;
  public leaderLapAtRecall: number | null = null;

  public reset(): void {
    this.active = false;
    this.inThisLap = false;
    this.timer = 0;
    this.duration = 26;
    this.graceRemaining = 0;
    this.progress = 0;
    this.speed = 0;
    this.lappedCarsWaveByReleased = false;
    this.playerInQueue = false;
    this.deltaEnforcementActive = false;
    this.drsEnabledAfterLap = null;
    this.awaitingControlLineRestart = false;
    this.leaderLapAtRecall = null;
  }

  public deploy(leaderProgress: number, durationSecs = 26): boolean {
    if (this.active) return false;
    this.active = true;
    this.inThisLap = false;
    this.duration = Math.max(14, durationSecs);
    this.timer = this.duration;
    this.graceRemaining = SC_DEPLOY_GRACE_SECS;
    this.progress = (((leaderProgress % 1) + 1) + 0.03) % 1;
    this.speed = 34;
    this.lappedCarsWaveByReleased = false;
    this.playerInQueue = false;
    this.deltaEnforcementActive = false;
    this.awaitingControlLineRestart = false;
    this.leaderLapAtRecall = null;
    return true;
  }

  public recall(leaderCompletedLaps?: number): void {
    const prevDrsLap =
      leaderCompletedLaps !== undefined ? leaderCompletedLaps + 1 : this.drsEnabledAfterLap;
    this.active = false;
    this.inThisLap = false;
    this.timer = 0;
    this.graceRemaining = 0;
    this.speed = 0;
    this.playerInQueue = false;
    this.deltaEnforcementActive = false;
    this.drsEnabledAfterLap = prevDrsLap;
    if (leaderCompletedLaps !== undefined) {
      this.leaderLapAtRecall = leaderCompletedLaps;
      this.awaitingControlLineRestart = true;
    }
  }

  public isDrsLockedForLap(carCompletedLaps: number): boolean {
    if (this.active) return true;
    if (this.drsEnabledAfterLap !== null && carCompletedLaps < this.drsEnabledAfterLap) {
      return true;
    }
    return false;
  }

  public markControlLineCrossed(): void {
    this.awaitingControlLineRestart = false;
  }

  public update(
    dt: number,
    trackTotalLen: number,
    leaderProgress: number,
    rules: CategorySafetyRules,
    cars: readonly CarTelemetrySnapshot[],
    leaderCompletedLaps?: number
  ): {
    justInThisLap: boolean;
    justRecalled: boolean;
    waveByIndices: number[];
    playerInQueue: boolean;
  } {
    if (!this.active) {
      // Check if leader crossed start/finish control line after SC recall
      const maxLaps = leaderCompletedLaps ?? Math.max(0, ...cars.map((c) => c.completedLaps));
      if (this.awaitingControlLineRestart && this.leaderLapAtRecall !== null && maxLaps > this.leaderLapAtRecall) {
        this.awaitingControlLineRestart = false;
      }
      if (this.drsEnabledAfterLap !== null && maxLaps >= this.drsEnabledAfterLap) {
        this.drsEnabledAfterLap = null;
      }
      return {
        justInThisLap: false,
        justRecalled: false,
        waveByIndices: [],
        playerInQueue: false,
      };
    }

    const prevInLap = this.inThisLap;
    this.timer = Math.max(0, this.timer - dt);
    if (this.graceRemaining > 0) {
      this.graceRemaining = Math.max(0, this.graceRemaining - dt);
    }
    if (this.timer <= 8.5 && this.timer > 0) {
      this.inThisLap = true;
    }
    const justInThisLap = !prevInLap && this.inThisLap;

    // Track whether the player has caught up to the physical SC queue.
    // Once in the queue, delta penalties are disabled and only No Overtaking applies.
    const player = cars.find((c) => c.isPlayer);
    if (player && !player.inPitLane && !player.pitting && !player.finished) {
      const pFrac = ((player.totalProgress % 1) + 1) % 1;
      let distBehindSc = this.progress - pFrac;
      if (distBehindSc < -0.5) distBehindSc += 1;
      if (distBehindSc > 0.5) distBehindSc -= 1;
      this.playerInQueue = distBehindSc >= 0 && distBehindSc <= SC_QUEUE_PROGRESS_WINDOW;
    } else {
      this.playerInQueue = false;
    }

    this.deltaEnforcementActive = this.graceRemaining <= 0 && !this.playerInQueue;

    // Unlapping: wave past lapped cars when SC lights go out ("LAPPED CARS MAY NOW OVERTAKE")
    const waveByIndices: number[] = [];
    if (justInThisLap && rules.allowLappedCarWaveBy && !this.lappedCarsWaveByReleased) {
      this.lappedCarsWaveByReleased = true;
      const maxLaps = leaderCompletedLaps ?? Math.max(0, ...cars.map((c) => c.completedLaps));
      for (const c of cars) {
        if (!c.finished && !c.inPitLane && !c.retired && c.completedLaps < maxLaps) {
          waveByIndices.push(c.index);
        }
      }
    }

    if (this.timer <= 0) {
      const maxLaps = leaderCompletedLaps ?? Math.max(0, ...cars.map((c) => c.completedLaps));
      this.recall(maxLaps);
      return {
        justInThisLap: false,
        justRecalled: true,
        waveByIndices,
        playerInQueue: false,
      };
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

    return {
      justInThisLap,
      justRecalled: false,
      waveByIndices,
      playerInQueue: this.playerInQueue,
    };
  }
}
