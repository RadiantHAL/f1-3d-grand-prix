export interface StrategyInput {
  totalLaps: number;
  currentLap: number;
  compound: string;
  tyreWearPct: number;
  fuelPct: number;
  weather: "dry" | "damp" | "wet";
  estPitLossSec: number;
}

export interface StrategyPlan {
  optimalPitLap: number;
  windowStartLap: number;
  windowEndLap: number;
  recommendedNextCompound: "soft" | "medium" | "hard" | "inter" | "wet";
  undercutDeltaSec: number;
  overcutDeltaSec: number;
  fuelPenaltyPerLapSec: number;
  projectedWearCurve: Array<{ lap: number; soft: number; medium: number; hard: number }>;
  summary: string;
}

/**
 * Live Pit Strategy Planner: projects tyre wear curves, pit window laps,
 * undercut/overcut trade-offs, and fuel-load lap-time penalties.
 */
export function computePitStrategyPlan(inp: StrategyInput): StrategyPlan {
  const total = Math.max(3, inp.totalLaps >= 100 ? 20 : inp.totalLaps);
  const cur = Math.max(1, Math.min(total, inp.currentLap));
  const softDeg = 100 / Math.max(3, total * 0.42);
  const medDeg = 100 / Math.max(4, total * 0.68);
  const hardDeg = 100 / Math.max(5, total * 0.92);

  const projectedWearCurve: Array<{ lap: number; soft: number; medium: number; hard: number }> = [];
  for (let l = cur; l <= total; l++) {
    const d = l - cur;
    projectedWearCurve.push({
      lap: l,
      soft: Math.max(0, Math.round(inp.tyreWearPct - d * softDeg)),
      medium: Math.max(0, Math.round(inp.tyreWearPct - d * medDeg)),
      hard: Math.max(0, Math.round(inp.tyreWearPct - d * hardDeg)),
    });
  }

  const optimalPitLap = Math.max(
    cur,
    Math.min(total - 1, Math.round(total * (inp.compound === "soft" ? 0.38 : inp.compound === "medium" ? 0.54 : 0.68)))
  );
  const windowStartLap = Math.max(1, optimalPitLap - 1);
  const windowEndLap = Math.min(total - 1, optimalPitLap + 2);
  const recommendedNextCompound: StrategyPlan["recommendedNextCompound"] =
    inp.weather === "wet"
      ? "wet"
      : inp.weather === "damp"
        ? "inter"
        : inp.compound === "soft"
          ? "medium"
          : inp.compound === "medium"
            ? total - optimalPitLap <= 6 ? "soft" : "hard"
            : "soft";

  const undercutDeltaSec = Number(((100 - inp.tyreWearPct) * 0.025 + 0.6).toFixed(2));
  const overcutDeltaSec = Number((-(100 - inp.tyreWearPct) * 0.015 + 0.2).toFixed(2));
  const fuelPenaltyPerLapSec = Number(((inp.fuelPct / 100) * 1.15).toFixed(2));
  const summary =
    inp.weather === "wet"
      ? `Box L${optimalPitLap} for ${recommendedNextCompound.toUpperCase()} (wet track)`
      : `Window L${windowStartLap}–L${windowEndLap} → ${recommendedNextCompound.toUpperCase()} (undercut -${undercutDeltaSec}s)`;

  return {
    optimalPitLap,
    windowStartLap,
    windowEndLap,
    recommendedNextCompound,
    undercutDeltaSec,
    overcutDeltaSec,
    fuelPenaltyPerLapSec,
    projectedWearCurve,
    summary,
  };
}
