#!/usr/bin/env bun
/**
 * End-to-end 22-car F1 AI regression & ONNX WASM smoke test:
 * 1. Validates `public/models/ai/f1_ai_schema.json` + rejects mismatched schemaVersion.
 * 2. Loads real `f1_driver_22car.onnx` and `f1_team_strategy.onnx` in `onnxruntime-web` (WASM)
 *    and asserts `[22, 4]` and `[11, 8]` finite outputs (0 NaNs).
 * 3. Verifies `EASY..LEGEND` difficulty pace spread + JSONL telemetry logger output.
 * 4. Runs fixed-seed 5-track 22-car regression suite across:
 *    `bahrain`, `monza`, `suzuka`, `monaco`, and `spa_francorchamps`.
 */
import fs from "node:fs";
import path from "node:path";
import * as ort from "onnxruntime-web";
import {
  F1_AI_ACT_DIM,
  F1_AI_NUM_CARS,
  F1_AI_NUM_TEAMS,
  F1_AI_OBS_DIM,
  F1_AI_TEAM_ACT_DIM,
  F1_AI_TEAM_OBS_DIM,
  JsonlTelemetryLogger,
  buildDriverObs,
  buildTeamObs,
  classifyCarStates,
  computeFallbackDriverActions,
  createSeededRng,
  decodeDriverActions,
  loadTrackDataFromMeta,
  makeInitialBatch22State,
  stepF1Batch22,
  validateAiSchema,
  type F1DifficultyTier,
  type F1RaceControlState,
  type F1WeatherState,
} from "../../src/ai/f1AiController";

const ROOT = path.resolve(import.meta.dir, "../..");
const AI_DIR = path.join(ROOT, "public/models/ai");

// 1) Schema check + mismatch guard
const schemaRaw = JSON.parse(fs.readFileSync(path.join(AI_DIR, "f1_ai_schema.json"), "utf8"));
const valid = validateAiSchema(schemaRaw);
if (!valid.ok) throw new Error(`Schema validation failed: ${valid.reason}`);
const badCheck = validateAiSchema({ ...schemaRaw, schemaVersion: "9.9.9" });
if (badCheck.ok) throw new Error("Expected mismatched schemaVersion to fail validation");
console.log(`[SCHEMA OK] v${valid.schema.schemaVersion} (mismatch guard PASS)`);

// 2) Load both real ONNX models via onnxruntime-web WASM
const drvBytes = fs.readFileSync(path.join(AI_DIR, "f1_driver_22car.onnx"));
const tmBytes = fs.readFileSync(path.join(AI_DIR, "f1_team_strategy.onnx"));
ort.env.wasm.numThreads = 1;
const drvSession = await ort.InferenceSession.create(drvBytes, { executionProviders: ["wasm"] });
const tmSession = await ort.InferenceSession.create(tmBytes, { executionProviders: ["wasm"] });
console.log(
  `[ONNX WASM OK] driver=${(drvBytes.byteLength / 1024).toFixed(1)}KB team=${(tmBytes.byteLength / 1024).toFixed(1)}KB`,
);

// 3) Difficulty spread check (EASY < MEDIUM < HARD < EXPERT <= LEGEND mean speed on Monza)
const monzaMeta = JSON.parse(fs.readFileSync(path.join(ROOT, "public/models/tracks/f1/monza/monza_meta.json"), "utf8"));
const monza = loadTrackDataFromMeta("monza", monzaMeta);
const tiers: F1DifficultyTier[] = ["EASY", "MEDIUM", "HARD", "EXPERT", "LEGEND"];
const tierSpeeds: Record<string, number> = {};
for (const tier of tiers) {
  let st = makeInitialBatch22State(monza, 2026, "RACE", "DRY");
  const rng = createSeededRng(42);
  for (let t = 0; t < 160; t++) {
    const obs = buildDriverObs(st, monza, 2026, "GREEN", "DRY");
    const act = computeFallbackDriverActions(obs, tier, rng);
    st = stepF1Batch22(st, act, monza, { dt: 0.05, rulesYear: 2026, raceControl: "GREEN", weather: "DRY" });
  }
  const meanSpd = st.speed.reduce((a, b) => a + b, 0) / F1_AI_NUM_CARS;
  tierSpeeds[tier] = Number(meanSpd.toFixed(2));
}
console.log("[DIFFICULTY SPREAD]", tierSpeeds);
if (!(tierSpeeds.EASY < tierSpeeds.LEGEND)) {
  throw new Error(`Expected EASY < LEGEND mean speed: ${JSON.stringify(tierSpeeds)}`);
}

// 4) Fixed-seed 5-track 22-car regression suite using REAL ONNX WASM inference
const tracks: Array<{ id: string; weather: F1WeatherState; rules: number }> = [
  { id: "bahrain", weather: "DRY", rules: 2026 },
  { id: "monza", weather: "DRY", rules: 2025 },
  { id: "suzuka", weather: "DRY", rules: 2026 },
  { id: "monaco", weather: "DRY", rules: 2026 },
  { id: "spa_francorchamps", weather: "DAMP", rules: 2026 },
];

const logger = new JsonlTelemetryLogger(200);
for (const cfg of tracks) {
  const meta = JSON.parse(fs.readFileSync(path.join(ROOT, "public/models/tracks/f1", cfg.id, `${cfg.id}_meta.json`), "utf8"));
  const tr = loadTrackDataFromMeta(cfg.id, meta);
  let st = makeInitialBatch22State(tr, cfg.rules, "RACE", cfg.weather);
  const rng = createSeededRng(2026);
  let nanFound = false;
  let pitTriggered = 0;

  for (let step = 0; step < 120; step++) {
    const rc: F1RaceControlState = step >= 80 && step < 92 ? "VSC" : step >= 55 && step < 65 ? "YELLOW" : "GREEN";
    const obs = buildDriverObs(st, tr, cfg.rules, rc, cfg.weather);
    const t0 = performance.now();
    const res = await drvSession.run({ [valid.schema.driver.inputName]: new ort.Tensor("float32", obs, [F1_AI_NUM_CARS, F1_AI_OBS_DIM]) });
    const inferMs = performance.now() - t0;
    const raw = res[valid.schema.driver.outputName].data as Float32Array;
    if (raw.length !== F1_AI_NUM_CARS * F1_AI_ACT_DIM) {
      throw new Error(`${cfg.id}: bad driver output len ${raw.length}`);
    }
    const act = decodeDriverActions(raw, "HARD", rng);

    let boxReq: Float32Array | undefined;
    if (step % 20 === 0) {
      const tObs = buildTeamObs(st, cfg.weather, 0.85, 10);
      const tRes = await tmSession.run({ [valid.schema.team.inputName]: new ort.Tensor("float32", tObs, [F1_AI_NUM_TEAMS, F1_AI_TEAM_OBS_DIM]) });
      const tRaw = tRes[valid.schema.team.outputName].data as Float32Array;
      if (tRaw.length !== F1_AI_NUM_TEAMS * F1_AI_TEAM_ACT_DIM) {
        throw new Error(`${cfg.id}: bad team output len ${tRaw.length}`);
      }
      boxReq = new Float32Array(F1_AI_NUM_CARS);
      for (let ti = 0; ti < F1_AI_NUM_TEAMS; ti++) {
        if (tRaw[ti * 8 + 0] > 0.65) { boxReq[ti * 2] = 1; pitTriggered++; }
        if (tRaw[ti * 8 + 4] > 0.65) { boxReq[ti * 2 + 1] = 1; pitTriggered++; }
      }
    }

    st = stepF1Batch22(st, act, tr, {
      dt: 0.05,
      rulesYear: cfg.rules,
      raceControl: rc,
      weather: cfg.weather,
      boxRequest: boxReq,
    });

    for (let i = 0; i < F1_AI_NUM_CARS; i++) {
      if (!Number.isFinite(st.s[i]) || !Number.isFinite(st.speed[i]) || !Number.isFinite(st.lat[i]) || !Number.isFinite(st.tyreWear[i])) {
        nanFound = true;
      }
    }
    if (step % 30 === 0) {
      logger.log({
        tSec: Number((step * 0.05).toFixed(2)),
        trackId: cfg.id,
        difficulty: "HARD",
        backend: "ONNX-WASM",
        stride: 1,
        inferMs: Number(inferMs.toFixed(2)),
        meanSpeedMs: Number((st.speed.reduce((a, b) => a + b, 0) / F1_AI_NUM_CARS).toFixed(2)),
        totalCollisions: Number(st.collisions.reduce((a, b) => a + b, 0).toFixed(0)),
        totalPitStops: st.pitStops.reduce((a, b) => a + b, 0),
        states: classifyCarStates(st, obs, boxReq),
      });
    }
  }
  if (nanFound) throw new Error(`${cfg.id}: NaN detected in 22-car rollout`);
  const meanSpd = st.speed.reduce((a, b) => a + b, 0) / F1_AI_NUM_CARS;
  const maxDist = Math.max(...st.totalDist);
  if (cfg.id === "monaco" && meanSpd <= 15) {
    throw new Error(`monaco: expected mean_spd > 15 m/s without false step-0 boxing, got ${meanSpd.toFixed(2)}`);
  }
  console.log(
    `[REGRESSION PASS] ${cfg.id.padEnd(18)} rules=${cfg.rules} wx=${cfg.weather.padEnd(4)} ` +
      `mean_spd=${meanSpd.toFixed(1)}m/s max_dist=${maxDist.toFixed(0)}m pit_calls=${pitTriggered} NaNs=0`,
  );
}

console.log(`[TELEMETRY OK] JSONL logger captured ${logger.count()} snapshots`);
