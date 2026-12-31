#!/usr/bin/env bun
/**
 * Physics parity check: replays 100 fixed actions x 22 cars from
 * `python3 scripts/ai/env_f1_22car.py --parity-dump /tmp/f1_parity.json`
 * through TypeScript `stepF1Batch22()` and asserts max abs diff < 1e-3.
 */
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import {
  F1_AI_ACT_DIM,
  F1_AI_NUM_CARS,
  loadTrackDataFromMeta,
  makeInitialBatch22State,
  stepF1Batch22,
} from "../../src/ai/f1AiController";

const ROOT = path.resolve(import.meta.dir, "../..");
const FIXTURE = "/tmp/f1_parity.json";

if (!fs.existsSync(FIXTURE)) {
  const res = spawnSync("python3", [path.join(ROOT, "scripts/ai/env_f1_22car.py"), "--parity-dump", FIXTURE], {
    stdio: "inherit",
  });
  if (res.status !== 0) process.exit(1);
}

const fix = JSON.parse(fs.readFileSync(FIXTURE, "utf8")) as {
  trackId: string;
  dt: number;
  rulesYear: number;
  steps: number;
  actions: number[][][];
  snapshots: Array<Record<string, number[]>>;
};

const metaPath = path.join(ROOT, "public/models/tracks/f1", fix.trackId, `${fix.trackId}_meta.json`);
const track = loadTrackDataFromMeta(fix.trackId, JSON.parse(fs.readFileSync(metaPath, "utf8")));
let state = makeInitialBatch22State(track, fix.rulesYear, "RACE", "DRY");

const keys: Array<[string, keyof typeof state]> = [
  ["s", "s"],
  ["lat", "lat"],
  ["speed", "speed"],
  ["tyre_wear", "tyreWear"],
  ["ers", "ers"],
  ["fuel", "fuel"],
  ["wing_dmg", "wingDmg"],
];

let globalMax = 0;
const perKey: Record<string, number> = {};
for (const [pyKey] of keys) perKey[pyKey] = 0;

for (let t = 0; t < fix.steps; t++) {
  const flatAct = new Float32Array(F1_AI_NUM_CARS * F1_AI_ACT_DIM);
  for (let i = 0; i < F1_AI_NUM_CARS; i++) {
    for (let k = 0; k < F1_AI_ACT_DIM; k++) {
      flatAct[i * F1_AI_ACT_DIM + k] = fix.actions[t][i][k];
    }
  }
  state = stepF1Batch22(state, flatAct, track, { dt: fix.dt, rulesYear: fix.rulesYear, raceControl: "GREEN", weather: "DRY" });
  const snap = fix.snapshots[t];
  for (const [pyKey, tsKey] of keys) {
    const arr = state[tsKey] as Float32Array;
    for (let i = 0; i < F1_AI_NUM_CARS; i++) {
      let diff = Math.abs(arr[i] - snap[pyKey][i]);
      if (pyKey === "s" && diff > track.totalLen * 0.5) diff = Math.abs(diff - track.totalLen);
      if (diff > perKey[pyKey]) perKey[pyKey] = diff;
      if (diff > globalMax) globalMax = diff;
    }
  }
}

console.log("[PARITY CHECK] 100 steps x 22 cars on", fix.trackId);
for (const [pyKey] of keys) {
  console.log(`  ${pyKey.padEnd(10)} max_abs_diff = ${perKey[pyKey].toExponential(3)}`);
}
const tol = 1e-3;
if (globalMax > tol) {
  console.error(`[PARITY FAIL] globalMax=${globalMax} > tol=${tol}`);
  process.exit(1);
}
console.log(`[PARITY PASS] globalMax=${globalMax.toExponential(3)} <= ${tol.toExponential(1)}`);
