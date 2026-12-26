import "./dom-stub";
import { Car, resolveCarCollisions, type Controls } from "../../src/game/Car";
import { LapRecorder, type RecordedLap } from "../../src/game/autonomousAI/LapRecorder";
import { getRacingLine, lineAhead } from "../../src/game/autonomousAI/RacingLine";
import type { AutonomousCategory, AutonomousPolicyWeights } from "../../src/game/autonomousAI/types";
import { DT, expertControls, expertModes, getTrack, makeCar, placeCar, trackIds } from "./world";
import { F1_DIFFICULTY_LEVELS, RED_FLAG_HIT, VSC_HIT } from "./env";
import { ERS_MODE_LEVEL, FUEL_MIXES } from "../../src/game/autonomousAI/decodeAction";

const offRoad = (c: Car): boolean => c.surface === "Gravel" || c.surface === "OffTrack" || c.surface === "Barrier";

function lineStart(car: Car, trackId: string, progress: number): void {
  const track = getTrack(trackId);
  const at = lineAhead(getRacingLine(track), progress, 0);
  placeCar(car, track, progress, Math.min(40, at.speed), at.offset);
}

/** Drives one flying lap with the given controller and reports time and incidents. */
function flyingLap(car: Car, trackId: string, control: (timed: boolean) => Controls, onStep?: (c: Controls) => void) {
  car.aiDifficultyMult = 1;
  const track = getTrack(trackId);
  lineStart(car, trackId, 0.92);
  car.ers = 100;
  car.fuel = 15;
  let time = 0;
  let start = -1;
  let offSteps = 0;
  let steps = 0;
  while (time < 260) {
    const c = control(true);
    onStep?.(c);
    const laps = car.completedLaps;
    car.update(DT, c, track, 999, time, [car], 0, "dry");
    time += DT;
    if (start >= 0) {
      steps++;
      if (offRoad(car)) offSteps++;
    }
    if (car.completedLaps > laps) {
      if (start >= 0) {
        onStep?.(control(true));
        return { lapTime: time - start, offTrack: offSteps / Math.max(1, steps) };
      }
      start = time;
    }
  }
  return { lapTime: null, offTrack: offSteps / Math.max(1, steps) };
}

/** Lap times of the built-in AI (what the game ships today) and the scripted expert. */
export function benchmark(category: AutonomousCategory) {
  const out: Record<string, { builtin: number | null; builtinOffTrack: number; expert: number | null }> = {};
  Car.useAutonomousPolicy = false;
  for (const id of trackIds(category)) {
    const car = makeCar(category, getTrack(id), 0, false);
    const a = flyingLap(car, id, () => car.aiControls(getTrack(id), [car], 0, "dry", 999, false, true));
    const b = flyingLap(car, id, () => expertControls(car, getTrack(id), 1, 0));
    out[id] = { builtin: a.lapTime, builtinOffTrack: a.offTrack, expert: b.lapTime };
  }
  return { tracks: out };
}

export function recordExpertLaps(category: AutonomousCategory, perTrack: number) {
  const laps: RecordedLap[] = [];
  for (const id of trackIds(category)) {
    const track = getTrack(id);
    for (let n = 0; n < perTrack; n++) {
      const car = makeCar(category, track, n, false);
      const rec = new LapRecorder("expert");
      // Varied pace, difficulty tier (for F1), and lane, and both session types.
      const f1Tier = n % F1_DIFFICULTY_LEVELS.length;
      const diffLevel = category === "f1" ? F1_DIFFICULTY_LEVELS[f1Tier] : undefined;
      const pace =
        category === "f1"
          ? [0.78, 0.88, 0.96, 1.01, 1.05][f1Tier]
          : 0.95 + 0.02 * (n % 4);
      if (diffLevel !== undefined) car.aiDifficultyLevel = diffLevel;
      const lane = ((n % 5) - 2) * 1.0;
      const sessionMode = n % 3 === 2 ? 0 : 1;
      const totalLaps = sessionMode === 1 ? 999 : 5;
      lineStart(car, id, 0.92);
      car.ers = 100;
      let time = 0;
      let k = 0;
      while (rec.laps.length < 1 && time < 320) {
        const clean = expertControls(car, track, pace, lane);
        const [fuel, ers] = expertModes(car, track, sessionMode, clean.boost);
        car.setup = { ...car.setup, fuelMix: FUEL_MIXES[fuel], ersLevel: ERS_MODE_LEVEL[ers] };
        // Occasional steering slips teach the clone how to get back on line.
        const slip = k % 240 < 8 && n % 2 === 1;
        const drive: Controls = slip ? { ...clean, steerAxis: k % 480 < 240 ? 0.8 : -0.8 } : clean;
        rec.record(
          DT,
          { car, track, others: [], sessionMode, weather: "dry", totalLaps, category, difficultyLevel: diffLevel },
          clean
        );
        car.update(DT, drive, track, totalLaps, time, [car], 0, "dry");
        time += DT;
        k++;
      }
      laps.push(...rec.laps);
    }
  }
  return { laps };
}

/** Contacts and run-offs in a six-car field. One touch counts once per pair per 3 s. */
function pack(category: AutonomousCategory, id: string, usePolicy: boolean) {
  const track = getTrack(id);
  Car.useAutonomousPolicy = usePolicy;
  let km = 0;
  let touches = 0;
  let incidents = 0;
  let redFlags = 0;
  let offRoadCars = 0;
  let offFrames = 0;
  let frames = 0;
  for (let grid = 0; grid < 4; grid++) {
    const cars = Array.from({ length: 6 }, (_, i) => makeCar(category, track, grid + i, i === 0));
    cars.forEach((c, i) => {
      const p = (((0.5 + grid * 0.13 - (i * 14) / track.totalLen) % 1) + 1) % 1;
      const at = lineAhead(getRacingLine(track), p, 0);
      const lat = Math.max(-(track.halfWidth - 2), Math.min(track.halfWidth - 2, at.offset + (i % 2 ? 3 : -3)));
      placeCar(c, track, p, Math.min(30, at.speed), lat);
      c.aiDifficultyMult = 1;
      if (category === "f1") {
        c.aiDifficulty = "legend";
        c.aiDifficultyLevel = 1.0;
      }
    });
    const bad = cars.map(() => false);
    const last = new Map<string, number>();
    for (let t = 0; t < 90; t += DT) {
      const controls = cars.map((c, i) => c.aiControls(track, cars, i, "dry", 3, false, false));
      cars.forEach((c, i) => {
        c.update(DT, controls[i], track, 3, t, cars, i, "dry");
        km += (Math.abs(c.speed) * DT) / 1000;
        if (offRoad(c)) {
          bad[i] = true;
          offFrames++;
        }
        frames++;
      });
      for (const ev of resolveCarCollisions(cars)) {
        if (ev.intensity <= VSC_HIT) continue;
        const key = cars
          .map((c, i) => ({ i, d: Math.hypot(c.x - ev.x, c.z - ev.z) }))
          .sort((a, b) => a.d - b.d)
          .slice(0, 2)
          .map((c) => c.i)
          .sort()
          .join("-");
        if (t - (last.get(key) ?? -9) > 3) {
          incidents++;
          if (ev.intensity > RED_FLAG_HIT) redFlags++;
        }
        last.set(key, t);
        touches++;
      }
    }
    offRoadCars += bad.filter(Boolean).length;
  }
  return {
    incidentsPer100km: (incidents / km) * 100,
    redFlagsPer100km: (redFlags / km) * 100,
    offRoadCarShare: offRoadCars / 24,
    offRoadTimeShare: offFrames / frames,
    km,
    touches,
  };
}

/**
 * Final check through the same code path as the game: Car.aiControls with the
 * exported weights loaded, at frame rate, solo and then in a six-car field.
 */
export function gameEvaluate(category: AutonomousCategory, weights: AutonomousPolicyWeights, only?: string[]) {
  const loaded = Car.autonomousController.runner.loadWeights({ ...weights, approvedTracks: trackIds(category) });
  if (!loaded.ok) throw new Error(loaded.error ?? "weights rejected");
  const out: Record<string, object> = {};
  for (const id of only?.length ? only : trackIds(category)) {
    // The oval's id starts with "nascar_", which is how the game picks that model.
    const track = getTrack(id);
    Car.useAutonomousPolicy = true;
    let solo = 0;
    let soloCrashes = 0;
    let best: number | null = null;
    const trace: number[][] = [];
    const tierNames = ["easy", "medium", "hard", "expert", "legend"] as const;
    for (let team = 0; team < 8; team++) {
      const car = makeCar(category, track, team, false);
      if (category === "f1") {
        // Test peak pace on first 3 runs and sweep all 5 difficulty tiers across remaining runs.
        const tier = team < 3 ? 4 : team % 5;
        car.aiDifficulty = tierNames[tier];
        car.aiDifficultyLevel = F1_DIFFICULTY_LEVELS[tier];
      }
      let crashed = false;
      const r = flyingLap(
        car,
        id,
        (timed) => car.aiControls(track, [car], 0, "dry", 999, false, timed),
        (c) => {
          if (offRoad(car)) crashed = true;
          if (team === 0) {
            const q = track.query(car.x, car.z, car.trackY);
            trace.push([q.progress * track.totalLen, car.speed, c.throttleAxis ?? 0, c.brakeAxis ?? 0]);
          }
        }
      );
      solo++;
      if (crashed || r.lapTime === null) soloCrashes++;
      else best = best === null ? r.lapTime : Math.min(best, r.lapTime);
    }

    // Race: six cars in a staggered grid for 90 s each, several grids. The same
    // test with the built-in driver shows what the game ships today.
    const policy = pack(category, id, true);
    const builtin = pack(category, id, false);
    Car.useAutonomousPolicy = false;
    out[id] = {
      soloCrashRate: soloCrashes / solo,
      bestLap: best,
      race: policy,
      builtinRace: builtin,
      trace,
    };
  }
  return { tracks: out };
}
