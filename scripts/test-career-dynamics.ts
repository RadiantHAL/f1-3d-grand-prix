import assert from "node:assert/strict";
import {
  advanceAiTeamsRd,
  computeGridRanking,
  ensureActiveRival,
  maybeTriggerDilemma,
  newCareerDynamics,
  normalizeCareerDynamics,
  resolvePaddockDilemma,
  scoreQualiH2H,
  scoreRaceRivalryAndH2H,
} from "../src/game/CareerDynamics";
import { defaultTeamUpgrades } from "../src/game/Car";
import { CAR_CATALOG, type CarModelId } from "../src/game/CarCatalog";

let passed = 0;
function check(name: string, fn: () => void): void {
  fn();
  passed += 1;
  console.log(`ok  : ${name}`);
}

check("1. Grid Performance Ranking ranks all 11 teams deterministically (1..11)", () => {
  const s = newCareerDynamics();
  const ranking = computeGridRanking(s, "rossa", defaultTeamUpgrades(), "overall");
  assert.equal(ranking.length, CAR_CATALOG.length);
  ranking.forEach((r, idx) => {
    assert.equal(r.rank, idx + 1);
    assert.ok(r.score >= 40 && r.score <= 100);
  });
  assert.equal(ranking.filter((r) => r.isPlayer).length, 1);
  // Category filters work
  for (const cat of ["overall", "aero", "power", "chassis"] as const) {
    const sub = computeGridRanking(s, "rossa", defaultTeamUpgrades(), cat);
    assert.equal(sub.length, 11);
    for (let i = 1; i < sub.length; i++) assert.ok(sub[i - 1].score >= sub[i].score);
  }
});

check("2. AI Team R&D progresses between rounds with ATR catch-up", () => {
  const s = newCareerDynamics();
  const pts = new Map<CarModelId, number>();
  CAR_CATALOG.forEach((c, i) => pts.set(c.id, (11 - i) * 10));
  const beforeBottom = s.teamPerf.detroit.aero + s.teamPerf.detroit.power + s.teamPerf.detroit.chassis;
  for (let r = 1; r <= 6; r++) {
    advanceAiTeamsRd(s, "rossa", defaultTeamUpgrades(), pts, r, false);
  }
  const afterBottom = s.teamPerf.detroit.aero + s.teamPerf.detroit.power + s.teamPerf.detroit.chassis;
  assert.ok(afterBottom > beforeBottom, `Expected bottom team catch-up (${beforeBottom} -> ${afterBottom})`);
  const afterRank = computeGridRanking(s, "rossa", defaultTeamUpgrades(), "overall");
  assert.equal(afterRank.length, 11);
});

check("3. Regulation reset reshuffles grid and clears temporary bonuses", () => {
  const s = newCareerDynamics();
  s.playerGripBonus = 0.05;
  s.rdEfficiencyMult = 0.85;
  s.rdEfficiencyRoundsLeft = 2;
  advanceAiTeamsRd(s, "rossa", defaultTeamUpgrades(), new Map(), 11, true);
  assert.equal(s.playerGripBonus, 0);
  assert.equal(s.rdEfficiencyMult, 1.0);
  assert.ok(s.regulationNote.includes("reset"));
});

check("4. Teammate H2H and 3-race active rivalry arc award bonuses on win", () => {
  const s = newCareerDynamics();
  const rv = ensureActiveRival(s, "rossa", CAR_CATALOG.map((c) => c.id));
  assert.equal(rv.roundsLeft, 3);
  scoreQualiH2H(s, 0, 2, 5, 4);
  assert.equal(s.teammateH2H.qualiAhead, 1);
  scoreRaceRivalryAndH2H(s, { round: 0, playerPos: 1, matePos: 4, rivalPos: 3, playerFastestLap: true, rivalFastestLap: false });
  scoreRaceRivalryAndH2H(s, { round: 1, playerPos: 2, matePos: 3, rivalPos: 5, playerFastestLap: false, rivalFastestLap: false });
  const end = scoreRaceRivalryAndH2H(s, { round: 2, playerPos: 1, matePos: 2, rivalPos: 4, playerFastestLap: false, rivalFastestLap: false });
  assert.equal(s.teammateH2H.raceAhead, 3);
  assert.ok(end.repDelta > 0 && end.xpDelta > 0 && end.boardDelta > 0);
  assert.equal(s.rivalry, null);
  assert.equal(s.rivalryHistory.length, 1);
});

check("5. Paddock Dilemmas rotate, resolve in 1 click, and respect cooldown", () => {
  const s = newCareerDynamics();
  assert.ok(s.activeDilemma !== null);
  assert.equal(s.activeDilemma.category, "upgrade");
  const r1 = resolvePaddockDilemma(s, "a", 0);
  assert.equal(s.activeDilemma, null);
  assert.ok(s.playerGripBonus > 0 && r1.moraleDelta < 0);
  maybeTriggerDilemma(s, 1);
  assert.equal(s.activeDilemma, null); // cooldown < 2 rounds
  maybeTriggerDilemma(s, 2);
  assert.equal(s.activeDilemma?.category, "wind_tunnel");
  resolvePaddockDilemma(s, "b", 2);
  assert.equal(s.rdEfficiencyMult, 0.85);
});

check("6. normalizeCareerDynamics safely round-trips serialized state", () => {
  const s = newCareerDynamics();
  const copy = normalizeCareerDynamics(JSON.parse(JSON.stringify(s)));
  assert.deepEqual(copy.teammateH2H, s.teammateH2H);
  assert.equal(copy.boardConfidence, s.boardConfidence);
  assert.equal(Object.keys(copy.teamPerf).length, 11);
});

console.log(`\nALL PASSED (${passed} checks)`);
