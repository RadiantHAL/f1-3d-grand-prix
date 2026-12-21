import assert from "node:assert/strict";
import {
  AUTONOMOUS_ACTION_DIM,
  AUTONOMOUS_OBS_DIM,
  AutonomousDriverController,
  buildObservationVector,
  validatePolicyWeights,
  type AutonomousObservationInput,
  type AutonomousPolicyWeights,
} from "../src/game/autonomousAI";

function makeObs(overrides?: Partial<AutonomousObservationInput>): AutonomousObservationInput {
  return {
    speedMs: 68,
    prevSpeedMs: 67.2,
    maxSpeedMs: 96,
    dt: 0.08,
    steer: 0.05,
    brake: 0,
    throttle: 0.9,
    gear: 6,
    headingErrRad: 0.02,
    lateralOffsetM: 0.5,
    trackHalfWidthM: 7.5,
    progress: 0.32,
    curvatures: [0.005, 0.012, 0.018, 0.002],
    elevDeltaM: 1.5,
    onAsphalt: true,
    onKerb: false,
    weather: "dry",
    tyreTempsC: [88, 86, 90, 89],
    tyreWear01: 0.82,
    lap: 2,
    totalLaps: 10,
    lapTimeSecs: 41.2,
    gapAheadNorm: 0.6,
    latAheadNorm: -0.1,
    gapBehindNorm: 0.7,
    fuel01: 0.74,
    ers01: 0.65,
    engineTempC: 96,
    damage01: 0.0,
    ...overrides,
  };
}

function makeDummyWeights(category: AutonomousPolicyWeights["category"] = "f1"): AutonomousPolicyWeights {
  const hidden = 8;
  const w1 = Array.from({ length: hidden }, (_, r) =>
    Array.from({ length: AUTONOMOUS_OBS_DIM }, (_, c) => Math.sin((r + 1) * (c + 1)) * 0.05)
  );
  const b1 = Array.from({ length: hidden }, () => 0.0);
  const w2 = Array.from({ length: AUTONOMOUS_ACTION_DIM }, (_, r) =>
    Array.from({ length: hidden }, (_, c) => Math.cos((r + 2) * (c + 1)) * 0.1)
  );
  const b2 = [0.0, 0.4, -0.5, 0.2];
  return {
    schemaVersion: 1,
    category,
    version: "test-v1",
    obsDim: AUTONOMOUS_OBS_DIM,
    actionDim: AUTONOMOUS_ACTION_DIM,
    layers: [
      { type: "linear", weight: w1, bias: b1 },
      { type: "tanh" },
      { type: "linear", weight: w2, bias: b2 },
      { type: "tanh" },
    ],
  };
}

let passed = 0;
function check(name: string, fn: () => void): void {
  fn();
  passed += 1;
  console.log(`ok  : ${name}`);
}

const fallbackFn = () => ({ throttle: true, brake: false, left: false, right: false, boost: false });

check("1. Observation vector builds 42 finite normalized features", () => {
  const res = buildObservationVector(makeObs());
  assert.equal(res.valid, true);
  assert.equal(res.obs.length, AUTONOMOUS_OBS_DIM);
  for (let i = 0; i < res.obs.length; i++) {
    assert.ok(Number.isFinite(res.obs[i]));
  }
});

check("2. NaN/Infinity observations are rejected safely", () => {
  const res = buildObservationVector(makeObs({ speedMs: Number.NaN }));
  assert.equal(res.valid, false);
  assert.ok(res.reason?.includes("Non-finite"));
});

check("3. Missing policy falls back cleanly to safe controller", () => {
  const ctrl = new AutonomousDriverController();
  const out = ctrl.computeAction("f1", makeObs(), fallbackFn);
  assert.equal(out.action.source, "fallback");
  assert.equal(out.controls.throttle, true);
});

check("4. Model schema validator rejects malformed weights", () => {
  assert.equal(validatePolicyWeights({ schemaVersion: 99 }).valid, false);
  assert.equal(validatePolicyWeights(makeDummyWeights("f1")).valid, true);
});

check("5. Deterministic local neural inference (no LLM / no network)", () => {
  const ctrl = new AutonomousDriverController();
  const load = ctrl.runner.loadWeights(makeDummyWeights("f1"));
  assert.equal(load.ok, true);
  const a = ctrl.computeAction("f1", makeObs(), fallbackFn);
  const b = ctrl.computeAction("f1", makeObs(), fallbackFn);
  assert.equal(a.action.source, "policy");
  assert.equal(a.action.steer, b.action.steer);
  assert.equal(a.action.throttle, b.action.throttle);
  assert.equal(a.action.brake, b.action.brake);
});

check("6. Category-aware policy routing separates f1, gt, rally, nascar", () => {
  const ctrl = new AutonomousDriverController();
  ctrl.runner.loadWeights(makeDummyWeights("gt"));
  assert.equal(ctrl.computeAction("gt", makeObs(), fallbackFn).action.source, "policy");
  assert.equal(ctrl.computeAction("f1", makeObs(), fallbackFn).action.source, "fallback");
});

check("7. Track boundary safety guard counter-steers back inside", () => {
  const ctrl = new AutonomousDriverController();
  ctrl.runner.loadWeights(makeDummyWeights("f1"));
  const nearRight = ctrl.computeAction("f1", makeObs({ lateralOffsetM: 7.4 }), fallbackFn);
  assert.ok(nearRight.action.steer < 0, `Expected negative counter-steer, got ${nearRight.action.steer}`);
  const nearLeft = ctrl.computeAction("f1", makeObs({ lateralOffsetM: -7.4 }), fallbackFn);
  assert.ok(nearLeft.action.steer > 0, `Expected positive counter-steer, got ${nearLeft.action.steer}`);
});

check("8. Action clipping strictly bounds steer/throttle/brake/ERS", () => {
  const ctrl = new AutonomousDriverController();
  ctrl.runner.loadWeights(makeDummyWeights("f1"));
  const out = ctrl.computeAction("f1", makeObs(), fallbackFn);
  assert.ok(out.action.steer >= -1 && out.action.steer <= 1);
  assert.ok(out.action.throttle >= 0 && out.action.throttle <= 1);
  assert.ok(out.action.brake >= 0 && out.action.brake <= 1);
  assert.ok(out.action.ersDeploy >= 0 && out.action.ersDeploy <= 1);
});

check("9. 100 consecutive offline inference steps stay low-latency (<1ms avg)", () => {
  const ctrl = new AutonomousDriverController();
  ctrl.runner.loadWeights(makeDummyWeights("f1"));
  const obs = makeObs();
  let totalMs = 0;
  for (let i = 0; i < 100; i++) {
    const out = ctrl.computeAction("f1", obs, fallbackFn);
    assert.equal(out.action.source, "policy");
    totalMs += out.action.latencyMs;
  }
  const avgMs = totalMs / 100;
  assert.ok(avgMs < 1.0, `Expected <1ms avg inference, got ${avgMs.toFixed(3)}ms`);
  console.log(`      (100-step avg latency: ${avgMs.toFixed(4)} ms/step)`);
});

console.log(`\nALL PASSED (${passed} checks)`);
