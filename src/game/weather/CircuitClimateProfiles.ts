import { getRegionalClimate } from "../RegionalWeather";
import type { WeatherProbabilities } from "./types";

export interface CircuitWeatherProfile {
  trackId: string;
  regionName: string;
  probs: WeatherProbabilities;
  baseAirTempC: number;
  baseTrackTempC: number;
  baseHumidityPct: number;
  baseWindKmh: number;
  sectorDrainage: [number, number, number]; // S1, S2, S3
}

const DEFAULT_PROBS: WeatherProbabilities = {
  sunny: 0.30,
  partly_cloudy: 0.15,
  overcast: 0.10,
  light_rain: 0.20,
  moderate_rain: 0.12,
  heavy_rain: 0.07,
  fog: 0.03,
  thunderstorm: 0.03,
};

const CIRCUIT_OVERRIDES: Record<string, Partial<CircuitWeatherProfile>> = {
  silver_moor: {
    probs: { sunny: 0.14, partly_cloudy: 0.18, overcast: 0.20, light_rain: 0.22, moderate_rain: 0.14, heavy_rain: 0.06, fog: 0.04, thunderstorm: 0.02 },
    baseHumidityPct: 74,
    baseWindKmh: 22,
    sectorDrainage: [1.0, 0.85, 1.05],
  },
  spa_francorchamps: {
    probs: { sunny: 0.16, partly_cloudy: 0.16, overcast: 0.16, light_rain: 0.20, moderate_rain: 0.14, heavy_rain: 0.09, fog: 0.05, thunderstorm: 0.04 },
    baseHumidityPct: 78,
    baseWindKmh: 18,
    sectorDrainage: [1.1, 0.72, 0.95], // Eau Rouge/Pouhon variations
  },
  yas_twilight: {
    probs: { sunny: 0.78, partly_cloudy: 0.14, overcast: 0.05, light_rain: 0.02, moderate_rain: 0.008, heavy_rain: 0.002, fog: 0.0, thunderstorm: 0.0 },
    baseHumidityPct: 38,
    baseWindKmh: 14,
    sectorDrainage: [1.0, 1.0, 1.0],
  },
  bahrain: {
    probs: { sunny: 0.82, partly_cloudy: 0.12, overcast: 0.04, light_rain: 0.015, moderate_rain: 0.005, heavy_rain: 0.0, fog: 0.0, thunderstorm: 0.0 },
    baseHumidityPct: 32,
    baseWindKmh: 19,
    sectorDrainage: [1.05, 1.0, 1.0],
  },
  singapore: {
    probs: { sunny: 0.18, partly_cloudy: 0.22, overcast: 0.16, light_rain: 0.14, moderate_rain: 0.12, heavy_rain: 0.10, fog: 0.01, thunderstorm: 0.07 },
    baseHumidityPct: 86,
    baseWindKmh: 11,
    sectorDrainage: [0.85, 0.80, 0.90],
  },
  monte_azur: {
    probs: { sunny: 0.48, partly_cloudy: 0.22, overcast: 0.12, light_rain: 0.10, moderate_rain: 0.05, heavy_rain: 0.02, fog: 0.01, thunderstorm: 0.0 },
    baseHumidityPct: 60,
    baseWindKmh: 15,
    sectorDrainage: [0.95, 0.88, 1.0],
  },
  sakura_alps: {
    probs: { sunny: 0.24, partly_cloudy: 0.20, overcast: 0.16, light_rain: 0.18, moderate_rain: 0.11, heavy_rain: 0.06, fog: 0.03, thunderstorm: 0.02 },
    baseHumidityPct: 72,
    baseWindKmh: 16,
    sectorDrainage: [0.95, 0.90, 1.05],
  },
  inter_hills: {
    probs: { sunny: 0.28, partly_cloudy: 0.18, overcast: 0.12, light_rain: 0.14, moderate_rain: 0.11, heavy_rain: 0.09, fog: 0.02, thunderstorm: 0.06 },
    baseHumidityPct: 70,
    baseWindKmh: 14,
    sectorDrainage: [1.05, 0.82, 0.95],
  },
};

export function getCircuitWeatherProfile(trackId: string): CircuitWeatherProfile {
  const base = getRegionalClimate(trackId);
  const ov = CIRCUIT_OVERRIDES[trackId];
  return {
    trackId,
    regionName: base.regionName,
    probs: ov?.probs ?? DEFAULT_PROBS,
    baseAirTempC: ov?.baseAirTempC ?? base.airTempC.dry,
    baseTrackTempC: ov?.baseTrackTempC ?? base.trackTempC.dry,
    baseHumidityPct: ov?.baseHumidityPct ?? 58,
    baseWindKmh: ov?.baseWindKmh ?? 14,
    sectorDrainage: ov?.sectorDrainage ?? [1.0, 0.95, 1.0],
  };
}
