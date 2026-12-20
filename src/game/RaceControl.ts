export type RaceFlag =
  | "GREEN"
  | "YELLOW"
  | "DOUBLE_YELLOW"
  | "BLUE"
  | "BLACK_WHITE"
  | "BLACK"
  | "RED"
  | "CHEQUERED";

export interface PenaltyRecord {
  carIndex: number;
  driverCode: string;
  reason: string;
  seconds: number;
  time: number;
}

export interface RaceControlState {
  flag: RaceFlag;
  message: string;
  vscDelta: number; // positive = compliant/under limit, negative = too fast
  vscSpeeding: boolean;
  yellowTimer: number;
  doubleYellowTimer: number;
  blueFlagActive: boolean;
  blackWhiteShown: boolean;
  disqualified: boolean;
  penalties: PenaltyRecord[];
}

export interface CarFlagSnapshot {
  isPlayer: boolean;
  code: string;
  speed: number;
  completedLaps: number;
  totalProgress: number;
  trackWarnings: number;
  penaltySeconds: number;
  finished: boolean;
  pitting: boolean;
  inPitLane: boolean;
  mkSpinTimer: number;
}

export class RaceControl {
  public flag: RaceFlag = "GREEN";
  public message = "";
  public vscDelta = 0;
  public vscSpeeding = false;
  public yellowTimer = 0;
  public doubleYellowTimer = 0;
  public blueFlagActive = false;
  public blackWhiteShown = false;
  public disqualified = false;
  public readonly penalties: PenaltyRecord[] = [];

  private vscWarningCooldown = 0;
  private lastWarnings = 0;

  public reset(): void {
    this.flag = "GREEN";
    this.message = "";
    this.vscDelta = 0;
    this.vscSpeeding = false;
    this.yellowTimer = 0;
    this.doubleYellowTimer = 0;
    this.blueFlagActive = false;
    this.blackWhiteShown = false;
    this.disqualified = false;
    this.vscWarningCooldown = 0;
    this.lastWarnings = 0;
    this.penalties.length = 0;
  }

  public recordYellow(double = false, duration = 6.0): void {
    if (double) {
      this.doubleYellowTimer = Math.max(this.doubleYellowTimer, duration);
    } else {
      this.yellowTimer = Math.max(this.yellowTimer, duration);
    }
  }

  public addPenalty(
    carIndex: number,
    driverCode: string,
    reason: string,
    seconds: number,
    raceTime: number
  ): void {
    this.penalties.unshift({
      carIndex,
      driverCode,
      reason,
      seconds,
      time: raceTime,
    });
    if (this.penalties.length > 8) {
      this.penalties.length = 8;
    }
  }

  public update(
    dt: number,
    raceTime: number,
    isTimed: boolean,
    redFlagActive: boolean,
    safetyCarActive: boolean,
    vscActive: boolean,
    cars: readonly CarFlagSnapshot[],
    playerIdx: number
  ): { newMessage: string | null; addPlayerPenaltySecs: number } {
    let newMessage: string | null = null;
    let addPlayerPenaltySecs = 0;

    if (this.yellowTimer > 0) this.yellowTimer = Math.max(this.yellowTimer - dt, 0);
    if (this.doubleYellowTimer > 0) this.doubleYellowTimer = Math.max(this.doubleYellowTimer - dt, 0);
    if (this.vscWarningCooldown > 0) this.vscWarningCooldown = Math.max(this.vscWarningCooldown - dt, 0);

    const player = cars[playerIdx];
    if (!player) {
      return { newMessage: null, addPlayerPenaltySecs: 0 };
    }

    // Track limits warnings -> Black & White flag -> Black flag (DSQ at 6+)
    if (!isTimed && player.trackWarnings > this.lastWarnings) {
      this.lastWarnings = player.trackWarnings;
      if (player.trackWarnings === 2 && !this.blackWhiteShown) {
        this.blackWhiteShown = true;
        newMessage = "Black & white flag shown — final warning for track limits!";
      } else if (player.trackWarnings >= 6 && !this.disqualified) {
        this.disqualified = true;
        this.addPenalty(playerIdx, player.code, "DISQUALIFIED (Track Limits)", 999, raceTime);
        newMessage = "Black flag! Disqualified for repeated track limits violations.";
      }
    }

    // VSC delta monitoring (player target cap ~ 52 m/s ~ 213 km/h)
    if (!isTimed && vscActive && !player.pitting && !player.inPitLane) {
      const vscMaxSpeed = 52;
      const diff = vscMaxSpeed - Math.abs(player.speed);
      this.vscDelta = Math.max(-9.9, Math.min(9.9, diff * 0.08));
      this.vscSpeeding = diff < -3.0;
      if (this.vscSpeeding && this.vscWarningCooldown <= 0) {
        this.vscWarningCooldown = 4.5;
        addPlayerPenaltySecs += 5;
        this.addPenalty(playerIdx, player.code, "VSC Speeding", 5, raceTime);
        newMessage = "Penalty: +5s for speeding under Virtual Safety Car!";
      }
    } else {
      this.vscDelta = 0;
      this.vscSpeeding = false;
    }

    // Detect spun/stopped cars on track for automatic Yellow / Double Yellow
    if (!isTimed && !redFlagActive) {
      for (let i = 0; i < cars.length; i++) {
        const c = cars[i];
        if (c.finished || c.pitting || c.inPitLane) continue;
        if (c.mkSpinTimer > 0.2) {
          this.recordYellow(true, 4.0);
        } else if (raceTime > 5 && Math.abs(c.speed) < 6 && !c.isPlayer) {
          this.recordYellow(false, 3.0);
        }
      }
    }

    // Blue flag: player is at least 1 lap behind a faster car closing within 0.04 progress
    this.blueFlagActive = false;
    if (!isTimed && !redFlagActive && !safetyCarActive && !player.pitting && !player.finished) {
      for (let i = 0; i < cars.length; i++) {
        if (i === playerIdx) continue;
        const c = cars[i];
        if (c.finished || c.pitting) continue;
        if (c.completedLaps > player.completedLaps) {
          const pFrac = ((player.totalProgress % 1) + 1) % 1;
          const cFrac = ((c.totalProgress % 1) + 1) % 1;
          let gap = pFrac - cFrac;
          if (gap < -0.5) gap += 1;
          if (gap > 0.5) gap -= 1;
          if (gap > 0 && gap < 0.045) {
            this.blueFlagActive = true;
            break;
          }
        }
      }
    }

    // Priority flag resolution
    if (player.finished && !isTimed) {
      this.flag = "CHEQUERED";
    } else if (redFlagActive) {
      this.flag = "RED";
    } else if (this.disqualified) {
      this.flag = "BLACK";
    } else if (this.doubleYellowTimer > 0) {
      this.flag = "DOUBLE_YELLOW";
    } else if (this.yellowTimer > 0) {
      this.flag = "YELLOW";
    } else if (this.blueFlagActive) {
      this.flag = "BLUE";
    } else if (this.blackWhiteShown && player.trackWarnings === 2) {
      this.flag = "BLACK_WHITE";
    } else {
      this.flag = "GREEN";
    }

    if (newMessage) {
      this.message = newMessage;
    }

    return { newMessage, addPlayerPenaltySecs };
  }

  public static flagCssClass(flag: RaceFlag, scActive: boolean, vscActive: boolean): string {
    if (flag === "RED" || flag === "BLACK") return "flag-red";
    if (flag === "CHEQUERED") return "flag-cheq";
    if (flag === "BLUE") return "flag-blue";
    if (flag === "BLACK_WHITE") return "flag-bw";
    if (scActive) return "flag-sc";
    if (vscActive) return "flag-vsc";
    if (flag === "DOUBLE_YELLOW" || flag === "YELLOW") return "flag-yellow";
    return "flag-green";
  }

  public static flagLabel(flag: RaceFlag, scActive: boolean, vscActive: boolean): string {
    if (flag === "RED") return "RED FLAG";
    if (flag === "BLACK") return "BLACK FLAG (DSQ)";
    if (flag === "CHEQUERED") return "CHEQUERED";
    if (flag === "BLUE") return "BLUE FLAG";
    if (flag === "BLACK_WHITE") return "B&W WARNING";
    if (scActive) return "SC";
    if (vscActive) return "VSC";
    if (flag === "DOUBLE_YELLOW") return "DBL YELLOW";
    if (flag === "YELLOW") return "YELLOW FLAG";
    return "GREEN";
  }
}
