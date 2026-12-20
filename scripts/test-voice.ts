// Automated test suite for RaceEngineerAI spoken commands, personas, and SpeechSynthesis dispatch
import assert from "node:assert/strict";

// Mock browser SpeechSynthesis & SpeechSynthesisUtterance before importing RaceEngineerAI
interface MockUtterance {
  text: string;
  volume: number;
  rate: number;
  pitch: number;
  lang: string;
  voice: { name: string; lang: string; voiceURI: string } | null;
  onend: (() => void) | null;
  onerror: (() => void) | null;
}

const mockVoices = [
  { name: "Daniel (Enhanced)", lang: "en-GB", voiceURI: "daniel-gb" },
  { name: "Oliver (Enhanced)", lang: "en-GB", voiceURI: "oliver-gb" },
  { name: "Zarvox", lang: "en-US", voiceURI: "zarvox-us" },
];

let spokeLog: MockUtterance[] = [];
let cancelCount = 0;
let resumeCount = 0;
let mockSpeaking = false;
let mockPending = false;

class MockSpeechSynthesisUtterance {
  text: string;
  volume = 1;
  rate = 1;
  pitch = 1;
  lang = "";
  voice: { name: string; lang: string; voiceURI: string } | null = null;
  onend: (() => void) | null = null;
  onerror: (() => void) | null = null;
  constructor(text: string) {
    this.text = text;
  }
}

(globalThis as unknown as Record<string, unknown>).SpeechSynthesisUtterance = MockSpeechSynthesisUtterance;
(globalThis as unknown as Record<string, unknown>).window = {
  speechSynthesis: {
    get speaking() {
      return mockSpeaking;
    },
    get pending() {
      return mockPending;
    },
    getVoices: () => mockVoices,
    addEventListener: () => {},
    cancel: () => {
      cancelCount++;
      mockSpeaking = false;
      mockPending = false;
    },
    resume: () => {
      resumeCount++;
    },
    speak: (u: MockUtterance) => {
      mockSpeaking = true;
      spokeLog.push(u);
    },
  },
};

const { RaceEngineerAI } = await import("../src/game/RaceEngineerAI");
const { cleanWhisperTranscript, prepareAudioForWhisper } = await import("../src/game/LocalSpeechRecognizer");

let passed = 0;
function check(name: string, fn: () => void | Promise<void>): Promise<void> {
  return Promise.resolve(fn()).then(() => {
    passed++;
    console.log(`ok  : ${name}`);
  });
}

// 1. Parse all important spoken commands
const commandCases: Array<[string, Record<string, unknown>]> = [
  ["box box", { action: "box" }],
  ["pit now please", { action: "box" }],
  ["coming in this lap", { action: "box" }],
  ["stay out", { action: "stay_out" }],
  ["don't box", { action: "stay_out" }],
  ["put me on softs", { action: "set_tire", compound: "soft" }],
  ["mediums please", { action: "set_tire", compound: "medium" }],
  ["hard tyres", { action: "set_tire", compound: "hard" }],
  ["switch to inters", { action: "set_tire", compound: "inter" }],
  ["full wet", { action: "set_tire", compound: "wet" }],
  ["repair wing", { action: "repair_wing", mode: "Yes" }],
  ["skip repair", { action: "repair_wing", mode: "No" }],
  ["more front wing", { action: "wing_adjust", delta: 1 }],
  ["I have understeer", { action: "wing_adjust", delta: 1 }],
  ["less downforce", { action: "wing_adjust", delta: -1 }],
  ["oversteer", { action: "wing_adjust", delta: -1 }],
  ["brake forward", { action: "brake_bias", delta: 1 }],
  ["brake rear", { action: "brake_bias", delta: -1 }],
  ["hammer time", { action: "push" }],
  ["overtake mode", { action: "push" }],
  ["standard mode", { action: "balanced" }],
  ["mode 2", { action: "balanced" }],
  ["save tyres", { action: "save" }],
  ["harvest battery", { action: "save" }],
  ["traction off", { action: "traction", level: "off" }],
  ["tc full", { action: "traction", level: "full" }],
  ["traction medium", { action: "traction", level: "medium" }],
  ["teammate tow", { action: "tow" }],
  ["change camera", { action: "camera" }],
  ["leave me alone", { action: "quiet" }],
  ["gap behind me", { action: "ask", topic: "gap_behind" }],
  ["how much fuel", { action: "ask", topic: "fuel" }],
  ["tyre temps", { action: "ask", topic: "temps" }],
  ["how many laps left", { action: "ask", topic: "laps" }],
  ["is safety car out", { action: "ask", topic: "flags" }],
  ["what is my best lap", { action: "ask", topic: "best_lap" }],
  ["weather report", { action: "ask", topic: "weather" }],
  ["tyre wear", { action: "ask", topic: "tires" }],
  ["gap ahead", { action: "ask", topic: "gap" }],
  ["wing damage", { action: "ask", topic: "damage" }],
  ["ers battery", { action: "ask", topic: "ers" }],
  ["Box, box!", { action: "box" }],
  ["Don't box!", { action: "stay_out" }],
  ["Stay out!", { action: "stay_out" }],
  ["Hammer time!", { action: "push" }],
  // Phonetic / accent-tolerant aliases
  ["fox box", { action: "box" }],
  ["state out", { action: "stay_out" }],
  ["enters", { action: "set_tire", compound: "inter" }],
  ["sauce", { action: "set_tire", compound: "soft" }],
  ["whether", { action: "ask", topic: "weather" }],
];

for (const [phrase, expected] of commandCases) {
  await check(`parse "${phrase}" -> ${expected.action}`, () => {
    const got = RaceEngineerAI.parseVoiceCommand(phrase);
    assert.deepEqual(got, expected);
  });
}

await check("cleanWhisperTranscript strips noise tokens, punctuation, and hallucinations", () => {
  assert.equal(cleanWhisperTranscript("[BLANK_AUDIO]"), "");
  assert.equal(cleanWhisperTranscript("Thank you."), "");
  assert.equal(cleanWhisperTranscript("Thanks for watching!"), "");
  assert.equal(cleanWhisperTranscript("You"), "");
  assert.equal(cleanWhisperTranscript("  Box, box! "), "Box box");
  assert.equal(cleanWhisperTranscript("(static) Hammer time."), "Hammer time");
  assert.equal(cleanWhisperTranscript("[MUSIC] Don't box!"), "Don't box");
  assert.deepEqual(
    RaceEngineerAI.parseVoiceCommand(cleanWhisperTranscript("[MUSIC] Don't box!")),
    { action: "stay_out" }
  );
  assert.deepEqual(
    RaceEngineerAI.parseVoiceCommand(cleanWhisperTranscript("(radio) Box, box.")),
    { action: "box" }
  );
});

await check("prepareAudioForWhisper rejects silence, trims edges, and normalizes peak", () => {
  // Pure silence / faint hum
  const quiet = new Float32Array(8000).fill(0.002);
  assert.equal(prepareAudioForWhisper(quiet), null);

  // Quiet speech surrounded by long silence
  const samples = new Float32Array(20000);
  for (let i = 8000; i < 12000; i++) {
    samples[i] = Math.sin(i * 0.1) * 0.2;
  }
  const out = prepareAudioForWhisper(samples);
  assert.ok(out !== null);
  assert.ok(out.length < samples.length, "Leading/trailing silence should be trimmed");
  let maxAbs = 0;
  for (let i = 0; i < out.length; i++) {
    if (Math.abs(out[i]) > maxAbs) maxAbs = Math.abs(out[i]);
  }
  assert.ok(Math.abs(maxAbs - 0.88) < 0.02, `Expected peak ~0.88, got ${maxAbs}`);
});

// 2. Persona differentiation + voice selection (avoiding robotic Zarvox)
await check("Gianpiero and Bonnington pick distinct human voices", () => {
  spokeLog = [];
  mockSpeaking = false;
  mockPending = false;
  const okGp = RaceEngineerAI.speak("Copy, box box.", {
    enabled: true,
    voiceURI: "",
    rate: 1,
    pitch: 1,
    persona: "gianpiero",
  });
  assert.equal(okGp, true);
  assert.equal(spokeLog.length, 1);
  assert.equal(spokeLog[0].voice?.voiceURI, "daniel-gb");
  assert.equal(spokeLog[0].volume, 1);

  // Test deferred cancel -> speak path (simulates Chrome/Brave speaking === true)
  const prevCancels = cancelCount;
  const prevResumes = resumeCount;
  const okBono = RaceEngineerAI.speak("It's Hammer Time mate!", {
    enabled: true,
    voiceURI: "",
    rate: 1,
    pitch: 1,
    persona: "bonnington",
  });
  assert.equal(okBono, true);
  assert.equal(cancelCount, prevCancels + 1);
  // Not synchronously spoken during cancel tick!
  assert.equal(spokeLog.length, 1);

  return new Promise<void>((resolve) => {
    setTimeout(() => {
      assert.equal(spokeLog.length, 2);
      assert.equal(spokeLog[1].voice?.voiceURI, "oliver-gb");
      assert.ok(resumeCount >= prevResumes + 1);
      // Cleanup
      spokeLog[1].onend?.();
      resolve();
    }, 95);
  });
});

await check("speak() returns false when disabled", () => {
  const ok = RaceEngineerAI.speak("Should not speak", {
    enabled: false,
    voiceURI: "",
    rate: 1,
    pitch: 1,
  });
  assert.equal(ok, false);
});

// 3. Telemetry response checks
const fakeCar = {
  tireWear: 54,
  tireTemp: 112,
  tireCompound: "soft",
  nextTireCompound: "hard",
  tirePushLevel: "PUSHING",
  ers: 72,
  fuel: 18,
  frontWingDamage: 0,
  rearWingDamage: 0,
  suspensionDamage: 0,
  pitRequested: false,
  setup: { ersLevel: 2, fuelMix: "standard" },
} as unknown as Parameters<typeof RaceEngineerAI.generateMessage>[0]["player"];

await check("generateMessage reports fuel, overheating temps, gap behind, laps, SC & best lap", () => {
  const fuelMsg = RaceEngineerAI.generateMessage({
    player: fakeCar,
    position: 2,
    totalCars: 22,
    lap: 15,
    totalLaps: 20,
    weather: "dry",
    sessionKind: "race",
    gapAheadSecs: 1.4,
    question: "fuel",
    persona: "bonnington",
  });
  assert.match(fuelMsg, /18 percent/);

  const tempMsg = RaceEngineerAI.generateMessage({
    player: fakeCar,
    position: 2,
    totalCars: 22,
    lap: 15,
    totalLaps: 20,
    weather: "dry",
    sessionKind: "race",
    gapAheadSecs: 1.4,
    question: "temps",
    persona: "gianpiero",
  });
  assert.match(tempMsg, /112/);

  const behindMsg = RaceEngineerAI.generateMessage({
    player: fakeCar,
    position: 2,
    totalCars: 22,
    lap: 15,
    totalLaps: 20,
    weather: "dry",
    sessionKind: "race",
    gapAheadSecs: 1.4,
    gapBehindSecs: 0.9,
    question: "gap behind",
    persona: "gianpiero",
  });
  assert.match(behindMsg, /0\.9/);

  const lapsMsg = RaceEngineerAI.generateMessage({
    player: fakeCar,
    position: 2,
    totalCars: 22,
    lap: 15,
    totalLaps: 20,
    weather: "dry",
    sessionKind: "race",
    gapAheadSecs: 1.4,
    question: "laps left",
    persona: "bonnington",
  });
  assert.match(lapsMsg, /6 laps/);

  const scMsg = RaceEngineerAI.generateMessage({
    player: fakeCar,
    position: 2,
    totalCars: 22,
    lap: 15,
    totalLaps: 20,
    weather: "dry",
    sessionKind: "race",
    gapAheadSecs: 1.4,
    safetyCarActive: true,
    question: "safety car",
    persona: "gianpiero",
  });
  assert.match(scMsg, /Safety Car/i);

  const bestMsg = RaceEngineerAI.generateMessage({
    player: fakeCar,
    position: 2,
    totalCars: 22,
    lap: 15,
    totalLaps: 20,
    weather: "dry",
    sessionKind: "race",
    gapAheadSecs: 1.4,
    bestLapSecs: 79.42,
    question: "best lap",
    persona: "bonnington",
  });
  assert.match(bestMsg, /1:19\.42/);
});

console.log(`\nALL PASSED (${passed} checks)`);
