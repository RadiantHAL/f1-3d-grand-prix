import { TIRE_SPECS, type TireCompound } from "../Car";
import type { EngineerTelemetrySnapshot, StrategyRecommendation } from "./types";

const BASE_LIFE_LAPS: Record<TireCompound, number> = {
  soft: 11,
  medium: 18,
  hard: 28,
  inter: 20,
  wet: 22,
};

export function estimateRemainingLifeLaps(
  compound: TireCompound,
  wearPct: number,
  weather: EngineerTelemetrySnapshot["env"]["weather"]
): number {
  const base = BASE_LIFE_LAPS[compound] ?? 16;
  const mismatchPenalty =
    weather === "wet" && compound !== "wet"
      ? 0.45
      : weather === "damp" && compound !== "inter" && compound !== "wet"
        ? 0.65
        : 1.0;
  return Math.max(0.2, Math.round(base * (wearPct / 100) * mismatchPenalty * 10) / 10);
}

export class RaceStrategyEngine {
  public compute(snap: EngineerTelemetrySnapshot): StrategyRecommendation {
    const { race: r, tyres: t, env, ers: e, vehicle: v } = snap;
    const lapsRemaining =
      r.sessionKind === "race" ? Math.max(0, r.totalLaps - r.lap + 1) : 0;

    const estLife = estimateRemainingLifeLaps(t.compound, t.wearPct, env.weather);

    // 1. Optimal compound for current weather & remaining distance
    let recommendedCompound: TireCompound;
    let weatherCall: string;
    if (env.weather === "wet") {
      recommendedCompound = "wet";
      weatherCall = "Full Wets required for heavy rain.";
    } else if (env.weather === "damp") {
      recommendedCompound = "inter";
      weatherCall = "Intermediates optimal on damp asphalt.";
    } else if (lapsRemaining > 0 && lapsRemaining <= 8) {
      recommendedCompound = "soft";
      weatherCall = "Dry track — Softs fastest to the flag.";
    } else if (lapsRemaining > 0 && lapsRemaining <= 16) {
      recommendedCompound = "medium";
      weatherCall = "Dry track — Mediums balance pace and life.";
    } else {
      recommendedCompound = "hard";
      weatherCall = "Dry track — Hards for long stint durability.";
    }

    // 2. Stop count & pit window
    const weatherMismatch =
      (env.weather === "wet" && t.compound !== "wet") ||
      (env.weather === "damp" && t.compound !== "inter" && t.compound !== "wet");
    const severeDamage = Math.max(v.frontWingDamagePct, v.rearWingDamagePct, v.suspensionDamagePct) >= 35;

    let recommendedStops: 0 | 1 | 2 = 0;
    let pitWindowStartLap: number | null = null;
    let pitWindowEndLap: number | null = null;

    if (r.sessionKind === "race" && r.totalLaps > 1) {
      recommendedStops = r.totalLaps >= 28 ? 2 : 1;
      if (r.pitStopsCompleted < recommendedStops) {
        const half = Math.max(2, Math.floor(r.totalLaps / (recommendedStops + 1)));
        pitWindowStartLap = Math.max(r.lap, half - 1);
        pitWindowEndLap = Math.min(r.totalLaps - 1, half + 2);
      }
    }

    const pitForLife = r.sessionKind === "race" && (t.wearPct <= 30 || estLife + 0.5 < lapsRemaining && t.wearPct <= 45);
    const scOpportunistic =
      (snap.safetyCarActive || snap.vscActive) &&
      r.sessionKind === "race" &&
      t.wearPct <= 68 &&
      lapsRemaining >= 2;
    const pitNow = !r.inPitLane && (weatherMismatch || severeDamage || pitForLife || scOpportunistic);

    // 3. Undercut / overcut opportunities
    const gapAhead = r.gapAheadSecs;
    const gapBehind = r.gapBehindSecs;
    const undercutOpportunity =
      r.sessionKind === "race" &&
      gapAhead !== null &&
      gapAhead > 0.6 &&
      gapAhead < 2.8 &&
      t.wearPct <= 58 &&
      !snap.safetyCarActive;
    const overcutOpportunity =
      r.sessionKind === "race" &&
      gapAhead !== null &&
      gapAhead > 3.0 &&
      t.wearPct >= 55 &&
      !weatherMismatch;

    // 4. Fuel & ERS advice
    const fuelSavingNeeded =
      r.sessionKind === "race" && v.fuelPct !== null && v.fuelPct < 22 && lapsRemaining > 2;
    const ersAdvice: StrategyRecommendation["ersAdvice"] =
      e.batteryPct <= 25
        ? "save"
        : (gapAhead !== null && gapAhead < 1.2) || (r.sessionKind === "race" && lapsRemaining <= 2)
          ? "push"
          : "balanced";

    // 5. Pace advice
    const paceAdvice: StrategyRecommendation["paceAdvice"] =
      gapBehind !== null && gapBehind < 1.1 && r.position < r.totalCars
        ? "defend"
        : gapAhead !== null && gapAhead < 1.5 && r.position > 1
          ? "attack"
          : t.wearPct < 45
            ? "manage"
            : "push";

    // 6. Safety note takes precedence
    let safetyNote: string | null = null;
    if (snap.safetyCarActive) {
      safetyNote = "Safety Car active — maintain queue, reduced pit loss window open.";
    } else if (snap.vscActive) {
      safetyNote = "VSC active — respect target delta, cheaper pit stop available.";
    } else if (snap.flag === "DOUBLE_YELLOW") {
      safetyNote = "Double yellow flags — be prepared to stop, no overtaking.";
    } else if (snap.flag === "YELLOW") {
      safetyNote = "Local yellow flag — reduce speed, no overtaking.";
    } else if (snap.flag === "RED") {
      safetyNote = "Red flag — return slowly to the pit lane.";
    } else if (snap.flag === "BLUE") {
      safetyNote = "Blue flag — yield safely to the faster car behind.";
    }

    const compLabel = TIRE_SPECS[recommendedCompound].label;
    let summary: string;
    if (weatherMismatch) {
      summary = `Box this lap for ${compLabel}s. Track conditions changed (${env.weather.toUpperCase()}).`;
    } else if (severeDamage) {
      summary = `Box for damage check and wing repair. ${Math.round(Math.max(v.frontWingDamagePct, v.rearWingDamagePct, v.suspensionDamagePct))}% loss.`;
    } else if (scOpportunistic) {
      summary = `Cheap pit window under ${snap.safetyCarActive ? "Safety Car" : "VSC"} — consider boxing for ${compLabel}s.`;
    } else if (pitForLife) {
      summary = `Box this lap. Box, box. Switching to ${compLabel}s (${Math.round(t.wearPct)}% left on current set).`;
    } else if (undercutOpportunity) {
      summary = `Undercut window open — gap ahead ${gapAhead?.toFixed(1)}s. Fresh ${compLabel}s could jump them.`;
    } else if (paceAdvice === "defend" && gapBehind !== null) {
      summary = `Stay out and defend. Gap behind ${gapBehind.toFixed(1)}s — cover the inside into heavy braking.`;
    } else {
      summary = `Stay out for now. ${estLife.toFixed(1)} laps left on ${TIRE_SPECS[t.compound].label}s. We'll reassess next lap.`;
    }

    return {
      recommendedStops,
      pitNow,
      pitWindowStartLap,
      pitWindowEndLap,
      recommendedCompound,
      estimatedRemainingLifeLaps: estLife,
      undercutOpportunity,
      overcutOpportunity,
      fuelSavingNeeded,
      ersAdvice,
      paceAdvice,
      weatherCall,
      summary,
      safetyNote,
    };
  }
}
