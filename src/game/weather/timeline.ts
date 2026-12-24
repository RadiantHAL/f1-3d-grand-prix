import { climateClassFor, climateFor, type Climate } from "./climate";
import { seededRng, subSeed } from "./rng";
import type { Day, DayPlan, ForecastShower, Level, Segment, Shower, Weekend, WeekendConfig } from "./types";
import { DAYS } from "./types";

export const DAY_MINUTES: Record<Day, number> = { fri: 150, sat: 130, sun: 120 };
/** Shortest time the sky stays in one state before stepping to the next. */
export const MIN_STEP_MINS = 4;

const between = (r: () => number, [lo, hi]: [number, number]): number => lo + r() * (hi - lo);

/** The radar's view of a day: showers it expects before anything has happened. */
function nominalShowers(r: () => number, c: Climate, minutes: number): Shower[] {
  if (r() >= c.rainDayChance) return [];
  const count = 1 + Math.floor(r() * c.maxShowers);
  const out: Shower[] = [];
  const slot = minutes / count;
  for (let i = 0; i < count; i++) {
    const start = Math.round(slot * i + r() * slot * 0.75);
    const end = Math.round(start + between(r, c.burstMins));
    out.push({ start, end, peak: r() < c.heavyChance ? 4 : 3 });
  }
  return out;
}

/** What really happens: each forecast shower can shift, change strength or miss, and new ones can pop up. */
function realise(r: () => number, c: Climate, nominal: Shower[], minutes: number, exact: boolean): {
  showers: Shower[];
  forecast: ForecastShower[];
} {
  if (exact) {
    return {
      showers: nominal.map((s) => ({ ...s })),
      forecast: nominal.map((s, i) => ({ ...s, probability: 1, actual: i })),
    };
  }
  const showers: Shower[] = [];
  const forecast: ForecastShower[] = nominal.map((s) => {
    const probability = Math.round((0.85 - c.uncertainty * 0.35 + r() * 0.15) * 100) / 100;
    if (r() < c.uncertainty * 0.22) return { ...s, probability, actual: null }; // misses the circuit
    const shift = Math.round((r() * 2 - 1) * 14 * c.uncertainty);
    const start = Math.max(0, s.start + shift);
    let peak = s.peak;
    if (r() < c.uncertainty * 0.35) peak = peak === 3 ? 4 : 3;
    showers.push({ start, end: start + (s.end - s.start), peak });
    return { ...s, probability, actual: showers.length - 1 };
  });
  if (r() < c.uncertainty * 0.18 * Math.min(1, c.rainDayChance * 2)) {
    const start = Math.round(r() * minutes * 0.8);
    showers.push({ start, end: Math.round(start + between(r, c.burstMins)), peak: 3 });
  }
  return { showers, forecast };
}

/** Minute-by-minute sky, limited to one step at a time and at most one step per MIN_STEP_MINS. */
function render(r: () => number, c: Climate, showers: Shower[], minutes: number, from: Level | null): Segment[] {
  const pickSky = (): Level => {
    let x = r() * (c.sky[0] + c.sky[1] + c.sky[2]);
    for (let i = 0; i < 3; i++) {
      x -= c.sky[i];
      if (x <= 0) return i as Level;
    }
    return 2;
  };
  let target = pickSky();
  if (from !== null) {
    // Days are linked: the morning picks up within two steps of last evening.
    const prev = Math.min(from, 2);
    target = Math.max(prev - 2, Math.min(prev + 2, target)) as Level;
  }
  let nextChange = between(r, c.spellMins);
  const segments: Segment[] = [];
  let level: Level | null = null;
  let held = MIN_STEP_MINS;
  for (let m = 0; m < minutes; m++) {
    if (m >= nextChange) {
      target = pickSky();
      nextChange = m + between(r, c.spellMins);
    }
    let want: Level = target;
    for (const s of showers) {
      // cloud builds before the rain arrives and hangs around after it
      if (m >= s.start && m < s.end) want = Math.max(want, s.peak) as Level;
      else if (m >= s.start - 2 * MIN_STEP_MINS && m < s.end + 2 * MIN_STEP_MINS) want = Math.max(want, 2) as Level;
    }
    if (level === null) {
      level = want;
      segments.push({ at: 0, level });
      continue;
    }
    held++;
    if (want !== level && held >= MIN_STEP_MINS) {
      level = (level + Math.sign(want - level)) as Level;
      segments.push({ at: m, level });
      held = 0;
    }
  }
  return segments;
}

const FIXED_LEVEL = { dry: 0, damp: 3, wet: 4 } as const;

export function generateWeekend(config: WeekendConfig): Weekend {
  const c = climateFor(config.trackId, config.model);
  const days = {} as Record<Day, DayPlan>;
  let last: Level | null = null;
  for (const day of DAYS) {
    const minutes = DAY_MINUTES[day];
    if (config.fixed) {
      const level = FIXED_LEVEL[config.fixed];
      const shower: Shower[] = level >= 3 ? [{ start: 0, end: minutes, peak: level as 3 | 4 }] : [];
      days[day] = {
        day, minutes, segments: [{ at: 0, level }], showers: shower,
        forecast: shower.map((s) => ({ ...s, probability: 1, actual: 0 })), rainChancePct: level >= 3 ? 100 : 0,
      };
      continue;
    }
    // Separate streams: both accuracy settings share the same nominal forecast for a seed.
    const stream = (what: string) => seededRng(subSeed(config.seed, `${config.trackId}:${day}:${what}`));
    const nominal = nominalShowers(stream("nominal"), c, minutes);
    const { showers, forecast } = realise(stream("actual"), c, nominal, minutes, config.accuracy === "perfect");
    const segments = render(stream("sky"), c, showers, minutes, last);
    last = segments[segments.length - 1].level;
    const rainChancePct =
      config.accuracy === "perfect"
        ? showers.length ? 100 : 0
        : forecast.length
          ? Math.round((1 - forecast.reduce((p, f) => p * (1 - f.probability), 1)) * 100)
          : Math.round(c.rainDayChance * c.uncertainty * 20);
    days[day] = { day, minutes, segments, showers, forecast, rainChancePct };
  }
  return { config: { ...config }, climate: climateClassFor(config.trackId), days };
}

export function levelAt(plan: DayPlan, minute: number): Level {
  let level = plan.segments[0].level;
  for (const s of plan.segments) {
    if (s.at > minute) break;
    level = s.level;
  }
  return level;
}

export function nextTransition(plan: DayPlan, minute: number): Segment | null {
  return plan.segments.find((s) => s.at > minute) ?? null;
}
