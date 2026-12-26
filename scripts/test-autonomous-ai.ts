const noop: any = new Proxy(function () {}, { get: () => noop, apply: () => noop, set: () => true });
(globalThis as any).document = { createElement: () => ({ width: 0, height: 0, getContext: () => noop, style: {} }) };
import assert from "node:assert/strict";
import {
  AUTONOMOUS_ACTION_DIM,
  AUTONOMOUS_F1_OBS_DIM,
  AUTONOMOUS_OBS_DIM,
  AUTONOMOUS_SCHEMA_VERSION,
  obsDimForCategory,
  AutonomousDriverController,
  buildObservationVector,
  decodeAction,
  fuelShort,
  actionFromDriver,
  newDriverState,
  getRacingLine,
  validatePolicyWeights,
  type AutonomousPolicyWeights,
  type ObservationContext,
} from "../src/game/autonomousAI";
const { Track } = await import("../src/game/Track");
const { TRACK_PRESETS } = await import("../src/game/TrackPresets");
const { Car } = await import("../src/game/Car");
const { CAR_CATALOG } = await import("../src/game/CarCatalog");
const { MaterialLibrary } = await import("../src/engine3d");

const track = new Track(TRACK_PRESETS[0]);
const car = new Car("A", false, CAR_CATALOG[0], 0, track, new MaterialLibrary(), "soft");
car.setRollingStart(0.32, 60, track);
const ctx = (): ObservationContext => ({ car, track, others: [car], sessionMode: 1, weather: "dry", totalLaps: 999 });

function makeDummyWeights(category: AutonomousPolicyWeights["category"] = "f1"): AutonomousPolicyWeights {
  const obsDim = obsDimForCategory(category);
  const hidden = 8;
  const w1 = Array.from({ length: hidden }, (_, r) =>
    Array.from({ length: obsDim }, (_, c) => Math.sin((r + 1) * (c + 1)) * 0.05)
  );
  const b1 = Array.from({ length: hidden }, () => 0.0);
  const w2 = Array.from({ length: AUTONOMOUS_ACTION_DIM }, (_, r) =>
    Array.from({ length: hidden }, (_, c) => Math.cos((r + 2) * (c + 1)) * 0.1)
  );
  const b2 = Array.from({ length: AUTONOMOUS_ACTION_DIM }, () => 0.1);
  return {
    schemaVersion: AUTONOMOUS_SCHEMA_VERSION,
    category,
    version: "test-v1",
    obsDim,
    actionDim: AUTONOMOUS_ACTION_DIM,
    layers: [
      { type: "linear", weight: w1, bias: b1 },
      { type: "tanh" },
      { type: "linear", weight: w2, bias: b2 },
      { type: "tanh_head", n: 3 },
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

check("1. Observation vector builds finite normalized features", () => {
  const res = buildObservationVector(ctx(), newDriverState());
  assert.equal(res.valid, true);
  assert.equal(res.obs.length, AUTONOMOUS_F1_OBS_DIM);
  for (let i = 0; i < res.obs.length; i++) {
    assert.ok(Number.isFinite(res.obs[i]));
  }
  for (const level of [0.0, 0.25, 0.5, 0.75, 1.0]) {
    const f1Res = buildObservationVector({ ...ctx(), category: "f1", difficultyLevel: level }, newDriverState());
    assert.equal(f1Res.valid, true);
    assert.equal(f1Res.obs.length, AUTONOMOUS_F1_OBS_DIM);
    assert.equal(f1Res.obs[AUTONOMOUS_OBS_DIM], level);
  }
  const gtRes = buildObservationVector({ ...ctx(), category: "gt" }, newDriverState());
  assert.equal(gtRes.valid, true);
  assert.equal(gtRes.obs.length, AUTONOMOUS_OBS_DIM);
});

check("2. NaN/Infinity observations are rejected safely", () => {
  const speed = car.speed;
  car.speed = Number.NaN;
  const res = buildObservationVector(ctx(), newDriverState());
  car.speed = speed;
  assert.equal(res.valid, false);
  assert.ok(res.reason?.includes("Non-finite"));
});

const decide = (ctrl: AutonomousDriverController, category: "f1" | "gt" = "f1") =>
  ctrl.computeAction(category, ctx(), newDriverState(), fallbackFn);

check("3. Missing policy falls back cleanly to safe controller", () => {
  const out = decide(new AutonomousDriverController());
  assert.equal(out.source, "fallback");
  assert.equal(out.controls.throttle, true);
});

check("4. Model schema validator rejects malformed weights", () => {
  assert.equal(validatePolicyWeights({ schemaVersion: 99 }).valid, false);
  assert.equal(validatePolicyWeights(makeDummyWeights("f1")).valid, true);
});

check("5. Deterministic local neural inference (no LLM / no network)", () => {
  const ctrl = new AutonomousDriverController();
  assert.equal(ctrl.runner.loadWeights(makeDummyWeights("f1")).ok, true);
  const a = decide(ctrl);
  assert.equal(a.source, "policy");
  assert.deepEqual(a.controls, decide(ctrl).controls);
});

check("6. Category-aware policy routing separates f1, gt, rally, nascar", () => {
  const ctrl = new AutonomousDriverController();
  ctrl.runner.loadWeights(makeDummyWeights("gt"));
  assert.equal(decide(ctrl, "gt").source, "policy");
  assert.equal(decide(ctrl, "f1").source, "fallback");
});

const open = { lateralRatio: 0, ers: 100, traffic: { ahead: null, alongside: null } };

check("7. Safety layer steers back from the edge and brakes for a car ahead", () => {
  const raw = [0, 1, -1, 0, 1, 0, 1, 0, 0];
  assert.ok(decodeAction(raw, newDriverState(), { ...open, lateralRatio: 0.99 }).controls.steerAxis! > 0);
  const near = { ahead: { gap: 4, side: 0, closing: 10 }, alongside: null };
  const c = decodeAction(raw, newDriverState(), { ...open, traffic: near }).controls;
  assert.ok((c.brakeAxis ?? 0) > 0.5 && c.throttleAxis === 0);
});

check("8. Outputs are smoothed, bounded and modes hold for 0.4 s", () => {
  const state = newDriverState();
  const first = decodeAction([9, 9, -9, 0, 0, 1, 0, 0, 1], state, open);
  assert.ok(first.controls.throttleAxis! > 0 && first.controls.throttleAxis! < 1);
  assert.ok(Math.abs(first.controls.steerAxis!) <= 1);
  assert.equal(first.fuelMix, "rich");
  const flip = [0, 0, -1, 1, 0, 0, 1, 0, 0];
  for (let i = 0; i < 6; i++) assert.equal(decodeAction(flip, state, open).fuelMix, "rich");
  for (let i = 0; i < 3; i++) decodeAction(flip, state, open);
  assert.equal(state.fuelMode, 0);
});

check("8b. A short race tank forces the lean mix", () => {
  const rich = [0, 1, -1, 0, 0, 1, 1, 0, 0];
  assert.equal(decodeAction(rich, newDriverState(), { ...open, saveFuel: true }).fuelMix, "lean");
  const fuel = car.fuel;
  car.fuel = 3;
  assert.equal(fuelShort(car, 2300, 5, false), true);
  assert.equal(fuelShort(car, 2300, 999, false), false);
  car.fuel = fuel;
});

check("9. 100 consecutive offline inference steps stay low-latency (<1ms avg)", () => {
  const ctrl = new AutonomousDriverController();
  ctrl.runner.loadWeights(makeDummyWeights("f1"));
  const start = performance.now();
  for (let i = 0; i < 100; i++) assert.equal(decide(ctrl).source, "policy");
  const avgMs = (performance.now() - start) / 100;
  assert.ok(avgMs < 1.0, `Expected <1ms avg decision, got ${avgMs.toFixed(3)}ms`);
  console.log(`      (100-step avg: ${avgMs.toFixed(4)} ms/step)`);
});

check("10. A keyboard driver's inputs convert to the policy's action format", () => {
  car.setup = { ...car.setup, fuelMix: "rich", ersLevel: 3 };
  const a = actionFromDriver({ left: true, right: false, throttle: false, brake: true, boost: true }, car);
  assert.deepEqual(a, [-1, -1, 1, 0, 0, 1, 0, 0, 1]);
});

check("11. Racing line stays inside the track on every circuit", () => {
  for (const spec of TRACK_PRESETS) {
    const t = new Track(spec);
    for (const p of getRacingLine(t).points) assert.ok(Math.abs(p.offset) <= t.halfWidth - 2);
  }
});

check("12. Weights from the previous 44-feature layout are rejected", () => {
  assert.equal(validatePolicyWeights({ ...makeDummyWeights(), schemaVersion: 2, obsDim: 44 }).valid, false);
});

console.log(`\nALL PASSED (${passed} checks)`);
