import assert from "node:assert/strict";
import { pickTyre, pitDecision, estimateLapsBeforeCliff } from "../src/game/TyreStrategy";

const base = { wearLeft: 90, totalLaps: 20, lapsLeft: 10, threshold: 0.15 };
assert.equal(pickTyre("dry", 20), "soft");
assert.equal(pickTyre("dry", 999, 999, true), "soft");
assert.equal(pickTyre("damp", 999, 999, true), "inter");
assert.equal(pickTyre("wet", 999, 999, true), "wet");
assert.equal(pitDecision({ ...base, compound: "soft", weather: "damp" }), "inter");
assert.equal(pitDecision({ ...base, compound: "inter", weather: "wet" }), "wet");
assert.equal(pitDecision({ ...base, compound: "wet", weather: "damp" }), "inter");
assert.equal(pitDecision({ ...base, compound: "inter", weather: "dry" }), "soft");
assert.equal(pitDecision({ ...base, compound: "medium", weather: "dry" }), null);
assert.equal(pitDecision({ ...base, compound: "soft", weather: "dry", wearLeft: 20, lapsLeft: 1 }), null);
for (const n of [3, 5, 10, 20, 50])
  console.log(`${n} laps: dry pick ${pickTyre("dry", n)}, soft stint ~${estimateLapsBeforeCliff("soft", n).toFixed(1)}`);
console.log("tyre strategy: all passed");
