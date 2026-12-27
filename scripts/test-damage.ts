import assert from "node:assert/strict";
import {
  MAX_DROOP_RAD_MEDIUM,
  MAX_DROOP_RAD_REALISTIC,
  VehicleDamageState,
} from "../src/game/DamageSystem";

let passed = 0;
function ok(name: string, fn: () => void): void {
  fn();
  passed += 1;
  console.log(`ok  : ${name}`);
}

ok("1. OFF mode prevents all damage, droop, detachment, and DNFs", () => {
  for (const cls of ["f1", "gt", "endurance", "rally"] as const) {
    const ds = new VehicleDamageState(cls);
    const r = ds.applyImpact("front", 1.0, "off");
    assert.equal(r.applied, false);
    assert.equal(r.terminalDnf, false);
    assert.equal(r.detachedParts.length, 0);
    assert.equal(ds.parts.frontAero.damage, 0);
    assert.equal(ds.parts.frontAero.stage, "intact");
    assert.equal(ds.parts.frontAero.droopRad, 0);
  }
});

ok("2. MEDIUM mode clamps droop <= 7°, softens impact, blocks crash DNF", () => {
  const ds = new VehicleDamageState("f1");
  ds.applyImpact("front", 0.9, "medium");
  assert.equal(ds.parts.frontAero.stage, "cracked");
  assert.ok(ds.parts.frontAero.droopRad > 0);
  assert.ok(ds.parts.frontAero.droopRad <= MAX_DROOP_RAD_MEDIUM + 1e-6);

  // Repeated massive impacts never cause crash DNF in MEDIUM mode
  for (let i = 0; i < 6; i++) {
    const res = ds.applyImpact("front", 1.0, "medium");
    assert.equal(res.terminalDnf, false);
  }
  assert.ok(ds.parts.suspension.damage <= 0.82);
  assert.equal(ds.steeringPull, 0);
});

ok("3. REALISTIC mode runs intact -> cracked (<=10°) -> detached, DRS lock & DNF", () => {
  const ds = new VehicleDamageState("f1");
  // Stage 1 -> Stage 2 (cracked)
  ds.applyImpact("front", 0.45, "realistic");
  assert.equal(ds.parts.frontAero.stage, "cracked");
  assert.ok(ds.parts.frontAero.droopRad <= MAX_DROOP_RAD_REALISTIC + 1e-6);

  // Stage 2 -> Stage 3 (detached)
  const r2 = ds.applyImpact("front", 0.45, "realistic");
  assert.equal(ds.parts.frontAero.stage, "detached");
  assert.ok(r2.detachedParts.includes("frontAero"));

  // Rear wing crack disables DRS
  ds.applyImpact("rear", 0.40, "realistic");
  assert.equal(ds.isDrsDisabled(), true);

  // Severe repeated impact triggers terminal DNF in REALISTIC mode
  let dnf = false;
  for (let i = 0; i < 4; i++) {
    if (ds.applyImpact("front", 1.0, "realistic").terminalDnf) dnf = true;
  }
  assert.equal(dnf, true);
  assert.ok(Math.abs(ds.steeringPull) > 0);
});

ok("4. Rally class detaches light pod & mudflaps and triggers windshield crack", () => {
  const ds = new VehicleDamageState("rally");
  ds.applyImpact("front", 0.85, "realistic");
  assert.equal(ds.parts.lightPod.stage, "detached");
  assert.equal(ds.parts.windshield.stage, "cracked");
  ds.applyImpact("rear", 0.85, "realistic");
  assert.equal(ds.parts.mudflaps.stage, "detached");
});

ok("5. Pit-stop repairAll restores every part cleanly to intact with 0 droop", () => {
  const ds = new VehicleDamageState("endurance");
  ds.applyImpact("front", 0.9, "realistic");
  ds.applyImpact("rear", 0.9, "realistic");
  assert.equal(ds.parts.frontAero.stage, "detached");
  assert.equal(ds.isDrsDisabled(), true);

  ds.repairAll();
  assert.equal(ds.parts.frontAero.stage, "intact");
  assert.equal(ds.parts.rearAero.stage, "intact");
  assert.equal(ds.parts.headlights.stage, "intact");
  assert.equal(ds.parts.frontAero.droopRad, 0);
  assert.equal(ds.parts.suspension.damage, 0);
  assert.equal(ds.isDrsDisabled(), false);
  assert.equal(ds.steeringPull, 0);
});

console.log(`\nALL PASSED (${passed} checks)`);
