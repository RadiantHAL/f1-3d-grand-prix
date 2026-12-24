import assert from "node:assert/strict";
import {
  CLIMATES, DAYS, MIN_STEP_MINS, WeekendWeather, aiTyreCall, climateClassFor, climateFor, compoundGripAt,
  dryingLine, generateWeekend, initialCondition, levelAt, rawTyreCall, sprayDensity, stepCondition,
  strategistFor, tyreAmbientC, type Level, type StrategyInput, type Strategist, type WeekendConfig,
} from "../src/game/weather";

let passed = 0;
function check(name: string, fn: () => void): void {
  fn();
  passed += 1;
  console.log(`ok  : ${name}`);
}
const cfg = (o: Partial<WeekendConfig> = {}): WeekendConfig =>
  ({ seed: 1, trackId: "spa_francorchamps", model: "realistic", accuracy: "approximate", ...o });
const SEEDS = Array.from({ length: 600 }, (_, i) => i + 1);
const rainShare = (trackId: string, model: "realistic" | "chaos" = "realistic"): number =>
  SEEDS.filter((seed) => generateWeekend(cfg({ seed, trackId, model })).days.sun.showers.length > 0).length / SEEDS.length;

check("same seed replays the same weekend; another seed differs", () => {
  assert.deepEqual(generateWeekend(cfg({ seed: 42 })), generateWeekend(cfg({ seed: 42 })));
  assert.notDeepEqual(generateWeekend(cfg({ seed: 42 })).days, generateWeekend(cfg({ seed: 43 })).days);
});

check("a session replays identically whatever the frame rate", () => {
  const run = (dt: number) => {
    const w = new WeekendWeather(cfg({ seed: 7, model: "chaos" }));
    w.startSession("gp_race", 300);
    for (let t = 0; t < 240 - 1e-9; t += dt) w.update(dt, 22);
    return w.snapshot();
  };
  const a = run(1 / 60), b = run(1 / 20);
  for (const k of ["wetnessPct", "lineWetnessPct", "trackC", "clockMins"] as const) {
    assert.ok(Math.abs(a[k] - b[k]) <= 1, `${k}: ${a[k]} vs ${b[k]}`);
  }
});

check("climates weight rain as described, chaos overrides them", () => {
  assert.equal(climateClassFor("silver_moor"), "changeable");
  assert.equal(climateClassFor("yas_twilight"), "arid");
  assert.equal(climateClassFor("marina_bay"), "humid");
  assert.equal(climateClassFor("zandvoort_dunes"), "cool");
  const wet = rainShare("spa_francorchamps"), dry = rainShare("yas_twilight"), cool = rainShare("zandvoort_dunes");
  console.log(`      race-day rain: Spa ${(wet * 100).toFixed(0)}%, Zandvoort ${(cool * 100).toFixed(0)}%, Yas ${(dry * 100).toFixed(1)}%`);
  assert.ok(wet > 0.45 && dry < 0.03 && wet > cool && cool > dry);
  assert.ok(rainShare("yas_twilight", "chaos") > 0.6);
  assert.ok(climateFor("marina_bay", "realistic").dryRate > climateFor("zandvoort_dunes", "realistic").dryRate * 2);
});

check("the sky only ever moves one state at a time, no faster than every few minutes", () => {
  for (const seed of SEEDS) {
    for (const model of ["realistic", "chaos"] as const) {
      const w = generateWeekend(cfg({ seed, model }));
      for (const day of DAYS) {
        const s = w.days[day].segments;
        for (let i = 1; i < s.length; i++) {
          assert.equal(Math.abs(s[i].level - s[i - 1].level), 1, `seed ${seed} ${day} jump`);
          if (i > 1) assert.ok(s[i].at - s[i - 1].at >= MIN_STEP_MINS, `seed ${seed} ${day} too quick`);
        }
      }
    }
  }
});

check("split-condition weekends happen (dry Saturday, wet Sunday)", () => {
  const split = SEEDS.filter((seed) => {
    const w = generateWeekend(cfg({ seed }));
    return !w.days.sat.showers.length && w.days.sun.showers.length;
  });
  assert.ok(split.length > 20, `only ${split.length}`);
});

check("perfect forecasts match reality; approximate ones can be early, late, stronger or miss", () => {
  let early = 0, late = 0, changed = 0, missed = 0, surprise = 0;
  for (const seed of SEEDS) {
    const exact = generateWeekend(cfg({ seed, accuracy: "perfect" })).days.sun;
    assert.deepEqual(exact.forecast.map((f) => [f.start, f.end, f.peak]), exact.showers.map((s) => [s.start, s.end, s.peak]));
    assert.ok(exact.forecast.every((f) => f.probability === 1));
    const rough = generateWeekend(cfg({ seed })).days.sun;
    // both settings start from the same radar picture
    assert.deepEqual(rough.forecast.map((f) => f.start), exact.forecast.map((f) => f.start));
    for (const f of rough.forecast) {
      if (f.actual === null) { missed++; continue; }
      const real = rough.showers[f.actual];
      if (real.start < f.start) early++;
      if (real.start > f.start) late++;
      if (real.peak !== f.peak) changed++;
    }
    if (rough.showers.length > rough.forecast.filter((f) => f.actual !== null).length) surprise++;
  }
  assert.ok(early && late && changed && missed && surprise, `${early} ${late} ${changed} ${missed} ${surprise}`);
});

check("wetness builds gradually and standing water comes last", () => {
  const c = CLIMATES.changeable;
  const s = initialCondition(c, 2);
  stepCondition(s, c, 3, 1, 1);
  assert.ok(s.wetness < 0.1, `instant soak: ${s.wetness}`);
  let puddleAt = 0;
  for (let m = 1; m <= 30; m++) {
    stepCondition(s, c, 4, 1, 1);
    if (!puddleAt && s.standingWater > 0.05) puddleAt = s.wetness;
  }
  assert.ok(s.wetness > 0.9 && puddleAt > 0.6 && s.drsDisabled);
});

const dryOut = (climate: keyof typeof CLIMATES, level: Level = 1) => {
  const c = CLIMATES[climate];
  const s = initialCondition(c, 3, 0.8);
  s.rain = 0;
  let mins = 0, best = 0;
  while (s.lineWetness > 0.12 && mins < 200) {
    stepCondition(s, c, level, 1, 1);
    mins++;
    best = Math.max(best, dryingLine(s));
    assert.ok(s.lineWetness <= s.wetness + 1e-9);
  }
  return { mins, best, s };
};

check("a drying line forms, and hot circuits dry faster than cool ones", () => {
  const hot = dryOut("humid"), cool = dryOut("cool", 2);
  console.log(`      line usable after: hot ${hot.mins} min, cool ${cool.mins} min`);
  assert.ok(hot.mins * 2 < cool.mins);
  assert.ok(hot.best > 0.4 && hot.s.wetness > hot.s.lineWetness);
  assert.equal(hot.s.drsDisabled, false);
});

check("night circuits cool through the session", () => {
  const w = new WeekendWeather(cfg({ trackId: "yas_twilight", seed: 3 }));
  w.startSession("gp_race", 600);
  const before = w.condition.trackC;
  for (let i = 0; i < 600; i++) w.update(1, 20);
  assert.ok(before - w.condition.trackC > 5, `${before} -> ${w.condition.trackC}`);
});

check("grip, tyre temperature and spray follow the road", () => {
  const best = (w: number) => (["soft", "inter", "wet"] as const).reduce((a, b) => (compoundGripAt(b, w) > compoundGripAt(a, w) ? b : a));
  assert.equal(best(0), "soft");
  assert.equal(best(0.45), "inter");
  assert.equal(best(0.9), "wet");
  assert.ok(compoundGripAt("soft", 0.8, 0.8) < compoundGripAt("soft", 0.8, 0));
  assert.ok(tyreAmbientC("soft", 20, 0.5) < tyreAmbientC("soft", 40, 0));
  assert.ok(tyreAmbientC("wet", 35, 0) > 108, "full wets overheat on a dry track");
  assert.ok(sprayDensity(1, 0.9, 0.6) > 0.6 && sprayDensity(0, 0, 0) === 0);
});

const call = (o: Partial<StrategyInput>): StrategyInput => ({
  nowMins: 0, compound: "medium", lineWetness: 0, raining: false, rainInMins: null,
  rainProbability: 0, rainStopsInMins: null, lapMins: 1.8, lapsLeft: 20, ...o,
});
const driver = (risk: number, reactionMins = 2): Strategist => ({ risk, bias: 0, reactionMins, wetSetup: false });

check("AI pit walls react late, gamble differently and can be wrong", () => {
  const s = driver(0.5);
  assert.equal(aiTyreCall(s, call({ lineWetness: 0.4 })), null, "no instant reaction");
  assert.equal(aiTyreCall(s, call({ lineWetness: 0.4, nowMins: 2.5 })), "inter");
  // end of a shower: the gambler stays on slicks, the cautious one boxes for inters
  const ending = call({ lineWetness: 0.3, raining: true, rainStopsInMins: 2 });
  assert.equal(rawTyreCall(driver(0.9), ending), null);
  assert.equal(rawTyreCall(driver(0.2), ending), "inter");
  // a bold pit wall boxes early on a forecast that may never arrive
  const radar = call({ lineWetness: 0.03, rainInMins: 3, rainProbability: 0.75 });
  assert.equal(rawTyreCall(driver(0.9), radar), "inter");
  assert.equal(rawTyreCall(driver(0.1), radar), null);
  assert.equal(rawTyreCall(s, call({ compound: "wet", lineWetness: 0.35 })), "inter");
  assert.equal(rawTyreCall(s, call({ compound: "inter", lineWetness: 0.05 })), "medium");
  assert.deepEqual(strategistFor(9, "Norris"), strategistFor(9, "Norris"));
  assert.notEqual(strategistFor(9, "Norris").risk, strategistFor(9, "Leclerc").risk);
});

check("engineer warns ahead of rain", () => {
  let warned = 0, eligible = 0;
  for (const seed of SEEDS.slice(0, 200)) {
    const w = new WeekendWeather(cfg({ seed, accuracy: "perfect" }));
    const first = w.weekend.days.sun.showers[0];
    if (!first || first.start < 20 || first.start > 80) continue;
    eligible++;
    w.startSession("gp_race", 950);
    for (let i = 0; i < 950; i++) {
      w.update(1, 20);
      const msg = w.pollAlerts().find((m) => /expected in about (\d+)/.test(m));
      if (msg) {
        const mins = Number(/about (\d+)/.exec(msg)![1]);
        assert.ok(mins >= 2 && mins <= 15, msg);
        warned++;
        break;
      }
    }
  }
  assert.ok(eligible > 10 && warned === eligible, `${warned}/${eligible}`);
});

check("fixed dry/damp/wet choices stay put, and saves restore the road", () => {
  for (const [fixed, level] of [["dry", 0], ["damp", 3], ["wet", 4]] as const) {
    const w = new WeekendWeather(cfg({ fixed }));
    w.startSession("gp_race", 600);
    for (let i = 0; i < 600; i++) w.update(1, 20);
    assert.equal(w.level, level);
    assert.equal(w.surface, fixed, `${fixed} drifted to ${w.surface}`);
    assert.equal(levelAt(w.weekend.days.sat, 60), level);
  }
  const a = new WeekendWeather(cfg({ seed: 11, model: "chaos" }));
  a.startSession("quali", 300);
  for (let i = 0; i < 100; i++) a.update(1, 10);
  const b = new WeekendWeather(cfg({ seed: 11, model: "chaos" }));
  b.importState(a.exportState());
  assert.deepEqual(b.snapshot(), a.snapshot());
});

console.log(`\nALL PASSED (${passed} checks)`);
