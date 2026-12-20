export interface DriverProgressionData {
  xp: number;
  level: number;
  reputation: number;
  totalOvertakes: number;
  totalNearMisses: number;
  totalWins: number;
  totalPodiums: number;
  achievements: string[];
}

const STORAGE_KEY = "f1_3d_driver_progression_v1";

function xpForLevel(level: number): number {
  return 200 + (level - 1) * 120;
}

export class DriverProgression {
  public data: DriverProgressionData;

  constructor() {
    this.data = this.load();
  }

  private load(): DriverProgressionData {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<DriverProgressionData>;
        return {
          xp: parsed.xp ?? 0,
          level: Math.max(1, parsed.level ?? 1),
          reputation: parsed.reputation ?? 100,
          totalOvertakes: parsed.totalOvertakes ?? 0,
          totalNearMisses: parsed.totalNearMisses ?? 0,
          totalWins: parsed.totalWins ?? 0,
          totalPodiums: parsed.totalPodiums ?? 0,
          achievements: Array.isArray(parsed.achievements) ? parsed.achievements : [],
        };
      }
    } catch {
      // ignore storage errors
    }
    return {
      xp: 0,
      level: 1,
      reputation: 100,
      totalOvertakes: 0,
      totalNearMisses: 0,
      totalWins: 0,
      totalPodiums: 0,
      achievements: [],
    };
  }

  public save(): void {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.data));
    } catch {
      // ignore storage errors
    }
  }

  public awardXp(amount: number, repDelta = 0): { leveledUp: boolean; newLevel: number } {
    this.data.xp += Math.max(0, Math.round(amount));
    this.data.reputation = Math.max(0, this.data.reputation + repDelta);
    let leveledUp = false;
    while (this.data.xp >= xpForLevel(this.data.level)) {
      this.data.xp -= xpForLevel(this.data.level);
      this.data.level += 1;
      leveledUp = true;
    }
    this.save();
    return { leveledUp, newLevel: this.data.level };
  }

  public unlockAchievement(id: string): boolean {
    if (this.data.achievements.includes(id)) return false;
    this.data.achievements.push(id);
    this.save();
    return true;
  }

  public recordOvertake(): { leveledUp: boolean; newLevel: number; badge: string | null } {
    this.data.totalOvertakes += 1;
    const res = this.awardXp(40, 2);
    const badge =
      this.data.totalOvertakes === 1 && this.unlockAchievement("first_overtake")
        ? "ACHIEVEMENT: FIRST OVERTAKE!"
        : this.data.totalOvertakes === 10 && this.unlockAchievement("overtake_master")
          ? "ACHIEVEMENT: OVERTAKE MASTER!"
          : null;
    return { ...res, badge };
  }

  public recordNearMiss(): { leveledUp: boolean; newLevel: number; badge: string | null } {
    this.data.totalNearMisses += 1;
    const res = this.awardXp(25, 1);
    const badge =
      this.data.totalNearMisses === 1 && this.unlockAchievement("close_call")
        ? "ACHIEVEMENT: CLOSE CALL!"
        : null;
    return { ...res, badge };
  }

  public recordFinish(pos: number): { leveledUp: boolean; newLevel: number; xpEarned: number } {
    let xpEarned = 60;
    let rep = 3;
    if (pos === 1) {
      this.data.totalWins += 1;
      this.data.totalPodiums += 1;
      xpEarned = 250;
      rep = 15;
      this.unlockAchievement("first_win");
    } else if (pos <= 3) {
      this.data.totalPodiums += 1;
      xpEarned = 140;
      rep = 8;
      this.unlockAchievement("first_podium");
    }
    const res = this.awardXp(xpEarned, rep);
    return { ...res, xpEarned };
  }
}
