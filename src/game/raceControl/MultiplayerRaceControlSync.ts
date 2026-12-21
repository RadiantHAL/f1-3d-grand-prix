import { RaceControlSnapshot } from "./types";

export class MultiplayerRaceControlSync {
  private lastAppliedVersion = -1;

  public reset(): void {
    this.lastAppliedVersion = -1;
  }

  public serialize(snapshot: RaceControlSnapshot): string {
    return JSON.stringify(snapshot);
  }

  public parse(raw: string): RaceControlSnapshot | null {
    try {
      const parsed = JSON.parse(raw) as Partial<RaceControlSnapshot>;
      if (
        typeof parsed.version !== "number" ||
        typeof parsed.phase !== "string" ||
        !Array.isArray(parsed.sectorFlags)
      ) {
        return null;
      }
      return parsed as RaceControlSnapshot;
    } catch {
      return null;
    }
  }

  /** Rejects stale/out-of-order packets so clients never diverge or revert flags. */
  public shouldApply(incoming: RaceControlSnapshot, isLateJoin = false): boolean {
    if (isLateJoin) {
      this.lastAppliedVersion = incoming.version;
      return true;
    }
    if (incoming.version <= this.lastAppliedVersion) {
      return false;
    }
    this.lastAppliedVersion = incoming.version;
    return true;
  }
}
