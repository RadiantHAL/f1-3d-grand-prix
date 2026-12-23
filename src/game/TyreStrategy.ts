import { TIRE_SPECS, type TireCompound } from "./Car";
import type { TrackWeather } from "./Car";

export const MIN_VIABLE_STINT_LAPS = 3;
export const CLIFF_WEAR_LEFT = 28; // tireWear is % remaining (72% worn)
const BLOWN_WEAR_LEFT = 2;
const LAP_SECS = 80; // rough lap time, only for the stint floor

const WETNESS: Record<TrackWeather, number> = { dry: 0, damp: 0.45, wet: 0.9 };
const ALL: TireCompound[] = ["soft", "medium", "hard", "inter", "wet"];

export function effectiveGrip(c: TireCompound, weather: TrackWeather): number {
  const s = TIRE_SPECS[c];
  const w = WETNESS[weather];
  return w <= 0.5
    ? s.dryGrip + (s.dampGrip - s.dryGrip) * w * 2
    : s.dampGrip + (s.wetGrip - s.dampGrip) * (w - 0.5) * 2;
}

export function estimateLapsBeforeCliff(c: TireCompound, totalLaps: number): number {
  const laps = totalLaps >= 100 ? 20 : Math.max(totalLaps, 3);
  const push = c === "soft" ? 1.2 * 1.22 : 1.2;
  return (100 - CLIFF_WEAR_LEFT) / (TIRE_SPECS[c].wearRate * (2 / laps) * push * LAP_SECS);
}

export function pickTyre(
  weather: TrackWeather,
  totalLaps: number,
  lapsLeft = totalLaps,
  qualifying = false
): TireCompound {
  const ranked = [...ALL].sort((a, b) => effectiveGrip(b, weather) - effectiveGrip(a, weather));
  if (qualifying) return ranked[0];
  const floor = Math.min(MIN_VIABLE_STINT_LAPS, lapsLeft);
  // The floor may step down within the same family, never onto the wrong weather tyre.
  const viable = ranked.find(
    (c) =>
      effectiveGrip(c, weather) >= effectiveGrip(ranked[0], weather) * 0.86 &&
      estimateLapsBeforeCliff(c, totalLaps) >= floor
  );
  return viable ?? ranked[0];
}

/** Per-driver override threshold, 12–15%. */
export function switchThreshold(name: string): number {
  let h = 0;
  for (const ch of name) h += ch.charCodeAt(0);
  return 0.12 + (h % 4) / 100;
}

/** Returns the compound to box for, or null to stay out. */
export function pitDecision(o: {
  compound: TireCompound;
  wearLeft: number;
  weather: TrackWeather;
  totalLaps: number;
  lapsLeft: number; // includes the current lap
  threshold: number;
  qualifying?: boolean;
}): TireCompound | null {
  const best = pickTyre(o.weather, o.totalLaps, o.lapsLeft, o.qualifying);
  if (effectiveGrip(best, o.weather) >= effectiveGrip(o.compound, o.weather) * (1 + o.threshold)) {
    return best;
  }
  const limit = o.lapsLeft <= 1 ? BLOWN_WEAR_LEFT : CLIFF_WEAR_LEFT;
  return o.wearLeft <= limit ? best : null;
}
