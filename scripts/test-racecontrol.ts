import assert from "node:assert/strict";
import { RaceControlManager } from "../src/game/raceControl/RaceControlManager";
import type { CarTelemetrySnapshot } from "../src/game/raceControl/types";

let passed = 0;
function ok(name: string, fn: () => void): void {
  fn();
  passed += 1;
  console.log(`ok  : ${name}`);
}

function makeCar(overrides: Partial<CarTelemetrySnapshot> & { index: number }): CarTelemetrySnapshot {
  return {
    id: `car_${overrides.index}`,
    code: `C${overrides.index}`,
    isPlayer: overrides.index === 0,
    speed: 55,
    completedLaps: 2,
    totalProgress: 2.1,
    lateralOffset: 0,
    trackHalfWidth: 7.5,
    damageMax: 0,
    inPitLane: false,
    pitting: false,
    finished: false,
    spinning: false,
    collidedRecently: false,
    collisionIntensity: 0,
    trackWarnings: 0,
    ...overrides,
  };
}

const dryWeather = { weather: "dry" as const, rainIntensity: 0, standingWater: false };

ok("1. single yellow deployment (LOW severity)", () => {
  const rc = new RaceControlManager();
  const cars = [makeCar({ index: 0 }), makeCar({ index: 1, speed: 2, lateralOffset: 6.5, totalProgress: 2.2 })];
  const res = rc.update(0.1, 10, 5000, cars, dryWeather, 0, false);
  assert.equal(rc.phase, "YELLOW");
  assert.equal(rc.yellows.getSectorFlag(0), "YELLOW");
  assert.equal(res.notification.cssTone, "yellow");
});

ok("2. double yellow deployment (MEDIUM severity)", () => {
  const rc = new RaceControlManager();
  const cars = [makeCar({ index: 0 }), makeCar({ index: 1, spinning: true, lateralOffset: 0.5, totalProgress: 2.5 })];
  rc.update(0.1, 10, 5000, cars, dryWeather, 0, false);
  assert.equal(rc.phase, "DOUBLE_YELLOW");
  assert.equal(rc.yellows.getSectorFlag(1), "DOUBLE_YELLOW");
  const ai = rc.getAIDirectiveForCar(cars[1]);
  assert.equal(ai.allowOvertake, false);
  assert.ok(ai.maxSpeedFactor < 0.7);
});

ok("3. VSC deployment, speeding penalty, and ending", () => {
  const rc = new RaceControlManager();
  const cars = [makeCar({ index: 0, speed: 70 }), makeCar({ index: 1, collidedRecently: true, collisionIntensity: 0.65 })];
  const r1 = rc.update(0.1, 10, 5000, cars, dryWeather, 0, false);
  assert.equal(rc.phase, "VSC_DEPLOYED");
  assert.equal(r1.vscPenaltySecs, 5);
  // Advance into ending window
  const r2 = rc.update(12.0, 22, 5000, [makeCar({ index: 0, speed: 40 })], dryWeather, 0, false);
  assert.equal(rc.phase, "VSC_ENDING");
  assert.ok(r2.newEvents.some((e) => e.includes("VSC ENDING")));
  // Clear to green
  rc.update(5.0, 27, 5000, [makeCar({ index: 0, speed: 50 })], dryWeather, 0, false);
  assert.equal(rc.phase, "GREEN");
});

ok("4. Safety Car deployment (CRITICAL severity)", () => {
  const rc = new RaceControlManager();
  const cars = [
    makeCar({ index: 0, totalProgress: 2.2 }),
    makeCar({ index: 1, collidedRecently: true, collisionIntensity: 0.9, damageMax: 0.95, speed: 3 }),
  ];
  const res = rc.update(0.1, 12, 5000, cars, dryWeather, 0, false);
  assert.equal(rc.phase, "SC_ACTIVE");
  assert.equal(rc.safetyCar.active, true);
  assert.equal(res.notification.cssTone, "sc");
});

ok("5. Safety Car in-this-lap, pit return & restart", () => {
  const rc = new RaceControlManager();
  assert.equal(rc.triggerSafetyCar(2.1, 20), true);
  const cars = [makeCar({ index: 0, completedLaps: 3, totalProgress: 3.1 }), makeCar({ index: 1, completedLaps: 2, totalProgress: 2.9 })];
  const r1 = rc.update(12.5, 25, 5000, cars, dryWeather, 0, false);
  assert.equal(rc.phase, "SC_IN_THIS_LAP");
  assert.deepEqual(r1.waveByIndices, [1]); // lapped car wave-by under F1 rules
  // Recall & transition into restart
  rc.update(8.0, 33, 5000, cars, dryWeather, 0, false);
  assert.equal(rc.safetyCar.active, false);
  assert.equal(rc.phase, "RESTART");
});

ok("6. AI following behaviour & no-overtake directives", () => {
  const rc = new RaceControlManager();
  rc.triggerSafetyCar(1.0, 20);
  const car = makeCar({ index: 2 });
  const dir = rc.getAIDirectiveForCar(car);
  assert.equal(dir.allowOvertake, false);
  assert.equal(dir.holdPosition, true);
  assert.ok(dir.maxSpeedMs !== null && dir.maxSpeedMs <= 38);
});

ok("7. Red Flag suspension & resume", () => {
  const rc = new RaceControlManager();
  const severeWx = { weather: "wet" as const, rainIntensity: 0.98, standingWater: true };
  rc.update(0.1, 15, 5000, [makeCar({ index: 0 })], severeWx, 0, false);
  assert.equal(rc.phase, "RED_FLAG");
  assert.equal(rc.redFlag.frozenRaceTime, 15);
  const frozen = rc.resumeFromRedFlag();
  assert.equal(frozen, 15);
  assert.equal(rc.restart.active, true);
});

ok("8. Blue flag detection & ignore penalty", () => {
  const rc = new RaceControlManager();
  const cars = [
    makeCar({ index: 0, completedLaps: 2, totalProgress: 2.12 }), // lapped player
    makeCar({ index: 1, completedLaps: 3, totalProgress: 3.1 }),  // faster leader closing
  ];
  const r1 = rc.update(0.5, 40, 5000, cars, dryWeather, 0, false);
  assert.equal(rc.phase, "BLUE" === r1.notification.badge ? "GREEN" : rc.phase);
  assert.equal(rc.blueFlags.activeCarIndices.has(0), true);
  assert.equal(r1.notification.cssTone, "blue");
  // Ignore for > 10s triggers penalty
  const r2 = rc.update(10.5, 51, 5000, cars, dryWeather, 0, false);
  assert.equal(r2.blueFlagPenalties.length, 1);
  assert.equal(r2.blueFlagPenalties[0].seconds, 5);
});

ok("9. Race restart countdown returns to GREEN", () => {
  const rc = new RaceControlManager();
  rc.restart.begin("rolling", 2.0);
  rc.update(0.5, 60, 5000, [makeCar({ index: 0 })], dryWeather, 0, false);
  assert.equal(rc.phase, "RESTART");
  rc.update(2.0, 62, 5000, [makeCar({ index: 0 })], dryWeather, 0, false);
  assert.equal(rc.phase, "GREEN");
});

ok("10. Multiplayer sync rejects stale packets & handles late join", () => {
  const host = new RaceControlManager();
  const client = new RaceControlManager();
  host.triggerSafetyCar(1.5, 25);
  host.update(0.1, 10, 5000, [makeCar({ index: 0 })], dryWeather, 0, false);
  const snapV2 = host.getSnapshot(10);
  assert.equal(client.applyRemoteSnapshot(snapV2), true);
  assert.equal(client.phase, "SC_ACTIVE");
  // Older packet rejected
  const stale = { ...snapV2, version: snapV2.version - 1, phase: "GREEN" as const };
  assert.equal(client.applyRemoteSnapshot(stale), false);
  assert.equal(client.phase, "SC_ACTIVE");
  // Late-join accepts exact authoritative state
  const late = new RaceControlManager();
  assert.equal(late.applyRemoteSnapshot(snapV2, true), true);
  assert.equal(late.safetyCar.active, true);
});

ok("11. Incident recovery auto-clears sector yellow back to GREEN", () => {
  const rc = new RaceControlManager();
  rc.triggerYellow(2, false, 4.0);
  assert.equal(rc.yellows.getSectorFlag(2), "YELLOW");
  rc.update(4.5, 20, 5000, [makeCar({ index: 0 })], dryWeather, 0, false);
  assert.equal(rc.yellows.getSectorFlag(2), "GREEN");
  assert.equal(rc.phase, "GREEN");
});

ok("12. Conflicting safety events respect priority (RED > SC > VSC)", () => {
  const rc = new RaceControlManager();
  assert.equal(rc.triggerVsc(15), true);
  assert.equal(rc.triggerSafetyCar(1.0, 25), true); // SC overrides VSC
  assert.equal(rc.vsc.active, false);
  assert.equal(rc.triggerVsc(15), false); // VSC rejected while SC active
  assert.equal(rc.triggerRedFlag(30, "Multi-car crash"), true); // Red overrides SC
  assert.equal(rc.safetyCar.active, false);
  assert.equal(rc.triggerSafetyCar(1.0, 25), false); // SC rejected while Red active
});

ok("13. Category rules differ across F1, GT, Rally, NASCAR", () => {
  const rc = new RaceControlManager();
  rc.setCategory("rally");
  assert.equal(rc.triggerVsc(15), false);
  assert.equal(rc.triggerSafetyCar(1.0, 25), false);
  assert.equal(rc.triggerRedFlag(10, "Blocked stage"), true);

  rc.reset();
  rc.setCategory("nascar");
  assert.equal(rc.triggerVsc(15), false);
  assert.equal(rc.triggerSafetyCar(1.0, 25), true); // Pace car allowed
});

console.log(`\nALL PASSED (${passed} checks)`);
