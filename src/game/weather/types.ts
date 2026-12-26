/** Sky/rain states, ordered. Weather only ever moves one step along this list. */
export const SKY_STATES = ["clear", "light_cloud", "overcast", "light_rain", "heavy_rain"] as const;
export type SkyState = (typeof SKY_STATES)[number];
export type Level = 0 | 1 | 2 | 3 | 4;

export const SKY_LABEL: Record<SkyState, string> = {
  clear: "Clear",
  light_cloud: "Light Cloud",
  overcast: "Overcast",
  light_rain: "Light Rain",
  heavy_rain: "Heavy Rain",
};

export type WeatherModel = "realistic" | "chaos";
export type ForecastAccuracy = "perfect" | "approximate";
export type FixedSurface = "dry" | "damp" | "wet";
export type Day = "fri" | "sat" | "sun";
export const DAYS: readonly Day[] = ["fri", "sat", "sun"];
export type ClimateClass = "changeable" | "arid" | "humid" | "cool" | "temperate";

export interface WeekendConfig {
  seed: number;
  trackId: string;
  model: WeatherModel;
  accuracy: ForecastAccuracy;
  /** Forces one condition all weekend (the Dry / Damp / Wet choices). */
  fixed?: FixedSurface | null;
}

/** A shower in minutes from the start of its day. `peak` is 3 (light) or 4 (heavy). */
export interface Shower {
  start: number;
  end: number;
  peak: 3 | 4;
}

export interface ForecastShower extends Shower {
  probability: number; // 0..1
  /** Index of the shower that really happens, or null if it misses the circuit. */
  actual: number | null;
}

export interface Segment {
  at: number; // minutes from the start of the day
  level: Level;
}

export interface DayPlan {
  day: Day;
  minutes: number;
  segments: Segment[];
  showers: Shower[]; // what actually happens
  forecast: ForecastShower[]; // what the radar says beforehand
  rainChancePct: number;
}

export interface Weekend {
  config: WeekendConfig;
  climate: ClimateClass;
  days: Record<Day, DayPlan>;
}
