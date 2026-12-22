import assert from "node:assert/strict";
import {
  EngineerMemoryStore,
  RaceEngineerService,
  RacingTerminologyKB,
} from "../src/game/raceEngineer";

let passed = 0;
function check(name: string, fn: () => void): void {
  fn();
  passed += 1;
  console.log(`ok  : ${name}`);
}

async function checkAsync(name: string, fn: () => Promise<void>): Promise<void> {
  await fn();
  passed += 1;
  console.log(`ok  : ${name}`);
}

async function main(): Promise<void> {
  const kb = new RacingTerminologyKB();

  check("1. Built-in KB contains tyres, aero, dynamics, strategy & ERS terms", () => {
    assert.ok(kb.size >= 40, `Expected >=40 terms, got ${kb.size}`);
    assert.equal(kb.lookup("What is graining?").entry?.term, "graining");
    assert.equal(kb.lookup("Explain undercut").entry?.term, "undercut");
    assert.equal(kb.lookup("MGU-K").entry?.term, "mgu-k");
    assert.equal(kb.lookup("VSC").entry?.term, "vsc");
  });

  check("2. Fuzzy STT/typo matching resolves 'grayning' -> 'graining'", () => {
    const res = kb.lookup("what is grayning");
    assert.equal(res.matched, true);
    assert.equal(res.entry?.term, "graining");
    assert.ok(res.confidence >= 0.7);
  });

  check("3. Unfamiliar uppercase abbreviations are flagged for cloud fallback", () => {
    const res = kb.lookup("What does XPRS mean?");
    assert.equal(res.matched, false);
    assert.ok(res.unknownTerms.includes("XPRS"));
  });

  check("4. Newly learned definitions persist inside the KB", () => {
    kb.learnTerm({
      term: "porpoising",
      category: "aerodynamics",
      aliases: ["bouncing"],
      definition: "Aerodynamic bouncing caused by ground-effect floor stalling at high speed.",
      engineeringTip: "Slightly raise ride height to stabilize floor load.",
    });
    const res = kb.lookup("What is porpoising?");
    assert.equal(res.matched, true);
    assert.equal(res.entry?.source, "learned");
  });

  check("5. Session-scoped conversation memory isolates racing sessions", () => {
    const mem = new EngineerMemoryStore();
    mem.setSession("race-monza", "monza_park");
    mem.recordMessage({
      id: "m1",
      source: "system",
      priority: "NORMAL",
      persona: "gianpiero",
      text: "Monitor rear tyre temps.",
      timestampMs: Date.now(),
      question: "How are the rears?",
    });
    assert.ok(mem.buildContextSummary().includes("Monitor rear tyre temps."));

    mem.setSession("quali-spa", "spa_francorchamps");
    assert.equal(mem.buildContextSummary(), "");
  });

  await checkAsync("6. Definition question answered locally with zero cloud call", async () => {
    const svc = new RaceEngineerService({ proxyUrl: "http://127.0.0.1:1/api/engineer" });
    const msg = await svc.askDriverQuestion(
      "What is graining?",
      "gianpiero",
      "Fallback unused"
    );
    assert.equal(msg.source, "system");
    assert.ok(msg.text.toLowerCase().includes("rubber"));
  });

  console.log(`\nALL PASSED (${passed} checks) | KB entries=${kb.size}`);
}

void main();
