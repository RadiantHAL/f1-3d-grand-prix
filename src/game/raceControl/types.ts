export type RacingCategory = "f1" | "gt" | "endurance" | "rally" | "nascar";

export type IncidentKind =
  | "collision"
  | "stopped_car"
  | "damaged_car"
  | "blocking_line"
  | "debris"
  | "severe_weather";

export type IncidentSeverity = "LOW" | "MEDIUM" | "HIGH" | "CRITICAL" | "EXTREME";

export type SafetyResponse =
  | "NONE"
  | "SINGLE_YELLOW"
  | "DOUBLE_YELLOW"
  | "VSC"
  | "SAFETY_CAR"
  | "RED_FLAG";

export type SectorFlag = "GREEN" | "YELLOW" | "DOUBLE_YELLOW";

export type RaceControlPhase =
  | "GREEN"
  | "YELLOW"
  | "DOUBLE_YELLOW"
  | "VSC_DEPLOYING"
  | "VSC_ACTIVE"
  | "VSC_DEPLOYED"
  | "VSC_ENDING"
  | "SC_DEPLOYED"
  | "SC_ACTIVE"
  | "SC_IN_THIS_LAP"
  | "RED_FLAG"
  | "RESTART"
  | "CHEQUERED";

export type PenaltyKind =
  | "TIME_5S"
  | "TIME_10S"
  | "DRIVE_THROUGH"
  | "STOP_AND_GO_10S";

export interface ActivePenalty {
  id: string;
  carIndex: number;
  driverCode: string;
  kind: PenaltyKind;
  seconds: number;
  reason: string;
  issuedAt: number;
  issuedLap: number;
  lapsRemaining: number | null;
  served: boolean;
}

export interface CategorySafetyRules {
  category: RacingCategory;
  allowVsc: boolean;
  allowSafetyCar: boolean;
  allowRedFlag: boolean;
  allowBlueFlags: boolean;
  blueFlagYieldTimeSecs: number;
  blueFlagPenaltySecs: number;
  allowLappedCarWaveBy: boolean;
  vscSpeedCapMs: number;
  scTargetSpeedMs: number;
  singleYellowSpeedFactor: number;
  doubleYellowSpeedFactor: number;
  restartStyle: "standing" | "rolling";
  pitOpenUnderSc: boolean;
  pitOpenUnderVsc: boolean;
}

export const CATEGORY_SAFETY_RULES: Record<RacingCategory, CategorySafetyRules> = {
  f1: {
    category: "f1",
    allowVsc: true,
    allowSafetyCar: true,
    allowRedFlag: true,
    allowBlueFlags: true,
    blueFlagYieldTimeSecs: 10.0,
    blueFlagPenaltySecs: 5,
    allowLappedCarWaveBy: true,
    vscSpeedCapMs: 52,
    scTargetSpeedMs: 34,
    singleYellowSpeedFactor: 0.78,
    doubleYellowSpeedFactor: 0.56,
    restartStyle: "rolling",
    pitOpenUnderSc: true,
    pitOpenUnderVsc: true,
  },
  gt: {
    category: "gt",
    allowVsc: true, // Full-Course Yellow (80 km/h limiter)
    allowSafetyCar: true,
    allowRedFlag: true,
    allowBlueFlags: false,
    blueFlagYieldTimeSecs: 0,
    blueFlagPenaltySecs: 0,
    allowLappedCarWaveBy: false,
    vscSpeedCapMs: 22.2, // 80 km/h FCY
    scTargetSpeedMs: 30,
    singleYellowSpeedFactor: 0.74,
    doubleYellowSpeedFactor: 0.52,
    restartStyle: "rolling",
    pitOpenUnderSc: true,
    pitOpenUnderVsc: true,
  },
  endurance: {
    category: "endurance",
    allowVsc: true, // Full-Course Yellow (80 km/h limiter)
    allowSafetyCar: true,
    allowRedFlag: true,
    allowBlueFlags: false, // Multi-class: slower GT3 cars hold line
    blueFlagYieldTimeSecs: 0,
    blueFlagPenaltySecs: 0,
    allowLappedCarWaveBy: false,
    vscSpeedCapMs: 22.2, // 80 km/h FCY & Slow Zones
    scTargetSpeedMs: 30,
    singleYellowSpeedFactor: 0.74,
    doubleYellowSpeedFactor: 0.52,
    restartStyle: "rolling",
    pitOpenUnderSc: true,
    pitOpenUnderVsc: true,
  },
  rally: {
    category: "rally",
    allowVsc: false,
    allowSafetyCar: false,
    allowRedFlag: true,
    allowBlueFlags: false,
    blueFlagYieldTimeSecs: 0,
    blueFlagPenaltySecs: 0,
    allowLappedCarWaveBy: false,
    vscSpeedCapMs: 40,
    scTargetSpeedMs: 25,
    singleYellowSpeedFactor: 0.65,
    doubleYellowSpeedFactor: 0.42,
    restartStyle: "standing",
    pitOpenUnderSc: false,
    pitOpenUnderVsc: false,
  },
  nascar: {
    category: "nascar",
    allowVsc: false,
    allowSafetyCar: true, // Pace Car / Full-Course Caution
    allowRedFlag: true,
    allowBlueFlags: false,
    blueFlagYieldTimeSecs: 0,
    blueFlagPenaltySecs: 0,
    allowLappedCarWaveBy: true, // Lucky Dog / wave-around
    vscSpeedCapMs: 45,
    scTargetSpeedMs: 38,
    singleYellowSpeedFactor: 0.72,
    doubleYellowSpeedFactor: 0.5,
    restartStyle: "rolling",
    pitOpenUnderSc: true,
    pitOpenUnderVsc: false,
  },
};

export interface CarTelemetrySnapshot {
  id: string;
  index: number;
  code: string;
  isPlayer: boolean;
  speed: number;
  completedLaps: number;
  totalProgress: number; // monotonic laps + frac
  lateralOffset: number;
  trackHalfWidth: number;
  damageMax: number; // 0..1
  inPitLane: boolean;
  pitting: boolean;
  finished: boolean;
  spinning: boolean;
  collidedRecently: boolean;
  collisionIntensity: number; // 0..1
  trackWarnings: number;
  retired?: boolean;
  offTrack?: boolean;
  relativeImpactSpeed?: number;
  pitStopServingPenalty?: boolean;
  lap?: number;
}

export interface DetectedIncident {
  id: string;
  kind: IncidentKind;
  sector: 0 | 1 | 2;
  progress: number;
  carIndices: number[];
  intensity: number; // 0..1
  timestamp: number;
  blockingLine: boolean;
}

export interface EvaluatedIncident extends DetectedIncident {
  severity: IncidentSeverity;
  response: SafetyResponse;
  reason: string;
}

export interface AIControlDirective {
  maxSpeedFactor: number;
  maxSpeedMs: number | null;
  allowOvertake: boolean;
  yieldToBlueFlag: boolean;
  holdPosition: boolean;
  targetGapSecs: number;
  pitAllowed: boolean;
  reason: RaceControlPhase;
}

export interface RaceControlNotification {
  badge: string;
  title: string;
  detail: string;
  sectorLabel: string | null;
  deltaText: string | null;
  speedLimitText: string | null;
  cssTone: "green" | "yellow" | "vsc" | "sc" | "red" | "blue" | "cheq";
  vscDeltaSecs?: number | null;
  vscRecoveryTimer?: number | null;
  vscGraceActive?: boolean;
}

export interface RaceControlSnapshot {
  version: number;
  timestamp: number;
  category: RacingCategory;
  phase: RaceControlPhase;
  sectorFlags: [SectorFlag, SectorFlag, SectorFlag];
  vscActive: boolean;
  vscEnding: boolean;
  vscRemainingSecs: number;
  vscGraceRemaining?: number;
  scActive: boolean;
  scInThisLap: boolean;
  scProgress: number;
  scSpeed: number;
  redFlagActive: boolean;
  redFlagFrozenTime: number | null;
  redFlagsTriggered?: number;
  drsEnabledAfterLap?: number | null;
  restartCountdownSecs: number;
  blueFlagCarIndices: number[];
  notification: RaceControlNotification;
  activeIncidentIds: string[];
}

export function progressToSector(progress: number): 0 | 1 | 2 {
  const frac = ((progress % 1) + 1) % 1;
  if (frac < 1 / 3) return 0;
  if (frac < 2 / 3) return 1;
  return 2;
}
