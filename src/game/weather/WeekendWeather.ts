import { climateFor, NIGHT_COOLING_C, type Climate } from "./climate";
import { generateWeekend, levelAt, nextTransition } from "./timeline";
import { dryingLine, initialCondition, stepCondition, surfaceCall, type SurfaceCall, type TrackCondition } from "./trackState";
import { INTER_ABOVE, SLICK_BELOW } from "./strategy";
import { SKY_LABEL, SKY_STATES, type Day, type DayPlan, type Level, type Weekend, type WeekendConfig } from "./types";

/** Each game session stands for a full-length F1 session: where in its day it sits and how long it is. */
export const SESSION_SLOTS: Record<string, { day: Day; start: number; mins: number }> = {
  practice: { day: "fri", start: 0, mins: 60 },
  sprint_quali: { day: "fri", start: 100, mins: 45 },
  sprint_race: { day: "sat", start: 0, mins: 35 },
  quali: { day: "sat", start: 55, mins: 60 },
  quali_q1: { day: "sat", start: 55, mins: 18 },
  quali_q2: { day: "sat", start: 80, mins: 15 },
  quali_q3: { day: "sat", start: 102, mins: 12 },
  gp_race: { day: "sun", start: 0, mins: 95 },
};
const STEP_MINS = 0.1;

export interface ForecastView {
  inMins: number; // until it starts (0 if it should be raining already)
  endsInMins: number;
  windowMins: number; // +/- on the start
  heavy: boolean;
  probability: number;
}

export interface WeatherSnapshot {
  seed: number;
  model: string;
  accuracy: string;
  session: string;
  clockMins: number;
  sky: string;
  wetnessPct: number;
  lineWetnessPct: number;
  dryingLinePct: number;
  standingWaterPct: number;
  airC: number;
  trackC: number;
  drs: "ENABLED" | "DISABLED";
  next: { inMins: number; sky: string } | null;
}

/**
 * The one object the game talks to: holds the weekend plan, the session clock and the
 * state of the road. Integrates in fixed steps so results don't depend on frame rate.
 */
export class WeekendWeather {
  public readonly weekend: Weekend;
  public readonly climate: Climate;
  public condition: TrackCondition;
  public surface: SurfaceCall = "dry";
  private session = "practice";
  private plan: DayPlan;
  private minute = 0; // minutes into the day
  private carry = 0;
  private weatherMinsPerSec = 1;
  private alerted = new Set<string>();

  constructor(config: WeekendConfig) {
    this.weekend = generateWeekend(config);
    this.climate = climateFor(config.trackId, config.model);
    this.plan = this.weekend.days.fri;
    this.condition = this.startingCondition("practice");
    this.surface = surfaceCall(this.condition, "dry");
  }

  public get config(): WeekendConfig {
    return this.weekend.config;
  }

  private slot(session: string) {
    return SESSION_SLOTS[session] ?? SESSION_SLOTS.gp_race;
  }

  /** The road as the session opens: whatever the day's earlier weather left behind. */
  private startingCondition(session: string): TrackCondition {
    const slot = this.slot(session);
    const plan = this.weekend.days[slot.day];
    const fixed = this.config.fixed;
    // Cool venues stay damp overnight if the previous evening was wet.
    const before = slot.day === "sat" ? this.weekend.days.fri : slot.day === "sun" ? this.weekend.days.sat : null;
    const overnight = before && levelAt(before, before.minutes) >= 3 ? Math.max(0, 0.35 - this.climate.dryRate * 0.18) : 0;
    const cond = initialCondition(this.climate, levelAt(plan, 0), fixed === "damp" ? 0.45 : fixed === "wet" ? 0.9 : overnight);
    for (let m = 0; m < slot.start && !fixed; m += 0.5) stepCondition(cond, this.climate, levelAt(plan, m), 0.5, 0.4);
    return cond;
  }

  /** `gameSeconds` is how long the session lasts on screen; weather time is scaled to fit it. */
  public startSession(session: string, gameSeconds: number): void {
    const slot = this.slot(session);
    this.session = session;
    this.plan = this.weekend.days[slot.day];
    this.minute = slot.start;
    this.carry = 0;
    this.weatherMinsPerSec = slot.mins / Math.max(30, gameSeconds);
    this.alerted.clear();
    this.condition = this.startingCondition(session);
    this.surface = surfaceCall(this.condition, "dry");
  }

  public get clockMins(): number {
    return this.minute - this.slot(this.session).start;
  }

  public get level(): Level {
    return levelAt(this.plan, this.minute);
  }

  public get sky(): string {
    return SKY_LABEL[SKY_STATES[this.level]];
  }

  public toWeatherMins(gameSeconds: number): number {
    return gameSeconds * this.weatherMinsPerSec;
  }

  public update(gameSeconds: number, carsOnTrack: number): void {
    if (!(gameSeconds > 0)) return;
    this.carry += this.toWeatherMins(gameSeconds);
    const slot = this.slot(this.session);
    const drop = NIGHT_COOLING_C[this.config.trackId] ?? 0;
    while (this.carry >= STEP_MINS) {
      this.carry -= STEP_MINS;
      this.minute += STEP_MINS;
      const night = drop * Math.min(1, Math.max(0, (this.minute - slot.start) / slot.mins));
      stepCondition(this.condition, this.climate, this.level, STEP_MINS, carsOnTrack / 22, night);
    }
    this.surface = surfaceCall(this.condition, this.surface);
  }

  /** Catches the weather up to `gameSeconds` into the session (never runs it backwards). */
  public syncElapsed(gameSeconds: number, carsOnTrack: number): void {
    const behind = this.slot(this.session).start + this.toWeatherMins(gameSeconds) - this.minute - this.carry;
    if (behind > 0.5) this.update(behind / this.weatherMinsPerSec, carsOnTrack);
  }

  /** Rain still to come (or falling), as the radar currently sees it. */
  public forecast(): ForecastView[] {
    const now = this.minute;
    const exact = this.config.accuracy === "perfect";
    const out: ForecastView[] = [];
    for (const f of this.plan.forecast) {
      const real = f.actual === null ? null : this.plan.showers[f.actual];
      let { start, end } = f;
      let heavy = f.peak === 4;
      if (real) {
        // The radar sharpens as the cell gets closer, without ever being certain early.
        const trust = exact || now >= real.start ? 1 : Math.max(0, Math.min(0.7, 1 - (f.start - now) / 30));
        start = f.start + (real.start - f.start) * trust;
        end = f.end + (real.end - f.end) * trust;
        if (trust > 0.5) heavy = real.peak === 4;
      } else if (now > f.end) {
        continue; // it never came
      }
      if (end <= now) continue;
      const away = Math.max(0, start - now);
      const raining = !!real && now >= real.start;
      out.push({
        inMins: away,
        endsInMins: end - now,
        windowMins: exact || raining ? 0 : Math.round(1 + this.climate.uncertainty * Math.min(14, away * 0.4)),
        heavy,
        probability: exact || raining ? 1 : f.probability,
      });
    }
    return out.sort((a, b) => a.inMins - b.inMins);
  }

  /** One line for the pit wall screens. */
  public forecastText(): string {
    const f = this.forecast()[0];
    if (!f) return `No rain expected • ${this.sky}`;
    const kind = f.heavy ? "Heavy rain" : "Light rain";
    const pct = `${Math.round(f.probability * 100)}%`;
    if (f.inMins <= 0.5) return `${kind}${this.condition.rain > 0.05 ? "" : " due"} • ends ~${Math.ceil(f.endsInMins)} min`;
    const window = f.windowMins ? ` ±${f.windowMins}` : "";
    return `${kind} ${pct} in ~${Math.ceil(f.inMins)}${window} min`;
  }

  /** New engineer messages: rain arriving or leaving 5-15 minutes out, and tyre crossover points. */
  public pollAlerts(): string[] {
    const out: string[] = [];
    const say = (key: string, text: string): void => {
      if (!this.alerted.has(key)) {
        this.alerted.add(key);
        out.push(text);
      }
    };
    const c = this.condition;
    this.forecast().forEach((f) => {
      const key = String(Math.round((this.minute + f.inMins) / 20));
      const chance = this.config.accuracy === "perfect" ? "" : ` ${Math.round(f.probability * 100)} percent chance.`;
      if (c.rain < 0.05 && f.inMins > 2 && f.inMins <= 15) {
        say(`in${key}`, `${f.heavy ? "Heavy rain" : "Rain"} expected in about ${Math.round(f.inMins)} minutes.${chance}`);
      }
      if (c.rain > 0.2 && f.inMins <= 0.5 && f.endsInMins >= 3 && f.endsInMins <= 12) {
        say(`out${Math.round((this.minute + f.endsInMins) / 20)}`, `This shower should clear in about ${Math.round(f.endsInMins)} minutes.`);
      }
    });
    if (c.rain > 0.08 && !this.forecast().some((f) => f.inMins <= 2)) {
      say(`surprise${Math.round(this.minute / 30)}`, "That rain was not on the radar. Be careful out there.");
    }
    // Crossovers, projected from how fast the line is changing right now.
    if (c.rain > 0.1 && c.lineWetness < INTER_ABOVE && c.lineWetness > 0.06) {
      say("toInter", "Track is getting greasy. Intermediate crossover is coming.");
    }
    if (c.rain < 0.05 && c.lineWetness < SLICK_BELOW + 0.12 && c.lineWetness > SLICK_BELOW && c.wetness > 0.15) {
      say("toSlick", "Dry line is forming. Slick crossover is only a few minutes away.");
      this.alerted.delete("toInter");
    }
    if (c.lineWetness > 0.6 && c.rain > 0.6) say("toWet", "Standing water building. Full wets are the tyre now.");
    return out;
  }

  public snapshot(): WeatherSnapshot {
    const c = this.condition;
    const next = nextTransition(this.plan, this.minute);
    const pct = (v: number) => Math.round(v * 100);
    return {
      seed: this.config.seed,
      model: this.config.fixed ? `fixed ${this.config.fixed}` : this.config.model,
      accuracy: this.config.accuracy,
      session: this.session,
      clockMins: Math.round(this.clockMins * 10) / 10,
      sky: this.sky,
      wetnessPct: pct(c.wetness),
      lineWetnessPct: pct(c.lineWetness),
      dryingLinePct: pct(dryingLine(c)),
      standingWaterPct: pct(c.standingWater),
      airC: Math.round(c.airC * 10) / 10,
      trackC: Math.round(c.trackC * 10) / 10,
      drs: c.drsDisabled ? "DISABLED" : "ENABLED",
      next: next
        ? { inMins: Math.round((next.at - this.minute) * 10) / 10, sky: SKY_LABEL[SKY_STATES[next.level]] }
        : null,
    };
  }

  /** For saves and multiplayer: the plan comes back from the config, this restores the clock and road. */
  public exportState(): { session: string; minute: number; scale: number; condition: TrackCondition } {
    return { session: this.session, minute: this.minute, scale: this.weatherMinsPerSec, condition: { ...this.condition } };
  }

  public importState(s: { session: string; minute: number; scale: number; condition: TrackCondition }): void {
    this.session = s.session;
    this.plan = this.weekend.days[this.slot(s.session).day];
    this.minute = s.minute;
    this.weatherMinsPerSec = s.scale;
    this.carry = 0;
    this.condition = { ...s.condition };
    this.surface = surfaceCall(this.condition, this.surface);
  }
}
