import assert from "node:assert/strict";
import {
  ALLOWED_TRANSITIONS,
  DynamicWeatherEngine,
  computeTyreWeatherPhysics,
  getCircuitWeatherProfile,
} from "../src/game/weather";

let passed = 0;
function check(name: string, fn: () => void): void {
  fn();
  passed += 1;
  console.log(`ok  : ${name}`);
}

check("1. Deterministic seeded random weather matches across identical seeds", () => {
  const a = new DynamicWeatherEngine("silver_moor", { mode: "RANDOM", seed: 12345 });
  const b = new DynamicWeatherEngine("silver_moor", { mode: "RANDOM", seed: 12345 });
  for (let i = 0; i < 60; i++) {
    a.update(5);
    b.update(5);
  }
  assert.equal(a.getState().condition, b.getState().condition);
  assert.equal(a.getState().trackWetness.toFixed(4), b.getState().trackWetness.toFixed(4));
});

check("2. Circuit-specific probability profiles (Bahrain drier than Silverstone/Spa)", () => {
  const bahrain = getCircuitWeatherProfile("bahrain");
  const silver = getCircuitWeatherProfile("silver_moor");
  const spa = getCircuitWeatherProfile("spa_francorchamps");
  assert.ok(bahrain.probs.sunny > silver.probs.sunny * 3);
  assert.ok(spa.probs.heavy_rain > bahrain.probs.heavy_rain);
});

check("3. Markov transition rules disallow abrupt sunny -> thunderstorm jumps", () => {
  assert.ok(!ALLOWED_TRANSITIONS.sunny.includes("thunderstorm"));
  assert.ok(!ALLOWED_TRANSITIONS.sunny.includes("heavy_rain"));
});

check("4. Session continuity carries over wetness vs independent resets", () => {
  const cont = new DynamicWeatherEngine("spa_francorchamps", {
    mode: "FIXED",
    fixedCondition: "heavy_rain",
    sessionBehavior: "weekend_continuity",
  });
  for (let i = 0; i < 20; i++) cont.update(5);
  const wetBefore = cont.getState().trackWetness;
  assert.ok(wetBefore > 0.5);

  cont.configure({ fixedCondition: "sunny" });
  const after = cont.startSession("spa_francorchamps");
  assert.ok(after.trackWetness > 0.4, "Expected weekend continuity to carry wetness");

  const indep = new DynamicWeatherEngine("spa_francorchamps", {
    mode: "FIXED",
    fixedCondition: "sunny",
    sessionBehavior: "independent",
  });
  assert.equal(indep.getState().trackWetness, 0);
});

check("5. Track wetness accumulates per sector under rain", () => {
  const e = new DynamicWeatherEngine("spa_francorchamps", {
    mode: "FIXED",
    fixedCondition: "heavy_rain",
  });
  const startW = e.getState().sectors[1].wetness;
  for (let i = 0; i < 20; i++) e.update(5);
  assert.ok(e.getState().sectors[1].wetness > startW);
  assert.ok(e.getState().sectors[1].standingWater > 0);
});

check("6. Track and racing line dry cleanly once rain stops", () => {
  const e = new DynamicWeatherEngine("monza_park", {
    mode: "FIXED",
    fixedCondition: "heavy_rain",
  });
  for (let i = 0; i < 15; i++) e.update(5);
  const wetPeak = e.getState().trackWetness;
  e.configure({ fixedCondition: "sunny" });
  for (let i = 0; i < 40; i++) e.update(5, 22);
  assert.ok(e.getState().trackWetness < wetPeak);
  assert.ok(e.getState().sectors[0].racingLineDryness > 0.1);
});

check("7. Tyre grip physics adapt across soft/medium/hard/inter/wet", () => {
  const e = new DynamicWeatherEngine("silver_moor", {
    mode: "FIXED",
    fixedCondition: "heavy_rain",
  });
  for (let i = 0; i < 20; i++) e.update(5);
  const slick = computeTyreWeatherPhysics("soft", e.getState(), 0);
  const inter = computeTyreWeatherPhysics("inter", e.getState(), 0);
  const wet = computeTyreWeatherPhysics("wet", e.getState(), 0);
  assert.ok(wet.gripMult > inter.gripMult);
  assert.ok(inter.gripMult > slick.gripMult);
  assert.ok(slick.brakingDistMult > wet.brakingDistMult);
});

check("8. Aquaplaning risk increases in standing water on slicks", () => {
  const e = new DynamicWeatherEngine("inter_hills", {
    mode: "FIXED",
    fixedCondition: "thunderstorm",
  });
  for (let i = 0; i < 25; i++) e.update(5);
  const slick = computeTyreWeatherPhysics("soft", e.getState(), 1);
  const wet = computeTyreWeatherPhysics("wet", e.getState(), 1);
  assert.ok(slick.aquaplaningRisk > wet.aquaplaningRisk);
});

check("9. Multiplayer weather serialization & server apply matches exactly", () => {
  const host = new DynamicWeatherEngine("monte_azur", { mode: "RANDOM", seed: 777 });
  const guest = new DynamicWeatherEngine("monte_azur", { mode: "RANDOM", seed: 999 });
  for (let i = 0; i < 30; i++) host.update(4);
  guest.applyServerState(host.serializeState());
  assert.equal(guest.getState().condition, host.getState().condition);
  assert.equal(guest.getState().trackWetness, host.getState().trackWetness);
  assert.equal(guest.getState().windDirectionDeg, host.getState().windDirectionDeg);
});

check("10. Long 50-minute simulation stays finite and generates 5m/10m/15m forecast", () => {
  const e = new DynamicWeatherEngine("sakura_alps", { mode: "RANDOM", seed: 2026 });
  for (let i = 0; i < 600; i++) {
    e.update(5, 18);
  }
  const st = e.getState();
  assert.ok(Number.isFinite(st.trackTempC));
  assert.ok(Number.isFinite(st.airTempC));
  assert.ok(Number.isFinite(st.windSpeedKmh));
  assert.ok(st.trackWetness >= 0 && st.trackWetness <= 1);
  assert.equal(st.forecast.length, 3);
  assert.deepEqual(
    st.forecast.map((f) => f.horizonMins),
    [5, 10, 15]
  );
});

console.log(`\nALL PASSED (${passed} checks)`);
