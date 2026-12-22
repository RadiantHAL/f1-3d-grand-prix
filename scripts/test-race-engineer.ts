import assert from "node:assert/strict";
import {
  GroqEngineerClient,
  RaceEngineerService,
  RaceStrategyEngine,
  RadioQueueManager,
  TelemetryAnalyzer,
  formatTelemetryForPrompt,
  getFlagRadioMessage,
  normalizeFlag,
  stripReasoningTags,
  validateTelemetry,
  type EngineerTelemetrySnapshot,
} from "../src/game/raceEngineer";

function makeSnap(overrides?: Partial<EngineerTelemetrySnapshot>): EngineerTelemetrySnapshot {
  return {
    timestampMs: Date.now(),
    flag: "GREEN",
    safetyCarActive: false,
    vscActive: false,
    vehicle: {
      speedKmh: 285,
      rpmRatio: 0.91,
      gear: 7,
      throttlePct: 100,
      brakePct: 0,
      engineTempC: 98,
      brakeTempC: 420,
      frontWingDamagePct: 0,
      rearWingDamagePct: 0,
      suspensionDamagePct: 0,
      fuelPct: 62,
    },
    tyres: {
      compound: "soft",
      nextCompound: "medium",
      wearPct: 68,
      flTempC: 88,
      frTempC: 86,
      rlTempC: 91,
      rrTempC: 90,
      flWearPct: 64,
      frWearPct: 70,
      rlWearPct: 68,
      rrWearPct: 71,
      pressurePsi: null,
      estimatedLifeLaps: 7.5,
    },
    race: {
      sessionKind: "race",
      lap: 5,
      totalLaps: 20,
      position: 3,
      totalCars: 22,
      gapToLeaderSecs: 4.2,
      gapAheadSecs: 1.4,
      gapBehindSecs: 2.6,
      lastLapSecs: 88.42,
      bestLapSecs: 87.91,
      sectorTimesSecs: [null, null, null],
      penaltySecs: 0,
      pitRequested: false,
      inPitLane: false,
      pitStopsCompleted: 0,
    },
    ers: {
      batteryPct: 54,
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
    ...overrides,
  };
}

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
  const client = new GroqEngineerClient({ proxyUrl: "http://127.0.0.1:1/api/engineer" });
  const avail = await client.checkAvailability(500);
  check("1. Groq connection probe returns structured status", () => {
    assert.equal(typeof avail.connected, "boolean");
    assert.equal(typeof avail.modelAvailable, "boolean");
    assert.equal(typeof avail.mode, "string");
  });

  check("2. Groq model default & reasoning-tag stripping", () => {
    assert.equal(client.modelName, "llama-3.3-70b-versatile");
    assert.equal(stripReasoningTags("<think>hmm</think>Box this lap."), "Box this lap.");
  });

  check("3. Telemetry validation rejects invalid data & preserves unavailable nulls", () => {
    const validSnap = makeSnap();
    assert.equal(validateTelemetry(validSnap).valid, true);
    const prompt = formatTelemetryForPrompt(validSnap);
    assert.ok(prompt.includes("Pressure=unavailable"));
    assert.ok(prompt.includes("Wind=unavailable"));

    const badSnap = makeSnap({
      tyres: { ...makeSnap().tyres, wearPct: 140 },
    });
    assert.equal(validateTelemetry(badSnap).valid, false);
  });

  const strategy = new RaceStrategyEngine();
  check("4. Strategy calculations (pit window, compound, undercut, ERS)", () => {
    const s = strategy.compute(makeSnap());
    assert.equal(s.recommendedStops, 1);
    assert.ok(s.pitWindowStartLap !== null && s.pitWindowEndLap !== null);
    assert.equal(s.ersAdvice, "balanced");
  });

  const analyzer = new TelemetryAnalyzer();
  check("5. Tyre degradation & overheating warnings", () => {
    analyzer.reset();
    const hot = makeSnap({
      tyres: { ...makeSnap().tyres, wearPct: 24, rlTempC: 116, flWearPct: 19 },
    });
    const warnings = analyzer.analyzeWarnings(hot);
    assert.ok(warnings.some((w) => w.kind === "tyre_wear"));
    assert.ok(warnings.some((w) => w.kind === "tyre_temp"));
  });

  check("6. Pit-stop recommendation on low tyre life or wet mismatch", () => {
    const wetMismatch = strategy.compute(
      makeSnap({ env: { ...makeSnap().env, weather: "wet" } })
    );
    assert.equal(wetMismatch.pitNow, true);
    assert.equal(wetMismatch.recommendedCompound, "wet");
  });

  check("7. Safety Car event triggers CRITICAL priority alert", () => {
    analyzer.reset();
    const scSnap = makeSnap({ flag: normalizeFlag("GREEN", true, false), safetyCarActive: true });
    const w = analyzer.analyzeWarnings(scSnap);
    assert.equal(w[0]?.priority, "CRITICAL");
    assert.ok(w[0]?.message.includes("Safety Car"));
  });

  check("8. VSC event triggers delta guidance", () => {
    analyzer.reset();
    const vscSnap = makeSnap({ flag: normalizeFlag("GREEN", false, true), vscActive: true });
    const w = analyzer.analyzeWarnings(vscSnap);
    assert.ok(w.some((x) => x.message.includes("Virtual Safety Car")));
  });

  check("9. Yellow, Double Yellow, Red, Blue, Black, Green, Checkered flags", () => {
    assert.ok(getFlagRadioMessage("YELLOW", "GREEN")?.includes("Yellow"));
    assert.ok(getFlagRadioMessage("DOUBLE_YELLOW", "GREEN")?.includes("Double yellow"));
    assert.ok(getFlagRadioMessage("RED", "GREEN")?.includes("Red flag"));
    assert.ok(getFlagRadioMessage("BLUE", "GREEN")?.includes("Blue flag"));
    assert.ok(getFlagRadioMessage("BLACK", "GREEN")?.includes("Black flag"));
    assert.ok(getFlagRadioMessage("GREEN", "YELLOW")?.includes("Green flag"));
    assert.ok(getFlagRadioMessage("CHECKERED", "GREEN")?.includes("Checkered"));
  });

  check("10. Event-driven WebSocket bus emits strategy & warnings", () => {
    const svc = new RaceEngineerService({ telemetryIntervalMs: 0 });
    let sawStrategy = false;
    let sawWarning = false;
    svc.on("engineer:strategy", () => {
      sawStrategy = true;
    });
    svc.on("engineer:warning", () => {
      sawWarning = true;
    });
    svc.pushTelemetry(makeSnap({ flag: "YELLOW" }));
    assert.equal(sawStrategy, true);
    assert.equal(sawWarning, true);
  });

  await checkAsync("11. AI timeout / unreachable Groq handling never throws", async () => {
    const badClient = new GroqEngineerClient({
      proxyUrl: "http://127.0.0.1:1/api/engineer",
      timeoutMs: 300,
    });
    const res = await badClient.askStream({
      systemPrompt: "sys",
      userPrompt: "How are the tyres?",
      timeoutMs: 300,
    });
    assert.equal(res.text, null);
    assert.ok(res.error !== null);
  });

  check("12. Voice radio queue deduplicates and respects mute", () => {
    const q = new RadioQueueManager();
    q.setMuted(true);
    assert.equal(q.isMuted, true);
    const ok1 = q.enqueue({
      id: "1",
      source: "system",
      priority: "NORMAL",
      persona: "gianpiero",
      text: "Check tyre temperatures.",
      timestampMs: Date.now(),
    });
    const ok2 = q.enqueue({
      id: "2",
      source: "system",
      priority: "NORMAL",
      persona: "gianpiero",
      text: "Check tyre temperatures.",
      timestampMs: Date.now(),
    });
    assert.equal(ok1, true);
    assert.equal(ok2, false);
  });

  await checkAsync("13. Fallback behaviour returns crisp message when Groq unavailable", async () => {
    const svc = new RaceEngineerService({
      proxyUrl: "http://127.0.0.1:1/api/engineer",
      timeoutMs: 250,
    });
    const msg = await svc.askDriverQuestion(
      "Should I box?",
      "gianpiero",
      "Stay out for now. Reassess next lap."
    );
    assert.equal(msg.source, "fallback");
    assert.equal(msg.text, "Stay out for now. Reassess next lap.");
  });

  console.log(`\nALL PASSED (${passed} checks) | Groq mode=${avail.mode}, model=${client.modelName}`);
  process.exit(0);
}

void main();
