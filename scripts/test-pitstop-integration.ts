// Headless integration test: real Track + real Car + real PitStopSession.
const noop = new Proxy(function () {}, { get: () => noop, apply: () => noop, set: () => true }) as any;
(globalThis as any).document = { createElement: () => ({ width: 0, height: 0, getContext: () => noop, style: {} }) };
const { Track } = await import("../src/game/Track");
const { TRACK_PRESETS } = await import("../src/game/TrackPresets");
const { Car } = await import("../src/game/Car");
const { CAR_CATALOG } = await import("../src/game/CarCatalog");
const { MaterialLibrary } = await import("../src/engine3d");

let fails = 0;
const ok = (c: boolean, m: string): void => { if (!c) { fails++; console.error("FAIL:", m); } else console.log("ok  :", m); };

const track = new Track(TRACK_PRESETS[0]);
const mats = new MaterialLibrary();
const mkCars = () => {
  const cars = [
    new Car("P", true, CAR_CATALOG[0], 0, track, mats, "soft"),
    new Car("A", false, CAR_CATALOG[1], 1, track, mats, "soft"),
  ];
  return cars;
};
const ctrl: any = { throttle: false, brake: false, left: false, right: false, boost: false, handbrake: false, drs: false };
const step = (cars: any[], dt = 1 / 60, tNow = { t: 0 }) => {
  tNow.t += dt;
  cars.forEach((c, i) => c.update(dt, ctrl, track, 10, tNow.t, cars, i, "dry"));
};

// --- A: full stop with wing change + damage -------------------------------------------------
{
  const cars = mkCars(); const p = cars[0];
  cars.forEach((c) => c.setRollingStart(0.5, 0, track));
  p.frontWingDamage = 0.6;
  p.tireWearCorners = { fl: 30, fr: 30, rl: 30, rr: 30 }; p.tireWear = 30;
  p.requestPitCompound("hard"); p.requestPitWing(8);
  const events: string[] = []; p.onPitEvent = (e: any) => events.push(e.type);
  p.startPitStop("hard", track);
  let maxLift = 0, n = 0, sawServicing = false, liftWhileWheelOff = false;
  const T = { t: 0 };
  while (p.pitting && n++ < 60 * 20) {
    step(cars, 1 / 60, T);
    if (p.pitStage === "servicing") {
      sawServicing = true;
      const y = p.root.position.y;
      maxLift = Math.max(maxLift, y);
      if (p.pitSession && p.pitSession.ops.wheelFL.stage === "fitting" && y > 0.1) liftWhileWheelOff = true;
    }
    if (p.pitStage === "exiting") break;
  }
  ok(sawServicing, "car reached servicing");
  ok(p.pitSession?.phase === "done", "session finished");
  ok(p.pitStopsCompleted === 1, "pit stop counted exactly once");
  ok(p.tireCompound === "hard", "compound changed to selection");
  ok(p.tireWearCorners.fl === 100 && p.tireWearCorners.rr === 100 && p.tireWear === 100, "per-corner wear reset by wheel_on events");
  ok(p.setup.downforce === 8, `real setup changed to target (${p.setup.downforce})`);
  ok(p.frontWingDamage === 0, "front wing damage repaired");
  ok(maxLift > 0.12, `car body lifted by jacks (max y ${maxLift.toFixed(3)})`);
  ok(liftWhileWheelOff, "car is raised while wheels are being fitted");
  ok(events.indexOf("wheel_off") < events.indexOf("compound_fitted") && events.includes("wing_step") && events.at(-1) === "released", "event order sane: " + [...new Set(events)].join(">"));
  const baseA = p.pitSession?.baselineTime ?? 5.5;
  ok((p.lastPitDuration ?? 0) >= baseA * 0.9 && (p.lastPitDuration ?? 0) <= baseA + 1.5, `nosecone swap stop time matches physics baseline (${p.lastPitDuration?.toFixed(2)}s vs base ${baseA.toFixed(2)}s)`);
  // duplicate prevention
  const before = p.pitStopsCompleted; p.startPitStop("soft", track);
  ok(p.pitStage === "exiting" && p.pitStopsCompleted === before, "cannot restart a stop while pitting");
}

// --- B: traffic holds the release ------------------------------------------------------------
{
  const cars = mkCars(); const p = cars[0], a = cars[1];
  cars.forEach((c) => c.setRollingStart(0.5, 0, track));
  p.startPitStop("medium", track);
  const T = { t: 0 }; let n = 0;
  while (p.pitStage !== "servicing" && n++ < 3000) step(cars, 1 / 60, T);
  // park a moving pit-lane car next to the box
  a.x = p.x + 4; a.z = p.z + 3; a.pitting = true; a.pitStage = "exiting"; a.pitAnimDuration = 1e9; a.pitAnimProgress = 0;
  let held = 0; n = 0;
  while (p.pitStage === "servicing" && n++ < 60 * 8) {
    a.x = p.x + 4; a.z = p.z + 3; // keep it beside the box
    step(cars, 1 / 60, T);
    if (p.pitSession?.phase === "release") held++;
  }
  ok(held > 60 * 2 && p.pitStage === "servicing", `held in box while exit traffic is close (${held} ticks in release)`);
  a.pitting = false; a.pitStage = "none"; a.x = p.x + 80;
  n = 0; while (p.pitStage === "servicing" && n++ < 600) step(cars, 1 / 60, T);
  ok(p.pitStage === "exiting", "released once traffic cleared");
  ok((p.pitSession?.holdTime ?? 0) > 1.5, `hold time recorded (${p.pitSession?.holdTime.toFixed(2)}s)`);
}

// --- C: AI cars use the same path ---------------------------------------------------------------
{
  const cars = mkCars(); const a = cars[1];
  cars.forEach((c) => c.setRollingStart(0.5, 0, track));
  a.startPitStop("hard", track);
  const T = { t: 0 }; let n = 0;
  while (a.pitStage !== "exiting" && n++ < 60 * 15) step(cars, 1 / 60, T);
  ok(a.pitStopsCompleted === 1 && a.tireCompound === "hard", "AI stop completes through the same session");
  ok((a.lastPitDuration ?? 0) > 1.5 && (a.lastPitDuration ?? 0) < 4.5, `clean tyre-only AI stop time (${a.lastPitDuration?.toFixed(2)}s)`);
}
console.log(fails ? `\n${fails} FAILED` : "\nALL PASSED"); process.exit(fails ? 1 : 0);
