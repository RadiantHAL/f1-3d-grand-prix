import type { TireCompound } from "../Car";
import { seededRng, subSeed } from "./rng";

/** How one AI pit wall reads the weather. Drawn from the weekend seed, so it replays. */
export interface Strategist {
  risk: number; // 0 cautious .. 1 gambler
  bias: number; // error in judging line wetness
  reactionMins: number; // how long a condition must hold before the call
  wetSetup: boolean; // took extra wing into parc fermé
  /** Internal: the call being considered and when it first appeared. */
  pending?: { to: TireCompound; since: number } | null;
}

export function strategistFor(seed: number, driver: string): Strategist {
  const r = seededRng(subSeed(seed, `driver:${driver}`));
  return { risk: r(), bias: (r() - 0.5) * 0.12, reactionMins: 0.5 + r() * 4.5, wetSetup: false };
}

export interface StrategyInput {
  nowMins: number;
  compound: TireCompound;
  lineWetness: number;
  raining: boolean;
  /** Forecast rain still to come: minutes until it starts and how sure the radar is. */
  rainInMins: number | null;
  rainProbability: number;
  rainStopsInMins: number | null;
  lapMins: number;
  lapsLeft: number; // including this one
}

const SLICK: TireCompound[] = ["soft", "medium", "hard"];
export const INTER_ABOVE = 0.22;
export const SLICK_BELOW = 0.15;
export const WET_ABOVE = 0.66;
export const INTER_BELOW = 0.52;

/** The compound this strategist would box for now, ignoring reaction time; null to stay out. */
export function rawTyreCall(s: Strategist, i: StrategyInput): TireCompound | null {
  if (i.lapsLeft <= 1) return null;
  const seen = Math.max(0, i.lineWetness + s.bias);
  const horizon = i.lapMins * 2;
  const rainSoon = i.rainInMins !== null && i.rainInMins <= horizon;
  const stopSoon = i.rainStopsInMins !== null && i.rainStopsInMins <= horizon;
  const slick: TireCompound = i.lapsLeft <= 8 ? "soft" : "medium";

  if (SLICK.includes(i.compound)) {
    // Gambler rides out the end of a shower on slicks.
    if (stopSoon && s.risk > 0.6 && seen < 0.4) return null;
    if (seen > WET_ABOVE) return "wet";
    if (seen > INTER_ABOVE + (s.risk - 0.5) * 0.14) return "inter";
    // Boxing early on the strength of the radar.
    if (rainSoon && i.rainProbability > 0.5 + (1 - s.risk) * 0.45 && seen > 0.02) return "inter";
    return null;
  }
  if (i.compound === "inter") {
    if (seen > WET_ABOVE) return "wet";
    const rainThreat = i.raining || (rainSoon && i.rainProbability > 0.45 + s.risk * 0.3);
    if (!rainThreat && seen < SLICK_BELOW + (s.risk - 0.5) * 0.18) return slick;
    return null;
  }
  if (seen < SLICK_BELOW) return slick;
  return seen < INTER_BELOW ? "inter" : null;
}

export function aiTyreCall(s: Strategist, i: StrategyInput): TireCompound | null {
  const to = rawTyreCall(s, i);
  if (!to) {
    s.pending = null;
    return null;
  }
  if (!s.pending || s.pending.to !== to) s.pending = { to, since: i.nowMins };
  return i.nowMins - s.pending.since >= s.reactionMins ? to : null;
}
