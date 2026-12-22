import type { Car, Controls, FuelMix, ErsLevel } from "../Car";
import { AUTONOMOUS_DECISION_SECS } from "./types";

/**
 * The single action pipeline for training, lap recording and gameplay.
 * Network output: [steer (+ = right), throttle, brake] in -1..1, then three
 * fuel-mode logits and three boost-mode logits.
 */
export type Mode = 0 | 1 | 2;
/** Fuel: lean/save, standard, rich/push. */
export const FUEL_MIXES: readonly FuelMix[] = ["lean", "standard", "rich"];
/** Boost: harvest/off, balanced deploy (ERS level 2), overtake/hotlap (level 3). */
export const ERS_MODE_LEVEL: readonly ErsLevel[] = [2, 2, 3];
export const MODE_HOLD_SECS = 0.4;
/** Low-pass weight given to the newest raw action each decision. */
export const STEER_BLEND = 0.5;
export const PEDAL_BLEND = 0.3;

export interface DriverState {
  steer: number; // -1..1, + = right
  throttle: number; // 0..1
  brake: number; // 0..1
  fuelMode: Mode;
  ersMode: Mode;
  fuelHeld: number; // seconds since the last switch
  ersHeld: number;
}

export interface TrafficNear {
  /** Car directly ahead: metres, lateral metres (+ right), closing speed. */
  ahead: { gap: number; side: number; closing: number } | null;
  /** Lateral metres to a car alongside (+ right). */
  alongside: number | null;
}

export interface Guards {
  lateralRatio: number; // offset from centre / half width, + = right
  ers: number; // battery %
  traffic: TrafficNear;
  /** The tank will not last the race at standard mix: see fuelShort(). */
  saveFuel?: boolean;
}

/**
 * True when a race tank needs saving. `need` is the fuel for the distance left at
 * full throttle; laps use less than that, and the two thresholds stop the mix
 * from toggling around one of them.
 */
export function fuelShort(car: Car, trackLen: number, totalLaps: number, saving: boolean): boolean {
  if (totalLaps >= 100 || car.finished) return false; // timed sessions
  const perLap = (2.4 / Math.max(totalLaps, 3)) * (trackLen / 55); // fuel burns per second: assume a slow lap
  const need = perLap * Math.max(0, totalLaps - car.totalProgress);
  return car.fuel < need * (saving ? 1.05 : 0.9);
}

const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);

export function newDriverState(): DriverState {
  return { steer: 0, throttle: 0, brake: 0, fuelMode: 1, ersMode: 0, fuelHeld: 1, ersHeld: 1 };
}

function argmax(raw: ArrayLike<number>, from: number): Mode {
  let best = 0;
  for (let i = 1; i < 3; i++) if (raw[from + i] > raw[from + best]) best = i;
  return best as Mode;
}

/** Smooths the targets and enforces the minimum mode hold. Mutates `state`. */
export function advanceState(
  state: DriverState,
  steer: number,
  throttle: number,
  brake: number,
  fuel: Mode,
  ers: Mode
): void {
  state.steer += STEER_BLEND * (clamp(steer, -1, 1) - state.steer);
  state.throttle += PEDAL_BLEND * (clamp(throttle, 0, 1) - state.throttle);
  state.brake += PEDAL_BLEND * (clamp(brake, 0, 1) - state.brake);
  state.fuelHeld = Math.min(1, state.fuelHeld + AUTONOMOUS_DECISION_SECS);
  state.ersHeld = Math.min(1, state.ersHeld + AUTONOMOUS_DECISION_SECS);
  if (fuel !== state.fuelMode && state.fuelHeld >= MODE_HOLD_SECS - 1e-9) {
    state.fuelMode = fuel;
    state.fuelHeld = 0;
  }
  if (ers !== state.ersMode && state.ersHeld >= MODE_HOLD_SECS - 1e-9) {
    state.ersMode = ers;
    state.ersHeld = 0;
  }
}

export function controlsFor(steer: number, throttle: number, brake: number, ersMode: Mode, ers: number): Controls {
  // A trace of brake left over from smoothing must not cancel the throttle.
  const b = brake > 0.08 ? brake : 0;
  const t = b > 0.3 ? 0 : throttle > 0.05 ? throttle : 0;
  return {
    left: steer < -0.15,
    right: steer > 0.15,
    throttle: t > 0,
    brake: b > 0,
    boost: ersMode > 0 && ers > 2,
    steerAxis: -steer, // the car counts + as left
    throttleAxis: t,
    brakeAxis: b,
  };
}

export function decodeAction(
  raw: ArrayLike<number>,
  state: DriverState,
  g: Guards
): { controls: Controls; fuelMix: FuelMix; ersLevel: ErsLevel } {
  advanceState(state, raw[0], (raw[1] + 1) * 0.5, (raw[2] + 1) * 0.5, g.saveFuel ? 0 : argmax(raw, 3), argmax(raw, 6));
  let { steer, throttle, brake } = state;

  // Safety layer: keep off the edge and out of the back and side of other cars.
  if (Math.abs(g.lateralRatio) > 0.95) {
    steer = clamp(steer * 0.4 + (g.lateralRatio > 0 ? -0.6 : 0.6), -1, 1);
  }
  const { ahead, alongside } = g.traffic;
  if (ahead && Math.abs(ahead.side) < 3.4) {
    // Keep a gap that grows with closing speed, and brake harder the further inside it.
    const safe = 10 + 1.2 * Math.max(0, ahead.closing);
    if (ahead.gap < safe && ahead.closing > -1) {
      brake = Math.max(brake, clamp(ahead.closing / 12 + (safe - ahead.gap) / safe, 0.1, 1));
      throttle = 0;
    } else if (ahead.gap < safe) {
      throttle = Math.min(throttle, 0.6);
    }
  }
  if (alongside !== null && Math.abs(alongside) < 4.2) {
    steer = alongside > 0 ? Math.min(steer, -0.35) : Math.max(steer, 0.35);
  }

  return {
    controls: controlsFor(steer, throttle, brake, state.ersMode, g.ers),
    fuelMix: FUEL_MIXES[state.fuelMode],
    ersLevel: ERS_MODE_LEVEL[state.ersMode],
  };
}

/**
 * A driver's inputs expressed as the action the policy should output:
 * [steer (+ right), throttle, brake, fuel one-hot, boost one-hot].
 */
export function actionFromDriver(c: Controls, car: Car): number[] {
  const steer = c.steerAxis !== undefined ? -c.steerAxis : c.left === c.right ? 0 : c.left ? -1 : 1;
  const brake = c.brakeAxis ?? (c.brake ? 1 : 0);
  const throttle = c.throttleAxis ?? (c.throttle && !c.brake ? 1 : 0);
  const fuel = Math.max(0, FUEL_MIXES.indexOf(car.setup.fuelMix)) as Mode;
  const ers: Mode = !c.boost ? 0 : car.setup.ersLevel >= 3 ? 2 : 1;
  const oneHot = (m: Mode): number[] => [0, 1, 2].map((i) => (i === m ? 1 : 0));
  return [steer, throttle * 2 - 1, brake * 2 - 1, ...oneHot(fuel), ...oneHot(ers)];
}
