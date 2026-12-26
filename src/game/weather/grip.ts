import { TIRE_SPECS, type TireCompound } from "../Car";

const isSlick = (c: TireCompound): boolean => c === "soft" || c === "medium" || c === "hard";

/** Compound grip for a continuous wetness (0..1) and standing water (0..1). */
export function compoundGripAt(c: TireCompound, wetness: number, standing = 0): number {
  const s = TIRE_SPECS[c];
  const w = Math.max(0, Math.min(0.9, wetness));
  const base = w <= 0.45
    ? s.dryGrip + (s.dampGrip - s.dryGrip) * (w / 0.45)
    : s.dampGrip + (s.wetGrip - s.dampGrip) * ((w - 0.45) / 0.45);
  const aquaplane = standing * (isSlick(c) ? 0.34 : c === "inter" ? 0.18 : 0.03);
  return base * (1 - aquaplane);
}

/** Brakes lose less than the tyres lose cornering grip, but they still stretch in the wet. */
export function brakingFactor(c: TireCompound, wetness: number, standing = 0): number {
  return Math.max(0.5, Math.min(1, compoundGripAt(c, wetness, standing) / 1.02));
}

/** Where the tyre surface temperature settles before load is added. */
export function tyreAmbientC(c: TireCompound, trackC: number, wetness: number): number {
  let t = 78 + (trackC - 32) * 0.6 - wetness * 22;
  // Treaded tyres overheat once the water that cools them has gone.
  if (c === "inter") t += wetness < 0.18 ? 30 * (1 - wetness / 0.18) : 4;
  if (c === "wet") t += wetness < 0.45 ? 38 * (1 - wetness / 0.45) : 8;
  return t;
}

export function weatherWearMult(c: TireCompound, wetness: number): number {
  if (c === "inter" && wetness < 0.18) return 1 + 1.2 * (1 - wetness / 0.18);
  if (c === "wet" && wetness < 0.45) return 1 + 1.6 * (1 - wetness / 0.45);
  return 1;
}

/** 0..1: how much spray hangs behind the cars and hides what is ahead. */
export function sprayDensity(rain: number, wetness: number, standing: number): number {
  return Math.max(0, Math.min(1, wetness * 0.55 + standing * 0.5 + rain * 0.15 - 0.08));
}
