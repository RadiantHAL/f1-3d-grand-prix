import type { TireCompound, TrackWeather } from "../Car";
import type { EngineerPersona } from "../RaceEngineerAI";

export type RadioPriority = "CRITICAL" | "HIGH" | "NORMAL" | "LOW";

export type FlagKind =
  | "GREEN"
  | "YELLOW"
  | "DOUBLE_YELLOW"
  | "RED"
  | "BLUE"
  | "BLACK"
  | "SC"
  | "VSC"
  | "CHECKERED";

export interface EngineerVehicleTelemetry {
  speedKmh: number;
  rpmRatio: number | null;
  gear: number;
  throttlePct: number | null;
  brakePct: number | null;
  engineTempC: number | null;
  brakeTempC: number | null;
  frontWingDamagePct: number;
  rearWingDamagePct: number;
  suspensionDamagePct: number;
  fuelPct: number | null;
}

export interface EngineerTyreTelemetry {
  compound: TireCompound;
  nextCompound: TireCompound;
  wearPct: number;
  flTempC: number | null;
  frTempC: number | null;
  rlTempC: number | null;
  rrTempC: number | null;
  flWearPct: number | null;
  frWearPct: number | null;
  rlWearPct: number | null;
  rrWearPct: number | null;
  pressurePsi: number | null;
  estimatedLifeLaps: number | null;
}

export interface EngineerRaceTelemetry {
  sessionKind: "garage" | "timed" | "race";
  lap: number;
  totalLaps: number;
  position: number;
  totalCars: number;
  gapToLeaderSecs: number | null;
  gapAheadSecs: number | null;
  gapBehindSecs: number | null;
  lastLapSecs: number | null;
  bestLapSecs: number | null;
  sectorTimesSecs: [number | null, number | null, number | null];
  penaltySecs: number;
  pitRequested: boolean;
  inPitLane: boolean;
  pitStopsCompleted: number;
}

export interface EngineerErsTelemetry {
  batteryPct: number;
  deploymentMode: 1 | 2 | 3;
  boosting: boolean;
  harvesting: boolean | null;
  batteryTempC: number | null;
}

export interface EngineerEnvironmentTelemetry {
  weather: TrackWeather;
  airTempC: number | null;
  trackTempC: number | null;
  rainIntensityPct: number | null;
  trackGripPct: number | null;
  forecast: string | null;
  windSpeedKmh: number | null;
}

export interface EngineerTelemetrySnapshot {
  timestampMs: number;
  flag: FlagKind;
  safetyCarActive: boolean;
  vscActive: boolean;
  vehicle: EngineerVehicleTelemetry;
  tyres: EngineerTyreTelemetry;
  race: EngineerRaceTelemetry;
  ers: EngineerErsTelemetry;
  env: EngineerEnvironmentTelemetry;
}

export interface TelemetryWarning {
  id: string;
  kind:
    | "flag"
    | "tyre_wear"
    | "tyre_temp"
    | "engine_temp"
    | "damage"
    | "weather"
    | "ers_low"
    | "fuel_low"
    | "final_lap"
    | "pit_call";
  priority: RadioPriority;
  message: string;
  timestampMs: number;
}

export interface StrategyRecommendation {
  recommendedStops: 1 | 2 | 0;
  pitNow: boolean;
  pitWindowStartLap: number | null;
  pitWindowEndLap: number | null;
  recommendedCompound: TireCompound;
  estimatedRemainingLifeLaps: number;
  undercutOpportunity: boolean;
  overcutOpportunity: boolean;
  fuelSavingNeeded: boolean;
  ersAdvice: "push" | "balanced" | "save";
  paceAdvice: "push" | "manage" | "defend" | "attack";
  weatherCall: string;
  summary: string;
  safetyNote: string | null;
}

export interface RadioMessage {
  id: string;
  source: "ollama" | "fallback" | "system";
  priority: RadioPriority;
  persona: EngineerPersona;
  text: string;
  timestampMs: number;
  question?: string;
}

export interface EngineerStatus {
  ollamaConnected: boolean;
  modelAvailable: boolean;
  modelName: string;
  thinking: boolean;
  lastError: string | null;
  lastLatencyMs: number | null;
  wsConnected: boolean;
  muted: boolean;
  volume: number;
}

export interface OllamaConfig {
  baseUrl: string;
  model: string;
  temperature: number;
  numCtx: number;
  timeoutMs: number;
  telemetryIntervalMs: number;
}

export const DEFAULT_OLLAMA_CONFIG: OllamaConfig = {
  baseUrl: "http://localhost:11434",
  model: "qwen3:8b",
  temperature: 0.4,
  numCtx: 4096,
  timeoutMs: 12_000,
  telemetryIntervalMs: 1_500,
};

export interface EngineerClientEvents {
  "race:telemetry": EngineerTelemetrySnapshot;
  "race:driver-question": { question: string; persona: EngineerPersona };
  "race:request-strategy": { persona: EngineerPersona };
  "race:request-radio": { topic: string; persona: EngineerPersona };
}

export interface EngineerServerEvents {
  "engineer:message": RadioMessage;
  "engineer:strategy": StrategyRecommendation;
  "engineer:warning": TelemetryWarning;
  "engineer:radio": RadioMessage;
  "engineer:status": EngineerStatus;
}
