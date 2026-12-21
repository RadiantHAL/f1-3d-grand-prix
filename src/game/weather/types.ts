import type { TrackWeather } from "../Car";

export type WeatherMode = "FIXED" | "DYNAMIC" | "RANDOM";
export type WeatherIntensity = "low" | "medium" | "high";
export type WeatherVariability = "realistic" | "unpredictable" | "extreme";
export type SessionWeatherBehavior = "independent" | "weekend_continuity";

export type WeatherCondition =
  | "sunny"
  | "partly_cloudy"
  | "overcast"
  | "light_rain"
  | "moderate_rain"
  | "heavy_rain"
  | "thunderstorm"
  | "fog";

export interface WeatherProbabilities {
  sunny: number;
  partly_cloudy: number;
  overcast: number;
  light_rain: number;
  moderate_rain: number;
  heavy_rain: number;
  fog: number;
  thunderstorm: number;
}

export interface WeatherConfig {
  mode: WeatherMode;
  fixedCondition: WeatherCondition;
  intensity: WeatherIntensity;
  variability: WeatherVariability;
  forecastEnabled: boolean;
  sessionBehavior: SessionWeatherBehavior;
  seed: number;
  minEventDurationSecs: number;
  maxEventDurationSecs: number;
}

export const DEFAULT_WEATHER_CONFIG: WeatherConfig = {
  mode: "RANDOM",
  fixedCondition: "sunny",
  intensity: "medium",
  variability: "realistic",
  forecastEnabled: true,
  sessionBehavior: "weekend_continuity",
  seed: 202601,
  minEventDurationSecs: 45,
  maxEventDurationSecs: 140,
};

export interface WeatherSectorState {
  sectorId: 1 | 2 | 3;
  wetness: number; // 0..1
  standingWater: number; // 0..1
  racingLineDryness: number; // 0..1 (1 = dry line)
  drainageRate: number; // relative multiplier
}

export interface WeatherForecastEntry {
  horizonMins: 5 | 10 | 15;
  predictedCondition: WeatherCondition;
  rainProbabilityPct: number;
  confidencePct: number;
}

export interface WeatherState {
  seed: number;
  trackId: string;
  mode: WeatherMode;
  condition: WeatherCondition;
  targetCondition: WeatherCondition;
  legacyWeather: TrackWeather;
  elapsedSecs: number;
  eventRemainingSecs: number;
  cloudCover: number; // 0..1
  rainIntensity: number; // 0..1
  fogDensity: number; // 0..1
  humidityPct: number; // 0..100
  airTempC: number;
  trackTempC: number;
  windSpeedKmh: number;
  windDirectionDeg: number; // 0..360
  trackWetness: number; // 0..1 average
  sectors: [WeatherSectorState, WeatherSectorState, WeatherSectorState];
  forecast: WeatherForecastEntry[];
}

export interface TyreWeatherPhysics {
  gripMult: number;
  aquaplaningRisk: number; // 0..1
  brakingDistMult: number; // >= 1
  corneringStability: number; // 0..1
  wearMult: number;
  windAeroDelta: number; // -0.15..0.15
}
