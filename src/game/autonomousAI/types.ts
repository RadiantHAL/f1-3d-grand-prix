export type AutonomousCategory = "f1" | "gt" | "rally" | "nascar";

export const AUTONOMOUS_OBS_DIM = 42;
export const AUTONOMOUS_ACTION_DIM = 4;

export interface AutonomousLayerLinear {
  type: "linear";
  weight: number[][];
  bias: number[];
}

export interface AutonomousLayerTanh {
  type: "tanh";
}

export type AutonomousLayer = AutonomousLayerLinear | AutonomousLayerTanh;

export interface AutonomousPolicyWeights {
  schemaVersion: number;
  category: AutonomousCategory;
  version: string;
  obsDim: number;
  actionDim: number;
  layers: AutonomousLayer[];
}

export interface AutonomousAction {
  steer: number; // -1..1
  throttle: number; // 0..1
  brake: number; // 0..1
  ersDeploy: number; // 0..1
  source: "policy" | "fallback";
  latencyMs: number;
}

export interface AutonomousObservationInput {
  speedMs: number;
  prevSpeedMs: number;
  maxSpeedMs: number;
  dt: number;
  steer: number;
  brake: number;
  throttle: number;
  gear: number;
  headingErrRad: number;
  lateralOffsetM: number;
  trackHalfWidthM: number;
  progress: number;
  curvatures: [number, number, number, number];
  elevDeltaM: number;
  onAsphalt: boolean;
  onKerb: boolean;
  weather: "dry" | "damp" | "wet";
  tyreTempsC: [number, number, number, number];
  tyreWear01: number;
  lap: number;
  totalLaps: number;
  lapTimeSecs: number;
  gapAheadNorm: number;
  latAheadNorm: number;
  gapBehindNorm: number;
  fuel01: number;
  ers01: number;
  engineTempC: number;
  damage01: number;
}

export interface TrainingDashboardEntry {
  iteration: number;
  episodes: number;
  steps: number;
  stage: number;
  stage_name: string;
  avg_reward: number;
  completion_rate: number;
  best_lap_time: number;
  avg_lap_time: number;
  collision_rate: number;
  offtrack_rate: number;
  overtaking_success: number;
}
