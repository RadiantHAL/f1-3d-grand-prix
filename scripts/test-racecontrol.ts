import assert from "node:assert/strict";
import { RaceControlManager } from "../src/game/raceControl/RaceControlManager";
import {
  VSC_DEPLOY_GRACE_SECS,
  VSC_NEGATIVE_RECOVERY_SECS,
  VSC_PENALTY_COOLDOWN_SECS,
} from "../src/game/raceControl/VirtualSafetyCarManager";
import type { CarTelemetrySnapshot } from "../src/game/raceControl/types";

let passed = 0;
function ok(name: string, fn: () => void): void {
  fn();
  passed += 1;
  console.log(`ok  : ${name}`);
}

function makeCar(
  overrides: Partial<CarTelemetrySnapshot> & { index: number }
): CarTelemetrySnapshot {
  return {
    id: `car_${overrides.index}`,
    code: `C${overrides.index}`,
    isPlayer: overrides.index === 0,
    speed: 55,
    completedLaps: 4,
    lap: 5,
    totalProgress: 4.1,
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

ok("1. single yellow deployment (LOW severity) & 4s spin recovery window", () => {
  const rc = new RaceControlManager();
  const spinningCar = makeCar({ index: 1, spinning: true, lateralOffset: 0.5, totalProgress: 4.5 });
  // Immediately emits Single Yellow during 4s recovery window (never jumps to Double Yellow on tick 1)
  const res = rc.update(0.5, 10, 5000, [makeCar({ index: 0 }), spinningCar], dryWeather, 0, false);
  assert.equal(rc.phase, "YELLOW");
  assert.equal(rc.yellows.getSectorFlag(1), "YELLOW");
  assert.equal(res.notification.cssTone, "yellow");

  // Still spinning past 4.0s escalates to Double Waved Yellow
  for (let i = 0; i < 9; i++) {
    rc.update(0.5, 10.5 + i * 0.5, 5000, [makeCar({ index: 0 }), spinningCar], dryWeather, 0, false);
  }
  assert.equal(rc.yellows.getSectorFlag(1), "DOUBLE_YELLOW");
  assert.equal(rc.phase, "DOUBLE_YELLOW");
  assert.equal(rc.shouldInvalidateQualiLap(1), true);
  assert.equal(rc.isDrsAllowed(4.5, 4), false);
});

ok("2. double yellow slows AI & disables overtake + DRS", () => {
  const rc = new RaceControlManager();
  rc.triggerYellow(1, true, 6.0);
  const car = makeCar({ index: 1, totalProgress: 4.5 });
  rc.update(0.1, 10, 5000, [makeCar({ index: 0 }), car], dryWeather, 0, false);
  assert.equal(rc.phase, "DOUBLE_YELLOW");
  assert.equal(rc.isDrsAllowed(4.5, 4), false);
  assert.equal(rc.shouldInvalidateQualiLap(1), true);
  const ai = rc.getAIDirectiveForCar(car);
  assert.equal(ai.allowOvertake, false);
  assert.ok(ai.maxSpeedFactor < 0.7);
});

ok("3. VSC 4-phase state machine: 4s grace, positive delta, 5s recovery, 9s cooldown", () => {
  const rc = new RaceControlManager();
  assert.equal(rc.triggerVsc(30, 12), true);
  assert.equal(rc.phase, "VSC_DEPLOYING");

  // Phase 1: 4.0s grace period — speeding gives ZERO penalties
  for (let t = 0; t < VSC_DEPLOY_GRACE_SECS - 0.1; t += 0.5) {
    const r = rc.update(0.5, 10 + t, 5000, [makeCar({ index: 0, speed: 85 })], dryWeather, 0, false);
    assert.equal(r.vscPenaltySecs, 0, "Zero penalties during 4s VSC deploying grace");
  }

  // Advance into VSC_ACTIVE
  rc.update(0.6, 15, 5000, [makeCar({ index: 0, speed: 45 })], dryWeather, 0, false);
  assert.equal(rc.phase, "VSC_ACTIVE");

  // Legal pace (<= 52 m/s) keeps positive delta & ZERO penalties forever
  for (let i = 0; i < 6; i++) {
    const r = rc.update(0.5, 16 + i * 0.5, 5000, [makeCar({ index: 0, speed: 48 })], dryWeather, 0, false);
    assert.equal(r.vscPenaltySecs, 0, "Legal delta pace must NEVER trigger penalty");
    assert.ok(rc.vsc.playerDeltaSecs >= 0);
  }

  // Drive too fast (> 52 m/s) until delta turns negative
  let penalizedAt: number | null = null;
  let penaltyCount = 0;
  let negativeDuration = 0;
  for (let i = 0; i < 40; i++) {
    const r = rc.update(0.25, 20 + i * 0.25, 5000, [makeCar({ index: 0, speed: 95 })], dryWeather, 0, false);
    if (rc.vsc.playerDeltaSecs < 0) negativeDuration += 0.25;
    if (r.vscPenaltySecs > 0) {
      penaltyCount += 1;
      if (penalizedAt === null) penalizedAt = negativeDuration;
    }
  }
  assert.equal(penaltyCount, 1, "Cooldown must prevent repeated spam penalties");
  assert.ok(
    penalizedAt !== null && penalizedAt >= VSC_NEGATIVE_RECOVERY_SECS - 0.3,
    `Penalty must wait for ${VSC_NEGATIVE_RECOVERY_SECS}s recovery timer (fired after ${penalizedAt})`
  );
  assert.ok(rc.vsc.penaltyCooldown <= VSC_PENALTY_COOLDOWN_SECS);

  // Advance into VSC_ENDING -> GREEN_FLAG
  rc.update(1.0, 35, 5000, [makeCar({ index: 0, speed: 45 })], dryWeather, 0, false);
  assert.equal(rc.phase, "VSC_ENDING");
  rc.update(15.0, 50, 5000, [makeCar({ index: 0, speed: 45 })], dryWeather, 0, false);
  assert.equal(rc.phase, "GREEN");
  assert.equal(rc.vsc.playerDeltaSecs, 0);
  assert.equal(rc.isDrsAllowed(4.1, 4), true);
});

ok("4. Single severe collision deploys Safety Car, NEVER jumps straight to Red Flag", () => {
  const rc = new RaceControlManager();
  const cars = [
    makeCar({ index: 0, totalProgress: 4.2 }),
    makeCar({ index: 1, collidedRecently: true, collisionIntensity: 0.96, damageMax: 0.98, speed: 2 }),
  ];
  const res = rc.update(0.1, 12, 5000, cars, dryWeather, 0, false, 20, 4);
  assert.equal(rc.redFlag.active, false, "Single collision must never trigger Red Flag");
  assert.equal(rc.safetyCar.active, true);
  assert.equal(rc.phase, "SC_ACTIVE");
  assert.equal(res.notification.cssTone, "sc");
});

ok("5. Safety Car 4.5s grace, queue delta disable, wave-by & 1-lap post-SC DRS lock", () => {
  const rc = new RaceControlManager();
  assert.equal(rc.triggerSafetyCar(4.1, 20), true);
  const playerInQueue = makeCar({ index: 0, completedLaps: 4, totalProgress: 4.11 });
  const lappedCar = makeCar({ index: 1, completedLaps: 3, totalProgress: 3.9 });

  // Inside 4.5s grace period -> delta enforcement is OFF
  rc.update(1.0, 15, 5000, [playerInQueue, lappedCar], dryWeather, 0, false, 20, 4);
  assert.equal(rc.safetyCar.deltaEnforcementActive, false);

  // Advance past grace period while in SC queue -> delta enforcement stays OFF
  rc.update(5.0, 20, 5000, [playerInQueue, lappedCar], dryWeather, 0, false, 20, 4);
  assert.equal(rc.safetyCar.playerInQueue, true);
  assert.equal(rc.safetyCar.deltaEnforcementActive, false);

  // Advance to SC_IN_THIS_LAP -> lapped car waved past
  const r1 = rc.update(6.5, 26.5, 5000, [playerInQueue, lappedCar], dryWeather, 0, false, 20, 4);
  assert.equal(rc.phase, "SC_IN_THIS_LAP");
  assert.deepEqual(r1.waveByIndices, [1]);

  // Recall SC -> DRS locked until 1 full racing lap completed (lap 5)
  rc.update(8.0, 34.5, 5000, [playerInQueue, lappedCar], dryWeather, 0, false, 20, 4);
  assert.equal(rc.safetyCar.active, false);
  assert.equal(rc.phase, "RESTART");
  assert.equal(rc.isDrsAllowed(4.2, 4), false, "DRS locked immediately after SC restart");
  assert.equal(rc.isDrsAllowed(5.1, 5), true, "DRS re-enabled after 1 full racing lap");
});

ok("6. AI following behaviour & no-overtake directives", () => {
  const rc = new RaceControlManager();
  rc.triggerSafetyCar(4.0, 20);
  const car = makeCar({ index: 2 });
  const dir = rc.getAIDirectiveForCar(car);
  assert.equal(dir.allowOvertake, false);
  assert.equal(dir.holdPosition, true);
  assert.ok(dir.maxSpeedMs !== null && dir.maxSpeedMs <= 38);
});

ok("7. Red Flag strict safeguards: 3-lap cooldown, max 1/race, extreme rain & 3-car blockage", () => {
  const rc = new RaceControlManager();
  const severeWx = { weather: "wet" as const, rainIntensity: 0.98, standingWater: true };

  // Blocked during 3-lap start cooldown (leader on lap 1)
  rc.update(0.1, 15, 5000, [makeCar({ index: 0, completedLaps: 1 })], severeWx, 0, false, 20, 1);
  assert.equal(rc.redFlag.active, false, "No Red Flag during 3-lap start cooldown");

  // Short <10 lap race blocks weather Red Flag
  rc.reset();
  rc.update(0.1, 15, 5000, [makeCar({ index: 0, completedLaps: 4 })], severeWx, 0, false, 5, 4);
  assert.equal(rc.redFlag.active, false, "No weather Red Flag in <10 lap race");

  // Full race after lap 3 allows extreme-weather Red Flag (max 1 per race)
  rc.reset();
  rc.update(0.1, 15, 5000, [makeCar({ index: 0, completedLaps: 4 })], severeWx, 0, false, 20, 4);
  assert.equal(rc.phase, "RED_FLAG");
  assert.equal(rc.redFlag.redFlagsThisRace, 1);
  const frozen = rc.resumeFromRedFlag();
  assert.equal(frozen, 15);
  assert.equal(rc.restart.active, true);
  assert.equal(rc.restart.style, "rolling", "Heavy wet Red Flag restarts rolling behind SC");

  // Second Red Flag in same race is blocked by cap
  assert.equal(
    rc.triggerRedFlag(60, "Second crash", 18, { totalLaps: 20, leaderCompletedLaps: 8 }),
    false,
    "Max 1 Red Flag per race"
  );

  // 3+ wrecked cars blocking >70% width for >6s triggers Red Flag even in short race
  rc.reset();
  const wrecks = [
    makeCar({ index: 0, completedLaps: 4, totalProgress: 4.1 }),
    makeCar({ index: 1, completedLaps: 4, totalProgress: 4.5, speed: 1, damageMax: 0.95, lateralOffset: -2.0 }),
    makeCar({ index: 2, completedLaps: 4, totalProgress: 4.5, speed: 1, damageMax: 0.95, lateralOffset: 0.0 }),
    makeCar({ index: 3, completedLaps: 4, totalProgress: 4.5, speed: 1, damageMax: 0.95, lateralOffset: 2.0 }),
  ];
  for (let i = 0; i < 6; i++) {
    rc.update(0.5, 20 + i * 0.5, 5000, wrecks, dryWeather, 0, false, 5, 4);
  }
  assert.equal(rc.redFlag.active, false, "Must wait >6s blockage before Red Flag");
  for (let i = 0; i < 8; i++) {
    rc.update(0.5, 23 + i * 0.5, 5000, wrecks, dryWeather, 0, false, 5, 4);
  }
  assert.equal(rc.redFlag.active, true, "3+ wrecks blocking >70% for >6s triggers Red Flag");
});

ok("8. PenaltyManager: racing incident, 3-warning B&W -> 5s, dedup, DT & Stop-Go 3-lap window", () => {
  const rc = new RaceControlManager();
  const pm = rc.penalties;

  // Light rub = racing incident (no penalty)
  const rub = pm.evaluateCollision(0, "VER", 4.0, 10, 2);
  assert.equal(rub.racingIncident, true);
  assert.equal(rub.penalty, null);

  // Track limits: 1, 2 warn -> 3 B&W flag -> 4th = 5s penalty
  const w1 = pm.recordTrackLimitBreach(0, "VER", 20, 2);
  assert.equal(w1.blackWhiteFlag, false);
  assert.equal(w1.penalty, null);
  const w2 = pm.recordTrackLimitBreach(0, "VER", 25, 2);
  assert.equal(w2.blackWhiteFlag, false);
  const w3 = pm.recordTrackLimitBreach(0, "VER", 30, 3);
  assert.equal(w3.blackWhiteFlag, true);
  assert.equal(w3.penalty, null);
  const w4 = pm.recordTrackLimitBreach(0, "VER", 35, 3);
  assert.equal(w4.penalty?.kind, "TIME_5S");
  assert.equal(pm.getUnservedTimePenaltySeconds(0), 5);

  // Deduplication prevents stacking same penalty within cooldown
  const dup = pm.issuePenalty(0, "VER", "TIME_5S", "Track limits", 36, 3);
  assert.equal(dup, null);

  // Serving time penalty in pit box clears unserved seconds
  const served = pm.markPitPenaltyServed(0, false);
  assert.equal(served.served.length, 1);
  assert.equal(pm.getUnservedTimePenaltySeconds(0), 0);

  // Drive-through: 3-lap window, cannot serve under SC/VSC
  const dt = pm.issuePenalty(1, "HAM", "DRIVE_THROUGH", "Unsafe release", 40, 4);
  assert.equal(dt?.lapsRemaining, 3);
  assert.equal(pm.markDriveThroughServed(1, true).served, false);
  assert.equal(pm.onLapCompleted(1, true).disqualified, false); // paused under SC/VSC
  assert.equal(dt?.lapsRemaining, 3);
  assert.equal(pm.markDriveThroughServed(1, false).served, true);

  // Stop-and-Go 10s expires to DSQ after 3 green laps if unserved
  pm.issuePenalty(2, "LEC", "STOP_AND_GO_10S", "Severe incident", 50, 5);
  assert.equal(pm.onLapCompleted(2, false).disqualified, false);
  assert.equal(pm.onLapCompleted(2, false).disqualified, false);
  assert.equal(pm.onLapCompleted(2, false).disqualified, true);
});

ok("9. Blue flag detection & ignore penalty", () => {
  const rc = new RaceControlManager();
  const cars = [
    makeCar({ index: 0, completedLaps: 2, totalProgress: 2.12 }),
    makeCar({ index: 1, completedLaps: 3, totalProgress: 3.1 }),
  ];
  const r1 = rc.update(0.5, 40, 5000, cars, dryWeather, 0, false);
  assert.equal(rc.blueFlags.activeCarIndices.has(0), true);
  assert.equal(r1.notification.cssTone, "blue");
  const r2 = rc.update(10.5, 51, 5000, cars, dryWeather, 0, false);
  assert.equal(r2.blueFlagPenalties.length, 1);
  assert.equal(r2.blueFlagPenalties[0].seconds, 5);
});

ok("10. Race restart countdown returns to GREEN", () => {
  const rc = new RaceControlManager();
  rc.restart.begin("rolling", 2.0);
  rc.update(0.5, 60, 5000, [makeCar({ index: 0 })], dryWeather, 0, false);
  assert.equal(rc.phase, "RESTART");
  rc.update(2.0, 62, 5000, [makeCar({ index: 0 })], dryWeather, 0, false);
  assert.equal(rc.phase, "GREEN");
});

ok("11. Multiplayer sync rejects stale packets & handles late join", () => {
  const host = new RaceControlManager();
  const client = new RaceControlManager();
  host.triggerSafetyCar(4.5, 25);
  host.update(0.1, 10, 5000, [makeCar({ index: 0 })], dryWeather, 0, false);
  const snapV2 = host.getSnapshot(10);
  assert.equal(client.applyRemoteSnapshot(snapV2), true);
  assert.equal(client.phase, "SC_ACTIVE");
  const stale = { ...snapV2, version: snapV2.version - 1, phase: "GREEN" as const };
  assert.equal(client.applyRemoteSnapshot(stale), false);
  assert.equal(client.phase, "SC_ACTIVE");
  const late = new RaceControlManager();
  assert.equal(late.applyRemoteSnapshot(snapV2, true), true);
  assert.equal(late.safetyCar.active, true);
});

ok("12. Incident recovery auto-clears sector yellow back to GREEN", () => {
  const rc = new RaceControlManager();
  rc.triggerYellow(2, false, 4.0);
  assert.equal(rc.yellows.getSectorFlag(2), "YELLOW");
  rc.update(4.5, 20, 5000, [makeCar({ index: 0 })], dryWeather, 0, false);
  assert.equal(rc.yellows.getSectorFlag(2), "GREEN");
  assert.equal(rc.phase, "GREEN");
});

ok("13. Conflicting safety events respect priority (RED > SC > VSC)", () => {
  const rc = new RaceControlManager();
  assert.equal(rc.triggerVsc(28), true);
  assert.equal(rc.triggerSafetyCar(4.0, 25), true);
  assert.equal(rc.vsc.active, false);
  assert.equal(rc.triggerVsc(28), false);
  assert.equal(rc.triggerRedFlag(30, "Multi-car crash", 18, { force: true }), true);
  assert.equal(rc.safetyCar.active, false);
  assert.equal(rc.triggerSafetyCar(4.0, 25), false);
});

ok("14. Category rules differ across F1, GT, Rally, NASCAR", () => {
  const rc = new RaceControlManager();
  rc.setCategory("rally");
  assert.equal(rc.triggerVsc(28), false);
  assert.equal(rc.triggerSafetyCar(4.0, 25), false);
  assert.equal(rc.triggerRedFlag(10, "Blocked stage", 18, { force: true }), true);

  rc.reset();
  rc.setCategory("nascar");
  assert.equal(rc.triggerVsc(28), false);
  assert.equal(rc.triggerSafetyCar(4.0, 25), true);
});

ok("15. AI FCY/VSC/SC speed cap clamps from actual speed (not 999) in ~2-3s", () => {
  // Mirrors the exact Car.aiControls rcSpeedCapSmooth logic
  let rcSpeedCapSmooth = 999;
  let speed = 75;
  const rawRcCap = 35;
  const rampRate = 16.0 / 60;
  for (let tick = 0; tick < 180; tick++) { // 3.0s at 60Hz
    rcSpeedCapSmooth = Math.min(rcSpeedCapSmooth, Math.max(speed + 1.5, rawRcCap));
    rcSpeedCapSmooth =
      rcSpeedCapSmooth > rawRcCap
        ? Math.max(rawRcCap, rcSpeedCapSmooth - rampRate)
        : Math.min(rawRcCap, rcSpeedCapSmooth + rampRate * 0.8);
    speed = Math.min(speed, rcSpeedCapSmooth);
  }
  assert.ok(rcSpeedCapSmooth <= 35.1, `Expected <= 35.1 m/s after 3s, got ${rcSpeedCapSmooth.toFixed(2)}`);
  assert.ok(speed <= 35.1, `Expected AI speed <= 35.1 m/s after 3s, got ${speed.toFixed(2)}`);
});

console.log(`\nALL PASSED (${passed} checks)`);
