import type { ActivePenalty, PenaltyKind } from "./types";
import type { RulebookConfig } from "../RulebookConfig";

export interface PenaltyIssueResult {
  penalty: ActivePenalty | null;
  racingIncident: boolean;
  blackWhiteFlag: boolean;
  disqualified: boolean;
  message: string | null;
}

export interface PenaltyServeResult {
  served: ActivePenalty[];
  message: string | null;
}

const PENALTY_DEDUP_COOLDOWN_SECS = 8.0;
const LIGHT_RUB_THRESHOLD_MS = 6.5;
const SEVERE_COLLISION_5S_MS = 14.0;
const EXTREME_COLLISION_10S_MS = 22.0;

export function formatPenaltyBadge(p: ActivePenalty): string {
  switch (p.kind) {
    case "TIME_5S":
      return "5s PENALTY (NEXT PIT)";
    case "TIME_10S":
      return "10s PENALTY (NEXT PIT)";
    case "DRIVE_THROUGH": {
      const laps = p.lapsRemaining ?? 3;
      return `DRIVE-THROUGH (${laps} ${laps === 1 ? "LAP" : "LAPS"})`;
    }
    case "STOP_AND_GO_10S": {
      const laps = p.lapsRemaining ?? 3;
      return `10s STOP-GO (${laps} ${laps === 1 ? "LAP" : "LAPS"})`;
    }
  }
}

export function penaltySecondsForKind(kind: PenaltyKind): number {
  switch (kind) {
    case "TIME_5S":
      return 5;
    case "TIME_10S":
      return 10;
    case "DRIVE_THROUGH":
      return 0;
    case "STOP_AND_GO_10S":
      return 10;
  }
}

export class PenaltyManager {
  public readonly penalties: ActivePenalty[] = [];
  public readonly trackWarningsByCar = new Map<number, number>();
  public readonly blackWhiteShownByCar = new Set<number>();
  public readonly disqualifiedCars = new Set<number>();

  private readonly dedupUntil = new Map<string, number>();
  private seq = 0;

  public reset(): void {
    this.penalties.length = 0;
    this.trackWarningsByCar.clear();
    this.blackWhiteShownByCar.clear();
    this.disqualifiedCars.clear();
    this.dedupUntil.clear();
    this.seq = 0;
  }

  public issuePenalty(
    carIndex: number,
    driverCode: string,
    kind: PenaltyKind,
    reason: string,
    raceTime: number,
    lap: number,
    cooldownSecs = PENALTY_DEDUP_COOLDOWN_SECS
  ): ActivePenalty | null {
    const dedupKey = `${carIndex}:${reason.toLowerCase()}`;
    const blockedUntil = this.dedupUntil.get(dedupKey);
    if (blockedUntil !== undefined && raceTime < blockedUntil) {
      return null;
    }
    this.dedupUntil.set(dedupKey, raceTime + cooldownSecs);

    this.seq += 1;
    const isLapBound = kind === "DRIVE_THROUGH" || kind === "STOP_AND_GO_10S";
    const penalty: ActivePenalty = {
      id: `pen_${this.seq}`,
      carIndex,
      driverCode,
      kind,
      seconds: penaltySecondsForKind(kind),
      reason,
      issuedAt: raceTime,
      issuedLap: lap,
      lapsRemaining: isLapBound ? 3 : null,
      served: false,
    };
    this.penalties.push(penalty);
    return penalty;
  }

  public issueDirectTimePenalty(
    carIndex: number,
    driverCode: string,
    seconds: number,
    reason: string,
    raceTime: number,
    lap: number,
    cooldownSecs = 2.0
  ): ActivePenalty | null {
    const dedupKey = `${carIndex}:direct:${reason.toLowerCase()}`;
    const blockedUntil = this.dedupUntil.get(dedupKey);
    if (blockedUntil !== undefined && raceTime < blockedUntil) {
      return null;
    }
    this.dedupUntil.set(dedupKey, raceTime + cooldownSecs);
    this.seq += 1;
    const penalty: ActivePenalty = {
      id: `pen_${this.seq}`,
      carIndex,
      driverCode,
      kind: seconds >= 10 ? "TIME_10S" : "TIME_5S",
      seconds,
      reason,
      issuedAt: raceTime,
      issuedLap: lap,
      lapsRemaining: null,
      served: false,
    };
    this.penalties.push(penalty);
    return penalty;
  }

  public evaluateCollision(
    carIndex: number,
    driverCode: string,
    relativeImpactMs: number,
    raceTime: number,
    lap: number,
    rulebook?: RulebookConfig
  ): PenaltyIssueResult {
    // Discipline rulebook gate: NASCAR rubbing/bump-drafting & Rally never issue F1 contact penalties.
    if (rulebook && !rulebook.contact.contactPenaltiesEnabled) {
      return {
        penalty: null,
        racingIncident: true,
        blackWhiteFlag: false,
        disqualified: false,
        message: null,
      };
    }

    const rubThresh = rulebook?.contact.lateralRubThresholdMs ?? LIGHT_RUB_THRESHOLD_MS;
    const pen5sThresh = rulebook?.contact.penalty5sThresholdMs ?? SEVERE_COLLISION_5S_MS;
    const pen10sThresh = rulebook?.contact.penalty10sThresholdMs ?? EXTREME_COLLISION_10S_MS;

    // Light wheel-to-wheel rubs are treated as racing incidents with no penalty.
    if (relativeImpactMs < rubThresh) {
      return {
        penalty: null,
        racingIncident: true,
        blackWhiteFlag: false,
        disqualified: false,
        message: null,
      };
    }

    if (relativeImpactMs < pen5sThresh) {
      return {
        penalty: null,
        racingIncident: true,
        blackWhiteFlag: false,
        disqualified: false,
        message: rulebook?.id === "F1" ? "Stewards note: Racing incident — no further action." : null,
      };
    }

    const kind: PenaltyKind =
      relativeImpactMs >= pen10sThresh ? "TIME_10S" : "TIME_5S";
    const p = this.issuePenalty(
      carIndex,
      driverCode,
      kind,
      "Causing a collision",
      raceTime,
      lap
    );
    if (!p) {
      return {
        penalty: null,
        racingIncident: false,
        blackWhiteFlag: false,
        disqualified: false,
        message: null,
      };
    }
    return {
      penalty: p,
      racingIncident: false,
      blackWhiteFlag: false,
      disqualified: false,
      message: `Stewards: ${p.seconds}s time penalty for ${driverCode} — causing a collision. Serve at next pit stop.`,
    };
  }

  public recordTrackLimitBreach(
    carIndex: number,
    driverCode: string,
    raceTime: number,
    lap: number
  ): PenaltyIssueResult {
    const dedupKey = `${carIndex}:track_limits_breach`;
    const blockedUntil = this.dedupUntil.get(dedupKey);
    if (blockedUntil !== undefined && raceTime < blockedUntil) {
      return {
        penalty: null,
        racingIncident: false,
        blackWhiteFlag: false,
        disqualified: false,
        message: null,
      };
    }
    this.dedupUntil.set(dedupKey, raceTime + 2.5);

    const warnings = (this.trackWarningsByCar.get(carIndex) ?? 0) + 1;
    this.trackWarningsByCar.set(carIndex, warnings);

    if (warnings === 1 || warnings === 2) {
      return {
        penalty: null,
        racingIncident: false,
        blackWhiteFlag: false,
        disqualified: false,
        message: `Track limits warning (${warnings}/3) — keep all four wheels inside the white lines.`,
      };
    }

    if (warnings === 3) {
      this.blackWhiteShownByCar.add(carIndex);
      return {
        penalty: null,
        racingIncident: false,
        blackWhiteFlag: true,
        disqualified: false,
        message: "Black and white flag — final warning for track limits! Next breach is a 5s penalty.",
      };
    }

    const p = this.issuePenalty(
      carIndex,
      driverCode,
      "TIME_5S",
      "Track limits",
      raceTime,
      lap,
      4.0
    );
    return {
      penalty: p,
      racingIncident: false,
      blackWhiteFlag: false,
      disqualified: false,
      message: p
        ? `Stewards: 5s time penalty for ${driverCode} — repeated track limits (${warnings}). Serve at next pit stop.`
        : null,
    };
  }

  public getActivePenalties(carIndex?: number): ActivePenalty[] {
    return this.penalties.filter(
      (p) => !p.served && (carIndex === undefined || p.carIndex === carIndex)
    );
  }

  public getNextPitPenalty(carIndex: number): {
    kind: "STOP_AND_GO_10S" | "TIME";
    seconds: number;
    stopAndGo: boolean;
    penalties: ActivePenalty[];
  } | null {
    const active = this.getActivePenalties(carIndex);
    const sg = active.find((p) => p.kind === "STOP_AND_GO_10S");
    if (sg) {
      return {
        kind: "STOP_AND_GO_10S",
        seconds: sg.seconds,
        stopAndGo: true,
        penalties: [sg],
      };
    }

    const timePens = active.filter((p) => p.kind === "TIME_5S" || p.kind === "TIME_10S");
    if (timePens.length === 0) return null;
    const totalSecs = timePens.reduce((sum, p) => sum + p.seconds, 0);
    return {
      kind: "TIME",
      seconds: totalSecs,
      stopAndGo: false,
      penalties: timePens,
    };
  }

  public hasUnservedDriveThrough(carIndex: number): ActivePenalty | null {
    return (
      this.penalties.find(
        (p) => !p.served && p.carIndex === carIndex && p.kind === "DRIVE_THROUGH"
      ) ?? null
    );
  }

  public markPitPenaltyServed(
    carIndex: number,
    stopAndGo: boolean
  ): PenaltyServeResult {
    const served: ActivePenalty[] = [];
    if (stopAndGo) {
      const sg = this.penalties.find(
        (p) => !p.served && p.carIndex === carIndex && p.kind === "STOP_AND_GO_10S"
      );
      if (sg) {
        sg.served = true;
        served.push(sg);
      }
      return {
        served,
        message: served.length ? "10s Stop-and-Go penalty served — rejoin the track." : null,
      };
    }

    let totalSecs = 0;
    for (const p of this.penalties) {
      if (!p.served && p.carIndex === carIndex && (p.kind === "TIME_5S" || p.kind === "TIME_10S")) {
        p.served = true;
        totalSecs += p.seconds;
        served.push(p);
      }
    }
    return {
      served,
      message:
        totalSecs > 0
          ? `${totalSecs}s time penalty served in the pit box — service complete.`
          : null,
    };
  }

  public markDriveThroughServed(
    carIndex: number,
    underNeutralization: boolean
  ): { served: boolean; penalty: ActivePenalty | null; message: string | null } {
    const dtPen = this.hasUnservedDriveThrough(carIndex);
    if (!dtPen) return { served: false, penalty: null, message: null };
    if (underNeutralization) {
      return {
        served: false,
        penalty: dtPen,
        message: "Drive-through penalty cannot be served under Safety Car or VSC.",
      };
    }
    dtPen.served = true;
    return {
      served: true,
      penalty: dtPen,
      message: "Drive-through penalty served.",
    };
  }

  public onLapCompleted(
    carIndex: number,
    underNeutralization: boolean
  ): { disqualified: boolean; expiredPenalties: ActivePenalty[]; message: string | null } {
    if (underNeutralization) {
      return { disqualified: false, expiredPenalties: [], message: null };
    }
    const expired: ActivePenalty[] = [];
    for (const p of this.penalties) {
      if (
        !p.served &&
        p.carIndex === carIndex &&
        (p.kind === "DRIVE_THROUGH" || p.kind === "STOP_AND_GO_10S") &&
        p.lapsRemaining !== null
      ) {
        p.lapsRemaining -= 1;
        if (p.lapsRemaining <= 0) {
          expired.push(p);
        }
      }
    }
    if (expired.length > 0) {
      this.disqualifiedCars.add(carIndex);
      return {
        disqualified: true,
        expiredPenalties: expired,
        message: `Black flag! ${expired[0].driverCode} failed to serve ${expired[0].kind === "DRIVE_THROUGH" ? "drive-through" : "10s stop-and-go"} penalty within 3 laps.`,
      };
    }
    return { disqualified: false, expiredPenalties: [], message: null };
  }

  public getUnservedTimePenaltySeconds(carIndex: number): number {
    let total = 0;
    for (const p of this.penalties) {
      if (!p.served && p.carIndex === carIndex && (p.kind === "TIME_5S" || p.kind === "TIME_10S")) {
        total += p.seconds;
      }
    }
    return total;
  }

  public getFormattedBadges(carIndex: number): Array<{ id: string; label: string; kind: PenaltyKind }> {
    return this.getActivePenalties(carIndex).map((p) => ({
      id: p.id,
      label: formatPenaltyBadge(p),
      kind: p.kind,
    }));
  }
}
