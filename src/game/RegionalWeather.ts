import { type TrackWeather } from "./Car";

export interface RegionalClimate {
  regionName: string;
  climateLabel: string;
  realLengthKm: number;
  dryChance: number;
  dampChance: number;
  wetChance: number;
  trackTempC: Record<TrackWeather, number>;
  airTempC: Record<TrackWeather, number>;
  shiftIntervalSecs: number;
  forecastNote: string;
}

export const REGIONAL_CLIMATES: Record<string, RegionalClimate> = {
  monza_park: {
    regionName: "Lombardy, Italy",
    climateLabel: "Mediterranean Warm",
    realLengthKm: 5.793,
    dryChance: 0.72,
    dampChance: 0.2,
    wetChance: 0.08,
    trackTempC: { dry: 36, damp: 26, wet: 21 },
    airTempC: { dry: 28, damp: 22, wet: 18 },
    shiftIntervalSecs: 42,
    forecastNote: "Warm late-summer air; isolated passing cloud.",
  },
  yas_twilight: {
    regionName: "Abu Dhabi, UAE",
    climateLabel: "Desert Twilight",
    realLengthKm: 5.281,
    dryChance: 0.92,
    dampChance: 0.06,
    wetChance: 0.02,
    trackTempC: { dry: 38, damp: 29, wet: 24 },
    airTempC: { dry: 31, damp: 25, wet: 21 },
    shiftIntervalSecs: 60,
    forecastNote: "Arid twilight desert; rain extremely rare.",
  },
  monte_azur: {
    regionName: "Monaco",
    climateLabel: "Riviera Coastal",
    realLengthKm: 3.337,
    dryChance: 0.76,
    dampChance: 0.16,
    wetChance: 0.08,
    trackTempC: { dry: 33, damp: 24, wet: 19 },
    airTempC: { dry: 26, damp: 21, wet: 17 },
    shiftIntervalSecs: 46,
    forecastNote: "Coastal sea breeze; brief harbor showers possible.",
  },
  sakura_alps: {
    regionName: "Suzuka, Japan",
    climateLabel: "Mountain Temperate",
    realLengthKm: 5.807,
    dryChance: 0.48,
    dampChance: 0.3,
    wetChance: 0.22,
    trackTempC: { dry: 29, damp: 21, wet: 16 },
    airTempC: { dry: 22, damp: 17, wet: 14 },
    shiftIntervalSecs: 30,
    forecastNote: "Fast-moving coastal front; high humidity.",
  },
  silver_moor: {
    regionName: "Northamptonshire, UK",
    climateLabel: "Maritime Overcast",
    realLengthKm: 5.891,
    dryChance: 0.38,
    dampChance: 0.36,
    wetChance: 0.26,
    trackTempC: { dry: 25, damp: 19, wet: 15 },
    airTempC: { dry: 19, damp: 15, wet: 12 },
    shiftIntervalSecs: 24,
    forecastNote: "Changeable British skies; frequent shower cells.",
  },
  inter_hills: {
    regionName: "São Paulo, Brazil",
    climateLabel: "Tropical Highland",
    realLengthKm: 4.309,
    dryChance: 0.5,
    dampChance: 0.22,
    wetChance: 0.28,
    trackTempC: { dry: 39, damp: 26, wet: 21 },
    airTempC: { dry: 29, damp: 22, wet: 18 },
    shiftIntervalSecs: 26,
    forecastNote: "Hot tarmac; sudden afternoon downpours likely.",
  },
  spa_francorchamps: {
    regionName: "Ardennes, Belgium",
    climateLabel: "Ardennes Microclimate",
    realLengthKm: 7.004,
    dryChance: 0.46,
    dampChance: 0.28,
    wetChance: 0.26,
    trackTempC: { dry: 24, damp: 18, wet: 14 },
    airTempC: { dry: 19, damp: 15, wet: 12 },
    shiftIntervalSecs: 24,
    forecastNote: "Unpredictable Ardennes rain cells; sector-by-sector variation.",
  },
  red_bull_ring: {
    regionName: "Styria, Austria",
    climateLabel: "Alpine Summer",
    realLengthKm: 4.318,
    dryChance: 0.62,
    dampChance: 0.24,
    wetChance: 0.14,
    trackTempC: { dry: 32, damp: 22, wet: 17 },
    airTempC: { dry: 24, damp: 18, wet: 14 },
    shiftIntervalSecs: 34,
    forecastNote: "Crisp alpine air; afternoon mountain showers possible.",
  },
  cota_austin: {
    regionName: "Austin, Texas",
    climateLabel: "Texas Hill Country",
    realLengthKm: 5.513,
    dryChance: 0.80,
    dampChance: 0.14,
    wetChance: 0.06,
    trackTempC: { dry: 40, damp: 28, wet: 22 },
    airTempC: { dry: 30, damp: 23, wet: 19 },
    shiftIntervalSecs: 46,
    forecastNote: "Warm, gusty plains breeze across Turn 1 and the Esses.",
  },
  zandvoort_dunes: {
    regionName: "North Holland, NL",
    climateLabel: "North Sea Coastal",
    realLengthKm: 4.259,
    dryChance: 0.54,
    dampChance: 0.28,
    wetChance: 0.18,
    trackTempC: { dry: 26, damp: 20, wet: 16 },
    airTempC: { dry: 20, damp: 16, wet: 13 },
    shiftIntervalSecs: 28,
    forecastNote: "Brisk coastal wind off the North Sea with passing showers.",
  },
  marina_bay: {
    regionName: "Marina Bay, Singapore",
    climateLabel: "Tropical Night",
    realLengthKm: 4.94,
    dryChance: 0.6,
    dampChance: 0.2,
    wetChance: 0.2,
    trackTempC: { dry: 34, damp: 28, wet: 26 },
    airTempC: { dry: 30, damp: 27, wet: 25 },
    shiftIntervalSecs: 30,
    forecastNote: "Humid night air; tropical downpours can arrive quickly.",
  },
};

const DEFAULT_CLIMATE: RegionalClimate = {
  regionName: "International Circuit",
  climateLabel: "Temperate",
  realLengthKm: 5.2,
  dryChance: 0.65,
  dampChance: 0.22,
  wetChance: 0.13,
  trackTempC: { dry: 33, damp: 24, wet: 19 },
  airTempC: { dry: 25, damp: 20, wet: 16 },
  shiftIntervalSecs: 36,
  forecastNote: "Moderate conditions with occasional cloud cover.",
};

export function getRegionalClimate(trackId: string): RegionalClimate {
  return REGIONAL_CLIMATES[trackId] ?? DEFAULT_CLIMATE;
}

export function rollRegionalWeather(trackId: string): TrackWeather {
  const c = getRegionalClimate(trackId);
  const r = Math.random();
  if (r < c.dryChance) return "dry";
  if (r < c.dryChance + c.dampChance) return "damp";
  return "wet";
}
