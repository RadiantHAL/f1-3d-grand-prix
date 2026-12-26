import type { Climate } from "./climate";
import type { Level } from "./types";

export interface TrackCondition {
  rain: number; // 0..1 intensity right now
  wetness: number; // 0..1 off the racing line
  lineWetness: number; // 0..1 on the racing line, never wetter than off it
  standingWater: number; // 0..1
  airC: number;
  trackC: number;
  drsDisabled: boolean;
}

const RAIN_AT: readonly number[] = [0, 0, 0, 0.38, 1];
const CLOUD_AT: readonly number[] = [0, 0.3, 0.8, 0.95, 1];
export const DRS_OFF_WETNESS = 0.2;
export const DRS_ON_WETNESS = 0.12;

const clamp = (v: number, lo = 0, hi = 1): number => (v < lo ? lo : v > hi ? hi : v);
const toward = (v: number, target: number, step: number): number => v + clamp(target - v, -step, step);

export function initialCondition(c: Climate, level: Level, wetness = 0): TrackCondition {
  const rain = RAIN_AT[level];
  const wet = clamp(Math.max(wetness, rain ? 0.2 + rain * 0.7 : 0));
  return {
    rain,
    wetness: wet,
    lineWetness: rain ? wet * 0.92 : wet * 0.8,
    standingWater: clamp((wet - 0.65) * 1.5) * (rain > 0.5 ? 1 : 0),
    airC: c.airC - rain * 5 - CLOUD_AT[level] * 2,
    trackC: c.trackC - rain * 7 - CLOUD_AT[level] * 5 - wet * 3,
    drsDisabled: wet > DRS_OFF_WETNESS,
  };
}

/**
 * Advances the surface by `mins` weather-minutes. `traffic` is cars on track / 22;
 * `nightDrop` is how many degrees the venue has lost to nightfall by now.
 */
export function stepCondition(
  s: TrackCondition, c: Climate, level: Level, mins: number, traffic: number, nightDrop = 0
): void {
  s.rain = toward(s.rain, RAIN_AT[level], 0.16 * mins);
  const cars = clamp(traffic);
  if (s.rain > 0.02) {
    // Builds toward a saturation point set by how hard it is raining.
    const saturation = clamp(0.24 + s.rain * 0.8);
    if (s.wetness < saturation) s.wetness = Math.min(saturation, s.wetness + (0.012 + s.rain * 0.085) * mins);
    else s.wetness = toward(s.wetness, saturation, 0.006 * mins);
    // Tyres pump water off the line, less effectively the harder it rains.
    const cleared = 0.13 * (1 - s.rain) * cars;
    s.lineWetness = toward(s.lineWetness, Math.max(0, s.wetness - cleared - 0.02), 0.1 * mins);
    if (s.wetness > 0.62 && s.rain > 0.45) s.standingWater = clamp(s.standingWater + (s.rain - 0.45) * 0.1 * mins);
    else s.standingWater = clamp(s.standingWater - 0.015 * mins);
  } else {
    const sun = 1 - CLOUD_AT[level];
    const heat = clamp(s.trackC / 32, 0.45, 1.5);
    const rate = 0.015 * c.dryRate * (0.75 + sun * 0.55) * heat * (s.standingWater > 0.05 ? 0.6 : 1) * mins;
    s.wetness = clamp(s.wetness - rate);
    s.lineWetness = clamp(s.lineWetness - rate * (1.15 + 1.5 * cars));
    s.standingWater = clamp(s.standingWater - (0.03 + rate) * mins * c.dryRate);
  }
  s.lineWetness = Math.min(s.lineWetness, s.wetness);
  const air = c.airC - s.rain * 5 - CLOUD_AT[level] * 2 - nightDrop * 0.7;
  const track = c.trackC - s.rain * 7 - CLOUD_AT[level] * 5 - s.wetness * 3 - nightDrop;
  s.airC += (air - s.airC) * clamp(0.12 * mins);
  s.trackC += (track - s.trackC) * clamp(0.16 * mins);
  if (s.lineWetness > DRS_OFF_WETNESS || s.rain > 0.5) s.drsDisabled = true;
  else if (s.lineWetness < DRS_ON_WETNESS && s.rain < 0.2) s.drsDisabled = false;
}

/** How far the racing line is ahead of the rest of the track: 0 = no dry line, 1 = fully dry line. */
export function dryingLine(s: TrackCondition): number {
  return s.wetness < 0.03 ? 0 : clamp((s.wetness - s.lineWetness) / s.wetness);
}

export type SurfaceCall = "dry" | "damp" | "wet";

/** Coarse three-way surface for the parts of the game that only need that, with hysteresis. */
export function surfaceCall(s: TrackCondition, prev: SurfaceCall): SurfaceCall {
  const w = s.lineWetness * 0.6 + s.wetness * 0.4;
  if (w > 0.66 || (prev === "wet" && w > 0.56)) return "wet";
  if (w > 0.2 || (prev !== "dry" && w > 0.13)) return "damp";
  return "dry";
}
