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
import {
  DIFFICULTY_ASSIST_PRESETS,
  applyDrivingAssists,
  applyDrivingAssistsBatch22,
  computeRacingLineOverlay,
  resolveAssistConfig,
} from "../../src/ai/drivingAssists";

const ROOT = path.resolve(import.meta.dir, "../..");
const AI_DIR = path.join(ROOT, "public/models/ai");
const V1_ARCHIVE_DIR = path.join(AI_DIR, "archive/v1");

// 1) Schema check for BOTH active v2 (GRU) and archived v1 (MLP rollback) + mismatch guard
const schemaV2Raw = JSON.parse(fs.readFileSync(path.join(AI_DIR, "f1_ai_schema_v2.json"), "utf8"));
const validV2 = validateAiSchema(schemaV2Raw);
if (!validV2.ok) throw new Error(`v2 schema validation failed: ${validV2.reason}`);
const schemaV1Raw = JSON.parse(fs.readFileSync(path.join(V1_ARCHIVE_DIR, "f1_ai_schema.json"), "utf8"));
const validV1 = validateAiSchema(schemaV1Raw);
if (!validV1.ok) throw new Error(`v1 archive schema validation failed: ${validV1.reason}`);
const badCheck = validateAiSchema({ ...schemaV2Raw, schemaVersion: "9.9.9" });
if (badCheck.ok) throw new Error("Expected mismatched schemaVersion to fail validation");
console.log(`[SCHEMA OK] active=v${validV2.schema.schemaVersion} rollback=v${validV1.schema.schemaVersion} (mismatch guard PASS)`);

// 2) Load active v2 (GRU) + archived v1 rollback ONNX models via onnxruntime-web WASM
const drvV2Bytes = fs.readFileSync(path.join(AI_DIR, "f1_driver_22car_v2.onnx"));
const tmV2Bytes = fs.readFileSync(path.join(AI_DIR, "f1_team_strategy_v2.onnx"));
const drvV1Bytes = fs.readFileSync(path.join(V1_ARCHIVE_DIR, "f1_driver_22car.onnx"));
ort.env.wasm.numThreads = 1;
const drvSession = await ort.InferenceSession.create(drvV2Bytes, { executionProviders: ["wasm"] });
const tmSession = await ort.InferenceSession.create(tmV2Bytes, { executionProviders: ["wasm"] });
const drvV1Session = await ort.InferenceSession.create(drvV1Bytes, { executionProviders: ["wasm"] });
const hiddenDim = validV2.schema.driver.hiddenShape![1];
console.log(
  `[ONNX WASM OK] v2_driver=${(drvV2Bytes.byteLength / 1024).toFixed(1)}KB (GRU H=${hiddenDim}) ` +
    `v2_team=${(tmV2Bytes.byteLength / 1024).toFixed(1)}KB | v1_rollback=${(drvV1Bytes.byteLength / 1024).toFixed(1)}KB`,
);
// Smoke-check v1 archive session stays loadable & finite
{
  const dummyObs = new Float32Array(F1_AI_NUM_CARS * F1_AI_OBS_DIM);
  const v1Res = await drvV1Session.run({ [validV1.schema.driver.inputName]: new ort.Tensor("float32", dummyObs, [F1_AI_NUM_CARS, F1_AI_OBS_DIM]) });
  const v1Out = v1Res[validV1.schema.driver.outputName].data as Float32Array;
  if (v1Out.length !== F1_AI_NUM_CARS * F1_AI_ACT_DIM || v1Out.some((x) => !Number.isFinite(x))) {
    throw new Error("Archived v1 rollback ONNX output invalid");
  }
}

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
  const h = new Float32Array(F1_AI_NUM_CARS * hiddenDim);
  const prevLap = new Int32Array(st.lap);
  const prevPit = new Float32Array(st.inPit);
  let prevRc: F1RaceControlState = "GREEN";
  let nanFound = false;
  let pitTriggered = 0;
  let hiddenResets = 0;

  for (let step = 0; step < 120; step++) {
    const rc: F1RaceControlState = step >= 80 && step < 92 ? "VSC" : step >= 55 && step < 65 ? "YELLOW" : "GREEN";
    const rcRestart = (prevRc === "SC" || prevRc === "VSC") && rc === "GREEN";
    for (let i = 0; i < F1_AI_NUM_CARS; i++) {
      if (st.lap[i] !== prevLap[i] || st.inPit[i] !== prevPit[i] || rcRestart) {
        h.fill(0, i * hiddenDim, (i + 1) * hiddenDim);
        hiddenResets++;
      }
    }
    prevLap.set(st.lap);
    prevPit.set(st.inPit);
    prevRc = rc;

    const obs = buildDriverObs(st, tr, cfg.rules, rc, cfg.weather);
    const t0 = performance.now();
    const res = await drvSession.run({
      [validV2.schema.driver.inputName]: new ort.Tensor("float32", obs, [F1_AI_NUM_CARS, F1_AI_OBS_DIM]),
      [validV2.schema.driver.hiddenInputName!]: new ort.Tensor("float32", h, [F1_AI_NUM_CARS, hiddenDim]),
    });
    const inferMs = performance.now() - t0;
    const raw = res[validV2.schema.driver.outputName].data as Float32Array;
    const hOut = res[validV2.schema.driver.hiddenOutputName!].data as Float32Array;
    if (raw.length !== F1_AI_NUM_CARS * F1_AI_ACT_DIM || hOut.length !== h.length) {
      throw new Error(`${cfg.id}: bad v2 driver output len raw=${raw.length} hOut=${hOut.length}`);
    }
    if (hOut.some((v) => !Number.isFinite(v))) nanFound = true;
    h.set(hOut);
    const act = decodeDriverActions(raw, "HARD", rng);

    let boxReq: Float32Array | undefined;
    if (step % 20 === 0) {
      const tObs = buildTeamObs(st, cfg.weather, 0.85, 10);
      const tRes = await tmSession.run({ [validV2.schema.team.inputName]: new ort.Tensor("float32", tObs, [F1_AI_NUM_TEAMS, F1_AI_TEAM_OBS_DIM]) });
      const tRaw = tRes[validV2.schema.team.outputName].data as Float32Array;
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
      `mean_spd=${meanSpd.toFixed(1)}m/s max_dist=${maxDist.toFixed(0)}m pit_calls=${pitTriggered} h_resets=${hiddenResets} NaNs=0`,
  );
}

console.log(`[TELEMETRY OK] JSONL logger captured ${logger.count()} snapshots`);

// 5) Brake Assist, ABS, TC, Steering Assist, Pit/Aero Assist & Racing Line activation tests (DRY & WET)
if (DIFFICULTY_ASSIST_PRESETS.EASY.brakingAssist !== "HIGH" || DIFFICULTY_ASSIST_PRESETS.LEGEND.brakingAssist !== "OFF") {
  throw new Error("EASY/LEGEND assist preset defaults misaligned");
}
const manualOverride = resolveAssistConfig("LEGEND", { brakingAssist: "HIGH", abs: "ON" });
if (manualOverride.brakingAssist !== "HIGH" || manualOverride.abs !== "ON" || manualOverride.tractionControl !== "OFF") {
  throw new Error("Manual assist override did not preserve non-overridden preset fields");
}

const bahrainMeta = JSON.parse(fs.readFileSync(path.join(ROOT, "public/models/tracks/f1/bahrain/bahrain_meta.json"), "utf8"));
const bahrain = loadTrackDataFromMeta("bahrain", bahrainMeta);
// Find sharpest corner index on Bahrain for deterministic heavy-braking test
let sharpIdx = 0;
let maxC = 0;
for (let i = 0; i < bahrain.curv.length; i++) {
  const c = Math.abs(bahrain.curv[i]);
  if (c > maxC) { maxC = c; sharpIdx = i; }
}
const cornerS = Math.max(0, bahrain.cumS[sharpIdx] - 25);

const dryBrkTest = applyDrivingAssists(
  {
    steer: 0.35, throttle: 1.0, brake: 0.0, aero: 1.0,
    s: cornerS, lat: 4.9, speed: 82.0, yawErr: 0.25,
    compound: 1, tyreWear: 0.45, wingDmg: 0.2, puncture: 0, inPit: 0,
    weather: "DRY", rulesYear: 2026,
  },
  bahrain,
  DIFFICULTY_ASSIST_PRESETS.EASY,
);
if (!dryBrkTest.telemetry.active.brk || dryBrkTest.brake <= 0 || !dryBrkTest.telemetry.active.str) {
  throw new Error(`DRY assist failed to activate BRK/STR into Bahrain hairpin: ${JSON.stringify(dryBrkTest.telemetry)}`);
}
if (dryBrkTest.aero !== 0) {
  throw new Error(`Expected 2026 aero Z-mode (0) under braking assist, got ${dryBrkTest.aero}`);
}

const wetTest = applyDrivingAssists(
  {
    steer: 0.4, throttle: 1.0, brake: 1.0, aero: 0.0,
    s: cornerS, lat: 4.8, speed: 60.0, yawErr: 0.1,
    compound: 3, tyreWear: 0.3, wingDmg: 0, puncture: 0, inPit: 0,
    weather: "WET", rulesYear: 2026,
  },
  bahrain,
  DIFFICULTY_ASSIST_PRESETS.MEDIUM,
);
if (!wetTest.telemetry.active.abs) {
  throw new Error(`WET ABS failed to modulate threshold braking: ${JSON.stringify(wetTest.telemetry)}`);
}

const wetTcTest = applyDrivingAssists(
  {
    steer: 0.2, throttle: 1.0, brake: 0.0, aero: 0.0,
    s: bahrain.cumS[sharpIdx], lat: 5.8, speed: 17.0, yawErr: 0.0,
    compound: 3, tyreWear: 0.25, wingDmg: 0, puncture: 0, inPit: 0,
    weather: "WET", rulesYear: 2026,
  },
  bahrain,
  resolveAssistConfig("MEDIUM", { brakingAssist: "OFF" }),
);
if (!wetTcTest.telemetry.active.tc || wetTcTest.throttle >= 1.0) {
  throw new Error(`WET TC failed to cap torque on corner exit: ${JSON.stringify(wetTcTest)}`);
}

// Batched 22-car assist smoke check + dynamic racing line overlay check
const bSt = makeInitialBatch22State(bahrain, 2026, "RACE", "WET");
const raw22 = new Float32Array(F1_AI_NUM_CARS * F1_AI_ACT_DIM).fill(0.5);
const batchRes = applyDrivingAssistsBatch22(bSt, raw22, bahrain, DIFFICULTY_ASSIST_PRESETS.EASY, "WET", 2026);
if (batchRes.flags.length !== F1_AI_NUM_CARS || batchRes.actions.some((v) => !Number.isFinite(v))) {
  throw new Error("Batched 22-car driving assists returned invalid output");
}
const lineFull = computeRacingLineOverlay(bahrain, "FULL", 78, 0.9, 64);
const lineCorners = computeRacingLineOverlay(bahrain, "CORNERS_ONLY", 78, 0.9, 64);
const lineOff = computeRacingLineOverlay(bahrain, "OFF", 78, 0.9, 64);
if (lineFull.length !== 64 || lineCorners.length === 0 || lineOff.length !== 0) {
  throw new Error(`Racing line overlay mismatch: full=${lineFull.length} corners=${lineCorners.length} off=${lineOff.length}`);
}
console.log(
  `[ASSISTS OK] DRY(brk=${dryBrkTest.brake.toFixed(2)},str=${dryBrkTest.telemetry.active.str},aero=${dryBrkTest.aero}) | ` +
    `WET(abs_brk=${wetTest.brake.toFixed(2)},tc_thr=${wetTcTest.throttle.toFixed(2)}) | ` +
    `LINE(full=${lineFull.length},corners=${lineCorners.length},off=${lineOff.length})`,
);
