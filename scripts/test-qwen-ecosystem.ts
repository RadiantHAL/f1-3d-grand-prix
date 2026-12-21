import assert from "node:assert/strict";
import {
  RealTelemetryRecorder,
  validateAgentDecisionJson,
  type EngineerTelemetrySnapshot,
} from "../src/game/raceEngineer";

const sampleSnap: EngineerTelemetrySnapshot = {
  timestampMs: Date.now(),
  flag: "GREEN",
  safetyCarActive: false,
  vscActive: false,
  vehicle: {
    speedKmh: 294,
    rpmRatio: 0.92,
    gear: 7,
    throttlePct: 100,
    brakePct: 0,
    engineTempC: 97,
    brakeTempC: 410,
    frontWingDamagePct: 0,
    rearWingDamagePct: 0,
    suspensionDamagePct: 0,
    fuelPct: 58,
  },
  tyres: {
    compound: "medium",
    nextCompound: "soft",
    wearPct: 52,
    flTempC: 91,
    frTempC: 89,
    rlTempC: 93,
    rrTempC: 92,
    flWearPct: 49,
    frWearPct: 54,
    rlWearPct: 51,
    rrWearPct: 55,
    pressurePsi: null,
    estimatedLifeLaps: 9.2,
  },
  race: {
    sessionKind: "race",
    lap: 8,
    totalLaps: 20,
    position: 2,
    totalCars: 22,
    gapToLeaderSecs: 1.8,
    gapAheadSecs: 1.8,
    gapBehindSecs: 3.1,
    lastLapSecs: 88.2,
    bestLapSecs: 87.6,
    sectorTimesSecs: [null, null, null],
    penaltySecs: 0,
    pitRequested: false,
    inPitLane: false,
    pitStopsCompleted: 0,
  },
  ers: {
    batteryPct: 62,
    deploymentMode: 2,
    boosting: false,
    harvesting: null,
    batteryTempC: null,
  },
  env: {
    weather: "dry",
    airTempC: null,
    trackTempC: null,
    rainIntensityPct: null,
    trackGripPct: null,
    forecast: null,
    windSpeedKmh: null,
  },
};

let passed = 0;
function check(name: string, fn: () => void): void {
  fn();
  passed += 1;
  console.log(`ok  : ${name}`);
}

check("1. Valid structured agent JSON passes strict schema gate", () => {
  const res = validateAgentDecisionJson(
    JSON.stringify({
      role: "strategy_engineer",
      priority: "HIGH",
      action: "box_soft",
      message: "Undercut window open. Box this lap for Softs.",
      confidence: 0.87,
    })
  );
  assert.equal(res.valid, true);
  assert.equal(res.decision?.action, "box_soft");
});

check("2. Invalid LLM JSON or disallowed action is rejected safely", () => {
  assert.equal(validateAgentDecisionJson("not json").valid, false);
  assert.equal(
    validateAgentDecisionJson(
      JSON.stringify({
        role: "strategy_engineer",
        priority: "HIGH",
        action: "override_physics_teleport",
        message: "bad",
        confidence: 0.5,
      })
    ).valid,
    false
  );
});

check("3. RealTelemetryRecorder exports clean JSONL matching dataset_builder schema", () => {
  const rec = new RealTelemetryRecorder(10);
  rec.record("f1", sampleSnap, "stay_out");
  rec.record("gt", { ...sampleSnap, flag: "SC" }, "box_medium");
  assert.equal(rec.count, 2);
  const lines = rec.exportJsonl().split("\n");
  assert.equal(lines.length, 2);
  const parsed = JSON.parse(lines[1]) as Record<string, unknown>;
  assert.equal(parsed.category, "gt");
  assert.equal(parsed.flag, "SC");
  assert.equal(parsed.expectedAction, "box_medium");
});

console.log(`\nALL PASSED (${passed} checks)`);
