import type { HybridAiDirective } from "../ai/f1LiveAiBridge";
import type { GtDriver } from "./GtRoster";
import { RACECRAFT, resolveAiMode, type AiMode } from "./AiMode";
import { F1_AI_DIFFICULTY, f1DifficultyLevel, type F1AiDifficultyId } from "./F1AiDifficulty";
import { CLIFF_WEAR_LEFT, pitDecision, switchThreshold } from "./TyreStrategy";
import { brakingFactor, compoundGripAt, tyreAmbientC, weatherWearMult } from "./weather/grip";
import * as THREE from "three";
import { Entity3D, MaterialLibrary, Math3D } from "../engine3d";
import { disposeObject3D, getF1RegYear } from "./BlenderAssets";
import { type CarTeamSpec, type VehicleClass, VEHICLE_CLASS_SPECS } from "./CarCatalog";
import { getNascarTrackById } from "./NascarTrackCatalog";
import { buildF1CarModel, type F1CarRig } from "./F1CarModel";
import { getDamageMode, VehicleDamageState, type TyreCorner, type TyrePunctureState } from "./DamageSystem";
import { rulebookForVehicleClass } from "./RulebookConfig";
import { getClassBoostProfile, getClassTyreProfile, type ClassTyreProfile } from "./ClassTechAndTyres";
import { type PowerupId } from "./PowerupSystem";
import { type Surface, Track, type TrackQuery, gridSlotPosition } from "./Track";
import { PIT_CFG } from "./PitLane";
import { PIT_LIFT_M, PitStopSession, type PitEvent } from "./PitStopSession";
import {
  AutonomousDriverController,
  type AutonomousCategory,
} from "./autonomousAI";
import { AUTONOMOUS_DECISION_SECS } from "./autonomousAI/types";
import { newDriverState, type DriverState } from "./autonomousAI/decodeAction";

export type TireCompound = "soft" | "medium" | "hard" | "inter" | "wet";
export type TrackWeather = "dry" | "damp" | "wet";
export type BoostType = "ers" | "hybrid_mguk" | "push_to_pass" | "attack_mode" | "bump_draft" | "none";

export interface TireSpec {
  id: TireCompound;
  label: string;
  short: string;
  colorHex: number;
  cssColor: string;
  dryGrip: number;
  dampGrip: number;
  wetGrip: number;
  wearRate: number;
  speedMult: number;
}

export const TIRE_SPECS: Record<TireCompound, TireSpec> = {
  soft: {
    id: "soft",
    label: "Soft",
    short: "S",
    colorHex: 0xe11d48,
    cssColor: "#ef4444",
    dryGrip: 1.12,
    dampGrip: 0.76,
    wetGrip: 0.55,
    wearRate: 1.8,
    speedMult: 1.03,
  },
  medium: {
    id: "medium",
    label: "Medium",
    short: "M",
    colorHex: 0xfacc15,
    cssColor: "#facc15",
    dryGrip: 1.06,
    dampGrip: 0.74,
    wetGrip: 0.53,
    wearRate: 1.15,
    speedMult: 1.01,
  },
  hard: {
    id: "hard",
    label: "Hard",
    short: "H",
    colorHex: 0xf8fafc,
    cssColor: "#f8fafc",
    dryGrip: 1.0,
    dampGrip: 0.72,
    wetGrip: 0.52,
    wearRate: 0.7,
    speedMult: 0.99,
  },
  inter: {
    id: "inter",
    label: "Intermediate",
    short: "I",
    colorHex: 0x22c55e,
    cssColor: "#22c55e",
    dryGrip: 0.92,
    dampGrip: 1.05,
    wetGrip: 0.8,
    wearRate: 1.15,
    speedMult: 0.98,
  },
  wet: {
    id: "wet",
    label: "Wet",
    short: "W",
    colorHex: 0x3b82f6,
    cssColor: "#3b82f6",
    dryGrip: 0.84,
    dampGrip: 0.9,
    wetGrip: 1.0,
    wearRate: 0.8,
    speedMult: 0.96,
  },
};

export type FuelMix = "lean" | "standard" | "rich";
export type TractionAssist = "off" | "medium" | "full";
export type ErsLevel = 1 | 2 | 3;

export const ERS_LEVELS: Record<
  ErsLevel,
  {
    level: ErsLevel;
    label: string;
    short: string;
    speedMult: number;
    accelMult: number;
    drainRate: number;
    cssColor: string;
    bgRgba: string;
    primaryHex: number;
    secondaryHex: number;
    fxScale: number;
  }
> = {
  1: {
    level: 1,
    label: "Mode 1 (Low)",
    short: "MODE 1",
    speedMult: 1.12,
    accelMult: 1.14,
    drainRate: 12.0,
    cssColor: "#7dd3fc",
    bgRgba: "rgba(125, 211, 252, 0.22)",
    primaryHex: 0xbae6fd,
    secondaryHex: 0x7dd3fc,
    fxScale: 0.72,
  },
  2: {
    level: 2,
    label: "Mode 2 (Med)",
    short: "MODE 2",
    speedMult: 1.2,
    accelMult: 1.22,
    drainRate: 20.0,
    cssColor: "#3b82f6",
    bgRgba: "rgba(59, 130, 246, 0.24)",
    primaryHex: 0x3b82f6,
    secondaryHex: 0x6366f1,
    fxScale: 1.0,
  },
  3: {
    level: 3,
    label: "Mode 3 (Overtake)",
    short: "MODE 3",
    speedMult: 1.28,
    accelMult: 1.32,
    drainRate: 30.0,
    cssColor: "#6d28d9",
    bgRgba: "rgba(109, 40, 217, 0.30)",
    primaryHex: 0x6d28d9,
    secondaryHex: 0x4c1d95,
    fxScale: 1.32,
  },
};

export type EngineSupplierId = "ferrari" | "honda" | "mercedes" | "renault" | "audi";

export interface EngineSupplierSpec {
  id: EngineSupplierId;
  name: string;
  tag: string;
  speedBonus: number; // fractional multiplier e.g. 0.015
  accelBonus: number;
  ersHarvestBonus: number;
  reliabilityPct: number;
  cost: number; // $M contract fee
  color: string;
}

export const ENGINE_SUPPLIERS: Record<EngineSupplierId, EngineSupplierSpec> = {
  ferrari: {
    id: "ferrari",
    name: "Ferrari 066/12",
    tag: "MARANELLO PU",
    speedBonus: 0.016,
    accelBonus: 0.026,
    ersHarvestBonus: 0.015,
    reliabilityPct: 94,
    cost: 4.5,
    color: "#dc0000",
  },
  honda: {
    id: "honda",
    name: "Honda RBPT",
    tag: "SAKURA PU",
    speedBonus: 0.021,
    accelBonus: 0.021,
    ersHarvestBonus: 0.024,
    reliabilityPct: 96,
    cost: 5.0,
    color: "#3671c6",
  },
  mercedes: {
    id: "mercedes",
    name: "Mercedes-AMG HPP",
    tag: "BRIXWORTH PU",
    speedBonus: 0.025,
    accelBonus: 0.018,
    ersHarvestBonus: 0.016,
    reliabilityPct: 98,
    cost: 5.0,
    color: "#00d2be",
  },
  renault: {
    id: "renault",
    name: "Renault E-Tech",
    tag: "VIRY PU",
    speedBonus: 0.012,
    accelBonus: 0.015,
    ersHarvestBonus: 0.018,
    reliabilityPct: 91,
    cost: 3.0,
    color: "#ff87bc",
  },
  audi: {
    id: "audi",
    name: "Audi Works Hybrid",
    tag: "NEUBURG PU",
    speedBonus: 0.018,
    accelBonus: 0.020,
    ersHarvestBonus: 0.028,
    reliabilityPct: 93,
    cost: 3.5,
    color: "#f59e0b",
  },
};

export type RdPartKey =
  | "frontWing"
  | "rearWing"
  | "floor"
  | "ice"
  | "ersBattery"
  | "chassis"
  | "cooling"
  | "pitCrew";

export interface PendingUpgrade {
  id: string;
  partKey: RdPartKey;
  title: string;
  targetLevel: number;
  arrivesAtRound: number; // 0-based careerRound index
  rushed: boolean;
  successChance: number; // 0..1
  cost: number;
}

export interface TeamUpgrades {
  aeroLevel: number; // 0..4 (aggregate legacy)
  powerLevel: number; // 0..4 (aggregate legacy)
  pitLevel: number; // 0..4 (aggregate legacy)
  engineSupplier?: EngineSupplierId;
  frontWing?: number; // 0..4
  rearWing?: number; // 0..4
  floor?: number; // 0..4
  ice?: number; // 0..4
  ersBattery?: number; // 0..4
  chassis?: number; // 0..4
  cooling?: number; // 0..4
  pitCrew?: number; // 0..4
}

export function defaultTeamUpgrades(): TeamUpgrades {
  return {
    aeroLevel: 0,
    powerLevel: 0,
    pitLevel: 0,
    engineSupplier: "honda",
    frontWing: 0,
    rearWing: 0,
    floor: 0,
    ice: 0,
    ersBattery: 0,
    chassis: 0,
    cooling: 0,
    pitCrew: 0,
  };
}

/** Diminishing returns: early levels give more than late ones; level 4 is unchanged. */
const gain = (lv: number) => [0, 1.4, 2.5, 3.3, 4][lv] ?? lv;

export function getEffectivePitLevel(u: TeamUpgrades): number {
  const crew = u.pitCrew ?? 0;
  const cool = u.cooling ?? 0;
  return Math.min(6, u.pitLevel + crew * 0.55 + cool * 0.25);
}

export interface CarSetup {
  downforce: number; // 1..10
  gearBias: "short" | "balanced" | "tall";
  brakeBias: number; // 52..62
  ersLevel: ErsLevel;
  fuelMix: FuelMix;
  tractionAssist: TractionAssist;
  /** Optional braking assist — strictly OFF by default so players must genuinely brake with S. */
  brakingAssist?: boolean;
  /** Optional ABS assist — active by default on GT3/GT4/Endurance, OFF by default on F1/NASCAR/Rally. */
  absAssist?: boolean;
}

export function defaultCarSetup(): CarSetup {
  return {
    downforce: 5,
    gearBias: "balanced",
    brakeBias: 56,
    ersLevel: 2,
    fuelMix: "standard",
    tractionAssist: "medium",
    brakingAssist: false,
    absAssist: false,
  };
}

/**
 * Shared physical lateral G-force limit (m/s² in game velocity space, where 1 G = 9.81 m/s²).
 * Used identically by BOTH player Pacejka slip-angle physics and AI corner-speed solver.
 */
export function computeDisciplineLateralLimitMs2(
  vehicleClass: VehicleClass,
  absSpeed: number,
  surface: Surface,
  trackSurfaceType: string = "asphalt",
  bankRad: number = 0
): number {
  const G = 9.81;
  const u = Math3D.clamp(absSpeed / 80, 0, 1.15);
  let baseG: number;
  switch (vehicleClass) {
    case "f1":
      // ~1.95 G low-speed mechanical -> ~5.10 G high-speed aero
      baseG = 1.95 + 3.15 * u * u;
      break;
    case "endurance":
      // ~1.60 G mechanical -> ~3.55 G aero
      baseG = 1.60 + 1.95 * u * u;
      break;
    case "gt":
      // ~1.55 G mechanical -> ~2.10 G aero
      baseG = 1.55 + 0.55 * u * u;
      break;
    case "nascar":
      // ~1.35–1.55 G flat, extra normal force from banking
      baseG = 1.35 + 0.20 * u * u + Math.abs(Math.sin(bankRad)) * 0.85;
      break;
    case "rally":
      baseG =
        trackSurfaceType === "snow"
          ? 0.65
          : trackSurfaceType === "gravel" || trackSurfaceType === "dirt"
            ? 0.85
            : 1.25;
      break;
    default:
      baseG = 1.6 + 0.6 * u * u;
  }
  const surfMult =
    surface === "Asphalt"
      ? 1.0
      : surface === "Kerb"
        ? 0.90
        : surface === "Gravel"
          ? vehicleClass === "rally"
            ? 0.88
            : 0.45
          : surface === "OffTrack"
            ? vehicleClass === "rally"
              ? 0.82
              : 0.52
            : 0.35;
  return baseG * G * surfMult;
}

/**
 * Shared speed-dependent braking deceleration (m/s² in game velocity space).
 * High-speed aero downforce boosts F1 braking up to ~5.35 G, tapering at low speed.
 */
export function computeDisciplineBrakeDecelMs2(
  vehicleClass: VehicleClass,
  absSpeed: number
): number {
  const u = Math3D.clamp(absSpeed / 80, 0, 1.15);
  switch (vehicleClass) {
    case "f1":
      return 23.5 + 29.0 * u * u; // ~2.4 G low -> ~5.35 G at 328 km/h
    case "endurance":
      return 20.0 + 18.0 * u * u; // ~2.0 G -> ~3.88 G
    case "gt":
      return 19.5 + 6.5 * u * u;  // ~2.0 G -> ~2.65 G
    case "nascar":
      return 16.0 + 4.5 * u * u;  // ~1.6 G -> ~2.09 G
    case "rally":
      return 14.5 + 2.5 * u * u;  // ~1.5 G tarmac
    default:
      return 19.5 + 6.5 * u * u;
  }
}

export interface PhysicsOverrides {
  gripMult: number;
  engineMult: number;
  downforceMult: number;
  tireWearMult: number;
  steeringResponse: number;
  penaltiesEnabled: boolean;
}

export function defaultPhysicsOverrides(): PhysicsOverrides {
  return {
    gripMult: 1.0,
    engineMult: 1.0,
    downforceMult: 1.0,
    tireWearMult: 1.0,
    steeringResponse: 1.0,
    penaltiesEnabled: true,
  };
}

export interface Controls {
  throttle: boolean;
  brake: boolean;
  left: boolean;
  right: boolean;
  boost: boolean;
  /** Analog inputs used by AI drivers; the on/off flags above are used when absent. */
  steerAxis?: number; // -1..1, + = left
  throttleAxis?: number; // 0..1
  brakeAxis?: number; // 0..1
}

export interface SavedCarState {
  teamId: string;
  isPlayer: boolean;
  x: number;
  z: number;
  vx: number;
  vz: number;
  yaw: number;
  speed: number;
  ers: number;
  fuel: number;
  tireCompound: TireCompound;
  nextTireCompound: TireCompound;
  tireWear: number;
  tireWearCorners?: { fl: number; fr: number; rl: number; rr: number };
  pitStopsCompleted: number;
  lap: number;
  completedLaps: number;
  lastProgress: number;
  totalProgress: number;
  lapTime: number;
  bestLap: number | null;
  lastLap: number | null;
  bestSectors: [number | null, number | null, number | null];
  trackWarnings: number;
  penaltySeconds: number;
  finished: boolean;
  finishTime: number | null;
}

export interface CollisionEvent {
  x: number;
  z: number;
  intensity: number;
  involvesPlayer: boolean;
  i: number;
  j: number;
  relativeImpactMs: number;
  isCosmeticRub?: boolean;
  isBumpDraft?: boolean;
}

export class Car extends Entity3D {
  public static autonomousController = new AutonomousDriverController();
  public static useAutonomousPolicy = false;

  public static async enableAutonomousPolicy(
    category: AutonomousCategory
  ): Promise<boolean> {
    if (Car.autonomousController.runner.hasPolicy(category)) {
      Car.useAutonomousPolicy = true;
      return true;
    }
    const res = await Car.autonomousController.runner.loadFromUrl(category);
    if (res.ok) {
      Car.useAutonomousPolicy = true;
    }
    return res.ok;
  }

  public static disableAutonomousPolicy(): void {
    Car.useAutonomousPolicy = false;
  }

  public name: string;
  public readonly isPlayer: boolean;
  public readonly team: CarTeamSpec;
  public readonly colorHex: number;
  private rig: F1CarRig;
  public steerAngle = 0;
  private smoothSteer = 0;
  private policyHold = 0;
  private policyControls: Controls | null = null;
  private driverState: DriverState = newDriverState();
  private setupBeforePolicy: { fuelMix: FuelMix; ersLevel: ErsLevel } | null = null;
  private sessionLaps = 999;
  private wheelSpin = 0;
  private drsOpenAmount = 0;
  private boostFx = 0; // eased boost intensity, so tiers never snap
  private boostFxAt = 0;

  public vx = 0;
  public vz = 0;
  public speed = 0;
  public ers = 100;
  public ersLockReason: string | null = null;
  private ersDepletedLock = false;
  public boosting = false;
  public drsActive = false;
  public inSlipstream = false;
  public inPitLane = false;
  public isRemoteControlled = false;
  public surface: Surface = "Asphalt";

  public tireCompound: TireCompound = "soft";
  public nextTireCompound: TireCompound = "hard";
  public tireWear = 100;
  public tireWearCorners = { fl: 100, fr: 100, rl: 100, rr: 100 };
  public tireTemps = { fl: 78, fr: 78, rl: 78, rr: 78 };
  public throttlePct = 0;
  public brakePct = 0;
  public gLong = 0;
  public gLat = 0;
  private bodyPitch = 0;
  private bodyRoll = 0;
  private prevGear = 1;
  public justUpshifted = false;
  public justDownshifted = false;
  public justLiftedThrottle = false;
  private wasThrottle = false;
  public exhaustPopTimer = 0;
  private shiftPopTimer = 0;
  private prevPitLiftY = 0;
  private suspBounceVel = 0;
  private suspBounceY = 0;
  private lastWeather: TrackWeather = "dry";
  private prevSpeedForG = 0;
  private prevYawForG = 0;
  public tirePushLevel: "CONSERVE" | "NORMAL" | "PUSHING" = "NORMAL";
  public fuel = 100;
  public frontWingDamage = 0; // 0..1
  public rearWingDamage = 0; // 0..1
  public suspensionDamage = 0; // 0..1
  public readonly damageState = new VehicleDamageState("f1");
  public justPuncturedCorner: TyreCorner | null = null;
  public justDetachedPart: string | null = null;
  public tireTemp = 85; // °C
  public brakeTemp = 260; // °C
  public engineTemp = 96; // °C
  public mkSlots: [PowerupId | null, PowerupId | null] = [null, null];
  public mkLives = 3;
  public mkSpawnShieldTimer = 0;
  public mkPitSurgeTimer = 0;
  public mkKerbHopperTimer = 0;
  public mkCarbonArmourTimer = 0;
  public mkStewardPenaltyTimer = 0;
  public mkEcuGlitchTimer = 0;
  public mkPitExpressArmed = false;
  public mkHologramTimer = 0;
  public mkJuggernautTimer = 0;
  public mkThunderstormTimer = 0;
  public mkFeverPct = 0;
  public mkFeverTimer = 0;
  public mkNemesisIdx: number | null = null;
  public mkTurboTimer = 0;
  public mkStarTimer = 0;
  public mkSpinTimer = 0;
  public mkSlowTimer = 0;
  public mkDrsBurstTimer = 0;
  public mkTurboDriftTimer = 0;
  public mkOverboostTimer = 0;
  public mkShieldTimer = 0;
  public mkGhostTimer = 0;
  public mkTractionTimer = 0;
  public mkEmpTimer = 0;
  public mkCooldown = 0;
  public liqSlimeTimer = 0;
  public liqGooTimer = 0;
  public liqGlueTimer = 0;
  public liqTarTimer = 0;
  public liqIceTimer = 0;
  public mudSplashTimer = 0;
  public onPuddle = false;
  /** Live road under this car, set by the weather system; null falls back to the dry/damp/wet label. */
  public surfaceWeather: { wetness: number; standing: number; trackC: number } | null = null;
  public drsBanned = false;
  /** When true the weather strategist calls tyre-type stops; this car only self-pits for wear. */
  public weatherManaged = false;
  public aquaplaning = false;
  private readonly shieldMat: THREE.MeshBasicMaterial;
  private readonly shieldBubble: THREE.Mesh;
  private readonly ersFxGroup: THREE.Group;
  private readonly ersDiffuserMat: THREE.MeshBasicMaterial;
  private readonly ersTrailMat: THREE.MeshBasicMaterial;
  private readonly ersTrailL: THREE.Mesh;
  private readonly ersTrailR: THREE.Mesh;
  private readonly ersExhaustRing: THREE.Mesh;
  private readonly ersExhaustRingMat: THREE.MeshBasicMaterial;
  private readonly ersLight: THREE.PointLight | null;
  public setup: CarSetup = defaultCarSetup();
  public upgrades: TeamUpgrades = defaultTeamUpgrades();
  public physics: PhysicsOverrides = defaultPhysicsOverrides();
  public equalMachinery = false;
  /** GT3 driver ratings for AI cars; null for the player and other classes. */
  public stats: GtDriver | null = null;
  public pitRequested = false;
  public pitting = false;
  public pitStage:
    | "none"
    | "entering"
    | "servicing"
    | "exiting"
    | "garage_entering"
    | "garage_exiting" = "none";
  public pitTimer = 0;
  public pitDuration = 2.2;
  public lastPitDuration: number | null = null;
  public pitJustFinished = false;
  public pitCooldown = 0;
  public pitStopsCompleted = 0;
  /** event-driven stop in progress (or the last finished one, until the next stop begins) */
  public pitSession: PitStopSession | null = null;
  /** what the crew will do at the next stop; edits made mid-stop are routed to the live session */
  public pitPlan: { wingTarget: number | null; repairWing: "Auto" | "Yes" | "No" } = {
    wingTarget: null,
    repairWing: "Auto",
  };
  public onPitEvent?: (e: PitEvent) => void;
  public onPenaltyServed?: (seconds: number, stopAndGo: boolean) => void;
  public pendingPitPenaltySecs = 0;
  public pendingStopAndGo = false;
  public trackLimitBreachJustOccurred = false;
  public lastCollisionIntensity = 0;
  public lastCollisionTimer = 0;
  public lastRelativeImpactMs = 0;
  private rcSpeedCapSmooth = 999;
  private pitAnimProgress = 0;
  private pitAnimDuration = 0.8;
  private pitAnimStartX = 0;
  private pitAnimStartZ = 0;
  private pitAnimStartYaw = 0;
  private pitAnimTargetX = 0;
  private pitAnimTargetZ = 0;
  private pitAnimTargetYaw = 0;
  private pitExitStartProg = 0;
  private pitLiftY = 0;
  public onGarageEntryComplete?: () => void;

  public seat: 1 | 2 = 1;
  public lap = 1;
  public completedLaps = 0;
  public lastProgress: number;
  public totalProgress: number;
  public lapTime = 0;
  public bestLap: number | null = null;
  public lastLap: number | null = null;
  public currentSector: 0 | 1 | 2 = 0;
  public sectorElapsed = 0;
  public sectorTimes: [number | null, number | null, number | null] = [null, null, null];
  public bestSectors: [number | null, number | null, number | null] = [null, null, null];
  public offTrackTimer = 0;
  public trackWarnings = 0;
  public doubleYellowBreachJustOccurred = false;
  public virtualEnergy = 100;
  public frontWheelsLocked = false;
  private wheelSpinFront = 0;
  public penaltySeconds = 0;
  public finished = false;
  public finishTime: number | null = null;

  public readonly aiPace: number;
  public readonly aiLaneOffset: number;
  public aiDifficultyMult = 0.9;
  public aiDifficulty: F1AiDifficultyId = "medium";
  public aiDifficultyLevel = f1DifficultyLevel("medium");
  public aiMode: AiMode = "balanced";
  public teammateTow = false; // radio "tow" request
  public teamOrder: "push" | "conserve" | null = null;
  public yieldSecs = 0; // "let me pass" countdown
  public waitingInGarage = false;
  public garageReleaseDelay = 0;
  public trackY = 0;
  public trackSlope = 0;
  /** Banking under the car, as the rise per metre towards its own right. */
  private trackBank = 0;
  public readonly vehicleClass: VehicleClass;

  constructor(
    name: string,
    isPlayer: boolean,
    team: CarTeamSpec,
    gridSlot: number,
    track: Track,
    mats: MaterialLibrary,
    startingTire: TireCompound = "soft",
    vehicleClass: VehicleClass = "f1",
    seat: 1 | 2 = 1
  ) {
    super();
    this.name = name;
    this.isPlayer = isPlayer;
    this.team = team;
    this.vehicleClass = vehicleClass;
    this.seat = seat;
    this.colorHex = team.primaryHex;
    this.aiPace = aiPaceForSlot(team.aiPace);

    const { progress: backProgress, lateral } = gridSlotPosition(gridSlot, track.totalLen);
    const pt = track.pointAtProgress(backProgress);

    this.x = pt.x + pt.nx * lateral;
    this.z = pt.z + pt.nz * lateral;
    this.trackY = pt.y;
    this.trackSlope = pt.slope;
    this.trackBank = 0;
    this.yaw = Math.atan2(-pt.tz, pt.tx);
    this.lastProgress = backProgress;
    this.totalProgress = backProgress - 1.0;
    this.aiLaneOffset = lateral * 0.5;

    this.rig = buildF1CarModel(this.root, team, isPlayer, mats, vehicleClass, seat);
    this.shieldMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.28,
      wireframe: true,
    });
    this.shieldBubble = new THREE.Mesh(new THREE.SphereGeometry(2.75, 16, 12), this.shieldMat);
    this.shieldBubble.position.set(0, 0.7, 0);
    this.shieldBubble.visible = false;
    this.root.add(this.shieldBubble);

    // ERS Deployment FX: purple/blue diffuser glow, subtle energy trails & animated exhaust ring
    this.ersFxGroup = new THREE.Group();
    this.ersFxGroup.visible = false;
    this.ersDiffuserMat = new THREE.MeshBasicMaterial({
      color: 0x7c3aed,
      transparent: true,
      opacity: 0.72,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const diffuserCore = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.22, 1.05), this.ersDiffuserMat);
    diffuserCore.position.set(-2.12, 0.19, 0);
    const diffuserHalo = new THREE.Mesh(new THREE.PlaneGeometry(1.15, 1.35), this.ersDiffuserMat);
    diffuserHalo.rotation.x = -Math.PI / 2;
    diffuserHalo.position.set(-2.22, 0.08, 0);
    this.ersFxGroup.add(diffuserCore, diffuserHalo);

    this.ersTrailMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.4,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const trailGeo = new THREE.PlaneGeometry(3.2, 0.16);
    const buildTrail = (zOff: number): THREE.Mesh => {
      const m = new THREE.Mesh(trailGeo, this.ersTrailMat);
      m.rotation.x = -Math.PI / 2;
      m.position.set(-3.85, 0.28, zOff);
      const fin = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 0.12), this.ersTrailMat);
      fin.rotation.x = Math.PI / 2;
      m.add(fin);
      return m;
    };
    this.ersTrailL = buildTrail(-0.58);
    this.ersTrailR = buildTrail(0.58);
    this.ersFxGroup.add(this.ersTrailL, this.ersTrailR);

    this.ersExhaustRingMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.ersExhaustRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.11, 0.032, 8, 20),
      this.ersExhaustRingMat
    );
    this.ersExhaustRing.rotation.y = Math.PI / 2;
    this.ersExhaustRing.position.set(-2.36, 0.34, 0);
    this.ersFxGroup.add(this.ersExhaustRing);

    if (isPlayer) {
      this.ersLight = new THREE.PointLight(0x6366f1, 0, 8.5);
      this.ersLight.position.set(-2.35, 0.35, 0);
      this.ersFxGroup.add(this.ersLight);
    } else {
      this.ersLight = null;
    }
    this.root.add(this.ersFxGroup);
    this.setTireCompound(startingTire);
    this.syncTransform();
  }

  public rebuildVisual(mats: MaterialLibrary): void {
    const keep = new Set<THREE.Object3D>([this.shieldBubble, this.ersFxGroup]);
    for (let i = this.root.children.length - 1; i >= 0; i--) {
      const child = this.root.children[i];
      if (!keep.has(child)) {
        disposeObject3D(child, false);
        this.root.remove(child);
      }
    }
    this.rig = buildF1CarModel(this.root, this.team, this.isPlayer, mats, this.vehicleClass, this.seat);
    this.setTireCompound(this.tireCompound);
    this.syncTransform();
  }

  public setTireCompound(compound: TireCompound): void {
    this.tireCompound = compound;
    this.rig.tireRingMat.color.setHex(TIRE_SPECS[compound].colorHex);
  }

  public applyRemoteState(
    x: number,
    y: number,
    z: number,
    yaw: number,
    speed: number,
    lap: number,
    totalProgress: number,
    tire: TireCompound,
    dt: number,
    lapTime?: number,
    bestLap?: number | null,
    pitting?: boolean,
    tireWear?: number,
    finished?: boolean
  ): void {
    this.isRemoteControlled = true;
    this.waitingInGarage = false;
    this.mkGhostTimer = 0;
    this.pitting = pitting ?? false;
    const dist = Math.hypot(x - this.x, z - this.z);
    if (dist > 25) {
      this.x = x;
      this.trackY = y;
      this.z = z;
      this.yaw = yaw;
    } else {
      const alpha = Math.min(1, Math.max(0.05, dt * 12));
      this.x += (x - this.x) * alpha;
      this.trackY += (y - this.trackY) * alpha;
      this.z += (z - this.z) * alpha;
      let dYaw = yaw - this.yaw;
      while (dYaw > Math.PI) dYaw -= Math.PI * 2;
      while (dYaw < -Math.PI) dYaw += Math.PI * 2;
      this.yaw += dYaw * alpha;
    }
    this.speed = speed;
    this.vx = Math.cos(this.yaw) * speed;
    this.vz = -Math.sin(this.yaw) * speed;
    this.lap = Math.max(1, lap);
    this.completedLaps = Math.max(0, this.lap - 1);
    if (lapTime !== undefined && Number.isFinite(lapTime)) this.lapTime = lapTime;
    if (bestLap !== undefined && (bestLap === null || bestLap > 0)) this.bestLap = bestLap;
    if (tireWear !== undefined && Number.isFinite(tireWear)) {
      const clampedWear = Math.max(0, Math.min(100, tireWear));
      this.tireWear = clampedWear;
      this.tireWearCorners = {
        fl: clampedWear,
        fr: clampedWear,
        rl: clampedWear,
        rr: clampedWear,
      };
    }
    if (finished !== undefined) this.finished = finished;
    this.totalProgress = totalProgress;
    this.wheelSpin += (speed / 0.36) * dt;
    if (tire in TIRE_SPECS && tire !== this.tireCompound) {
      this.setTireCompound(tire);
    }
    for (const w of this.rig.wheels) {
      w.rotation.z = this.wheelSpin;
    }
    this.syncTransform();
  }

  public exportState(): SavedCarState {
    return {
      teamId: this.team.id,
      isPlayer: this.isPlayer,
      x: this.x,
      z: this.z,
      vx: this.vx,
      vz: this.vz,
      yaw: this.yaw,
      speed: this.speed,
      ers: this.ers,
      fuel: this.fuel,
      tireCompound: this.tireCompound,
      nextTireCompound: this.nextTireCompound,
      tireWear: this.tireWear,
      tireWearCorners: { ...this.tireWearCorners },
      pitStopsCompleted: this.pitStopsCompleted,
      lap: this.lap,
      completedLaps: this.completedLaps,
      lastProgress: this.lastProgress,
      totalProgress: this.totalProgress,
      lapTime: this.lapTime,
      bestLap: this.bestLap,
      lastLap: this.lastLap,
      bestSectors: [...this.bestSectors] as [number | null, number | null, number | null],
      trackWarnings: this.trackWarnings,
      penaltySeconds: this.penaltySeconds,
      finished: this.finished,
      finishTime: this.finishTime,
    };
  }

  public restoreState(s: SavedCarState): void {
    this.x = s.x;
    this.z = s.z;
    this.vx = s.vx;
    this.vz = s.vz;
    this.yaw = s.yaw;
    this.speed = s.speed;
    this.ers = s.ers;
    this.fuel = s.fuel;
    this.setTireCompound(s.tireCompound);
    this.nextTireCompound = s.nextTireCompound;
    this.tireWear = s.tireWear;
    this.tireWearCorners = s.tireWearCorners
      ? { ...s.tireWearCorners }
      : { fl: s.tireWear, fr: s.tireWear, rl: s.tireWear, rr: s.tireWear };
    this.pitStopsCompleted = s.pitStopsCompleted;
    this.lap = s.lap;
    this.completedLaps = s.completedLaps;
    this.lastProgress = s.lastProgress;
    this.totalProgress = s.totalProgress;
    this.lapTime = s.lapTime;
    this.bestLap = s.bestLap;
    this.lastLap = s.lastLap;
    this.bestSectors = [...s.bestSectors] as [number | null, number | null, number | null];
    this.trackWarnings = s.trackWarnings;
    this.penaltySeconds = s.penaltySeconds;
    this.finished = s.finished;
    this.finishTime = s.finishTime;
    this.syncTransform();
  }

  public placeInGarage(track: Track): void {
    const teamIdx = track.getTeamSlotIndex(this.team.id);
    const pose = track.getGaragePose(teamIdx);
    this.x = pose.x;
    this.z = pose.z;
    this.trackY = 0;
    this.trackSlope = 0;
    this.trackBank = 0;
    this.yaw = pose.yaw;
    this.vx = 0;
    this.vz = 0;
    this.speed = 0;
    this.boosting = false;
    this.drsActive = false;
    this.inSlipstream = false;
    this.pitting = false;
    this.pitStage = "none";
    this.pitTimer = 0;
    this.pitLiftY = 0;
    this.pitSession = null;
    this.inPitLane = true;
    this.syncTransform();
  }

  public beginGarageEntry(track: Track, onComplete?: () => void): void {
    const teamIdx = track.getTeamSlotIndex(this.team.id);
    const pose = track.getGaragePose(teamIdx);
    this.pitting = true;
    this.pitStage = "garage_entering";
    this.pitAnimProgress = 0;
    this.pitAnimDuration = 0.85;
    this.pitAnimStartX = this.x;
    this.pitAnimStartZ = this.z;
    this.pitAnimStartYaw = this.yaw;
    this.pitAnimTargetX = pose.x;
    this.pitAnimTargetZ = pose.z;
    this.pitAnimTargetYaw = pose.yaw;
    this.onGarageEntryComplete = onComplete;
    this.boosting = false;
    this.drsActive = false;
    this.inSlipstream = false;
  }

  public exitGarage(track: Track): void {
    const teamIdx = track.getTeamSlotIndex(this.team.id);
    const pose = track.getGaragePose(teamIdx);
    const boxPose = track.getPitBoxPose(teamIdx);
    this.pitting = true;
    this.waitingInGarage = false;
    this.pitStage = "garage_exiting";
    this.pitExitStartProg = boxPose.progress;
    let delta = track.pit.exitEnd - this.pitExitStartProg;
    if (delta < 0) delta += 1;
    this.pitAnimProgress = 0;
    this.pitAnimDuration = Math.max(1.4, (delta * track.totalLen) / 14.0);
    this.pitAnimStartX = pose.x;
    this.pitAnimStartZ = pose.z;
    this.pitAnimStartYaw = pose.yaw;
    this.lastProgress = track.pit.exitEnd;
    if (this.totalProgress < 0) {
      this.totalProgress = track.pit.exitEnd;
    }
    this.pitCooldown = 3.0;
    this.syncTransform();
  }

  private get liveSession(): PitStopSession | null {
    return this.pitSession && !this.pitSession.finished ? this.pitSession : null;
  }

  /** Change the tyre compound for the stop. Rejected once the crew has taken a tyre off. */
  public requestPitCompound(c: TireCompound): boolean {
    const s = this.liveSession;
    if (s && !s.setCompound(c)) return false;
    this.nextTireCompound = c;
    return true;
  }

  /** Change the front-wing target for the stop (null = keep). Rejected once the wing crew is working. */
  public requestPitWing(v: number | null): boolean {
    const s = this.liveSession;
    if (s && v !== null && !s.setWingTarget(v)) return false;
    this.pitPlan.wingTarget = v;
    return true;
  }

  public requestPitRepair(m: "Auto" | "Yes" | "No"): boolean {
    const s = this.liveSession;
    if (s && !s.setRepairMode(m)) return false;
    this.pitPlan.repairWing = m;
    return true;
  }

  /** Safe-release check: scan 25 m upstream in Fast Lane so AI/auto-release holds cleanly for traffic. */
  private isPitReleaseSafe(others: readonly Car[], selfIdx: number): boolean {
    const fwdX = Math.cos(this.yaw);
    const fwdZ = -Math.sin(this.yaw);
    for (let i = 0; i < others.length; i++) {
      if (i === selfIdx) continue;
      const o = others[i];
      if (o === this || o.finished) continue;
      const moving = Math.abs(o.speed) > 1.2;
      const inLaneTraffic =
        (o.pitting && (o.pitStage === "exiting" || o.pitStage === "garage_exiting" || o.pitStage === "entering")) ||
        (o.inPitLane && moving);
      if (!inLaneTraffic) continue;
      const dx = o.x - this.x;
      const dz = o.z - this.z;
      const d2 = dx * dx + dz * dz;
      const along = dx * fwdX + dz * fwdZ; // negative = upstream behind our box
      // Block release if rival is adjacent (< 11m) or approaching within 25m upstream in fast lane
      if (d2 < 11 * 11 || (along < 4 && along > -25 && d2 < 26 * 26)) return false;
    }
    return true;
  }

  /** Smooth visual translucency for Smart Pit-Lane Ghosting (cloned lazily once per car). */
  private pitGhostMats: THREE.MeshStandardMaterial[] | null = null;
  private pitGhostAlpha = 1.0;
  public setPitGhost(alpha: number): void {
    const target = Math.max(0.32, Math.min(1.0, alpha));
    if (Math.abs(target - this.pitGhostAlpha) < 0.02) return;
    this.pitGhostAlpha = target;
    const isGhost = target < 0.99;
    if (!this.pitGhostMats && isGhost) {
      const cloned: THREE.MeshStandardMaterial[] = [];
      this.root.traverse((obj) => {
        if (!(obj instanceof THREE.Mesh) || obj === this.shieldBubble) return;
        const apply = (m: THREE.Material): THREE.Material => {
          if (m instanceof THREE.MeshStandardMaterial) {
            const c = m.clone();
            cloned.push(c);
            return c;
          }
          return m;
        };
        if (Array.isArray(obj.material)) {
          obj.material = obj.material.map(apply);
        } else if (obj.material) {
          obj.material = apply(obj.material);
        }
      });
      this.pitGhostMats = cloned;
    }
    if (this.pitGhostMats) {
      for (const m of this.pitGhostMats) {
        m.transparent = isGhost;
        m.opacity = target;
        m.depthWrite = !isGhost;
      }
    }
  }

  public pitTurnInQuality: "perfect" | "normal" | "poor" = "normal";
  public pitReleaseAssistEnabled = true;

  private beginPitSession(): PitStopSession {
    const lvl = getEffectivePitLevel(this.upgrades);
    const holdSecs = this.pendingPitPenaltySecs;
    const stopAndGo = this.pendingStopAndGo;
    this.pitSession = new PitStopSession({
      plan: {
        compound: this.nextTireCompound,
        wingTarget: this.pitPlan.wingTarget,
        repairWing: this.pitPlan.repairWing,
      },
      wingCurrent: this.setup.downforce,
      frontWingDamage: this.frontWingDamage,
      crewRate: 2.2 / Math.max(2.2 - lvl * 0.25, 1.1),
      faultChance: Math.max(0.015, 0.07 - lvl * 0.014),
      seed: (Math.random() * 0xffffffff) | 0,
      penaltyHoldSecs: holdSecs,
      stopAndGo,
      turnInQuality: this.isPlayer ? this.pitTurnInQuality : "normal",
      onEvent: (e) => this.applyPitEvent(e),
    });
    return this.pitSession;
  }

  /** Every pit-stop effect on the car happens here, driven by what the crew actually did. */
  private applyPitEvent(e: PitEvent): void {
    switch (e.type) {
      case "penalty_served":
        this.pendingPitPenaltySecs = 0;
        this.pendingStopAndGo = false;
        this.onPenaltyServed?.(e.seconds, e.stopAndGo);
        break;
      case "wheel_on":
        this.tireWearCorners[e.corner] = 100;
        this.tireTemps[e.corner] = 82;
        this.damageState.clearTyrePuncture(e.corner.toUpperCase() as TyreCorner);
        break;
      case "compound_fitted":
        this.setTireCompound(e.compound);
        this.tireWear = 100;
        this.tireWearCorners = { fl: 100, fr: 100, rl: 100, rr: 100 };
        this.tireTemp = 82;
        this.damageState.clearAllPunctures();
        this.justPuncturedCorner = null;
        break;
      case "wing_step":
        this.setup.downforce = e.value;
        break;
      case "wing_repaired":
        this.frontWingDamage = 0;
        this.damageState.repairFrontWing();
        break;
      default:
        break;
    }
    this.onPitEvent?.(e);
  }

  public startPitStop(nextCompound: TireCompound, track: Track): void {
    if (this.pitting || this.finished) return;
    this.nextTireCompound = nextCompound;
    this.pitting = true;
    this.pitStage = "entering";
    this.pitSession = null;
    this.pitDuration = Math.max(2.2 - getEffectivePitLevel(this.upgrades) * 0.25, 1.05);
    this.pitTimer = this.pitDuration;
    this.pitAnimProgress = 0;
    this.pitAnimDuration = this.isPlayer ? 1.35 : 0.75;
    this.boosting = false;
    this.drsActive = false;
    this.inSlipstream = false;

    const teamIdx = track.getTeamSlotIndex(this.team.id);
    const boxPose = track.getPitBoxPose(teamIdx);
    this.pitAnimStartX = this.x;
    this.pitAnimStartZ = this.z;
    this.pitAnimStartYaw = this.yaw;
    this.pitAnimTargetX = boxPose.x;
    this.pitAnimTargetZ = boxPose.z;
    this.pitAnimTargetYaw = boxPose.yaw;
    this.syncTransform();
  }

  public setRollingStart(progress: number, initialSpeed: number, track: Track): void {
    const p = ((progress % 1) + 1) % 1;
    const pt = track.pointAtProgress(p);
    this.x = pt.x;
    this.z = pt.z;
    this.trackY = pt.y;
    this.trackSlope = pt.slope;
    this.trackBank = 0;
    this.yaw = Math.atan2(-pt.tz, pt.tx);
    this.vx = pt.tx * initialSpeed;
    this.vz = pt.tz * initialSpeed;
    this.speed = initialSpeed;
    this.lastProgress = p;
    this.totalProgress = p;
    this.lap = 1;
    this.completedLaps = 0;
    this.lapTime = 0;
    this.bestLap = null;
    this.lastLap = null;
    this.finished = false;
    this.finishTime = null;
    this.pitting = false;
    this.pitRequested = false;
    this.pitTimer = 0;
    this.pitSession = null;
    this.pitStopsCompleted = 0;
    this.tireWear = 100;
    this.tireWearCorners = { fl: 100, fr: 100, rl: 100, rr: 100 };
    this.tireTemps = { fl: 82, fr: 82, rl: 82, rr: 82 };
    this.fuel = 100;
    this.currentSector = p < 0.333 ? 0 : p < 0.667 ? 1 : 2;
    this.sectorElapsed = 0;
    this.sectorTimes = [null, null, null];
    this.offTrackTimer = 0;
    this.trackWarnings = 0;
    this.doubleYellowBreachJustOccurred = false;
    this.virtualEnergy = 100;
    this.penaltySeconds = 0;
    this.syncTransform();
  }

  /** Smoothed steering input, -1..1 (+ = left). */
  public get steeringState(): number {
    return this.smoothSteer;
  }

  public hasErs(): boolean {
    return getClassBoostProfile(this.vehicleClass, this.team?.carCode ?? this.team?.id, getF1RegYear()).hasErs;
  }

  public hasDrs(): boolean {
    return getClassBoostProfile(this.vehicleClass, this.team?.carCode ?? this.team?.id, getF1RegYear()).hasDrs;
  }

  public getTyreProfile(): ClassTyreProfile {
    return getClassTyreProfile(this.vehicleClass, this.team?.carCode ?? this.team?.id);
  }

  public getBoostType(): BoostType {
    const sys = getClassBoostProfile(this.vehicleClass, this.team?.carCode ?? this.team?.id, getF1RegYear()).system;
    if (sys === "ers" || sys === "active_aero_override") return "ers";
    if (sys === "hybrid_mguk") return "hybrid_mguk";
    if (sys === "push_to_pass") return "push_to_pass";
    if (sys === "attack_mode") return "attack_mode";
    if (sys === "bump_draft") return "bump_draft";
    return "none";
  }

  public getBoostLabel(): string {
    return getClassBoostProfile(this.vehicleClass, this.team?.carCode ?? this.team?.id, getF1RegYear()).boostLabel;
  }

  private evaluateErsLock(
    q: TrackQuery,
    track: Track,
    vscActive: boolean,
    safetyCarActive: boolean,
    redFlagActive: boolean
  ): string | null {
    const boostType = this.getBoostType();
    // Strictly block deployment in pit stops, garage, pit lane, pit entry & pit exit
    if (
      this.pitting ||
      this.pitStage !== "none" ||
      this.waitingInGarage ||
      q.inPitLane ||
      this.inPitLane
    ) {
      return "PIT LANE";
    }
    const signedDist = (this.x - q.closestX) * q.nx + (this.z - q.closestZ) * q.nz;
    const pitO = signedDist < 0 ? -signedDist - track.halfWidth : -Infinity;
    const pz = track.pit.classify(q.progress, pitO);
    if (pz.kind === "lane" || pz.kind === "apron" || pz.kind === "gore") {
      return "PIT LANE";
    }
    if (safetyCarActive || vscActive || redFlagActive) {
      return "NEUTRALIZED";
    }
    if (this.mkEmpTimer > 0) {
      return "EMP LOCKED";
    }
    if (this.finished) {
      return "FINISHED";
    }
    if (q.surface === "Gravel" || q.surface === "OffTrack" || q.surface === "Barrier") {
      return "OFF TRACK";
    }
    // Class-authentic minimum deployment thresholds
    const minSpeedMs =
      boostType === "ers"
        ? 24 // ~100 km/h FIA MGU-K threshold
        : boostType === "hybrid_mguk"
          ? 14 // ~58 km/h LMH/LMDh hybrid assist
          : boostType === "attack_mode"
            ? 12 // Formula E Attack Mode
            : 22; // IndyCar / Supercars Push-to-Pass at speed
    if (this.speed < minSpeedMs) {
      return boostType === "ers" ? "SPEED < 100" : "LOW SPEED";
    }
    if (boostType === "push_to_pass" && this.ers < 20) {
      return "COOLING";
    }
    if (this.ers <= 1) {
      this.ersDepletedLock = true;
    } else if (this.ers >= 10) {
      this.ersDepletedLock = false;
    }
    if (this.ersDepletedLock || this.ers <= 1) {
      return boostType === "push_to_pass" ? "COOLING" : "LOW BATTERY";
    }
    return null;
  }

  public setTyrePunctured(corner: TyreCorner, state: TyrePunctureState = "deflated"): boolean {
    const prev = this.damageState.tyrePunctures[corner];
    const changed = this.damageState.setTyrePunctured(corner, state, getDamageMode());
    if (changed) {
      if (state !== "intact") {
        const wk = corner.toLowerCase() as keyof typeof this.tireWearCorners;
        this.tireWearCorners[wk] = 0;
        const c = this.tireWearCorners;
        const avg = (c.fl + c.fr + c.rl + c.rr) / 4;
        const worst = Math.min(c.fl, c.fr, c.rl, c.rr);
        this.tireWear = Math.min(this.tireWear, avg * 0.65 + worst * 0.35);
        if (prev === "intact") this.justPuncturedCorner = corner;
      }
      this.syncTransform();
    }
    return changed;
  }

  public getPuncturedCornersWorldPositions(): Array<{ corner: TyreCorner; x: number; y: number; z: number; shredded: boolean }> {
    const out: Array<{ corner: TyreCorner; x: number; y: number; z: number; shredded: boolean }> = [];
    const tmp = new THREE.Vector3();
    const fwd = Math3D.forwardFromYaw(this.yaw);
    const right = Math3D.rightFromYaw(this.yaw);
    for (const c of ["FL", "FR", "RL", "RR"] as const) {
      const st = this.damageState.tyrePunctures[c];
      if (st === "intact") continue;
      const sp = this.rig.damagePivots?.suspPivots?.[c];
      if (sp) {
        sp.getWorldPosition(tmp);
        out.push({ corner: c, x: tmp.x, y: Math.max(0.06, tmp.y - 0.30), z: tmp.z, shredded: st === "shredded" });
      } else {
        const sx = c.startsWith("F") ? 1.55 : -1.55;
        const sz = c.endsWith("L") ? -0.82 : 0.82; // canonical: -Z=LEFT, +Z=RIGHT
        out.push({
          corner: c,
          x: this.x + fwd.x * sx + right.x * sz,
          y: this.trackY + 0.08,
          z: this.z + fwd.z * sx + right.z * sz,
          shredded: st === "shredded",
        });
      }
    }
    return out;
  }

  public override syncTransform(): void {
    super.syncTransform();
    // Dynamic suspension pitch (brake dive / accel squat), cornering roll, puncture tilt & kerb vibration
    const pOff = this.damageState.getPunctureChassisOffsets();
    const suspMult = this.vehicleClass === "rally" ? 1.48 : this.vehicleClass === "gt" ? 1.18 : this.vehicleClass === "endurance" ? 1.06 : 1.0;
    const targetPitch = Math3D.clamp(-this.gLong * 0.011 * suspMult + pOff.pitchOffsetRad, -0.095, 0.095);
    const targetRoll = Math3D.clamp(this.gLat * 0.014 * suspMult + pOff.rollOffsetRad, -0.105, 0.105);
    this.bodyPitch = Math3D.lerp(this.bodyPitch, targetPitch, 0.16);
    this.bodyRoll = Math3D.lerp(this.bodyRoll, targetRoll, 0.16);
    const kerbVib =
      !this.pitting &&
      Math.abs(this.speed) > 12 &&
      (this.surface === "Kerb" || this.surface === "Gravel")
        ? Math.sin(performance.now() * 0.065) * (this.surface === "Gravel" ? 0.055 : 0.022)
        : 0;
    this.root.position.y = this.trackY + this.pitLiftY + kerbVib + this.suspBounceY;
    this.root.rotation.order = "YZX";
    this.root.rotation.x = this.bodyRoll - Math.atan(this.trackBank);
    this.root.rotation.z = this.bodyPitch + Math3D.clamp(this.trackSlope, -0.22, 0.22);
    const boostType = this.getBoostType();
    const ersActive = boostType === "ers" && this.boosting && !this.pitting && !this.finished;
    const hybridActive = (boostType === "hybrid_mguk" || boostType === "attack_mode") && this.boosting && !this.pitting && !this.finished;
    const p2pActive = boostType === "push_to_pass" && this.boosting && !this.pitting && !this.finished;
    const now = performance.now();
    const fxStep = 1 - Math.exp(-Math.min(0.1, (now - this.boostFxAt) / 1000) * 9);
    this.boostFxAt = now;
    const targetFx = ersActive
      ? ERS_LEVELS[this.setup.ersLevel].fxScale
      : hybridActive || p2pActive
        ? 0.72
        : 0;
    this.boostFx += (targetFx - this.boostFx) * fxStep;
    const fading = this.boostFx > 0.03;
    const fade = Math.min(1, this.boostFx);
    this.ersFxGroup.visible = fading;
    const flameOn =
      ersActive ||
      p2pActive ||
      this.exhaustPopTimer > 0 ||
      this.shiftPopTimer > 0 ||
      this.mkTurboTimer > 0 ||
      this.mkPitSurgeTimer > 0 ||
      this.mkThunderstormTimer > 0 ||
      this.mkFeverTimer > 0 ||
      this.mkStarTimer > 0 ||
      this.mkOverboostTimer > 0 ||
      this.mkDrsBurstTimer > 0;
    this.rig.flame.visible = flameOn;
    const flameMat = this.rig.flame.material as THREE.MeshBasicMaterial | undefined;
    if (this.mkFeverTimer > 0 && flameMat?.color) {
      flameMat.color.setHex(0xd946ef);
    } else if (this.mkThunderstormTimer > 0 && flameMat?.color) {
      flameMat.color.setHex(0x38bdf8);
    }
    if (fading) {
      const ersSpec = hybridActive
        ? { primaryHex: 0x38bdf8, secondaryHex: 0xe0f2fe, fxScale: this.boostFx }
        : { ...ERS_LEVELS[this.setup.ersLevel], fxScale: this.boostFx };
      const t = performance.now() * 0.025;
      const pulse = 0.5 + 0.5 * Math.sin(t * 2.1);
      // Distinct shade per ERS mode: 1 = Lighter sky-blue, 2 = Medium cobalt-indigo, 3 = Darker deep violet
      const cA = ersSpec.primaryHex;
      const cB = ersSpec.secondaryHex;
      const rCol = ((((cA >> 16) & 0xff) * (1 - pulse) + ((cB >> 16) & 0xff) * pulse)) / 255;
      const gCol = ((((cA >> 8) & 0xff) * (1 - pulse) + ((cB >> 8) & 0xff) * pulse)) / 255;
      const bCol = (((cA & 0xff) * (1 - pulse) + (cB & 0xff) * pulse)) / 255;
      this.ersDiffuserMat.color.setRGB(rCol, gCol, bCol);
      this.ersDiffuserMat.opacity = Math.min(0.95, (0.48 + 0.28 * pulse) * (0.85 + 0.25 * ersSpec.fxScale)) * fade;
      this.ersTrailMat.color.setRGB(rCol, gCol, bCol);
      if (this.ersLight) {
        this.ersLight.intensity = (2.6 + Math.sin(t * 2.4) * 0.9) * ersSpec.fxScale;
        this.ersLight.color.setRGB(rCol, gCol, bCol);
      }
      const trailScaleX =
        (0.58 + (Math.abs(this.speed) / 65) * 0.9 + Math.sin(t * 3.1) * 0.12) * ersSpec.fxScale;
      this.ersTrailL.scale.x = trailScaleX;
      this.ersTrailR.scale.x = trailScaleX;
      this.ersTrailMat.opacity = (0.20 + 0.18 * (0.5 + 0.5 * Math.cos(t * 2.9))) * (0.78 + 0.26 * ersSpec.fxScale) * fade;
      const ringScale = (0.92 + 0.30 * (0.5 + 0.5 * Math.sin(t * 3.7))) * (0.88 + 0.16 * ersSpec.fxScale);
      this.ersExhaustRing.scale.set(ringScale, ringScale, ringScale);
      this.ersExhaustRingMat.color.setHex(pulse > 0.5 ? cA : cB);
      this.rig.flame.scale.set(1.0 + 0.18 * ersSpec.fxScale, (0.82 + Math.random() * 0.55) * ersSpec.fxScale, 1.0 + 0.18 * ersSpec.fxScale);
      if (flameMat && flameMat.color) {
        flameMat.color.setHex(pulse > 0.5 ? cA : cB);
      }
    } else {
      if (this.ersLight) this.ersLight.intensity = 0;
      if (flameOn) {
        const flick = 0.85 + Math.random() * 0.45;
        this.rig.flame.scale.set(1, flick, 1);
      }
      if (flameMat && flameMat.color) {
        flameMat.color.setHex(0xffaa22);
      }
    }
    if (this.rig.brakeGlowMat) {
      const tempGlow = Math.max(0, (this.brakeTemp - 360) / 380);
      const pedalGlow =
        this.brakePct > 25 && Math.abs(this.speed) > 15
          ? (this.brakePct / 100) * 0.85
          : 0;
      this.rig.brakeGlowMat.emissiveIntensity = Math.min(4.2, Math.max(tempGlow, pedalGlow) * 4.2);
    }
    if (this.rig.rainLightMat) {
      const shouldFlash =
        this.inPitLane || this.lastWeather !== "dry" || this.pitting || this.brakePct > 25;
      this.rig.rainLightMat.emissiveIntensity = shouldFlash
        ? Math.sin(performance.now() * 0.025) > 0
          ? 7.0
          : 0.4
        : 0.5;
    }
    const hasBubble =
      this.mkShieldTimer > 0 ||
      this.mkSpawnShieldTimer > 0 ||
      this.mkCarbonArmourTimer > 0 ||
      this.mkJuggernautTimer > 0 ||
      this.mkStarTimer > 0 ||
      this.mkGhostTimer > 0;
    this.shieldBubble.visible = hasBubble;
    if (hasBubble) {
      this.shieldMat.color.setHex(
        this.mkJuggernautTimer > 0
          ? 0xf59e0b
          : this.mkStarTimer > 0
            ? 0xfacc15
            : this.mkGhostTimer > 0
              ? 0xe2e8f0
              : this.mkCarbonArmourTimer > 0
                ? 0x94a3b8
                : 0x38bdf8
      );
      this.shieldMat.opacity = this.mkGhostTimer > 0 ? 0.18 : this.mkSpawnShieldTimer > 0 ? 0.22 : 0.3;
      this.shieldBubble.rotation.y += 0.04;
    }
    if (this.rig.tailLightMats && this.rig.tailLightMats.length > 0) {
      const brakingNow = this.brakePct > 15;
      for (const m of this.rig.tailLightMats) {
        m.emissiveIntensity = brakingNow ? 5.2 : 0.35;
      }
    }
    this.rig.frontLeftSteer.rotation.y = this.steerAngle;
    this.rig.frontRightSteer.rotation.y = this.steerAngle;
    if (this.rig.steeringWheel) {
      this.rig.steeringWheel.rotation.x = -this.steerAngle * 2.8;
    }
    if (this.rig.driverHelmet) {
      this.rig.driverHelmet.rotation.y = this.steerAngle * 0.42;
    }
    for (let wi = 0; wi < this.rig.wheels.length; wi++) {
      // Lock front wheel rolling spin when frontWheelsLocked is active (no-ABS heavy braking)
      const isFront = wi < 2;
      this.rig.wheels[wi].rotation.z = isFront ? this.wheelSpinFront : this.wheelSpin;
    }
    // Wide, dramatic black-wing DRS slot opening + 2026 active aero front wing flaps
    this.rig.drsFlap.rotation.z = (this.rig.drsOpenAngle ?? -0.68) * this.drsOpenAmount;
    const pivots = this.rig.damagePivots;
    if (pivots?.activeFrontFlapL) {
      pivots.activeFrontFlapL.rotation.z = -0.32 * this.drsOpenAmount;
    }
    if (pivots?.activeFrontFlapR) {
      pivots.activeFrontFlapR.rotation.z = -0.32 * this.drsOpenAmount;
    }

    // Zero-noise locked-pivot 3-stage destruction visuals (shared by Blender & Non-Blender rigs)
    this.damageState.vehicleClass = this.vehicleClass;
    this.damageState.syncFromLegacy(
      this.frontWingDamage,
      this.rearWingDamage,
      this.suspensionDamage,
      getDamageMode()
    );
    if (pivots) {
      const f = this.damageState.parts.frontAero;
      const fwStage = this.damageState.frontWingStage;
      const hasModularFw = Boolean(pivots.frontWingMain);
      if (hasModularFw) {
        if (pivots.frontAero) {
          pivots.frontAero.visible = true;
          pivots.frontAero.rotation.z = f.stage === "cracked" ? -f.droopRad * 0.6 : 0;
        }
        const dmgL = this.damageState.frontWingSide === "L" || this.damageState.frontWingSide === "both";
        const dmgR = this.damageState.frontWingSide === "R" || this.damageState.frontWingSide === "both";
        if (pivots.frontWingEndplateL) pivots.frontWingEndplateL.visible = !(fwStage >= 1 && dmgL);
        if (pivots.frontWingEndplateR) pivots.frontWingEndplateR.visible = !(fwStage >= 1 && dmgR);
        if (pivots.frontWingFlapL) pivots.frontWingFlapL.visible = !(fwStage >= 2 && dmgL);
        if (pivots.frontWingFlapR) pivots.frontWingFlapR.visible = !(fwStage >= 2 && dmgR);
        if (pivots.frontWingMain) pivots.frontWingMain.visible = fwStage < 3;
        if (pivots.frontWingFractureL) pivots.frontWingFractureL.visible = fwStage >= 2 && dmgL;
        if (pivots.frontWingFractureR) pivots.frontWingFractureR.visible = fwStage >= 2 && dmgR;
      } else if (pivots.frontAero) {
        pivots.frontAero.visible = f.stage !== "detached";
        pivots.frontAero.rotation.z = f.stage === "cracked" ? -f.droopRad : 0;
      }

      // Per-corner puncture tyre state swap + 34–44 mm ride-height drop + rolling wobble
      if (pivots.tireStates) {
        const rolling = Math.abs(this.speed) > 1.0 && !this.pitting;
        for (const c of ["FL", "FR", "RL", "RR"] as const) {
          const st = this.damageState.tyrePunctures[c];
          const ts = pivots.tireStates[c];
          const hasReplacement = st === "deflated" ? Boolean(ts?.deflated) : st === "shredded" ? Boolean(ts?.shredded) : true;
          if (ts) {
            // Never hide the intact wheel unless a visible damaged carcass mesh exists
            if (ts.intact) ts.intact.visible = st === "intact" || !hasReplacement;
            if (ts.deflated) ts.deflated.visible = st === "deflated";
            if (ts.shredded) ts.shredded.visible = st === "shredded";
          }
          const sp = pivots.suspPivots?.[c];
          const baseY = pivots.suspBaseY?.[c];
          if (sp && baseY !== undefined) {
            const wobbleY = st !== "intact" && rolling ? Math.sin(this.wheelSpin * 2.0) * (st === "shredded" ? 0.022 : 0.012) : 0;
            sp.position.y = baseY - pOff.cornerDropM[c] + wobbleY;
            sp.rotation.x = st !== "intact" && rolling ? Math.sin(this.wheelSpin * 1.5) * 0.055 : 0;
          }
        }
      }

      // Sidepod & floor damage overlays
      if (pivots.sidepodDamageL) pivots.sidepodDamageL.visible = this.damageState.sidepodDamage.L >= 0.25;
      if (pivots.sidepodDamageR) pivots.sidepodDamageR.visible = this.damageState.sidepodDamage.R >= 0.25;
      if (pivots.floorDamageL) pivots.floorDamageL.visible = this.damageState.floorDamage.L >= 0.25;
      if (pivots.floorDamageR) pivots.floorDamageR.visible = this.damageState.floorDamage.R >= 0.25;

      // Rear wing endplate detachment before main assembly
      const r = this.damageState.parts.rearAero;
      if (pivots.rearWingEndplateL) pivots.rearWingEndplateL.visible = r.stage !== "detached";
      if (pivots.rearWingEndplateR) pivots.rearWingEndplateR.visible = r.stage !== "detached";
      if (pivots.rearWingAssembly) pivots.rearWingAssembly.visible = r.stage !== "detached";
      if (pivots.rearAero) {
        pivots.rearAero.visible = r.stage !== "detached";
        pivots.rearAero.rotation.z = r.stage === "cracked" ? r.droopRad : 0;
      }
      const lp = this.damageState.parts.lightPod;
      if (pivots.lightPod) {
        pivots.lightPod.visible = lp.stage !== "detached";
        pivots.lightPod.rotation.z = lp.stage === "cracked" ? -lp.droopRad : 0;
      }
      const mf = this.damageState.parts.mudflaps;
      if (pivots.mudflaps) {
        pivots.mudflaps.visible = mf.stage !== "detached";
        pivots.mudflaps.rotation.z = mf.stage === "cracked" ? mf.droopRad : 0;
      }
      if (pivots.windshieldCrack) {
        pivots.windshieldCrack.visible = this.damageState.parts.windshield.stage !== "intact";
      }
      if (pivots.headlightMats) {
        const hl = this.damageState.parts.headlights;
        const flicker = hl.stage === "cracked" && Math.sin(performance.now() * 0.04) > 0.25;
        for (const hm of pivots.headlightMats) {
          hm.color.setHex(
            hl.stage === "intact" ? 0xfef9c3 : flicker ? 0xfef08a : 0x334155
          );
        }
      }
    }
  }

  public displayKmh(): number {
    return Math.round(Math.abs(this.speed) * 4.1);
  }

  public gear(): number {
    const kmh = this.displayKmh();
    if (this.vehicleClass === "nascar") {
      // 2026 Next Gen 5-speed sequential gearbox
      if (kmh <= 82) return 1;
      if (kmh <= 146) return 2;
      if (kmh <= 206) return 3;
      if (kmh <= 262) return 4;
      return 5;
    }
    if (kmh <= 45) return 1;
    if (kmh <= 90) return 2;
    if (kmh <= 140) return 3;
    if (kmh <= 190) return 4;
    if (kmh <= 235) return 5;
    if (kmh <= 280) return 6;
    if (kmh <= 320) return 7;
    return 8;
  }

  public rpmRatio(): number {
    const kmh = this.displayKmh();
    if (this.vehicleClass === "nascar") {
      const nRanges: Record<number, [number, number]> = {
        1: [0, 88],
        2: [74, 152],
        3: [138, 212],
        4: [196, 268],
        5: [252, 336],
      };
      const [lo, hi] = nRanges[this.gear()] ?? [0, 336];
      return Math3D.clamp((kmh - lo) / (hi - lo), 0.16, 1.0);
    }
    const ranges: Record<number, [number, number]> = {
      1: [0, 50],
      2: [40, 95],
      3: [85, 145],
      4: [135, 195],
      5: [185, 240],
      6: [230, 285],
      7: [275, 325],
      8: [310, 375],
    };
    const [low, high] = ranges[this.gear()];
    return Math3D.clamp((kmh - low) / (high - low), 0.15, 1.0);
  }

  public aiControls(
    track: Track,
    otherCars: readonly Car[],
    selfIdx: number,
    weather: TrackWeather = "dry",
    totalLaps = 3,
    safetyCarActive = false,
    isTimedSession = false,
    rcSpeedFactor = 1.0,
    rcMaxSpeedMs: number | null = null,
    rcAllowOvertake = true,
    hybridDirective?: HybridAiDirective
  ): Controls {
    const q = track.query(this.x, this.z, this.trackY);
    const speedFrac = Math3D.clamp(this.speed / 60, 0.25, 1.0);
    // A long aim point cuts across tight corners and drags the car off line.
    const aimM = 14 + 30 * speedFrac;
    const lookahead = (q.progress + track.lapFraction(aimM)) % 1;
    // Multi-horizon lookahead: spot sharp corners early (further ahead in damp/wet)
    const wetPad = this.surfaceWeather ? 50 * Math.min(0.9, this.surfaceWeather.wetness)
      : weather === "wet" ? 45 : weather === "damp" ? 22 : 0; // metres
    const nearPt = track.pointAtProgress((q.progress + track.lapFraction(55 + wetPad * 0.4)) % 1);
    const midPt = track.pointAtProgress((q.progress + track.lapFraction(125 + wetPad * 0.7)) % 1);
    const farPt = track.pointAtProgress((q.progress + track.lapFraction(220 + wetPad)) % 1);
    const target = track.pointAtProgress(lookahead);
    const maxCurv = Math.max(
      Math.abs(nearPt.curvature),
      Math.abs(midPt.curvature),
      Math.abs(farPt.curvature)
    );

    const cat: AutonomousCategory =
      this.vehicleClass === "nascar" ||
      track.spec.id.startsWith("nascar_") ||
      Boolean(getNascarTrackById(track.spec.id))
        ? "nascar"
        : this.vehicleClass === "rally"
          ? "rally"
          : this.vehicleClass === "gt"
            ? "gt"
            : "f1";
    const isF1 = cat === "f1";
    const isHardPlus = this.aiDifficultyMult >= 1.0;
    let position = 1;
    let fighting = false;
    for (const o of otherCars) {
      if (o === this) continue;
      if (o.totalProgress > this.totalProgress) position++;
      if (Math.hypot(o.x - this.x, o.z - this.z) < 20) fighting = true;
    }
    const f1Spec = F1_AI_DIFFICULTY[this.aiDifficulty] ?? F1_AI_DIFFICULTY.medium;
    const craft = isF1
      ? isTimedSession
        ? { ...f1Spec.racecraft, block: 0, room: Math.max(f1Spec.racecraft.room, 4.0) }
        : f1Spec.racecraft
      : RACECRAFT[resolveAiMode(this.aiMode, { timed: isTimedSession, lap: this.lap, totalLaps, position, fighting })];
    const aggroTow = isF1 ? !isTimedSession && f1Spec.aggroTow : craft === RACECRAFT.aggressive;
    const towEnabled = isF1 ? !isTimedSession && this.aiDifficultyLevel >= 0.5 : craft !== RACECRAFT.clean;

    // AI tire wear & weather strategy: box when tires wear down or weather mismatches compound
    if (!this.finished && !this.pitting && this.pitCooldown <= 0 && totalLaps > 1 && this.totalProgress > 0.25) {
      const next = pitDecision({
        compound: this.tireCompound,
        wearLeft: this.tireWear,
        weather,
        totalLaps,
        lapsLeft: totalLaps - this.lap + 1,
        threshold: switchThreshold(this.name),
        qualifying: isTimedSession,
      });
      const treaded = (c: TireCompound) => c === "inter" || c === "wet";
      // A weather-managed car ignores instant grip-based switches: its pit wall makes those calls.
      if (next && (!this.weatherManaged || this.tireWear <= CLIFF_WEAR_LEFT)) {
        this.pitRequested = true;
        this.nextTireCompound = this.weatherManaged && treaded(next) !== treaded(this.tireCompound)
          ? this.tireCompound : next;
      }
    }

    const teamIdx = track.getTeamSlotIndex(this.team.id);
    const pitPose = track.getPitBoxPose(teamIdx);
    const distToPitEntry = track.pit.metresAhead(q.progress, track.pit.entryStart);
    const prePitEntry =
      this.pitRequested && !q.inPitLane && !track.pit.inEntryApproach(q.progress) && distToPitEntry < 120;
    const approachingPitEntry =
      this.pitRequested && !q.inPitLane && track.pit.inEntryApproach(q.progress);
    const inPitApproach = this.pitRequested && q.inPitLane;

    let tx: number;
    let tz: number;
    let towSpeedCap = 999;
    let attackingRival = false;
    let givingTow = false;

    if (approachingPitEntry) {
      // Tight S-curve pit-entry tracking (clear of the pit-wall nose)
      const tgt = track.pit.driveTarget(q.progress, 12);
      tx = tgt.x;
      tz = tgt.z;
    } else if (inPitApproach) {
      // Stay centered in Fast Lane until ~15 m before pit box, then angle smoothly in
      if (track.pit.metresAhead(q.progress, pitPose.progress) < 15) {
        tx = pitPose.x;
        tz = pitPose.z;
      } else {
        const tgt = track.pit.driveTarget(q.progress, 12);
        tx = tgt.x;
        tz = tgt.z;
      }
    } else if (prePitEntry) {
      // Pre-entry positioning: move smoothly to the pit-entry edge well ahead of the cone
      const pitSideOffset = -(track.halfWidth - 2.6);
      tx = target.x + target.nx * pitSideOffset;
      tz = target.z + target.nz * pitSideOffset;
    } else {
      // Authentic outside -> apex -> exit ideal racing line
      const apexSign = Math3D.clamp((nearPt.curvature * 0.65 + midPt.curvature * 0.35) * 195, -1, 1);
      const entrySwing = Math3D.clamp(-farPt.curvature * 120, -1, 1) * (track.halfWidth * 0.16);
      const apexBias =
        apexSign * (track.halfWidth * 0.56) + (Math.abs(nearPt.curvature) < 0.006 ? entrySwing : 0);
      const hybridLaneBias =
        hybridDirective && !safetyCarActive && rcAllowOvertake && !this.finished
          ? hybridDirective.laneBiasM * 0.45
          : 0;
      let laneOffset = Math3D.clamp(
        this.aiLaneOffset * 0.15 + apexBias + hybridLaneBias,
        -track.halfWidth + 3.4,
        track.halfWidth - 3.4
      );
      const fwd = Math3D.forwardFromYaw(this.yaw);
      const right = Math3D.rightFromYaw(this.yaw);

      // Teammate Slipstream Tow during Qualifying & Free Practice when Aggressive Mode is active
      if (isTimedSession && this.teammateTow && !this.isPlayer) {
        const player = otherCars.find((c) => c.isPlayer);
        if (player && player.team.id === this.team.id && !player.pitting) {
          const pdx = player.x - this.x;
          const pdz = player.z - this.z;
          const fPlayer = pdx * fwd.x + pdz * fwd.z;
          const rPlayer = pdx * right.x + pdz * right.z;
          if (fPlayer < -10 && fPlayer > -58 && maxCurv < 0.013) {
            // Pull directly onto player's line ahead to deliver a steady slipstream tow
            const pQuery = track.query(player.x, player.z, player.trackY);
            const pPt = track.pointAtProgress(pQuery.progress);
            const playerLat = (player.x - pPt.x) * pPt.nx + (player.z - pPt.z) * pPt.nz;
            laneOffset = Math3D.clamp(
              Math3D.lerp(laneOffset, playerLat, 0.85),
              -track.halfWidth + 3.4,
              track.halfWidth - 3.4
            );
            towSpeedCap = Math.max(player.speed + 2.5, 42);
            givingTow = true;
          } else if (fPlayer >= -10 && fPlayer < 6 && Math.abs(rPlayer) < 7.0) {
            // Cleanly step off-line and lift so player owns the apex on their hotlap
            const pullOff = rPlayer >= 0 ? -5.4 : 5.4;
            laneOffset = Math3D.clamp(
              pullOff,
              -track.halfWidth + 3.2,
              track.halfWidth - 3.2
            );
            towSpeedCap = Math.max(18, player.speed - 6);
            givingTow = true;
          }
        }
      }

      if (!givingTow) {
        for (let idx = 0; idx < otherCars.length; idx++) {
          if (idx === selfIdx) continue;
          const other = otherCars[idx];
          const dx = other.x - this.x;
          const dz = other.z - this.z;
          const f = dx * fwd.x + dz * fwd.z;
          const r = dx * right.x + dz * right.z;

          // 0. Blue-flag compliance: lapped car yields cleanly off the racing line
          if (
            f < 0 &&
            f > -24 &&
            other.completedLaps > this.completedLaps &&
            Math.abs(r) < 6.0
          ) {
            const yieldDir = r >= 0 ? -5.8 : 5.8;
            laneOffset = Math3D.clamp(
              yieldDir,
              -track.halfWidth + 3.2,
              track.halfWidth - 3.2
            );
            break;
          }
          // 1. Wheel-to-wheel side-by-side collision avoidance
          else if (Math.abs(f) <= 3.6 && Math.abs(r) < craft.room + 0.5) {
            const avoid = r >= 0 ? -craft.room : craft.room;
            laneOffset = Math3D.clamp(
              laneOffset + avoid,
              -track.halfWidth + 3.4,
              track.halfWidth - 3.4
            );
          }
          // 2. Slipstream on straights: every mode uses the tow
          else if (f >= craft.pullOut && f < 34 && Math.abs(r) < 5.6 && maxCurv < 0.011) {
            laneOffset = Math3D.clamp(
              laneOffset + Math3D.clamp(r * 0.55, -3.4, 3.4),
              -track.halfWidth + 3.4,
              track.halfWidth - 3.4
            );
            attackingRival = true;
          }
          // 3. Pull out to pass; aggressive drivers dive for the inside
          else if (
            f > 0 && f < craft.pullOut && Math.abs(r) < 4.0 &&
            (this.speed > other.speed + craft.closing || f < 8)
          ) {
            const dive = aggroTow && maxCurv >= 0.008;
            const push = dive ? apexSign * 5.1 : r >= 0 ? -5.1 : 5.1;
            laneOffset = Math3D.clamp(
              laneOffset + push,
              -track.halfWidth + 3.2,
              track.halfWidth - 3.2
            );
            attackingRival = true;
            break;
          }
          // 4. Firm defensive blocking when a faster rival closes on a straight
          else if (
            craft.block > 0 &&
            this.yieldSecs <= 0 &&
            f < -2.5 &&
            f > -22 &&
            other.speed > this.speed + 1.5 &&
            Math.abs(r) < 4.8 &&
            maxCurv < 0.011
          ) {
            const inside = aggroTow ? apexSign * 1.2 : 0;
            const block = Math3D.clamp(r * craft.block + inside, -3.2, 3.2);
            laneOffset = Math3D.clamp(
              laneOffset + block,
              -track.halfWidth + 3.8,
              track.halfWidth - 3.8
            );
          }
        }
      }

      tx = target.x + target.nx * laneOffset;
      tz = target.z + target.nz * laneOffset;
    }

    const desiredYaw = Math.atan2(-(tz - this.z), tx - this.x);
    const diff = Math3D.wrapAngle(desiredYaw - this.yaw);

    const curveSeverity = Math3D.clamp(maxCurv * 14, 0, 1);
    const pace = this.finished ? 0.55 : this.aiPace;
    const tireSpec = TIRE_SPECS[this.tireCompound];
    const compoundGrip =
      weather === "dry"
        ? tireSpec.dryGrip
        : weather === "damp"
          ? tireSpec.dampGrip
          : tireSpec.wetGrip;
    const wearPace = 0.72 + 0.28 * (this.tireWear / 100);
    const wetBonus = weather === "dry" || !this.stats ? 0 : (this.stats.wetSkill - 90) * 0.003;
    const weatherPaceMult = (this.surfaceWeather ? 1 - 0.31 * Math.min(0.9, this.surfaceWeather.wetness)
      : weather === "wet" ? 0.72 : weather === "damp" ? 0.86 : 1.0) + wetBonus;
    const baseStraightSpeed = 57.5;
    // Later braking on Hard/Expert/Legend or Aggressive Mode when attacking
    const attackBrakeTrim = attackingRival || craft.brakeTrim < 0 ? craft.brakeTrim : 0;
    const cornerDropFrac = Math3D.clamp(
      0.66 - (this.aiDifficultyMult - 0.9) * 0.14 - attackBrakeTrim -
        (attackingRival && this.stats ? (this.stats.racecraft - 90) * 0.002 : 0),
      0.38,
      0.68
    );
    const rcNeutralized = safetyCarActive || rcMaxSpeedMs !== null || rcSpeedFactor < 0.99;
    const rawRcCap = rcMaxSpeedMs !== null ? rcMaxSpeedMs : safetyCarActive ? 35 : 999;
    // Clamp immediately from actual car speed (never ramp down from 999!) so AI obeys
    // Yellow / VSC / SC / FCY / Red Flag smoothly in ~2-3s instead of taking ~68s.
    if (rcNeutralized) {
      this.rcSpeedCapSmooth = Math.min(this.rcSpeedCapSmooth, Math.max(this.speed + 1.5, rawRcCap));
      const rampRate = 16.0 / 60;
      this.rcSpeedCapSmooth =
        this.rcSpeedCapSmooth > rawRcCap
          ? Math.max(rawRcCap, this.rcSpeedCapSmooth - rampRate)
          : Math.min(rawRcCap, this.rcSpeedCapSmooth + rampRate * 0.8);
    } else {
      this.rcSpeedCapSmooth = 999;
    }
    const scCap = rcNeutralized ? this.rcSpeedCapSmooth : 999;
    // Enforce clean queue spacing behind the car directly ahead under Safety Car / VSC / FCY
    let queueSpeedCap = 999;
    if (rcNeutralized && !this.inPitLane && !this.pitting) {
      const fwd = Math3D.forwardFromYaw(this.yaw);
      for (let j = 0; j < otherCars.length; j++) {
        if (j === selfIdx) continue;
        const other = otherCars[j];
        if (!other || other.finished || other.inPitLane || other.pitting) continue;
        const dx = other.x - this.x;
        const dz = other.z - this.z;
        const along = dx * fwd.x + dz * fwd.z;
        const lat = Math.abs(dx * -fwd.z + dz * fwd.x);
        if (along > 0 && along < 22 && lat < 4.5) {
          queueSpeedCap = Math.min(
            queueSpeedCap,
            along < 12 ? Math.max(0, other.speed - 4) : Math.max(8, other.speed * 0.92)
          );
        }
      }
    }
    const pitBoxDist = inPitApproach ? track.pit.metresAhead(q.progress, pitPose.progress) : 999;

    // Physics-synchronized corner-speed & braking solver:
    // v_corner = sqrt(mu_effective * g * radius), braked from exact stopping distance ahead.
    const aiBankRad = track.bankAt(q.progress);
    const aiEffLatLimit =
      computeDisciplineLateralLimitMs2(
        this.vehicleClass,
        Math.max(this.speed, 30),
        "Asphalt",
        track.spec.surfaceType ?? "asphalt",
        aiBankRad
      ) *
      Math3D.clamp(compoundGrip * wearPace, 0.68, 1.08) *
      (0.92 + (this.aiDifficultyMult - 0.85) * 0.12);
    const aiBrakeDecel =
      computeDisciplineBrakeDecelMs2(this.vehicleClass, Math.max(this.speed, 30)) *
      Math3D.clamp(weatherPaceMult, 0.65, 1.0) *
      0.86;
    const segLen = Math.max(track.totalLen / Math.max(track.points.length, 1), 0.5);
    // Include current position (0 m) and dense near-field horizons so the AI never
    // accelerates blindly through the second apex of a chicane or tight hairpin.
    const horizons: readonly number[] = [0, 6, 12, 20, 30, 42, 56, 75, 100, 130, 170, 220];
    let physicsCornerCap = 999;
    for (const dAhead of horizons) {
      const hPt = track.pointAtProgress((q.progress + track.lapFraction(dAhead + wetPad * 0.4)) % 1);
      // track.points[].curvature is sin(delta_theta) = segLen / R
      const invR = Math.min(Math.abs(hPt.curvature) / segLen, 0.3);
      if (invR > 0.004) {
        // Safety factor (0.78) accounts for discrete steering/slip-angle overshoot and trail-braking
        const vCorner = Math.sqrt((aiEffLatLimit * 0.78) / invR);
        const vEntry =
          dAhead <= 10
            ? vCorner
            : Math.sqrt(vCorner * vCorner + 2 * aiBrakeDecel * Math.max(dAhead - 12, 1));
        if (vEntry < physicsCornerCap) physicsCornerCap = vEntry;
      }
    }

    if (
      hybridDirective?.teamPitCompound &&
      !this.finished &&
      !this.pitRequested &&
      !this.pitting &&
      this.pitCooldown <= 0 &&
      totalLaps > 1
    ) {
      this.pitRequested = true;
      this.nextTireCompound = hybridDirective.teamPitCompound;
    }

    const hybridPaceScale =
      hybridDirective && !rcNeutralized && !this.finished ? hybridDirective.paceScale : 1.0;

    const rawTargetSpeed = inPitApproach
      ? pitBoxDist < 15
        ? 10.5
        : 14.5
      : approachingPitEntry
        ? 15.5
        : prePitEntry
          ? Math.max(18, 26 * (distToPitEntry / 120) + 14)
          : Math.min(
              physicsCornerCap,
              Math.max(
                track.spec.streetCircuit ? 13 : weather === "wet" ? 16 : 19.5,
                baseStraightSpeed *
                  pace *
                  hybridPaceScale *
                  this.aiDifficultyMult *
                  weatherPaceMult *
                  Math3D.clamp(compoundGrip * wearPace, 0.68, 1.08) *
                  (1 - cornerDropFrac * curveSeverity) *
                  (rcNeutralized ? rcSpeedFactor : 1.0)
              )
            );
    if (this.teamOrder) {
      const push = this.teamOrder === "push";
      this.setup = { ...this.setup, fuelMix: push ? "rich" : "lean", ersLevel: push ? 3 : 1 };
    } else if (!this.setupBeforePolicy) {
      // Dynamic AI Fuel Consumption (FC) & mix management
      if (rcNeutralized) {
        this.setup = { ...this.setup, fuelMix: "lean", ersLevel: 1 };
      } else {
        const effLaps = Math.max(1, this.sessionLaps >= 100 ? 20 : this.sessionLaps);
        const remainLaps = Math.max(0.25, effLaps - this.totalProgress);
        const remainFrac = Math.min(1, remainLaps / effLaps);
        const marginPct = this.fuel - remainFrac * 100;
        const desiredMix: FuelMix =
          this.fuel < 12 || marginPct < -4
            ? "lean"
            : attackingRival && marginPct > 12
              ? "rich"
              : "standard";
        const desiredErsLevel =
          hybridDirective?.teamErsLevel ?? this.setup.ersLevel;
        if (this.setup.fuelMix !== desiredMix || this.setup.ersLevel !== desiredErsLevel) {
          this.setup = { ...this.setup, fuelMix: desiredMix, ersLevel: desiredErsLevel };
        }
      }
    }
    const yielding = this.yieldSecs > 0;
    const headingErrCap = Math.abs(diff) > 0.22 ? Math.max(10, 26 - Math.abs(diff) * 20) : 999;
    const targetSpeed =
      Math.min(rawTargetSpeed, scCap, queueSpeedCap, towSpeedCap, headingErrCap) *
      (yielding ? 0.86 : 1);
    const canBoost =
      this.hasErs() &&
      !safetyCarActive &&
      rcAllowOvertake &&
      !rcNeutralized &&
      !this.finished &&
      !this.pitRequested &&
      !yielding &&
      this.teamOrder !== "conserve" &&
      this.ers > (this.teamOrder === "push" ? 8 : craft.ers) &&
      Math.abs(diff) < 0.14 &&
      (q.isDrsZone || (attackingRival && towEnabled && maxCurv < 0.01) ||
        (this.teamOrder === "push" && maxCurv < 0.01) ||
        Boolean(hybridDirective?.aeroOvertake && this.ers > 10 && maxCurv < 0.01));

    const fallbackControls: Controls = {
      throttle: this.speed < targetSpeed,
      brake: this.speed > targetSpeed + (rcNeutralized ? 4.0 : craft.brakeMargin),
      left: diff > 0.035,
      right: diff < -0.035,
      boost: canBoost,
    };

    // F1 uses a single difficulty-conditioned policy across all 5 tiers and traffic.
    // GT, Rally, and NASCAR keep their existing Hard+ non-traffic gating unchanged.
    const offRoad = this.surface === "Gravel" || this.surface === "OffTrack" || this.surface === "Barrier";
    const policyAllowed = isF1 ? true : isHardPlus && !fighting;
    if (
      Car.useAutonomousPolicy &&
      policyAllowed &&
      !offRoad &&
      !this.teamOrder && this.yieldSecs <= 0 && // team orders override the policy
      !this.pitRequested &&
      !this.inPitLane &&
      !this.pitting &&
      !rcNeutralized &&
      !this.finished &&
      weather === "dry"
    ) {
      // Spun or stopped cars are recovered by the built-in driver.
      const fwd = Math3D.forwardFromYaw(this.yaw);
      // Judged against the road here: further ahead it can point backwards in a hairpin.
      const here = track.pointAtProgress(q.progress);
      const aligned = fwd.x * here.tx + fwd.z * here.tz > 0;
      if (Car.autonomousController.runner.isApproved(cat, track.spec.id) && aligned && this.speed > 4) {
        if (this.policyHold > 0 && this.policyControls) return this.policyControls;
        if (!this.setupBeforePolicy) {
          this.setupBeforePolicy = { fuelMix: this.setup.fuelMix, ersLevel: this.setup.ersLevel };
          this.driverState = newDriverState();
          this.driverState.throttle = this.throttlePct / 100;
        }
        const res = Car.autonomousController.computeAction(
          cat,
          {
            car: this,
            track,
            others: otherCars,
            sessionMode: isTimedSession ? 1 : 0,
            weather,
            totalLaps: this.sessionLaps,
            category: cat,
            difficultyLevel: isF1 ? this.aiDifficultyLevel : undefined,
          },
          this.driverState,
          () => fallbackControls
        );
        if (res.source === "policy" && res.fuelMix && res.ersLevel) {
          this.setup = { ...this.setup, fuelMix: res.fuelMix, ersLevel: res.ersLevel };
          this.policyControls = res.controls;
          this.policyHold = AUTONOMOUS_DECISION_SECS - 1e-6;
          return res.controls;
        }
      }
    }
    if (this.setupBeforePolicy) {
      this.setup = { ...this.setup, ...this.setupBeforePolicy };
      this.setupBeforePolicy = null;
      this.policyControls = null;
    }

    return fallbackControls;
  }

  public update(
    dt: number,
    controls: Controls,
    track: Track,
    totalLaps: number,
    raceTime: number,
    otherCars: readonly Car[] = [],
    selfIdx = -1,
    weather: TrackWeather = "dry",
    vscActive = false,
    safetyCarActive = false,
    redFlagActive = false,
    drsAllowedByRaceControl = true
  ): void {
    this.lastWeather = weather;
    this.policyHold -= dt;
    this.sessionLaps = totalLaps;
    this.trackLimitBreachJustOccurred = false;
    if (this.lastCollisionTimer > 0) {
      this.lastCollisionTimer = Math.max(0, this.lastCollisionTimer - dt);
      if (this.lastCollisionTimer === 0) {
        this.lastCollisionIntensity = 0;
        this.lastRelativeImpactMs = 0;
      }
    }
    const curGear = this.gear();
    this.justUpshifted = false;
    this.justDownshifted = false;
    this.justLiftedThrottle = false;
    if (curGear > this.prevGear && this.speed > 20) {
      this.shiftPopTimer = 0.11;
      this.justUpshifted = true;
    } else if (curGear < this.prevGear && this.speed > 18) {
      this.justDownshifted = true;
      if (this.vehicleClass === "rally" || this.vehicleClass === "gt" || this.vehicleClass === "endurance") {
        this.exhaustPopTimer = this.vehicleClass === "rally" ? 0.16 : 0.09;
      }
    }
    this.prevGear = curGear;
    if (this.shiftPopTimer > 0) {
      this.shiftPopTimer = Math.max(this.shiftPopTimer - dt, 0);
    }
    if (this.exhaustPopTimer > 0) {
      this.exhaustPopTimer = Math.max(this.exhaustPopTimer - dt, 0);
    }
    if (this.prevPitLiftY > 0.04 && this.pitLiftY <= 0.01) {
      this.suspBounceVel = -0.32;
    }
    this.prevPitLiftY = this.pitLiftY;
    this.suspBounceVel += (-85 * this.suspBounceY - 12 * this.suspBounceVel) * dt;
    this.suspBounceY += this.suspBounceVel * dt;
    if (Math.abs(this.suspBounceY) < 0.0005 && Math.abs(this.suspBounceVel) < 0.005) {
      this.suspBounceY = 0;
      this.suspBounceVel = 0;
    }
    // Automatic critical-wear puncture trigger + deflated -> shredded progression
    const curDmgMode = getDamageMode();
    if (curDmgMode !== "off" && !this.pitting && !this.finished) {
      const cMap: ReadonlyArray<readonly [keyof typeof this.tireWearCorners, TyreCorner]> = [
        ["fl", "FL"],
        ["fr", "FR"],
        ["rl", "RL"],
        ["rr", "RR"],
      ];
      for (const [wk, tc] of cMap) {
        if (this.tireWearCorners[wk] <= 8 && this.damageState.tyrePunctures[tc] === "intact") {
          this.setTyrePunctured(tc, "deflated");
        }
        if (this.damageState.tyrePunctures[tc] === "deflated" && Math.abs(this.speed) > 10) {
          this.damageState.punctureDriveTime[tc] += dt;
          if (this.damageState.punctureDriveTime[tc] >= (curDmgMode === "realistic" ? 10 : 18)) {
            this.setTyrePunctured(tc, "shredded");
          }
        }
      }
    }

    if (this.pitCooldown > 0) {
      this.pitCooldown = Math.max(this.pitCooldown - dt, 0);
    }
    if (this.mkTurboTimer > 0) this.mkTurboTimer = Math.max(this.mkTurboTimer - dt, 0);
    if (this.mkSpawnShieldTimer > 0) this.mkSpawnShieldTimer = Math.max(this.mkSpawnShieldTimer - dt, 0);
    if (this.mkPitSurgeTimer > 0) this.mkPitSurgeTimer = Math.max(this.mkPitSurgeTimer - dt, 0);
    if (this.mkKerbHopperTimer > 0) this.mkKerbHopperTimer = Math.max(this.mkKerbHopperTimer - dt, 0);
    if (this.mkCarbonArmourTimer > 0) this.mkCarbonArmourTimer = Math.max(this.mkCarbonArmourTimer - dt, 0);
    if (this.mkStewardPenaltyTimer > 0) this.mkStewardPenaltyTimer = Math.max(this.mkStewardPenaltyTimer - dt, 0);
    if (this.mkEcuGlitchTimer > 0) this.mkEcuGlitchTimer = Math.max(this.mkEcuGlitchTimer - dt, 0);
    if (this.mkHologramTimer > 0) this.mkHologramTimer = Math.max(this.mkHologramTimer - dt, 0);
    if (this.mkJuggernautTimer > 0) this.mkJuggernautTimer = Math.max(this.mkJuggernautTimer - dt, 0);
    if (this.mkThunderstormTimer > 0) this.mkThunderstormTimer = Math.max(this.mkThunderstormTimer - dt, 0);
    if (this.mkFeverTimer > 0) {
      this.mkFeverTimer = Math.max(this.mkFeverTimer - dt, 0);
      this.mkFeverPct = (this.mkFeverTimer / 7.0) * 100;
    }
    if (this.mkStarTimer > 0) this.mkStarTimer = Math.max(this.mkStarTimer - dt, 0);
    if (this.mkSlowTimer > 0) this.mkSlowTimer = Math.max(this.mkSlowTimer - dt, 0);
    if (this.mkDrsBurstTimer > 0) this.mkDrsBurstTimer = Math.max(this.mkDrsBurstTimer - dt, 0);
    if (this.mkTurboDriftTimer > 0) this.mkTurboDriftTimer = Math.max(this.mkTurboDriftTimer - dt, 0);
    if (this.mkOverboostTimer > 0) this.mkOverboostTimer = Math.max(this.mkOverboostTimer - dt, 0);
    if (this.mkShieldTimer > 0) this.mkShieldTimer = Math.max(this.mkShieldTimer - dt, 0);
    if (this.mkGhostTimer > 0) this.mkGhostTimer = Math.max(this.mkGhostTimer - dt, 0);
    if (this.mkTractionTimer > 0) this.mkTractionTimer = Math.max(this.mkTractionTimer - dt, 0);
    if (this.mkEmpTimer > 0) this.mkEmpTimer = Math.max(this.mkEmpTimer - dt, 0);
    if (this.mkCooldown > 0) this.mkCooldown = Math.max(this.mkCooldown - dt, 0);
    if (this.liqSlimeTimer > 0) this.liqSlimeTimer = Math.max(this.liqSlimeTimer - dt, 0);
    if (this.liqGooTimer > 0) this.liqGooTimer = Math.max(this.liqGooTimer - dt, 0);
    if (this.liqGlueTimer > 0) this.liqGlueTimer = Math.max(this.liqGlueTimer - dt, 0);
    if (this.liqTarTimer > 0) this.liqTarTimer = Math.max(this.liqTarTimer - dt, 0);
    if (this.liqIceTimer > 0) this.liqIceTimer = Math.max(this.liqIceTimer - dt, 0);
    if (this.mudSplashTimer > 0) this.mudSplashTimer = Math.max(this.mudSplashTimer - dt, 0);

    // Aquaplaning check: dry tires on standing water or heavy rain at high speed
    const isDryTire = this.tireCompound === "soft" || this.tireCompound === "medium" || this.tireCompound === "hard";
    const isInterTire = this.tireCompound === "inter";
    this.aquaplaning =
      this.mkTractionTimer <= 0 &&
      Math.abs(this.speed) > 48 &&
      ((this.onPuddle && isDryTire) ||
        ((this.surfaceWeather ? this.surfaceWeather.standing > 0.3 : weather === "wet") && isDryTire && Math.abs(this.speed) > 58) ||
        (this.onPuddle && isInterTire && Math.abs(this.speed) > 72));
    if (this.mkSpinTimer > 0) {
      this.mkSpinTimer = Math.max(this.mkSpinTimer - dt, 0);
      this.yaw += 9.5 * dt;
      this.vx *= Math.max(0, 1 - 1.6 * dt);
      this.vz *= Math.max(0, 1 - 1.6 * dt);
      this.x += this.vx * dt;
      this.z += this.vz * dt;
      this.speed = Math.hypot(this.vx, this.vz);
      this.lapTime += dt;
      this.syncTransform();
      return;
    }

    // Handle active pit stop & garage entry/exit animations
    if (this.pitting) {
      this.lapTime += dt;
      this.drsOpenAmount = Math3D.lerp(this.drsOpenAmount, 0, Math.min(10 * dt, 1));

      if (this.pitStage === "entering" || this.pitStage === "garage_entering") {
        this.pitAnimProgress = Math.min(this.pitAnimProgress + dt, this.pitAnimDuration);
        const u = this.pitAnimProgress / Math.max(this.pitAnimDuration, 0.01);
        const ease = 1 - (1 - u) * (1 - u); // decelerating entry
        this.x = Math3D.lerp(this.pitAnimStartX, this.pitAnimTargetX, ease);
        this.z = Math3D.lerp(this.pitAnimStartZ, this.pitAnimTargetZ, ease);
        this.yaw = Math3D.lerpAngle(this.pitAnimStartYaw, this.pitAnimTargetYaw, ease);
        const remainingSpeed = Math.max(4, 24 * (1 - u));
        this.speed = remainingSpeed;
        this.wheelSpin -= remainingSpeed * dt * 1.4;
        this.steerAngle = Math3D.lerp(this.steerAngle, 0.14 * (1 - u), Math.min(10 * dt, 1));

        if (u >= 1) {
          this.vx = 0;
          this.vz = 0;
          this.speed = 0;
          this.steerAngle = 0;
          if (this.pitStage === "garage_entering") {
            this.placeInGarage(track);
            const cb = this.onGarageEntryComplete;
            this.onGarageEntryComplete = undefined;
            cb?.();
          } else {
            this.pitStage = "servicing";
          }
        }
      } else if (this.pitStage === "servicing") {
        const session = this.pitSession && !this.pitSession.finished ? this.pitSession : this.beginPitSession();
        session.update(dt, { safeRelease: this.isPitReleaseSafe(otherCars, selfIdx) });
        this.pitLiftY = session.lift * PIT_LIFT_M;
        this.pitDuration = session.estimatedTotal;
        this.pitTimer = session.estimatedRemaining;
        if (session.finished) {
          this.pitTimer = 0;
          this.pitLiftY = 0;
          this.lastPitDuration = session.finalStopTime ?? session.stopTime;
          if (!session.aborted) {
            if (!session.stopAndGo) {
              this.pitStopsCompleted += 1;
              this.pitJustFinished = true;
              this.fuel = 100;
              this.rearWingDamage = 0;
              this.suspensionDamage = 0;
              this.damageState.repairAll();
              this.brakeTemp = 240;
              this.ers = Math.min(this.ers + 35, 100);
            } else {
              this.pitJustFinished = true;
            }
          }

          const teamIdx = track.getTeamSlotIndex(this.team.id);
          const boxPose = track.getPitBoxPose(teamIdx);
          this.pitStage = "exiting";
          this.pitExitStartProg = boxPose.progress;
          let delta = track.pit.exitEnd - this.pitExitStartProg;
          if (delta < 0) delta += 1;
          this.pitAnimProgress = 0;
          this.pitAnimDuration = Math.max(1.2, (delta * track.totalLen) / 14.0);
          this.pitAnimStartX = this.x;
          this.pitAnimStartZ = this.z;
          this.pitAnimStartYaw = this.yaw;
        }
      } else if (this.pitStage === "exiting" || this.pitStage === "garage_exiting") {
        this.pitAnimProgress = Math.min(this.pitAnimProgress + dt, this.pitAnimDuration);
        const u = this.pitAnimProgress / Math.max(this.pitAnimDuration, 0.01);
        const isGarageExit = this.pitStage === "garage_exiting";
        let delta = track.pit.exitEnd - this.pitExitStartProg;
        if (delta < 0) delta += 1;
        const prog = (this.pitExitStartProg + delta * u) % 1;
        const pt = track.pointAtProgress(prog);

        const pitBoxLat = -(track.halfWidth + PIT_CFG.boxCenterO);
        // fast-lane drive line (-(halfWidth + PIT_CFG.fastLaneO)) that blends onto the track along the exit road
        const laneLat = track.pit.driveLateral(prog);
        let lat = laneLat;
        // The pull-out into the fast lane happens within ~9 m of travel (not tens of metres), so the car
        // leaves the bay straight through the garage door instead of crabbing along the pit building.
        const exitMetres = Math.max(delta * track.totalLen, 1);
        const garagePull = Math.min(0.22, 9 / exitMetres);
        const boxPull = Math.min(0.18, 9 / exitMetres);
        if (isGarageExit && u < garagePull) {
          const pullU = u / garagePull;
          lat = Math3D.lerp(-(track.halfWidth + PIT_CFG.laneOuterO + 1.8), laneLat, pullU * pullU * (3 - 2 * pullU));
        } else if (!isGarageExit && u < boxPull) {
          const pullU = u / boxPull;
          lat = Math3D.lerp(pitBoxLat, laneLat, pullU * pullU * (3 - 2 * pullU));
        }

        // Compute true tangent along exit trajectory so cars visibly steer out of the box & merge cleanly
        const sampleLatAt = (su: number): { x: number; z: number; prog: number } => {
          const sp = (this.pitExitStartProg + delta * su) % 1;
          const spt = track.pointAtProgress(sp);
          let sl = track.pit.driveLateral(sp);
          if (isGarageExit && su < garagePull) {
            const pu = su / garagePull;
            sl = Math3D.lerp(-(track.halfWidth + PIT_CFG.laneOuterO + 1.8), sl, pu * pu * (3 - 2 * pu));
          } else if (!isGarageExit && su < boxPull) {
            const pu = su / boxPull;
            sl = Math3D.lerp(pitBoxLat, sl, pu * pu * (3 - 2 * pu));
          }
          return { x: spt.x + spt.nx * sl, z: spt.z + spt.nz * sl, prog: sp };
        };
        const nextSample = sampleLatAt(Math.min(1, u + 0.02));
        this.x = pt.x + pt.nx * lat;
        this.z = pt.z + pt.nz * lat;
        const baseYaw = Math.atan2(-pt.tz, pt.tx);
        const dtx = nextSample.x - this.x;
        const dtz = nextSample.z - this.z;
        const tangentYaw = dtx * dtx + dtz * dtz > 0.01 ? Math.atan2(-dtz, dtx) : baseYaw;
        this.yaw = isGarageExit && u < garagePull
          ? Math3D.lerpAngle(this.pitAnimStartYaw, tangentYaw, u / garagePull)
          : Math3D.lerpAngle(this.yaw, tangentYaw, Math.min(12 * dt, 1));
        // Ramp smoothly from 60 km/h limiter up to ~140 km/h after crossing pit-exit line
        const limiterKmh = 60 / 4.1;
        const pastExitLine = track.pit.edges(prog).phase === "exit";
        const mergeU = pastExitLine ? Math.min(1, Math.max(0, (u - 0.65) / 0.35)) : 0;
        const exitSpeed = Math.min(
          6 + 14 * Math.min(u * 2, 1),
          limiterKmh
        ) + (34 - limiterKmh) * (isGarageExit ? 0 : mergeU);
        this.speed = exitSpeed;
        this.wheelSpin -= exitSpeed * dt * 1.4;
        const steerTarget = Math3D.clamp(Math3D.wrapAngle(tangentYaw - baseYaw) * 2.2, -0.35, 0.35);
        this.steerAngle = Math3D.lerp(this.steerAngle, steerTarget, Math.min(10 * dt, 1));

        // Auto Pit Exit ON: guide player cleanly down Fast Lane to pit-exit line.
        // Auto Pit Exit OFF: hand control back right after leaving the box (AI always finishes scripted exit).
        const handBack =
          this.isPlayer &&
          !this.pitReleaseAssistEnabled &&
          u < 1 &&
          u >= (isGarageExit ? garagePull : boxPull);
        if (u >= 1 || handBack) {
          this.pitting = false;
          this.pitStage = "none";
          this.pitCooldown = handBack ? 6.0 : isGarageExit ? 3.0 : 4.0;
          this.steerAngle = 0;
          const exitProg = handBack ? prog : track.pit.exitEnd;
          const exitPt = track.pointAtProgress(exitProg);
          const releaseSpeed = handBack ? Math.max(exitSpeed, 4) : 60 / 4.1;
          const fwdX = handBack ? Math.cos(this.yaw) : exitPt.tx;
          const fwdZ = handBack ? -Math.sin(this.yaw) : exitPt.tz;
          this.vx = fwdX * releaseSpeed;
          this.vz = fwdZ * releaseSpeed;
          this.speed = releaseSpeed;
          if (!isGarageExit) {
            let pitDp = exitProg - this.lastProgress;
            if (pitDp > 0.5) pitDp -= 1;
            else if (pitDp < -0.5) pitDp += 1;
            this.totalProgress += pitDp;
            if (this.totalProgress >= this.completedLaps + 1) {
              const lapTime = Math.max(this.lapTime, 8.0);
              this.lastLap = lapTime;
              this.bestLap = this.bestLap === null ? lapTime : Math.min(this.bestLap, lapTime);
              this.completedLaps += 1;
              this.lapTime = 0;
              if (this.completedLaps >= totalLaps) {
                this.finished = true;
                this.lap = totalLaps;
                this.finishTime = raceTime;
              } else {
                this.lap = this.completedLaps + 1;
              }
            }
          }
          this.lastProgress = exitProg;
        }
      }

      this.syncTransform();
      return;
    }

    const q = track.query(this.x, this.z, this.trackY);
    this.trackY = Math3D.lerp(this.trackY, q.y, Math.min(20 * dt, 1));
    this.trackSlope = Math3D.lerp(this.trackSlope, q.slope, Math.min(12 * dt, 1));
    const across = q.bank * (Math.sin(this.yaw) * q.nx + Math.cos(this.yaw) * q.nz);
    this.trackBank = Math3D.lerp(this.trackBank, across, Math.min(12 * dt, 1));
    this.surface = q.surface;
    this.inPitLane = q.inPitLane;
    if (!this.finished && Math.abs(this.trackSlope) > 0.002 && Math.abs(this.speed) > 1.5) {
      // Genuine gravitational effect on climbs & descents (Eau Rouge, COTA T1, Red Bull Ring)
      const gradeDv = -this.trackSlope * 9.5 * dt;
      this.vx += Math.cos(this.yaw) * gradeDv;
      this.vz += -Math.sin(this.yaw) * gradeDv;
    }

    // Auto-pit when driving into the team's 3D Pit Box (player always, AI when pitRequested)
    const teamIdx = track.getTeamSlotIndex(this.team.id);
    if (
      (this.isPlayer || this.pitRequested) &&
      !this.finished &&
      this.pitCooldown <= 0 &&
      track.isInPitBox(this.x, this.z, teamIdx)
    ) {
      this.pitRequested = false;
      if (this.isPlayer) {
        // Always honour the player's explicitly selected pit compound
        this.startPitStop(this.nextTireCompound, track);
        return;
      }
      const isDryPick =
        this.nextTireCompound === "soft" ||
        this.nextTireCompound === "medium" ||
        this.nextTireCompound === "hard";
      const smartTire: TireCompound = this.weatherManaged
        ? this.nextTireCompound
        : weather === "wet" && isDryPick
          ? "wet"
          : weather === "damp" && isDryPick
            ? "inter"
            : weather === "dry" && !isDryPick
              ? "soft"
              : this.nextTireCompound;
      this.startPitStop(smartTire, track);
      return;
    }

    // Slipstream & NASCAR pack bump-drafting detection (within 26m directly behind another car)
    const fwd = Math3D.forwardFromYaw(this.yaw);
    const right = Math3D.rightFromYaw(this.yaw);
    this.inSlipstream = false;
    let bumpDraftBoost = 0;
    if (this.speed > 20 && !this.finished) {
      for (let i = 0; i < otherCars.length; i++) {
        if (i === selfIdx) continue;
        const other = otherCars[i];
        const dx = other.x - this.x;
        const dz = other.z - this.z;
        const f = dx * fwd.x + dz * fwd.z;
        const r = dx * right.x + dz * right.z;
        if (f > 2.6 && f < (this.vehicleClass === "nascar" ? 32.0 : 26.0) && Math.abs(r) < 2.9) {
          this.inSlipstream = true;
          if (this.vehicleClass === "nascar" && f < 5.6 && Math.abs(r) < 2.1) {
            bumpDraftBoost = 4.2;
          }
          break;
        }
      }
    }
    if (bumpDraftBoost > 0 && this.speed > 45) {
      this.speed = Math.min(this.speed + bumpDraftBoost * dt, 98);
      this.vx += fwd.x * bumpDraftBoost * dt;
      this.vz += fwd.z * bumpDraftBoost * dt;
    }

    // Automatic DRS black-wing flap (F1 only — gated by Race Control & rear-wing integrity)
    this.drsActive =
      this.hasDrs() &&
      drsAllowedByRaceControl &&
      !this.damageState.isDrsDisabled() &&
      this.mkEmpTimer <= 0 &&
      !q.inPitLane &&
      !this.inPitLane &&
      !this.pitting &&
      !safetyCarActive &&
      !vscActive &&
      !redFlagActive &&
      !this.drsBanned &&
      (this.mkDrsBurstTimer > 0 || (q.isDrsZone && this.speed > 42)) &&
      !this.finished;
    this.drsOpenAmount = Math3D.lerp(
      this.drsOpenAmount,
      this.drsActive ? 1 : 0,
      Math.min(12 * dt, 1)
    );

    // Braking cancels throttle for keyboard drivers; analog drivers send both amounts.
    const effectiveThrottle =
      controls.throttleAxis !== undefined ? controls.throttleAxis > 0 : controls.throttle && !controls.brake;
    const throttleAmount = controls.throttleAxis ?? (effectiveThrottle ? 1 : 0);
    const brakeAmount = controls.brakeAxis ?? (controls.brake ? 1 : 0);

    // Throttle lift-off detection for Rally turbo flutter / off-throttle burbles
    if (this.wasThrottle && !effectiveThrottle && this.speed > 18) {
      this.justLiftedThrottle = true;
      if (this.vehicleClass === "rally") {
        this.exhaustPopTimer = Math.max(this.exhaustPopTimer, 0.12);
      }
    }
    this.wasThrottle = effectiveThrottle;

    // Class-specific boost deployment & energy harvesting (strictly gated by hasErs!)
    const boostProf = getClassBoostProfile(this.vehicleClass, this.team?.carCode ?? this.team?.id, getF1RegYear());
    const boostType = this.getBoostType();
    const ersSpec = ERS_LEVELS[this.setup.ersLevel];
    this.ersLockReason = this.hasErs()
      ? this.evaluateErsLock(
          q,
          track,
          vscActive,
          safetyCarActive,
          redFlagActive
        )
      : "NOT FITTED";
    const spaceBoost =
      this.hasErs() && this.ersLockReason === null && controls.boost && effectiveThrottle;
    this.boosting = spaceBoost;

    if (this.hasErs()) {
      if (spaceBoost) {
        const drain = boostType === "ers" ? ersSpec.drainRate : boostProf.drainRate;
        this.ers = Math.max(this.ers - drain * dt, 0);
      } else {
        let regen = boostProf.regenCoast * 0.6;
        if (controls.brake && this.speed > 32) {
          regen = boostProf.regenBrakeHigh;
        } else if (controls.brake && this.speed > 2) {
          regen = boostProf.regenBrakeLow;
        } else if (!controls.throttle) {
          regen = boostProf.regenCoast;
        }
        this.ers = Math.min(this.ers + regen * dt, 100);
      }
    } else {
      this.ers = 0;
    }

    // Car setup aero & drivetrain modifiers + aerodynamic/suspension damage effects
    const dfNorm = (this.setup.downforce - 5) / 5; // -0.8 .. +1.0
    const wingLoss = 1 - (this.frontWingDamage * 0.22 + this.rearWingDamage * 0.16);
    const suspLoss = 1 - this.suspensionDamage * 0.14;
    const bodyAeroLoss = 1 - Math.min(0.18, (this.damageState.floorDamage.L + this.damageState.floorDamage.R) * 0.06 + (this.damageState.sidepodDamage.L + this.damageState.sidepodDamage.R) * 0.04);
    const punctureOffsets = this.damageState.getPunctureChassisOffsets();
    const dfGripMult = (1 + dfNorm * 0.16) * this.physics.downforceMult * wingLoss * suspLoss * bodyAeroLoss * punctureOffsets.gripMultiplier;
    const dfSpeedMult = (1 - dfNorm * 0.06) * (1 - this.rearWingDamage * 0.06) * bodyAeroLoss * punctureOffsets.topSpeedMultiplier;

    // Thermal model: braking heats brakes, cornering heats tires, boost/high-RPM heats engine
    const targetBrakeTemp = controls.brake && this.speed > 10 ? 780 : 240 + Math.abs(this.speed) * 2.2;
    this.brakeTemp = Math3D.lerp(this.brakeTemp, targetBrakeTemp, Math.min(2.4 * dt, 1));
    const targetTireTemp = 76 + Math.abs(steerInputVal(controls)) * 26 + (this.boosting ? 10 : 0);
    this.tireTemp = Math3D.lerp(this.tireTemp, targetTireTemp, Math.min(1.5 * dt, 1));
    const targetEngineTemp = 92 + (effectiveThrottle ? 14 : 0) + (this.boosting ? 11 : 0);
    this.engineTemp = Math3D.lerp(this.engineTemp, targetEngineTemp, Math.min(1.2 * dt, 1));
    const gearAccelMult =
      this.setup.gearBias === "short" ? 1.08 : this.setup.gearBias === "tall" ? 0.95 : 1.0;
    const gearSpeedMult =
      this.setup.gearBias === "tall" ? 1.06 : this.setup.gearBias === "short" ? 0.96 : 1.0;
    const brakeMult = 1 + ((this.setup.brakeBias - 56) / 6) * 0.1;
    const tractionMult =
      this.setup.tractionAssist === "full"
        ? 1.1
        : this.setup.tractionAssist === "medium"
          ? 1.0
          : 0.9;
    // Do NOT hard-clamp player speed under VSC/SC — FIA uses positive delta time & smooth recovery.
    const vscMult = redFlagActive ? 0.0 : this.isPlayer ? 1.0 : safetyCarActive ? 0.65 : vscActive ? 0.7 : 1.0;
    if (redFlagActive) {
      // Bring car smoothly to a safe halt during Red Flag suspension
      this.vx *= Math.max(0, 1 - 4.5 * dt);
      this.vz *= Math.max(0, 1 - 4.5 * dt);
      this.speed = Math.hypot(this.vx, this.vz);
      this.boosting = false;
      this.drsActive = false;
      this.syncTransform();
      return;
    }

    // Tire wear calculation: scaled to race lap count; pushing hard degrades softs further
    const tireSpec = TIRE_SPECS[this.tireCompound];
    const wearFactor = 0.68 + 0.32 * (this.tireWear / 100);
    const live = this.surfaceWeather;
    const weatherGrip = live
      ? compoundGripAt(this.tireCompound, live.wetness, live.standing)
      : weather === "dry"
        ? tireSpec.dryGrip
        : weather === "damp"
          ? tireSpec.dampGrip
          : tireSpec.wetGrip;

    const steerMag = Math.abs(steerInputVal(controls));
    const wearResult = calculateTireWearDelta(
      this.speed,
      steerMag,
      this.boosting,
      effectiveThrottle,
      this.surface,
      tireSpec.wearRate,
      getEffectivePitLevel(this.upgrades),
      dt,
      this.tireCompound,
      totalLaps
    );
    this.tirePushLevel = wearResult.pushLevel;
    if (!this.finished) {
      const driverWear = this.stats ? 1 - (this.stats.tyreManagement - 90) * 0.012 : 1;
      const baseDelta = wearResult.wearDelta * this.physics.tireWearMult *
        (live ? weatherWearMult(this.tireCompound, live.wetness) : 1) * driverWear;
      const steerSigned = steerInputVal(controls); // +left, -right
      const rightLoad = steerSigned > 0.1 ? 1 + steerSigned * 0.35 : steerSigned < -0.1 ? 0.78 : 1;
      const leftLoad = steerSigned < -0.1 ? 1 + Math.abs(steerSigned) * 0.35 : steerSigned > 0.1 ? 0.78 : 1;
      const frontLoad = controls.brake ? 1.38 : 0.96;
      const rearLoad = (effectiveThrottle ? 1.15 : 0.9) + (this.boosting ? 0.25 : 0);

      const c = this.tireWearCorners;
      c.fl = Math.max(c.fl - baseDelta * leftLoad * frontLoad, 0);
      c.fr = Math.max(c.fr - baseDelta * rightLoad * frontLoad, 0);
      c.rl = Math.max(c.rl - baseDelta * leftLoad * rearLoad, 0);
      c.rr = Math.max(c.rr - baseDelta * rightLoad * rearLoad, 0);

      const avg = (c.fl + c.fr + c.rl + c.rr) / 4;
      const worst = Math.min(c.fl, c.fr, c.rl, c.rr);
      this.tireWear = avg * 0.65 + worst * 0.35;

      // Per-corner dynamic tyre temperatures (°C) driven by load, speed, weather & inputs
      const ambient = live ? tyreAmbientC(this.tireCompound, live.trackC, live.wetness)
        : weather === "wet" ? 56 : weather === "damp" ? 68 : 78;
      const spdFactor = Math3D.clamp(Math.abs(this.speed) / 60, 0, 1.3);
      const t = this.tireTemps;
      const heatFL = ambient + spdFactor * 20 * leftLoad * (controls.brake ? 1.35 : 1.0);
      const heatFR = ambient + spdFactor * 20 * rightLoad * (controls.brake ? 1.35 : 1.0);
      const heatRL = ambient + spdFactor * 20 * leftLoad * (effectiveThrottle ? 1.22 : 0.95) + (this.boosting ? 8 : 0);
      const heatRR = ambient + spdFactor * 20 * rightLoad * (effectiveThrottle ? 1.22 : 0.95) + (this.boosting ? 8 : 0);
      // cold tarmac warms (and cools) tyres more slowly
      const coolRate = Math.min(0.65 * dt * (live && live.trackC < 24 ? 0.6 : 1), 1);
      t.fl = Math3D.lerp(t.fl, heatFL, coolRate);
      t.fr = Math3D.lerp(t.fr, heatFR, coolRate);
      t.rl = Math3D.lerp(t.rl, heatRL, coolRate);
      t.rr = Math3D.lerp(t.rr, heatRR, coolRate);
      this.tireTemp = (t.fl + t.fr + t.rl + t.rr) / 4;
    }

    // Live telemetry readouts (throttle %, brake %, longitudinal & lateral G-force)
    this.throttlePct = Math3D.lerp(this.throttlePct, effectiveThrottle ? 100 : 0, Math.min(18 * dt, 1));
    this.brakePct = Math3D.lerp(this.brakePct, controls.brake ? 100 : 0, Math.min(18 * dt, 1));
    const safeDt = Math.max(dt, 0.008);
    const instGLong = Math3D.clamp(((this.speed - this.prevSpeedForG) / safeDt) / 9.81, -6.5, 4.5);
    let dyaw = this.yaw - this.prevYawForG;
    if (dyaw > Math.PI) dyaw -= Math.PI * 2;
    if (dyaw < -Math.PI) dyaw += Math.PI * 2;
    const instGLat = Math3D.clamp((Math.abs(this.speed) * (dyaw / safeDt)) / 9.81, -6.0, 6.0);
    this.gLong = Math3D.lerp(this.gLong, instGLong, Math.min(10 * dt, 1));
    this.gLat = Math3D.lerp(this.gLat, instGLat, Math.min(10 * dt, 1));
    this.prevSpeedForG = this.speed;
    this.prevYawForG = this.yaw;

    const steerInput = steerInputVal(controls);
    const glueSteerMult = this.liqGlueTimer > 0 ? 0.48 : 1.0;
    // Asymmetric steering input ramp: smooth controlled attack, crisp self-centering return
    const isReturning =
      Math.abs(steerInput) < Math.abs(this.smoothSteer) ||
      (steerInput !== 0 && Math.sign(steerInput) !== Math.sign(this.smoothSteer));
    const steerRate = isReturning
      ? 14.0
      : 7.8 * this.physics.steeringResponse * glueSteerMult;
    this.smoothSteer = Math3D.lerp(
      this.smoothSteer,
      steerInput,
      Math.min(steerRate * dt, 1)
    );
    this.wheelSpin -= (this.speed / 0.4) * dt;
    if (!this.frontWheelsLocked) {
      this.wheelSpinFront -= (this.speed / 0.4) * dt;
    }

    // Speed-sensitive steering curve: crisp low-speed turn-in, calm planted high-speed sweepers
    const absSpd = Math.abs(this.speed);
    const speedFactor = Math3D.clamp(absSpd / 11, 0, 1);
    const vRef =
      this.vehicleClass === "f1"
        ? 60
        : this.vehicleClass === "endurance"
          ? 56
          : this.vehicleClass === "gt"
            ? 52
            : this.vehicleClass === "nascar"
              ? 54
              : 46;
    const highSpeedDamp = 1 / (1 + Math.pow(absSpd / vRef, 1.65));
    const visualSteerLock = 0.38 * (0.32 + 0.68 * highSpeedDamp);
    this.steerAngle = Math3D.lerp(this.steerAngle, this.smoothSteer * visualSteerLock, Math.min(16 * dt, 1));

    const slimeGripMult = this.liqSlimeTimer > 0 ? 0.72 : 1.0;
    const iceGripMult = this.liqIceTimer > 0 || this.aquaplaning ? 0.62 : 1.0;
    const frontWearAvg = (this.tireWearCorners.fl + this.tireWearCorners.fr) * 0.5;
    const frontTempAvg = (this.tireTemps.fl + this.tireTemps.fr) * 0.5;
    const frontTempGrip = frontTempAvg < 65 ? 0.91 : frontTempAvg > 105 ? 0.92 : 1.0;
    const frontGripFactor = (0.76 + 0.24 * (frontWearAvg / 100)) * frontTempGrip;
    const classTurnMult =
      this.vehicleClass === "f1"
        ? 1.08
        : this.vehicleClass === "endurance"
          ? 0.98
          : this.vehicleClass === "gt"
            ? 0.93
            : this.vehicleClass === "nascar"
              ? 0.90
              : 1.02;
    const turnRate =
      3.15 *
      classTurnMult *
      speedFactor *
      (0.28 + 0.72 * highSpeedDamp) *
      this.physics.steeringResponse *
      glueSteerMult *
      Math3D.clamp(weatherGrip * frontGripFactor * slimeGripMult * iceGripMult, 0.58, 1.15);
    const reverseSign = this.speed < -1 ? -1 : 1;
    // Subtle counter-steer yaw damping keeps cars composed over kerbs & out of slides
    const preRight = Math3D.rightFromYaw(this.yaw);
    const preLatVel = this.vx * preRight.x + this.vz * preRight.z;
    const slipRatio = Math3D.clamp(preLatVel / Math.max(absSpd, 10), -1, 1);
    const counterSteerDamp = slipRatio * (this.vehicleClass === "rally" ? 0.42 : 0.72);
    const dmgModeForPull = getDamageMode();
    const pull =
      dmgModeForPull === "realistic"
        ? punctureOffsets.steeringPull
        : dmgModeForPull === "medium"
          ? punctureOffsets.steeringPull * 0.65
          : 0;

    // ── Pacejka-style Slip-Angle Saturation + Tire Friction Circle + Centripetal G Limit ──
    const rbPhys = rulebookForVehicleClass(this.vehicleClass);
    const hasAbsNow = Boolean(rbPhys.tech.allowAbsTc || this.setup.absAssist);
    const bankRadNow = track.bankAt(q.progress);
    const rawMaxLatAccel = computeDisciplineLateralLimitMs2(
      this.vehicleClass,
      absSpd,
      this.surface,
      track.spec.surfaceType ?? "asphalt",
      bankRadNow
    );
    const puSpecEarly = ENGINE_SUPPLIERS[this.upgrades.engineSupplier ?? "honda"];
    const fwEarly = gain(this.upgrades.frontWing ?? 0);
    const rwEarly = gain(this.upgrades.rearWing ?? 0);
    const flrEarly = gain(this.upgrades.floor ?? 0);
    const chsEarly = gain(this.upgrades.chassis ?? 0);
    const upgAeroEarly =
      1 + this.upgrades.aeroLevel * 0.022 + fwEarly * 0.014 + rwEarly * 0.014 + flrEarly * 0.018 + chsEarly * 0.008;
    const effMaxLatAccel =
      rawMaxLatAccel *
      (this.equalMachinery ? 1.0 : this.team.gripMult) *
      weatherGrip *
      wearFactor *
      dfGripMult *
      frontGripFactor *
      upgAeroEarly *
      this.physics.gripMult *
      slimeGripMult *
      iceGripMult *
      (puSpecEarly ? 1.0 : 1.0);

    // Slip angle peak at ~8.5 deg (0.148 rad); exceeding it saturates & drops grip (understeer washout)
    const frontSlipAngle = Math.abs(Math.atan2(preLatVel, Math.max(absSpd, 6)) - this.steerAngle * 0.85);
    const PEAK_SLIP_RAD = 0.148;
    const satFactor =
      frontSlipAngle <= PEAK_SLIP_RAD
        ? 1.0
        : Math.max(0.76, 1.0 - (frontSlipAngle - PEAK_SLIP_RAD) * 0.65);

    // Tire friction circle: full throttle while turning consumes lateral grip budget
    const latBudget =
      effectiveThrottle && Math.abs(this.smoothSteer) > 0.12 && absSpd > 14
        ? Math.sqrt(Math.max(0.55, 1 - Math.pow(throttleAmount * 0.56, 2)))
        : 1.0;

    // Weight transfer / trail-braking front bite (moderate S brake helps nose rotate; 100% no-ABS locks up)
    const brakingLockup = !hasAbsNow && controls.brake && brakeAmount > 0.92 && absSpd > 14 && absSpd < 44;
    this.frontWheelsLocked = brakingLockup;
    const trailBite =
      controls.brake && !brakingLockup && brakeAmount >= 0.15 && brakeAmount <= 0.85
        ? 1.12
        : brakingLockup
          ? 0.78
          : 1.0;

    const rawDesiredYawRate =
      (this.smoothSteer + pull) * turnRate * reverseSign - counterSteerDamp;
    // Hard centripetal limit: a_lat = v * |omega| <= effectiveMaxLatAccel * satFactor * latBudget * trailBite
    const maxPhysYawRate =
      (effMaxLatAccel * satFactor * latBudget * trailBite) / Math.max(absSpd, 8.5);
    const clampedYawRate = Math3D.clamp(rawDesiredYawRate, -maxPhysYawRate, maxPhysYawRate);
    this.yaw += clampedYawRate * dt;

    const newFwd = Math3D.forwardFromYaw(this.yaw);
    const newRight = Math3D.rightFromYaw(this.yaw);

    let forwardSpeed = this.vx * newFwd.x + this.vz * newFwd.z;
    let lateralSpeed = this.vx * newRight.x + this.vz * newRight.z;

    const boostSpeedMult =
      !spaceBoost
        ? 1.0
        : boostType === "ers"
          ? ersSpec.speedMult
          : boostType === "hybrid_mguk"
            ? 1.07
            : boostType === "attack_mode"
              ? 1.08
              : boostType === "push_to_pass"
                ? 1.05
                : 1.0;
    const boostAccelMult =
      !spaceBoost
        ? 1.0
        : boostType === "ers"
          ? ersSpec.accelMult
          : boostType === "hybrid_mguk"
            ? 1.18
            : boostType === "attack_mode"
              ? 1.22
              : boostType === "push_to_pass"
                ? 1.12
                : 1.0;
    const ersSpeedMult = boostSpeedMult;
    const ersAccelMult = boostAccelMult;
    const drsSpeedMult = this.drsActive ? 1.12 : 1.0;
    const drsAccelMult = this.drsActive ? 1.2 : 1.0;
    const isNascar = this.vehicleClass === "nascar";
    const nascarPkg = isNascar ? getNascarTrackPackage(track) : null;
    const slipSpeedMult = this.inSlipstream ? (nascarPkg ? nascarPkg.slipSpeedMult : 1.08) : 1.0;
    const slipAccelMult = this.inSlipstream ? (nascarPkg ? nascarPkg.slipAccelMult : 1.12) : 1.0;
    const nascarPowerMult = nascarPkg ? nascarPkg.powerMult : 1.0;
    const nascarDragMult = nascarPkg ? nascarPkg.aeroDragMult : 1.0;
    const classSpec = VEHICLE_CLASS_SPECS[this.vehicleClass];
    const surfaceMaxMult =
      this.surface === "Asphalt"
        ? 1.0
        : this.surface === "Kerb"
          ? 0.96
          : this.surface === "Gravel"
            ? classSpec.offroadSpeedMult
            : this.surface === "OffTrack"
              ? Math.max(0.56, classSpec.offroadSpeedMult)
              : 0.4;

    const puSpec = ENGINE_SUPPLIERS[this.upgrades.engineSupplier ?? "honda"];
    const fw = gain(this.upgrades.frontWing ?? 0);
    const rw = gain(this.upgrades.rearWing ?? 0);
    const flr = gain(this.upgrades.floor ?? 0);
    const ice = gain(this.upgrades.ice ?? 0);
    const bat = gain(this.upgrades.ersBattery ?? 0);
    const chs = gain(this.upgrades.chassis ?? 0);
    const upgPowerMult =
      1 +
      this.upgrades.powerLevel * 0.018 +
      puSpec.speedBonus +
      ice * 0.012 +
      bat * 0.008 +
      chs * 0.007;
    const upgAeroMult =
      1 +
      this.upgrades.aeroLevel * 0.022 +
      fw * 0.014 +
      rw * 0.014 +
      flr * 0.018 +
      chs * 0.008;
    // Dynamic fuel mix & light-fuel weight advantage
    const effectiveLapsForFuel = totalLaps >= 100 ? 20 : Math.max(totalLaps, 3);
    const fuelBurnRate =
      this.setup.fuelMix === "rich" ? 1.38 : this.setup.fuelMix === "lean" ? 0.68 : 1.0;
    if (!this.finished && effectiveThrottle && !this.inPitLane) {
      this.fuel = Math.max(
        this.fuel - (2.4 / effectiveLapsForFuel) * fuelBurnRate * throttleAmount * dt,
        0
      );
    }
    const fuelMixMult =
      this.fuel <= 0.1
        ? 0.94
        : this.setup.fuelMix === "rich"
          ? 1.045
          : this.setup.fuelMix === "lean"
            ? 0.96
            : 1.0;
    const lightFuelBonus = 1 + ((100 - this.fuel) / 100) * 0.035;
    const teamSpeedMult = (this.equalMachinery ? 1.0 : this.team.topSpeedMult) * fuelMixMult;
    const teamAccelMult =
      (this.equalMachinery ? 1.0 : this.team.accelMult) * fuelMixMult * lightFuelBonus;
    const teamGripMult = this.equalMachinery ? 1.0 : this.team.gripMult;

    const mkSpeedMult =
      this.mkStarTimer > 0
        ? 1.32
        : this.mkOverboostTimer > 0
          ? 1.3
          : this.mkDrsBurstTimer > 0
            ? 1.24
            : this.mkTurboTimer > 0
              ? 1.22
              : this.mkSlowTimer > 0
                ? 0.66
                : 1.0;
    const isDrifting = this.mkTurboDriftTimer > 0 && Math.abs(this.smoothSteer) > 0.12;
    const mkAccelMult =
      this.mkStarTimer > 0
        ? 1.4
        : this.mkOverboostTimer > 0
          ? 1.36
          : this.mkTurboTimer > 0 || isDrifting
            ? 1.28
            : 1.0;
    const effectiveSurfaceMult =
      this.mkTractionTimer > 0 ? Math.max(surfaceMaxMult, 0.96) : surfaceMaxMult;

    const tarMult = this.liqTarTimer > 0 ? 0.68 : 1.0;
    const gooAccelMult = this.liqGooTimer > 0 ? 0.62 : 1.0;
    const PIT_MAX_SPEED = 60 / 4.1;

    const rawMaxSpeed =
      84 *
      ersSpeedMult *
      drsSpeedMult *
      slipSpeedMult *
      mkSpeedMult *
      tarMult *
      effectiveSurfaceMult *
      teamSpeedMult *
      classSpec.topSpeedMult *
      upgPowerMult *
      this.physics.engineMult *
      tireSpec.speedMult *
      dfSpeedMult *
      gearSpeedMult *
      vscMult *
      (nascarPkg ? nascarPkg.speedMult : 1.0) *
      (0.86 + 0.14 * (this.tireWear / 100));
    const maxSpeed = this.inPitLane ? Math.min(rawMaxSpeed, PIT_MAX_SPEED) : rawMaxSpeed;
    const accel =
      46 *
      ersAccelMult *
      drsAccelMult *
      slipAccelMult *
      mkAccelMult *
      tarMult *
      gooAccelMult *
      (this.surface === "OffTrack" ? 0.65 : 1.0) *
      teamAccelMult *
      classSpec.accelMult *
      upgPowerMult *
      this.physics.engineMult *
      gearAccelMult *
      nascarPowerMult;

    if (effectiveThrottle) {
      forwardSpeed += accel * throttleAmount * dt;
      // 2026 NASCAR has NO Traction Control: full throttle in low gears with steering induces rear wheelspin kick
      if (isNascar && forwardSpeed > 4 && forwardSpeed < 38 && Math.abs(this.smoothSteer) > 0.2 && throttleAmount > 0.85) {
        this.yaw += this.smoothSteer * 0.26 * (1 - forwardSpeed / 40) * dt;
      }
    }
    if (controls.brake) {
      const wetBrake = live ? brakingFactor(this.tireCompound, live.wetness, live.standing) : 1;
      const baseBrakeDecel = computeDisciplineBrakeDecelMs2(this.vehicleClass, absSpd);
      // Lockup penalty at 100% pressure without ABS (GT3/GT4/Endurance have ABS active by default)
      const noAbsLock =
        !hasAbsNow &&
        brakeAmount > 0.92 &&
        forwardSpeed > (isNascar ? 36 : 14);
      const absBrakeMult = noAbsLock ? 0.86 : 1.0;
      if (noAbsLock && Math.abs(this.smoothSteer) > 0.08) {
        this.yaw += this.smoothSteer * (isNascar ? 0.16 : 0.09) * dt;
      }
      forwardSpeed -=
        (forwardSpeed > 2 ? baseBrakeDecel * brakeMult * wetBrake * absBrakeMult : 24) *
        brakeAmount *
        dt;
    }

    // Realistic quadratic aerodynamic drag + gentle lift-off rolling/engine resistance
    // Lifting W alone at 328 km/h yields ~1.1 G (NOT 3.3 G arcade drag), so S braking is required!
    const dragFactor =
      nascarDragMult *
      (this.inSlipstream ? (nascarPkg?.kind === "superspeedway" ? 0.50 : 0.65) : 1.0) *
      (this.drsActive ? 0.8 : 1.0) *
      (this.mkDrsBurstTimer > 0 ? 0.45 : 1.0);
    if (this.surface === "Asphalt" || this.surface === "Kerb") {
      const quadK = this.surface === "Asphalt" ? 0.00145 : 0.00185;
      forwardSpeed -= quadK * forwardSpeed * Math.abs(forwardSpeed) * dragFactor * dt;
    } else {
      const offDrag = this.surface === "Gravel" ? 0.22 : this.surface === "OffTrack" ? 0.16 : 0.28;
      forwardSpeed -= forwardSpeed * offDrag * dragFactor * dt;
    }

    if (!effectiveThrottle && !controls.brake) {
      const roll =
        this.surface === "Asphalt" || this.surface === "Kerb"
          ? 1.65
          : this.surface === "Gravel"
            ? 14.0
            : this.surface === "OffTrack"
              ? 9.5
              : 16.0;
      if (Math.abs(forwardSpeed) <= roll * dt) {
        forwardSpeed = 0;
      } else {
        forwardSpeed -= Math.sign(forwardSpeed) * roll * dt;
      }
    }

    forwardSpeed = Math3D.clamp(forwardSpeed, -20, maxSpeed);

    // Bounded physical lateral tire force (NO infinite on-rails snap!)
    const grip =
      (this.surface === "Asphalt"
        ? 9.5
        : this.surface === "Kerb"
          ? 8.0
          : this.surface === "Gravel"
            ? 2.8
            : this.surface === "OffTrack"
              ? 3.5
              : 4.0) *
      teamGripMult *
      classSpec.gripMult *
      weatherGrip *
      wearFactor *
      dfGripMult *
      (live ? 1 + Math.max(-0.6, Math.min(0.6, (this.setup.downforce - 5) / 5)) * 0.1 * live.wetness : 1) *
      upgAeroMult *
      this.physics.gripMult *
      tractionMult;
    const desiredLatCorr = -lateralSpeed * Math.min(grip * dt, 0.85);
    const maxLatDeltaV = effMaxLatAccel * satFactor * latBudget * dt;
    lateralSpeed += Math3D.clamp(desiredLatCorr, -maxLatDeltaV, maxLatDeltaV);

    this.vx = newFwd.x * forwardSpeed + newRight.x * lateralSpeed;
    this.vz = newFwd.z * forwardSpeed + newRight.z * lateralSpeed;
    this.x += this.vx * dt;
    this.z += this.vz * dt;
    this.speed = forwardSpeed;

    // Sliding radial wall barrier containment (offset by half car width so bodywork never clips wall)
    const postQ = track.query(this.x, this.z, this.trackY);
    const wallLimit = postQ.inPitLane
      ? Math.max(track.barrierDist - 1.05, track.halfWidth + PIT_CFG.laneOuterO + 0.8)
      : track.barrierDist - 1.05;
    if (postQ.dist > wallLimit) {
      const dx = this.x - postQ.closestX;
      const dz = this.z - postQ.closestZ;
      const d = Math.max(Math.hypot(dx, dz), 1e-6);
      const outX = dx / d;
      const outZ = dz / d;

      this.x = postQ.closestX + outX * wallLimit;
      this.z = postQ.closestZ + outZ * wallLimit;

      const vOut = this.vx * outX + this.vz * outZ;
      if (vOut > 0) {
        this.vx -= 1.05 * vOut * outX;
        this.vz -= 1.05 * vOut * outZ;
      }
      const scrape = 1 - Math.min(1.6 * dt, 0.25);
      this.vx *= scrape;
      this.vz *= scrape;
      this.speed = this.vx * newFwd.x + this.vz * newFwd.z;
    }

    // Two-sided solid pit-lane wall containment (between main straight and pit lane)
    if (track.pit.edges(postQ.progress).wallThickness > 0.6) {
      const signedDist = (this.x - postQ.closestX) * postQ.nx + (this.z - postQ.closestZ) * postQ.nz;
      const wallCenter = -(track.halfWidth + 2.65);
      const halfThick = 1.25;
      const diff = signedDist - wallCenter;
      if (Math.abs(diff) < halfThick) {
        const sideSign = diff >= 0 ? 1 : -1;
        const targetDist = wallCenter + sideSign * halfThick;
        const corr = targetDist - signedDist;
        this.x += postQ.nx * corr;
        this.z += postQ.nz * corr;
        const vn = this.vx * postQ.nx + this.vz * postQ.nz;
        if (vn * sideSign < 0) {
          this.vx -= 1.05 * vn * postQ.nx;
          this.vz -= 1.05 * vn * postQ.nz;
          this.speed = this.vx * newFwd.x + this.vz * newFwd.z;
        }
      }
    }

    // Unwrapped lap & progress tracking
    const p = postQ.progress;
    let dp = p - this.lastProgress;
    if (dp > 0.5) dp -= 1;
    else if (dp < -0.5) dp += 1;

    const prevTotal = this.totalProgress;
    this.totalProgress += dp;
    this.lastProgress = p;

    if (!this.finished) {
      if (this.totalProgress >= 0) {
        this.lapTime += dt;
        this.sectorElapsed += dt;
      }

      // Track limits corner-cutting detection (strictly driven by active RulebookConfig)
      const rbLimits = rulebookForVehicleClass(this.vehicleClass);
      const isSuperspeedwayOval = Boolean(getNascarTrackById(track.spec.id)?.category === "superspeedways");
      const latOffsetForLimits = (this.x - q.closestX) * q.nx + (this.z - q.closestZ) * q.nz;
      if (
        rbLimits.trackLimits.doubleYellowLineRule &&
        isSuperspeedwayOval &&
        this.isPlayer &&
        this.speed > 45 &&
        latOffsetForLimits < -(track.halfWidth + 0.6)
      ) {
        this.doubleYellowBreachJustOccurred = true;
      }
      if (rbLimits.tech.virtualEnergyStint && this.speed > 12 && !this.inPitLane && !this.pitting) {
        this.virtualEnergy = Math.max(0, this.virtualEnergy - dt * 0.42);
      }
      if (
        rbLimits.trackLimits.enabled &&
        this.physics.penaltiesEnabled &&
        this.isPlayer &&
        (this.surface === "Gravel" || this.surface === "OffTrack" || this.surface === "Barrier") &&
        this.speed > 26
      ) {
        this.offTrackTimer += dt;
        if (this.offTrackTimer >= 0.9) {
          this.offTrackTimer = 0;
          this.trackWarnings += 1;
          this.trackLimitBreachJustOccurred = true;
        }
      } else {
        this.offTrackTimer = Math.max(this.offTrackTimer - dt * 2, 0);
      }

      // Sector splits (S1: 0..0.333, S2: 0.333..0.667, S3: 0.667..1.0)
      const newSector: 0 | 1 | 2 = p < 0.333 ? 0 : p < 0.667 ? 1 : 2;
      if (newSector !== this.currentSector && this.totalProgress >= 0) {
        const sIdx = this.currentSector;
        const sTime = Math.max(this.sectorElapsed, 0.1);
        this.sectorTimes[sIdx] = sTime;
        const prevBest = this.bestSectors[sIdx];
        if (prevBest === null || sTime < prevBest) {
          this.bestSectors[sIdx] = sTime;
        }
        this.sectorElapsed = 0;
        this.currentSector = newSector;
      }
      if (prevTotal < 0 && this.totalProgress >= 0) {
        const frac = dp > 1e-9 ? Math3D.clamp(this.totalProgress / dp, 0, 1) : 0;
        this.lapTime = dt * frac;
      }

      const targetMilestone = this.completedLaps + 1;
      if (this.totalProgress >= targetMilestone) {
        const overshoot = this.totalProgress - targetMilestone;
        const fracAfter = dp > 1e-9 ? Math3D.clamp(overshoot / dp, 0, 1) : 0;
        const completedTime = Math.max(this.lapTime - dt * fracAfter, 0.01);
        this.lastLap = completedTime;
        if (completedTime >= 8.0) {
          this.bestLap =
            this.bestLap === null ? completedTime : Math.min(this.bestLap, completedTime);
        }
        this.completedLaps += 1;
        this.lapTime = dt * fracAfter;

        if (this.completedLaps >= totalLaps) {
          this.finished = true;
          this.lap = totalLaps;
          this.finishTime = Math.max(raceTime - dt * fracAfter, 0);
        } else {
          this.lap = this.completedLaps + 1;
        }
      } else {
        this.lap = Math.min(this.completedLaps + 1, totalLaps);
      }
    }

    this.syncTransform();
  }
}

function steerInputVal(controls: Controls): number {
  if (controls.steerAxis !== undefined) return controls.steerAxis;
  return (controls.left ? 1 : 0) - (controls.right ? 1 : 0);
}

export interface NascarTrackPackage {
  kind: "superspeedway" | "intermediate" | "short_road";
  hp: number;
  powerMult: number;
  speedMult: number;
  aeroDragMult: number;
  slipSpeedMult: number;
  slipAccelMult: number;
  label: string;
}

export function getNascarTrackPackage(track: Track): NascarTrackPackage {
  const id: string = track.spec.id;
  const entry = getNascarTrackById(id);
  const isSuper =
    id === "daytona_speedway" ||
    id === "talladega_superspeedway" ||
    id === "atlanta_speedway" ||
    id === "daytona_oval" ||
    entry?.category === "superspeedways";
  if (isSuper) {
    return {
      kind: "superspeedway",
      hp: 530,
      powerMult: 530 / 670,
      speedMult: 1.03,
      aeroDragMult: 1.06,
      slipSpeedMult: 1.13,
      slipAccelMult: 1.18,
      label: "530 HP • PACK DRAFT",
    };
  }
  const isShortOrRoad =
    id === "bristol_short" ||
    id === "eldora_dirt" ||
    id === "imola_enzo" ||
    id === "bathurst_panorama" ||
    id === "le_mans_sarthe" ||
    entry?.category === "short_tracks" ||
    entry?.category === "road_courses" ||
    entry?.category === "dirt_ovals" ||
    (entry ? entry.lengthMiles < 1.5 : false);
  if (isShortOrRoad) {
    return {
      kind: "short_road",
      hp: 750,
      powerMult: 750 / 670,
      speedMult: 0.99,
      aeroDragMult: 0.94,
      slipSpeedMult: 1.07,
      slipAccelMult: 1.10,
      label: "750 HP • SHORT SPOILER",
    };
  }
  return {
    kind: "intermediate",
    hp: 670,
    powerMult: 1.0,
    speedMult: 1.01,
    aeroDragMult: 1.0,
    slipSpeedMult: 1.09,
    slipAccelMult: 1.12,
    label: "670 HP • INTERMEDIATE",
  };
}

export function calculateTireWearDelta(
  speed: number,
  steerAmount: number,
  boosting: boolean,
  pushingThrottle: boolean,
  surface: Surface,
  compoundWearRate: number,
  pitLevel: number,
  dt: number,
  compound: TireCompound = "medium",
  totalLaps = 20
): { wearDelta: number; pushLevel: "CONSERVE" | "NORMAL" | "PUSHING" } {
  const absSpeed = Math.abs(speed);
  if (absSpeed <= 5) {
    return { wearDelta: 0, pushLevel: "CONSERVE" };
  }

  // Speed ratio (0..1.25)
  const speedRatio = absSpeed / 84;
  // Pushing hard: high speed + steering + ERS boost + kerbs/gravel
  let pushFactor = 0.25 + speedRatio * 0.75;
  if (pushingThrottle && speedRatio > 0.72) pushFactor += 0.35;
  if (steerAmount > 0.1) pushFactor += steerAmount * (0.45 + speedRatio * 0.45);
  if (boosting) pushFactor += 0.45;
  if (surface === "Kerb") pushFactor += 0.35;
  else if (surface === "Gravel" || surface === "OffTrack") pushFactor += 0.75;

  // Not pushing (lifting & coasting / gentle pace) dramatically reduces tire wear
  if (!pushingThrottle && !boosting && steerAmount < 0.1) {
    pushFactor *= 0.25;
  }

  const pushLevel: "CONSERVE" | "NORMAL" | "PUSHING" =
    pushFactor >= 1.35 ? "PUSHING" : pushFactor <= 0.6 ? "CONSERVE" : "NORMAL";

  // Soft tires degrade significantly faster when pushing hard, while lasting better if conserved
  let compoundPushMult = 1.0;
  if (compound === "soft") {
    if (pushLevel === "PUSHING") compoundPushMult = 1.48;
    else if (pushFactor > 1.1) compoundPushMult = 1.22;
    else if (pushLevel === "CONSERVE") compoundPushMult = 0.82;
  }

  // Scale wear to the configured race distance so tires last appropriately for the number of laps
  // (Timed sessions pass 999 -> treat as 20-lap equivalent)
  const effectiveLaps = totalLaps >= 100 ? 20 : Math.max(totalLaps, 3);
  const lapScale = Math3D.clamp(2.0 / effectiveLaps, 0.025, 0.7);

  const pitCrewMult = Math.max(1 - pitLevel * 0.08, 0.65);
  const wearDelta =
    compoundWearRate * lapScale * pushFactor * compoundPushMult * pitCrewMult * dt;
  return { wearDelta, pushLevel };
}

function aiPaceForSlot(basePace: number): number {
  return basePace;
}

export function resolveCarCollisions(cars: Car[], isSuperspeedway = false): CollisionEvent[] {
  const events: CollisionEvent[] = [];
  const broadPhaseSq = 6.5 * 6.5;
  const sphereOffsets = [-1.65, 0, 1.65];
  const sphereRadius = 1.08;
  const pairMinDist = sphereRadius * 2;
  const pairMinDistSq = pairMinDist * pairMinDist;

  for (let i = 0; i < cars.length; i++) {
    const ci = cars[i];
    // Smart Pit-Lane Ghosting: disable ALL car-to-car collisions inside Pit Lane (zero crashes / AI jams!)
    if (ci.pitting || ci.inPitLane || ci.mkGhostTimer > 0) continue;
    const fi = Math3D.forwardFromYaw(ci.yaw);

    for (let j = i + 1; j < cars.length; j++) {
      const cj = cars[j];
      if (cj.pitting || cj.inPitLane || cj.mkGhostTimer > 0) continue;
      if (ci.isRemoteControlled && cj.isRemoteControlled) continue;

      const cdx = cj.x - ci.x;
      const cdz = cj.z - ci.z;
      if (cdx * cdx + cdz * cdz > broadPhaseSq) continue;

      const fj = Math3D.forwardFromYaw(cj.yaw);
      let bestDist = pairMinDist;
      let bestNx = 0;
      let bestNz = 0;
      let bestMidX = (ci.x + cj.x) * 0.5;
      let bestMidZ = (ci.z + cj.z) * 0.5;
      let hit = false;

      for (const oi of sphereOffsets) {
        const ax = ci.x + fi.x * oi;
        const az = ci.z + fi.z * oi;
        for (const oj of sphereOffsets) {
          const bx = cj.x + fj.x * oj;
          const bz = cj.z + fj.z * oj;
          const dx = bx - ax;
          const dz = bz - az;
          const d2 = dx * dx + dz * dz;
          if (d2 < pairMinDistSq && d2 > 1e-6) {
            const d = Math.sqrt(d2);
            if (!hit || d < bestDist) {
              hit = true;
              bestDist = d;
              bestNx = dx / d;
              bestNz = dz / d;
              bestMidX = (ax + bx) * 0.5;
              bestMidZ = (az + bz) * 0.5;
            }
          }
        }
      }

      if (!hit) continue;

      const iRemote = ci.isRemoteControlled;
      const jRemote = cj.isRemoteControlled;
      const pen = pairMinDist - bestDist;

      if (iRemote && !jRemote) {
        const overlap = pen * 1.02;
        cj.x += bestNx * overlap;
        cj.z += bestNz * overlap;
      } else if (!iRemote && jRemote) {
        const overlap = pen * 1.02;
        ci.x -= bestNx * overlap;
        ci.z -= bestNz * overlap;
      } else {
        const overlap = pen * 0.52;
        ci.x -= bestNx * overlap;
        ci.z -= bestNz * overlap;
        cj.x += bestNx * overlap;
        cj.z += bestNz * overlap;
      }

      const rvx = cj.vx - ci.vx;
      const rvz = cj.vz - ci.vz;
      const sepVel = rvx * bestNx + rvz * bestNz;
      if (sepVel < 0) {
        if (iRemote && !jRemote) {
          const impulse = sepVel * 1.15;
          cj.vx -= bestNx * impulse;
          cj.vz -= bestNz * impulse;
        } else if (!iRemote && jRemote) {
          const impulse = sepVel * 1.15;
          ci.vx += bestNx * impulse;
          ci.vz += bestNz * impulse;
        } else {
          const impulse = sepVel * 0.72;
          ci.vx += bestNx * impulse;
          ci.vz += bestNz * impulse;
          cj.vx -= bestNx * impulse;
          cj.vz -= bestNz * impulse;
        }

        const impact = Math.abs(sepVel);
        const involvesPlayer = ci.isPlayer || cj.isPlayer;
        const rbPair = rulebookForVehicleClass(ci.vehicleClass);
        const rightI = Math3D.rightFromYaw(ci.yaw);
        const rightJ = Math3D.rightFromYaw(cj.yaw);
        const fwdDotI = bestNx * fi.x + bestNz * fi.z;
        const latDotI = bestNx * rightI.x + bestNz * rightI.z;
        const latDotJ = -bestNx * rightJ.x - bestNz * rightJ.z;

        // NASCAR Superspeedway Bump-Drafting: smooth momentum transfer without spinning/shattering
        if (
          rbPair.contact.enableBumpDrafting &&
          isSuperspeedway &&
          Math.abs(fwdDotI) > 0.78 &&
          Math.abs(latDotI) < 0.50 &&
          impact < rbPair.contact.bumperRubThresholdMs
        ) {
          const push = Math.min(rbPair.contact.bumpDraftBoostMs, 1.4 + impact * 0.25);
          const lead = fwdDotI > 0 ? cj : ci;
          const trail = fwdDotI > 0 ? ci : cj;
          const lFwd = Math3D.forwardFromYaw(lead.yaw);
          if (!lead.isRemoteControlled) {
            lead.vx += lFwd.x * push;
            lead.vz += lFwd.z * push;
          }
          if (!trail.isRemoteControlled) {
            trail.vx += lFwd.x * push * 0.45;
            trail.vz += lFwd.z * push * 0.45;
          }
          events.push({
            x: bestMidX,
            z: bestMidZ,
            intensity: Math.min(impact / 28, 0.35),
            involvesPlayer,
            i,
            j,
            relativeImpactMs: impact,
            isCosmeticRub: true,
            isBumpDraft: true,
          });
          continue;
        }

        const threshold = involvesPlayer ? Math.max(1.2, rbPair.contact.cosmeticScuffOnlyBelowMs * 0.15) : 4.0;
        const isCosmeticRub = impact < rbPair.contact.lateralRubThresholdMs;
        if (impact > threshold) {
          const yawScale = isCosmeticRub ? 0.25 : 1.0;
          const nudge = Math.min(impact * 0.004 * yawScale, isCosmeticRub ? 0.02 : 0.08) * Math.sign(latDotI || 1);
          if (!iRemote) ci.yaw += nudge;
          if (!jRemote) cj.yaw -= nudge;

          const dmgMode = getDamageMode();
          const dmgScaleRule = rbPair.contact.damageScale;
          const baseDmg = isCosmeticRub
            ? 0
            : involvesPlayer
              ? Math.min(Math.max(0.02, (impact - rbPair.contact.lateralRubThresholdMs) * 0.014), 0.25) * dmgScaleRule
              : Math.min((impact - 4.0) * 0.012, 0.25) * dmgScaleRule;
          if (baseDmg > 0 && dmgMode !== "off") {
            const scale = dmgMode === "medium" ? 0.55 : 1.0;
            const cap = dmgMode === "medium" ? 0.88 : 1.0;
            const suspCap = dmgMode === "medium" ? 0.82 : 1.0;
            const dmg = baseDmg * scale;
            if (!iRemote) {
              ci.frontWingDamage = Math.min(cap, ci.frontWingDamage + dmg * 0.8);
              ci.suspensionDamage = Math.min(suspCap, ci.suspensionDamage + dmg * 0.45);
              ci.damageState.vehicleClass = ci.vehicleClass;
              const r = ci.damageState.applyImpact("front", Math.min(1, (impact / 22) * dmgScaleRule), dmgMode);
              if (r.detachedParts.length > 0) ci.justDetachedPart = r.detachedParts[0];
              const hitSide: "L" | "R" = latDotI >= 0 ? "R" : "L";
              ci.damageState.frontWingSide = impact > 16 ? "both" : hitSide;
              ci.damageState.applySideOrKerbImpact(hitSide, Math.min(1, (impact / 18) * dmgScaleRule), dmgMode);
              if (impact > (dmgMode === "realistic" ? 14 : 20) && dmgScaleRule >= 0.5) {
                ci.setTyrePunctured(hitSide === "L" ? "FL" : "FR", impact > 24 ? "shredded" : "deflated");
              }
            }
            if (!jRemote) {
              cj.rearWingDamage = Math.min(cap, cj.rearWingDamage + dmg * 0.7);
              cj.suspensionDamage = Math.min(suspCap, cj.suspensionDamage + dmg * 0.45);
              cj.damageState.vehicleClass = cj.vehicleClass;
              const r = cj.damageState.applyImpact("rear", Math.min(1, (impact / 22) * dmgScaleRule), dmgMode);
              if (r.detachedParts.length > 0) cj.justDetachedPart = r.detachedParts[0];
              const hitSideJ: "L" | "R" = latDotJ >= 0 ? "R" : "L";
              cj.damageState.applySideOrKerbImpact(hitSideJ, Math.min(1, (impact / 18) * dmgScaleRule), dmgMode);
              if (impact > (dmgMode === "realistic" ? 15 : 22) && dmgScaleRule >= 0.5) {
                cj.setTyrePunctured(hitSideJ === "L" ? "RL" : "RR", impact > 25 ? "shredded" : "deflated");
              }
            }
          }

          events.push({
            x: bestMidX,
            z: bestMidZ,
            intensity: Math.min(impact / 30, 1),
            involvesPlayer,
            i,
            j,
            relativeImpactMs: impact,
            isCosmeticRub,
            isBumpDraft: false,
          });
          if (!isCosmeticRub) {
            if (!iRemote) {
              ci.lastCollisionIntensity = Math.max(ci.lastCollisionIntensity, Math.min(impact / 30, 1));
              ci.lastRelativeImpactMs = Math.max(ci.lastRelativeImpactMs, impact);
              ci.lastCollisionTimer = 2.0;
            }
            if (!jRemote) {
              cj.lastCollisionIntensity = Math.max(cj.lastCollisionIntensity, Math.min(impact / 30, 1));
              cj.lastRelativeImpactMs = Math.max(cj.lastRelativeImpactMs, impact);
              cj.lastCollisionTimer = 2.0;
            }
          }
        }
      }

      if (!iRemote) {
        const f1 = Math3D.forwardFromYaw(ci.yaw);
        ci.speed = ci.vx * f1.x + ci.vz * f1.z;
        ci.syncTransform();
      }
      if (!jRemote) {
        const f2 = Math3D.forwardFromYaw(cj.yaw);
        cj.speed = cj.vx * f2.x + cj.vz * f2.z;
        cj.syncTransform();
      }
    }
  }
  return events;
}

export function sortStandings(cars: readonly Car[]): number[] {
  const order = cars.map((_, i) => i);
  order.sort((a, b) => {
    const fa = cars[a].finishTime;
    const fb = cars[b].finishTime;
    if (fa !== null && fb !== null) {
      return fa + cars[a].penaltySeconds - (fb + cars[b].penaltySeconds);
    }
    if (fa !== null) return -1;
    if (fb !== null) return 1;
    return cars[b].totalProgress - cars[a].totalProgress;
  });
  return order;
}

export function sortQualifyingStandings(cars: readonly Car[]): number[] {
  const order = cars.map((_, i) => i);
  order.sort((a, b) => {
    const ba = cars[a].bestLap;
    const bb = cars[b].bestLap;
    if (ba !== null && bb !== null) return ba - bb;
    if (ba !== null) return -1;
    if (bb !== null) return 1;
    return cars[b].totalProgress - cars[a].totalProgress;
  });
  return order;
}
