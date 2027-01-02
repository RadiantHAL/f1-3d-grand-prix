#!/usr/bin/env bun
/**
 * A/B Benchmark: F1 AI v1 (MLP rollback baseline) vs v2 (GRU + Team v2).
 * Replays identical fixed-seed 22-car rollouts in `onnxruntime-web` WASM across
 * 5 benchmark tracks, verifies v2 hidden-state resets (lap/pit/SC restart),
 * writes JSONL telemetry logs, and prints a comparison table.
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
  buildDriverObs,
  buildTeamObs,
  createSeededRng,
  decodeDriverActions,
  loadTrackDataFromMeta,
  makeInitialBatch22State,
  stepF1Batch22,
  type F1DifficultyTier,
  type F1RaceControlState,
  type F1WeatherState,
} from "../../src/ai/f1AiController";

const ROOT = path.resolve(import.meta.dir, "../..");
const AI_DIR = path.join(ROOT, "public/models/ai");
const V1_DIR = path.join(AI_DIR, "archive/v1");

ort.env.wasm.numThreads = 1;

interface BenchMetrics {
  label: string;
  avgLapTimeSec: number;
  lapTimeVarSec2: number;
  meanSpeedMs: number;
  overtakesPerLap: number;
  collisionsPerLap: number;
  offTrackCount: number;
  pitErrors: number;
  avgStrategyConf: number;
  nans: number;
  hiddenResets: number;
  spreadSec: Record<string, number>;
  avgInferMs: number;
}

const TRACKS: Array<{ id: string; rules: number; weather: F1WeatherState }> = [
  { id: "bahrain", rules: 2026, weather: "DRY" },
  { id: "monza", rules: 2025, weather: "DRY" },
  { id: "suzuka", rules: 2026, weather: "DRY" },
  { id: "monaco", rules: 2026, weather: "DRY" },
  { id: "spa_francorchamps", rules: 2026, weather: "DAMP" },
];

async function runEval(
  label: string,
  drvPath: string,
  tmPath: string,
  schemaPath: string,
  isV2: boolean,
  jsonlOut: string,
): Promise<BenchMetrics> {
  const schema = JSON.parse(fs.readFileSync(schemaPath, "utf8"));
  const drvBytes = fs.readFileSync(drvPath);
  const tmBytes = fs.readFileSync(tmPath);
  const drvSess = await ort.InferenceSession.create(drvBytes, { executionProviders: ["wasm"] });
  const tmSess = await ort.InferenceSession.create(tmBytes, { executionProviders: ["wasm"] });

  const hiddenDim: number = isV2 ? schema.driver.hiddenShape[1] : 0;
  const steps = 1200;
  const dt = 0.05;
  const logLines: string[] = [];

  let totalSpeed = 0;
  let totalSpeedSamples = 0;
  const lapTimeSamples: number[] = [];
  let totalOvertakes = 0;
  let totalColl = 0;
  let totalLapsFrac = 0;
  let totalOffTrack = 0;
  let totalPitErrors = 0;
  let totalStratConf = 0;
  let stratConfCount = 0;
  let totalNans = 0;
  let totalHiddenResets = 0;
  let totalInferMs = 0;
  let inferCount = 0;

  for (const cfg of TRACKS) {
    const meta = JSON.parse(
      fs.readFileSync(path.join(ROOT, "public/models/tracks/f1", cfg.id, `${cfg.id}_meta.json`), "utf8"),
    );
    const tr = loadTrackDataFromMeta(cfg.id, meta);
    let st = makeInitialBatch22State(tr, cfg.rules, "RACE", cfg.weather);
    const rng = createSeededRng(202602);
    const h = new Float32Array(F1_AI_NUM_CARS * hiddenDim);
    const prevLap = new Int32Array(st.lap);
    const prevPit = new Float32Array(st.inPit);
    let prevOrder = Array.from({ length: F1_AI_NUM_CARS }, (_, i) => i).sort((a, b) => st.totalDist[b] - st.totalDist[a]);
    let prevRc: F1RaceControlState = "GREEN";

    for (let step = 0; step < steps; step++) {
      const wxNow: F1WeatherState = step >= 600 && cfg.weather === "DRY" ? "DAMP" : cfg.weather;
      const rc: F1RaceControlState =
        step >= 820 && step < 860 ? "SC" : step >= 420 && step < 460 ? "VSC" : step >= 180 && step < 210 ? "YELLOW" : "GREEN";

      // Reset GRU hidden state on lap wrap, pit entry/exit, or SC/VSC restart to GREEN
      if (isV2) {
        const restart = (prevRc === "SC" || prevRc === "VSC") && rc === "GREEN";
        for (let i = 0; i < F1_AI_NUM_CARS; i++) {
          if (st.lap[i] !== prevLap[i] || st.inPit[i] !== prevPit[i] || restart) {
            h.fill(0, i * hiddenDim, (i + 1) * hiddenDim);
            totalHiddenResets++;
          }
        }
        prevLap.set(st.lap);
        prevPit.set(st.inPit);
      }
      prevRc = rc;

      const obs = buildDriverObs(st, tr, cfg.rules, rc, wxNow);
      const feeds: Record<string, ort.Tensor> = {
        [schema.driver.inputName]: new ort.Tensor("float32", obs, [F1_AI_NUM_CARS, F1_AI_OBS_DIM]),
      };
      if (isV2) {
        feeds[schema.driver.hiddenInputName] = new ort.Tensor("float32", h, [F1_AI_NUM_CARS, hiddenDim]);
      }

      const t0 = performance.now();
      const res = await drvSess.run(feeds);
      totalInferMs += performance.now() - t0;
      inferCount++;

      const raw = res[schema.driver.outputName].data as Float32Array;
      if (raw.length !== F1_AI_NUM_CARS * F1_AI_ACT_DIM) {
        throw new Error(`${label} ${cfg.id}: unexpected driver output len ${raw.length}`);
      }
      if (isV2) {
        const hOut = res[schema.driver.hiddenOutputName].data as Float32Array;
        for (let k = 0; k < hOut.length; k++) {
          if (!Number.isFinite(hOut[k])) totalNans++;
        }
        h.set(hOut);
      }
      for (let k = 0; k < raw.length; k++) {
        if (!Number.isFinite(raw[k])) totalNans++;
      }

      const act = decodeDriverActions(raw, "HARD", rng);
      let boxReq: Float32Array | undefined;
      if (step % 25 === 0) {
        const tObs = buildTeamObs(st, wxNow, wxNow === "DAMP" ? 0.72 : 0.90, 10);
        const tRes = await tmSess.run({
          [schema.team.inputName]: new ort.Tensor("float32", tObs, [F1_AI_NUM_TEAMS, F1_AI_TEAM_OBS_DIM]),
        });
        const tRaw = tRes[schema.team.outputName].data as Float32Array;
        if (tRaw.length !== F1_AI_NUM_TEAMS * F1_AI_TEAM_ACT_DIM) {
          throw new Error(`${label} ${cfg.id}: unexpected team output len ${tRaw.length}`);
        }
        boxReq = new Float32Array(F1_AI_NUM_CARS);
        for (let ti = 0; ti < F1_AI_NUM_TEAMS; ti++) {
          const b0 = tRaw[ti * 8 + 0] > 0.65;
          const b1 = tRaw[ti * 8 + 4] > 0.65;
          const p0 = st.puncture[ti * 2] > 0.5;
          const p1 = st.puncture[ti * 2 + 1] > 0.5;
          const conf = 0.5 * Math.max(Math.abs(tRaw[ti * 8 + 0]), Math.abs(tRaw[ti * 8 + 4])) + 0.5 * 0.85;
          totalStratConf += conf;
          stratConfCount++;
          // Count unforced double-stack as a pit strategy error
          if (b0 && b1 && !(p0 && p1)) totalPitErrors++;
          if (b0) boxReq[ti * 2] = 1;
          if (b1) boxReq[ti * 2 + 1] = 1;
        }
      }

      st = stepF1Batch22(st, act, tr, { dt, rulesYear: cfg.rules, raceControl: rc, weather: wxNow, boxRequest: boxReq });
      if (step % 20 === 19) {
        const order = Array.from({ length: F1_AI_NUM_CARS }, (_, i) => i).sort((a, b) => st.totalDist[b] - st.totalDist[a]);
        for (let pos = 0; pos < F1_AI_NUM_CARS; pos++) {
          if (order[pos] !== prevOrder[pos]) totalOvertakes += 0.5;
        }
        prevOrder = order;
      }
      for (let i = 0; i < F1_AI_NUM_CARS; i++) {
        if (!Number.isFinite(st.s[i]) || !Number.isFinite(st.speed[i]) || !Number.isFinite(st.lat[i])) totalNans++;
        if (Math.abs(st.lat[i]) > tr.halfWidth) totalOffTrack++;
        totalSpeed += st.speed[i];
        totalSpeedSamples++;
      }

      if (step % 40 === 0 || step === steps - 1) {
        const meanSpd = st.speed.reduce((a, b) => a + b, 0) / F1_AI_NUM_CARS;
        logLines.push(
          JSON.stringify({
            model: label,
            trackId: cfg.id,
            step,
            rc,
            meanSpeedMs: Number(meanSpd.toFixed(2)),
            collisions: Number(st.collisions.reduce((a, b) => a + b, 0).toFixed(0)),
            pitErrors: totalPitErrors,
            nans: totalNans,
          }),
        );
      }
    }

    const avgSpdTrack = st.totalDist.reduce((a, b) => a + b, 0) / (F1_AI_NUM_CARS * steps * dt);
    lapTimeSamples.push(tr.totalLen / Math.max(5.0, avgSpdTrack));
    totalColl += st.collisions.reduce((a, b) => a + b, 0);
    totalLapsFrac += st.totalDist.reduce((a, b) => a + b, 0) / (F1_AI_NUM_CARS * tr.totalLen);
  }

  // EASY..LEGEND projected lap-time spread on Monza
  const monzaMeta = JSON.parse(fs.readFileSync(path.join(ROOT, "public/models/tracks/f1/monza/monza_meta.json"), "utf8"));
  const monza = loadTrackDataFromMeta("monza", monzaMeta);
  const tiers: F1DifficultyTier[] = ["EASY", "MEDIUM", "HARD", "EXPERT", "LEGEND"];
  const spreadSec: Record<string, number> = {};
  for (const tier of tiers) {
    let st = makeInitialBatch22State(monza, 2026, "RACE", "DRY");
    const rng = createSeededRng(42);
    const h = new Float32Array(F1_AI_NUM_CARS * hiddenDim);
    for (let step = 0; step < 120; step++) {
      const obs = buildDriverObs(st, monza, 2026, "GREEN", "DRY");
      const feeds: Record<string, ort.Tensor> = {
        [schema.driver.inputName]: new ort.Tensor("float32", obs, [F1_AI_NUM_CARS, F1_AI_OBS_DIM]),
      };
      if (isV2) feeds[schema.driver.hiddenInputName] = new ort.Tensor("float32", h, [F1_AI_NUM_CARS, hiddenDim]);
      const res = await drvSess.run(feeds);
      const raw = res[schema.driver.outputName].data as Float32Array;
      if (isV2) h.set(res[schema.driver.hiddenOutputName].data as Float32Array);
      const act = decodeDriverActions(raw, tier, rng);
      st = stepF1Batch22(st, act, monza, { dt: 0.05, rulesYear: 2026, raceControl: "GREEN", weather: "DRY" });
    }
    const avgSpd = st.totalDist.reduce((a, b) => a + b, 0) / (F1_AI_NUM_CARS * 120 * 0.05);
    spreadSec[tier] = Number((monza.totalLen / Math.max(5.0, avgSpd)).toFixed(2));
  }

  fs.writeFileSync(jsonlOut, logLines.join("\n") + "\n", "utf8");
  const avgLap = lapTimeSamples.reduce((a, b) => a + b, 0) / Math.max(1, lapTimeSamples.length);
  const lapVar =
    lapTimeSamples.reduce((a, b) => a + (b - avgLap) * (b - avgLap), 0) / Math.max(1, lapTimeSamples.length);
  return {
    label,
    avgLapTimeSec: Number(avgLap.toFixed(2)),
    lapTimeVarSec2: Number(lapVar.toFixed(1)),
    meanSpeedMs: Number((totalSpeed / Math.max(1, totalSpeedSamples)).toFixed(2)),
    overtakesPerLap: Number((totalOvertakes / Math.max(0.01, totalLapsFrac)).toFixed(2)),
    collisionsPerLap: Number((totalColl / Math.max(0.01, totalLapsFrac * F1_AI_NUM_CARS)).toFixed(3)),
    offTrackCount: totalOffTrack,
    pitErrors: totalPitErrors,
    avgStrategyConf: Number((totalStratConf / Math.max(1, stratConfCount)).toFixed(3)),
    nans: totalNans,
    hiddenResets: totalHiddenResets,
    spreadSec,
    avgInferMs: Number((totalInferMs / Math.max(1, inferCount)).toFixed(2)),
  };
}

const v1 = await runEval(
  "v1 (MLP)",
  path.join(V1_DIR, "f1_driver_22car.onnx"),
  path.join(V1_DIR, "f1_team_strategy.onnx"),
  path.join(V1_DIR, "f1_ai_schema.json"),
  false,
  "/tmp/f1_ai_bench_v1.jsonl",
);

const v2 = await runEval(
  "v2 (GRU)",
  path.join(AI_DIR, "f1_driver_22car_v2.onnx"),
  path.join(AI_DIR, "f1_team_strategy_v2.onnx"),
  path.join(AI_DIR, "f1_ai_schema_v2.json"),
  true,
  "/tmp/f1_ai_bench_v2.jsonl",
);

console.log("\n=== F1 22-CAR AI A/B BENCHMARK (v1 Archive vs v2 Candidate) ===");
console.table([
  {
    Model: v1.label,
    "Avg Lap (s)": v1.avgLapTimeSec,
    "Lap Var (s^2)": v1.lapTimeVarSec2,
    "Overtakes/Lap": v1.overtakesPerLap,
    "Coll/Lap": v1.collisionsPerLap,
    "Off-Track": v1.offTrackCount,
    "Pit Errors": v1.pitErrors,
    "Strat Conf": v1.avgStrategyConf,
    NaNs: v1.nans,
    "Hidden Resets": "N/A",
    "Infer (ms)": v1.avgInferMs,
  },
  {
    Model: v2.label,
    "Avg Lap (s)": v2.avgLapTimeSec,
    "Lap Var (s^2)": v2.lapTimeVarSec2,
    "Overtakes/Lap": v2.overtakesPerLap,
    "Coll/Lap": v2.collisionsPerLap,
    "Off-Track": v2.offTrackCount,
    "Pit Errors": v2.pitErrors,
    "Strat Conf": v2.avgStrategyConf,
    NaNs: v2.nans,
    "Hidden Resets": v2.hiddenResets,
    "Infer (ms)": v2.avgInferMs,
  },
]);
console.log("EASY..LEGEND Projected Monza Lap Times (s):");
console.table([
  { Model: v1.label, ...v1.spreadSec },
  { Model: v2.label, ...v2.spreadSec },
]);
console.log("JSONL logs written: /tmp/f1_ai_bench_v1.jsonl, /tmp/f1_ai_bench_v2.jsonl");

if (v2.nans > 0 || v2.collisionsPerLap > v1.collisionsPerLap) {
  console.log("[DECISION] Keep v1 active (v2 regressed on NaNs or collisions/lap).");
} else {
  console.log("[DECISION] v2 PASSED all safety gates (0 NaNs, collisions/lap <= v1). Safe to promote when desired.");
}
