import { TIRE_SPECS, type TireCompound, type TrackWeather } from "../Car";
import { getCircuitWeatherProfile } from "./CircuitClimateProfiles";
import {
  DEFAULT_WEATHER_CONFIG,
  type TyreWeatherPhysics,
  type WeatherCondition,
  type WeatherConfig,
  type WeatherForecastEntry,
  type WeatherSectorState,
  type WeatherState,
} from "./types";

const CONDITION_ORDER: readonly WeatherCondition[] = [
  "sunny",
  "partly_cloudy",
  "overcast",
  "light_rain",
  "moderate_rain",
  "heavy_rain",
  "thunderstorm",
];

// Realistic Markov adjacency: prevents sunny -> thunderstorm jumps in one step
export const ALLOWED_TRANSITIONS: Record<WeatherCondition, readonly WeatherCondition[]> = {
  sunny: ["sunny", "partly_cloudy"],
  partly_cloudy: ["sunny", "partly_cloudy", "overcast", "fog"],
  overcast: ["partly_cloudy", "overcast", "light_rain", "fog"],
  fog: ["partly_cloudy", "overcast", "fog", "light_rain"],
  light_rain: ["overcast", "light_rain", "moderate_rain"],
  moderate_rain: ["light_rain", "moderate_rain", "heavy_rain"],
  heavy_rain: ["moderate_rain", "heavy_rain", "thunderstorm"],
  thunderstorm: ["heavy_rain", "moderate_rain"],
};

const TARGET_RAIN: Record<WeatherCondition, number> = {
  sunny: 0,
  partly_cloudy: 0,
  overcast: 0,
  fog: 0.05,
  light_rain: 0.30,
  moderate_rain: 0.62,
  heavy_rain: 0.88,
  thunderstorm: 1.0,
};

const TARGET_CLOUDS: Record<WeatherCondition, number> = {
  sunny: 0.08,
  partly_cloudy: 0.38,
  overcast: 0.82,
  fog: 0.90,
  light_rain: 0.88,
  moderate_rain: 0.95,
  heavy_rain: 1.0,
  thunderstorm: 1.0,
};

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function conditionToLegacyWeather(
  cond: WeatherCondition,
  wetness: number
): TrackWeather {
  if (
    cond === "heavy_rain" ||
    cond === "thunderstorm" ||
    cond === "moderate_rain" ||
    wetness >= 0.58
  ) {
    return "wet";
  }
  if (cond === "light_rain" || wetness >= 0.18) {
    return "damp";
  }
  return "dry";
}

export function computeTyreWeatherPhysics(
  compound: TireCompound,
  state: WeatherState,
  sectorIndex: 0 | 1 | 2 = 0
): TyreWeatherPhysics {
  const spec = TIRE_SPECS[compound];
  const sec = state.sectors[sectorIndex] ?? state.sectors[0];
  const wet = sec.wetness;
  const standing = sec.standingWater;

  // Interpolate grip smoothly across dry -> damp -> wet
  const baseGrip =
    wet <= 0.5
      ? spec.dryGrip + (spec.dampGrip - spec.dryGrip) * (wet * 2)
      : spec.dampGrip + (spec.wetGrip - spec.dampGrip) * ((wet - 0.5) * 2);

  // Aquaplaning rises sharply on slicks in standing water
  const isSlick = compound === "soft" || compound === "medium" || compound === "hard";
  const aquaplaningRisk = clamp(
    standing * (isSlick ? 1.35 : compound === "inter" ? 0.55 : 0.18),
    0,
    1
  );

  const gripMult = clamp(baseGrip * (1 - aquaplaningRisk * 0.42), 0.28, 1.25);
  const brakingDistMult = clamp(1 / Math.max(gripMult, 0.35), 0.85, 2.8);
  const corneringStability = clamp(gripMult * (1 - state.windSpeedKmh * 0.0025), 0.25, 1.0);
  const wearMult = clamp(
    spec.wearRate * (state.trackTempC > 36 ? 1.22 : state.trackTempC < 16 ? 0.85 : 1.0) *
      (wet < 0.15 && !isSlick ? 1.85 : 1.0),
    0.4,
    2.5
  );
  const windAeroDelta = clamp(
    (Math.cos((state.windDirectionDeg * Math.PI) / 180) * state.windSpeedKmh) / 280,
    -0.15,
    0.15
  );

  return {
    gripMult,
    aquaplaningRisk,
    brakingDistMult,
    corneringStability,
    wearMult,
    windAeroDelta,
  };
}

type Spell = [WeatherCondition, number]; // condition, seconds

/** RANDOM mode storm cells: fake-out shower, cloudburst, slick/inter crossover. */
const PATTERNS: Spell[][] = [
  [["overcast", 30], ["moderate_rain", 45], ["sunny", 100]],
  [["overcast", 18], ["heavy_rain", 60], ["overcast", 60]],
  [["light_rain", 22], ["overcast", 25], ["light_rain", 22], ["partly_cloudy", 70]],
  [["partly_cloudy", 70], ["sunny", 60]],
];

/** Race-scale seconds behind the +5/+10/+15 forecast slots. */
export const FORECAST_SECS = { 5: 30, 10: 60, 15: 90 } as const;

export type SurfaceWeather = "dry" | "damp" | "wet";

/** Hysteresis stops tyre calls flapping around a threshold. */
export function surfaceFromWetness(w: number, prev: SurfaceWeather): SurfaceWeather {
  if (w > 0.65 || (prev === "wet" && w > 0.55)) return "wet";
  if (w > 0.22 || (prev !== "dry" && w > 0.15)) return "damp";
  return "dry";
}

export function racingLineWetness(s: WeatherState): number {
  return s.sectors.reduce((sum, x) => sum + 1 - x.racingLineDryness, 0) / s.sectors.length;
}

export class DynamicWeatherEngine {
  private queue: Spell[] = [];

  private fillQueue(): void {
    while (this.queue.reduce((t, [, d]) => t + d, 0) < 180) {
      const p = PATTERNS[Math.floor(this.rng() * PATTERNS.length)];
      this.queue.push(...p.map(([c, d]): Spell => [c, d * (0.75 + this.rng() * 0.5)]));
    }
  }

  private cfg: WeatherConfig;
  private rng: () => number;
  private state: WeatherState;

  constructor(trackId = "monza_park", config?: Partial<WeatherConfig>) {
    this.cfg = { ...DEFAULT_WEATHER_CONFIG, ...(config ?? {}) };
    this.rng = mulberry32(this.cfg.seed);
    this.state = this.createInitialState(trackId, null);
  }

  public getState(): WeatherState {
    return this.state;
  }

  public getConfig(): WeatherConfig {
    return { ...this.cfg };
  }

  public configure(next: Partial<WeatherConfig>): void {
    this.cfg = { ...this.cfg, ...next };
    if (next.seed !== undefined) {
      this.rng = mulberry32(this.cfg.seed);
    }
    if (this.cfg.mode === "FIXED") {
      this.state.mode = "FIXED";
      this.state.condition = this.cfg.fixedCondition;
      this.state.targetCondition = this.cfg.fixedCondition;
      this.state.rainIntensity = TARGET_RAIN[this.cfg.fixedCondition];
      this.state.cloudCover = TARGET_CLOUDS[this.cfg.fixedCondition];
      this.state.legacyWeather = conditionToLegacyWeather(
        this.state.condition,
        this.state.trackWetness
      );
      this.refreshForecast();
    }
  }

  public startSession(trackId: string, seedOverride?: number): WeatherState {
    if (seedOverride !== undefined) {
      this.cfg.seed = seedOverride;
      this.rng = mulberry32(seedOverride);
    }
    const carry =
      this.cfg.sessionBehavior === "weekend_continuity" &&
      this.state.trackId === trackId
        ? this.state
        : null;
    this.state = this.createInitialState(trackId, carry);
    return this.state;
  }

  private createInitialState(
    trackId: string,
    carryOver: WeatherState | null
  ): WeatherState {
    const profile = getCircuitWeatherProfile(trackId);
    const startCond: WeatherCondition =
      this.cfg.mode === "FIXED"
        ? this.cfg.fixedCondition
        : carryOver
          ? carryOver.condition
          : this.sampleWeightedCondition(profile.probs);

    const initWet = carryOver ? carryOver.trackWetness : TARGET_RAIN[startCond] * 0.7;
    const mkSector = (id: 1 | 2 | 3, drain: number): WeatherSectorState => ({
      sectorId: id,
      wetness: carryOver ? carryOver.sectors[id - 1].wetness : initWet,
      standingWater: carryOver ? carryOver.sectors[id - 1].standingWater : Math.max(0, initWet - 0.55),
      racingLineDryness: carryOver ? carryOver.sectors[id - 1].racingLineDryness : 1 - initWet,
      drainageRate: drain,
    });

    const st: WeatherState = {
      seed: this.cfg.seed,
      trackId,
      mode: this.cfg.mode,
      condition: startCond,
      targetCondition: startCond,
      legacyWeather: conditionToLegacyWeather(startCond, initWet),
      elapsedSecs: carryOver ? carryOver.elapsedSecs : 0,
      eventRemainingSecs: this.rollEventDuration(),
      cloudCover: carryOver ? carryOver.cloudCover : TARGET_CLOUDS[startCond],
      rainIntensity: carryOver ? carryOver.rainIntensity : TARGET_RAIN[startCond],
      fogDensity: startCond === "fog" ? 0.65 : 0,
      humidityPct: carryOver ? carryOver.humidityPct : profile.baseHumidityPct,
      airTempC: carryOver ? carryOver.airTempC : profile.baseAirTempC,
      trackTempC: carryOver ? carryOver.trackTempC : profile.baseTrackTempC,
      windSpeedKmh: carryOver ? carryOver.windSpeedKmh : profile.baseWindKmh,
      windDirectionDeg: carryOver ? carryOver.windDirectionDeg : this.rng() * 360,
      trackWetness: initWet,
      sectors: [
        mkSector(1, profile.sectorDrainage[0]),
        mkSector(2, profile.sectorDrainage[1]),
        mkSector(3, profile.sectorDrainage[2]),
      ],
      forecast: [],
    };
    this.state = st;
    this.refreshForecast();
    return st;
  }

  private rollEventDuration(): number {
    const varScale =
      this.cfg.variability === "extreme"
        ? 0.5
        : this.cfg.variability === "unpredictable"
          ? 0.72
          : 1.0;
    const lo = this.cfg.minEventDurationSecs * varScale;
    const hi = this.cfg.maxEventDurationSecs * varScale;
    return lo + this.rng() * Math.max(5, hi - lo);
  }

  private sampleWeightedCondition(probs: Record<WeatherCondition, number>): WeatherCondition {
    const entries = Object.entries(probs) as Array<[WeatherCondition, number]>;
    const total = entries.reduce((s, [, p]) => s + Math.max(0, p), 0);
    let r = this.rng() * (total || 1);
    for (const [cond, p] of entries) {
      r -= Math.max(0, p);
      if (r <= 0) return cond;
    }
    return "sunny";
  }

  private pickNextCondition(cur: WeatherCondition): WeatherCondition {
    const profile = getCircuitWeatherProfile(this.state.trackId);
    const allowed = ALLOWED_TRANSITIONS[cur];
    const intensityBoost =
      this.cfg.intensity === "high" ? 1.45 : this.cfg.intensity === "low" ? 0.55 : 1.0;

    let total = 0;
    const weighted = allowed.map((c) => {
      const isRain = TARGET_RAIN[c] > 0.1;
      const w = Math.max(0.01, (profile.probs[c] ?? 0.05) * (isRain ? intensityBoost : 1.0));
      total += w;
      return { c, w };
    });

    let r = this.rng() * total;
    for (const item of weighted) {
      r -= item.w;
      if (r <= 0) return item.c;
    }
    return cur;
  }

  public update(dt: number, carsOnTrack = 1): WeatherState {
    if (!Number.isFinite(dt) || dt <= 0) return this.state;
    const s = this.state;
    const profile = getCircuitWeatherProfile(s.trackId);
    s.elapsedSecs += dt;

    if (this.cfg.mode !== "FIXED") {
      s.eventRemainingSecs -= dt;
      if (s.eventRemainingSecs <= 0) {
        if (this.cfg.mode === "RANDOM") {
          // Occasional cell shift: the queued storm changes, so old forecasts can miss
          if (this.rng() < 0.2) this.queue = [];
          this.fillQueue();
          const [next, secs] = this.queue.shift()!;
          s.condition = s.targetCondition = next;
          s.eventRemainingSecs = secs;
          this.fillQueue();
        } else {
          s.targetCondition = this.pickNextCondition(s.condition);
          s.condition = s.targetCondition;
          s.eventRemainingSecs = this.rollEventDuration();
        }
        this.refreshForecast();
      }
    }

    // Smoothly interpolate atmospheric variables
    const alpha = clamp(dt * 0.08, 0, 1);
    const rainTarget =
      TARGET_RAIN[s.condition] *
      (this.cfg.intensity === "high" ? 1.15 : this.cfg.intensity === "low" ? 0.72 : 1.0);
    s.rainIntensity += (clamp(rainTarget, 0, 1) - s.rainIntensity) * alpha;
    s.cloudCover += (TARGET_CLOUDS[s.condition] - s.cloudCover) * alpha;
    s.fogDensity += ((s.condition === "fog" ? 0.65 : 0) - s.fogDensity) * alpha;

    const airTarget = profile.baseAirTempC - s.rainIntensity * 7.5 - s.cloudCover * 2.0;
    const trackTarget = profile.baseTrackTempC - s.rainIntensity * 12.0 - s.cloudCover * 4.5;
    s.airTempC += (airTarget - s.airTempC) * clamp(dt * 0.04, 0, 1);
    s.trackTempC += (trackTarget - s.trackTempC) * clamp(dt * 0.04, 0, 1);

    const humTarget = clamp(profile.baseHumidityPct + s.rainIntensity * 28, 18, 99);
    s.humidityPct += (humTarget - s.humidityPct) * clamp(dt * 0.05, 0, 1);

    // Subtle wind evolution
    s.windDirectionDeg = (s.windDirectionDeg + (this.rng() - 0.5) * dt * 2.5 + 360) % 360;
    const windTarget = profile.baseWindKmh + (s.condition === "thunderstorm" ? 18 : s.rainIntensity * 6);
    s.windSpeedKmh += (windTarget - s.windSpeedKmh) * clamp(dt * 0.05, 0, 1);

    // Update per-sector wetness, standing water & racing-line drying
    const trafficDry = clamp(carsOnTrack / 22, 0, 1) * 0.009;
    let sumWet = 0;
    for (const sec of s.sectors) {
      if (s.rainIntensity > 0.05) {
        const gain = s.rainIntensity * 0.022 * dt * (1 / Math.max(0.5, sec.drainageRate));
        sec.wetness = clamp(sec.wetness + gain, 0, 1);
        if (sec.wetness > 0.52) {
          sec.standingWater = clamp(
            sec.standingWater + (sec.wetness - 0.52) * 0.03 * dt * s.rainIntensity,
            0,
            1
          );
        }
        // Ease toward the rain-soaked value so a restarting shower never snaps
        const gap = 1 - sec.wetness * 0.9 - sec.racingLineDryness;
        sec.racingLineDryness = clamp(sec.racingLineDryness + clamp(gap, -0.03 * dt, 0.03 * dt), 0, 1);
      } else {
        const evap =
          (0.006 + Math.max(0, s.trackTempC - 14) * 0.00035 + trafficDry) *
          sec.drainageRate *
          dt;
        sec.wetness = clamp(sec.wetness - evap, 0, 1);
        sec.standingWater = clamp(sec.standingWater - evap * 1.6, 0, 1);
        sec.racingLineDryness = clamp(sec.racingLineDryness + evap * 2, 0, 1);
      }
      sumWet += sec.wetness;
    }

    s.trackWetness = sumWet / s.sectors.length;
    s.legacyWeather = conditionToLegacyWeather(s.condition, s.trackWetness);
    return s;
  }

  public refreshForecast(): WeatherForecastEntry[] {
    if (!this.cfg.forecastEnabled) {
      this.state.forecast = [];
      return [];
    }
    const horizons: Array<5 | 10 | 15> = [5, 10, 15];
    const rainBase = TARGET_RAIN[this.state.condition];
    if (this.cfg.mode === "RANDOM") {
      this.fillQueue();
      this.state.forecast = horizons.map((mins, idx) => {
        let t = FORECAST_SECS[mins] - this.state.eventRemainingSecs;
        let cond = this.state.condition;
        for (let i = 0; t > 0 && i < this.queue.length; i++) {
          cond = this.queue[i][0];
          t -= this.queue[i][1];
        }
        return {
          horizonMins: mins,
          predictedCondition: cond,
          rainProbabilityPct: Math.round(clamp(TARGET_RAIN[cond] > 0.1 ? 0.55 + TARGET_RAIN[cond] * 0.4 : 0.12, 0, 0.95) * 100),
          confidencePct: 78 - idx * 17,
        };
      });
      return this.state.forecast;
    }
    const entries: WeatherForecastEntry[] = horizons.map((mins, idx) => {
      const uncertainty = 0.08 + idx * 0.14;
      const noise = (this.rng() - 0.5) * uncertainty;
      const rainProb = clamp(
        (rainBase > 0.1 ? 0.58 + rainBase * 0.35 : 0.12 + this.state.cloudCover * 0.32) + noise,
        0.02,
        0.98
      );
      const predicted: WeatherCondition =
        rainProb > 0.72
          ? "heavy_rain"
          : rainProb > 0.52
            ? "light_rain"
            : this.state.cloudCover > 0.55
              ? "overcast"
              : CONDITION_ORDER[idx === 0 && this.state.condition === "sunny" ? 0 : 1];
      return {
        horizonMins: mins,
        predictedCondition: predicted,
        rainProbabilityPct: Math.round(rainProb * 100),
        confidencePct: Math.max(38, 90 - idx * 18),
      };
    });
    this.state.forecast = entries;
    return entries;
  }

  /** Serialize weather state for authoritative multiplayer sync. */
  public serializeState(): WeatherState {
    return {
      ...this.state,
      sectors: [
        { ...this.state.sectors[0] },
        { ...this.state.sectors[1] },
        { ...this.state.sectors[2] },
      ],
      forecast: this.state.forecast.map((f) => ({ ...f })),
    };
  }

  /** Apply authoritative server/host weather state on multiplayer clients. */
  public applyServerState(remote: WeatherState): void {
    this.state = {
      ...remote,
      sectors: [
        { ...remote.sectors[0] },
        { ...remote.sectors[1] },
        { ...remote.sectors[2] },
      ],
      forecast: remote.forecast.map((f) => ({ ...f })),
    };
  }
}
