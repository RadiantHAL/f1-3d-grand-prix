import { type CarModelId } from "./CarCatalog";
import { type TireCompound, type TrackWeather } from "./Car";
import { type TrackId } from "./TrackPresets";

export type TimeOfDay = "dawn" | "day" | "sunset" | "night";
export type WeatherPreset = "sunny" | "cloudy" | "light_rain" | "heavy_rain" | "dynamic";

export interface CustomCarConfig {
  bodyStyle: CarModelId;
  primaryHex: string;
  secondaryHex: string;
  accentHex: string;
  helmetHex: string;
  carNumber: number;
  wingDownforce: number; // 1..10
  enginePower: number; // 0.85..1.20
  tireCompound: TireCompound;
}

export interface CustomTeamConfig {
  teamName: string;
  nationality: string;
  sponsor: string;
  budgetMillions: number;
}

export interface CustomDriverConfig {
  driverName: string;
  aiDifficulty: number; // 0.75..1.15
  aiAggression: number; // 0..1
}

export interface CustomTrackConfig {
  name: string;
  country: string;
  halfWidth: number; // 11..20
  controlPoints: [number, number][];
  includePitAndStands: boolean;
  drsEnabled: boolean;
}

export interface CustomWeatherConfig {
  preset: WeatherPreset;
  timeOfDay: TimeOfDay;
  trackTempC: number;
}

export interface CustomRaceRules {
  useCustomTrack: boolean;
  builtinTrackId: TrackId;
  laps: number; // 1..50
  includeQualifying: boolean;
  includeSprint: boolean;
  safetyCarEnabled: boolean;
  penaltiesEnabled: boolean;
  mandatoryPit: boolean;
}

export interface CustomPhysicsConfig {
  gripMult: number; // 0.7..1.3
  engineMult: number; // 0.7..1.3
  downforceMult: number; // 0.7..1.3
  tireWearMult: number; // 0..2.5
  steeringResponse: number; // 0.7..1.4
}

export interface CreatorProject {
  projectName: string;
  car: CustomCarConfig;
  team: CustomTeamConfig;
  driver: CustomDriverConfig;
  track: CustomTrackConfig;
  weather: CustomWeatherConfig;
  race: CustomRaceRules;
  physics: CustomPhysicsConfig;
}

export function weatherPresetToTrackWeather(preset: WeatherPreset): TrackWeather {
  if (preset === "light_rain") return "damp";
  if (preset === "heavy_rain") return "wet";
  if (preset === "dynamic") {
    const r = Math.random();
    return r < 0.5 ? "dry" : r < 0.8 ? "damp" : "wet";
  }
  return "dry";
}

export function defaultCreatorProject(): CreatorProject {
  return {
    projectName: "My F1 Universe",
    car: {
      bodyStyle: "rossa",
      primaryHex: "#e11d48",
      secondaryHex: "#1e293b",
      accentHex: "#facc15",
      helmetHex: "#38bdf8",
      carNumber: 77,
      wingDownforce: 6,
      enginePower: 1.04,
      tireCompound: "soft",
    },
    team: {
      teamName: "Apex Custom GP",
      nationality: "International",
      sponsor: "ANTIGRAVITY",
      budgetMillions: 25,
    },
    driver: {
      driverName: "CUSTOM ONE",
      aiDifficulty: 0.95,
      aiAggression: 0.5,
    },
    track: {
      name: "Custom Grand Prix",
      country: "Sandbox",
      halfWidth: 15,
      controlPoints: [
        [-120, 95],
        [20, 95],
        [155, 90],
        [195, 45],
        [145, 0],
        [190, -60],
        [110, -110],
        [-20, -100],
        [-145, -105],
        [-195, -45],
        [-140, 15],
        [-180, 65],
      ],
      includePitAndStands: true,
      drsEnabled: true,
    },
    weather: {
      preset: "sunny",
      timeOfDay: "day",
      trackTempC: 32,
    },
    race: {
      useCustomTrack: true,
      builtinTrackId: "monza_park",
      laps: 5,
      includeQualifying: true,
      includeSprint: false,
      safetyCarEnabled: true,
      penaltiesEnabled: true,
      mandatoryPit: false,
    },
    physics: {
      gripMult: 1.0,
      engineMult: 1.0,
      downforceMult: 1.0,
      tireWearMult: 1.0,
      steeringResponse: 1.0,
    },
  };
}
