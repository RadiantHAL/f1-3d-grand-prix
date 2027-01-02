import {
  F1_AI_DIFFICULTY,
  f1DifficultyLevel,
  isF1AiDifficulty,
  nearestF1Difficulty,
  type F1AiDifficultyId,
} from "./F1AiDifficulty";
import { pickTyre } from "./TyreStrategy";
import { pickSprintRounds } from "./SprintCalendar";
import {
  getF1BlueprintInfo,
  loadF1BlueprintMeta,
  normalizeTrackSvgData,
} from "../components/f1BlueprintGeometry";
import { newDuo, renderDuo, scoreDuo } from "../ui/careerDuo";
import { AGENTS, PARTS, afterRace, applyRoster, offSeason, puPenalty, renderTeam, type Roster } from "../ui/team";
import { OFFERS, paySponsors, renderSponsors } from "../ui/sponsors";
import {
  advanceAiTeamsRd,
  computeGridRanking,
  driverRatingsFor,
  ensureActiveRival,
  maybeTriggerDilemma,
  newCareerDynamics,
  normalizeCareerDynamics,
  resolvePaddockDilemma,
  scoreQualiH2H,
  scoreRaceRivalryAndH2H,
  type CareerDynamicsState,
} from "./CareerDynamics";
import { useTelemetryStore, type ErsDeployLevel, type FuelMixMode, type MfdTab } from "../store/useTelemetryStore";
import { useCareerStore } from "../store/useCareerStore";
import { useRaceSetupStore } from "../store/useRaceSetupStore";
import { applyDrivingAssists, resolveAssistConfig, type AssistActiveFlags } from "../ai/drivingAssists";
import type { F1DifficultyTier, F1TrackData, F1WeatherState } from "../ai/f1AiController";
import { F1LiveAiBridge } from "../ai/f1LiveAiBridge";
import type { CareerModeKey, CareerRuleKey, GameUiActions } from "../ui/gameBridge";
import { LapRecorder } from "./autonomousAI/LapRecorder";
import { mountRecorderPanel } from "./autonomousAI/recorderPanel";
import * as THREE from "three";
import gsap from "gsap";
import { gameStore } from "./GameStore";
import {
  CAMERA_MODE_LABELS,
  type CameraMode,
  ChaseCameraRig,
  disposeGeometries,
  type Engine3D,
  type Game3D,
  type InputManager,
  MaterialLibrary,
  SoundEngine,
} from "../engine3d";
import * as Math3D from "../engine3d/Math3D";
import { RaceControlManager } from "./raceControl/RaceControlManager";
import {
  RaceEngineerService,
  normalizeFlag,
  estimateRemainingLifeLaps,
  type EngineerTelemetrySnapshot,
} from "./raceEngineer";
import { progressToSector, type RacingCategory } from "./raceControl/types";
import {
  rulebookForVehicleClass,
  sanitizeRulebookId,
  type RulebookConfig,
} from "./RulebookConfig";
import { GhostSystem } from "./GhostSystem";
import { GamepadController } from "./GamepadInput";
import { PodiumCeremony } from "./PodiumCeremony";
import { AmbientTrackFx } from "./AmbientTrackFx";
import { computePitStrategyPlan } from "./PitStrategyPlanner";
import { loadCustomLivery } from "./LiveryPainter";
import { TrackValidationSystem } from "../testing/TrackValidationSystem";
import {
  mapQaDisciplineToVehicleClass,
  normalizeAngleDiffDeg,
  parseTrackQaConfig,
  type TrackQaConfig,
} from "./TrackQaHook";
import { auditTrackPlacement, type PlacementAuditReport } from "../qa/placementAuditor";
import {
  TrackInspectorOverlay,
  type InspectorCameraMode,
  type InspectorFilter,
} from "../qa/inspectorOverlay";
import {
  buildSuiteReport,
  exportReportAsJson,
  type SuiteReport,
  type TrackTestResult,
} from "../testing/TrackTestReporter";
import {
  clearPlayerSelectedVehicle,
  clearRemoteVehicleOverrides,
  getF1RegYear,
  getF1VehicleIdForTeam,
  getTeamForVehicleId,
  getVehicleQuality,
  onVehicleGlbLoaded,
  setF1RegYear,
  setLowMemoryLodMode,
  setPlayerSelectedVehicle,
  setRemoteVehicleOverride,
  setVehicleQuality,
} from "./BlenderAssets";
import {
  getNascarEnvironment,
  NASCAR_TRACK_CATALOG,
  type NascarCategory,
  type NascarTrackEntry,
  type NascarWeatherPreset,
} from "./NascarTrackCatalog";
import {
  CUSTOM_PAINT_PRESETS,
  CUSTOM_WHEEL_PRESETS,
  getPhysicsProfile,
  getSoundProfileForVehicleId,
} from "./VehiclePhysicsProfiles";
import {
  Car,
  type CarSetup,
  type Controls,
  defaultCarSetup,
  defaultPhysicsOverrides,
  defaultTeamUpgrades,
  ENGINE_SUPPLIERS,
  type EngineSupplierId,
  ERS_LEVELS,
  type ErsLevel,
  type FuelMix,
  getNascarTrackPackage,
  type PendingUpgrade,
  type RdPartKey,
  resolveCarCollisions,
  sortQualifyingStandings,
  sortStandings,
  type TeamUpgrades,
  TIRE_SPECS,
  type TireCompound,
  type TrackWeather,
  type TractionAssist,
} from "./Car";
import { getDamageMode, setDamageMode, type DamageMode } from "./DamageSystem";
import { preloadPitBackdropAssets, preloadPreviewVehicle, preloadSessionAssets } from "./BlenderAssets";
import { getCarSpec, CAR_CATALOG, type CarModelId, type CarTeamSpec, type VehicleClass } from "./CarCatalog";
import { HYPER_TEAMS } from "./HyperRoster";
import { carNo, carSpecForSeat, gtCode, gtDriver, isGtRoster, seatPace, setRosterClass } from "./GtRoster";
import { PitCrewManager } from "./PitCrew";
import { PitStopHud } from "./PitStopHud";
import type { PitEvent } from "./PitStopSession";
import { SafetyCar } from "./SafetyCar";
import { RaceControl } from "./RaceControl";
import { DriverProgression } from "./Progression";
import { ReplaySystem } from "./ReplaySystem";
import { MultiplayerSync } from "./MultiplayerSync";
import { LocalSpeechRecognizer } from "./LocalSpeechRecognizer";
import {
  renderCarBlueprintSvg,
  renderDeliveryTimeline,
  renderEngineBadgeSvg,
  renderEngineStatBars,
  renderPartIconSvg,
  renderTierPips,
} from "./CareerRdVisuals";
import { TeammateVoiceChat } from "./TeammateVoiceChat";
import {
  MultiplayerBackend,
  type MpAiCarSnapshot,
  type MpDiscipline,
  type MpGameMode,
  type MpPeerTelemetry,
  type MpRoomSettings,
  type MpServerRoom,
  type MpTransportMode,
  type MpVisibility,
} from "./MultiplayerBackend";
import { getRegionalClimate } from "./RegionalWeather";
import {
  WeekendWeather, generateWeekend, climateFor, aiTyreCall, strategistFor, sprayDensity, dryingLine,
  SKY_STATES, SKY_LABEL, DAYS, levelAt, type ForecastAccuracy, type Strategist,
} from "./weather";
import {
  ENGINEER_PERSONAS,
  type EngineerPersona,
  RaceEngineerAI,
  type RadioVoiceConfig,
} from "./RaceEngineerAI";
import {
  pickWeightedPowerupPlus,
  POWERUP_CATALOG,
  resolvePlusFusion,
  type PowerupCategory,
} from "./PowerupSystem";
import { MarioKartPlusWorld } from "./MarioKartPlus";
import {
  type CreatorProject,
  defaultCreatorProject,
  type TimeOfDay,
  type WeatherPreset,
  weatherPresetToTrackWeather,
} from "./CreatorTypes";
import { type CareerWeekendProgress, SaveManager } from "./SaveManager";
import {
  buildCanonicalSessionOrder,
  clearWeekendResume,
  loadWeekendResume,
  lockCompletedSession,
  resumeModeBadge,
  saveWeekendResume,
  sessionDisplayLabel,
  sessionShortPill,
  type WeekendGridSlot,
  type WeekendResumeMode,
  type WeekendResumeState,
  type WeekendSprintResult,
} from "./WeekendResumeManager";
import { Track, gridSlotPosition } from "./Track";
import { PIT_CFG } from "./PitLane";
import {
  buildCreatorTrackSpec,
  disciplineGroupForVehicle,
  disciplineTrackHeader,
  getTrackPreset,
  getTracksForDiscipline,
  TRACK_PRESETS,
  type DisciplineGroup,
  type TrackId,
  type TrackSpec,
} from "./TrackPresets";

export type SessionType =
  | "practice"
  | "sprint_quali"
  | "sprint_race"
  | "quali"
  | "quali_q1"
  | "quali_q2"
  | "quali_q3"
  | "gp_race";

interface GridEntry {
  teamId: CarModelId;
  seat: 1 | 2;
  isPlayer: boolean;
  name: string;
}

interface SessionMeta {
  id: SessionType;
  label: string;
  badge: string;
  sub: string;
  isTimed: boolean;
  durationSecs: number;
}

const SESSION_ORDER: readonly SessionType[] = [
  "practice",
  "sprint_quali",
  "sprint_race",
  "quali",
  "gp_race",
];

const SESSION_META: Record<SessionType, SessionMeta> = {
  practice: {
    id: "practice",
    label: "Practice (FP1)",
    badge: "FP1",
    sub: "60s Track Shakedown",
    isTimed: true,
    durationSecs: 60,
  },
  sprint_quali: {
    id: "sprint_quali",
    label: "Sprint Qualifying",
    badge: "SQ",
    sub: "18m • Same Timer as Qualifying",
    isTimed: true,
    durationSecs: 1080,
  },
  sprint_race: {
    id: "sprint_race",
    label: "Sprint Race",
    badge: "SPRINT",
    sub: "2-Lap Sprint Points",
    isTimed: false,
    durationSecs: 0,
  },
  quali: {
    id: "quali",
    label: "Qualifying (Q1–Q3)",
    badge: "QUALI",
    sub: "Q1 18m • Q2 15m • Q3 13m",
    isTimed: true,
    durationSecs: 1080,
  },
  quali_q1: {
    id: "quali_q1",
    label: "Qualifying 1 (Q1)",
    badge: "Q1",
    sub: "18m • 22 Drivers • 6 Eliminated",
    isTimed: true,
    durationSecs: 1080,
  },
  quali_q2: {
    id: "quali_q2",
    label: "Qualifying 2 (Q2)",
    badge: "Q2",
    sub: "15m • 16 Drivers • 6 Eliminated",
    isTimed: true,
    durationSecs: 900,
  },
  quali_q3: {
    id: "quali_q3",
    label: "Qualifying 3 (Q3)",
    badge: "Q3",
    sub: "13m • 10 Drivers • Pole Shootout",
    isTimed: true,
    durationSecs: 780,
  },
  gp_race: {
    id: "gp_race",
    label: "Grand Prix Race",
    badge: "RACE",
    sub: "20-50 Laps • 1 Pit Req",
    isTimed: false,
    durationSecs: 0,
  },
};

const SPRINT_POINTS = [8, 7, 6, 5, 4, 3, 2, 1];
const GP_POINTS = [25, 18, 15, 12, 10, 8, 6, 4, 2, 1];
const PRIZE_MONEY = [8.0, 6.0, 4.5, 3.0, 2.0, 1.0];
const SIMPLE_COINS_TABLE = [500, 300, 200, 120, 80, 50];

type AiDifficulty = F1AiDifficultyId;

const AI_DIFFICULTY_MULT: Record<AiDifficulty, number> = {
  easy: F1_AI_DIFFICULTY.easy.paceMult,
  medium: F1_AI_DIFFICULTY.medium.paceMult,
  hard: F1_AI_DIFFICULTY.hard.paceMult,
  expert: F1_AI_DIFFICULTY.expert.paceMult,
  legend: F1_AI_DIFFICULTY.legend.paceMult,
};

type GameMode =
  | "driver_only"
  | "team_career"
  | "simple_race"
  | "creator"
  | "time_trial"
  | "free_roam"
  | "challenge"
  | "mario_kart";

type RacePhase =
  | { kind: "title" }
  | { kind: "career_hq" }
  | { kind: "creator" }
  | { kind: "garage" }
  | { kind: "grid_briefing"; remaining: number }
  | { kind: "formation"; remaining: number }
  | { kind: "countdown"; remaining: number }
  | { kind: "active" }
  | { kind: "finished" };

function formatTime(secs: number): string {
  const totalCs = Math.round(Math.max(secs, 0) * 100);
  const mins = Math.floor(totalCs / 6000);
  const s = Math.floor((totalCs / 100) % 60);
  const cs = totalCs % 100;
  return `${String(mins).padStart(2, "0")}:${String(s).padStart(2, "0")}.${String(cs).padStart(2, "0")}`;
}

interface Spark {
  mesh: THREE.Mesh;
  vx: number;
  vy: number;
  vz: number;
  life: number;
}

const rosterKey = (cls: VehicleClass): string => (cls === "rally" ? "f1" : cls);

export class F1Game implements Game3D {
  private readonly mats = new MaterialLibrary();
  private readonly cameraRig = new ChaseCameraRig();
  private readonly sound = new SoundEngine();
  private gameMode: GameMode = "simple_race";
  private classValue: VehicleClass = "f1";
  private builtRoster = "f1";
  private get vehicleClass(): VehicleClass {
    return this.classValue;
  }
  private set vehicleClass(value: VehicleClass) {
    this.classValue = value;
    setRosterClass(value);
    this.refreshCarSelector();
  }
  private selectedCarId: CarModelId = "rossa";
  private selectedRacerSlot: 1 | 2 = 1;
  private selectedTrackId: TrackId = "monza_park";
  private selectedTire: TireCompound = "soft";
  private nextPitTire: TireCompound = "hard";
  private playerSetup: CarSetup = defaultCarSetup();
  private careerRound = 0;
  private careerDuo = newDuo();
  private careerDynamics: CareerDynamicsState = newCareerDynamics();
  private nextRoster: Roster = {};
  /** True once the finished weekend has already advanced careerRound. */
  private careerRoundCommitted = false;
  private pitExitBoostUsed = false;
  /** Session clock value at which the boost gives up; null when not boosting. */
  private pitExitClockFloor: number | null = null;
  private careerSprintRounds: TrackId[] | null = null;
  private seasonCalendar: TrackId[] = getTracksForDiscipline("F1", "2026").map((t) => t.id);
  private racingSeriesEnabled = false;
  private careerBudget = 10.0;
  private careerUpgrades: TeamUpgrades = defaultTeamUpgrades();
  private careerPendingUpgrades: PendingUpgrade[] = [];
  private careerFailedUpgrades = new Set<string>();
  private careerWeekendProgress: CareerWeekendProgress | null = null;
  private weekendResume: WeekendResumeState | null = null;
  private discardResumeArmed = false;
  private trackFilterMode: "matching" | "legacy" | "all" = "matching";
  private nascarSubFilter: "cup2026" | NascarCategory | "legacy" | "dirt" | "all" = "cup2026";
  private activeDisciplineSpecClass: string | undefined = undefined;
  private careerRdLog: string[] = [];
  private careerPoints = new Map<CarModelId, number>();
  private constructorPoints = new Map<CarModelId, number>();
  private lastPrizeEarned = 0;
  private weatherMode: "random" | "chaos" | TrackWeather = "random";
  private forecastAccuracy: ForecastAccuracy = "approximate";
  private weatherSeed = F1Game.newSeed();
  /** Set while a seed has been shown in weekend setup but the weekend has not started. */
  private weatherSeedShown = false;
  private wx: WeekendWeather | null = null;
  private strategists = new Map<Car, Strategist>();
  private wxTick = 0;
  private wxDrsDisabled = false;
  private wxAlertQueue: string[] = [];
  private wxSessionSecs = 600;
  private fogBase = new WeakMap<THREE.Fog, { near: number; far: number }>();
  private weather: TrackWeather = "dry";
  private racingLineVisible = true;
  private racingLineMesh: THREE.Mesh | null = null;
  private paused = false;
  private showKeyHints = (() => {
    try {
      return typeof localStorage === "undefined" || localStorage.getItem("f1_show_key_hints") !== "false";
    } catch {
      return true;
    }
  })();
  private lastEngineerMsg = "";
  private visibilityListenerBound = false;
  private hudVisible = true;
  private leaderboardsOpen = false;
  private multiplayerOpen = false;
  private profilesOpen = false;
  private selectedProfileSlot: 1 | 2 | 3 = SaveManager.getActiveCareerSlot();
  private unlimitedMoney = false;
  private mpSocket: WebSocket | null = null;
  private mpUser: string | null = SaveManager.getActiveUser();
  private mpBackend = new MultiplayerBackend();
  private mpMode: MpGameMode = "gp_race";
  private mpDiscipline: MpDiscipline = "f1";
  private mpF1Era: 2025 | 2026 = 2026;
  private mpLaps = 5;
  private mpAiGridFill = true;
  private mpAiMode: "STD" | "AGGRO + TOW" = "STD";
  private mpEnduranceSubClass: "Hypercar" | "GT3" = "Hypercar";
  private mpSelectedVehicle: {
    id: string;
    category: string;
    name: string;
    teamId: CarModelId;
    seat: 1 | 2;
    carClass: string;
    color: string;
  } | null = null;
  private mpDisciplineNoticeText = "";
  private mpGridSize = 22;
  private mpVisibility: MpVisibility = "public";
  private mpTransport: MpTransportMode = "webrtc_p2p";
  private mpPartnerName = "";
  private mpIsHost = false;
  private mpRoomPageOpen = false;
  private mpLocalReady = false;
  private mpTeamLockEnabled = false;
  private readonly lapRecorder = new URLSearchParams(window.location.search).has("record")
    ? new LapRecorder()
    : null;
  private readonly qaConfig: TrackQaConfig | null = parseTrackQaConfig();
  private qaPitTriggered = false;
  private qaPitCompleted = false;
  private qaComplete = false;
  private qaPassedSectors = new Set<number>();
  private qaConsoleErrors: string[] = [];
  private qaNetwork404s: string[] = [];
  private qaElapsedSec = 0;
  private qaPrevTrackY: number | null = null;
  private qaFpsSmooth = 60;
  private qaSpawnHeadingErrDeg = 0;
  private qaCollisionCount = 0;
  private inspectorOverlay: TrackInspectorOverlay | null = null;
  private inspectorReport: PlacementAuditReport | null = null;
  private inspectorCameraMode: InspectorCameraMode = "drone";
  private inspectorPaused = false;
  private inspectorSpeedMult = 1;
  private inspectorJumpTarget: { pos: THREE.Vector3; look: THREE.Vector3 } | null = null;
  private mpTelemetryAccum = 0;
  private mpTelemetryInFlight = false;
  private readonly mpRemotePeers = new Map<string, MpPeerTelemetry>();
  private readonly mpHostAiSnapshot = new Map<string, MpAiCarSnapshot>();
  private lastPlayerDamageSum = 0;
  private readonly engineerService = new RaceEngineerService();
  private readonly voiceChat = new TeammateVoiceChat();
  private mpActiveRoom: MpServerRoom | null = null;
  private activeGridCount = 22;
  private engineerPersona: EngineerPersona = "gianpiero";
  private engineerListening = false;
  private eKeyHoldSecs = 0;
  private eKeyWasHeld = false;
  private eKeyPttTriggered = false;
  private radioMenuOpen = false;
  private physicsAccum = 0;
  private lastPerfShadowCull = 0;
  private radioMenuTimer = 0;
  private radioStatus: "standby" | "listening" | "thinking" | "mic_blocked" = "standby";
  private radioStatusText = "";
  private activeRecognition: { stop: () => void; abort: () => void } | null = null;
  private localSpeech = new LocalSpeechRecognizer();
  private preferOfflineSpeech = false;
  private showcaseDistance = 6.6;
  private vscTimer = 0;
  private scCooldown = 0;
  private redFlagTimer = 0;
  private redFlagCooldown = 0;
  private safetyCar = new SafetyCar();
  private ghostSystem = new GhostSystem();
  private gamepad = new GamepadController();
  private podiumCeremony = new PodiumCeremony();
  private ambientFx = new AmbientTrackFx();
  private raceControl = new RaceControl();
  private readonly raceControlManager = new RaceControlManager();
  private readonly prevCompletedLaps = new Map<number, number>();
  private readonly carEnteredPitLaneWithoutStop = new Set<number>();
  private vscRadioWarnCooldown = 0;
  private autoGasEnabled = false;
  private exhaustPopCooldown = 0;
  private flutterCooldown = 0;
  private progression = new DriverProgression();
  private replay = new ReplaySystem();
  private mpSync = new MultiplayerSync();
  private elMomentToast = document.getElementById("moment-toast")!;
  private elMomentTag = document.getElementById("moment-tag")!;
  private elMomentText = document.getElementById("moment-text")!;
  private elTimingTower = document.getElementById("timing-tower")!;
  private elTimingRows = document.getElementById("timing-tower-rows")!;
  private elTimingIcon = document.getElementById("tt-toggle-icon")!;
  private elTimingMeta = document.getElementById("tt-meta")!;
  private elTimingFastest = document.getElementById("tt-fastest")!;
  private elCockpitBox = document.getElementById("cockpit-hud-box")!;
  private elChbCollapse = document.getElementById("chb-collapse-btn")!;
  private cockpitTab: "tyres" | "weather" | "pit" | "car" | "radio" = "tyres";
  private cockpitCollapsed = false;
  private prevOrder = new Map<string, number>();
  private elSpeedVignette = document.getElementById("speed-vignette")!;
  private timingTowerCollapsed = false;
  private timingTowerTimer = 0;
  private momentTimer = 0;
  private pitSpeedWarnCooldown = 0;
  private tireSquealTimer = 0;
  private lastPlayerPos = 6;
  private nearMissCooldown = 0;
  private finalLapAnnounced = false;
  private lastCollisionTimer = 0;
  private lastLightLit = 0;
  private autoSaveTimer = 0;
  private sparks: Spark[] = [];
  private readonly sparkGeo = new THREE.BoxGeometry(0.14, 0.14, 0.14);
  private readonly sparkMat = new THREE.MeshBasicMaterial({ color: 0xffd166 });
  private readonly gravelMat = new THREE.MeshBasicMaterial({ color: 0xd4b483 });
  private readonly sprayMat = new THREE.MeshBasicMaterial({
    color: 0xe0f2fe,
    transparent: true,
    opacity: 0.65,
  });
  private rainPoints: THREE.Points | null = null;
  private readonly mkPlusWorld = new MarioKartPlusWorld();
  private mkBountyToast = "";
  private mkBountyToastTimer = 0;
  private mkLiquids: Array<{
    kind: "oil" | "water" | "goo" | "ice" | "foam" | "tar";
    mesh: THREE.Mesh;
    x: number;
    z: number;
    radius: number;
    targetRadius: number;
    life: number;
  }> = [];
  private mudSplashOverlay = document.getElementById("mud-splash-overlay")!;
  private track: Track = new Track(TRACK_PRESETS[0]);
  private trackGroup: THREE.Group | null = null;
  private pitCrew: PitCrewManager | null = null;
  private pitGunSoundTimer = 0;
  private repairWingMode: "Auto" | "Yes" | "No" = "Auto";
  private pitWindowBox = document.getElementById("pit-window-box")!;
  private pwStatusEl = document.getElementById("pw-status")!;
  private pwRejoinEl = document.getElementById("pw-rejoin-pos")!;
  private pwDfValEl = document.getElementById("pw-df-val")!;
  private pwRepValEl = document.getElementById("pw-rep-val")!;
  private pwTireValEl = document.getElementById("pw-tire-val")!;
  private radioVoice: RadioVoiceConfig = {
    enabled: true,
    voiceURI: "",
    rate: 1.03,
    pitch: 0.87,
    persona: "gianpiero",
  };
  private cars: Car[] = [];
  private playerIdx = 5;
  private gpLaps = 20;
  private simpleLaps = 3;
  private aiDifficulty: AiDifficulty = "medium";
  private f1AiBridge = new F1LiveAiBridge();
  private teammateTow = false;
  private lastTelemetrySyncMs = 0;
  private lowFpsAccumSecs = 0;
  private radarPointsCache: Array<[number, number]> = [];
  private radarDrsCache: Array<[number, number]> = [];
  private radarBounds = { minX: -100, maxX: 100, minZ: -100, maxZ: 100 };
  private lastTeamOrderSlot: number | null = null;
  private lastTeamOrderMs = 0;
  private _pushMpRoomSettings?: () => void;
  private _syncMpGathering?: () => void;

  public readonly uiActions: GameUiActions = {
    setF1Difficulty: (id) => {
      if (this.mpActiveRoom) {
        const me = (this.mpUser ?? "Driver").trim().toLowerCase();
        if (!this.mpIsHost && this.mpActiveRoom.host.toLowerCase() !== me) return;
      }
      this.applyF1Difficulty(id);
      if (this.phase.kind === "title") this.spawnGrid(null, false);
      this._syncMpGathering?.();
      this._pushMpRoomSettings?.();
      this.autoSave();
    },
    startCareerRound: () => {
      this.startCareerRound();
    },
    discardWeekendResume: () => {
      this.discardAllWeekendResumeState();
      this.renderCareerHq();
    },
    returnToMainMenu: () => this.returnToMenu(),
    setCareerWeather: (w) => {
      this.weatherMode = w;
      this.rollWeatherIfRandom();
      this.saveActiveCareerProfile();
      this.renderCareerHq();
    },
    setCareerLaps: (n) => {
      const clamped = Math.max(1, Math.min(this.getMaxLapsFor305km(), Math.round(n)));
      this.raceRules.customLaps = clamped;
      this.gpLaps = clamped;
      this.saveActiveCareerProfile();
      this.renderCareerHq();
    },
    buyUpgrade: (key, rush) => {
      const partKey = key as RdPartKey;
      const costs: Record<string, { title: string; cost: number }> = {
        frontWing: { title: "Front Wing Aero", cost: 2.2 },
        rearWing: { title: "Rear Wing & Diffuser", cost: 2.3 },
        floor: { title: "Venturi Floor", cost: 2.8 },
        ice: { title: "ICE Power Unit", cost: 2.8 },
        ersBattery: { title: "MGU-K / ERS Pack", cost: 2.4 },
        chassis: { title: "Chassis Tub", cost: 2.6 },
        cooling: { title: "Brake & Tyre Cooling", cost: 1.9 },
        pitCrew: { title: "Pit Crew & Guns", cost: 1.8 },
      };
      const meta = costs[key];
      if (!meta) return;
      const lv = this.careerUpgrades[partKey] ?? 0;
      if (lv >= 4 || this.careerPendingUpgrades.some((p) => p.partKey === partKey)) return;
      const stdCost = Number((meta.cost * (1 + lv * 0.18)).toFixed(1));
      const finalCost = rush ? Number((stdCost * 1.35).toFixed(1)) : stdCost;
      if (!this.unlimitedMoney && this.careerBudget < finalCost) return;
      this.careerBudget = this.unlimitedMoney ? 999999 : this.careerBudget - finalCost;
      this.careerFailedUpgrades.delete(partKey);
      this.careerPendingUpgrades.push({
        id: `rd-${Date.now()}-${partKey}`,
        partKey,
        title: meta.title,
        targetLevel: lv + 1,
        arrivesAtRound: this.careerRound + (rush ? 1 : 2),
        rushed: rush,
        successChance: rush ? 0.62 : 0.95,
        cost: finalCost,
      });
      this.saveActiveCareerProfile();
      this.renderCareerHq();
    },
    selectEngine: (id) => {
      const puId = id as EngineSupplierId;
      if (!(puId in ENGINE_SUPPLIERS)) return;
      const pu = ENGINE_SUPPLIERS[puId];
      const cost = this.careerRound === 0 ? 0 : 2.0;
      if (!this.unlimitedMoney && this.careerBudget < cost) return;
      if (this.careerUpgrades.engineSupplier === puId) return;
      this.careerBudget = this.unlimitedMoney ? 999999 : this.careerBudget - cost;
      this.careerUpgrades.engineSupplier = puId;
      this.careerRdLog.unshift(`OK [R${this.careerRound + 1}] Fitted ${pu.name} power unit.`);
      this.saveActiveCareerProfile();
      this.renderCareerHq();
    },
    selectPuCar: (carIdx) => {
      this.careerDuo.team.car = carIdx;
      this.saveActiveCareerProfile();
      this.renderCareerHq();
    },
    fitPuUnit: (partIdx, unitIdx) => {
      const p = this.careerDuo.team.pu[this.careerDuo.team.car]?.[partIdx];
      if (!p || unitIdx < 0 || unitIdx >= p.wear.length) return;
      p.fit = unitIdx;
      this.saveActiveCareerProfile();
      this.renderCareerHq();
    },
    addPuUnit: (partIdx) => {
      const t = this.careerDuo.team;
      const p = t.pu[t.car]?.[partIdx];
      const partMeta = PARTS[partIdx];
      if (!p || !partMeta) return;
      if (p.wear.length >= partMeta[1]) t.penalty[t.car] += 10;
      p.fit = p.wear.push(0) - 1;
      this.saveActiveCareerProfile();
      this.renderCareerHq();
    },
    renewTeammate: () => {
      const t = this.careerDuo.team;
      if (t.left > 2 || (!this.unlimitedMoney && this.careerBudget < 0.5)) return;
      t.left = 8;
      t.morale = Math.min(100, t.morale + 8);
      this.careerBudget = this.unlimitedMoney ? 999999 : this.careerBudget - 0.5;
      this.saveActiveCareerProfile();
      this.renderCareerHq();
    },
    signAgent: (name) => {
      if (!this.unlimitedMoney && this.careerBudget < 1.5) return;
      const d = this.careerDuo;
      d.roster[this.selectedCarId] = name;
      d.team.left = 8;
      d.team.morale = 60;
      d.matePts = d.ahead = d.behind = d.mate = 0;
      this.careerBudget = this.unlimitedMoney ? 999999 : this.careerBudget - 1.5;
      applyRoster(d.roster, this.selectedCarId);
      this.saveActiveCareerProfile();
      this.renderCareerHq();
    },
    signSponsor: (id) => {
      const offer = OFFERS.find((o) => o.id === id);
      if (!offer || this.careerDuo.deals.includes(offer.id)) return;
      this.careerDuo.deals.push(offer.id);
      this.careerBudget += offer.signing;
      this.saveActiveCareerProfile();
      this.renderCareerHq();
    },
    setCareerType: (mode: CareerModeKey) => {
      this.gameMode = mode;
      this.raceRules.marioMode = mode === "mario_kart";
      if (mode === "mario_kart") {
        this.raceRules.flagsEnabled = false;
        this.raceRules.safetyCar = false;
      }
      this.renderCareerHq();
      this.syncRaceRulesUI();
      this.syncSelectorHighlights();
      this.rebuildMarioKartProps();
    },
    toggleRule: (rule: CareerRuleKey) => {
      this.raceRules[rule] = !this.raceRules[rule];
      this.syncRaceRulesUI();
      this.renderCareerHq();
      this.autoSave();
    },
    setCalendarPreset: (count) => {
      this.setCalendarPreset(count);
      this.renderCareerHq();
    },
    toggleCalendarTrack: (trackId) => {
      this.toggleCalendarTrack(trackId as TrackId);
      this.renderCareerHq();
    },
    toggleRacingSeries: () => {
      this.racingSeriesEnabled = !this.racingSeriesEnabled;
      this.renderCareerHq();
      this.autoSave();
    },
    sendTeamOrder: (slot) => this.issueTeamOrder(slot),
    setFuelMix: (mix: FuelMixMode) => {
      this.playerSetup.fuelMix = mix;
      const p = this.cars[this.playerIdx];
      if (p) p.setup = { ...p.setup, fuelMix: mix };
      this.syncSetupUI();
    },
    setErsLevel: (lvl: ErsDeployLevel) => {
      this.playerSetup.ersLevel = lvl;
      const p = this.cars[this.playerIdx];
      if (p) p.setup = { ...p.setup, ersLevel: lvl };
      this.syncSetupUI();
    },
    commandTeammatePit: (tire) => {
      const tm = this.aiTeammate();
      if (!tm) return;
      tm.pitRequested = true;
      tm.nextTireCompound = tire;
      this.announceRadio(`Teammate: box this lap for ${tire.toUpperCase()}.`);
    },
    finishFromPitWall: () => {
      if (this.phase.kind === "active") this.finishCurrentSession();
    },
    resolveDilemma: (choice) => {
      const res = resolvePaddockDilemma(this.careerDynamics, choice, this.careerRound);
      if (!res.note) return;
      this.careerBudget = this.unlimitedMoney ? 999999 : Math.max(0, this.careerBudget + res.budgetDelta);
      this.careerDuo.team.morale = Math.max(0, Math.min(100, this.careerDuo.team.morale + res.moraleDelta));
      this.careerRdLog.unshift(`[R${this.careerRound + 1}] ${res.note}`);
      if (this.careerRdLog.length > 6) this.careerRdLog = this.careerRdLog.slice(0, 6);
      this.saveActiveCareerProfile();
      this.renderCareerHq();
    },
    jumpToPuPool: (carIdx) => {
      this.careerDuo.team.car = carIdx;
      useCareerStore.getState().setTab("car");
      this.renderCareerHq();
    },
    setGraphicsQuality: (q) => {
      if (this.engine) {
        this.engine.setGraphicsQuality(q);
        setLowMemoryLodMode(q === "low" || this.engine.isMobileDevice);
        this.sound.setLightweightMode(q === "low" || this.engine.isMobileDevice);
      }
      useTelemetryStore.getState().syncTelemetry({ graphicsQuality: q, lowFpsPrompt: false });
      this.syncPauseUI();
    },
    setVehicleQuality: (mode) => {
      this.applyVehicleQuality(mode);
      this.syncPauseUI();
    },
    setFrameCapMode: (mode) => {
      if (this.engine) {
        this.engine.setFrameCapMode(mode);
      }
      useTelemetryStore.getState().setFrameCapMode(mode);
    },
    setDamageMode: (mode) => {
      setDamageMode(mode);
      this.syncDamageModeButtons();
    },
    resumeSession: () => {
      this.paused = false;
      this.sound.resumeAudio();
      this.syncPauseUI();
      this.updateOverlays();
    },
    restartSession: () => {
      this.paused = false;
      this.sound.stopAll();
      this.sound.resumeAudio();
      this.restartCurrentSession();
    },
    cycleCamera: () => {
      this.cameraRig.cycleMode();
      this.syncPauseUI();
    },
    setCameraMode: (mode) => {
      this.cameraRig.setMode(mode as never);
      this.syncPauseUI();
    },
    setFov: (fov) => {
      if (this.engine) {
        this.engine.camera.fov = Math.max(48, Math.min(88, fov));
        this.engine.camera.updateProjectionMatrix();
      }
      this.syncPauseUI();
    },
    toggleAudioMute: () => {
      this.sound.setMuted(!this.sound.muted);
      this.syncPauseUI();
      this.autoSave();
    },
    toggleRadioVoice: () => {
      this.radioVoice.enabled = !this.radioVoice.enabled;
      this.syncPauseUI();
    },
    toggleRacingLine: () => {
      this.racingLineVisible = !this.racingLineVisible;
      if (this.racingLineMesh) this.racingLineMesh.visible = this.racingLineVisible;
      this.syncPauseUI();
      this.autoSave();
    },
    setF1EngineSound: (mode) => {
      this.sound.setF1EngineMode(mode);
      this.applyAuthenticEngineSound();
      this.syncPauseUI();
    },
    toggleKeyHints: () => {
      this.showKeyHints = !this.showKeyHints;
      document.body.classList.toggle("hide-key-hints", !this.showKeyHints);
      try {
        localStorage.setItem("f1_show_key_hints", String(this.showKeyHints));
      } catch {
        // Ignore storage errors
      }
      this.syncPauseUI();
    },
    adjustBrakeBias: (delta) => {
      const p = this.cars[this.playerIdx];
      const nextBias = Math.max(52, Math.min(62, Math.round(this.playerSetup.brakeBias + delta)));
      this.playerSetup.brakeBias = nextBias;
      if (p) p.setup.brakeBias = nextBias;
      this.syncSetupUI();
    },
    adjustFrontWing: (delta) => {
      const cur = this.pitWingTarget ?? this.playerSetup.downforce;
      this.setPitWing(Math.max(0, Math.min(10, cur + delta)));
    },
    toggleAutoRepairWing: () => {
      this.repairWingMode = this.repairWingMode === "No" ? "Auto" : "No";
      this.cars[this.playerIdx]?.requestPitRepair(this.repairWingMode);
      if (this.pwRepValEl) this.pwRepValEl.textContent = this.repairWingMode;
    },
    setNextPitTire: (tire) => {
      this.nextPitTire = tire;
      this.playerChosePitTire = true;
      const p = this.cars[this.playerIdx];
      if (p) p.nextTireCompound = tire;
    },
    requestBox: () => {
      const p = this.cars[this.playerIdx];
      if (!p) return;
      p.pitRequested = !p.pitRequested;
      if (p.pitRequested) {
        p.nextTireCompound = this.nextPitTire;
        this.announceRadio(`Box this lap confirmed. Fitting ${this.nextPitTire.toUpperCase()}.`);
      } else {
        this.announceRadio("Box cancelled. Stay out.");
      }
    },
    proceedNextSession: () => {
      if (this.mpActiveRoom && !this.mpIsHost) return;
      if (this.phase.kind === "finished") this.advanceToNextSession();
    },
    cycleMfdTab: () => {
      const order: MfdTab[] = ["tyres", "weather", "pit", "car", "radio"];
      const next = order[(order.indexOf(this.cockpitTab as MfdTab) + 1) % order.length];
      this.cockpitTab = next;
      useTelemetryStore.getState().setMfdTab(next);
    },
    setMfdTab: (tab) => {
      this.cockpitTab = tab;
      useTelemetryStore.getState().setMfdTab(tab);
    },
    setTeammateFuelMix: (mix) => {
      const tm = this.aiTeammate();
      if (!tm) return;
      tm.setup = { ...tm.setup, fuelMix: mix };
      this.announceRadio(`Teammate fuel mode set to ${mix.toUpperCase()}.`);
    },
    setTeammateErsLevel: (lvl) => {
      const tm = this.aiTeammate();
      if (!tm) return;
      tm.setup = { ...tm.setup, ersLevel: lvl };
      this.announceRadio(`Teammate ERS mode set to ${lvl === 1 ? "HARVEST" : lvl === 2 ? "MEDIUM" : "OVERTAKE"}.`);
    },
    toggleRadioMenu: () => this.toggleRadioMenu(),
    executeRadioCommand: (cmd) => this.executeRadioCommand(cmd),
    startVoiceRadio: () => this.startVoiceRadio(),
    stopVoiceRadio: () => this.stopVoiceRadio(),
    sendTypedRadioMessage: (text) => {
      void this.queryAiRaceEngineer(text);
    },
    setVirtualInput: (code, down) => {
      this.engine?.input.setVirtualHeld(code, down);
    },
    triggerVirtualPress: (code) => {
      this.engine?.input.triggerVirtualPress(code);
    },
    setAnalogSteer: (value) => {
      this.engine?.input.setAnalogSteer(value);
    },
    togglePause: () => {
      if (this.paused) {
        this.paused = false;
        this.sound.resumeAudio();
      } else {
        this.paused = true;
        this.cancelActiveRadio();
        this.sound.pauseAudio();
      }
      this.syncPauseUI();
      this.updateOverlays();
    },
    toggleFullscreen: () => {
      if (typeof document === "undefined") return;
      if (document.fullscreenElement) {
        void document.exitFullscreen?.();
      } else {
        void document.documentElement.requestFullscreen?.();
      }
    },
    useMkItem: () => this.useMarioKartItem(this.playerIdx),
    swapMkSlots: () => this.swapMarioKartSlots(this.playerIdx),
    fuseMkSlots: () => this.fuseMarioKartSlots(this.playerIdx),
  };
  private raceRules: {
    customLaps: number | null;
    mandatoryPit: boolean;
    safetyCar: boolean;
    flagsEnabled: boolean;
    marioMode: boolean;
  } = {
    customLaps: null,
    mandatoryPit: true,
    safetyCar: true,
    flagsEnabled: true,
    marioMode: false,
  };
  private pendingSavedGame: ReturnType<typeof SaveManager.load> = null;
  private mmResumeBanner = document.getElementById("mm-resume-banner");
  private mmResumeSummary = document.getElementById("mm-resume-summary");
  private racingCoins = 0;
  private simpleUpgrades: TeamUpgrades = defaultTeamUpgrades();
  private lastCoinsEarned = 0;
  private creatorProject: CreatorProject = defaultCreatorProject();
  private creatorActiveTab = "car";
  private totalLaps = 20;
  private engineerTimer = 0;
  private missedMandatoryPit = false;
  private phase: RacePhase = { kind: "title" };
  private raceTime = 0;
  private sessionTimeLeft = 0;
  private sessionTimeScale: 1 | 2 | 5 | 10 | 30 = 1;
  private elTimeSpeed = document.getElementById("hud-time-speed");
  private garageCarHidden = false;
  private garageLook = 0;
  private garageLookX = 0;
  private garageLookY = 0;
  private garageKeyLight: THREE.PointLight | null = null;
  private showcaseAngle = 0.65;
  private engine: Engine3D | null = null;

  // Customizable Weekend State
  private formationLapEnabled = true;
  private formationLapProgress = 0;
  // RulebookConfig state (NASCAR Overtime/Lucky Dog, GT/Endurance FCY, Rally Co-Driver/Jump-start)
  private overtimeAttempts = 0;
  private overtimeActive = false;
  private luckyDogAwardedThisCaution = false;
  private doubleYellowWarnCooldown = 0;
  private spotterCooldown = 0;
  private lastSpotterCall: string | null = null;
  private paceNoteCooldown = 0;
  private lastPaceNote: string | null = null;
  private rallyJumpStartChecked = false;
  private fcyLimiterActive = false;
  private activeSlowZoneSector: number | null = null;
  private get activeRulebook(): RulebookConfig {
    return rulebookForVehicleClass(this.vehicleClass);
  }
  private syncRulebookBadge(): void {
    const rb = this.activeRulebook;
    const titleEl = document.getElementById("mm-rulebook-title");
    const sumEl = document.getElementById("mm-rulebook-summary");
    if (titleEl) titleEl.textContent = rb.label;
    if (sumEl) sumEl.textContent = rb.summary;
  }
  private practiceCount: 0 | 1 | 2 | 3 = 1;
  private practiceDurationMins = 3;
  private qualiCount: 0 | 1 | 2 | 3 = 1;
  private qualiDurationMins = 3;
  private enabledSessions: Record<SessionType, boolean> = {
    practice: true,
    sprint_quali: true,
    sprint_race: true,
    quali: true,
    quali_q1: false,
    quali_q2: false,
    quali_q3: false,
    gp_race: true,
  };
  private weekendQueue: SessionType[] = [...SESSION_ORDER];
  private sessionIdx = 0;
  private sprintGridOrder: CarModelId[] | null = null;
  private gpGridOrder: CarModelId[] | null = null;
  private sprintGridEntries: GridEntry[] | null = null;
  private gpGridEntries: GridEntry[] | null = null;
  private qNextEntries: GridEntry[] | null = null;
  private q1Eliminated: GridEntry[] = [];
  private q2Eliminated: GridEntry[] = [];
  private lastGridOrderForFormation: GridEntry[] | null = null;
  private weekendPoints = new Map<CarModelId, number>();
  private pointsAwardedThisSession = false;

  private mkBoxes: Array<{
    mesh: THREE.Mesh;
    x: number;
    z: number;
    respawn: number;
    category: PowerupCategory;
    phase: number;
  }> = [];
  private mkBoostPads: Array<{ mesh: THREE.Mesh; x: number; z: number }> = [];
  private mkHazards: Array<{
    kind: "tyre_bomb" | "aero_missile" | "shockwave";
    mesh: THREE.Mesh;
    x: number;
    z: number;
    vx: number;
    vz: number;
    ownerIdx: number;
    targetIdx: number;
    life: number;
  }> = [];
  private elMkItem = document.getElementById("hud-mk-item")!;
  private elMkSlot2 = document.getElementById("hud-mk-slot2")!;
  private elMkActive = document.getElementById("hud-mk-active")!;
  private elMkWarn = document.getElementById("hud-mk-warn")!;
  private elSession = document.getElementById("hud-session")!;
  private elCareerBadge = document.getElementById("hud-career-badge")!;
  private elWeatherBadge = document.getElementById("hud-weather-badge")!;
  private elFlag = document.getElementById("hud-flag")!;
  private elScBanner = document.getElementById("hud-sc-banner")!;
  private elScText = document.getElementById("hud-sc-text")!;
  private elScTimer = document.getElementById("hud-sc-timer")!;
  private elTrackName = document.getElementById("hud-track-name")!;
  private elCarName = document.getElementById("hud-car-name")!;
  private elPos = document.getElementById("hud-pos")!;
  private elLapLabel = document.getElementById("hud-lap-label")!;
  private elLap = document.getElementById("hud-lap")!;
  private elLapTime = document.getElementById("hud-lap-time")!;
  private elBestLap = document.getElementById("hud-best-lap")!;
  private elS1 = document.getElementById("hud-s1")!;
  private elS2 = document.getElementById("hud-s2")!;
  private elS3 = document.getElementById("hud-s3")!;
  private elPenalty = document.getElementById("hud-penalty")!;
  private elClockLabel = document.getElementById("hud-clock-label")!;
  private elRaceTime = document.getElementById("hud-race-time")!;
  private elSpeed = document.getElementById("hud-speed")!;
  private elGear = document.getElementById("hud-gear")!;
  private elRpmFill = document.getElementById("hud-rpm-fill")!;
  private elErsFill = document.getElementById("hud-ers-fill")!;
  private elBcastPod = document.getElementById("broadcast-telemetry-pod");
  private elBcastSpeed = document.getElementById("bcast-speed");
  private elBcastGear = document.getElementById("bcast-gear");
  private elBcastErsFill = document.getElementById("bcast-ers-fill");
  private elBcastErsPct = document.getElementById("bcast-ers-pct");
  private elBcastErsMode = document.getElementById("bcast-ers-mode");
  private elBcastDrs = document.getElementById("bcast-drs");
  private elBcastThr = document.getElementById("bcast-thr-fill");
  private elBcastBrk = document.getElementById("bcast-brk-fill");
  private elBcastLeds = Array.from(document.querySelectorAll("#bcast-rpm-leds span"));
  private elErsPct = document.getElementById("hud-ers-pct")!;
  private elErsLevel = document.getElementById("hud-ers-level")!;
  private elDrs = document.getElementById("hud-drs")!;
  private elSlipstream = document.getElementById("hud-slipstream")!;
  private elBoost = document.getElementById("hud-boost")!;
  private lastBoostHeld = false;
  private elCameraBadge = document.getElementById("hud-camera-badge")!;
  private elDamageBadge = document.getElementById("hud-damage-badge")!;
  private elTempBadge = document.getElementById("hud-temp-badge")!;
  private elAutosave = document.getElementById("hud-autosave")!;
  private elTireBadge = document.getElementById("hud-tire-badge")!;
  private elTireWear = document.getElementById("hud-tire-wear")!;
  private elTirePush = document.getElementById("hud-tire-push")!;
  private elNextTire = document.getElementById("hud-next-tire")!;
  private elTireDegPod = document.getElementById("tire-deg-pod")!;
  private elTdCompound = document.getElementById("td-compound-tag")!;
  private elSwPod = document.getElementById("strategy-weather-pod")!;
  private elSwWeatherPill = document.getElementById("sw-weather-pill")!;
  private elSwSurfaceNote = document.getElementById("sw-surface-note")!;
  private elSwForecast = document.getElementById("sw-forecast")!;
  private elSwLongDot = document.getElementById("sw-long-dot")!;
  private elSwLongVal = document.getElementById("sw-long-val")!;
  private elSwFastDot = document.getElementById("sw-fast-dot")!;
  private elSwFastVal = document.getElementById("sw-fast-val")!;
  private elSwBestNow = document.getElementById("sw-best-now")!;
  private elSwTrackTemp = document.getElementById("sw-track-temp")!;
  private elSwTyrePsi = document.getElementById("sw-tyre-psi")!;
  private elSwFuelPct = document.getElementById("sw-fuel-pct")!;
  private elTdThrFill = document.getElementById("td-thr-fill")!;
  private elTdBrkFill = document.getElementById("td-brk-fill")!;
  private elTdGforce = document.getElementById("td-gforce")!;
  private elTdWheels = {
    fl: {
      box: document.getElementById("td-fl")!,
      val: document.getElementById("td-fl-val")!,
      temp: document.getElementById("td-fl-temp")!,
      fill: document.getElementById("td-fl-fill")!,
    },
    fr: {
      box: document.getElementById("td-fr")!,
      val: document.getElementById("td-fr-val")!,
      temp: document.getElementById("td-fr-temp")!,
      fill: document.getElementById("td-fr-fill")!,
    },
    rl: {
      box: document.getElementById("td-rl")!,
      val: document.getElementById("td-rl-val")!,
      temp: document.getElementById("td-rl-temp")!,
      fill: document.getElementById("td-rl-fill")!,
    },
    rr: {
      box: document.getElementById("td-rr")!,
      val: document.getElementById("td-rr-val")!,
      temp: document.getElementById("td-rr-temp")!,
      fill: document.getElementById("td-rr-fill")!,
    },
  };
  private elPitReq = document.getElementById("hud-pit-req")!;
  private elBoxPill = document.getElementById("hud-box-pill")!;
  private elSurface = document.getElementById("hud-surface")!;
  private elSkipHint = document.getElementById("hud-skip-hint")!;
  private engineerRadio = document.getElementById("engineer-radio")!;
  private engineerMsg = document.getElementById("engineer-msg")!;
  private gpLapsSlider = document.getElementById("gp-laps-slider") as HTMLInputElement;
  private gpLapsVal = document.getElementById("gp-laps-val")!;
  private mfdPanel = document.getElementById("mfd-panel")!;
  private mfdWarnings = document.getElementById("mfd-warnings")!;

  private overlayTitle = document.getElementById("overlay-title")!;
  private overlayGarage = document.getElementById("overlay-garage")!;
  private garageTitle = document.getElementById("garage-title")!;
  private garageSubtitle = document.getElementById("garage-subtitle")!;
  private garageStrategy = document.getElementById("garage-strategy")!;
  private racerSlotRow = document.getElementById("racer-slot-row")!;
  private btnRacer1 = document.getElementById("btn-racer-1")!;
  private btnRacer2 = document.getElementById("btn-racer-2")!;
  private strategyBanner = document.getElementById("strategy-banner")!;
  private strategyText = document.getElementById("strategy-text")!;
  private setupDfInput = document.getElementById("setup-df") as HTMLInputElement;
  private setupDfVal = document.getElementById("setup-df-val")!;
  private setupBbInput = document.getElementById("setup-bb") as HTMLInputElement;
  private setupBbVal = document.getElementById("setup-bb-val")!;
  private garageTireBtns = document.getElementById("garage-tire-btns")!;
  private overlayLights = document.getElementById("overlay-lights")!;
  private overlayPit = document.getElementById("overlay-pit")!;
  private overlayRedFlag = document.getElementById("overlay-redflag")!;
  private overlayGridBriefing = document.getElementById("overlay-grid-briefing")!;
  private gbCircuitTitle = document.getElementById("gb-circuit-title")!;
  private gbTimerEl = document.getElementById("gb-timer")!;
  private gbTrackInfo = document.getElementById("gb-track-info")!;
  private gbWeatherInfo = document.getElementById("gb-weather-info")!;
  private gbPitStrategy = document.getElementById("gb-pit-strategy")!;
  private gbTvEnv = document.getElementById("gb-tv-env");
  private gbGridRows = document.getElementById("gb-grid-rows");
  private briefingCamMode: "orbit" | "pitwall" | "heli" = "orbit";
  private drivingStyle: "conserve" | "balanced" | "attack" = "balanced";
  private briefingTire: TireCompound = "soft";
  private formationTime = 0;
  private formationGridding = false;
  private formationGridLockTimer = 0;
  private rfStatusText = document.getElementById("rf-status-text")!;
  private rfStep4 = document.getElementById("rf-step-4")!;
  private rfStep5 = document.getElementById("rf-step-5")!;
  private rfStep6 = document.getElementById("rf-step-6")!;
  /** front-wing level queued for the next stop (null = keep the current setup) */
  private pitWingTarget: number | null = null;
  private playerChosePitTire = false;
  private readonly pitHud = new PitStopHud(this.overlayPit, {
    onCompound: (c) => this.setPitCompound(c),
    onWing: (v) => this.setPitWing(v),
    onRepair: (m) => {
      this.repairWingMode = m;
      this.cars[this.playerIdx]?.requestPitRepair(m);
    },
  });
  private overlayFinish = document.getElementById("overlay-finish")!;
  private finishTitle = document.getElementById("finish-title")!;
  private finishSubtitle = document.getElementById("finish-subtitle")!;
  private finishColTime = document.getElementById("finish-col-time")!;
  private finishRows = document.getElementById("finish-rows")!;
  private btnNextSession = document.getElementById("btn-next-session")!;
  private sessionTogglesEl = document.getElementById("session-toggles")!;
  private trackSelectorSection = document.getElementById("track-selector-section")!;
  private careerSeasonNote = document.getElementById("career-season-note")!;
  private overlayCareer = document.getElementById("overlay-career")!;
  private careerHqTitle = document.getElementById("career-hq-title")!;
  private careerBudgetPill = document.getElementById("career-budget-pill")!;
  private careerNextTrack = document.getElementById("career-next-track")!;
  private careerUpgradesEl = document.getElementById("career-upgrades")!;
  private careerStandingsRows = document.getElementById("career-standings-rows")!;
  private btnCareerStart = document.getElementById("btn-career-start")!;
  private tireGridEl = document.getElementById("tire-grid");
  private weatherGridEl = document.getElementById("weather-grid")!;
  private carGridEl = document.getElementById("car-grid")!;
  private trackGridEl = document.getElementById("track-grid")!;
  private simpleCoinsPanel = document.getElementById("simple-coins-panel")!;
  private simpleCoinsPill = document.getElementById("simple-coins-pill")!;
  private simpleLapsSlider = document.getElementById("simple-laps-slider") as HTMLInputElement;
  private simpleLapsVal = document.getElementById("simple-laps-val")!;
  private simpleUpgradesEl = document.getElementById("simple-upgrades")!;
  private weekendSessionsSection = document.getElementById("weekend-sessions-section")!;
  private gpLapsRow = document.getElementById("gp-laps-row")!;
  private overlayCreator = document.getElementById("overlay-creator")!;
  private overlayPause = document.getElementById("overlay-pause")!;
  private overlayLeaderboards = document.getElementById("overlay-leaderboards")!;
  private overlayMultiplayer = document.getElementById("overlay-multiplayer")!;
  private overlayProfiles = document.getElementById("overlay-profiles")!;
  private profileSlotsList = document.getElementById("profile-slots-list")!;
  private leaderboardsRows = document.getElementById("leaderboards-rows")!;
  private pauseFovInput = document.getElementById("pause-fov") as HTMLInputElement;
  private pauseFovVal = document.getElementById("pause-fov-val")!;
  private pauseSensInput = document.getElementById("pause-sens") as HTMLInputElement;
  private pauseSensVal = document.getElementById("pause-sens-val")!;
  private pauseBtnHud = document.getElementById("pause-btn-hud")!;
  private pauseBtnAudio = document.getElementById("pause-btn-audio")!;
  private pauseBtnLine = document.getElementById("pause-btn-line")!;
  private hudTopEl = document.getElementById("hud-top")!;
  private hudBottomEl = document.getElementById("hud-bottom")!;
  private creatorCanvas = document.getElementById("creator-track-canvas") as HTMLCanvasElement;
  private creatorCtx = this.creatorCanvas.getContext("2d")!;
  private crJsonBox = document.getElementById("cr-json-box") as HTMLTextAreaElement;
  private lightEls = [1, 2, 3, 4, 5].map((i) => document.getElementById(`light-${i}`)!);
  private minimapCanvas = document.getElementById("minimap") as HTMLCanvasElement;
  private minimapCtx = this.minimapCanvas.getContext("2d")!;

  constructor() {
    if (this.lapRecorder) mountRecorderPanel(this.lapRecorder);
    if (typeof window !== "undefined") {
      (window as unknown as Record<string, unknown>).__f1Debug = {
        getState: () => {
          const p = this.cars[this.playerIdx];
          return {
            phase: this.phase.kind,
            formationProgress: this.formationLapProgress,
            formationGridding: this.formationGridding,
            formationGridLockTimer: this.formationGridLockTimer,
            carCount: this.cars.length,
            playerIdx: this.playerIdx,
            player: p
              ? {
                  x: p.x,
                  z: p.z,
                  yaw: p.yaw,
                  speedKmh: p.displayKmh(),
                  tireWear: p.tireWear,
                  tireWearCorners: { ...p.tireWearCorners },
                  tyrePunctures: { ...p.damageState.tyrePunctures },
                }
              : null,
            aiSummary: this.cars
              .filter((c) => !c.isPlayer)
              .map((c, idx) => ({
                idx,
                x: Number(c.x.toFixed(1)),
                z: Number(c.z.toFixed(1)),
                yaw: Number(c.yaw.toFixed(3)),
                speed: Number(c.speed.toFixed(1)),
              })),
          };
        },
        puncture: (corner: "FL" | "FR" | "RL" | "RR", state: "deflated" | "shredded" = "shredded") => {
          const p = this.cars[this.playerIdx];
          if (!p) return false;
          const ok = p.setTyrePunctured(corner, state);
          if (ok && p.justPuncturedCorner) {
            const cName =
              p.justPuncturedCorner === "FL"
                ? "Front-Left"
                : p.justPuncturedCorner === "FR"
                  ? "Front-Right"
                  : p.justPuncturedCorner === "RL"
                    ? "Rear-Left"
                    : "Rear-Right";
            p.justPuncturedCorner = null;
            this.announceRadio(`${cName} puncture! Box this lap!`);
          }
          return ok;
        },
        fitFreshTyres: () => {
          const p = this.cars[this.playerIdx];
          if (!p) return false;
          p.damageState.clearAllPunctures();
          p.justPuncturedCorner = null;
          p.tireWear = 100;
          p.tireWearCorners = { fl: 100, fr: 100, rl: 100, rr: 100 };
          p.tireTemps = { fl: 82, fr: 82, rl: 82, rr: 82 };
          p.tireTemp = 82;
          p.syncTransform();
          this.announceRadio("Fresh tyres fitted. All four corners clear — push now!");
          return true;
        },
        setFormationProgress: (prog: number) => {
          this.formationLapProgress = Math.max(0, Math.min(1, prog));
        },
      };
    }
    this.buildLobbySelectors();
    this.buildSimpleCoinsControls();
    this.buildCreatorControls();
    this.buildPauseAndLeaderboardControls();
    this.buildGarageAndPitControls();
    this.buildMfdControls();
    document.getElementById("btn-start")?.addEventListener("click", () => {
      this.sound.unlock();
      if (this.phase.kind === "title") {
        this.launchSelectedMode();
      }
    });
    this.btnRacer1.addEventListener("click", () => {
      this.selectedRacerSlot = 1;
      this.syncSelectorHighlights();
      this.spawnGrid(null, false);
      this.autoSave();
    });
    this.btnRacer2.addEventListener("click", () => {
      this.selectedRacerSlot = 2;
      this.syncSelectorHighlights();
      this.spawnGrid(null, false);
      this.autoSave();
    });
    this.btnCareerStart.addEventListener("click", () => {
      this.sound.unlock();
      if (this.phase.kind === "career_hq") {
        this.startCareerRound();
      }
    });
    document.getElementById("btn-career-menu")?.addEventListener("click", () => {
      this.returnToMenu();
    });
    document.getElementById("btn-engineer")?.addEventListener("click", () => {
      this.sound.unlock();
      this.startEngineerVoiceListen();
    });
    document.querySelectorAll<HTMLElement>("[data-eng-persona]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const persona = (btn.dataset.engPersona === "bonnington" ? "bonnington" : "gianpiero") as EngineerPersona;
        this.setEngineerPersona(persona);
      });
    });
    const micBtn = document.getElementById("engineer-mic-btn");
    micBtn?.addEventListener("click", () => {
      this.sound.unlock();
      this.startEngineerVoiceListen();
    });
    document.getElementById("engineer-test-voice-btn")?.addEventListener("click", () => {
      this.sound.unlock();
      this.sound.setMuted(false);
      this.radioVoice.enabled = true;
      const line =
        this.engineerPersona === "bonnington"
          ? "Radio check mate, this is Bono. Loud and clear — say box box to pit."
          : "Radio check, Gianpiero here. Audio is live. Press E to speak.";
      this.announceRadio(line);
    });
    const cacheBtn = document.getElementById("engineer-cache-btn") as HTMLButtonElement | null;
    if (cacheBtn) {
      void this.localSpeech.isCachedInBrowser().then((cached) => {
        if (cached) {
          cacheBtn.textContent = "✓ Voice Cached";
          cacheBtn.classList.add("active");
          cacheBtn.classList.remove("secondary");
        }
      });
      cacheBtn.addEventListener("click", () => {
        const heardEl = document.getElementById("engineer-heard");
        cacheBtn.disabled = true;
        cacheBtn.textContent = "Caching...";
        void this.localSpeech
          .preload((msg, pct) => {
            if (heardEl) heardEl.textContent = msg;
            if (typeof pct === "number" && pct < 100) {
              cacheBtn.textContent = `Caching ${pct}%`;
            }
          })
          .then(() => {
            this.preferOfflineSpeech = true;
            cacheBtn.textContent = "✓ Voice Cached";
            cacheBtn.classList.add("active");
            cacheBtn.classList.remove("secondary");
            cacheBtn.disabled = false;
          })
          .catch((err) => {
            cacheBtn.textContent = "⬇ Retry Cache";
            cacheBtn.disabled = false;
            if (heardEl) {
              heardEl.textContent =
                err instanceof Error ? `Cache failed: ${err.message}` : "Cache download failed";
            }
          });
      });
    }
    this.syncEngineerPersonaUI();

    // F1 Pit Window Strategy MFD Box controls
    const syncPw = () => {
      this.pwDfValEl.textContent = String(this.pitWingTarget ?? this.playerSetup.downforce);
      this.pwRepValEl.textContent = this.repairWingMode;
      this.pwTireValEl.textContent = `${TIRE_SPECS[this.nextPitTire].short} New`;
      const pwDot = document.getElementById("pw-tire-dot");
      if (pwDot) {
        const ns = TIRE_SPECS[this.nextPitTire];
        pwDot.textContent = ns.short;
        pwDot.style.background = ns.cssColor;
        pwDot.style.color = this.nextPitTire === "hard" || this.nextPitTire === "medium" ? "#111" : this.nextPitTire === "inter" ? "#08120c" : "#fff";
      }
      document.querySelectorAll<HTMLElement>("[data-pw-tire]").forEach((chip) => {
        chip.classList.toggle("active", chip.dataset.pwTire === this.nextPitTire);
      });
    };
    const stepWing = (d: number) => this.setPitWing((this.pitWingTarget ?? this.playerSetup.downforce) + d);
    document.getElementById("pw-df-prev")?.addEventListener("click", () => {
      stepWing(-1);
      syncPw();
    });
    document.getElementById("pw-df-next")?.addEventListener("click", () => {
      stepWing(1);
      syncPw();
    });
    const repModes: Array<"Auto" | "Yes" | "No"> = ["Auto", "Yes", "No"];
    const stepRep = (d: number) => {
      const idx = repModes.indexOf(this.repairWingMode);
      this.repairWingMode = repModes[(idx + repModes.length + d) % repModes.length];
      this.cars[this.playerIdx]?.requestPitRepair(this.repairWingMode);
      syncPw();
    };
    document.getElementById("pw-rep-prev")?.addEventListener("click", () => stepRep(-1));
    document.getElementById("pw-rep-next")?.addEventListener("click", () => stepRep(1));
    document.getElementById("pw-tire-prev")?.addEventListener("click", () => {
      this.cyclePitCompound(-1);
      syncPw();
    });
    document.getElementById("pw-tire-next")?.addEventListener("click", () => {
      this.cyclePitCompound(1);
      syncPw();
    });
    document.querySelectorAll<HTMLButtonElement>("[data-pw-tire]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const comp = btn.dataset.pwTire as TireCompound | undefined;
        if (comp) {
          this.setPitCompound(comp);
          syncPw();
        }
      });
    });

    // Live Vehicle Quality Toggle inside Settings (Blender 3D vs Non-Blender procedural — ALL classes)
    let glbRefreshTimer: ReturnType<typeof setTimeout> | null = null;
    onVehicleGlbLoaded(() => {
      if (getVehicleQuality() !== "blender") return;
      if (glbRefreshTimer !== null) return;
      glbRefreshTimer = setTimeout(() => {
        glbRefreshTimer = null;
        if (this.phase.kind === "title") {
          this.spawnGrid(null, false);
        } else {
          for (const c of this.cars) {
            c.rebuildVisual(this.mats);
          }
        }
        this.safetyCar.rebuildVisual();
      }, 60);
    });
    this.syncAllVehicleQualityButtons();
    document.querySelectorAll<HTMLElement>("[data-car-quality]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const next = btn.dataset.carQuality === "normal" ? "normal" : "blender";
        this.applyVehicleQuality(next);
      });
    });

    // Graphics Quality Toggle (Low / Medium / High) inside Settings
    const syncGfxQualBtns = () => {
      const q = this.engine?.graphicsQuality ?? (localStorage.getItem("f1_graphics_quality") || "medium");
      document.querySelectorAll<HTMLElement>("[data-gfx-quality]").forEach((btn) => {
        const active = btn.dataset.gfxQuality === q;
        btn.classList.toggle("active", active);
        btn.classList.toggle("secondary", !active);
      });
    };
    syncGfxQualBtns();
    document.querySelectorAll<HTMLElement>("[data-gfx-quality]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const next = btn.dataset.gfxQuality as "low" | "medium" | "high";
        if (next !== "low" && next !== "medium" && next !== "high") return;
        this.engine?.setGraphicsQuality(next);
        if (this.engine) {
          setLowMemoryLodMode(next === "low" || this.engine.isMobileDevice);
          this.sound.setLightweightMode(next === "low" || this.engine.isMobileDevice);
        }
        syncGfxQualBtns();
      });
    });

    // Populate custom radio voices for Web Speech API
    const voiceSelect = document.getElementById("pause-voice-select") as HTMLSelectElement | null;
    const populateVoices = () => {
      if (!voiceSelect) return;
      const voices = RaceEngineerAI.getAvailableVoices();
      voiceSelect.innerHTML = `<option value="">System Default Voice</option>`;
      for (const v of voices) {
        const opt = document.createElement("option");
        opt.value = v.voiceURI;
        opt.textContent = `${v.name} (${v.lang})`;
        voiceSelect.appendChild(opt);
      }
      voiceSelect.value = this.radioVoice.voiceURI;
    };
    populateVoices();
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.onvoiceschanged = populateVoices;
    }
    voiceSelect?.addEventListener("change", () => {
      this.radioVoice.voiceURI = voiceSelect.value;
    });
    const pitchIn = document.getElementById("pause-voice-pitch") as HTMLInputElement | null;
    const pitchVal = document.getElementById("pause-voice-pitch-val");
    pitchIn?.addEventListener("input", () => {
      this.radioVoice.pitch = Number(pitchIn.value) || 1.0;
      if (pitchVal) pitchVal.textContent = this.radioVoice.pitch.toFixed(2);
    });
    const rateIn = document.getElementById("pause-voice-rate") as HTMLInputElement | null;
    const rateVal = document.getElementById("pause-voice-rate-val");
    rateIn?.addEventListener("input", () => {
      this.radioVoice.rate = Number(rateIn.value) || 1.05;
      if (rateVal) rateVal.textContent = `${this.radioVoice.rate.toFixed(2)}x`;
    });
    const voiceBtn = document.getElementById("pause-btn-voice");
    voiceBtn?.addEventListener("click", () => {
      this.radioVoice.enabled = !this.radioVoice.enabled;
      voiceBtn.textContent = `Radio Voice: ${this.radioVoice.enabled ? "ON" : "OFF"}`;
    });
    this.elErsLevel.addEventListener("click", () => {
      this.cycleErsLevel(1);
    });
    this.elMkItem.addEventListener("click", () => {
      if (this.isMarioModeActive() && this.phase.kind === "active") {
        this.useMarioKartItem(this.playerIdx);
      }
    });
    this.elMkSlot2.addEventListener("click", () => {
      if (this.isMarioModeActive() && this.phase.kind === "active") {
        this.swapMarioKartSlots(this.playerIdx);
      }
    });
    document.getElementById("btn-reset-save")?.addEventListener("click", () => {
      SaveManager.clear();
      localStorage.removeItem(F1Game.PREFS_KEY);
      localStorage.removeItem("f1_graphics_quality");
      localStorage.removeItem("f1_frame_cap");
      localStorage.removeItem("f1_perf_overlay");
      this.engine?.setGraphicsQuality("medium");
      this.engine?.setFrameCapMode("auto");
      useTelemetryStore.getState().syncTelemetry({ graphicsQuality: "medium", frameCapMode: "auto", showPerfOverlay: false });
      this.lapsByMode = {};
      this.raceRules.customLaps = null;
      this.gameMode = "simple_race";
      this.vehicleClass = "f1";
      this.selectedCarId = "rossa";
      this.selectedRacerSlot = 1;
      this.selectedTrackId = "monza_park";
      this.selectedTire = "soft";
      this.nextPitTire = "hard";
      this.weatherMode = "random";
      this.weather = "dry";
      this.gpLaps = 20;
      this.simpleLaps = 3;
      this.aiDifficulty = "medium";
      this.racingCoins = 0;
      this.unlimitedMoney = false;
      this.simpleUpgrades = defaultTeamUpgrades();
      this.creatorProject = defaultCreatorProject();
      this.playerSetup = defaultCarSetup();
      this.loadTrack(getTrackPreset(this.selectedTrackId));
      this.syncSelectorHighlights();
      this.syncSetupUI();
      this.elAutosave.textContent = "CLEARED";
    });
    window.addEventListener("beforeunload", () => this.autoSave());
    window.addEventListener("pagehide", () => this.autoSave());
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "hidden") this.autoSave();
    });
    document.getElementById("btn-drive-out")?.addEventListener("click", () => {
      this.sound.unlock();
      if (this.phase.kind === "garage") {
        this.exitGarageToTrack();
      }
    });
    this.btnNextSession.addEventListener("click", () => {
      if (this.mpActiveRoom && !this.mpIsHost) return;
      if (this.phase.kind === "finished") {
        this.advanceToNextSession();
      }
    });
    document.getElementById("btn-restart")?.addEventListener("click", () => {
      if (this.mpActiveRoom && !this.mpIsHost) return;
      this.restartCurrentSession();
    });
    document.getElementById("btn-menu")?.addEventListener("click", () => {
      if (this.mpActiveRoom && !this.mpIsHost) return;
      this.returnToMenu();
    });
  }

  public init(engine: Engine3D): void {
    this.engine = engine;
    this.initRainSystem(engine);
    this.bindMobileControls(engine.input);
    this.initAiRaceEngineer();
    if (this.qaConfig) {
      this.initTrackQaMode(engine, this.qaConfig);
      return;
    }
    // Do NOT auto-resume the old game; always open the Main Menu and ask Yes / No
    this.loadTrack(getTrackPreset(this.selectedTrackId));
    this.phase = { kind: "title" };
    this.weekendResume = loadWeekendResume();
    const saved = SaveManager.load();
    if (saved) {
      // Silently carry over persistent preferences & coins without entering the old session
      this.unlimitedMoney = !!saved.unlimitedMoney;
      this.racingCoins = this.unlimitedMoney ? 999999 : (saved.racingCoins ?? 0);
      this.simpleUpgrades = { ...defaultTeamUpgrades(), ...(saved.simpleUpgrades ?? {}) };
      this.racingLineVisible = saved.racingLineVisible;
      this.sound.setMuted(saved.muted);
      this.syncSelectorHighlights();
      if (saved.phaseKind !== "title" && !this.weekendResume) {
        this.pendingSavedGame = saved;
      }
    }
    this.renderMainMenuResumeCard(this.weekendResume, this.pendingSavedGame);
    this.restorePrefs();
    preloadPreviewVehicle(this.vehicleClass, this.selectedCarId, () => {
      // Refresh preview car with the restored Blender .glb without eagerly fetching 86 MB of assets
      if (this.phase.kind === "title") {
        this.spawnGrid(null, false);
      }
    });
    preloadPitBackdropAssets(() => {
      if (this.engine) {
        this.loadTrack(this.track.spec);
      }
    });
    this.updateOverlays();
    engine.prewarmScene();
  }

  private initTrackQaMode(engine: Engine3D, qa: TrackQaConfig): void {
    const captureErr = (msg: string) => {
      if (this.qaConsoleErrors.length < 40) this.qaConsoleErrors.push(msg);
    };
    window.addEventListener("error", (ev) => {
      captureErr(ev.message || String(ev.error || "Unknown error"));
    });
    window.addEventListener("unhandledrejection", (ev) => {
      captureErr(String(ev.reason || "Unhandled rejection"));
    });
    const origConsoleError = console.error.bind(console);
    console.error = (...args: unknown[]) => {
      captureErr(args.map((a) => (a instanceof Error ? a.message : String(a))).join(" "));
      origConsoleError(...args);
    };

    // Match discipline & track, skip menus/formation/countdown
    this.vehicleClass = mapQaDisciplineToVehicleClass(qa.discipline) as VehicleClass;
    this.selectedTrackId = qa.presetTrackId as TrackId;
    this.gameMode = "simple_race";
    this.raceRules.mandatoryPit = qa.pitTest;
    this.raceRules.safetyCar = false;
    this.raceRules.flagsEnabled = false;
    this.totalLaps = qa.laps;
    this.weather = "dry";
    this.sound.setMuted(true);
    this.loadTrack(getTrackPreset(this.selectedTrackId));
    this.startSessionWeather((this.totalLaps * this.track.totalLen) / 55);

    const allEntries = this.buildFull22GridEntries();
    const playerEntry = allEntries.find((e) => e.isPlayer) ?? allEntries[0];
    const rivalEntry = allEntries.find((e) => !e.isPlayer);
    const qaGrid = rivalEntry ? [playerEntry, rivalEntry] : [playerEntry];
    this.spawnGrid(qaGrid, false);

    // Start player directly on start/finish grid box with rolling speed check bypassed
    const p = this.cars[this.playerIdx];
    const pt = this.track.pointAtProgress(p.totalProgress);
    const expectedYaw = Math.atan2(-pt.tz, pt.tx);
    this.qaSpawnHeadingErrDeg = normalizeAngleDiffDeg(p.yaw, expectedYaw);
    this.qaPrevTrackY = p.trackY;
    this.qaPassedSectors.add(p.currentSector + 1);
    this.qaElapsedSec = 0;
    this.qaPitTriggered = false;
    this.qaPitCompleted = false;
    this.qaComplete = false;
    this.qaCollisionCount = 0;

    this.phase = { kind: "active" };
    this.updateOverlays();
    this.cameraRig.snap(engine.camera, p.x, p.z, p.yaw);
    engine.prewarmScene();

    if (qa.inspect) {
      this.initFullSceneInspector(engine, qa);
    }
    this.publishTrackQaSnapshot(0);
  }

  private initFullSceneInspector(engine: Engine3D, qa: TrackQaConfig): void {
    // Expand draw distance and push fog back so zero barriers/props pop out
    engine.camera.far = 4500;
    engine.camera.updateProjectionMatrix();
    if (engine.scene.fog instanceof THREE.Fog) {
      engine.scene.fog.near = 2500;
      engine.scene.fog.far = 4500;
    }

    const forceDisableCulling = () => {
      if (!this.trackGroup) return;
      this.trackGroup.traverse((obj) => {
        obj.frustumCulled = false;
      });
    };
    forceDisableCulling();

    // Ensure pit crew & safety car are visible together in the inspection scene
    if (this.pitCrew) this.pitCrew.group.visible = true;
    const scPt = this.track.pointAtProgress(0.03);
    this.safetyCar.group.visible = true;
    this.safetyCar.group.position.set(scPt.x - scPt.nx * (this.track.halfWidth + 2.5), scPt.y, scPt.z - scPt.nz * (this.track.halfWidth + 2.5));
    this.safetyCar.group.rotation.y = Math.atan2(scPt.tx, scPt.tz);

    this.inspectorOverlay = new TrackInspectorOverlay(engine.scene, {
      onFilterChange: () => {
        this.inspectorJumpTarget = null;
      },
      onCameraModeChange: (mode) => {
        this.inspectorCameraMode = mode;
        this.inspectorJumpTarget = null;
      },
      onTogglePause: () => {
        this.inspectorPaused = !this.inspectorPaused;
      },
      onSpeedChange: (spd) => {
        this.inspectorSpeedMult = spd;
      },
      onJumpIssue: (idx) => {
        this.jumpInspectorToIssue(idx);
      },
      onJumpPitPlace: (pitIdx) => {
        this.jumpInspectorToPitPlace(pitIdx);
      },
      onExportJson: () => {
        if (!this.inspectorReport) return;
        const blob = new Blob([JSON.stringify(this.inspectorReport, null, 2)], { type: "application/json" });
        const a = document.createElement("a");
        a.href = URL.createObjectURL(blob);
        a.download = `${qa.rawTrack}_placement_report.json`;
        a.click();
        URL.revokeObjectURL(a.href);
      },
    });
    this.inspectorOverlay.setSpeed(1);
    this.inspectorSpeedMult = 1;

    const runAudit = (): PlacementAuditReport | null => {
      if (!this.engine) return null;
      forceDisableCulling();
      if (this.pitCrew) this.pitCrew.group.visible = true;
      const report = auditTrackPlacement(this.engine.scene, this.track, qa.rawTrack, qa.discipline);
      this.inspectorReport = report;
      this.inspectorOverlay?.setReport(report);
      return report;
    };

    window.__TRACK_INSPECTOR__ = {
      getReport: () => this.inspectorReport,
      runAuditNow: () => runAudit(),
      jumpToIssue: (index: number) => this.jumpInspectorToIssue(index),
      jumpToPitPlace: (pitIndex: number) => this.jumpInspectorToPitPlace(pitIndex),
      clearJump: () => {
        this.inspectorJumpTarget = null;
        this.inspectorOverlay?.setActiveIssueLabel(null);
      },
      setCameraMode: (mode: InspectorCameraMode) => {
        this.inspectorCameraMode = mode;
        this.inspectorJumpTarget = null;
        this.inspectorOverlay?.setCameraMode(mode);
      },
      setFilter: (filter: InspectorFilter) => {
        this.inspectorOverlay?.setFilter(filter);
      },
      setPaused: (paused: boolean) => {
        this.inspectorPaused = paused;
        this.inspectorOverlay?.setPaused(paused);
      },
      setSpeed: (mult: number) => {
        this.inspectorSpeedMult = Math.max(0.25, Math.min(8, mult));
        this.inspectorOverlay?.setSpeed(mult);
      },
      exportJson: () => {
        if (!this.inspectorReport) return;
        const blob = new Blob([JSON.stringify(this.inspectorReport, null, 2)], { type: "application/json" });
        const a = document.createElement("a");
        a.href = URL.createObjectURL(blob);
        a.download = `${qa.rawTrack}_placement_report.json`;
        a.click();
        URL.revokeObjectURL(a.href);
      },
    };

    // Audit immediately, then force-load all GLB props & re-audit once mounted
    runAudit();
    preloadSessionAssets(this.vehicleClass, () => {
      if (!this.engine) return;
      this.loadTrack(this.track.spec);
      if (this.pitCrew) this.pitCrew.group.visible = true;
      forceDisableCulling();
      runAudit();
    });
  }

  private jumpInspectorToIssue(index: number): boolean {
    const rep = this.inspectorReport;
    if (!rep || index < 0 || index >= rep.issues.length) return false;
    const iss = rep.issues[index];
    const target = new THREE.Vector3(iss.position.x, iss.position.y + 1.2, iss.position.z);
    const sx = Math.max(4, (iss.bbox.max.x - iss.bbox.min.x) * 0.9);
    const sz = Math.max(4, (iss.bbox.max.z - iss.bbox.min.z) * 0.9);
    const dist = Math.min(28, Math.max(11, Math.hypot(sx, sz) * 1.1));
    this.inspectorJumpTarget = {
      pos: new THREE.Vector3(target.x + dist * 0.75, target.y + dist * 0.65, target.z + dist * 0.75),
      look: target,
    };
    this.inspectorOverlay?.setActiveIssueLabel(iss);
    return true;
  }

  private jumpInspectorToPitPlace(pitIndex: number): boolean {
    const rep = this.inspectorReport;
    if (!rep || pitIndex < 0 || pitIndex >= rep.pitPlaceResults.length) return false;
    const pit = rep.pitPlaceResults[pitIndex];
    const target = new THREE.Vector3(pit.boxPosition.x, pit.boxPosition.y + 0.8, pit.boxPosition.z);
    // Elevated front-quarter angle showing the pit box, paired garage bay, crew, and fast lane
    const fx = Math.cos(pit.boxYawRad);
    const fz = -Math.sin(pit.boxYawRad);
    const rx = Math.sin(pit.boxYawRad);
    const rz = Math.cos(pit.boxYawRad);
    this.inspectorJumpTarget = {
      pos: new THREE.Vector3(
        target.x + fx * 11 + rx * 10,
        target.y + 9.5,
        target.z + fz * 11 + rz * 10
      ),
      look: target,
    };
    return true;
  }

  private applyInspectorCamera(engine: Engine3D, p: Car, dt: number): void {
    if (this.inspectorJumpTarget) {
      engine.camera.position.copy(this.inspectorJumpTarget.pos);
      engine.camera.lookAt(this.inspectorJumpTarget.look);
      return;
    }
    if (this.inspectorCameraMode === "drone") {
      const fx = Math.cos(p.yaw);
      const fz = -Math.sin(p.yaw);
      engine.camera.position.set(p.x - fx * 22, p.trackY + 18, p.z - fz * 22);
      engine.camera.lookAt(p.x + fx * 14, p.trackY + 0.5, p.z + fz * 14);
    } else if (this.inspectorCameraMode === "topdown") {
      engine.camera.position.set(p.x, p.trackY + 68, p.z + 0.1);
      engine.camera.lookAt(p.x, p.trackY, p.z);
    } else {
      this.cameraRig.follow(engine.camera, p.x, p.z, p.yaw, p.boosting, p.drsActive || p.inSlipstream, dt, p.trackY);
    }
  }

  private publishTrackQaSnapshot(dt: number, stepPhysDt?: number): void {
    const qa = this.qaConfig;
    if (!qa || this.cars.length === 0) return;
    const p = this.cars[this.playerIdx];
    if (!p) return;
    if (dt > 0.0001) {
      const instFps = Math.min(240, 1 / dt);
      this.qaFpsSmooth = this.qaFpsSmooth * 0.85 + instFps * 0.15;
    }
    const physDt = this.qaComplete ? 0 : Math.max(stepPhysDt ?? dt, dt, 1 / 60);
    const vertVel =
      physDt > 0.0001 && this.qaPrevTrackY !== null
        ? (p.trackY - this.qaPrevTrackY) / physDt
        : 0;
    this.qaPrevTrackY = p.trackY;
    this.qaPassedSectors.add(p.currentSector + 1);
    const pt = this.track.pointAtProgress(p.totalProgress);
    const offTrack = p.surface !== "Asphalt" && p.surface !== "Kerb" && !p.inPitLane && !p.pitting;
    if (qa.pitTest && p.pitStopsCompleted >= 1 && !p.pitting) {
      this.qaPitCompleted = true;
    }
    if (p.completedLaps >= qa.laps && (!qa.pitTest || this.qaPitCompleted)) {
      this.qaComplete = true;
    }
    window.__TRACK_QA__ = {
      ready: true,
      qaComplete: this.qaComplete,
      trackId: qa.rawTrack,
      presetTrackId: this.selectedTrackId,
      discipline: qa.discipline,
      position: {
        x: Math.round(p.x * 1000) / 1000,
        y: Math.round(p.trackY * 1000) / 1000,
        z: Math.round(p.z * 1000) / 1000,
      },
      splineY: Math.round(pt.y * 1000) / 1000,
      speedKmh: Math.round(p.displayKmh() * 10) / 10,
      lap: p.lap,
      completedLaps: p.completedLaps,
      targetLaps: qa.laps,
      sector: p.currentSector + 1,
      passedSectors: Array.from(this.qaPassedSectors).sort((a, b) => a - b),
      offTrack,
      groundedWheels: Math.abs(p.trackY - pt.y) < 0.8 ? 4 : 0,
      verticalVelocity: Math.round(vertVel * 100) / 100,
      isFlipped: false,
      collisionCount: this.qaCollisionCount,
      pitState: p.pitting ? p.pitStage : p.inPitLane ? "in_lane" : "on_track",
      pitCompleted: this.qaPitCompleted,
      headingErrorDeg: Math.round(this.qaSpawnHeadingErrDeg * 100) / 100,
      fps: Math.round(this.qaFpsSmooth * 10) / 10,
      elapsedSec: Math.round(this.qaElapsedSec * 100) / 100,
      consoleErrors: this.qaConsoleErrors,
      network404s: this.qaNetwork404s,
    };
  }

  private initRainSystem(engine: Engine3D): void {
    const count = 900;
    const pos = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      pos[i * 3] = (Math.random() - 0.5) * 140;
      pos[i * 3 + 1] = Math.random() * 45;
      pos[i * 3 + 2] = (Math.random() - 0.5) * 140;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    const mat = new THREE.PointsMaterial({
      color: 0xbae6fd,
      size: 0.35,
      transparent: true,
      opacity: 0.65,
    });
    this.rainPoints = new THREE.Points(geo, mat);
    this.rainPoints.visible = false;
    engine.scene.add(this.rainPoints);
    engine.scene.add(this.safetyCar.group);
    engine.scene.add(this.ghostSystem.group);
    engine.scene.add(this.podiumCeremony.group);
    engine.scene.add(this.ambientFx.group);
  }

  private currentSession(): SessionType {
    return this.weekendQueue[this.sessionIdx] ?? "gp_race";
  }

  private currentMeta(): SessionMeta {
    return SESSION_META[this.currentSession()];
  }

  private buildMfdControls(): void {
    document.querySelectorAll<HTMLElement>("[data-mfd-fuel]").forEach((btn) => {
      btn.addEventListener("click", () => {
        this.playerSetup.fuelMix = btn.dataset.mfdFuel as FuelMix;
        this.syncSetupUI();
      });
    });
    document.querySelectorAll<HTMLElement>("[data-mfd-ers]").forEach((btn) => {
      btn.addEventListener("click", () => {
        this.playerSetup.ersLevel = Number(btn.dataset.mfdErs) as ErsLevel;
        this.syncSetupUI();
      });
    });
    document.querySelectorAll<HTMLElement>("[data-mfd-tc]").forEach((btn) => {
      btn.addEventListener("click", () => {
        this.playerSetup.tractionAssist = btn.dataset.mfdTc as TractionAssist;
        this.syncSetupUI();
      });
    });
  }

  private buildGarageAndPitControls(): void {
    // gentle head-look: mouse position turns the driver's view a few degrees
    window.addEventListener("mousemove", (e) => {
      if (this.phase.kind !== "garage") return;
      this.garageLookX += ((e.clientX / window.innerWidth - 0.5) * 2 - this.garageLookX) * 0.15;
      this.garageLookY += ((0.5 - e.clientY / window.innerHeight) * 2 - this.garageLookY) * 0.15;
    });
    this.setupDfInput.addEventListener("input", () => {
      if (this.isSetupLocked()) return this.syncSetupUI();
      this.playerSetup.downforce = Number(this.setupDfInput.value);
      this.syncSetupUI();
    });
    this.setupBbInput.addEventListener("input", () => {
      if (this.isSetupLocked()) return this.syncSetupUI();
      this.playerSetup.brakeBias = Number(this.setupBbInput.value);
      this.syncSetupUI();
    });

    document.querySelectorAll<HTMLElement>("[data-gear]").forEach((btn) => {
      btn.addEventListener("click", () => {
        if (this.isSetupLocked()) return;
        this.playerSetup.gearBias = btn.dataset.gear as CarSetup["gearBias"];
        this.syncSetupUI();
      });
    });

    document.querySelectorAll<HTMLElement>("[data-ers]").forEach((btn) => {
      btn.addEventListener("click", () => {
        this.playerSetup.ersLevel = Number(btn.dataset.ers) as ErsLevel;
        this.syncSetupUI();
      });
    });

    this.garageTireBtns.innerHTML = "";
    for (const tire of Object.values(TIRE_SPECS)) {
      const gBtn = document.createElement("button");
      gBtn.type = "button";
      gBtn.className = "mini-btn";
      gBtn.dataset.garageTire = tire.id;
      gBtn.innerHTML = `<span style="color:${tire.cssColor}">●</span> ${tire.label}`;
      gBtn.addEventListener("click", () => {
        this.selectedTire = tire.id;
        const p = this.cars[this.playerIdx];
        if (p) {
          p.setTireCompound(tire.id);
          p.tireWear = 100;
        }
        this.syncSetupUI();
      });
      this.garageTireBtns.appendChild(gBtn);
    }

    this.syncSetupUI();
  }

  private syncGarageWeather(): void {
    const set = (id: string, v: string): void => {
      const el = document.getElementById(id);
      if (el) el.textContent = v;
    };
    const w = this.weather;
    const wx = this.wxNow();
    const c = wx.condition;
    const pill = document.getElementById("ck-w-pill");
    if (pill) pill.className = `ck-pill ${w}`;
    set("ck-w-pill", w.toUpperCase());
    set("ck-w-icon", w === "dry" ? "☀" : w === "damp" ? "🌦" : "🌧");
    const line = Math.round(dryingLine(c) * 100);
    set("ck-w-note", w === "dry" ? "Track: Dry • Optimal Grip"
      : `Track: ${Math.round(c.wetness * 100)}% wet • line ${Math.round(c.lineWetness * 100)}%${line > 15 ? " • drying line" : ""}`);
    set("ck-w-fc", wx.forecastText());
    set("ck-w-track", `${Math.round(c.trackC)}°C`);
    set("ck-w-air", `${Math.round(c.airC)}°C`);
    set("ck-w-tyre", w === "wet" ? "Full Wet" : w === "damp" ? "Intermediate" : "Soft / Medium");
    set("ck-w-rain", `${wx.weekend.days.sun.rainChancePct}%`);
  }

  private syncGarageDebrief(): void {
    const p = this.cars[this.playerIdx];
    if (!p) return;
    const set = (id: string, v: string): void => {
      const el = document.getElementById(id);
      if (el) el.textContent = v;
    };
    const meta = this.currentMeta();
    const session = this.currentSession();
    const isTimed = meta.isTimed;
    const order = isTimed ? sortQualifyingStandings(this.cars) : sortStandings(this.cars);
    const pos = Math.max(1, order.indexOf(this.playerIdx) + 1);
    const leaderCar = this.cars[order[0]];
    const cutoff = session === "quali_q1" ? 16 : session === "quali_q2" ? 10 : -1;
    const inDropZone = cutoff > 0 && pos > cutoff;

    const posBadge = document.getElementById("ck-pos-badge");
    if (posBadge) {
      posBadge.textContent = `P${pos} / ${this.cars.length}`;
      posBadge.className = `ck-pos-badge${pos === 1 ? " pole" : inDropZone ? " danger" : ""}`;
    }
    set("ck-best-lap", `BEST ${p.bestLap !== null ? formatTime(p.bestLap) : "--:--.--"}`);
    let gapSecs = 0;
    if (isTimed && p.bestLap !== null && leaderCar && leaderCar.bestLap !== null) {
      gapSecs = Math.max(0, p.bestLap - leaderCar.bestLap);
      set("ck-gap-pill", pos === 1 ? "POLE PACE" : `GAP +${gapSecs.toFixed(2)}s`);
    } else if (isTimed) {
      set("ck-gap-pill", "SET A BANKER LAP");
    } else {
      set("ck-gap-pill", `POS P${pos}`);
    }
    set("ck-clock-pill", isTimed ? `LEFT ${formatTime(this.sessionTimeLeft)}` : `LAP ${p.lap}/${this.totalLaps}`);

    const standingEl = document.getElementById("ck-standing-note");
    if (standingEl) {
      if (cutoff > 0) {
        const bubbleCar = this.cars[order[cutoff - 1]];
        if (inDropZone) {
          const need =
            p.bestLap !== null && bubbleCar && bubbleCar.bestLap !== null
              ? ` • NEED -${(p.bestLap - bubbleCar.bestLap).toFixed(2)}s`
              : "";
          standingEl.textContent = `${meta.badge} • DROP ZONE (OUT)${need}`;
          standingEl.className = "ck-standing-note danger";
        } else {
          standingEl.textContent = `${meta.badge} • SAFE (TOP ${cutoff} ADVANCE)`;
          standingEl.className = "ck-standing-note safe";
        }
      } else {
        standingEl.textContent = `${meta.badge} • ${p.bestLap !== null ? `P${pos} ON BOARD` : "READY IN GARAGE"}`;
        standingEl.className = `ck-standing-note${pos === 1 ? " safe" : ""}`;
      }
    }

    // Actionable "What to Improve" Engineer Coaching
    const listEl = document.getElementById("ck-improve-list");
    if (!listEl) return;
    const tips: Array<{ cls: "imp-warn" | "imp-tip" | "imp-good"; text: string }> = [];
    const trackId = this.track.spec.id;
    const isLowDrag = trackId === "monza_park" || trackId === "yas_twilight" || this.track.spec.drsZones.length >= 2;
    const isHighDF = trackId === "monte_azur" || trackId === "sakura_alps";

    if (this.weather === "wet" && this.selectedTire !== "wet") {
      tips.push({ cls: "imp-warn", text: "Fit FULL WET tyres — heavy rain cuts slick/inter grip severely." });
    } else if (this.weather === "damp" && this.selectedTire !== "inter") {
      tips.push({ cls: "imp-warn", text: "Fit INTERMEDIATE tyres for best damp-track grip & braking." });
    } else if (this.weather === "dry" && isTimed && this.selectedTire !== "soft") {
      tips.push({ cls: "imp-tip", text: "Switch to SOFT tyres for peak 1-lap pace (~0.6s faster)." });
    }

    if (isLowDrag && this.playerSetup.downforce > 6) {
      tips.push({ cls: "imp-tip", text: "Lower Wing to 3–5/10 for +10–15 km/h straight-line speed." });
    } else if (isHighDF && this.playerSetup.downforce < 6) {
      tips.push({ cls: "imp-tip", text: "Raise Wing to 7–9/10 for sharper cornering & exit traction." });
    }

    if ((this.weather === "wet" || this.weather === "damp") && this.playerSetup.brakeBias > 58) {
      tips.push({ cls: "imp-warn", text: "Lower Brake Bias to 55–57% in rain to avoid front lockups." });
    }
    if (isTimed && this.playerSetup.ersLevel < 3) {
      tips.push({ cls: "imp-tip", text: "Set ERS Mode to 3 (Attack) for maximum qualifying deployment." });
    }
    if (isLowDrag && this.playerSetup.gearBias === "short") {
      tips.push({ cls: "imp-tip", text: "Use Tall or Bal Gear Ratio to avoid topping out on straights." });
    } else if (isHighDF && this.playerSetup.gearBias === "tall") {
      tips.push({ cls: "imp-tip", text: "Use Short Gear Ratio for stronger corner-exit acceleration." });
    }
    if (p.trackWarnings > 0) {
      tips.push({ cls: "imp-warn", text: `${p.trackWarnings} track-limit warning(s) — keep inside white lines.` });
    }
    if (p.bestLap === null) {
      tips.push({ cls: "imp-tip", text: "Roll out on fresh tyres and set a clean banker lap first." });
    } else if (gapSecs > 0.3) {
      tips.push({ cls: "imp-tip", text: "Brake later into apexes & enable Aggressive AI for teammate tow." });
    } else {
      tips.push({ cls: "imp-good", text: "Pace & setup look sharp — nail exit traction for Pole!" });
    }

    const debriefPill = document.getElementById("ck-debrief-pill");
    if (debriefPill) {
      const hasWarn = tips.some((t) => t.cls === "imp-warn");
      debriefPill.textContent = hasWarn ? "FIX" : inDropZone ? "PUSH" : "LIVE";
      debriefPill.className = `ck-pill${hasWarn || inDropZone ? " wet" : ""}`;
    }

    listEl.innerHTML = tips
      .slice(0, 2)
      .map((t) => `<li class="${t.cls}">${t.text}</li>`)
      .join("");
  }

  private syncCockpitMonitors(): void {
    const set = (id: string, v: string): void => {
      const el = document.getElementById(id);
      if (el) el.textContent = v;
    };
    const car = this.cars[this.playerIdx];
    if (car) {
      const t = `${car.team.teamName} · #${carNo(car.team)}`;
      set("ck-team", t);
      set("ck-lcd-team", car.team.driverName);
      document.getElementById("cockpit")?.style.setProperty("--team", "#" + car.team.primaryHex.toString(16).padStart(6, "0"));
    }
  }

  private syncSetupUI(): void {
    this.setupDfInput.value = String(this.playerSetup.downforce);
    this.setupDfVal.textContent = `${this.playerSetup.downforce} / 10`;
    this.setupBbInput.value = String(this.playerSetup.brakeBias);
    this.setupBbVal.textContent = `${this.playerSetup.brakeBias}%`;

    this.syncCockpitMonitors();
    this.syncGarageWeather();
    this.syncGarageDebrief();

    const p = this.cars[this.playerIdx];
    if (p) {
      p.setup = { ...this.playerSetup };
    }

    document.querySelectorAll<HTMLElement>("[data-gear]").forEach((el) => {
      const active = el.dataset.gear === this.playerSetup.gearBias;
      el.classList.toggle("active", active);
      el.style.borderColor = "";
      el.style.background = "";
    });
    document.querySelectorAll<HTMLElement>("[data-ers]").forEach((el) => {
      const lv = Number(el.dataset.ers) as ErsLevel;
      const spec = ERS_LEVELS[lv];
      const active = lv === this.playerSetup.ersLevel;
      el.style.borderColor = active && spec ? spec.cssColor : "";
      el.style.background = active && spec ? spec.bgRgba : "";
      el.style.color = active && spec ? "#ffffff" : "";
    });
    this.garageTireBtns.querySelectorAll<HTMLElement>("[data-garage-tire]").forEach((el) => {
      const active = el.dataset.garageTire === this.selectedTire;
      el.classList.toggle("active", active);
      el.style.borderColor = "";
      el.style.background = "";
    });
    document.querySelectorAll<HTMLElement>("[data-mfd-fuel]").forEach((el) => {
      const active = el.dataset.mfdFuel === this.playerSetup.fuelMix;
      el.style.borderColor = active ? "#22d3ee" : "";
      el.style.background = active ? "rgba(34, 211, 238, 0.18)" : "";
    });
    document.querySelectorAll<HTMLElement>("[data-mfd-ers]").forEach((el) => {
      const lv = Number(el.dataset.mfdErs) as ErsLevel;
      const spec = ERS_LEVELS[lv];
      const active = lv === this.playerSetup.ersLevel;
      el.style.borderColor = active && spec ? spec.cssColor : "";
      el.style.background = active && spec ? spec.bgRgba : "";
      el.style.color = active && spec ? "#ffffff" : "";
    });
    document.querySelectorAll<HTMLElement>("[data-mfd-tc]").forEach((el) => {
      const active = el.dataset.mfdTc === this.playerSetup.tractionAssist;
      el.style.borderColor = active ? "#22d3ee" : "";
      el.style.background = active ? "rgba(34, 211, 238, 0.18)" : "";
    });
  }

  private buildLobbySelectors(): void {
    // Expose clean deterministic Safety Car test trigger for QA verification across disciplines
    (window as unknown as Record<string, unknown>).__triggerSafetyCar = (
      disciplineOverride?: VehicleClass,
      trackIdOverride?: string,
      allowZeroCar = false
    ) => {
      if (!this.track) return null;
      const cls = disciplineOverride ?? this.vehicleClass;
      const tid = trackIdOverride ?? this.selectedTrackId;
      const spec = this.safetyCar.setDiscipline(cls, tid);
      const leaderProg = this.cars[this.playerIdx]?.totalProgress ?? 0;
      const scDur = Math.min(45, Math.max(25, Math.round(this.track.totalLen / 180)));
      this.safetyCar.deploy(this.track, leaderProg, scDur, allowZeroCar);
      for (const c of this.cars) {
        if (this.safetyCar.active) c.drsActive = false;
      }
      if (this.safetyCar.active) {
        this.announceRadio(`${spec.label} DEPLOYED — Hold position, DRS disabled, no overtaking.`);
      }
      this.updateOverlays();
      return {
        label: spec.label,
        id: spec.id,
        url: spec.url,
        style: spec.lightbarStyle,
        active: this.safetyCar.active,
        visible: this.safetyCar.group.visible,
        timer: this.safetyCar.timer,
        yawDeg: Math.round((this.safetyCar.yaw * 180) / Math.PI),
        drsLocked: this.safetyCar.active,
      };
    };

    // Expose deterministic Rulebook QA hook for live CDP verification across all 5 disciplines
    (window as unknown as Record<string, unknown>).__RULEBOOK_TEST__ = {
      getState: () => {
        const rb = this.activeRulebook;
        const p = this.cars[this.playerIdx];
        return {
          vehicleClass: this.vehicleClass,
          trackId: this.selectedTrackId,
          rulebookId: rb.id,
          rulebookLabel: rb.label,
          startProcedure: rb.startProcedure,
          restartProcedure: rb.restartProcedure,
          phaseKind: this.phase.kind,
          totalLaps: this.totalLaps,
          overtimeAttempts: this.overtimeAttempts,
          overtimeActive: this.overtimeActive,
          hasDrs: p ? p.hasDrs() : rb.tech.allowDrs,
          mandatoryTwoDryCompounds: rb.tech.mandatoryTwoDryCompounds,
          allowSafetyCar: rb.caution.allowSafetyCar,
          allowFcy: rb.caution.allowFcy,
          fcySpeedLimitKmh: rb.caution.fcySpeedLimitKmh,
          fcyLimiterActive: this.fcyLimiterActive,
          allowSlowZones: rb.caution.allowSlowZones,
          virtualEnergy: p ? Math.round(p.virtualEnergy) : 100,
          penaltySeconds: p ? p.penaltySeconds : 0,
          trackWarnings: p ? p.trackWarnings : 0,
          frontWingDamage: p ? p.frontWingDamage : 0,
          detachedParts: p ? Object.entries(p.damageState.parts).filter(([, v]) => v.stage === "detached").map(([k]) => k) : [],
          spotterCall: this.lastSpotterCall,
          paceNoteText: this.lastPaceNote,
          lastEngineerMsg: this.lastEngineerMsg,
          engineerRole: rb.hud.engineerRole,
          isSuperspeedway: getNascarTrackPackage(this.track).kind === "superspeedway",
          hasServicePark: rb.tech.hasServicePark,
          hasMidStagePitLane: rb.tech.hasMidStagePitLane,
        };
      },
      selectDiscipline: (cls: VehicleClass, trackId?: TrackId) => {
        this.vehicleClass = cls;
        this.syncRulebookBadge();
        this.safetyCar.setDiscipline(cls, trackId ?? this.selectedTrackId);
        if (trackId) {
          this.selectedTrackId = trackId;
          const spec = TRACK_PRESETS.find((t) => t.id === trackId) ?? TRACK_PRESETS[0];
          this.loadTrack(spec);
        }
        this.beginCurrentSession();
        return this.activeRulebook.id;
      },
      simulateRub: (impactMs = 8.0) => {
        const p = this.cars[this.playerIdx];
        const other = this.cars.find((_, idx) => idx !== this.playerIdx);
        if (!p || !other) return null;
        const rb = this.activeRulebook;
        const colRes = this.raceControlManager.penalties.evaluateCollision(
          this.playerIdx,
          p.team.teamName,
          impactMs,
          this.raceTime,
          p.lap,
          rb
        );
        const dmgScale = impactMs < rb.contact.lateralRubThresholdMs ? 0 : rb.contact.damageScale;
        return {
          rulebookId: rb.id,
          impactMs,
          cosmeticOnly: impactMs < rb.contact.lateralRubThresholdMs,
          damageScaleApplied: dmgScale,
          penaltyIssued: Boolean(colRes.penalty),
          penaltySeconds: colRes.penalty?.seconds ?? 0,
          message: colRes.message,
        };
      },
      triggerDoubleYellowViolation: () => {
        const p = this.cars[this.playerIdx];
        if (!p) return null;
        p.doubleYellowBreachJustOccurred = true;
        this.doubleYellowWarnCooldown = 0;
        const msg = "Double yellow line violation! Give the position back or face a black flag.";
        this.announceRadio(msg);
        return { msg, active: this.activeRulebook.trackLimits.doubleYellowLineRule };
      },
      triggerCautionLateLap: () => {
        const p = this.cars[this.playerIdx];
        if (!p) return null;
        p.completedLaps = Math.max(0, this.totalLaps - 1);
        p.lap = this.totalLaps;
        this.handleNascarCautionAndOvertime(p.completedLaps, true);
        return {
          overtimeActive: this.overtimeActive,
          overtimeAttempts: this.overtimeAttempts,
          totalLaps: this.totalLaps,
          lastEngineerMsg: this.lastEngineerMsg,
        };
      },
      triggerFcy: () => {
        const deployed = this.raceControlManager.triggerVsc(25);
        this.fcyLimiterActive = deployed && this.activeRulebook.caution.allowFcy;
        return { deployed, fcyLimiterActive: this.fcyLimiterActive, notif: this.raceControlManager.getNotification() };
      },
      triggerRallyJumpStart: () => {
        const p = this.cars[this.playerIdx];
        if (!p || !this.activeRulebook.trackLimits.jumpStartPenaltySecs) return null;
        const penSecs = this.activeRulebook.trackLimits.jumpStartPenaltySecs;
        this.raceControlManager.penalties.issueDirectTimePenalty(
          this.playerIdx,
          p.team.teamName,
          penSecs,
          "Jump start",
          this.raceTime,
          p.lap
        );
        p.penaltySeconds += penSecs;
        this.announceRadio(`Jump start! +${penSecs}s stage penalty applied.`);
        return { penaltySeconds: p.penaltySeconds };
      },
      triggerServiceParkRepair: () => {
        const p = this.cars[this.playerIdx];
        if (!p || !this.activeRulebook.tech.hasServicePark) return null;
        p.frontWingDamage = 0;
        p.rearWingDamage = 0;
        p.suspensionDamage = 0;
        p.damageState.repairAll();
        this.announceRadio("SERVICE PARK — All chassis, suspension, and tyre damage repaired.");
        return { repaired: true };
      },
    };
    this.syncRulebookBadge();

    // Deterministic Physics Verification Hook for Monza T1 / Monaco Brake & Understeer Audits
    (window as unknown as Record<string, unknown>).__PHYSICS_TEST__ = {
      runMonzaTest: (opts: { cls?: VehicleClass; trackId?: TrackId; useBrake: boolean; entrySpeedMs?: number; steps?: number }) => {
        const cls = opts.cls ?? "f1";
        const tid = opts.trackId ?? "monza_park";
        const spec = TRACK_PRESETS.find((t) => t.id === tid) ?? TRACK_PRESETS[0];
        this.vehicleClass = cls;
        this.playerSetup.brakingAssist = false;
        this.loadTrack(spec);
        this.spawnGrid(null, false);
        this.beginCurrentSession();
        const p = this.cars[this.playerIdx];
        if (!p) return null;
        p.setup.brakingAssist = false;
        p.setup.absAssist = cls === "gt" || cls === "endurance";
        p.setTireCompound("soft");

        // Find tightest first-quarter corner (Monza T1 Rettifilo chicane / Monaco Ste Devote)
        let cornerIdx = 1;
        let maxK = 0;
        const pts = this.track.points;
        const limit = Math.max(10, Math.floor(pts.length * 0.25));
        for (let i = 4; i < limit; i++) {
          const ak = Math.abs(pts[i].curvature);
          if (ak > maxK) {
            maxK = ak;
            cornerIdx = i;
          }
        }
        const cornerProg = cornerIdx / pts.length;
        const approachDistM = 135;
        const startProg = (((cornerProg - this.track.lapFraction(approachDistM)) % 1) + 1) % 1;
        const startPt = this.track.pointAtProgress(startProg);
        const cornerPt = this.track.pointAtProgress(cornerProg);
        const entrySpeed = opts.entrySpeedMs ?? (cls === "f1" ? 80 : 68);
        const dt = 1 / 60;
        const steps = opts.steps ?? 210; // 3.5 seconds

        p.setRollingStart(startProg, entrySpeed, this.track);
        p.x = startPt.x;
        p.z = startPt.z;
        p.yaw = Math.atan2(-startPt.tz, startPt.tx);
        p.vx = startPt.tx * entrySpeed;
        p.vz = startPt.tz * entrySpeed;
        p.speed = entrySpeed;
        p.lastProgress = startProg;
        p.totalProgress = startProg;
        p.syncTransform();

        let peakGLat = 0;
        let peakBrakeG = 0;
        let coastGLongSum = 0;
        let coastSamples = 0;
        let maxOffCenter = 0;
        let minSpeedMs = entrySpeed;
        let passedCorner = false;

        const turnSign = cornerPt.curvature >= 0 ? -1 : 1; // +steer = left, -steer = right
        for (let s = 0; s < steps; s++) {
          const q = this.track.query(p.x, p.z, p.trackY);
          const distAhead = this.track.pit.metresAhead(q.progress, cornerProg);
          const inBrakeZone = distAhead < 130 && distAhead > 12;
          const inTurnZone = distAhead < 48 || distAhead > this.track.totalLen - 30;
          const steer = inTurnZone ? turnSign : 0;
          const brake = opts.useBrake && inBrakeZone;
          const throttle = !inBrakeZone && !inTurnZone ? false : false;
          const ctrl = {
            throttle,
            brake,
            left: steer > 0,
            right: steer < 0,
            boost: false,
            throttleAxis: throttle ? 1 : 0,
            brakeAxis: brake ? (cls === "f1" ? 0.90 : 1.0) : 0,
            steerAxis: steer,
          };
          p.update(dt, ctrl, this.track, 5, s * dt, this.cars, this.playerIdx, "dry", false, false, false, false);
          if (Math.abs(p.gLat) > peakGLat) peakGLat = Math.abs(p.gLat);
          if (p.gLong < peakBrakeG) peakBrakeG = p.gLong;
          if (!opts.useBrake && !brake && !inTurnZone && s > 10 && s < 40) {
            coastGLongSum += p.gLong;
            coastSamples++;
          }
          if (p.speed < minSpeedMs) minSpeedMs = p.speed;
          if (q.dist > maxOffCenter) maxOffCenter = q.dist;
          if (distAhead > this.track.totalLen * 0.5) passedCorner = true;
        }

        return {
          cls,
          trackId: tid,
          useBrake: opts.useBrake,
          brakingAssist: Boolean(this.playerSetup.brakingAssist),
          entryKmh: Math.round(entrySpeed * 4.1),
          minSpeedKmh: Math.round(minSpeedMs * 4.1),
          halfWidth: this.track.halfWidth,
          maxOffCenter: Number(maxOffCenter.toFixed(2)),
          understeeredOffTrack: maxOffCenter > this.track.halfWidth,
          peakGLat: Number(peakGLat.toFixed(2)),
          peakBrakeG: Number(peakBrakeG.toFixed(2)),
          avgCoastG: coastSamples > 0 ? Number((coastGLongSum / coastSamples).toFixed(2)) : null,
          passedCorner,
          cornerCurvature: Number(maxK.toFixed(4)),
        };
      },
      runAiMonzaTest: (cls: VehicleClass = "f1", steps = 260) => {
        const spec = TRACK_PRESETS.find((t) => t.id === "monza_park") ?? TRACK_PRESETS[0];
        this.vehicleClass = cls;
        this.loadTrack(spec);
        this.spawnGrid(null, false);
        this.beginCurrentSession();
        const ai = this.cars[this.playerIdx];
        if (!ai) return null;
        let cornerIdx = 1;
        let maxK = 0;
        const pts = this.track.points;
        for (let i = 4; i < Math.floor(pts.length * 0.25); i++) {
          if (Math.abs(pts[i].curvature) > maxK) {
            maxK = Math.abs(pts[i].curvature);
            cornerIdx = i;
          }
        }
        const cornerProg = cornerIdx / pts.length;
        const startProg = (((cornerProg - this.track.lapFraction(180)) % 1) + 1) % 1;
        const sp = this.track.pointAtProgress(startProg);
        ai.x = sp.x;
        ai.z = sp.z;
        ai.yaw = Math.atan2(-sp.tz, sp.tx);
        const startV = cls === "f1" ? 78 : 66;
        ai.vx = sp.tx * startV;
        ai.vz = sp.tz * startV;
        ai.speed = startV;
        ai.lastProgress = startProg;
        ai.totalProgress = startProg;
        ai.syncTransform();
        let maxOff = 0;
        let minV = startV;
        let braked = false;
        const dt = 1 / 60;
        for (let s = 0; s < steps; s++) {
          const ctrl = ai.aiControls(this.track, this.cars, this.playerIdx, "dry", 5, false, false, 1.0, null, true);
          if (ctrl.brake) braked = true;
          ai.update(dt, ctrl, this.track, 5, s * dt, this.cars, this.playerIdx, "dry", false, false, false, false);
          const q = this.track.query(ai.x, ai.z, ai.trackY);
          if (q.dist > maxOff) maxOff = q.dist;
          if (ai.speed < minV) minV = ai.speed;
        }
        return {
          cls,
          braked,
          minSpeedKmh: Math.round(minV * 4.1),
          halfWidth: this.track.halfWidth,
          maxOffCenter: Number(maxOff.toFixed(2)),
          stayedOnTrack: maxOff <= this.track.halfWidth + 2.0,
        };
      },
    };

    // Phase 6 comprehensive smoke audit hook: verifies ALL vehicle animations + 10 upgrades
    (window as unknown as Record<string, unknown>).__PHASE_SMOKE__ = {
      auditVehicleAnimations: async () => {
        const classes: VehicleClass[] = ["f1", "gt", "endurance", "rally", "nascar"];
        const out: Array<Record<string, unknown>> = [];
        for (const cls of classes) {
          for (const mode of ["normal", "blender"] as const) {
            setVehicleQuality(mode);
            this.vehicleClass = cls;
            if (mode === "blender") {
              await new Promise<void>((res) => preloadSessionAssets(cls, res));
            }
            this.spawnGrid(null, false);
            const p = this.cars[this.playerIdx];
            if (!p) continue;
            p.setRollingStart(0.01, 35, this.track);
            p.update(
              1 / 60,
              { throttle: false, brake: true, left: true, right: false, boost: false, throttleAxis: 0, brakeAxis: 1, steerAxis: 1 },
              this.track,
              5,
              1.0,
              this.cars,
              this.playerIdx,
              "dry",
              false,
              false,
              false,
              false
            );
            p.syncTransform();
            const rig = (p as unknown as { rig?: { frontLeftSteer?: THREE.Object3D; frontRightSteer?: THREE.Object3D; wheels?: THREE.Object3D[]; brakeGlowMat?: { emissiveIntensity: number }; rainLightMat?: { emissiveIntensity: number }; tailLightMats?: Array<{ emissiveIntensity: number }> } }).rig;
            out.push({
              cls,
              mode,
              hasFrontSteerPivots: Boolean(rig?.frontLeftSteer && rig?.frontRightSteer),
              frontSteerYawDeg: Number((((rig?.frontLeftSteer?.rotation.y ?? 0) * 180) / Math.PI).toFixed(2)),
              wheelCount: rig?.wheels?.length ?? 0,
              brakeGlow: Number((rig?.brakeGlowMat?.emissiveIntensity ?? 0).toFixed(2)),
              rainLight: Number((rig?.rainLightMat?.emissiveIntensity ?? 0).toFixed(2)),
              tailLightsCount: rig?.tailLightMats?.length ?? 0,
              tailLightEmissive: Number((rig?.tailLightMats?.[0]?.emissiveIntensity ?? 0).toFixed(2)),
              frontWheelsLocked: Boolean(p.frontWheelsLocked),
            });
          }
        }
        setVehicleQuality("normal");
        this.vehicleClass = "f1";
        return out;
      },
      auditPhase4Systems: async () => {
        await new Promise<void>((res) => preloadSessionAssets("f1", res));
        this.loadTrack(this.track.spec);
        const strat = computePitStrategyPlan({
          totalLaps: 12,
          currentLap: 3,
          compound: "soft",
          tyreWearPct: 68,
          fuelPct: 76,
          weather: "dry",
          estPitLossSec: 21.5,
        });
        return {
          ghostReady: Boolean(this.ghostSystem),
          replayReady: Boolean(this.replay),
          strategySummary: strat.summary,
          gamepadPolled: typeof this.gamepad.poll().connected === "boolean",
          customLiverySponsor: loadCustomLivery().sponsorText,
          podiumReady: Boolean(this.podiumCeremony),
          ambientHeliReady: Boolean(this.ambientFx.heli),
          pitWallPodLoaded: Boolean(this.engine?.scene.getObjectByName("pit_prop:pit_wall_pod")),
          legacyBlockyCrewRemoved: !this.engine?.scene.getObjectByName("pit_inst_idle_crew") && !this.engine?.scene.getObjectByName("pit_inst_pod_engineers"),
          safetyCarSpec: this.safetyCar.currentSpec.id,
        };
      },
      testRadioClear: () => {
        this.announceRadio("BOX THIS LAP");
        const afterAnnounce = {
          lastEngineerMsg: this.lastEngineerMsg,
          radioHidden: this.engineerRadio.classList.contains("hidden"),
          ticker: useTelemetryStore.getState().radioTicker?.text ?? null,
        };
        this.clearEngineerRadioState();
        const afterClear = {
          lastEngineerMsg: this.lastEngineerMsg,
          radioHidden: this.engineerRadio.classList.contains("hidden"),
          radMsgText: document.getElementById("rad-msg")?.textContent ?? "",
          ticker: useTelemetryStore.getState().radioTicker ?? null,
          spotterCall: useTelemetryStore.getState().spotterCall,
          paceNoteText: useTelemetryStore.getState().paceNoteText,
        };
        return { afterAnnounce, afterClear };
      },
    };

    document.querySelectorAll<HTMLElement>("[data-class]").forEach((btn) => {
      btn.addEventListener("click", () => {
        this.vehicleClass = (btn.dataset.class as VehicleClass) ?? "f1";
        this.activeDisciplineSpecClass = undefined;
        this.clearEngineerRadioState();
        document.getElementById("f1-era-row")?.classList.toggle("hidden", this.vehicleClass !== "f1");
        this.syncRulebookBadge();
        this.safetyCar.setDiscipline(this.vehicleClass, this.selectedTrackId);
        this.renderTrackSelector();
        this.renderCalendarCustomizers();
        this.syncSelectorHighlights();
        this.spawnGrid(null, false);
        if (getVehicleQuality() === "blender") {
          preloadPreviewVehicle(this.vehicleClass, this.selectedCarId, () => {
            if (this.phase.kind === "title") this.spawnGrid(null, false);
          });
        }
        this.autoSave();
      });
    });

    const syncF1EraBtns = (): void => {
      const y = String(getF1RegYear());
      document.querySelectorAll<HTMLElement>("[data-f1-era]").forEach((b) => {
        b.classList.toggle("active", b.dataset.f1Era === y);
      });
      document.getElementById("f1-era-row")?.classList.toggle("hidden", this.vehicleClass !== "f1");
    };
    syncF1EraBtns();
    document.querySelectorAll<HTMLElement>("[data-f1-era]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const y = Number(btn.dataset.f1Era);
        if (y !== 2025 && y !== 2026) return;
        setF1RegYear(y);
        syncF1EraBtns();
        this.spawnGrid(null, false);
        if (getVehicleQuality() === "blender") {
          preloadPreviewVehicle(this.vehicleClass, this.selectedCarId, () => {
            if (this.phase.kind === "title") this.spawnGrid(null, false);
          });
        }
      });
    });

    const bindDiffPreview = (btn: HTMLElement, id: string | undefined): void => {
      if (!isF1AiDifficulty(id)) return;
      btn.addEventListener("mouseenter", () => this.renderF1DifficultyCards(id));
      btn.addEventListener("mouseleave", () => this.renderF1DifficultyCards(this.aiDifficulty));
    };

    document.querySelectorAll<HTMLElement>("[data-ai-diff]").forEach((btn) => {
      bindDiffPreview(btn, btn.dataset.aiDiff);
      btn.addEventListener("click", () => {
        const diff = btn.dataset.aiDiff;
        if (!isF1AiDifficulty(diff)) return;
        this.applyF1Difficulty(diff);
        if (this.phase.kind === "title") {
          this.spawnGrid(null, false);
        }
        this.autoSave();
      });
    });

    // Mode selector
    document.querySelectorAll<HTMLElement>("[data-mode]").forEach((btn) => {
      btn.addEventListener("click", () => {
        this.gameMode = btn.dataset.mode as GameMode;
        if (this.gameMode === "creator") {
          this.openCreatorStudio();
          return;
        }
        if (this.gameMode !== "simple_race" && this.vehicleClass !== "nascar") {
          this.selectedTrackId = TRACK_PRESETS[0].id;
          this.loadTrack(TRACK_PRESETS[0]);
        }
        this.syncSelectorHighlights();
        this.autoSave();
      });
    });

    // Session toggles
    this.sessionTogglesEl.innerHTML = "";
    for (const id of SESSION_ORDER) {
      const meta = SESSION_META[id];
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "session-chip";
      btn.dataset.sessionId = id;
      btn.innerHTML = `<span>${meta.label}</span><small>${meta.sub}</small>`;
      btn.addEventListener("click", () => this.toggleSession(id));
      this.sessionTogglesEl.appendChild(btn);
    }

    document.querySelectorAll<HTMLElement>("[data-preset]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const preset = btn.dataset.preset;
        if (preset === "full") {
          this.enabledSessions = {
            practice: true,
            sprint_quali: true,
            sprint_race: true,
            quali: true,
            quali_q1: false,
            quali_q2: false,
            quali_q3: false,
            gp_race: true,
          };
        } else if (preset === "standard") {
          this.enabledSessions = {
            practice: true,
            sprint_quali: false,
            sprint_race: false,
            quali: true,
            quali_q1: false,
            quali_q2: false,
            quali_q3: false,
            gp_race: true,
          };
        } else if (preset === "race") {
          this.enabledSessions = {
            practice: false,
            sprint_quali: false,
            sprint_race: false,
            quali: false,
            quali_q1: false,
            quali_q2: false,
            quali_q3: false,
            gp_race: true,
          };
        }
        this.syncSelectorHighlights();
      });
    });

    // Tire selector (optional — removed from streamlined Main Menu; chosen in TV Grid Briefing / Garage)
    if (this.tireGridEl) {
      this.tireGridEl.innerHTML = "";
      for (const tire of Object.values(TIRE_SPECS)) {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "mini-btn";
        btn.dataset.tireId = tire.id;
        btn.innerHTML = `<span style="color:${tire.cssColor}">●</span> ${tire.label}`;
        btn.addEventListener("click", () => {
          this.selectedTire = tire.id;
          this.nextPitTire = tire.id === "soft" ? "hard" : "soft";
          this.syncSelectorHighlights();
          this.spawnGrid(null, false);
        });
        this.tireGridEl.appendChild(btn);
      }
    }

    // Main Menu tab navigation
    document.querySelectorAll<HTMLElement>("[data-mm-tab]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const tab = btn.dataset.mmTab;
        document.querySelectorAll<HTMLElement>("[data-mm-tab]").forEach((b) => {
          b.classList.toggle("active", b.dataset.mmTab === tab);
        });
        document.querySelectorAll<HTMLElement>("[data-mm-pane]").forEach((pane) => {
          pane.classList.toggle("hidden", pane.dataset.mmPane !== tab);
        });
      });
    });

    this.elTimeSpeed?.addEventListener("click", () => {
      this.cycleSessionTimeScale(1);
    });
    document.querySelectorAll<HTMLElement>("[data-time-speed]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const s = Number(btn.dataset.timeSpeed) as 1 | 2 | 5 | 10 | 30;
        this.setSessionTimeScale(s);
      });
    });

    // Universal Race Customization listeners (applies to every race & Career HQ)
    const customLapsSlider = document.getElementById("custom-laps-slider") as HTMLInputElement | null;
    const careerLapsSlider = document.getElementById("career-laps-slider") as HTMLInputElement | null;
    const onLapInput = (raw: string): void => {
      this.raceRules.customLaps = Math.max(1, Math.min(50, Number(raw) || 1));
      this.syncRaceRulesUI();
    };
    customLapsSlider?.addEventListener("input", () => onLapInput(customLapsSlider.value));
    careerLapsSlider?.addEventListener("input", () => onLapInput(careerLapsSlider.value));
    document.querySelectorAll<HTMLElement>("[data-rule]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const key = btn.dataset.rule as "mandatoryPit" | "safetyCar" | "flagsEnabled" | "marioMode";
        if (key in this.raceRules) {
          this.raceRules[key] = !this.raceRules[key];
          if (key === "marioMode" && this.raceRules.marioMode) {
            this.raceRules.flagsEnabled = false;
            this.raceRules.safetyCar = false;
          }
          if (!this.areFlagsEnabled()) {
            this.safetyCar.recall();
            this.vscTimer = 0;
            this.redFlagTimer = 0;
            this.overlayRedFlag.classList.add("hidden");
          }
          this.rebuildMarioKartProps();
          this.syncRaceRulesUI();
        }
      });
    });
    document.querySelectorAll<HTMLElement>("[data-cal-preset]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const raw = btn.dataset.calPreset;
        const grp = disciplineGroupForVehicle(this.vehicleClass, this.activeDisciplineSpecClass);
        const fullPool = grp === "NASCAR"
          ? NASCAR_TRACK_CATALOG.filter((t) => t.calendarEra === "2026").map((t) => t.spec)
          : getTracksForDiscipline(grp, "2026");
        const count = raw === "full" ? fullPool.length : Number(raw) || fullPool.length;
        this.setCalendarPreset(count);
      });
    });
    document.querySelectorAll<HTMLElement>("[data-cal-series]").forEach((btn) => {
      btn.addEventListener("click", () => {
        this.racingSeriesEnabled = !this.racingSeriesEnabled;
        this.renderCalendarCustomizers();
        this.autoSave();
      });
    });
    this.renderCalendarCustomizers();

    document.querySelectorAll<HTMLElement>("[data-career-type]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const type = btn.dataset.careerType as "team_career" | "driver_only" | "mario_kart";
        this.gameMode = type;
        this.raceRules.marioMode = type === "mario_kart";
        if (type === "mario_kart") {
          this.raceRules.flagsEnabled = false;
          this.raceRules.safetyCar = false;
        }
        this.renderCareerHq();
        this.syncRaceRulesUI();
        this.syncSelectorHighlights();
        this.rebuildMarioKartProps();
      });
    });
    document.querySelectorAll<HTMLElement>("[data-career-weather]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const w = btn.dataset.careerWeather as "random" | "chaos" | TrackWeather;
        this.weatherMode = w;
        this.rollWeatherIfRandom();
        this.syncRaceRulesUI();
        this.syncSelectorHighlights();
      });
    });

    // Resume Saved Weekend / Legacy Save prompt
    document.getElementById("btn-resume-yes")?.addEventListener("click", () => {
      this.discardResumeArmed = false;
      this.mmResumeBanner?.classList.add("hidden");
      this.pendingSavedGame = null;
      const wr = loadWeekendResume();
      if (wr && this.resumeFromWeekendCheckpoint(wr)) {
        return;
      }
      if (!this.tryRestoreSave()) {
        this.loadTrack(getTrackPreset(this.selectedTrackId));
        this.updateOverlays();
      }
    });
    document.getElementById("btn-resume-no")?.addEventListener("click", () => {
      const noBtn = document.getElementById("btn-resume-no");
      if (!this.discardResumeArmed) {
        this.discardResumeArmed = true;
        if (noBtn) {
          noBtn.textContent = "CONFIRM DISCARD?";
          noBtn.classList.add("confirm-armed");
        }
        return;
      }
      this.discardAllWeekendResumeState();
      this.phase = { kind: "title" };
      this.updateOverlays();
      this.elAutosave.textContent = "NEW";
    });

    this.weatherGridEl.innerHTML = "";
    for (const w of ["random", "chaos", "dry", "damp", "wet"] as const) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "mini-btn";
      btn.dataset.weatherId = w;
      btn.textContent =
        w === "random"
          ? "Realistic"
          : w === "chaos"
          ? "🎲 Chaos"
          : w === "dry"
            ? "Dry"
            : w === "damp"
              ? "Damp (Inter)"
              : "Wet (Rain)";
      btn.addEventListener("click", () => {
        this.weatherMode = w;
        if (w !== "random" && w !== "chaos") {
          this.weather = w;
        }
        this.syncSelectorHighlights();
        this.autoSave();
      });
      this.weatherGridEl.appendChild(btn);
    }

    this.gpLapsSlider.addEventListener("input", () => {
      this.gpLaps = Number(this.gpLapsSlider.value);
      this.syncSelectorHighlights();
    });

    // Car selector
    this.carGridEl.innerHTML = "";
    for (const spec of CAR_CATALOG) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "car-option";
      btn.dataset.carId = spec.id;
      btn.style.setProperty(
        "--team-color",
        `#${spec.primaryHex.toString(16).padStart(6, "0")}`
      );
      btn.innerHTML = `
        <div class="car-option-top">
          <span>${spec.teamName}</span>
          <span class="car-number">#${carNo(spec)}</span>
        </div>
        <span class="car-meta">${spec.carCode} &bull; ${spec.aeroTag}</span>
      `;
      btn.addEventListener("click", () => this.selectCar(spec.id));
      this.carGridEl.appendChild(btn);
    }

    // Track filter toggle (2026 CALENDAR vs LEGACY / BONUS vs ALL TRACKS)
    document.querySelectorAll<HTMLElement>("[data-track-filter]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const raw = btn.dataset.trackFilter;
        const mode: "matching" | "legacy" | "all" =
          raw === "all" ? "all" : raw === "legacy" ? "legacy" : "matching";
        if (this.trackFilterMode === mode) return;
        this.trackFilterMode = mode;
        document.querySelectorAll<HTMLElement>("[data-track-filter]").forEach((b) => {
          b.classList.toggle("active", b.dataset.trackFilter === mode);
        });
        this.renderTrackSelector();
      });
    });

    // NASCAR 2026 Cup / category / Legacy / Dirt sub-filters
    document.querySelectorAll<HTMLElement>("[data-nascar-sub]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const sub = (btn.dataset.nascarSub ?? "cup2026") as "cup2026" | NascarCategory | "legacy" | "dirt" | "all";
        this.nascarSubFilter = sub;
        document.querySelectorAll<HTMLElement>("[data-nascar-sub]").forEach((b) => {
          b.classList.toggle("active", b.dataset.nascarSub === sub);
        });
        this.renderTrackSelector();
      });
    });

    // Track selector (discipline-filtered by default)
    this.renderTrackSelector();

    this.syncSelectorHighlights();
  }

  private renderTrackSelector(): void {
    const group = disciplineGroupForVehicle(this.vehicleClass, this.activeDisciplineSpecClass);
    const isNascarMatch = group === "NASCAR" && this.trackFilterMode !== "all";
    const subRow = document.getElementById("nascar-subfilter-row");
    subRow?.classList.toggle("hidden", !isNascarMatch);

    let visible: TrackSpec[];
    if (isNascarMatch) {
      const nsEntries =
        this.trackFilterMode === "legacy" || this.nascarSubFilter === "legacy"
          ? NASCAR_TRACK_CATALOG.filter((t) => t.calendarEra === "LEGACY")
          : this.nascarSubFilter === "dirt"
            ? NASCAR_TRACK_CATALOG.filter((t) => t.calendarEra === "DIRT")
            : this.nascarSubFilter === "cup2026"
              ? NASCAR_TRACK_CATALOG.filter((t) => t.calendarEra === "2026")
              : this.nascarSubFilter === "all"
                ? NASCAR_TRACK_CATALOG
                : NASCAR_TRACK_CATALOG.filter((t) => t.category === this.nascarSubFilter && t.calendarEra !== "DIRT");
      visible = nsEntries.map((t) => t.spec);
      document.querySelectorAll<HTMLElement>("[data-nascar-sub]").forEach((b) => {
        const activeSub = this.trackFilterMode === "legacy" ? "legacy" : this.nascarSubFilter;
        b.classList.toggle("active", b.dataset.nascarSub === activeSub);
      });
    } else if (this.trackFilterMode === "matching") {
      visible = getTracksForDiscipline(group, "2026");
    } else if (this.trackFilterMode === "legacy") {
      const leg = TRACK_PRESETS.filter((t) => t.calendarEra === "LEGACY" && t.disciplines.includes(group));
      visible = leg.length > 0 ? leg : TRACK_PRESETS.filter((t) => t.calendarEra === "LEGACY");
    } else {
      visible = [...TRACK_PRESETS];
    }

    // Update Circuits tab badge & section title dynamically
    const tabBtn = document.getElementById("mm-tab-circuits");
    if (tabBtn) {
      tabBtn.textContent =
        this.trackFilterMode === "matching"
          ? disciplineTrackHeader(group, visible.length)
          : this.trackFilterMode === "legacy"
            ? `LEGACY (${visible.length})`
            : `ALL TRACKS (${visible.length})`;
    }
    const secTitle = document.getElementById("track-section-title");
    if (secTitle) {
      secTitle.textContent =
        this.trackFilterMode === "matching"
          ? `${disciplineTrackHeader(group, visible.length)} • 2026`
          : this.trackFilterMode === "legacy"
            ? `Legacy & Bonus Tracks (${visible.length})`
            : `All Racing Circuits (${visible.length})`;
    }
    document.querySelectorAll<HTMLElement>("[data-track-filter]").forEach((b) => {
      b.classList.toggle("active", b.dataset.trackFilter === this.trackFilterMode);
    });

    // Auto-select first valid track if current track doesn't match the active discipline
    if (
      this.trackFilterMode === "matching" &&
      visible.length > 0 &&
      !visible.some((t) => t.id === this.selectedTrackId)
    ) {
      this.selectedTrackId = visible[0].id;
      if (this.phase.kind === "title") {
        this.loadTrack(visible[0]);
      }
    }

    this.trackGridEl.innerHTML = "";
    useTelemetryStore.getState().setActiveDiscipline(group.toLowerCase());
    useTelemetryStore.getState().setSelectedTrackId(this.selectedTrackId);
    for (const preset of visible) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "track-option";
      btn.dataset.trackId = preset.id;

      const bpInfo = group.toLowerCase() === "f1" ? getF1BlueprintInfo(preset.id) : null;
      if (bpInfo) {
        const bpWrap = document.createElement("div");
        bpWrap.className = "track-preview";
        bpWrap.style.cssText =
          "display:flex;align-items:center;justify-content:center;background:#121417;border:1px solid #262D37;border-radius:6px;padding:3px;height:76px;box-sizing:border-box;background-image:linear-gradient(rgba(31,36,43,0.45) 1px,transparent 1px),linear-gradient(90deg,rgba(31,36,43,0.45) 1px,transparent 1px);background-size:14px 14px;";
        bpWrap.innerHTML = `<span style="font:600 9px monospace;color:#64748B;">1:1...</span>`;
        void loadF1BlueprintMeta(bpInfo.blenderId).then((meta) => {
          if (!meta) return;
          const d = normalizeTrackSvgData(meta, 316, 140, 12, false);
          if (!d) return;
          const drs = d.drsPaths
            .map((p) => `<path d="${p}" fill="none" stroke="#4ADE80" stroke-width="3.6" stroke-linecap="round" opacity="0.92"/>`)
            .join("");
          const pit = d.pitPath
            ? `<path d="${d.pitPath}" fill="none" stroke="#F59E0B" stroke-width="2.2" stroke-linecap="round"/>`
            : "";
          bpWrap.innerHTML = `<svg viewBox="0 0 316 140" style="width:100%;height:100%;display:block" xmlns="http://www.w3.org/2000/svg"><path d="${d.mainPath}" fill="none" stroke="#E10600" stroke-width="5.6" stroke-linejoin="round" stroke-linecap="round" opacity="0.58"/>${drs}<path d="${d.mainPath}" fill="none" stroke="#FFFFFF" stroke-width="2.3" stroke-linejoin="round" stroke-linecap="round"/>${pit}<line x1="${d.startFinish.x1.toFixed(1)}" y1="${d.startFinish.y1.toFixed(1)}" x2="${d.startFinish.x2.toFixed(1)}" y2="${d.startFinish.y2.toFixed(1)}" stroke="#FFFFFF" stroke-width="2.8" stroke-dasharray="2.5,2.5"/></svg>`;
        });

        const title = document.createElement("span");
        title.className = "track-title";
        title.textContent = `${bpInfo.num} • ${preset.name}`;

        const sub = document.createElement("span");
        sub.className = "track-sub";
        sub.style.cssText = "font-family:SF Mono,Menlo,monospace;font-variant-numeric:tabular-nums;";
        sub.textContent = `${bpInfo.km} • ${bpInfo.turns}T • ${bpInfo.shortDir}`;

        btn.append(bpWrap, title, sub);
      } else {
        const preview = document.createElement("canvas");
        preview.className = "track-preview";
        preview.width = 320;
        preview.height = 136;
        this.drawTrackPreview(preview, preset);

        const img = document.createElement("img");
        img.className = "track-preview";
        img.alt = `${preset.name} circuit map`;
        img.src = preview.toDataURL("image/png");

        const title = document.createElement("span");
        title.className = "track-title";
        title.textContent = `${preset.name} (${preset.country})`;

        const sub = document.createElement("span");
        sub.className = "track-sub";
        sub.textContent = preset.tagline;

        btn.append(img, title, sub);
      }
      btn.addEventListener("click", () => this.selectTrack(preset.id));
      this.trackGridEl.appendChild(btn);
    }

    this.syncSelectorHighlights();
  }

  private toggleSession(id: SessionType): void {
    const enabledCount = SESSION_ORDER.filter((s) => this.enabledSessions[s]).length;
    if (this.enabledSessions[id] && enabledCount <= 1) {
      return; // Keep at least one session active
    }
    this.enabledSessions[id] = !this.enabledSessions[id];
    this.syncSelectorHighlights();
  }

  private drawTrackPreview(canvas: HTMLCanvasElement, preset: TrackSpec): void {
    const tempTrack = new Track(preset);
    const ctx = canvas.getContext("2d")!;
    const w = canvas.width;
    const h = canvas.height;
    const pad = 18;
    const spanX = Math.max(tempTrack.maxX - tempTrack.minX, 1);
    const spanZ = Math.max(tempTrack.maxZ - tempTrack.minZ, 1);
    const scale = Math.min((w - pad * 2) / spanX, (h - pad * 2) / spanZ);
    const offX = (w - spanX * scale) * 0.5;
    const offY = (h - spanZ * scale) * 0.5;

    const toPx = (x: number, z: number): [number, number] => [
      offX + (x - tempTrack.minX) * scale,
      offY + (z - tempTrack.minZ) * scale,
    ];

    // High-contrast terrain backdrop matching each circuit's environment & surface
    const hex = (n: number) => `#${n.toString(16).padStart(6, "0")}`;
    const isSnow = preset.surfaceType === "snow";
    const isGravel = preset.surfaceType === "gravel" || preset.surfaceType === "dirt";
    ctx.fillStyle = isSnow ? "#1e293b" : isGravel ? "#3b2d1f" : hex(preset.groundColor);
    ctx.fillRect(0, 0, w, h);

    // Subtle aerial shading / water / frosted Nordic vignette
    const grad = ctx.createRadialGradient(w * 0.5, h * 0.5, 10, w * 0.5, h * 0.5, w * 0.7);
    grad.addColorStop(0, isSnow ? "rgba(186,230,253,0.16)" : "rgba(255,255,255,0.08)");
    grad.addColorStop(1, "rgba(0,0,0,0.46)");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    if (preset.scenery === "coastal_harbor") {
      ctx.fillStyle = "rgba(14, 116, 144, 0.55)";
      ctx.fillRect(0, h * 0.62, w, h * 0.38);
    }

    const traceLoop = () => {
      ctx.beginPath();
      tempTrack.points.forEach((pt, i) => {
        const [px, py] = toPx(pt.x, pt.z);
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.closePath();
    };

    ctx.lineJoin = "round";
    ctx.lineCap = "round";

    // Runoff / snowbank / gravel shoulder
    traceLoop();
    ctx.strokeStyle = isSnow
      ? "rgba(147, 197, 253, 0.55)"
      : isGravel
        ? "rgba(180, 125, 72, 0.72)"
        : "rgba(194, 163, 117, 0.75)";
    ctx.lineWidth = 15;
    ctx.stroke();

    // Outer kerb / snow-edge accent
    traceLoop();
    ctx.strokeStyle = isSnow ? "#0ea5e9" : hex(preset.kerbColorA);
    ctx.lineWidth = 11;
    ctx.stroke();

    // Roadbed / packed snow / gravel ribbon
    traceLoop();
    ctx.strokeStyle = isSnow ? "#0f172a" : hex(preset.asphaltColor);
    ctx.lineWidth = 8.5;
    ctx.stroke();

    // Crisp centerline highlight on snow stages (zero white-on-white)
    if (isSnow) {
      traceLoop();
      ctx.strokeStyle = "#f0f9ff";
      ctx.lineWidth = 2.0;
      ctx.stroke();
    }

    // DRS zones highlight
    ctx.strokeStyle = "#22c55e";
    ctx.lineWidth = 3.0;
    for (const [s, e] of preset.drsZones) {
      ctx.beginPath();
      let started = false;
      for (const pt of tempTrack.points) {
        if (pt.progress >= s && pt.progress <= e) {
          const [px, py] = toPx(pt.x, pt.z);
          if (!started) {
            ctx.moveTo(px, py);
            started = true;
          } else {
            ctx.lineTo(px, py);
          }
        }
      }
      ctx.stroke();
    }

    // Pit lane strip
    ctx.strokeStyle = "#facc15";
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    let pitStarted = false;
    for (const pt of tempTrack.points) {
      if (tempTrack.pit.inZone(pt.progress)) {
        const [px, py] = toPx(pt.x - pt.nx * (preset.halfWidth + 5.2), pt.z - pt.nz * (preset.halfWidth + 5.2));
        if (!pitStarted) {
          ctx.moveTo(px, py);
          pitStarted = true;
        } else {
          ctx.lineTo(px, py);
        }
      }
    }
    ctx.stroke();

    // Start/finish marker
    const sPt = tempTrack.pointAtProgress(0);
    const [sx, sy] = toPx(sPt.x, sPt.z);
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.arc(sx, sy, 4.2, 0, Math.PI * 2);
    ctx.fill();
  }

  private lapPrizeMultiplier(): number {
    return 1 + (this.gpLaps - 20) / 15;
  }

  private buildTeamStrategyText(): string {
    const laps = this.phase.kind === "title" ? this.gpLaps : this.totalLaps;
    const pitLap = Math.max(1, Math.min(Math.max(1, laps - 1), Math.round(laps * 0.45)));
    if ((this.weatherMode === "random" || this.weatherMode === "chaos") && this.phase.kind === "title") {
      return `Random Weather active — prepare Dry (Soft → Medium, Lap ${pitLap}) or Wet/Inter crossover strategy.`;
    }
    if (this.weather === "wet") {
      return `Heavy Rain: Start on WET tires, watch for drying line to INTER around Lap ${pitLap}.`;
    }
    if (this.weather === "damp") {
      return `Damp Track: Start on INTERMEDIATE tires, pit around Lap ${pitLap} for fresh Inters or Mediums.`;
    }
    if (laps <= 3) {
      return `Sprint (${laps} Laps): Start on SOFT for peak launch grip; no-stop to the flag, or switch to MEDIUM if deg spikes.`;
    }
    return `Dry 1-Stop: Start on SOFT for grip, pit on Lap ${pitLap} for MEDIUM to the finish.`;
  }

  private teamOrderBar: HTMLDivElement | null = null;

  private aiTeammate(): Car | null {
    const p = this.cars[this.playerIdx];
    if (!p || this.gameMode !== "team_career" || this.mpActiveRoom || this.phase.kind !== "active") return null;
    return this.cars.find((c, i) => i !== this.playerIdx && c.team.id === p.team.id && !c.finished) ?? null;
  }

  private issueTeamOrder(n: number) {
    const tm = this.aiTeammate();
    if (!tm) return;
    this.lastTeamOrderSlot = n;
    this.lastTeamOrderMs = typeof performance !== "undefined" ? performance.now() : Date.now();
    if (n === 1 || n === 2) {
      tm.teamOrder = n === 1 ? "push" : "conserve";
      tm.yieldSecs = 0;
    } else if (n === 3) {
      tm.pitRequested = true;
      tm.nextTireCompound = pickTyre(this.weather, this.totalLaps, this.totalLaps - tm.completedLaps);
    } else {
      tm.yieldSecs = 10;
    }
    this.announceRadio(`Teammate: ${["push now", "save fuel and ERS", "box this lap", "let me through"][n - 1]}.`);
  }

  private updateTeamOrders(dt: number) {
    const tm = this.aiTeammate();
    if (this.teamOrderBar) this.teamOrderBar.style.display = "none";
    if (tm && !this.paused) tm.yieldSecs = Math.max(0, tm.yieldSecs - dt);
  }

  /** Menu choices survive reloads, independently of the race autosave. */
  private static readonly PREFS_KEY = "f1_3d_gp_prefs_v1";
  private static readonly PREF_FIELDS = [
    "gameMode", "vehicleClass", "selectedCarId", "selectedRacerSlot", "selectedTrackId", "selectedTire",
    "weatherMode", "forecastAccuracy", "aiDifficulty", "gpLaps", "simpleLaps", "lapsByMode", "raceRules",
    "playerSetup", "enabledSessions", "practiceCount", "practiceDurationMins", "qualiCount",
    "qualiDurationMins", "racingLineVisible",
  ];
  private lapsByMode: Partial<Record<GameMode, number>> = {};

  private leftMenu = false;

  private inMenu(): boolean {
    return (this.phase.kind === "title" || this.phase.kind === "career_hq") && !this.mpActiveRoom;
  }

  /** Drop missing, mistyped or outdated values so the default applies instead. */
  private validPref(key: string, v: unknown): boolean {
    const current = (this as unknown as Record<string, unknown>)[key];
    if (v === undefined || v === null) return false;
    if (key === "selectedCarId") return typeof v === "string" && getCarSpec(v as CarModelId)?.id === v;
    if (key === "selectedTrackId") return v === "custom_creator" || getTrackPreset(v as TrackId)?.id === v;
    if (key === "gpLaps" || key === "simpleLaps") return Number.isInteger(v) && (v as number) >= 1 && (v as number) <= 100;
    return typeof v === typeof current;
  }

  private savePrefs(): void {
    // Resumed, multiplayer and special sessions must not overwrite the menu choices
    if (!this.inMenu()) return;
    const self = this as unknown as Record<string, unknown>;
    try {
      localStorage.setItem(F1Game.PREFS_KEY, JSON.stringify(Object.fromEntries(F1Game.PREF_FIELDS.map((k) => [k, self[k]]))));
    } catch {
      /* storage unavailable */
    }
  }

  private applyModeLaps(): void {
    if (!this.mpActiveRoom) this.raceRules.customLaps = this.lapsByMode[this.gameMode] ?? null;
    this.syncRaceRulesUI();
  }

  private loadPrefs(): void {
    try {
      const p = JSON.parse(localStorage.getItem(F1Game.PREFS_KEY) ?? "null") as Record<string, unknown> | null;
      if (p) {
        const self = this as unknown as Record<string, unknown>;
        for (const k of F1Game.PREF_FIELDS) if (this.validPref(k, p[k])) self[k] = p[k];
        this.loadTrack(
          this.selectedTrackId === "custom_creator"
            ? buildCreatorTrackSpec(this.creatorProject)
            : getTrackPreset(this.selectedTrackId)
        );
        this.applyModeLaps();
        this.syncSelectorHighlights();
        this.syncSetupUI();
      }
    } catch {
      /* ignore a corrupt entry */
    }
  }

  private restorePrefs(): void {
    this.loadPrefs();
    this.initWeatherDebug();
    const lapSliders = ["custom-laps-slider", "career-laps-slider", "ws-laps-slider", this.gpLapsSlider.id, this.simpleLapsSlider.id];
    document.addEventListener("input", (e) => {
      const el = e.target as HTMLInputElement;
      if (lapSliders.includes(el.id) && !this.mpActiveRoom) {
        const laps = Math.max(1, Number(el.value) || 1);
        this.lapsByMode[this.gameMode] = laps;
        if (this.gameMode === "simple_race") this.simpleLaps = Math.max(3, laps);
        else this.gpLaps = laps;
        this.applyModeLaps();
      }
      this.savePrefs();
    });
    document.addEventListener("click", () =>
      setTimeout(() => {
        if (this.phase.kind === "title") this.applyModeLaps();
        this.savePrefs();
      }, 0)
    );
    window.addEventListener("beforeunload", () => this.savePrefs());
  }

  private static newSeed(): number {
    const forced = typeof location !== "undefined" ? Number(new URLSearchParams(location.search).get("wxseed")) : 0;
    return forced > 0 ? Math.floor(forced) : 1 + Math.floor(Math.random() * 999_999);
  }

  private weatherConfig() {
    // Challenge is always wet and the creator uses its own preset, without touching the saved choice.
    const m = this.gameMode === "challenge" ? "wet"
      : this.gameMode === "creator" ? weatherPresetToTrackWeather(this.creatorProject.weather.preset)
      : this.weatherMode;
    return {
      seed: this.weatherSeed,
      trackId: this.selectedTrackId,
      model: m === "chaos" ? ("chaos" as const) : ("realistic" as const),
      accuracy: this.forecastAccuracy,
      fixed: m === "dry" || m === "damp" || m === "wet" ? m : null,
    };
  }

  /** (Re)builds the weekend from the current seed and settings. Same inputs, same weather. */
  private rollWeatherIfRandom(): void {
    this.wx = new WeekendWeather(this.weatherConfig());
    this.weather = this.wx.surface;
    this.strategists.clear();
    this.wxAlertQueue = [];
  }

  private wxNow(): WeekendWeather {
    if (!this.wx || this.wx.config.trackId !== this.selectedTrackId) this.rollWeatherIfRandom();
    return this.wx!;
  }

  private startSessionWeather(gameSeconds: number): void {
    const wx = this.wxNow();
    this.wxSessionSecs = gameSeconds;
    wx.startSession(this.currentSession(), gameSeconds);
    this.weather = wx.surface;
    this.wxDrsDisabled = wx.condition.drsDisabled;
    this.wxAlertQueue = [];
    this.strategists.clear(); // cars are respawned each session
  }

  private strategistOf(car: Car): Strategist {
    let s = this.strategists.get(car);
    if (!s) {
      s = strategistFor(this.weatherSeed, car.name);
      // Parc fermé: wing is chosen for the race when qualifying starts, on that morning's forecast.
      const raceRisk = this.wxNow().weekend.days.sun.rainChancePct / 100;
      s.wetSetup = raceRisk > 0.3 + s.risk * 0.45;
      if (s.wetSetup) car.setup = { ...car.setup, downforce: Math.min(10, car.setup.downforce + 2) };
      this.strategists.set(car, s);
    }
    return s;
  }

  /** AI pit walls judge the road and the radar, each with its own nerve, and can get it wrong. */
  private runWeatherStrategy(wx: WeekendWeather): void {
    if (this.mpActiveRoom && !this.mpIsHost) return;
    const c = wx.condition;
    const next = wx.forecast()[0];
    const lapSecs = this.track.totalLen / 55;
    for (const car of this.cars) {
      if (car.isPlayer || car.isRemoteControlled || car.pitting || car.finished) continue;
      const s = this.strategistOf(car);
      const call = aiTyreCall(s, {
        nowMins: wx.clockMins,
        compound: car.tireCompound,
        lineWetness: c.lineWetness,
        raining: c.rain > 0.05,
        rainInMins: next && next.inMins > 0 ? next.inMins : null,
        rainProbability: next?.probability ?? 0,
        rainStopsInMins: next && next.inMins <= 0 ? next.endsInMins : null,
        lapMins: wx.toWeatherMins(lapSecs),
        lapsLeft: this.currentMeta().isTimed ? 10 : this.totalLaps - car.lap + 1,
      });
      if (!call) continue;
      car.nextTireCompound = call;
      if (car.waitingInGarage) car.setTireCompound(call);
      else car.pitRequested = true;
      s.pending = null;
    }
  }

  /** Once per frame: advance the sky and road, then hand each car the grip under it. */
  private stepWeather(dt: number): void {
    const wx = this.wxNow();
    const kind = this.phase.kind;
    const running = !this.paused && (kind === "active" || kind === "garage");
    const gameDt = this.currentMeta().isTimed ? dt * this.sessionTimeScale : dt;
    if (running) wx.update(gameDt, this.cars.filter((c) => !c.waitingInGarage).length);
    const c = wx.condition;
    const prev = this.weather;
    this.weather = wx.surface;
    this.track.setRoadWetness(c.wetness, c.lineWetness, c.standingWater);
    for (const car of this.cars) {
      // The drying line only helps a car that is on it; AI drivers are taken to follow it.
      let off = 0;
      if (car.isPlayer) {
        const q = this.track.query(car.x, car.z, car.trackY);
        const lateral = (car.x - q.closestX) * q.nx + (car.z - q.closestZ) * q.nz;
        off = Math.max(0, Math.min(1, (Math.abs(lateral - this.track.racingLineAt(q.progress)) - 2) / 2));
      }
      car.surfaceWeather = {
        wetness: c.lineWetness + (c.wetness - c.lineWetness) * off,
        standing: c.standingWater * (car.isPlayer ? 0.35 + 0.65 * off : 0.4),
        trackC: c.trackC,
      };
      car.drsBanned = c.drsDisabled;
      car.weatherManaged = !car.isPlayer && !car.isRemoteControlled && !(this.mpActiveRoom && !this.mpIsHost);
    }
    if (!running) return;

    if (c.drsDisabled !== this.wxDrsDisabled) {
      this.wxDrsDisabled = c.drsDisabled;
      if (this.vehicleClass === "f1") this.wxAlertQueue.push(c.drsDisabled ? "Race control: DRS disabled, wet track." : "Race control: DRS enabled again.");
    }
    this.wxTick -= dt;
    if (this.wxTick <= 0) {
      this.wxTick = 0.5;
      this.runWeatherStrategy(wx);
      this.wxAlertQueue.push(...wx.pollAlerts());
    }
    if (this.wxAlertQueue.length && this.engineerTimer <= 0) this.announceRadio(this.wxAlertQueue.shift()!);

    if (this.weather !== prev) {
      // Suggest the matching tyre without overwriting a manual choice.
      const recommended: TireCompound = this.weather === "wet" ? "wet" : this.weather === "damp" ? "inter" : "medium";
      if (!this.playerChosePitTire) {
        this.nextPitTire = recommended;
        const pCar = this.cars[this.playerIdx];
        if (pCar) pCar.nextTireCompound = recommended;
      }
      if (kind === "garage") this.syncGarageWeather();
    }
  }

  /** Telemetry for debugging: window.f1Weather.snapshot(), and ?wxdebug=1 for an on-screen readout. */
  private initWeatherDebug(): void {
    const w = window as unknown as { f1Weather?: unknown };
    w.f1Weather = {
      snapshot: () => this.wxNow().snapshot(),
      weekend: () => this.wxNow().weekend,
      seed: () => this.weatherSeed,
      replay: (seed: number) => {
        this.weatherSeed = seed;
        this.rollWeatherIfRandom();
        this.startSessionWeather(this.wxSessionSecs);
        return this.wxNow().snapshot();
      },
    };
    if (!new URLSearchParams(location.search).has("wxdebug")) return;
    const box = document.createElement("pre");
    box.id = "wx-debug";
    box.style.cssText = "position:fixed;left:8px;top:110px;z-index:9999;margin:0;padding:8px;font:11px/1.4 monospace;background:#000b;color:#7fffd4;pointer-events:none";
    document.body.appendChild(box);
    setInterval(() => {
      const t = this.wxNow().snapshot();
      box.textContent = [
        `seed ${t.seed} (${t.model}, ${t.accuracy})`,
        `${t.session} +${t.clockMins} min • ${t.sky}`,
        `wet ${t.wetnessPct}% line ${t.lineWetnessPct}% drying-line ${t.dryingLinePct}% standing ${t.standingWaterPct}%`,
        `track ${t.trackC}°C air ${t.airC}°C • DRS ${t.drs}`,
        t.next ? `next: ${t.next.sky} in ${t.next.inMins} min` : "next: none",
      ].join("\n");
    }, 500);
  }

  /** Friday to Sunday at a glance, for the weekend setup screen. */
  private renderWeekendForecast(): void {
    const el = document.getElementById("ws-forecast");
    if (!el) return;
    const weekend = generateWeekend(this.weatherConfig());
    const names = { fri: "FRI • Practice", sat: "SAT • Qualifying", sun: "SUN • Race" };
    const icons = ["☀", "🌤", "☁", "🌦", "🌧"];
    const exact = this.forecastAccuracy === "perfect";
    el.innerHTML = DAYS.map((day) => {
      const plan = weekend.days[day];
      // Perfect shows what will happen; approximate shows only what the radar expects.
      const showers = exact ? plan.showers.map((x) => ({ ...x, probability: 1 })) : plan.forecast;
      const strip = [0.05, 0.3, 0.55, 0.8].map((f) => {
        const minute = f * plan.minutes;
        const wet = showers.find((x) => minute >= x.start - 8 && minute <= x.end + 8);
        const level = exact ? levelAt(plan, minute) : wet ? wet.peak : Math.min(2, levelAt(plan, minute));
        return `<span title="${SKY_LABEL[SKY_STATES[level]]}">${icons[level]}</span>`;
      }).join("");
      const windows = showers.length
        ? showers.map((x) => `${x.peak === 4 ? "heavy" : "light"} ${exact ? "" : "~"}${x.start}-${x.end} min${exact ? "" : ` (${Math.round(x.probability * 100)}%)`}`).join(", ")
        : "no rain expected";
      return `<div class="ws-fc-day"><strong>${names[day]}</strong><div class="ws-fc-icons">${strip}</div><div>Rain ${plan.rainChancePct}%</div><small>${windows}</small></div>`;
    }).join("");
    const note = document.getElementById("ws-climate");
    if (note) note.textContent = weekend.config.fixed ? "Fixed conditions" : climateFor(this.selectedTrackId, weekend.config.model).label;
    const seed = document.getElementById("ws-seed") as HTMLInputElement | null;
    if (seed && document.activeElement !== seed) seed.value = String(this.weatherSeed);
  }

  private launchSeq = 0;

  private launchSelectedMode(): void {
    this.pendingSavedGame = null;
    this.mmResumeBanner?.classList.add("hidden");
    this.paused = false;
    const seq = ++this.launchSeq;
    const mode = this.gameMode;
    preloadSessionAssets(this.vehicleClass, () => {
      if (seq !== this.launchSeq || this.phase.kind !== "title") return;
      if (mode === "creator") {
        this.openCreatorStudio();
      } else if (mode === "team_career" || mode === "driver_only") {
        // Resume an active career season (including Round 1 / mid-weekend Sprint -> GP);
        // "New" on the profile screen still starts over.
        const save = SaveManager.loadCareerSlots()[this.selectedProfileSlot - 1];
        if (save.occupied && save.gameMode === mode) {
          this.loadProfileSlot(this.selectedProfileSlot, false);
        } else {
          this.startCareerSeason();
        }
      } else if (mode === "time_trial" || mode === "free_roam") {
        this.startWeekend();
      } else {
        this.openWeekendSetup();
      }
    });
  }

  private getMaxLapsFor305km(): number {
    const fiaLapsByTrack: Record<string, number> = {
      monza_park: 53, // 5.793 km * 53 = 307.0 km
      yas_twilight: 58, // 5.281 km * 58 = 306.3 km
      monte_azur: 78, // 3.337 km * 78 = 260.3 km (FIA Monaco rule)
      sakura_alps: 53, // 5.807 km * 53 = 307.8 km
      silver_moor: 52, // 5.891 km * 52 = 306.3 km
      inter_hills: 71, // 4.309 km * 71 = 305.9 km
      spa_francorchamps: 44, // 7.004 km * 44 = 308.2 km
      red_bull_ring: 71, // 4.318 km * 71 = 306.5 km
      marina_bay: 62, // 4.928 km * 62 = 305.5 km
    };
    const known = fiaLapsByTrack[this.track.spec.id];
    if (known) return known;
    const estKm = Math.max(3.3, Math.min(7.5, this.track.totalLen / 380));
    return Math.max(10, Math.min(85, Math.ceil(305 / estKm)));
  }

  private syncSelectorHighlights(): void {
    const maxLaps = this.getMaxLapsFor305km();
    this.gpLapsSlider.max = String(maxLaps);
    this.simpleLapsSlider.max = String(maxLaps);
    this.gpLaps = Math.min(this.gpLaps, maxLaps);
    this.simpleLaps = Math.min(this.simpleLaps, maxLaps);
    this.gpLapsSlider.value = String(this.gpLaps);
    this.gpLapsVal.textContent = `${this.gpLaps} / ${maxLaps} Laps (305 km) • ${this.lapPrizeMultiplier().toFixed(1)}x Prize`;
    this.simpleLapsSlider.value = String(this.simpleLaps);
    this.simpleLapsVal.textContent = `${this.simpleLaps} / ${maxLaps} Laps (305 km)`;
    document.querySelectorAll<HTMLElement>("[data-class]").forEach((el) => {
      el.classList.toggle("selected", el.dataset.class === this.vehicleClass);
    });
    this.syncRulebookBadge();
    document.querySelectorAll<HTMLElement>("[data-mode]").forEach((el) => {
      el.classList.toggle("selected", el.dataset.mode === this.gameMode);
    });
    const isChamp = this.gameMode === "team_career" || this.gameMode === "driver_only";
    const isSimple = this.gameMode === "simple_race";
    this.trackSelectorSection.classList.toggle("hidden", isChamp);
    this.careerSeasonNote.classList.toggle("hidden", this.gameMode !== "team_career");
    this.racerSlotRow.classList.toggle("hidden", this.gameMode !== "team_career");
    this.simpleCoinsPanel.classList.toggle("hidden", !isSimple);
    this.weekendSessionsSection.classList.toggle("hidden", isSimple);
    this.gpLapsRow.classList.toggle("hidden", isSimple);
    if (isSimple) {
      this.renderSimpleUpgrades();
    }

    const spec = getCarSpec(this.selectedCarId);
    this.btnRacer1.textContent = `Racer 1: ${spec.driverName} #${carNo(spec)}`;
    this.btnRacer2.textContent = `Racer 2: ${spec.driver2Name} #${carNo(spec, spec.car2Number)}`;
    this.btnRacer1.style.borderColor = this.selectedRacerSlot === 1 ? "#facc15" : "";
    this.btnRacer1.style.background =
      this.selectedRacerSlot === 1 ? "rgba(250, 204, 21, 0.18)" : "";
    this.btnRacer2.style.borderColor = this.selectedRacerSlot === 2 ? "#facc15" : "";
    this.btnRacer2.style.background =
      this.selectedRacerSlot === 2 ? "rgba(250, 204, 21, 0.18)" : "";

    this.strategyBanner.classList.remove("hidden");
    this.strategyText.textContent = this.buildTeamStrategyText();

    this.sessionTogglesEl.querySelectorAll<HTMLElement>(".session-chip").forEach((el) => {
      const id = el.dataset.sessionId as SessionType;
      el.classList.toggle("active", !!this.enabledSessions[id]);
    });
    if (this.tireGridEl) {
      this.tireGridEl.querySelectorAll<HTMLElement>("[data-tire-id]").forEach((el) => {
        const active = el.dataset.tireId === this.selectedTire;
        el.style.borderColor = active ? "#facc15" : "";
        el.style.background = active ? "rgba(250, 204, 21, 0.18)" : "";
      });
    }
    this.weatherGridEl.querySelectorAll<HTMLElement>("[data-weather-id]").forEach((el) => {
      const active = el.dataset.weatherId === this.weatherMode;
      el.style.borderColor = active ? "#22d3ee" : "";
      el.style.background = active ? "rgba(34, 211, 238, 0.18)" : "";
    });
    this.renderF1DifficultyCards(this.aiDifficulty);
    this.carGridEl.querySelectorAll<HTMLElement>(".car-option").forEach((el) => {
      el.classList.toggle("selected", el.dataset.carId === this.selectedCarId);
      el.dataset.modelMode = getVehicleQuality();
    });
    this.trackGridEl.querySelectorAll<HTMLElement>(".track-option").forEach((el) => {
      el.classList.toggle("selected", el.dataset.trackId === this.selectedTrackId);
    });
    this.syncRaceRulesUI();
  }

  private refreshCarSelector(): void {
    for (const spec of CAR_CATALOG) {
      const btn = this.carGridEl?.querySelector<HTMLElement>(`[data-car-id="${spec.id}"]`);
      if (!btn) continue;
      btn.style.setProperty("--team-color", `#${spec.primaryHex.toString(16).padStart(6, "0")}`);
      const [team, num] = Array.from(btn.querySelectorAll(".car-option-top span"));
      const meta = btn.querySelector(".car-meta");
      if (team) team.textContent = spec.teamName;
      if (num) num.textContent = `#${carNo(spec)}`;
      if (meta) meta.textContent = `${spec.carCode} \u2022 ${spec.aeroTag}`;
    }
  }

  private syncAllVehicleQualityButtons(): void {
    const q = getVehicleQuality();
    document.querySelectorAll<HTMLElement>("[data-car-quality]").forEach((btn) => {
      const active = btn.dataset.carQuality === q;
      btn.classList.toggle("active", active);
      btn.classList.toggle("secondary", !active);
    });
    document.querySelectorAll<HTMLElement>("[data-menu-vqual]").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.menuVqual === q);
    });
    this.carGridEl?.querySelectorAll<HTMLElement>(".car-option").forEach((el) => {
      el.dataset.modelMode = q;
    });
    const curPause = useTelemetryStore.getState().pauseState;
    if (curPause.vehicleQuality !== q) {
      useTelemetryStore.getState().syncTelemetry({
        pauseState: { ...curPause, vehicleQuality: q },
      });
    }
  }

  private applyVehicleQuality(next: "blender" | "normal"): void {
    const changed = getVehicleQuality() !== next;
    setVehicleQuality(next);
    this.syncAllVehicleQualityButtons();
    if (!changed && next === "normal") return;

    const rebuildAll = (): void => {
      if (this.phase.kind === "title") {
        this.spawnGrid(null, false);
      } else {
        for (const c of this.cars) {
          c.rebuildVisual(this.mats);
        }
      }
      this.safetyCar.rebuildVisual();
    };

    if (next === "blender") {
      // Immediately switch any already-cached cars, and preload missing GLBs for the active class
      rebuildAll();
      if (this.phase.kind === "title") {
        preloadPreviewVehicle(this.vehicleClass, this.selectedCarId, () => {
          if (this.phase.kind === "title") rebuildAll();
        });
      }
      preloadSessionAssets(this.vehicleClass, () => {
        if (getVehicleQuality() === "blender") rebuildAll();
      });
    } else {
      rebuildAll();
    }
  }

  private selectCar(id: CarModelId): void {
    if (this.selectedCarId === id) return;
    this.selectedCarId = id;
    this.syncSelectorHighlights();
    this.spawnGrid(null, false);
    if (getVehicleQuality() === "blender") {
      preloadPreviewVehicle(this.vehicleClass, this.selectedCarId, () => {
        if (this.phase.kind === "title") this.spawnGrid(null, false);
      });
    }
  }

  private selectTrack(id: TrackId): void {
    if (this.selectedTrackId === id) return;
    this.selectedTrackId = id;
    useTelemetryStore.getState().setSelectedTrackId(id);
    this.syncSelectorHighlights();
    this.loadTrack(getTrackPreset(id));
  }

  private loadTrack(trackSpec: TrackSpec): void {
    if (this.engine && this.trackGroup) {
      this.engine.scene.remove(this.trackGroup);
      disposeGeometries(this.trackGroup);
    }
    if (this.engine && this.pitCrew) {
      this.engine.scene.remove(this.pitCrew.group);
      disposeGeometries(this.pitCrew.group);
    }
    if (this.engine && this.racingLineMesh) {
      this.engine.scene.remove(this.racingLineMesh);
      this.racingLineMesh.geometry.dispose();
    }

    this.builtRoster = rosterKey(this.vehicleClass);
    this.track = new Track(trackSpec);
    this.buildRadarCache();
    this.trackGroup = this.track.buildSceneObjects(this.mats);
    this.pitCrew = new PitCrewManager(this.track, this.mats);
    this.racingLineMesh = this.track.buildRacingLine();
    this.racingLineMesh.visible = this.racingLineVisible;

    if (this.engine) {
      this.engine.setEnvironment(trackSpec.environment);
      this.engine.scene.add(this.trackGroup);
      this.engine.scene.add(this.pitCrew.group);
      this.engine.scene.add(this.racingLineMesh);
    }

    // Preload and bind the exact real-life Safety Car / Pace Car for this series + venue
    this.safetyCar.setDiscipline(this.vehicleClass, trackSpec.id);

    this.spawnGrid(null, false);
    this.rebuildMarioKartProps();
  }

  private buildFull22GridEntries(): GridEntry[] {
    const playerSpec =
      this.gameMode === "creator"
        ? this.buildCustomCarSpec()
        : getCarSpec(this.selectedCarId);
    const playerSeat: 1 | 2 =
      this.mpActiveRoom || this.gameMode === "team_career"
        ? this.selectedRacerSlot
        : 1;
    const playerDriverLabel =
      this.gameMode === "creator"
        ? `YOU (${this.creatorProject.driver.driverName})`
        : playerSeat === 2
          ? `YOU (${playerSpec.driver2Name})`
          : `YOU (${playerSpec.driverName})`;

    const all: Array<GridEntry & { pace: number }> = [];
    for (const spec of CAR_CATALOG) {
      const s1IsPlayer = spec.id === playerSpec.id && playerSeat === 1;
      const s2IsPlayer = spec.id === playerSpec.id && playerSeat === 2;
      all.push({
        teamId: spec.id,
        seat: 1,
        isPlayer: s1IsPlayer,
        name: s1IsPlayer ? playerDriverLabel : spec.driverName,
        pace: s1IsPlayer ? 99 : seatPace(spec, 1),
      });
      all.push({
        teamId: spec.id,
        seat: 2,
        isPlayer: s2IsPlayer,
        name: s2IsPlayer ? playerDriverLabel : spec.driver2Name,
        pace: s2IsPlayer ? 98.5 : seatPace(spec, 2),
      });
    }
    all.sort((a, b) => b.pace - a.pace);
    const maxCount = Math.max(2, Math.min(22, this.activeGridCount));
    const trimmed = all.slice(0, maxCount);
    // Restore realistic pace ordering for starting grid after pinning player/partner team
    return trimmed.map(({ teamId, seat, isPlayer, name }) => ({ teamId, seat, isPlayer, name }));
  }

  private spawnGrid(orderEntries: GridEntry[] | null, rollingStart: boolean): void {
    // Pit boxes and garages are coloured when the track is built, so rebuild on a roster change.
    if (this.track && this.builtRoster !== rosterKey(this.vehicleClass)) this.loadTrack(this.track.spec);
    if (this.engine) {
      for (const c of this.cars) {
        c.removeFrom(this.engine.scene);
        disposeGeometries(c.root);
      }
    }

    const playerSpec =
      this.gameMode === "creator"
        ? this.buildCustomCarSpec()
        : getCarSpec(this.selectedCarId);
    const entries =
      orderEntries && orderEntries.length > 0
        ? orderEntries
        : this.buildFull22GridEntries();

    this.cars = entries.map((entry, slot) => {
      const spec =
        entry.isPlayer && this.gameMode === "creator"
          ? playerSpec
          : getCarSpec(entry.teamId);
      const aiTire = pickTyre(this.weather, this.totalLaps, this.totalLaps, this.currentMeta().isTimed);
      const car = new Car(
        entry.name,
        entry.isPlayer,
        carSpecForSeat(spec, entry.seat),
        slot,
        this.track,
        this.mats,
        entry.isPlayer ? this.selectedTire : aiTire,
        this.vehicleClass,
        entry.seat
      );
      car.seat = entry.seat;
      car.onPenaltyServed = (seconds, stopAndGo) => {
        const res = this.raceControlManager.penalties.markPitPenaltyServed(slot, stopAndGo);
        car.penaltySeconds = this.raceControlManager.penalties.getUnservedTimePenaltySeconds(slot);
        if (car.isPlayer && res.message) {
          this.announceRadio(res.message);
          this.showMoment(
            stopAndGo ? "STOP & GO SERVED" : "PENALTY SERVED",
            res.message,
            false
          );
        } else if (car.isPlayer) {
          this.announceRadio(`${seconds}s penalty served.`);
        }
      };
      if (isGtRoster() && !entry.isPlayer) car.stats = gtDriver(entry.teamId, entry.seat);
      car.equalMachinery = this.gameMode === "driver_only";
      car.aiDifficulty = this.aiDifficulty;
      car.aiDifficultyLevel = f1DifficultyLevel(this.aiDifficulty);
      car.aiDifficultyMult =
        this.gameMode === "creator"
          ? this.creatorProject.driver.aiDifficulty
          : AI_DIFFICULTY_MULT[this.aiDifficulty];
      car.teammateTow = this.teammateTow;
      car.physics =
        this.gameMode === "creator"
          ? {
              ...this.creatorProject.physics,
              penaltiesEnabled: this.areFlagsEnabled() && this.creatorProject.race.penaltiesEnabled,
            }
          : {
              ...defaultPhysicsOverrides(),
              penaltiesEnabled: this.areFlagsEnabled(),
            };
      if (entry.isPlayer) {
        car.nextTireCompound = this.nextPitTire;
        car.pitPlan.wingTarget = this.pitWingTarget;
        car.pitPlan.repairWing = this.repairWingMode;
        car.setup = { ...this.playerSetup };
        car.upgrades =
          this.gameMode === "team_career"
            ? { ...this.careerUpgrades }
            : this.gameMode === "simple_race"
              ? { ...this.simpleUpgrades }
              : defaultTeamUpgrades();
      } else if (this.gameMode === "team_career" && spec.id === playerSpec.id) {
        car.upgrades = { ...this.careerUpgrades };
      }
      if (rollingStart) {
        const startProg = (0.70 + slot * (0.28 / Math.max(1, entries.length))) % 1;
        car.setRollingStart(startProg, 48, this.track);
      }
      return car;
    });

    this.playerIdx = this.cars.findIndex((c) => c.isPlayer);
    if (this.playerIdx < 0) this.playerIdx = 0;

    if (this.engine) {
      for (const c of this.cars) {
        c.addTo(this.engine.scene);
      }
    }

    this.raceTime = 0;
  }

  private buildSimpleCoinsControls(): void {
    this.simpleLapsSlider.addEventListener("input", () => {
      this.simpleLaps = Math.max(3, Math.min(50, Number(this.simpleLapsSlider.value) || 3));
      this.simpleLapsVal.textContent = `${this.simpleLaps} Laps`;
      this.strategyText.textContent = this.buildTeamStrategyText();
      this.autoSave();
    });
  }

  private renderSimpleUpgrades(): void {
    this.simpleCoinsPill.textContent = `COINS: 🪙 ${this.racingCoins}`;
    const upgradeCost = 500;
    const refundAmount = 350;
    const defs: Array<{ key: "aeroLevel" | "powerLevel" | "pitLevel"; title: string; desc: string }> = [
      { key: "aeroLevel", title: "Aero & Downforce", desc: "+2.8% cornering grip/lv" },
      { key: "powerLevel", title: "Engine & MGU-K", desc: "+2.2% speed & accel/lv" },
      { key: "pitLevel", title: "Grip & Tire Wear", desc: "-8% tire wear/lv" },
    ];

    this.simpleUpgradesEl.innerHTML = "";
    for (const u of defs) {
      const lv = this.simpleUpgrades[u.key];
      const card = document.createElement("div");
      card.className = "upgrade-card";
      card.innerHTML = `<strong>${u.title} (Lv.${lv}/4)</strong><small>${u.desc}</small>`;

      const actions = document.createElement("div");
      actions.className = "upgrade-actions";

      const upBtn = document.createElement("button");
      upBtn.type = "button";
      upBtn.className = "mini-btn";
      const canUp = lv < 4 && this.racingCoins >= upgradeCost;
      upBtn.textContent = lv >= 4 ? "MAX" : `+ Up (${upgradeCost} 🪙)`;
      upBtn.disabled = !canUp;
      if (!canUp) upBtn.style.opacity = "0.45";
      upBtn.addEventListener("click", () => {
        if (this.simpleUpgrades[u.key] < 4 && this.racingCoins >= upgradeCost) {
          this.racingCoins = this.unlimitedMoney ? 999999 : this.racingCoins - upgradeCost;
          this.simpleUpgrades[u.key] += 1;
          this.spawnGrid(null, false);
          this.renderSimpleUpgrades();
          this.autoSave();
        }
      });

      const downBtn = document.createElement("button");
      downBtn.type = "button";
      downBtn.className = "mini-btn secondary";
      const canDown = lv > 0;
      downBtn.textContent = `- Degrade (+${refundAmount} 🪙)`;
      downBtn.disabled = !canDown;
      if (!canDown) downBtn.style.opacity = "0.45";
      downBtn.addEventListener("click", () => {
        if (this.simpleUpgrades[u.key] > 0) {
          this.simpleUpgrades[u.key] -= 1;
          this.racingCoins += refundAmount;
          this.spawnGrid(null, false);
          this.renderSimpleUpgrades();
          this.autoSave();
        }
      });

      actions.appendChild(upBtn);
      actions.appendChild(downBtn);
      card.appendChild(actions);
      this.simpleUpgradesEl.appendChild(card);
    }
  }

  private openCreatorStudio(): void {
    this.phase = { kind: "creator" };
    this.syncCreatorUI();
    this.renderCreatorTrackCanvas();
    this.updateOverlays();
    this.rebuildMarioKartProps();
  }

  private buildCreatorControls(): void {
    document.querySelectorAll<HTMLElement>("[data-ctab]").forEach((btn) => {
      btn.addEventListener("click", () => {
        this.creatorActiveTab = btn.dataset.ctab ?? "car";
        document.querySelectorAll<HTMLElement>("[data-ctab]").forEach((b) => {
          b.classList.toggle("selected", b.dataset.ctab === this.creatorActiveTab);
        });
        document.querySelectorAll<HTMLElement>("[data-cpanel]").forEach((p) => {
          p.classList.toggle("hidden", p.dataset.cpanel !== this.creatorActiveTab);
        });
        if (this.creatorActiveTab === "track") {
          this.renderCreatorTrackCanvas();
        }
      });
    });

    const bindInput = (id: string, onChange: (val: string, checked: boolean) => void) => {
      const el = document.getElementById(id) as HTMLInputElement | HTMLSelectElement | null;
      if (!el) return;
      const evt = el.tagName === "SELECT" || (el as HTMLInputElement).type === "checkbox" ? "change" : "input";
      el.addEventListener(evt, () => {
        onChange(el.value, (el as HTMLInputElement).checked);
        this.syncCreatorUI();
        this.autoSave();
      });
    };

    bindInput("cr-team-name", (v) => { this.creatorProject.team.teamName = v || "Apex Works"; });
    bindInput("cr-team-nat", (v) => { this.creatorProject.team.nationality = v || "UK"; });
    bindInput("cr-team-sponsor", (v) => { this.creatorProject.team.sponsor = v || "APEX"; });
    bindInput("cr-car-model", (v) => { this.creatorProject.car.bodyStyle = v as CarModelId; });
    bindInput("cr-car-num", (v) => { this.creatorProject.car.carNumber = Math.max(1, Math.min(99, Number(v) || 1)); });
    bindInput("cr-car-tire", (v) => { this.creatorProject.car.tireCompound = v as TireCompound; });
    bindInput("cr-color-primary", (v) => { this.creatorProject.car.primaryHex = v; });
    bindInput("cr-color-secondary", (v) => { this.creatorProject.car.secondaryHex = v; });
    bindInput("cr-color-accent", (v) => { this.creatorProject.car.accentHex = v; });
    bindInput("cr-color-helmet", (v) => { this.creatorProject.car.helmetHex = v; });
    bindInput("cr-df", (v) => { this.creatorProject.car.wingDownforce = Number(v); });
    bindInput("cr-power", (v) => { this.creatorProject.car.enginePower = Number(v); });

    bindInput("cr-track-name", (v) => { this.creatorProject.track.name = v || "Custom Circuit"; });
    bindInput("cr-track-country", (v) => { this.creatorProject.track.country = v || "Custom GP"; });
    bindInput("cr-track-width", (v) => { this.creatorProject.track.halfWidth = Number(v); });
    bindInput("cr-track-drs", (_v, c) => { this.creatorProject.track.drsEnabled = c; });
    bindInput("cr-track-pits", (_v, c) => { this.creatorProject.track.includePitAndStands = c; });

    bindInput("cr-driver-name", (v) => { this.creatorProject.driver.driverName = v || "Custom Driver"; });
    bindInput("cr-ai-diff", (v) => { this.creatorProject.driver.aiDifficulty = Number(v); });
    bindInput("cr-ai-agg", (v) => { this.creatorProject.driver.aiAggression = Number(v); });
    bindInput("cr-team-budget", (v) => { this.creatorProject.team.budgetMillions = Math.max(1, Number(v) || 10); });

    bindInput("cr-race-track", (v) => {
      if (v === "custom_creator") {
        this.creatorProject.race.useCustomTrack = true;
      } else {
        this.creatorProject.race.useCustomTrack = false;
        this.creatorProject.race.builtinTrackId = v as TrackId;
      }
    });
    bindInput("cr-race-laps", (v) => { this.creatorProject.race.laps = Math.max(1, Math.min(50, Number(v) || 5)); });
    bindInput("cr-weather-preset", (v) => { this.creatorProject.weather.preset = v as WeatherPreset; });
    bindInput("cr-time-of-day", (v) => { this.creatorProject.weather.timeOfDay = v as TimeOfDay; });
    bindInput("cr-race-quali", (_v, c) => { this.creatorProject.race.includeQualifying = c; });
    bindInput("cr-race-sprint", (_v, c) => { this.creatorProject.race.includeSprint = c; });
    bindInput("cr-race-sc", (_v, c) => { this.creatorProject.race.safetyCarEnabled = c; });
    bindInput("cr-race-pit", (_v, c) => { this.creatorProject.race.mandatoryPit = c; });

    bindInput("cr-phys-grip", (v) => { this.creatorProject.physics.gripMult = Number(v); });
    bindInput("cr-phys-eng", (v) => { this.creatorProject.physics.engineMult = Number(v); });
    bindInput("cr-phys-df", (v) => { this.creatorProject.physics.downforceMult = Number(v); });
    bindInput("cr-phys-wear", (v) => { this.creatorProject.physics.tireWearMult = Number(v); });
    bindInput("cr-phys-steer", (v) => { this.creatorProject.physics.steeringResponse = Number(v); });
    bindInput("cr-phys-penalties", (_v, c) => { this.creatorProject.race.penaltiesEnabled = c; });

    // Track Canvas Interaction
    let draggingIdx = -1;
    const toWorld = (e: MouseEvent): [number, number] => {
      const rect = this.creatorCanvas.getBoundingClientRect();
      const nx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      const nz = ((e.clientY - rect.top) / rect.height) * 2 - 1;
      return [Math.round(nx * 240), Math.round(nz * 180)];
    };

    this.creatorCanvas.addEventListener("mousedown", (e) => {
      const [wx, wz] = toWorld(e);
      const pts = this.creatorProject.track.controlPoints;
      const hitIdx = pts.findIndex(([px, pz]) => Math.hypot(px - wx, pz - wz) < 22);
      if (hitIdx >= 0) {
        draggingIdx = hitIdx;
      } else if (pts.length < 18) {
        pts.push([wx, wz]);
        this.renderCreatorTrackCanvas();
        this.autoSave();
      }
    });
    window.addEventListener("mousemove", (e) => {
      if (draggingIdx < 0) return;
      const [wx, wz] = toWorld(e);
      this.creatorProject.track.controlPoints[draggingIdx] = [
        Math.max(-230, Math.min(230, wx)),
        Math.max(-170, Math.min(170, wz)),
      ];
      this.renderCreatorTrackCanvas();
    });
    window.addEventListener("mouseup", () => {
      if (draggingIdx >= 0) {
        draggingIdx = -1;
        this.autoSave();
      }
    });

    document.getElementById("cr-track-preset-gp")?.addEventListener("click", () => {
      this.creatorProject.track.controlPoints = defaultCreatorProject().track.controlPoints;
      this.renderCreatorTrackCanvas();
      this.autoSave();
    });
    document.getElementById("cr-track-preset-oval")?.addEventListener("click", () => {
      this.creatorProject.track.controlPoints = [
        [-170, -70], [0, -90], [170, -70], [190, 0], [170, 70], [0, 90], [-170, 70], [-190, 0],
      ];
      this.renderCreatorTrackCanvas();
      this.autoSave();
    });
    document.getElementById("cr-track-preset-tech")?.addEventListener("click", () => {
      this.creatorProject.track.controlPoints = [
        [-180, -80], [-40, -110], [40, -40], [150, -100], [180, 20],
        [70, 60], [110, 125], [-40, 110], [-100, 30], [-180, 80],
      ];
      this.renderCreatorTrackCanvas();
      this.autoSave();
    });
    document.getElementById("cr-track-undo")?.addEventListener("click", () => {
      if (this.creatorProject.track.controlPoints.length > 4) {
        this.creatorProject.track.controlPoints.pop();
        this.renderCreatorTrackCanvas();
        this.autoSave();
      }
    });
    document.getElementById("cr-track-clear")?.addEventListener("click", () => {
      this.creatorProject.track.controlPoints = [
        [-120, -60], [120, -60], [120, 60], [-120, 60],
      ];
      this.renderCreatorTrackCanvas();
      this.autoSave();
    });

    const trackImgInput = document.getElementById("cr-track-image") as HTMLInputElement | null;
    trackImgInput?.addEventListener("change", () => {
      const file = trackImgInput.files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        const img = new Image();
        img.onload = () => {
          const pts = this.extractTrackPointsFromImage(img);
          if (pts.length >= 4) {
            this.creatorProject.track.controlPoints = pts;
            this.creatorProject.track.name = file.name.replace(/\.[^.]+$/, "") || "Imported Circuit";
            this.syncCreatorUI();
            this.renderCreatorTrackCanvas();
            this.autoSave();
          }
        };
        if (typeof reader.result === "string") {
          img.src = reader.result;
        }
      };
      reader.readAsDataURL(file);
    });

    document.getElementById("cr-btn-export")?.addEventListener("click", () => {
      const json = JSON.stringify(this.creatorProject, null, 2);
      this.crJsonBox.value = json;
      navigator.clipboard?.writeText(json).catch(() => {});
    });
    document.getElementById("cr-btn-import")?.addEventListener("click", () => {
      try {
        const parsed = JSON.parse(this.crJsonBox.value) as CreatorProject;
        if (parsed && parsed.car && parsed.track && parsed.race && parsed.physics) {
          this.creatorProject = parsed;
          this.syncCreatorUI();
          this.renderCreatorTrackCanvas();
          this.autoSave();
        }
      } catch {
        this.crJsonBox.value = "Invalid Creator Project JSON!";
      }
    });
    document.getElementById("cr-btn-save")?.addEventListener("click", () => {
      this.autoSave();
      this.crJsonBox.value = JSON.stringify(this.creatorProject);
    });
    document.getElementById("cr-btn-test")?.addEventListener("click", () => {
      this.launchCreatorSession(true);
    });
    document.getElementById("cr-btn-launch")?.addEventListener("click", () => {
      this.launchCreatorSession(false);
    });
    document.getElementById("cr-btn-menu")?.addEventListener("click", () => {
      this.returnToMenu();
    });
  }

  private syncCreatorUI(): void {
    const p = this.creatorProject;
    const setVal = (id: string, val: string) => {
      const el = document.getElementById(id) as HTMLInputElement | HTMLSelectElement | null;
      if (el) el.value = val;
    };
    const setCheck = (id: string, checked: boolean) => {
      const el = document.getElementById(id) as HTMLInputElement | null;
      if (el) el.checked = checked;
    };
    const setText = (id: string, txt: string) => {
      const el = document.getElementById(id);
      if (el) el.textContent = txt;
    };

    setVal("cr-team-name", p.team.teamName);
    setVal("cr-team-nat", p.team.nationality);
    setVal("cr-team-sponsor", p.team.sponsor);
    setVal("cr-car-model", p.car.bodyStyle);
    setVal("cr-car-num", String(p.car.carNumber));
    setVal("cr-car-tire", p.car.tireCompound);
    setVal("cr-color-primary", p.car.primaryHex);
    setVal("cr-color-secondary", p.car.secondaryHex);
    setVal("cr-color-accent", p.car.accentHex);
    setVal("cr-color-helmet", p.car.helmetHex);
    setVal("cr-df", String(p.car.wingDownforce));
    setText("cr-df-val", `${p.car.wingDownforce} / 10`);
    setVal("cr-power", p.car.enginePower.toFixed(2));
    setText("cr-power-val", `${p.car.enginePower.toFixed(2)}x`);

    setVal("cr-track-name", p.track.name);
    setVal("cr-track-country", p.track.country);
    setVal("cr-track-width", String(p.track.halfWidth));
    setText("cr-track-width-val", `${p.track.halfWidth.toFixed(1)}m`);
    setCheck("cr-track-drs", p.track.drsEnabled);
    setCheck("cr-track-pits", p.track.includePitAndStands);

    setVal("cr-driver-name", p.driver.driverName);
    setVal("cr-ai-diff", p.driver.aiDifficulty.toFixed(2));
    setText("cr-ai-diff-val", `${p.driver.aiDifficulty.toFixed(2)}x`);
    setVal("cr-ai-agg", p.driver.aiAggression.toFixed(2));
    setText("cr-ai-agg-val", p.driver.aiAggression.toFixed(2));
    setVal("cr-team-budget", String(p.team.budgetMillions));

    setVal("cr-race-track", p.race.useCustomTrack ? "custom_creator" : p.race.builtinTrackId);
    setVal("cr-race-laps", String(p.race.laps));
    setText("cr-race-laps-val", `${p.race.laps} Laps`);
    setVal("cr-weather-preset", p.weather.preset);
    setVal("cr-time-of-day", p.weather.timeOfDay);
    setCheck("cr-race-quali", p.race.includeQualifying);
    setCheck("cr-race-sprint", p.race.includeSprint);
    setCheck("cr-race-sc", p.race.safetyCarEnabled);
    setCheck("cr-race-pit", p.race.mandatoryPit);

    setVal("cr-phys-grip", p.physics.gripMult.toFixed(2));
    setText("cr-phys-grip-val", `${p.physics.gripMult.toFixed(2)}x`);
    setVal("cr-phys-eng", p.physics.engineMult.toFixed(2));
    setText("cr-phys-eng-val", `${p.physics.engineMult.toFixed(2)}x`);
    setVal("cr-phys-df", p.physics.downforceMult.toFixed(2));
    setText("cr-phys-df-val", `${p.physics.downforceMult.toFixed(2)}x`);
    setVal("cr-phys-wear", p.physics.tireWearMult.toFixed(2));
    setText("cr-phys-wear-val", `${p.physics.tireWearMult.toFixed(2)}x`);
    setVal("cr-phys-steer", p.physics.steeringResponse.toFixed(2));
    setText("cr-phys-steer-val", `${p.physics.steeringResponse.toFixed(2)}x`);
    setCheck("cr-phys-penalties", p.race.penaltiesEnabled);
  }

  private extractTrackPointsFromImage(img: HTMLImageElement): [number, number][] {
    const size = 96;
    const off = document.createElement("canvas");
    off.width = size;
    off.height = size;
    const ctx = off.getContext("2d");
    if (!ctx) return [];
    ctx.drawImage(img, 0, 0, size, size);
    const data = ctx.getImageData(0, 0, size, size).data;

    // Sample corner background brightness to decide dark-on-light vs light-on-dark
    const cornerLum =
      (data[0] + data[1] + data[2] + data[(size - 1) * 4] + data[(size - 1) * 4 + 1] + data[(size - 1) * 4 + 2]) / 6;
    const darkBg = cornerLum < 128;

    const pts: Array<[number, number]> = [];
    for (let y = 2; y < size - 2; y++) {
      for (let x = 2; x < size - 2; x++) {
        const idx = (y * size + x) * 4;
        const a = data[idx + 3];
        if (a < 64) continue;
        const lum = 0.299 * data[idx] + 0.587 * data[idx + 1] + 0.114 * data[idx + 2];
        const isTrack = darkBg ? lum > 155 : lum < 105;
        if (isTrack) pts.push([x, y]);
      }
    }
    if (pts.length < 16) return [];

    let cx = 0;
    let cy = 0;
    for (const [x, y] of pts) {
      cx += x;
      cy += y;
    }
    cx /= pts.length;
    cy /= pts.length;

    const sectors = 14;
    const buckets: Array<Array<{ x: number; y: number; r: number }>> = Array.from(
      { length: sectors },
      () => []
    );
    for (const [x, y] of pts) {
      const ang = (Math.atan2(y - cy, x - cx) + Math.PI * 2) % (Math.PI * 2);
      const sec = Math.floor((ang / (Math.PI * 2)) * sectors) % sectors;
      buckets[sec].push({ x, y, r: Math.hypot(x - cx, y - cy) });
    }

    const result: [number, number][] = [];
    for (const b of buckets) {
      if (b.length === 0) continue;
      b.sort((a, b2) => a.r - b2.r);
      const med = b[Math.floor(b.length * 0.5)];
      const wx = Math.round(((med.x / size) * 2 - 1) * 195);
      const wz = Math.round(((med.y / size) * 2 - 1) * 140);
      result.push([wx, wz]);
    }
    return result;
  }

  private renderCreatorTrackCanvas(): void {
    const ctx = this.creatorCtx;
    const w = this.creatorCanvas.width;
    const h = this.creatorCanvas.height;
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = "#0d121c";
    ctx.fillRect(0, 0, w, h);

    const pts = this.creatorProject.track.controlPoints;
    if (pts.length < 2) return;
    const toCanvas = ([wx, wz]: [number, number]): [number, number] => [
      ((wx / 240 + 1) * 0.5) * w,
      ((wz / 180 + 1) * 0.5) * h,
    ];

    ctx.strokeStyle = "#475569";
    ctx.lineWidth = Math.max(6, this.creatorProject.track.halfWidth * 0.85);
    ctx.lineJoin = "round";
    ctx.lineCap = "round";
    ctx.beginPath();
    pts.forEach((pt: [number, number], idx: number) => {
      const [cx, cy] = toCanvas(pt);
      if (idx === 0) ctx.moveTo(cx, cy);
      else ctx.lineTo(cx, cy);
    });
    ctx.closePath();
    ctx.stroke();

    ctx.strokeStyle = "#e2e8f0";
    ctx.lineWidth = 1.5;
    ctx.stroke();

    pts.forEach((pt: [number, number], idx: number) => {
      const [cx, cy] = toCanvas(pt);
      ctx.fillStyle = idx === 0 ? "#22c55e" : "#facc15";
      ctx.beginPath();
      ctx.arc(cx, cy, 5, 0, Math.PI * 2);
      ctx.fill();
    });
  }

  private buildCustomCarSpec(): CarTeamSpec {
    const base = getCarSpec(this.creatorProject.car.bodyStyle);
    const parseHex = (hex: string, fallback: number): number => {
      const parsed = Number.parseInt(hex.replace("#", ""), 16);
      return Number.isFinite(parsed) ? parsed : fallback;
    };
    return {
      ...base,
      teamName: this.creatorProject.team.teamName,
      driverName: this.creatorProject.driver.driverName.toUpperCase(),
      carNumber: this.creatorProject.car.carNumber,
      primaryHex: parseHex(this.creatorProject.car.primaryHex, base.primaryHex),
      secondaryHex: parseHex(this.creatorProject.car.secondaryHex, base.secondaryHex),
      accentHex: parseHex(this.creatorProject.car.accentHex, base.accentHex),
      helmetHex: parseHex(this.creatorProject.car.helmetHex, base.helmetHex),
      topSpeedMult: this.creatorProject.car.enginePower,
      accelMult: this.creatorProject.car.enginePower,
    };
  }

  private launchCreatorSession(testDrive: boolean): void {
    this.gameMode = "creator";
    this.selectedCarId = this.creatorProject.car.bodyStyle;
    this.selectedTrackId = this.creatorProject.race.useCustomTrack
      ? "custom_creator"
      : this.creatorProject.race.builtinTrackId;
    this.selectedTire = this.creatorProject.car.tireCompound;
    this.playerSetup.downforce = this.creatorProject.car.wingDownforce;
    this.weather = weatherPresetToTrackWeather(this.creatorProject.weather.preset);

    const trackSpec = buildCreatorTrackSpec(this.creatorProject);
    this.loadTrack(trackSpec);

    if (testDrive) {
      this.enabledSessions = {
        practice: true,
        sprint_quali: false,
        sprint_race: false,
        quali: false,
        quali_q1: false,
        quali_q2: false,
        quali_q3: false,
        gp_race: false,
      };
    } else {
      this.enabledSessions = {
        practice: false,
        sprint_quali: false,
        sprint_race: this.creatorProject.race.includeSprint,
        quali: this.creatorProject.race.includeQualifying,
        quali_q1: false,
        quali_q2: false,
        quali_q3: false,
        gp_race: true,
      };
    }
    this.startWeekend();
  }

  private isMarioModeActive(): boolean {
    return this.gameMode === "mario_kart" || this.raceRules.marioMode;
  }

  private areFlagsEnabled(): boolean {
    return !this.isMarioModeActive() && this.raceRules.flagsEnabled;
  }

  private syncRaceRulesUI(): void {
    const lapsText = this.raceRules.customLaps === null ? "Mode Default" : `${this.raceRules.customLaps} Laps`;
    const customVal = document.getElementById("custom-laps-val");
    const careerVal = document.getElementById("career-laps-val");
    if (customVal) customVal.textContent = lapsText;
    if (careerVal) careerVal.textContent = lapsText;
    if (this.raceRules.customLaps !== null) {
      const c1 = document.getElementById("custom-laps-slider") as HTMLInputElement | null;
      const c2 = document.getElementById("career-laps-slider") as HTMLInputElement | null;
      if (c1) c1.value = String(this.raceRules.customLaps);
      if (c2) c2.value = String(this.raceRules.customLaps);
    }
    const labels: Record<string, string> = {
      mandatoryPit: `Mandatory Pit: ${this.raceRules.mandatoryPit ? "ON" : "OFF"}`,
      safetyCar: `Safety Car / Red Flag: ${this.raceRules.safetyCar && this.areFlagsEnabled() ? "ON" : "OFF"}`,
      flagsEnabled: `FIA Flags & Penalties: ${this.areFlagsEnabled() ? "ON" : "OFF"}`,
      marioMode: `Mario Mode (No Flags): ${this.isMarioModeActive() ? "ON" : "OFF"}`,
    };
    document.querySelectorAll<HTMLElement>("[data-rule]").forEach((btn) => {
      const key = btn.dataset.rule ?? "";
      if (key in labels) btn.textContent = labels[key];
      btn.classList.remove("rule-on", "rule-off", "rule-mario", "active");
      if (key === "marioMode") {
        btn.classList.add(this.isMarioModeActive() ? "rule-mario" : "rule-off");
      } else {
        const isOn =
          key === "mandatoryPit"
            ? this.raceRules.mandatoryPit
            : key === "safetyCar"
              ? this.raceRules.safetyCar && this.areFlagsEnabled()
              : this.areFlagsEnabled();
        btn.classList.add(isOn ? "rule-on" : "rule-off");
      }
    });
    document.querySelectorAll<HTMLElement>("[data-cal-preset]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const raw = btn.dataset.calPreset;
        const grp = disciplineGroupForVehicle(this.vehicleClass, this.activeDisciplineSpecClass);
        const fullPool = grp === "NASCAR"
          ? NASCAR_TRACK_CATALOG.filter((t) => t.calendarEra === "2026").map((t) => t.spec)
          : getTracksForDiscipline(grp, "2026");
        const count = raw === "full" ? fullPool.length : Number(raw) || fullPool.length;
        this.setCalendarPreset(count);
      });
    });
    document.querySelectorAll<HTMLElement>("[data-cal-series]").forEach((btn) => {
      btn.addEventListener("click", () => {
        this.racingSeriesEnabled = !this.racingSeriesEnabled;
        this.renderCalendarCustomizers();
        this.autoSave();
      });
    });
    this.renderCalendarCustomizers();

    document.querySelectorAll<HTMLElement>("[data-career-type]").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.careerType === this.gameMode);
    });
    document.querySelectorAll<HTMLElement>("[data-career-weather]").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.careerWeather === this.weatherMode);
    });
  }

  private startCareerSeason(): void {
    this.careerRound = 0;
    this.careerSprintRounds = null;
    this.careerDuo = { ...newDuo(), roster: this.nextRoster };
    if (Object.keys(this.nextRoster).length > 0) {
      advanceAiTeamsRd(
        this.careerDynamics,
        this.selectedCarId,
        this.careerUpgrades,
        this.constructorPoints,
        this.careerRound + 1,
        true
      );
    } else {
      this.careerDynamics = newCareerDynamics();
    }
    this.nextRoster = {};
    this.careerBudget = 10.0;
    this.careerUpgrades = defaultTeamUpgrades();
    this.careerPendingUpgrades = [];
    this.careerFailedUpgrades.clear();
    this.careerWeekendProgress = null;
    this.careerRdLog = ["Factory ready: choose an Engine Supplier and order R&D packages."];
    this.careerPoints.clear();
    this.constructorPoints.clear();
    for (const c of CAR_CATALOG) {
      this.careerPoints.set(c.id, 0);
      this.constructorPoints.set(c.id, 0);
    }
    this.rollWeatherIfRandom();
    // Open Career HQ for ALL career types (Team + Driver, Pure Driver, and Mario Career)
    this.openCareerHq();
  }

  private resolvePendingCareerUpgrades(): void {
    const remaining: PendingUpgrade[] = [];
    let resolvedAny = false;
    for (const u of this.careerPendingUpgrades) {
      if (u.arrivesAtRound <= this.careerRound) {
        resolvedAny = true;
        const ok = Math.random() <= u.successChance;
        if (ok) {
          this.careerFailedUpgrades.delete(u.partKey);
          this.careerUpgrades[u.partKey] = Math.min(4, Math.max(this.careerUpgrades[u.partKey] ?? 0, u.targetLevel));
          this.syncLegacyUpgradeTotals();
          this.careerRdLog.unshift(
            `OK [R${this.careerRound + 1}] ${u.title} Lv.${u.targetLevel} delivered${u.rushed ? " (Rushed)" : ""} — passed factory QA!`
          );
        } else {
          this.careerFailedUpgrades.add(u.partKey);
          const salvage = Number((u.cost * 0.25).toFixed(1));
          if (!this.unlimitedMoney) this.careerBudget += salvage;
          this.careerRdLog.unshift(
            `FAIL [R${this.careerRound + 1}] ${u.title} Lv.${u.targetLevel}${u.rushed ? " (Rushed)" : ""} failed dyno/aero QA — scrapped (+$${salvage.toFixed(1)}M salvage).`
          );
        }
      } else {
        remaining.push(u);
      }
    }
    this.careerPendingUpgrades = remaining;
    if (this.careerRdLog.length > 6) this.careerRdLog = this.careerRdLog.slice(0, 6);
    if (resolvedAny) this.spawnGrid(null, false);
  }

  private syncLegacyUpgradeTotals(): void {
    const u = this.careerUpgrades;
    u.aeroLevel = Math.min(4, Math.round(((u.frontWing ?? 0) + (u.rearWing ?? 0) + (u.floor ?? 0)) / 3));
    u.powerLevel = Math.min(4, Math.round(((u.ice ?? 0) + (u.ersBattery ?? 0) + (u.chassis ?? 0)) / 3));
    u.pitLevel = Math.min(4, Math.round(((u.pitCrew ?? 0) + (u.cooling ?? 0)) / 2));
  }

  private isCareerMode(): boolean {
    return this.gameMode === "team_career" || this.gameMode === "driver_only";
  }

  /** A weekend that counts for the career: not multiplayer, and on the calendar's current track. */
  private isCareerWeekend(): boolean {
    const spec = this.getActiveCalendar()[this.displayRoundIdx()];
    return this.isCareerMode() && !this.mpActiveRoom && spec?.id === this.selectedTrackId;
  }

  /** Round to show on screen: the one just raced until the player leaves the results. */
  private displayRoundIdx(): number {
    return this.careerRoundCommitted ? this.careerRound - 1 : this.careerRound;
  }

  private getSprintRounds(): TrackId[] {
    this.careerSprintRounds ??= pickSprintRounds(
      this.getActiveCalendar().map((t) => t.id),
      this.careerRound
    );
    return this.careerSprintRounds;
  }

  private getActiveDisciplineCalendarPool(): TrackSpec[] {
    const grp = disciplineGroupForVehicle(this.vehicleClass, this.activeDisciplineSpecClass);
    return grp === "NASCAR"
      ? NASCAR_TRACK_CATALOG.filter((t) => t.calendarEra === "2026").map((t) => t.spec)
      : getTracksForDiscipline(grp, "2026");
  }

  private getActiveCalendar(): TrackSpec[] {
    const pool = this.getActiveDisciplineCalendarPool();
    const allowed = new Set(pool.map((t) => t.id));
    const map = new Map(pool.map((t) => [t.id, t]));
    const seen = new Set<TrackId>();
    const list: TrackSpec[] = [];
    for (const id of this.seasonCalendar) {
      if (!allowed.has(id) || seen.has(id)) continue;
      seen.add(id);
      const spec = map.get(id);
      if (spec) list.push(spec);
    }
    if (list.length > 0) return list;
    return pool.length > 0 ? pool : [TRACK_PRESETS[0]];
  }

  private setCalendarPreset(count: number): void {
    const pool = this.getActiveDisciplineCalendarPool();
    const clamped = Math.max(1, Math.min(pool.length, count));
    this.seasonCalendar = pool.slice(0, clamped).map((t) => t.id);
    if (this.careerRound >= clamped) this.careerRound = clamped - 1;
    if (this.careerRound === 0) this.careerSprintRounds = null;
    this.renderCalendarCustomizers();
    if (this.phase.kind === "career_hq") this.renderCareerHq();
    this.autoSave();
  }

  private toggleCalendarTrack(id: TrackId): void {
    const pool = this.getActiveDisciplineCalendarPool();
    const allowed = new Set(pool.map((t) => t.id));
    if (!allowed.has(id)) return;
    // Sanitize against the active discipline pool so stale/legacy IDs never overflow
    const sanitized: TrackId[] = [];
    const seen = new Set<TrackId>();
    for (const cid of this.seasonCalendar) {
      if (allowed.has(cid) && !seen.has(cid)) {
        seen.add(cid);
        sanitized.push(cid);
      }
    }
    const idx = sanitized.indexOf(id);
    if (idx >= 0) {
      if (sanitized.length <= 1) return; // Always keep at least 1 track
      sanitized.splice(idx, 1);
    } else {
      sanitized.push(id);
      const order = new Map(pool.map((t, i) => [t.id, i]));
      sanitized.sort((a, b) => (order.get(a) ?? 99) - (order.get(b) ?? 99));
    }
    this.seasonCalendar = sanitized;
    const cal = this.getActiveCalendar();
    if (this.careerRound >= cal.length) this.careerRound = cal.length - 1;
    if (this.careerRound === 0) this.careerSprintRounds = null;
    this.renderCalendarCustomizers();
    if (this.phase.kind === "career_hq") this.renderCareerHq();
    this.autoSave();
  }

  private renderCalendarCustomizers(): void {
    const pool = this.getActiveDisciplineCalendarPool();
    const cal = this.getActiveCalendar();
    // Keep seasonCalendar aligned strictly to active discipline's 2026 pool
    this.seasonCalendar = cal.map((t) => t.id);
    const badgeText = `${cal.length} / ${pool.length} TRACKS`;
    const mmBadge = document.getElementById("mm-cal-badge");
    const cBadge = document.getElementById("career-cal-badge");
    if (mmBadge) mmBadge.textContent = badgeText;
    if (cBadge) cBadge.textContent = badgeText;

    document.querySelectorAll<HTMLElement>("[data-cal-preset]").forEach((btn) => {
      const raw = btn.dataset.calPreset;
      const active = raw === "full" ? cal.length === pool.length : Number(raw) === cal.length;
      if (raw === "full") btn.textContent = `Full (${pool.length})`;
      btn.classList.toggle("active", active);
      btn.classList.toggle("secondary", !active);
    });
    document.querySelectorAll<HTMLElement>("[data-cal-series]").forEach((btn) => {
      btn.textContent = this.racingSeriesEnabled
        ? `Pure Racing: ${cal.length}-Track Series`
        : "Pure Racing: Single Race";
      btn.classList.toggle("active", this.racingSeriesEnabled);
      btn.classList.toggle("secondary", !this.racingSeriesEnabled);
    });

    const renderInto = (container: HTMLElement | null) => {
      if (!container) return;
      container.innerHTML = "";
      for (const spec of pool) {
        const roundIdx = this.seasonCalendar.indexOf(spec.id);
        const on = roundIdx >= 0;
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = `cal-chip${on ? " on" : " off"}`;
        btn.innerHTML = `
          <span class="cal-round-tag">${on ? `R${roundIdx + 1}` : "OFF"}${on && this.isCareerMode() && this.getSprintRounds().includes(spec.id) ? " SPRINT" : ""}</span>
          <span class="cal-chip-meta">
            <strong>${spec.name}</strong>
            <small>${spec.country}</small>
          </span>
        `;
        btn.addEventListener("click", () => {
          this.toggleCalendarTrack(spec.id);
        });
        container.appendChild(btn);
      }
    };
    renderInto(document.getElementById("mm-calendar-grid"));
    renderInto(document.getElementById("career-calendar-grid"));
  }

  private openCareerHq(): void {
    this.careerRoundCommitted = false;
    if (this.careerRound >= this.getActiveCalendar().length) {
      this.nextRoster = offSeason(this.careerDuo.roster);
      this.startCareerSeason();
      return;
    }
    this.getSprintRounds();
    this.resolvePendingCareerUpgrades();
    const wccOrder = [...CAR_CATALOG]
      .sort((a, b) => (this.constructorPoints.get(b.id) ?? 0) - (this.constructorPoints.get(a.id) ?? 0))
      .map((c) => c.id);
    ensureActiveRival(this.careerDynamics, this.selectedCarId, wccOrder);
    maybeTriggerDilemma(this.careerDynamics, this.careerRound);
    const cal = this.getActiveCalendar();
    const roundPreset = cal[this.careerRound] ?? cal[0];
    this.selectedTrackId = roundPreset.id;
    this.rollWeatherIfRandom();
    this.loadTrack(roundPreset);
    this.phase = { kind: "career_hq" };
    this.saveActiveCareerProfile();
    this.renderCareerHq();
    this.updateOverlays();
    this.autoSave();
  }

  private snapshotCareerWeekendProgress(): CareerWeekendProgress | null {
    if (!this.isCareerMode() || this.mpActiveRoom || !this.isCareerWeekend()) {
      return this.careerWeekendProgress;
    }
    if (this.phase.kind === "title" || this.phase.kind === "creator") {
      return this.careerWeekendProgress;
    }
    if (this.phase.kind === "career_hq") {
      return this.careerWeekendProgress;
    }
    const phaseKind: CareerWeekendProgress["phaseKind"] =
      this.phase.kind === "grid_briefing" ||
      this.phase.kind === "formation" ||
      this.phase.kind === "countdown"
        ? "grid_briefing"
        : this.phase.kind;
    return {
      trackId: this.selectedTrackId,
      weekendQueue: [...this.weekendQueue],
      sessionIdx: this.sessionIdx,
      phaseKind,
      sprintGridOrder: this.sprintGridOrder ? [...this.sprintGridOrder] : null,
      gpGridOrder: this.gpGridOrder ? [...this.gpGridOrder] : null,
      weekendPoints: Array.from(this.weekendPoints.entries()),
      weatherSeed: this.weatherSeed,
      weather: this.weather,
      weatherState: this.wx?.exportState(),
      playerSetup: { ...this.playerSetup },
      selectedTire: this.selectedTire,
      nextPitTire: this.nextPitTire,
      savedAt: Date.now(),
    };
  }

  private getCareerResumeSessionLabel(): string | null {
    const wp = this.careerWeekendProgress;
    if (!wp) return null;
    const cal = this.getActiveCalendar();
    const spec = cal[this.careerRound] ?? cal[0];
    if (!spec || wp.trackId !== spec.id || wp.weekendQueue.length === 0) return null;
    const nextIdx =
      wp.phaseKind === "finished" && wp.sessionIdx + 1 < wp.weekendQueue.length
        ? wp.sessionIdx + 1
        : wp.sessionIdx;
    if (nextIdx <= 0 && wp.phaseKind !== "finished") return null;
    const sid = wp.weekendQueue[nextIdx] as SessionType | undefined;
    return sid ? (SESSION_META[sid]?.label ?? sid.toUpperCase()) : null;
  }

  private saveActiveCareerProfile(): void {
    this.careerWeekendProgress = this.snapshotCareerWeekendProgress();
    const pts = this.careerPoints.get(this.selectedCarId) ?? 0;
    const level = Math.max(1, 1 + this.careerRound * 5 + Math.floor(pts / 10));
    const calLen = this.getActiveCalendar().length;
    const progressPct = Math.min(
      100,
      Math.round(((this.displayRoundIdx() + (this.phase.kind === "finished" ? 1 : 0)) / calLen) * 100)
    );
    SaveManager.saveCareerSlot(this.selectedProfileSlot, {
      slot: this.selectedProfileSlot,
      occupied: true,
      careerName:
        this.gameMode === "driver_only" ? "Driver Championship" : "Formula Championship",
      level,
      credits: Math.round(this.careerBudget * 10000),
      progressPct,
      gameMode: this.gameMode === "driver_only" ? "driver_only" : "team_career",
      selectedCarId: this.selectedCarId,
      selectedRacerSlot: this.selectedRacerSlot,
      careerRound: this.careerRound,
      careerBudget: this.careerBudget,
      careerUpgrades: { ...this.careerUpgrades },
      careerPendingUpgrades: this.careerPendingUpgrades.map((x) => ({ ...x })),
      careerRdLog: [...this.careerRdLog],
      seasonCalendar: [...this.seasonCalendar],
      careerSprintRounds: [...this.getSprintRounds()],
      careerDuo: { ...this.careerDuo },
      careerDynamics: this.careerDynamics,
      weekendProgress: this.careerWeekendProgress,
      careerPoints: Array.from(this.careerPoints.entries()),
      constructorPoints: Array.from(this.constructorPoints.entries()),
      updatedAt: Date.now(),
    });
  }

  private getWeekendResumeMode(): WeekendResumeMode {
    if (this.gameMode === "team_career") return "TEAM_PLUS";
    if (this.gameMode === "driver_only") return "CAREER";
    if (this.gameMode === "simple_race" && this.racingSeriesEnabled) return "CHAMPIONSHIP";
    return "WEEKEND";
  }

  private gridEntriesToSlots(entries: GridEntry[] | null): WeekendGridSlot[] | null {
    if (!entries || entries.length === 0) return null;
    return entries.map((e) => ({
      teamId: e.teamId,
      seat: e.seat,
      name: e.name,
      isPlayer: e.isPlayer,
    }));
  }

  private slotsToGridEntries(slots: WeekendGridSlot[] | null | undefined, ids: CarModelId[] | null): GridEntry[] | null {
    if (slots && slots.length > 0) {
      return slots.map((s) => ({
        teamId: s.teamId,
        seat: s.seat,
        name: s.name,
        isPlayer: s.isPlayer,
      }));
    }
    if (!ids || ids.length === 0) return null;
    const seen = new Map<CarModelId, number>();
    return ids.map((teamId) => {
      const count = (seen.get(teamId) ?? 0) + 1;
      seen.set(teamId, count);
      const seat: 1 | 2 = count === 2 ? 2 : 1;
      const spec = getCarSpec(teamId);
      const isPlayer = teamId === this.selectedCarId && seat === this.selectedRacerSlot;
      const name = seat === 2 ? spec.driver2Name : spec.driverName;
      return { teamId, seat, name, isPlayer };
    });
  }

  private buildWeekendResumeSnapshot(
    completedCount: number,
    sprintResults?: WeekendSprintResult[] | null
  ): WeekendResumeState | null {
    if (this.mpActiveRoom) return null;
    if (
      this.gameMode !== "team_career" &&
      this.gameMode !== "driver_only" &&
      this.gameMode !== "simple_race"
    ) {
      return null;
    }
    if (this.weekendQueue.length === 0) return null;
    const sessionOrder = buildCanonicalSessionOrder(this.weekendQueue);
    const done = sessionOrder.slice(0, Math.max(0, Math.min(completedCount, sessionOrder.length)));
    const nextIdx = Math.max(0, Math.min(completedCount, sessionOrder.length - 1));
    const isSprint =
      this.weekendQueue.includes("sprint_quali") || this.weekendQueue.includes("sprint_race");
    const spec = getCarSpec(this.selectedCarId);
    const trackPreset = getTrackPreset(this.selectedTrackId);
    return {
      version: 1,
      mode: this.getWeekendResumeMode(),
      rawGameMode: this.gameMode,
      weekendType: isSprint ? "SPRINT" : "STANDARD",
      roundIndex: this.careerRound,
      trackId: this.selectedTrackId,
      trackName: trackPreset.name,
      discipline: this.vehicleClass,
      f1Era: getF1RegYear(),
      teamId: this.selectedCarId,
      teamName: spec.teamName,
      driverId: this.selectedRacerSlot === 2 ? spec.driver2Name : spec.driverName,
      selectedRacerSlot: this.selectedRacerSlot,
      vehicleId: getF1VehicleIdForTeam(this.selectedCarId, getF1RegYear()),
      sessionOrder,
      rawQueue: [...this.weekendQueue],
      completedSessions: done,
      nextSession: sessionOrder[nextIdx],
      nextSessionIdx: nextIdx,
      sprintGrid: this.sprintGridOrder ? [...this.sprintGridOrder] : null,
      sprintGridEntries: this.gridEntriesToSlots(this.sprintGridEntries),
      sprintResults: sprintResults ?? this.weekendResume?.sprintResults ?? null,
      raceGrid: this.gpGridOrder ? [...this.gpGridOrder] : null,
      raceGridEntries: this.gridEntriesToSlots(this.gpGridEntries),
      carSetup: { ...this.playerSetup },
      tyreAllocation: {
        selectedTire: this.selectedTire,
        nextPitTire: this.nextPitTire,
      },
      weatherSchedule: {
        weatherMode: this.weatherMode,
        weather: this.weather,
        weatherSeed: this.weatherSeed,
        forecastAccuracy: this.forecastAccuracy,
        weatherState: this.wx?.exportState(),
      },
      standings: {
        weekendPoints: Array.from(this.weekendPoints.entries()),
        careerPoints: Array.from(this.careerPoints.entries()),
        constructorPoints: Array.from(this.constructorPoints.entries()),
      },
      budget: this.careerBudget,
      rdUpgrades: {
        upgrades: { ...this.careerUpgrades },
        pendingUpgrades: this.careerPendingUpgrades.map((x) => ({ ...x })),
        failedUpgradeParts: Array.from(this.careerFailedUpgrades),
      },
      updatedAt: Date.now(),
    };
  }

  private discardAllWeekendResumeState(): void {
    this.discardResumeArmed = false;
    this.weekendResume = null;
    this.careerWeekendProgress = null;
    this.pendingSavedGame = null;
    clearWeekendResume();
    SaveManager.clear();
    if (this.isCareerMode()) {
      this.saveActiveCareerProfile();
    }
    const noBtn = document.getElementById("btn-resume-no");
    if (noBtn) {
      noBtn.textContent = "DISCARD / NEW WEEKEND";
      noBtn.classList.remove("confirm-armed");
    }
    this.mmResumeBanner?.classList.add("hidden");
  }

  private renderMainMenuResumeCard(
    wr: WeekendResumeState | null,
    legacy: ReturnType<typeof SaveManager.load>
  ): void {
    const badgeEl = document.getElementById("mm-resume-mode-badge");
    const pillsEl = document.getElementById("mm-resume-pills");
    const yesBtn = document.getElementById("btn-resume-yes");
    const noBtn = document.getElementById("btn-resume-no");
    if (noBtn && !this.discardResumeArmed) {
      noBtn.textContent = "DISCARD / NEW WEEKEND";
      noBtn.classList.remove("confirm-armed");
    }

    if (wr) {
      if (badgeEl) {
        badgeEl.textContent = resumeModeBadge(wr.mode, wr.weekendType);
        badgeEl.classList.remove("hidden");
      }
      const minsAgo = Math.max(0, Math.round((Date.now() - wr.updatedAt) / 60000));
      const agoStr = minsAgo < 1 ? "just now" : minsAgo < 60 ? `${minsAgo}m ago` : `${Math.round(minsAgo / 60)}h ago`;
      if (this.mmResumeSummary) {
        this.mmResumeSummary.textContent = `${wr.trackName} • ${wr.teamName} (${agoStr})`;
      }
      if (pillsEl) {
        pillsEl.innerHTML = wr.sessionOrder
          .map((sid, idx) => {
            const done = wr.completedSessions.includes(sid);
            const isNext = !done && idx === wr.nextSessionIdx;
            if (done) return `<span class="wr-pill wr-pill-done">✓ ${sessionShortPill(sid)}</span>`;
            if (isNext) return `<span class="wr-pill wr-pill-next">NEXT: ${sessionDisplayLabel(sid)}</span>`;
            return `<span class="wr-pill wr-pill-todo">${sessionShortPill(sid)}</span>`;
          })
          .join("");
        pillsEl.classList.remove("hidden");
      }
      if (yesBtn) {
        yesBtn.textContent = `RESUME → ${sessionDisplayLabel(wr.nextSession)}`;
      }
      this.mmResumeBanner?.classList.remove("hidden");
      return;
    }

    if (legacy && legacy.phaseKind !== "title") {
      if (badgeEl) badgeEl.classList.add("hidden");
      if (pillsEl) {
        pillsEl.innerHTML = "";
        pillsEl.classList.add("hidden");
      }
      const trackName = getTrackPreset(legacy.selectedTrackId).name;
      const teamName = getCarSpec(legacy.selectedCarId).teamName;
      const sessionId = (legacy.weekendQueue?.[legacy.sessionIdx] ?? "gp_race") as SessionType;
      const sessionLabel = SESSION_META[sessionId]?.label ?? legacy.phaseKind.toUpperCase();
      if (this.mmResumeSummary) {
        this.mmResumeSummary.textContent = `${trackName} • ${sessionLabel} • ${teamName}`;
      }
      if (yesBtn) {
        yesBtn.textContent = `RESUME → ${sessionLabel.toUpperCase()}`;
      }
      this.mmResumeBanner?.classList.remove("hidden");
      return;
    }

    if (pillsEl) {
      pillsEl.innerHTML = "";
      pillsEl.classList.add("hidden");
    }
    this.mmResumeBanner?.classList.add("hidden");
  }

  private resumeFromWeekendCheckpoint(wr: WeekendResumeState): boolean {
    if (!wr.rawQueue.length || wr.nextSessionIdx < 0 || wr.nextSessionIdx >= wr.rawQueue.length) {
      return false;
    }
    this.weekendResume = wr;
    this.gameMode = wr.rawGameMode;
    this.vehicleClass = wr.discipline;
    setF1RegYear(wr.f1Era);
    this.selectedCarId = wr.teamId;
    this.selectedRacerSlot = wr.selectedRacerSlot;
    this.selectedTrackId = wr.trackId;
    this.careerRound = wr.roundIndex;
    this.weekendQueue = wr.rawQueue as SessionType[];
    this.sessionIdx = wr.nextSessionIdx;
    this.sprintGridOrder = wr.sprintGrid ? [...wr.sprintGrid] : null;
    this.sprintGridEntries = this.slotsToGridEntries(wr.sprintGridEntries, wr.sprintGrid);
    this.gpGridOrder = wr.raceGrid ? [...wr.raceGrid] : null;
    this.gpGridEntries = this.slotsToGridEntries(wr.raceGridEntries, wr.raceGrid);
    this.weekendPoints = new Map(wr.standings.weekendPoints);
    if (wr.standings.careerPoints.length > 0) this.careerPoints = new Map(wr.standings.careerPoints);
    if (wr.standings.constructorPoints.length > 0) this.constructorPoints = new Map(wr.standings.constructorPoints);
    if (this.isCareerMode()) {
      this.careerBudget = this.unlimitedMoney ? 999999 : wr.budget;
      this.careerUpgrades = { ...defaultTeamUpgrades(), ...wr.rdUpgrades.upgrades };
      this.careerPendingUpgrades = wr.rdUpgrades.pendingUpgrades.map((x) => ({ ...x }));
      this.careerFailedUpgrades = new Set(wr.rdUpgrades.failedUpgradeParts ?? []);
    }
    this.playerSetup = { ...defaultCarSetup(), ...wr.carSetup };
    this.selectedTire = wr.tyreAllocation.selectedTire;
    this.nextPitTire = wr.tyreAllocation.nextPitTire;
    this.weatherMode = wr.weatherSchedule.weatherMode;
    this.weather = wr.weatherSchedule.weather;
    this.weatherSeed = wr.weatherSchedule.weatherSeed;
    this.forecastAccuracy = wr.weatherSchedule.forecastAccuracy;
    this.careerRoundCommitted = false;
    this.loadTrack(getTrackPreset(wr.trackId));
    this.rollWeatherIfRandom();
    if (wr.weatherSchedule.weatherState && this.wx) {
      this.wx.importState(wr.weatherSchedule.weatherState);
      this.weather = this.wx.surface;
    }
    this.syncSelectorHighlights();
    this.syncSetupUI();
    this.beginCurrentSession();
    return true;
  }

  private startCareerRound(): void {
    const cal = this.getActiveCalendar();
    const spec = cal[this.careerRound] ?? cal[0];
    const activeWr = this.weekendResume ?? loadWeekendResume();
    if (
      activeWr &&
      activeWr.trackId === spec.id &&
      (activeWr.rawGameMode === "team_career" || activeWr.rawGameMode === "driver_only") &&
      this.resumeFromWeekendCheckpoint(activeWr)
    ) {
      return;
    }
    const wp = this.careerWeekendProgress;
    if (wp && wp.trackId === spec.id && wp.weekendQueue.length > 0) {
      this.selectedTrackId = spec.id;
      this.weekendQueue = wp.weekendQueue as SessionType[];
      const targetIdx =
        wp.phaseKind === "finished" && wp.sessionIdx + 1 < this.weekendQueue.length
          ? wp.sessionIdx + 1
          : Math.min(wp.sessionIdx, this.weekendQueue.length - 1);
      this.sessionIdx = targetIdx;
      this.sprintGridOrder = wp.sprintGridOrder ? [...wp.sprintGridOrder] : null;
      this.gpGridOrder = wp.gpGridOrder ? [...wp.gpGridOrder] : null;
      this.weekendPoints = new Map(wp.weekendPoints);
      this.weatherSeed = wp.weatherSeed;
      this.weather = wp.weather;
      this.playerSetup = { ...defaultCarSetup(), ...wp.playerSetup };
      this.selectedTire = wp.selectedTire;
      this.nextPitTire = wp.nextPitTire;
      this.careerRoundCommitted = false;
      this.loadTrack(spec);
      this.rollWeatherIfRandom();
      if (wp.weatherState && this.wx) {
        this.wx.importState(wp.weatherState);
        this.weather = this.wx.surface;
      }
      this.beginCurrentSession();
      return;
    }
    this.careerWeekendProgress = null;
    this.selectedTrackId = spec.id;
    this.loadTrack(spec);
    this.startWeekend();
  }

  private renderCareerHq(): void {
    const cal = this.getActiveCalendar();
    const preset = cal[this.careerRound] ?? cal[0];
    const modeLabel =
      this.gameMode === "driver_only"
        ? "PURE DRIVER CAREER"
        : this.isMarioModeActive()
          ? "MARIO CHAMPIONSHIP"
          : "TEAM + DRIVER CAREER";
    this.careerHqTitle.textContent = `${modeLabel} — ROUND ${this.careerRound + 1} / ${cal.length}${this.getSprintRounds().includes(preset.id) ? " · SPRINT" : ""}`;
    this.careerBudgetPill.textContent = `BUDGET: $${this.careerBudget.toFixed(1)}M`;
    this.careerBudgetPill.classList.toggle("hidden", this.gameMode !== "team_career");
    document.getElementById("career-rd-section")?.classList.toggle("hidden", this.gameMode !== "team_career");
    this.syncRaceRulesUI();
    this.renderCalendarCustomizers();
    this.careerNextTrack.textContent = `Next Circuit: ${preset.name} (${preset.country}) — ${preset.tagline}`;
    this.btnCareerStart.textContent = `Start Round ${this.careerRound + 1} Weekend (Enter)`;
    const statsEl = document.getElementById("career-driver-stats");
    if (statsEl) {
      const pd = this.progression.data;
      const nextXp = 200 + (pd.level - 1) * 120;
      statsEl.innerHTML =
        `<span>LV <strong>${pd.level}</strong></span>` +
        `<span>XP <strong>${pd.xp}/${nextXp}</strong></span>` +
        `<span>REP <strong>${pd.reputation}</strong></span>` +
        `<span>WINS <strong>${pd.totalWins}</strong></span>` +
        `<span>PODIUMS <strong>${pd.totalPodiums}</strong></span>` +
        `<span>OVERTAKES <strong>${pd.totalOvertakes}</strong></span>` +
        `<span>BADGES <strong>${pd.achievements.length}</strong></span>`;
    }

    const bpEl = document.getElementById("career-rd-blueprint");
    if (bpEl) {
      bpEl.innerHTML = renderCarBlueprintSvg(this.careerUpgrades, this.careerPendingUpgrades);
    }

    const engList = document.getElementById("career-engine-list");
    if (engList) {
      const activePu: EngineSupplierId = this.careerUpgrades.engineSupplier ?? "honda";
      engList.innerHTML = "";
      (Object.keys(ENGINE_SUPPLIERS) as EngineSupplierId[]).forEach((puId) => {
        const pu = ENGINE_SUPPLIERS[puId];
        const isActive = puId === activePu;
        const switchCost = this.careerRound === 0 ? 0 : 2.0;
        const card = document.createElement("div");
        card.className = `rd-engine-card rd-visual-engine${isActive ? " active" : ""}`;
        card.style.setProperty("--pu-color", pu.color);
        card.innerHTML = `
          <div class="rd-eng-head">
            ${renderEngineBadgeSvg(pu.color)}
            <div class="rd-eng-title">
              <strong style="color:${pu.color};">${pu.name}</strong>
              <small>${pu.tag}</small>
            </div>
            ${isActive ? `<span class="rd-active-led" title="Fitted Power Unit"></span>` : ""}
          </div>
          ${renderEngineStatBars(puId)}
        `;
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = `mini-btn${isActive ? "" : " secondary"}`;
        btn.textContent = isActive
          ? "FITTED IN CAR"
          : switchCost === 0
            ? "Fit Power Unit"
            : `Switch • $${switchCost.toFixed(1)}M`;
        btn.disabled = isActive || (!this.unlimitedMoney && this.careerBudget < switchCost);
        btn.addEventListener("click", () => {
          if (isActive) return;
          if (!this.unlimitedMoney && this.careerBudget < switchCost) return;
          if (!this.unlimitedMoney) this.careerBudget -= switchCost;
          this.careerUpgrades.engineSupplier = puId;
          this.careerRdLog.unshift(`OK [R${this.careerRound + 1}] Fitted ${pu.name} power unit.`);
          this.spawnGrid(null, false);
          this.saveActiveCareerProfile();
          this.renderCareerHq();
        });
        card.appendChild(btn);
        engList.appendChild(card);
      });
    }

    const pipeEl = document.getElementById("career-rd-pipeline");
    if (pipeEl) {
      pipeEl.innerHTML = renderDeliveryTimeline(this.careerPendingUpgrades, this.careerRound);
    }

    const logEl = document.getElementById("career-rd-log");
    if (logEl) {
      logEl.innerHTML = this.careerRdLog
        .slice(0, 4)
        .map((line) => {
          const cls = line.startsWith("OK") ? " ok" : line.startsWith("FAIL") ? " fail" : "";
          return `<div class="rd-log-item${cls}">${line}</div>`;
        })
        .join("");
    }

    const upgradeDefs: Array<{
      key: RdPartKey;
      title: string;
      focus: string;
      what: string;
      cost: number;
    }> = [
      { key: "frontWing", title: "Front Wing Aero", focus: "Apex Turn-In", cost: 2.2, what: "More aero grip from the front wing, for sharper turn-in." },
      { key: "rearWing", title: "Rear Wing & Diffuser", focus: "High-Speed Grip", cost: 2.3, what: "More rear downforce, for stability and corner-exit grip." },
      { key: "floor", title: "Venturi Floor", focus: "Downforce Seal", cost: 2.8, what: "Biggest aero gain per level. Helps fast sweeps." },
      { key: "ice", title: "ICE Power Unit", focus: "Top Speed", cost: 2.8, what: "Biggest engine-side gain per level: more power." },
      { key: "ersBattery", title: "MGU-K / ERS Pack", focus: "Electric Deploy", cost: 2.4, what: "Adds power from the hybrid system." },
      { key: "chassis", title: "Chassis Tub", focus: "Weight & Agility", cost: 2.6, what: "A small gain to both power and grip." },
      { key: "cooling", title: "Brake & Tyre Cooling", focus: "Thermal Life", cost: 1.9, what: "Speeds up pit service slightly. No tyre-wear effect yet." },
      { key: "pitCrew", title: "Pit Crew & Guns", focus: "Stop Speed", cost: 1.8, what: "Shortens pit stops. The main pit-time upgrade." },
    ];

    this.careerUpgradesEl.innerHTML = "";
    for (const u of upgradeDefs) {
      const lv = this.careerUpgrades[u.key] ?? 0;
      const inFlight = this.careerPendingUpgrades.find((p) => p.partKey === u.key);
      const maxed = lv >= 4;
      const stdCost = Number((u.cost * (1 + lv * 0.18)).toFixed(1));
      const rushCost = Number((stdCost * 1.35).toFixed(1));
      const canStd = !maxed && !inFlight && (this.unlimitedMoney || this.careerBudget >= stdCost);
      const canRush = !maxed && !inFlight && (this.unlimitedMoney || this.careerBudget >= rushCost);
      const curPct = lv * 25;
      const nextPct = maxed ? 0 : 25;

      const card = document.createElement("div");
      card.className = `upgrade-card rd-visual-card${inFlight ? " in-flight" : maxed ? " maxed" : ""}`;
      card.innerHTML = `
        <div class="rd-card-head">
          ${renderPartIconSvg(u.key, lv)}
          <div class="rd-card-title">
            <strong>${u.title}</strong>
            <small>${u.focus}</small>
          </div>
        </div>
        <p class="rd-what">${u.what}</p>
        ${renderTierPips(lv, Boolean(inFlight))}
        <div class="rd-bar-track rd-part-track" title="Upgrade progress">
          <div class="rd-bar-fill" style="width:${curPct}%;background:${lv >= 4 ? "#fbbf24" : lv >= 3 ? "#21d58b" : "#00d9ff"};"></div>
          ${nextPct > 0 ? `<div class="rd-bar-preview${inFlight ? " pulse" : ""}" style="width:${nextPct}%;"></div>` : ""}
        </div>
      `;

      const pair = document.createElement("div");
      pair.className = "rd-btn-pair";

      const stdBtn = document.createElement("button");
      stdBtn.type = "button";
      stdBtn.className = "mini-btn rd-btn-visual";
      stdBtn.innerHTML = maxed
        ? `<span>MAX SPEC FITTED</span>`
        : inFlight
          ? `<span>IN FACTORY &bull; R${inFlight.arrivesAtRound + 1}</span>`
          : `<span class="rd-btn-main">🛡 Standard &bull; +2 Races</span><span class="rd-btn-side"><i class="rd-risk-meter"><b style="width:95%;background:#21d58b;"></b></i>$${stdCost.toFixed(1)}M</span>`;
      stdBtn.disabled = !canStd;
      stdBtn.addEventListener("click", () => {
        if (!canStd) return;
        this.careerBudget = this.unlimitedMoney ? 999999 : this.careerBudget - stdCost;
        this.careerPendingUpgrades.push({
          id: `rd-${Date.now()}-${u.key}`,
          partKey: u.key,
          title: u.title,
          targetLevel: lv + 1,
          arrivesAtRound: this.careerRound + 2,
          rushed: false,
          successChance: 0.95,
          cost: stdCost,
        });
        this.saveActiveCareerProfile();
        this.renderCareerHq();
      });

      const rushBtn = document.createElement("button");
      rushBtn.type = "button";
      rushBtn.className = "mini-btn rd-rush-btn rd-btn-visual";
      rushBtn.innerHTML = maxed
        ? `<span>MAX</span>`
        : inFlight
          ? `<span>AWAITING QA</span>`
          : `<span class="rd-btn-main">⚡ Rush &bull; Next Race</span><span class="rd-btn-side"><i class="rd-risk-meter"><b style="width:62%;background:#ffb020;"></b></i>$${rushCost.toFixed(1)}M</span>`;
      rushBtn.disabled = !canRush;
      rushBtn.addEventListener("click", () => {
        if (!canRush) return;
        this.careerBudget = this.unlimitedMoney ? 999999 : this.careerBudget - rushCost;
        this.careerPendingUpgrades.push({
          id: `rd-${Date.now()}-${u.key}`,
          partKey: u.key,
          title: u.title,
          targetLevel: lv + 1,
          arrivesAtRound: this.careerRound + 1,
          rushed: true,
          successChance: 0.62,
          cost: rushCost,
        });
        this.saveActiveCareerProfile();
        this.renderCareerHq();
      });

      pair.appendChild(stdBtn);
      pair.appendChild(rushBtn);
      card.appendChild(pair);
      this.careerUpgradesEl.appendChild(card);
    }

    const playerSpec = getCarSpec(this.selectedCarId);
    renderSponsors(this.careerDuo, (bonus) => {
      this.careerBudget += bonus;
      this.saveActiveCareerProfile();
      this.renderCareerHq();
    });
    applyRoster(this.careerDuo.roster, this.selectedCarId);
    renderTeam(this.careerDuo, this.selectedCarId, this.careerBudget, (cost) => {
      this.careerBudget -= cost;
      this.saveActiveCareerProfile();
      this.renderCareerHq();
    });
    renderDuo(this.careerDuo, playerSpec, this.selectedRacerSlot, this.careerPoints.get(playerSpec.id) ?? 0);
    const sorted = [...CAR_CATALOG].sort(
      (a, b) => (this.constructorPoints.get(b.id) ?? 0) - (this.constructorPoints.get(a.id) ?? 0)
    );
    this.careerStandingsRows.innerHTML = sorted
      .map((spec, pos) => {
        const isP = spec.id === playerSpec.id;
        const pts = this.constructorPoints.get(spec.id) ?? 0;
        const rName =
          isP && this.selectedRacerSlot === 2 ? spec.driver2Name : spec.driverName;
        const driver = isP ? `YOU (${rName})` : rName;
        return `<tr${isP ? ' class="player-row"' : ""}><td>P${pos + 1}</td><td>${driver}</td><td>${spec.teamName}</td><td>${pts}</td></tr>`;
      })
      .join("");
    this.syncCareerToStore();
  }

  private syncCareerToStore(): void {
    const cal = this.getActiveCalendar();
    const preset = cal[this.careerRound] ?? cal[0];
    const playerSpec = getCarSpec(this.selectedCarId);
    const accent = `#${playerSpec.primaryHex.toString(16).padStart(6, "0")}`;
    document.documentElement.style.setProperty("--team-accent", accent);
    const sprintRounds = this.getSprintRounds();
    const pd = this.progression.data;
    const u = this.careerUpgrades;
    const activeIds = new Set(cal.map((c) => c.id));
    const driverSorted = [...CAR_CATALOG].sort(
      (a, b) => (this.careerPoints.get(b.id) ?? 0) - (this.careerPoints.get(a.id) ?? 0)
    );
    const teamSorted = [...CAR_CATALOG].sort(
      (a, b) => (this.constructorPoints.get(b.id) ?? 0) - (this.constructorPoints.get(a.id) ?? 0)
    );
    const spent = this.careerPendingUpgrades.reduce((sum, x) => sum + x.cost, 0) +
      ((u.frontWing ?? 0) + (u.rearWing ?? 0) + (u.floor ?? 0) + (u.ice ?? 0) + (u.ersBattery ?? 0) + (u.chassis ?? 0) + (u.cooling ?? 0) + (u.pitCrew ?? 0)) * 2.4;
    const mateName = playerSpec.driver2Name;
    const mateAgent = AGENTS.find((a) => a[0] === mateName);
    const pWccPos = teamSorted.findIndex((c) => c.id === playerSpec.id) + 1;
    const gridFilter = useCareerStore.getState().gridRankFilter;
    const gridRanking = computeGridRanking(this.careerDynamics, this.selectedCarId, u, gridFilter);
    const matePace = mateAgent ? mateAgent[1] : Math.max(0.84, playerSpec.aiPace - 0.015);
    const teamIdx = CAR_CATALOG.findIndex((c) => c.id === playerSpec.id) + 1;
    const seasonalTarget =
      playerSpec.aiPace >= 0.93
        ? "Fight for Top 3 in Constructors"
        : playerSpec.aiPace >= 0.89
          ? "Finish Top 6 in Constructors"
          : "Score points & beat midfield rivals";

    useCareerStore.getState().syncCareer({
      open: this.phase.kind === "career_hq",
      gameMode: this.gameMode,
      round: this.careerRound + 1,
      totalRounds: cal.length,
      resumeSessionLabel: this.getCareerResumeSessionLabel(),
      weekendResume: this.weekendResume,
      budget: this.careerBudget,
      costCapLimit: 135,
      costCapSpent: Math.min(135, spent),
      nextTrack: preset
        ? {
            id: preset.id,
            name: preset.name,
            country: preset.country,
            isSprint: sprintRounds.includes(preset.id),
            laps: this.raceRules.customLaps ?? this.gpLaps,
          }
        : null,
      driverName: this.selectedRacerSlot === 2 ? playerSpec.driver2Name : playerSpec.driverName,
      teamName: playerSpec.teamName,
      teamId: playerSpec.id,
      teamAccent: accent,
      carNumber: this.selectedRacerSlot === 2 ? playerSpec.car2Number : playerSpec.carNumber,
      driver2Number: this.selectedRacerSlot === 2 ? playerSpec.carNumber : playerSpec.car2Number,
      driverLevel: pd.level,
      driverXp: pd.xp,
      driverXpNext: 200 + (pd.level - 1) * 120,
      myPoints: this.careerPoints.get(playerSpec.id) ?? 0,
      weatherMode: this.weatherMode,
      customLaps: this.raceRules.customLaps ?? this.gpLaps,
      maxLaps: this.getMaxLapsFor305km(),
      racingSeriesEnabled: this.racingSeriesEnabled,
      rules: {
        mandatoryPit: this.raceRules.mandatoryPit,
        safetyCar: this.raceRules.safetyCar,
        flagsEnabled: this.raceRules.flagsEnabled,
      },
      upgrades: {
        frontWing: u.frontWing ?? 0,
        rearWing: u.rearWing ?? 0,
        floor: u.floor ?? 0,
        ice: u.ice ?? 0,
        ersBattery: u.ersBattery ?? 0,
        chassis: u.chassis ?? 0,
        cooling: u.cooling ?? 0,
        pitCrew: u.pitCrew ?? 0,
      },
      engineSupplier: u.engineSupplier ?? "honda",
      pendingUpgrades: this.careerPendingUpgrades.map((x) => ({
        partKey: x.partKey,
        label: x.title,
        mode: x.rushed ? "RUSH" : "STD",
        readyRound: x.arrivesAtRound + 1,
        racesLeft: Math.max(1, x.arrivesAtRound - this.careerRound),
        targetLevel: x.targetLevel,
        riskFail: x.rushed,
      })),
      failedUpgradeParts: Array.from(this.careerFailedUpgrades),
      rdLog: [...this.careerRdLog],
      carStats: {
        aero: Math.min(100, 48 + (u.frontWing ?? 0) * 5 + (u.rearWing ?? 0) * 5 + (u.floor ?? 0) * 6),
        power: Math.min(100, 50 + (u.ice ?? 0) * 6 + (u.ersBattery ?? 0) * 5 + (u.chassis ?? 0) * 3),
        chassis: Math.min(100, 50 + (u.chassis ?? 0) * 8 + (u.floor ?? 0) * 3),
        reliability: Math.min(100, 55 + (u.cooling ?? 0) * 8),
        pit: Math.min(100, 45 + (u.pitCrew ?? 0) * 11),
      },
      driverStats: {
        pace: Math.min(99, 72 + pd.level * 2),
        racecraft: Math.min(99, 70 + pd.level * 2),
        awareness: Math.min(99, 69 + Math.min(20, pd.totalPodiums)),
        tyreMgmt: Math.min(99, 70 + pd.level),
      },
      playerRatings: driverRatingsFor(playerSpec.aiPace, teamIdx + pd.level, this.careerDynamics.playerGripBonus),
      teammateRatings: driverRatingsFor(matePace, teamIdx + 3, this.careerDynamics.teammatePaceBonus),
      constructorsRank: pWccPos,
      seasonalTarget,
      dynamics: {
        ...this.careerDynamics,
        teamPerf: { ...this.careerDynamics.teamPerf },
        teammateH2H: { ...this.careerDynamics.teammateH2H },
        rivalry: this.careerDynamics.rivalry ? { ...this.careerDynamics.rivalry } : null,
      },
      gridRanking,
      duo: { ...this.careerDuo },
      teammateName: mateName,
      teammateSalary: mateAgent?.[2] ?? 0.3,
      driverStandings: driverSorted.map((spec, idx) => ({
        pos: idx + 1,
        name: spec.id === playerSpec.id && this.selectedRacerSlot === 2 ? spec.driver2Name : spec.driverName,
        team: spec.teamName,
        color: `#${spec.primaryHex.toString(16).padStart(6, "0")}`,
        pts: this.careerPoints.get(spec.id) ?? 0,
        isPlayer: spec.id === playerSpec.id,
      })),
      constructorStandings: teamSorted.map((spec, idx) => ({
        pos: idx + 1,
        team: spec.teamName,
        color: `#${spec.primaryHex.toString(16).padStart(6, "0")}`,
        pts: this.constructorPoints.get(spec.id) ?? 0,
        isPlayer: spec.id === playerSpec.id,
      })),
      calendar: TRACK_PRESETS.map((spec) => {
        const active = activeIds.has(spec.id);
        const rIdx = active ? cal.findIndex((c) => c.id === spec.id) : -1;
        return {
          id: spec.id,
          name: spec.name,
          country: spec.country,
          roundNum: active ? rIdx + 1 : null,
          active,
          isSprint: active && sprintRounds.includes(spec.id),
          status: !active ? "off" : rIdx < this.careerRound ? "done" : rIdx === this.careerRound ? "next" : "upcoming",
        };
      }),
      boardConfidence: this.careerDynamics.boardConfidence,
      regulationNote: this.careerDynamics.regulationNote,
    });
  }

  private buildPauseAndLeaderboardControls(): void {
    document.getElementById("btn-open-leaderboards")?.addEventListener("click", () => {
      this.leaderboardsOpen = true;
      this.renderLeaderboards();
      this.updateOverlays();
    });
    document.getElementById("btn-lb-close")?.addEventListener("click", () => {
      this.leaderboardsOpen = false;
      this.updateOverlays();
    });

    // Track QA / Automated Validation Dashboard
    const qaOverlay = document.getElementById("overlay-track-tests");
    const qaValidator = new TrackValidationSystem();
    let qaReport: SuiteReport | null = null;
    const qaBadge = (ok: boolean) =>
      `<span class="qa-pill ${ok ? "pass" : "fail"}">${ok ? "PASS" : "FAIL"}</span>`;
    const renderQaReport = (report: SuiteReport) => {
      qaReport = report;
      const setTxt = (id: string, val: string) => {
        const el = document.getElementById(id);
        if (el) el.textContent = val;
      };
      setTxt("qa-sum-total", String(report.totalMaps));
      setTxt("qa-sum-tested", String(report.testedMaps));
      setTxt("qa-sum-pass", String(report.passedMaps));
      setTxt("qa-sum-warn", String(report.warningMaps));
      setTxt("qa-sum-fail", String(report.failedMaps));
      setTxt("qa-sum-pct", `${report.validationPct}%`);
      const badge = document.getElementById("qa-overall-badge");
      if (badge) {
        badge.textContent =
          report.failedMaps > 0
            ? `${report.failedMaps} FAILED`
            : report.warningMaps > 0
              ? `ALL VALID (${report.warningMaps} WARN)`
              : "ALL PASS";
        badge.className = `pill ${report.failedMaps > 0 ? "penalty" : report.warningMaps > 0 ? "slipstream" : "flag-green"}`;
      }
      const rows = document.getElementById("qa-rows");
      if (rows) {
        rows.innerHTML = report.results
          .map(
            (r) =>
              `<tr>` +
              `<td><strong>${r.trackName}</strong></td>` +
              `<td>${qaBadge(r.geometry)}</td>` +
              `<td>${qaBadge(r.vehicleGrounding)}</td>` +
              `<td>${qaBadge(r.collisions)}</td>` +
              `<td>${qaBadge(r.pitLane)}</td>` +
              `<td>${qaBadge(r.environment)}</td>` +
              `<td>${qaBadge(r.navigation)}</td>` +
              `<td>${qaBadge(r.performance)}</td>` +
              `<td><strong>${r.score}</strong></td>` +
              `<td><span class="qa-pill ${r.status.toLowerCase()}">${r.status}</span></td>` +
              `</tr>`
          )
          .join("");
      }
      const drawer = document.getElementById("qa-log-drawer");
      if (drawer) {
        const lines: string[] = [];
        for (const r of report.results) {
          if (r.errors.length === 0 && r.warnings.length === 0) continue;
          lines.push(`• ${r.trackName} (${r.status} — score ${r.score})`);
          for (const e of r.errors) lines.push(`   [ERROR] ${e}`);
          for (const w of r.warnings) lines.push(`   [WARN]  ${w}`);
        }
        drawer.textContent = lines.length > 0 ? lines.join("\n") : "Zero errors and zero warnings across all tested tracks.";
      }
    };
    const openQa = () => {
      qaOverlay?.classList.remove("hidden");
      if (!qaReport) renderQaReport(qaValidator.validateAllTracks());
    };
    document.getElementById("btn-open-track-qa")?.addEventListener("click", openQa);
    document.getElementById("pause-btn-track-qa")?.addEventListener("click", openQa);
    document.getElementById("qa-btn-close")?.addEventListener("click", () => {
      qaOverlay?.classList.add("hidden");
    });
    document.getElementById("qa-btn-run-all")?.addEventListener("click", () => {
      renderQaReport(qaValidator.validateAllTracks());
    });
    document.getElementById("qa-btn-run-current")?.addEventListener("click", () => {
      const single = qaValidator.validateTrack(this.track.spec);
      const merged: TrackTestResult[] = qaReport
        ? qaReport.results.map((r) => (r.trackId === single.trackId ? single : r))
        : [single];
      if (qaReport && !merged.some((r) => r.trackId === single.trackId)) merged.push(single);
      renderQaReport(buildSuiteReport(merged));
    });
    document.getElementById("qa-btn-retest-failed")?.addEventListener("click", () => {
      if (!qaReport) {
        renderQaReport(qaValidator.validateAllTracks());
        return;
      }
      const next = qaReport.results.map((r) => {
        if (r.status !== "FAIL") return r;
        const spec = qaValidator.discoverAllTracks().find((s) => s.id === r.trackId);
        return spec ? qaValidator.validateTrack(spec) : r;
      });
      renderQaReport(buildSuiteReport(next));
    });
    document.getElementById("qa-btn-toggle-logs")?.addEventListener("click", () => {
      document.getElementById("qa-log-drawer")?.classList.toggle("hidden");
    });
    document.getElementById("qa-btn-export")?.addEventListener("click", () => {
      const rep = qaReport ?? qaValidator.validateAllTracks();
      const blob = new Blob([exportReportAsJson(rep)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `track-validation-report-${Date.now()}.json`;
      a.click();
      URL.revokeObjectURL(url);
    });

    // 11-Class Vehicle Showroom & Livery Customizer
    type ManifestItem = {
      id: string;
      displayName: string;
      teamLabel: string;
      number: string;
      category: string;
      specClass?: string;
      year: number;
      primaryColor: string;
      tris?: { lod0: number };
    };
    const srOverlay = document.getElementById("overlay-showroom");
    const srTabsEl = document.getElementById("sr-class-tabs");
    const srGridEl = document.getElementById("sr-grid");
    const srPaintEl = document.getElementById("sr-paint-swatches");
    const srWheelEl = document.getElementById("sr-wheel-swatches");
    const srStatusEl = document.getElementById("sr-status");
    const srNumInput = document.getElementById("sr-number-input") as HTMLInputElement | null;
    const srClasses = [
      "All",
      "F1",
      "F2",
      "F3",
      "IndyCar",
      "Formula E",
      "Endurance",
      "LMP2",
      "GT3",
      "GT4",
      "GT2",
      "GTE",
      "CUP",
      "NASCAR",
      "TCR",
      "Supercars",
      "Rally1",
      "Rally2",
      "Rally3",
      "Rally4",
      "Historic",
    ];
    let srVehicles: ManifestItem[] = [];
    let srFilter = "All";
    let srSelected: ManifestItem | null = null;
    let srPaintHex = "";
    let srWheelHex = CUSTOM_WHEEL_PRESETS[0].hex;

    const renderSrDetail = () => {
      if (!srSelected) return;
      const prof = getPhysicsProfile(srSelected.specClass, srSelected.category);
      const snd = getSoundProfileForVehicleId(srSelected.id, srSelected.specClass);
      const setTxt = (id: string, v: string) => {
        const el = document.getElementById(id);
        if (el) el.textContent = v;
      };
      setTxt("sr-spec-class", srSelected.specClass ?? srSelected.category.toUpperCase());
      setTxt("sr-car-title", `${srSelected.displayName} (${srSelected.year})`);
      setTxt("sr-team-sub", `${srSelected.teamLabel} • #${srSelected.number}`);
      if (srNumInput && !srNumInput.value) srNumInput.value = srSelected.number;
      const statsEl = document.getElementById("sr-stats");
      if (statsEl) {
        const rows = [
          ["POWER", `${prof.horsepower} HP`],
          ["TORQUE", `${prof.torqueNm} Nm`],
          ["WEIGHT", `${prof.massKg} kg`],
          ["DRIVETRAIN", prof.drivetrain],
          ["TOP SPEED", `${prof.maxSpeedKmh} km/h`],
          ["HANDLING", `${prof.handlingRating}/10`],
          ["ABS / TC", `${prof.absEnabled ? "ON" : "OFF"} / ${prof.tcEnabled ? "ON" : "OFF"}`],
          ["AUDIO", snd.replace(/_/g, " ").toUpperCase()],
        ];
        statsEl.innerHTML = rows
          .map(([k, v]) => `<div class="sr-stat"><small>${k}</small><strong>${v}</strong></div>`)
          .join("");
      }
    };

    const renderSrGrid = () => {
      if (!srGridEl) return;
      const filtered =
        srFilter === "All"
          ? srVehicles
          : srVehicles.filter((v) => (v.specClass ?? "F1") === srFilter);
      const badge = document.getElementById("sr-count-badge");
      if (badge) badge.textContent = `${filtered.length} VEHICLES`;
      srGridEl.innerHTML = filtered
        .map(
          (v) =>
            `<button type="button" class="sr-item${srSelected?.id === v.id ? " active" : ""}" data-sr-id="${v.id}" style="--swatch:${v.primaryColor}">` +
            `<strong>${v.displayName}</strong>` +
            `<small>${v.specClass ?? v.category.toUpperCase()} • ${v.teamLabel}</small>` +
            `</button>`
        )
        .join("");
      srGridEl.querySelectorAll<HTMLButtonElement>("[data-sr-id]").forEach((btn) => {
        btn.addEventListener("click", () => {
          srSelected = srVehicles.find((v) => v.id === btn.dataset.srId) ?? null;
          if (srSelected && srNumInput) srNumInput.value = srSelected.number;
          renderSrGrid();
          renderSrDetail();
        });
      });
    };

    const renderSrSwatches = () => {
      if (srPaintEl) {
        srPaintEl.innerHTML = CUSTOM_PAINT_PRESETS.map(
          (p) =>
            `<button type="button" class="sr-swatch${srPaintHex === p.hex ? " active" : ""}" title="${p.name}" data-sr-paint="${p.hex}" style="background:${p.hex || "linear-gradient(135deg,#dc1e24 50%,#1e293b 50%)"}"></button>`
        ).join("");
        srPaintEl.querySelectorAll<HTMLButtonElement>("[data-sr-paint]").forEach((b) => {
          b.addEventListener("click", () => {
            srPaintHex = b.dataset.srPaint ?? "";
            renderSrSwatches();
          });
        });
      }
      if (srWheelEl) {
        srWheelEl.innerHTML = CUSTOM_WHEEL_PRESETS.map(
          (w) =>
            `<button type="button" class="sr-swatch${srWheelHex === w.hex ? " active" : ""}" title="${w.name}" data-sr-wheel="${w.hex}" style="background:${w.hex}"></button>`
        ).join("");
        srWheelEl.querySelectorAll<HTMLButtonElement>("[data-sr-wheel]").forEach((b) => {
          b.addEventListener("click", () => {
            srWheelHex = b.dataset.srWheel ?? CUSTOM_WHEEL_PRESETS[0].hex;
            renderSrSwatches();
          });
        });
      }
    };

    document.getElementById("btn-open-showroom")?.addEventListener("click", async () => {
      preloadSessionAssets(this.vehicleClass);
      srOverlay?.classList.remove("hidden");
      if (srTabsEl && srTabsEl.children.length === 0) {
        srTabsEl.innerHTML = srClasses
          .map((cls) => `<button type="button" class="sr-tab${cls === srFilter ? " active" : ""}" data-sr-cls="${cls}">${cls === "Historic" ? "Classic Rally" : cls}</button>`)
          .join("");
        srTabsEl.querySelectorAll<HTMLButtonElement>("[data-sr-cls]").forEach((b) => {
          b.addEventListener("click", () => {
            srFilter = b.dataset.srCls ?? "All";
            srTabsEl.querySelectorAll(".sr-tab").forEach((t) => t.classList.toggle("active", t === b));
            renderSrGrid();
          });
        });
      }
      renderSrSwatches();
      if (srVehicles.length === 0) {
        try {
          const res = await fetch("/models/vehicles/manifest.json");
          const data = (await res.json()) as { vehicles: ManifestItem[] };
          srVehicles = data.vehicles ?? [];
          srSelected = srVehicles[0] ?? null;
        } catch {
          if (srStatusEl) srStatusEl.textContent = "Failed to load vehicle manifest.";
        }
      }
      renderSrGrid();
      renderSrDetail();
    });

    document.getElementById("sr-btn-close")?.addEventListener("click", () => {
      srOverlay?.classList.add("hidden");
    });
    document.getElementById("sr-btn-reset")?.addEventListener("click", () => {
      clearPlayerSelectedVehicle();
      srPaintHex = "";
      srWheelHex = CUSTOM_WHEEL_PRESETS[0].hex;
      renderSrSwatches();
      if (srStatusEl) srStatusEl.textContent = "Reset to factory team vehicle & livery.";
    });
    document.getElementById("sr-btn-select")?.addEventListener("click", async () => {
      if (!srSelected) return;
      if (srStatusEl) srStatusEl.textContent = `Loading ${srSelected.displayName}...`;
      const ok = await setPlayerSelectedVehicle(
        srSelected.id,
        srSelected.category,
        srPaintHex || undefined,
        srWheelHex || undefined
      );
      if (ok) {
        const snd = getSoundProfileForVehicleId(srSelected.id, srSelected.specClass);
        this.sound.setEngineProfile(snd);
        this.activeDisciplineSpecClass = srSelected.specClass;
        if (srSelected.category === "rally") this.vehicleClass = "rally";
        else if (srSelected.category === "nascar") this.vehicleClass = "nascar";
        else if (srSelected.category === "gt" || srSelected.category === "touring") this.vehicleClass = "gt";
        else if (srSelected.category === "endurance") this.vehicleClass = "endurance";
        else this.vehicleClass = "f1";
        this.renderTrackSelector();
        this.safetyCar.setDiscipline(this.vehicleClass, this.selectedTrackId);
        // Each hypercar body belongs to one team, so picking it picks that team and its livery.
        const owner = CAR_CATALOG.find((c) => HYPER_TEAMS[c.id].model === srSelected?.id);
        if (srSelected.category === "endurance" && owner) {
          this.selectCar(owner.id);
          if (!srPaintHex && srWheelHex === CUSTOM_WHEEL_PRESETS[0].hex) clearPlayerSelectedVehicle();
        }
        // Immediately refresh the Main Menu 3D showcase car when closing Showroom
        if (this.phase.kind === "title") {
          this.spawnGrid(null, false);
        }
        if (srStatusEl) {
          srStatusEl.textContent = `Selected ${srSelected.displayName} (${snd.replace(/_/g, " ")}) — start any session to drive it!`;
        }
      } else if (srStatusEl) {
        srStatusEl.textContent = `Could not load GLB for ${srSelected.id}.`;
      }
    });

    // Dedicated NASCAR Real-World Circuit Selector (36 circuits)
    const nsOverlay = document.getElementById("overlay-nascar-tracks");
    const nsTabsEl = document.getElementById("ns-cat-tabs");
    const nsGridEl = document.getElementById("ns-grid");
    const nsPreviewEl = document.getElementById("ns-preview-box");
    const nsStatsEl = document.getElementById("ns-stats");
    const nsWeatherRow = document.getElementById("ns-weather-row");
    const nsLapsInput = document.getElementById("ns-laps-input") as HTMLInputElement | null;
    const nsStatusEl = document.getElementById("ns-status");
    const nsCategories: Array<{ key: "all" | NascarCategory; label: string }> = [
      { key: "all", label: "All (36)" },
      { key: "superspeedways", label: "Superspeedways (4)" },
      { key: "intermediate", label: "Intermediate (10)" },
      { key: "short_tracks", label: "Short Tracks (8)" },
      { key: "road_courses", label: "Road Courses (10)" },
      { key: "dirt_ovals", label: "Dirt Ovals (4)" },
    ];
    let nsFilter: "all" | NascarCategory = "all";
    let nsSelected: NascarTrackEntry = NASCAR_TRACK_CATALOG[0];
    let nsWeather: NascarWeatherPreset = "day";

    const renderNsPreview = (entry: NascarTrackEntry) => {
      if (!nsPreviewEl) return;
      const pts = entry.spec.controlPoints;
      if (!pts.length) {
        nsPreviewEl.innerHTML = "";
        return;
      }
      let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
      for (const [x, z] of pts) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (z < minZ) minZ = z;
        if (z > maxZ) maxZ = z;
      }
      const w = 280;
      const h = 148;
      const pad = 18;
      const spanX = Math.max(1, maxX - minX);
      const spanZ = Math.max(1, maxZ - minZ);
      const scale = Math.min((w - pad * 2) / spanX, (h - pad * 2) / spanZ);
      const ox = (w - spanX * scale) * 0.5;
      const oz = (h - spanZ * scale) * 0.5;
      const mapPt = ([x, z]: [number, number]) => [ox + (x - minX) * scale, oz + (z - minZ) * scale] as const;
      const poly = pts.map((p) => mapPt(p).map((v) => v.toFixed(1)).join(",")).join(" ");
      const [sx, sy] = mapPt(pts[0]);
      const stroke = entry.surface === "dirt" ? "#d97706" : entry.category === "road_courses" ? "#4ade80" : "#f8fafc";
      nsPreviewEl.innerHTML =
        `<svg viewBox="0 0 ${w} ${h}" role="img" aria-label="${entry.name} outline">` +
        `<polygon points="${poly}" fill="none" stroke="rgba(148,163,184,0.22)" stroke-width="11" stroke-linejoin="round" />` +
        `<polygon points="${poly}" fill="none" stroke="${stroke}" stroke-width="3.2" stroke-linejoin="round" />` +
        `<circle cx="${sx.toFixed(1)}" cy="${sy.toFixed(1)}" r="4.8" fill="#ef4444" stroke="#fff" stroke-width="1.5" />` +
        `</svg>`;
    };

    const renderNsDetail = () => {
      const setTxt = (id: string, v: string) => {
        const el = document.getElementById(id);
        if (el) el.textContent = v;
      };
      setTxt("ns-cat-pill", nsSelected.category.replace(/_/g, " ").toUpperCase());
      setTxt("ns-track-title", nsSelected.name);
      setTxt("ns-track-location", `${nsSelected.location} • ${nsSelected.nightCapable ? "Lights Available" : "Daylight Venue"}`);
      renderNsPreview(nsSelected);
      if (nsLapsInput) nsLapsInput.value = String(nsSelected.defaultLaps);
      if (nsStatsEl) {
        const rows = [
          ["LENGTH", `${nsSelected.lengthMiles.toFixed(2)} mi (${nsSelected.lengthMeters} m)`],
          ["TURNS", `${nsSelected.turns}`],
          ["BANKING", nsSelected.bankingLabel],
          ["SURFACE", nsSelected.surface.toUpperCase()],
          ["ELEVATION Δ", `${nsSelected.elevationDeltaM.toFixed(0)} m`],
          ["DEFAULT LAPS", `${nsSelected.defaultLaps}`],
        ];
        nsStatsEl.innerHTML = rows
          .map(([k, v]) => `<div class="sr-stat"><small>${k}</small><strong>${v}</strong></div>`)
          .join("");
      }
      if (nsWeatherRow) {
        nsWeatherRow.querySelectorAll<HTMLButtonElement>("[data-ns-weather]").forEach((btn) => {
          btn.classList.toggle("active", btn.dataset.nsWeather === nsWeather);
        });
      }
    };

    const renderNsGrid = () => {
      if (!nsGridEl) return;
      const filtered =
        nsFilter === "all"
          ? NASCAR_TRACK_CATALOG
          : NASCAR_TRACK_CATALOG.filter((t) => t.category === nsFilter);
      const badge = document.getElementById("ns-count-badge");
      if (badge) badge.textContent = `${filtered.length} CIRCUITS`;
      nsGridEl.innerHTML = filtered
        .map(
          (t) =>
            `<button type="button" class="sr-item${nsSelected.id === t.id ? " active" : ""}" data-ns-id="${t.id}" data-ns-cat="${t.category}">` +
            `<strong>${t.name}</strong>` +
            `<small>${t.location} • ${t.lengthMiles.toFixed(2)} mi • ${t.turns}T</small>` +
            `</button>`
        )
        .join("");
      nsGridEl.querySelectorAll<HTMLButtonElement>("[data-ns-id]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const found = NASCAR_TRACK_CATALOG.find((t) => t.id === btn.dataset.nsId);
          if (found) {
            nsSelected = found;
            renderNsGrid();
            renderNsDetail();
          }
        });
      });
    };

    document.getElementById("btn-open-nascar")?.addEventListener("click", () => {
      nsOverlay?.classList.remove("hidden");
      if (nsTabsEl && nsTabsEl.children.length === 0) {
        nsTabsEl.innerHTML = nsCategories
          .map((c) => `<button type="button" class="sr-tab${c.key === nsFilter ? " active" : ""}" data-ns-filter="${c.key}">${c.label}</button>`)
          .join("");
        nsTabsEl.querySelectorAll<HTMLButtonElement>("[data-ns-filter]").forEach((b) => {
          b.addEventListener("click", () => {
            nsFilter = (b.dataset.nsFilter as "all" | NascarCategory) ?? "all";
            nsTabsEl.querySelectorAll(".sr-tab").forEach((t) => t.classList.toggle("active", t === b));
            renderNsGrid();
          });
        });
      }
      if (nsWeatherRow) {
        nsWeatherRow.querySelectorAll<HTMLButtonElement>("[data-ns-weather]").forEach((b) => {
          b.onclick = () => {
            nsWeather = (b.dataset.nsWeather as NascarWeatherPreset) ?? "day";
            nsWeatherRow.querySelectorAll(".sr-tab").forEach((t) => t.classList.toggle("active", t === b));
          };
        });
      }
      renderNsGrid();
      renderNsDetail();
    });

    document.getElementById("ns-btn-close")?.addEventListener("click", () => {
      nsOverlay?.classList.add("hidden");
    });

    document.getElementById("ns-btn-race")?.addEventListener("click", () => {
      const lapsRaw = Number(nsLapsInput?.value ?? nsSelected.defaultLaps);
      const laps = Math.max(1, Math.min(500, Math.round(Number.isFinite(lapsRaw) ? lapsRaw : nsSelected.defaultLaps)));
      const spec: TrackSpec = {
        ...nsSelected.spec,
        laps,
        environment: getNascarEnvironment(nsWeather),
      };
      this.weatherMode = nsWeather === "rain" ? "wet" : "dry";
      this.weather = nsWeather === "rain" ? "wet" : "dry";
      this.gameMode = "driver_only";
      this.raceRules.customLaps = null;
      this.gpLaps = laps;
      this.enabledSessions = {
        practice: false,
        sprint_quali: false,
        sprint_race: false,
        quali: false,
        quali_q1: false,
        quali_q2: false,
        quali_q3: false,
        gp_race: true,
      };
      if (nsStatusEl) nsStatusEl.textContent = `Launching ${nsSelected.name} (${laps} laps, ${nsWeather})...`;
      nsOverlay?.classList.add("hidden");
      this.loadTrack(spec);
      this.startWeekend();
    });

    // Cheat code: UNLIMITEDMONEY (or HESOYAM / F1RICH)
    const cheatInput = document.getElementById("cheat-code-input") as HTMLInputElement | null;
    const cheatStatus = document.getElementById("cheat-status");
    const MONEY_BACKUP = "f1_3d_gp_money_backup_v1";
    // Write money straight into the save too: autosave is paused while a resume is pending
    const storeMoney = () => {
      const money = {
        unlimitedMoney: this.unlimitedMoney,
        racingCoins: this.racingCoins,
        careerBudget: this.careerBudget,
      };
      const saved = SaveManager.load();
      if (saved) SaveManager.save({ ...saved, ...money });
      if (this.pendingSavedGame) Object.assign(this.pendingSavedGame, money);
      this.syncSelectorHighlights();
      this.syncCreatorUI();
      this.autoSave();
    };
    const applyCheat = () => {
      const code = (cheatInput?.value ?? "").trim().toUpperCase();
      if (code === "UNLIMITEDMONEY" || code === "HESOYAM" || code === "F1RICH") {
        if (!this.unlimitedMoney) {
          localStorage.setItem(
            MONEY_BACKUP,
            JSON.stringify([this.racingCoins, this.careerBudget, this.creatorProject.team.budgetMillions])
          );
        }
        this.unlimitedMoney = true;
        this.careerBudget = 999999;
        this.racingCoins = 999999;
        this.creatorProject.team.budgetMillions = 999999;
        if (cheatStatus) cheatStatus.textContent = "UNLIMITED MONEY ACTIVE!";
        storeMoney();
      } else if (code === "NOMONEY") {
        // Undo: restore the balances from before the cheat
        const [coins, budget, creatorBudget] = JSON.parse(
          localStorage.getItem(MONEY_BACKUP) ?? "[0, 10, null]"
        ) as [number, number, number | null];
        this.unlimitedMoney = false;
        this.racingCoins = coins >= 999999 ? 0 : coins;
        this.careerBudget = budget >= 999999 ? 10 : budget;
        this.creatorProject.team.budgetMillions =
          creatorBudget ?? defaultCreatorProject().team.budgetMillions;
        localStorage.removeItem(MONEY_BACKUP);
        if (cheatStatus) cheatStatus.textContent = "UNLIMITED MONEY OFF";
        storeMoney();
      } else if (cheatStatus) {
        cheatStatus.textContent = "Unknown code";
      }
    };
    document.getElementById("btn-apply-cheat")?.addEventListener("click", applyCheat);
    cheatInput?.addEventListener("keydown", (e) => {
      if (e.key === "Enter") applyCheat();
    });

    // Main Menu Settings & Dev Tools modal
    const msOverlay = document.getElementById("overlay-menu-settings");
    const syncMenuGfxBtns = (): void => {
      const cur = this.engine?.graphicsQuality ?? "medium";
      document.querySelectorAll<HTMLElement>("[data-menu-gfx]").forEach((btn) => {
        btn.classList.toggle("active", btn.dataset.menuGfx === cur);
      });
      const vq = getVehicleQuality();
      document.querySelectorAll<HTMLElement>("[data-menu-vqual]").forEach((btn) => {
        btn.classList.toggle("active", btn.dataset.menuVqual === vq);
      });
      const fcap = this.engine?.getFrameCapMode() ?? useTelemetryStore.getState().frameCapMode;
      document.querySelectorAll<HTMLElement>("[data-menu-fcap]").forEach((btn) => {
        btn.classList.toggle("active", btn.dataset.menuFcap === fcap);
      });
      const fpsOv = useTelemetryStore.getState().showPerfOverlay;
      document.querySelectorAll<HTMLElement>("[data-menu-fpsov]").forEach((btn) => {
        btn.classList.toggle("active", (btn.dataset.menuFpsov === "on") === fpsOv);
      });
    };
    document.getElementById("btn-open-menu-settings")?.addEventListener("click", () => {
      syncMenuGfxBtns();
      msOverlay?.classList.remove("hidden");
    });
    document.getElementById("btn-close-menu-settings")?.addEventListener("click", () => {
      msOverlay?.classList.add("hidden");
    });
    msOverlay?.addEventListener("click", (ev) => {
      if (ev.target === msOverlay) msOverlay.classList.add("hidden");
    });
    document.querySelectorAll<HTMLElement>("[data-menu-gfx]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const q = btn.dataset.menuGfx as "low" | "medium" | "high" | undefined;
        if (!q || !this.engine) return;
        this.engine.setGraphicsQuality(q);
        setLowMemoryLodMode(q === "low" || this.engine.isMobileDevice);
        this.sound.setLightweightMode(q === "low" || this.engine.isMobileDevice);
        useTelemetryStore.getState().syncTelemetry({ graphicsQuality: q });
        syncMenuGfxBtns();
      });
    });
    document.querySelectorAll<HTMLElement>("[data-menu-fcap]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const cap = btn.dataset.menuFcap as "auto" | "60" | "120" | undefined;
        if (!cap || !this.engine) return;
        this.engine.setFrameCapMode(cap);
        useTelemetryStore.getState().setFrameCapMode(cap);
        syncMenuGfxBtns();
      });
    });
    document.querySelectorAll<HTMLElement>("[data-menu-fpsov]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const show = btn.dataset.menuFpsov === "on";
        useTelemetryStore.getState().setShowPerfOverlay(show);
        syncMenuGfxBtns();
      });
    });
    this.syncDamageModeButtons();
    document.querySelectorAll<HTMLElement>("[data-damage-mode]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const mode = btn.dataset.damageMode as DamageMode | undefined;
        if (mode !== "off" && mode !== "medium" && mode !== "realistic") return;
        setDamageMode(mode);
        this.syncDamageModeButtons();
      });
    });
    document.querySelectorAll<HTMLElement>("[data-menu-vqual]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const next = btn.dataset.menuVqual as "normal" | "blender" | undefined;
        if (!next) return;
        this.applyVehicleQuality(next);
        syncMenuGfxBtns();
      });
    });

    // Multiplayer Login & Lobby
    const mpUserIn = document.getElementById("mp-username") as HTMLInputElement | null;
    const mpPassIn = document.getElementById("mp-password") as HTMLInputElement | null;
    const mpAuthMsg = document.getElementById("mp-auth-msg");
    const mpWsStatus = document.getElementById("mp-ws-status");
    const mpRoomNameIn = document.getElementById("mp-room-name") as HTMLInputElement | null;
    const mpRoomCodeIn = document.getElementById("mp-room-code") as HTMLInputElement | null;
    const mpRoomPassIn = document.getElementById("mp-room-pass") as HTMLInputElement | null;
    const mpPartnerIn = document.getElementById("mp-partner-name") as HTMLInputElement | null;
    const mpGridSlider = document.getElementById("mp-grid-size") as HTMLInputElement | null;
    const mpGridVal = document.getElementById("mp-grid-size-val");
    const mpTransportSel = document.getElementById("mp-transport") as HTMLSelectElement | null;
    const mpDbUrlIn = document.getElementById("mp-db-url") as HTMLInputElement | null;
    const mpDbKeyIn = document.getElementById("mp-db-key") as HTMLInputElement | null;
    const mpPublicList = document.getElementById("mp-public-list");
    const mpPartnerNote = document.getElementById("mp-partner-note");

    if (mpDbUrlIn) mpDbUrlIn.value = this.mpBackend.cfg.supabaseUrl;
    if (mpDbKeyIn) mpDbKeyIn.value = this.mpBackend.cfg.supabaseAnonKey;

    const mpVehicleBlock = document.getElementById("mp-vehicle-block");
    const mpVehicleClassSel = document.getElementById("mp-vehicle-class") as HTMLSelectElement | null;
    const mpVehicleSel = document.getElementById("mp-vehicle-select") as HTMLSelectElement | null;
    type MpManifestVehicle = {
      id: string;
      displayName: string;
      category: string;
      specClass?: string;
      teamLabel?: string;
      primaryColor?: string;
    };
    let mpManifestVehicles: MpManifestVehicle[] = [];
    const populateMpVehicles = () => {
      if (!mpVehicleSel) return;
      const prev = mpVehicleSel.value || "auto";
      const cls = mpVehicleClassSel?.value ?? "All";
      const filtered =
        cls === "All"
          ? mpManifestVehicles
          : mpManifestVehicles.filter((v) => (v.specClass ?? "F1") === cls);
      mpVehicleSel.innerHTML =
        `<option value="auto">Current / Showroom Selection</option>` +
        filtered
          .map(
            (v) =>
              `<option value="${v.id}">${v.displayName} (${v.specClass ?? v.category.toUpperCase()})</option>`
          )
          .join("");
      if (prev !== "auto" && filtered.some((v) => v.id === prev)) {
        mpVehicleSel.value = prev;
      } else {
        mpVehicleSel.value = "auto";
      }
    };
    const ensureMpVehiclesLoaded = async () => {
      if (mpManifestVehicles.length > 0) {
        populateMpVehicles();
        return;
      }
      try {
        const res = await fetch("/models/vehicles/manifest.json");
        const data = (await res.json()) as { vehicles?: MpManifestVehicle[] };
        mpManifestVehicles = data.vehicles ?? [];
        populateMpVehicles();
      } catch {
        // Leave default "Current / Showroom Selection" option intact
      }
    };

    const refreshMpConfigUI = () => {
      document.querySelectorAll<HTMLElement>("[data-mp-mode]").forEach((btn) => {
        const active = btn.dataset.mpMode === this.mpMode;
        btn.classList.toggle("active", active);
        btn.classList.toggle("secondary", !active);
      });
      document.getElementById("mp-vis-public")?.classList.toggle("active", this.mpVisibility === "public");
      document.getElementById("mp-vis-public")?.classList.toggle("secondary", this.mpVisibility !== "public");
      document.getElementById("mp-vis-private")?.classList.toggle("active", this.mpVisibility === "private");
      document.getElementById("mp-vis-private")?.classList.toggle("secondary", this.mpVisibility !== "private");
      if (mpVehicleBlock) {
        mpVehicleBlock.classList.toggle("hidden", this.mpMode !== "gp_race");
      }
      const teams = Math.max(1, Math.ceil(this.mpGridSize / 2));
      if (mpGridVal) {
        mpGridVal.textContent = `${this.mpGridSize} Drivers (${teams} Team${teams === 1 ? "" : "s"} • AI Backfill)`;
      }
      if (mpPartnerNote) {
        mpPartnerNote.textContent =
          this.mpMode === "team_career" || this.mpMode === "driver_only"
            ? "LOCKED: Co-op partner drives Seat 2 on your exact team. Remaining grid slots backfill with AI."
            : this.mpMode === "mario_kart"
              ? "Mario Kart PLUS: 30 Power-Ups, 3-Life Pit Revive, Fusions & Chaos Sectors. FIA flags disabled."
              : this.mpMode === "race_weekend"
                ? "Race Weekend: Short Qualifying + Race. Choose Discipline and car inside the Waiting Room."
                : "Simple Race: Pick F1 (2025/2026), GT3, GT4, Rally, or Endurance inside the Waiting Room.";
      }
    };

    const refreshPublicServers = async () => {
      if (!mpPublicList) return;
      const rooms = await this.mpBackend.listPublicServers();
      if (rooms.length === 0) {
        mpPublicList.innerHTML = `<div class="hint">No public servers found yet — create one above!</div>`;
        return;
      }
      mpPublicList.innerHTML = "";
      for (const room of rooms) {
        const row = document.createElement("div");
        row.className = "mp-room-row";
        const modeTxt =
          room.mode === "team_career"
            ? "Team+Driver Career"
            : room.mode === "driver_only"
              ? "Pure Driver"
              : room.mode === "mario_kart"
                ? "Mario Kart"
                : "Grand Prix";
        row.innerHTML = `
          <div class="mp-room-meta">
            <strong>${room.name} <span style="color:#00d9ff;">[${room.code}]</span></strong>
            <small>${modeTxt} &bull; ${room.humanPlayers.length}/${room.maxDrivers} (${room.maxDrivers - room.humanPlayers.length} AI) &bull; ${room.transport === "webrtc_p2p" ? "WebRTC UDP" : room.transport === "supabase_realtime" ? "Supabase RT" : "Local DB"}</small>
          </div>
        `;
        const joinBtn = document.createElement("button");
        joinBtn.type = "button";
        joinBtn.className = "mini-btn";
        joinBtn.textContent = "Join";
        joinBtn.addEventListener("click", async () => {
          const user = this.mpUser ?? "Guest";
          const res = await this.mpBackend.joinRoom(room.code, "", user);
          if (res.ok && res.room) {
            this.mpActiveRoom = res.room;
            this.mpIsHost = res.room.host.toLowerCase() === (this.mpUser ?? "Guest").trim().toLowerCase();
            this.mpMode = res.room.mode;
            this.mpGridSize = res.room.maxDrivers;
            this.mpPartnerName = res.room.partnerName;
            this.mpVisibility = res.room.visibility;
            this.mpTransport = res.room.transport;
            if (mpGridSlider) mpGridSlider.value = String(res.room.maxDrivers);
            if (mpPartnerIn) mpPartnerIn.value = res.room.partnerName;
            if (mpRoomCodeIn) mpRoomCodeIn.value = res.room.code;
            if (res.room.settings) {
              applyMpRoomSettings(res.room.settings);
            } else if (res.room.trackId && TRACK_PRESETS.some((t) => t.id === res.room!.trackId)) {
              this.selectTrack(res.room.trackId as TrackId);
            }
            const status = this.mpBackend.connectTransport(res.room);
            if (mpWsStatus) mpWsStatus.textContent = status;
            refreshMpConfigUI();
            openMpRoomPage();
            void refreshPublicServers();
          } else if (mpWsStatus) {
            mpWsStatus.textContent = res.msg;
          }
        });
        row.appendChild(joinBtn);
        mpPublicList.appendChild(row);
      }
    };

    document.querySelectorAll<HTMLElement>("[data-mp-mode]").forEach((btn) => {
      btn.addEventListener("click", () => {
        this.mpMode = (btn.dataset.mpMode as MpGameMode) || "gp_race";
        refreshMpConfigUI();
      });
    });
    document.getElementById("mp-vis-public")?.addEventListener("click", () => {
      this.mpVisibility = "public";
      refreshMpConfigUI();
    });
    document.getElementById("mp-vis-private")?.addEventListener("click", () => {
      this.mpVisibility = "private";
      refreshMpConfigUI();
    });
    mpGridSlider?.addEventListener("input", () => {
      this.mpGridSize = Math.max(2, Math.min(22, Number(mpGridSlider.value) || 22));
      refreshMpConfigUI();
    });
    mpPartnerIn?.addEventListener("input", () => {
      this.mpPartnerName = mpPartnerIn.value.trim();
    });
    mpTransportSel?.addEventListener("change", () => {
      this.mpTransport = (mpTransportSel.value as MpTransportMode) || "webrtc_p2p";
    });
    mpDbUrlIn?.addEventListener("change", () => {
      this.mpBackend.saveConfig(mpDbUrlIn.value, mpDbKeyIn?.value ?? "");
    });
    mpDbKeyIn?.addEventListener("change", () => {
      this.mpBackend.saveConfig(mpDbUrlIn?.value ?? "", mpDbKeyIn.value);
    });

    mpVehicleClassSel?.addEventListener("change", () => {
      populateMpVehicles();
    });
    document.getElementById("mp-btn-open-showroom")?.addEventListener("click", () => {
      document.getElementById("btn-open-showroom")?.click();
    });

    const mpDriverNameIn = document.getElementById("mp-driver-name") as HTMLInputElement | null;
    const ensureMpUser = (): string => {
      const existing = (this.mpUser ?? "").trim();
      if (existing) return existing;
      try {
        const saved = (localStorage.getItem("f1_mp_driver_name") ?? "").trim();
        if (saved) {
          this.mpUser = saved;
          return saved;
        }
      } catch {
        // ignore storage errors
      }
      const generated = `Driver_${Math.floor(100 + Math.random() * 900)}`;
      this.mpUser = generated;
      try {
        localStorage.setItem("f1_mp_driver_name", generated);
      } catch {
        // ignore storage errors
      }
      return generated;
    };
    mpDriverNameIn?.addEventListener("input", () => {
      const clean = mpDriverNameIn.value.trim().slice(0, 20);
      this.mpUser = clean || ensureMpUser();
      try {
        localStorage.setItem("f1_mp_driver_name", this.mpUser);
      } catch {
        // ignore storage errors
      }
      const badge = document.getElementById("mp-auth-badge");
      if (badge) badge.textContent = `ONLINE: ${this.mpUser}`;
    });

    document.getElementById("btn-open-multiplayer")?.addEventListener("click", () => {
      ensureMpUser();
      this.multiplayerOpen = true;
      this.mpRoomPageOpen = false;
      this.syncMultiplayerUI();
      refreshMpConfigUI();
      void ensureMpVehiclesLoaded();
      void refreshPublicServers();
      this.updateOverlays();
    });
    document.getElementById("mp-btn-close")?.addEventListener("click", () => {
      this.multiplayerOpen = false;
      this.mpRoomPageOpen = false;
      this.updateOverlays();
    });
    document.getElementById("mp-btn-register")?.addEventListener("click", () => {
      const res = SaveManager.registerAccount(mpUserIn?.value ?? "", mpPassIn?.value ?? "");
      if (mpAuthMsg) mpAuthMsg.textContent = res.msg;
      if (res.ok) {
        this.mpUser = SaveManager.getActiveUser();
        this.syncMultiplayerUI();
        refreshMpConfigUI();
        void refreshPublicServers();
      }
    });
    document.getElementById("mp-btn-login")?.addEventListener("click", () => {
      const res = SaveManager.loginAccount(mpUserIn?.value ?? "", mpPassIn?.value ?? "");
      if (mpAuthMsg) mpAuthMsg.textContent = res.msg;
      if (res.ok) {
        this.mpUser = SaveManager.getActiveUser();
        this.syncMultiplayerUI();
        refreshMpConfigUI();
        void refreshPublicServers();
      }
    });
    document.getElementById("mp-btn-logout")?.addEventListener("click", () => {
      SaveManager.logoutAccount();
      this.mpUser = null;
      this.mpSocket?.close();
      this.mpSocket = null;
      this.mpBackend.disconnect();
      this.mpActiveRoom = null;
      if (mpAuthMsg) mpAuthMsg.textContent = "Signed out.";
      this.syncMultiplayerUI();
    });
    document.getElementById("mp-btn-refresh")?.addEventListener("click", () => {
      void refreshPublicServers();
    });
    const genRoomCode = (): string => {
      const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
      let out = "F1-";
      for (let i = 0; i < 6; i++) out += chars[Math.floor(Math.random() * chars.length)];
      return out;
    };
    if (mpRoomCodeIn && !mpRoomCodeIn.value.trim()) {
      mpRoomCodeIn.value = genRoomCode();
    }
    const mpRoomPage = document.getElementById("overlay-mp-room");
    let mpRoomPollTimer: number | null = null;
    let mpAutoLaunchedRoomId: string | null = null;
    const stopMpRoomPoll = (): void => {
      if (mpRoomPollTimer !== null) {
        window.clearInterval(mpRoomPollTimer);
        mpRoomPollTimer = null;
      }
    };
    const currentMpRoomSettings = (): MpRoomSettings => ({
      gameMode: this.mpMode,
      discipline: this.mpDiscipline,
      f1Era: this.mpF1Era,
      laps: this.mpLaps,
      aiGridFill: this.mpAiGridFill,
      aiMode: this.mpAiMode,
      practiceCount: this.practiceCount,
      qualiCount: this.qualiCount,
      aiDifficulty: this.aiDifficulty,
      aiDifficultyLevel: f1DifficultyLevel(this.aiDifficulty),
      sprintEnabled: !!(this.enabledSessions.sprint_quali && this.enabledSessions.sprint_race),
      formationLapEnabled: this.formationLapEnabled,
      safetyCarId: this.safetyCar.currentSpec.id,
      rulebookId: this.activeRulebook.id,
      weatherMode: this.weatherMode,
      weatherSeed: this.weatherSeed,
      forecastAccuracy: this.forecastAccuracy,
      trackId: this.selectedTrackId,
    });
    const applyMpRoomSettings = (s: MpRoomSettings | null | undefined): void => {
      if (!s) return;
      if (
        s.gameMode === "gp_race" ||
        s.gameMode === "race_weekend" ||
        s.gameMode === "mario_kart" ||
        s.gameMode === "team_career" ||
        s.gameMode === "driver_only"
      ) {
        this.mpMode = s.gameMode;
      }
      if (
        s.discipline === "f1" ||
        s.discipline === "gt3" ||
        s.discipline === "gt4" ||
        s.discipline === "rally" ||
        s.discipline === "endurance"
      ) {
        this.mpDiscipline = s.discipline;
      }
      if (typeof s.safetyCarId === "string" && s.safetyCarId.trim()) {
        this.safetyCar.setSpecById(s.safetyCarId.trim());
      }
      const syncedRb = sanitizeRulebookId(s.rulebookId);
      if (syncedRb) {
        if (syncedRb === "NASCAR") this.vehicleClass = "nascar";
        else if (syncedRb === "RALLY") this.vehicleClass = "rally";
        else if (syncedRb === "ENDURANCE") this.vehicleClass = "endurance";
        else if (syncedRb === "GT") this.vehicleClass = "gt";
        else this.vehicleClass = "f1";
        this.syncRulebookBadge();
      }
      if (s.f1Era === 2025 || s.f1Era === 2026) {
        this.mpF1Era = s.f1Era;
        setF1RegYear(s.f1Era);
      }
      if (typeof s.laps === "number" && s.laps >= 1 && s.laps <= 60) {
        this.mpLaps = Math.round(s.laps);
      }
      if (typeof s.aiGridFill === "boolean") {
        this.mpAiGridFill = s.aiGridFill;
      }
      if (s.aiMode === "STD" || s.aiMode === "AGGRO + TOW") {
        this.mpAiMode = s.aiMode;
        this.teammateTow = s.aiMode === "AGGRO + TOW";
      }
      if (s.practiceCount === 0 || s.practiceCount === 1 || s.practiceCount === 2 || s.practiceCount === 3) {
        this.practiceCount = s.practiceCount;
        this.enabledSessions.practice = s.practiceCount > 0;
      }
      if (s.qualiCount === 0 || s.qualiCount === 1 || s.qualiCount === 2 || s.qualiCount === 3) {
        this.qualiCount = s.qualiCount;
        this.enabledSessions.quali = s.qualiCount > 0;
      }
      if (isF1AiDifficulty(s.aiDifficulty)) {
        this.applyF1Difficulty(s.aiDifficulty);
      } else if (typeof s.aiDifficultyLevel === "number" && Number.isFinite(s.aiDifficultyLevel)) {
        this.applyF1Difficulty(nearestF1Difficulty(s.aiDifficultyLevel));
      }
      if (typeof s.sprintEnabled === "boolean") {
        this.enabledSessions.sprint_quali = s.sprintEnabled;
        this.enabledSessions.sprint_race = s.sprintEnabled;
      }
      if (typeof s.formationLapEnabled === "boolean") {
        this.formationLapEnabled = s.formationLapEnabled;
      }
      if (s.weatherSeed) this.weatherSeed = s.weatherSeed;
      if (s.forecastAccuracy) this.forecastAccuracy = s.forecastAccuracy;
      if (s.weatherMode === "chaos" || s.weatherMode === "random" || s.weatherMode === "dry" || s.weatherMode === "damp" || s.weatherMode === "wet") {
        this.weatherMode = s.weatherMode;
      }
      if (s.trackId && s.trackId !== this.selectedTrackId && TRACK_PRESETS.some((t) => t.id === s.trackId)) {
        this.selectTrack(s.trackId as TrackId);
      }
    };
    const pushAdminRoomSettings = (): void => {
      if (!this.mpActiveRoom || !isCurrentUserRoomAdmin()) return;
      void this.mpBackend.updateRoomMeta(this.mpActiveRoom.code, this.mpActiveRoom.host, {
        mode: this.mpMode,
        settings: currentMpRoomSettings(),
        trackId: this.selectedTrackId,
      });
    };
    this._pushMpRoomSettings = pushAdminRoomSettings;
    this._syncMpGathering = () => syncGatheringRoom();
    type MpPickableVehicle = {
      id: string;
      category: string;
      name: string;
      teamLabel: string;
      carClass: string;
      color: string;
      teamId: CarModelId;
      seat: 1 | 2;
    };
    const discLabel = (d: MpDiscipline): string => {
      switch (d) {
        case "f1": return `Formula 1 (${this.mpF1Era})`;
        case "f2": return "F2";
        case "f3": return "F3";
        case "indycar": return "IndyCar";
        case "formula_e": return "Formula E";
        case "gt3": return "GT3";
        case "gt4": return "GT4";
        case "cup": return "CUP";
        case "nascar": return "NASCAR";
        case "tcr": return "TCR";
        case "supercars": return "Supercars";
        case "lmp2": return "LMP2";
        case "rally": return "Rally";
        case "endurance": return "Endurance";
      }
    };
    const modeLabel = (m: MpGameMode): string => {
      switch (m) {
        case "gp_race": return "Simple Race";
        case "race_weekend": return "Race Weekend";
        case "mario_kart": return "Mario Kart PLUS";
        case "team_career": return "Co-Op Team";
        case "driver_only": return "Driver Only";
      }
    };
    const getMpVehiclesForDiscipline = (
      disc: MpDiscipline,
      f1Era: 2025 | 2026,
      endSub: "Hypercar" | "GT3"
    ): MpPickableVehicle[] => {
      if (disc === "f1") {
        const list: MpPickableVehicle[] = [];
        for (const c of CAR_CATALOG) {
          const vid = getF1VehicleIdForTeam(c.id, f1Era);
          const hex = `#${c.primaryHex.toString(16).padStart(6, "0")}`;
          list.push({
            id: vid,
            category: "f1",
            name: `${c.driverName} (#${carNo(c)})`,
            teamLabel: c.teamName,
            carClass: `F1 ${f1Era}`,
            color: hex,
            teamId: c.id,
            seat: 1,
          });
          list.push({
            id: vid,
            category: "f1",
            name: `${c.driver2Name} (#${carNo(c, c.car2Number)})`,
            teamLabel: c.teamName,
            carClass: `F1 ${f1Era}`,
            color: hex,
            teamId: c.id,
            seat: 2,
          });
        }
        return list;
      }
      const match = mpManifestVehicles.filter((v) => {
        const sc = v.specClass ?? "";
        if (disc === "gt3") return sc === "GT3";
        if (disc === "gt4") return sc === "GT4";
        if (disc === "cup") return sc === "CUP";
        if (disc === "nascar") return sc === "NASCAR";
        if (disc === "tcr") return sc === "TCR";
        if (disc === "supercars") return sc === "Supercars";
        if (disc === "lmp2") return sc === "LMP2";
        if (disc === "f2") return sc === "F2";
        if (disc === "f3") return sc === "F3";
        if (disc === "indycar") return sc === "IndyCar";
        if (disc === "formula_e") return sc === "Formula E";
        if (disc === "rally") return v.category === "rally";
        if (disc === "endurance") return endSub === "GT3" ? sc === "GT3" : (sc === "Endurance" || sc === "LMP2");
        return false;
      });
      if (match.length > 0) {
        return match.map((v, idx) => {
          const matchedTid = getTeamForVehicleId(v.id, disc);
          const catEntry =
            (matchedTid ? CAR_CATALOG.find((c) => c.id === matchedTid) : undefined) ??
            CAR_CATALOG[idx % CAR_CATALOG.length];
          const seat: 1 | 2 =
            disc === "endurance" && endSub === "GT3"
              ? 2
              : matchedTid
                ? 1
                : (Math.floor(idx / CAR_CATALOG.length) % 2 === 0 ? 1 : 2);
          return {
            id: v.id,
            category: v.category,
            name: v.displayName,
            teamLabel: v.teamLabel ?? v.category.toUpperCase(),
            carClass: disc === "endurance" ? endSub : (v.specClass ?? v.category.toUpperCase()),
            color: v.primaryColor ?? `#${catEntry.primaryHex.toString(16).padStart(6, "0")}`,
            teamId: catEntry.id,
            seat,
          };
        });
      }
      return CAR_CATALOG.map((c) => ({
        id: c.id,
        category: disc === "rally" ? "rally" : disc === "endurance" ? "endurance" : "gt",
        name: c.teamName,
        teamLabel: disc.toUpperCase(),
        carClass: disc === "endurance" ? endSub : disc.toUpperCase(),
        color: `#${c.primaryHex.toString(16).padStart(6, "0")}`,
        teamId: c.id,
        seat: 1 as const,
      }));
    };
    const ensureValidLocalMpVehicle = (notifyReset: boolean): MpPickableVehicle => {
      const list = getMpVehiclesForDiscipline(this.mpDiscipline, this.mpF1Era, this.mpEnduranceSubClass);
      const cur = this.mpSelectedVehicle;
      const stillValid = cur && list.some((v) =>
        this.mpDiscipline === "f1"
          ? v.teamId === cur.teamId && v.seat === cur.seat && v.id === cur.id
          : v.id === cur.id
      );
      if (stillValid && cur) {
        return {
          ...cur,
          teamLabel: list.find((v) => v.id === cur.id)?.teamLabel ?? cur.carClass,
        };
      }
      const next = list[0];
      const wasSet = Boolean(cur);
      this.mpSelectedVehicle = { ...next };
      this.selectedRacerSlot = next.seat;
      this.selectedCarId = next.teamId;
      if (wasSet && notifyReset) {
        this.mpLocalReady = false;
        this.mpDisciplineNoticeText = `Discipline changed to ${discLabel(this.mpDiscipline)} — your car was reset to ${next.name}.`;
        if (this.mpActiveRoom) {
          void this.mpBackend
            .updatePlayerState(this.mpActiveRoom.code, ensureMpUser(), {
              teamId: next.teamId,
              seat: next.seat,
              teamLocked: this.mpDiscipline === "f1" ? this.mpTeamLockEnabled : false,
              vehicleId: next.id,
              vehicleCategory: next.category,
              vehicleName: next.name,
              carClass: next.carClass,
              ready: false,
            })
            .then((res) => {
              if (res.ok && res.playerStates && this.mpActiveRoom) {
                this.mpActiveRoom = { ...this.mpActiveRoom, playerStates: res.playerStates };
                syncGatheringRoom();
              }
            });
        }
      }
      return next;
    };

    const launchMultiplayerRace = async (): Promise<void> => {
      const user = ensureMpUser();
      stopMpRoomPoll();
      this.multiplayerOpen = false;
      this.mpRoomPageOpen = false;
      this.paused = false;
      this.mpRemotePeers.clear();
      this.mpHostAiSnapshot.clear();
      this.overlayMultiplayer.classList.add("hidden");
      mpRoomPage?.classList.add("hidden");
      document.getElementById("overlay-weekend-setup")?.classList.add("hidden");
      document.getElementById("overlay-career")?.classList.add("hidden");

      if (!this.mpActiveRoom) {
        this.mpActiveRoom = {
          id: `quick-${Date.now()}`,
          name: `${user}'s Lobby`,
          code: (mpRoomCodeIn?.value || genRoomCode()).trim().toUpperCase(),
          visibility: this.mpVisibility,
          host: user,
          mode: this.mpMode,
          maxDrivers: Math.max(2, Math.min(22, this.mpGridSize)),
          humanPlayers: this.mpPartnerName ? [user, this.mpPartnerName] : [user],
          partnerName: this.mpPartnerName,
          trackId: this.selectedTrackId,
          transport: this.mpTransport,
          createdAt: Date.now(),
          status: "started",
          settings: currentMpRoomSettings(),
        };
        this.mpIsHost = true;
        this.mpBackend.connectTransport(this.mpActiveRoom);
      } else {
        if (isCurrentUserRoomAdmin()) {
          this.mpIsHost = true;
          this.weatherSeed = F1Game.newSeed();
          this.rollWeatherIfRandom();
          void this.mpBackend.updateRoomMeta(this.mpActiveRoom.code, this.mpActiveRoom.host, {
            status: "started",
            mode: this.mpMode,
            settings: {
              ...currentMpRoomSettings(),
              resolvedWeather: this.weather,
              startedAt: Date.now(),
            },
            trackId: this.selectedTrackId,
          });
        } else {
          this.mpIsHost = false;
          if (this.mpActiveRoom.settings) {
            applyMpRoomSettings(this.mpActiveRoom.settings);
            const rw = this.mpActiveRoom.settings.resolvedWeather;
            if (rw === "dry" || rw === "damp" || rw === "wet") {
              this.weather = rw;
            } else {
              this.rollWeatherIfRandom();
            }
          } else {
            this.rollWeatherIfRandom();
          }
        }
        if (
          this.mpActiveRoom.trackId &&
          this.mpActiveRoom.trackId !== this.selectedTrackId &&
          TRACK_PRESETS.some((t) => t.id === this.mpActiveRoom!.trackId)
        ) {
          this.selectTrack(this.mpActiveRoom.trackId as TrackId);
        }
      }

      await ensureMpVehiclesLoaded();
      const myVeh = ensureValidLocalMpVehicle(false);
      this.selectedCarId = myVeh.teamId;
      this.selectedRacerSlot = myVeh.seat;
      this.teammateTow = this.mpAiMode === "AGGRO + TOW";

      // Map room discipline to runtime VehicleClass ("f1" | "gt" | "rally" | "endurance")
      if (this.mpDiscipline === "f1") {
        setF1RegYear(this.mpF1Era);
        this.vehicleClass = "f1";
      } else if (
        this.mpDiscipline === "f2" ||
        this.mpDiscipline === "f3" ||
        this.mpDiscipline === "indycar" ||
        this.mpDiscipline === "formula_e"
      ) {
        this.vehicleClass = "f1";
      } else if (
        this.mpDiscipline === "gt3" ||
        this.mpDiscipline === "gt4" ||
        this.mpDiscipline === "cup" ||
        this.mpDiscipline === "nascar" ||
        this.mpDiscipline === "tcr" ||
        this.mpDiscipline === "supercars"
      ) {
        this.vehicleClass = "gt";
      } else if (this.mpDiscipline === "rally") {
        this.vehicleClass = "rally";
      } else {
        this.vehicleClass = "endurance";
      }

      // Preload local player's chosen GLB & engine audio
      clearPlayerSelectedVehicle();
      const okLocal = await setPlayerSelectedVehicle(myVeh.id, myVeh.category);
      const sndProfile = getSoundProfileForVehicleId(myVeh.id, myVeh.carClass);
      this.sound.setEngineProfile(sndProfile);
      if (!okLocal && this.mpDiscipline === "f1") {
        clearPlayerSelectedVehicle();
      }

      // Clear & preload remote human players' chosen GLBs
      clearRemoteVehicleOverrides();
      const meKey = user.toLowerCase();
      const rStates = this.mpActiveRoom.playerStates ?? {};
      const remoteLoads: Array<Promise<boolean>> = [];
      for (const [uname, st] of Object.entries(rStates)) {
        if (uname.toLowerCase() === meKey) continue;
        if (st.vehicleId && st.vehicleId !== "f1" && st.vehicleCategory) {
          remoteLoads.push(
            setRemoteVehicleOverride(
              st.teamId,
              st.seat === 2 ? 2 : 1,
              st.vehicleId,
              st.vehicleCategory
            )
          );
        }
      }
      if (remoteLoads.length > 0) {
        await Promise.allSettled(remoteLoads);
      }

      // Apply selected game mode & rules
      const humans = Array.from(new Set(this.mpActiveRoom.humanPlayers.length ? this.mpActiveRoom.humanPlayers : [user]));
      this.activeGridCount = this.mpAiGridFill
        ? Math.max(2, Math.min(22, this.mpGridSize))
        : Math.max(2, humans.length);
      this.raceRules.customLaps = this.mpLaps;

      if (this.mpMode === "mario_kart") {
        this.gameMode = "mario_kart";
        this.raceRules.marioMode = true;
        this.raceRules.flagsEnabled = false;
        this.raceRules.safetyCar = false;
        this.practiceCount = 0;
        this.qualiCount = 0;
        this.enabledSessions.practice = false;
        this.enabledSessions.quali = false;
      } else if (this.mpMode === "race_weekend") {
        this.gameMode = "simple_race";
        this.raceRules.marioMode = false;
        this.raceRules.flagsEnabled = true;
        if (this.qualiCount === 0) {
          this.qualiCount = 1;
          this.enabledSessions.quali = true;
        }
      } else if (this.mpMode === "team_career" || this.mpMode === "driver_only") {
        this.gameMode = this.mpMode;
        this.raceRules.marioMode = false;
        this.raceRules.flagsEnabled = true;
      } else {
        this.gameMode = "simple_race";
        this.raceRules.marioMode = false;
        this.raceRules.flagsEnabled = true;
        this.practiceCount = 0;
        this.qualiCount = 0;
        this.enabledSessions.practice = false;
        this.enabledSessions.quali = false;
      }

      if (!this.mpActiveRoom.settings?.resolvedWeather) {
        this.rollWeatherIfRandom();
      }
      this.startWeekend();
      this.rebuildMarioKartProps();
      this.updateOverlays();
    };

    const mpDiscGroup = (d: MpDiscipline): DisciplineGroup => {
      if (d === "gt3" || d === "gt4" || d === "cup") return "GT";
      if (d === "rally") return "RALLY";
      if (d === "endurance" || d === "lmp2") return "ENDURANCE";
      if (d === "nascar") return "NASCAR";
      if (d === "f2" || d === "f3" || d === "indycar" || d === "formula_e") return "OPEN_WHEEL";
      if (d === "tcr" || d === "supercars") return "TOURING";
      return "F1";
    };
    const mpAdmTrackSel = document.getElementById("mp-adm-track") as HTMLSelectElement | null;
    const populateMpTrackSel = (): void => {
      if (!mpAdmTrackSel) return;
      const grp = mpDiscGroup(this.mpDiscipline);
      if (grp === "NASCAR") {
        const cats: Array<[string, string, (t: NascarTrackEntry) => boolean]> = [
          ["superspeedways", "2026 SUPERSPEEDWAYS", (t) => t.calendarEra === "2026" && t.category === "superspeedways"],
          ["intermediate", "2026 INTERMEDIATE", (t) => t.calendarEra === "2026" && t.category === "intermediate"],
          ["short_tracks", "2026 SHORT TRACKS", (t) => t.calendarEra === "2026" && t.category === "short_tracks"],
          ["road_courses", "2026 ROAD COURSES", (t) => t.calendarEra === "2026" && t.category === "road_courses"],
          ["legacy", "LEGACY / BONUS", (t) => t.calendarEra === "LEGACY"],
          ["dirt", "DIRT / TRUCK", (t) => t.calendarEra === "DIRT"],
        ];
        mpAdmTrackSel.innerHTML = cats
          .map(([, label, fn]) => {
            const list = NASCAR_TRACK_CATALOG.filter(fn);
            return `<optgroup label="${label} (${list.length})">${list.map((t) => `<option value="${t.id}">${t.name}</option>`).join("")}</optgroup>`;
          })
          .join("");
        if (!NASCAR_TRACK_CATALOG.some((t) => t.id === this.selectedTrackId)) {
          this.selectedTrackId = NASCAR_TRACK_CATALOG[0].id as TrackId;
        }
        mpAdmTrackSel.value = this.selectedTrackId;
        return;
      }
      const matching = getTracksForDiscipline(grp);
      const others = TRACK_PRESETS.filter((t) => !matching.some((m) => m.id === t.id));
      mpAdmTrackSel.innerHTML =
        `<optgroup label="${disciplineTrackHeader(grp, matching.length)}">` +
        matching.map((t) => `<option value="${t.id}">${t.name}</option>`).join("") +
        `</optgroup>` +
        (others.length > 0
          ? `<optgroup label="ALL OTHER TRACKS">` +
            others.map((t) => `<option value="${t.id}">${t.name}</option>`).join("") +
            `</optgroup>`
          : "");
      mpAdmTrackSel.value = this.selectedTrackId;
    };

    const refreshRoomFromServer = (curCode: string): void => {
      void this.mpBackend.fetchRoomByCode(curCode).then((fresh) => {
        if (!fresh || !this.mpActiveRoom || this.mpActiveRoom.code !== curCode) return;
        const prevPass = this.mpActiveRoom.password;
        const prevDisc = this.mpDiscipline;
        const prevEra = this.mpF1Era;
        this.mpActiveRoom = { ...fresh, password: prevPass ?? fresh.password };
        if (!isCurrentUserRoomAdmin() && fresh.settings) {
          applyMpRoomSettings(fresh.settings);
          if (this.mpDiscipline !== prevDisc || this.mpF1Era !== prevEra) {
            ensureValidLocalMpVehicle(true);
          }
        }
        syncGatheringRoom();
        if (
          !isCurrentUserRoomAdmin() &&
          fresh.status === "started" &&
          mpAutoLaunchedRoomId !== fresh.id
        ) {
          mpAutoLaunchedRoomId = fresh.id;
          void launchMultiplayerRace();
        }
      });
    };

    const openMpRoomPage = (): void => {
      if (!this.mpActiveRoom) return;
      this.multiplayerOpen = false;
      this.mpRoomPageOpen = true;
      this.mpLocalReady = false;
      this.mpDisciplineNoticeText = "";
      mpAutoLaunchedRoomId = null;
      this.overlayMultiplayer.classList.add("hidden");
      mpRoomPage?.classList.remove("hidden");
      populateMpTrackSel();
      if (this.mpActiveRoom.settings) {
        applyMpRoomSettings(this.mpActiveRoom.settings);
      }
      const curCode = this.mpActiveRoom.code;
      this.mpBackend.connectTransport(this.mpActiveRoom, (msg) => {
        const d = msg as { type?: string; code?: string } | null;
        if (d?.code && d.code.toUpperCase() !== curCode.toUpperCase()) return;
        if (d?.type === "room-updated") {
          refreshRoomFromServer(curCode);
        } else if (d?.type === "race-go" && !isCurrentUserRoomAdmin() && this.phase.kind === "grid_briefing") {
          if (this.formationLapEnabled) this.startFormationLap();
          else this.skipToCountdownFromBriefing();
        }
      });
      void ensureMpVehiclesLoaded().then(() => {
        const v = ensureValidLocalMpVehicle(false);
        syncGatheringRoom();
        if (!this.mpActiveRoom) return;
        void this.mpBackend
          .updatePlayerState(this.mpActiveRoom.code, ensureMpUser(), {
            teamId: v.teamId,
            seat: v.seat,
            vehicleId: v.id,
            vehicleCategory: v.category,
            vehicleName: v.name,
            carClass: v.carClass,
            ready: false,
          })
          .then((res) => {
            if (res.playerStates && this.mpActiveRoom) {
              this.mpActiveRoom = { ...this.mpActiveRoom, playerStates: res.playerStates };
              syncGatheringRoom();
            }
          });
      });
      syncGatheringRoom();
      this.updateOverlays();
      stopMpRoomPoll();
      mpRoomPollTimer = window.setInterval(() => {
        if (!this.mpActiveRoom || !this.mpRoomPageOpen) {
          stopMpRoomPoll();
          return;
        }
        refreshRoomFromServer(this.mpActiveRoom.code);
      }, 2000);
    };
    document.getElementById("mp-page-leave-btn")?.addEventListener("click", () => {
      stopMpRoomPoll();
      this.voiceChat.disable();
      syncVoiceChatUI();
      this.mpLocalReady = false;
      this.mpRemotePeers.clear();
      this.mpHostAiSnapshot.clear();
      this.mpRoomPageOpen = false;
      this.multiplayerOpen = true;
      this.syncMultiplayerUI();
      this.updateOverlays();
    });
    document.getElementById("mp-page-copy-btn")?.addEventListener("click", async () => {
      const room = this.mpActiveRoom;
      if (!room) return;
      const url = typeof window !== "undefined" ? window.location.origin : "https://f1-3d-grand-prix.pages.dev";
      const invite = room.password
        ? `Join my F1 3D room!\nURL: ${url}\nCode: ${room.code}\nPassword: ${room.password}`
        : `Join my F1 3D room!\nURL: ${url}\nCode: ${room.code}`;
      try {
        await navigator.clipboard.writeText(invite);
        const b = document.getElementById("mp-page-copy-btn");
        if (b) b.textContent = "Copied ✓";
        window.setTimeout(() => {
          if (b) b.textContent = "Copy Invite";
        }, 1600);
      } catch {
        // Ignore clipboard errors
      }
    });
    document.getElementById("mp-page-launch-btn")?.addEventListener("click", () => {
      void launchMultiplayerRace();
    });

    const mpVehGridEl = document.getElementById("mp-vehicle-grid");
    const mpVehCountEl = document.getElementById("mp-veh-count-badge");
    const mpVehLabelEl = document.getElementById("mp-veh-section-label");
    const mpDiscNoticeEl = document.getElementById("mp-discipline-notice");
    const mpEndClassRow = document.getElementById("mp-endurance-class-row");
    const mpLivePillsEl = document.getElementById("mp-live-summary-pills");
    const mpF1EraRow = document.getElementById("mp-f1-era-row");
    const mpWeekendRows = document.getElementById("mp-weekend-session-rows");

    const populateMpRoomPickers = (): void => {
      if (!mpVehGridEl) return;
      const room = this.mpActiveRoom;
      const meKey = (this.mpUser ?? "Driver").trim().toLowerCase();
      const statesMap = room?.playerStates ?? {};
      const list = getMpVehiclesForDiscipline(this.mpDiscipline, this.mpF1Era, this.mpEnduranceSubClass);
      const myVeh = ensureValidLocalMpVehicle(false);

      if (mpEndClassRow) {
        mpEndClassRow.classList.toggle("hidden", this.mpDiscipline !== "endurance");
        mpEndClassRow.querySelectorAll<HTMLElement>("[data-mp-end-cls]").forEach((b) => {
          const active = b.dataset.mpEndCls === this.mpEnduranceSubClass;
          b.classList.toggle("active", active);
          b.classList.toggle("secondary", !active);
        });
      }
      if (mpVehLabelEl) {
        mpVehLabelEl.textContent =
          this.mpDiscipline === "f1"
            ? `STEP 1: PICK YOUR ${this.mpF1Era} F1 DRIVER (EXCLUSIVE) → STEP 2: CLICK OK`
            : `STEP 1: PICK YOUR ${discLabel(this.mpDiscipline).toUpperCase()} VEHICLE → STEP 2: CLICK OK`;
      }
      if (mpVehCountEl) {
        mpVehCountEl.textContent = `${list.length} CAR${list.length === 1 ? "" : "S"}`;
      }
      if (mpDiscNoticeEl) {
        if (this.mpDisciplineNoticeText) {
          mpDiscNoticeEl.textContent = this.mpDisciplineNoticeText;
          mpDiscNoticeEl.classList.remove("hidden");
        } else {
          mpDiscNoticeEl.classList.add("hidden");
        }
      }

      const takenByKey = new Map<string, string>();
      if (this.mpDiscipline === "f1") {
        for (const [uname, st] of Object.entries(statesMap)) {
          if (uname.toLowerCase() === meKey) continue;
          takenByKey.set(`${st.teamId}:${st.seat === 2 ? 2 : 1}`, uname);
        }
      }

      const curKey = `${myVeh.teamId}:${myVeh.seat}`;
      if (this.mpDiscipline === "f1" && takenByKey.has(curKey) && !this.mpLocalReady) {
        const free = list.find((v) => !takenByKey.has(`${v.teamId}:${v.seat}`));
        if (free) {
          this.mpSelectedVehicle = { ...free };
          this.selectedCarId = free.teamId;
          this.selectedRacerSlot = free.seat;
        }
      }

      const activeVeh = this.mpSelectedVehicle ?? myVeh;
      mpVehGridEl.innerHTML = list
        .map((v) => {
          const isF1 = this.mpDiscipline === "f1";
          const isSelected = isF1
            ? v.teamId === activeVeh.teamId && v.seat === activeVeh.seat
            : v.id === activeVeh.id;
          const taker = isF1 ? takenByKey.get(`${v.teamId}:${v.seat}`) : undefined;
          const disabled = Boolean(taker) || this.mpLocalReady;
          return (
            `<button type="button" class="mp-veh-card${isSelected ? " active" : ""}" ` +
            `data-mp-veh-id="${v.id}" data-mp-veh-team="${v.teamId}" data-mp-veh-seat="${v.seat}" ` +
            `data-mp-veh-cat="${v.category}" data-mp-veh-cls="${v.carClass}" ` +
            `data-mp-veh-name="${v.name.replace(/"/g, "&quot;")}" data-mp-veh-col="${v.color}" ` +
            `style="--swatch:${v.color}"${disabled ? " disabled" : ""}>` +
            `<span class="mp-veh-name">${v.name}</span>` +
            `<span class="mp-veh-meta"><span class="mp-veh-badge">${v.carClass}</span>${taker ? `<span class="mp-veh-taken">TAKEN (${taker})</span>` : `<span>${v.teamLabel}</span>`}</span>` +
            `</button>`
          );
        })
        .join("");

      mpVehGridEl.querySelectorAll<HTMLButtonElement>("[data-mp-veh-id]").forEach((btn) => {
        btn.addEventListener("click", () => {
          if (this.mpLocalReady) return;
          const id = btn.dataset.mpVehId ?? "";
          const teamId = (btn.dataset.mpVehTeam ?? CAR_CATALOG[0].id) as CarModelId;
          const seat: 1 | 2 = btn.dataset.mpVehSeat === "2" ? 2 : 1;
          const category = btn.dataset.mpVehCat ?? "f1";
          const carClass = btn.dataset.mpVehCls ?? "F1";
          const name = btn.dataset.mpVehName ?? id;
          const color = btn.dataset.mpVehCol ?? "#e10600";
          const prev = this.mpSelectedVehicle;
          this.mpSelectedVehicle = { id, category, name, teamId, seat, carClass, color };
          this.mpDisciplineNoticeText = "";
          this.selectedRacerSlot = seat;
          this.selectedCarId = teamId;
          this.autoSave();
          syncGatheringRoom();
          if (this.mpActiveRoom) {
            void this.mpBackend
              .updatePlayerState(this.mpActiveRoom.code, ensureMpUser(), {
                teamId,
                seat,
                teamLocked: this.mpDiscipline === "f1" ? this.mpTeamLockEnabled : false,
                vehicleId: id,
                vehicleCategory: category,
                vehicleName: name,
                carClass,
                ready: false,
              })
              .then((res) => {
                if (!res.ok) {
                  this.mpSelectedVehicle = prev;
                  if (prev) {
                    this.selectedCarId = prev.teamId;
                    this.selectedRacerSlot = prev.seat;
                  }
                  if (mpReadyStatus) mpReadyStatus.textContent = res.error || "Vehicle already taken!";
                  syncGatheringRoom();
                  return;
                }
                if (res.playerStates && this.mpActiveRoom) {
                  this.mpActiveRoom = { ...this.mpActiveRoom, playerStates: res.playerStates };
                  syncGatheringRoom();
                }
              });
          }
        });
      });
    };

    mpEndClassRow?.querySelectorAll<HTMLButtonElement>("[data-mp-end-cls]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const cls = btn.dataset.mpEndCls === "GT3" ? "GT3" : "Hypercar";
        if (this.mpEnduranceSubClass === cls) return;
        this.mpEnduranceSubClass = cls;
        this.mpLocalReady = false;
        ensureValidLocalMpVehicle(false);
        syncGatheringRoom();
      });
    });

    const mpReadyBtn = document.getElementById("mp-page-ready-btn") as HTMLButtonElement | null;
    const mpReadyStatus = document.getElementById("mp-page-ready-status");
    const syncVoiceChatUI = (): void => {
      const btnRoom = document.getElementById("mp-voice-chat-toggle");
      const btnPause = document.getElementById("pause-btn-mp-voice");
      const statusEl = document.getElementById("mp-voice-status");
      const on = this.voiceChat.enabled;
      if (btnRoom) {
        btnRoom.textContent = on ? "🎤 Teammate Voice: ON" : "🎤 Teammate Voice: OFF";
        btnRoom.classList.toggle("active", on);
        btnRoom.classList.toggle("secondary", !on);
      }
      if (btnPause) {
        btnPause.textContent = on ? "🎤 Voice Chat: ON" : "🎤 Voice Chat: OFF";
        btnPause.classList.toggle("active", on);
        btnPause.classList.toggle("secondary", !on);
      }
      if (statusEl) statusEl.textContent = this.voiceChat.statusText;
    };
    const handleVoiceToggle = async (): Promise<void> => {
      const code = this.mpActiveRoom?.code ?? "LOBBY";
      const user = ensureMpUser();
      await this.voiceChat.toggle(code, user);
      syncVoiceChatUI();
    };
    document.getElementById("mp-voice-chat-toggle")?.addEventListener("click", () => {
      void handleVoiceToggle();
    });
    document.getElementById("pause-btn-mp-voice")?.addEventListener("click", () => {
      void handleVoiceToggle();
    });
    const mpTeamLockBtn = document.getElementById("mp-team-lock-btn") as HTMLButtonElement | null;
    const mpLockedTeamsBar = document.getElementById("mp-locked-teams-bar");
    mpTeamLockBtn?.addEventListener("click", () => {
      if (!this.mpActiveRoom) return;
      this.mpTeamLockEnabled = !this.mpTeamLockEnabled;
      const user = ensureMpUser();
      const v = ensureValidLocalMpVehicle(false);
      void this.mpBackend
        .updatePlayerState(this.mpActiveRoom.code, user, {
          teamId: v.teamId,
          seat: v.seat,
          teamLocked: this.mpTeamLockEnabled,
          vehicleId: v.id,
          vehicleCategory: v.category,
          vehicleName: v.name,
          carClass: v.carClass,
          ready: this.mpLocalReady,
        })
        .then((res) => {
          if (res.ok && res.playerStates && this.mpActiveRoom) {
            this.mpActiveRoom = { ...this.mpActiveRoom, playerStates: res.playerStates };
          }
          syncGatheringRoom();
        });
      syncGatheringRoom();
    });

    mpReadyBtn?.addEventListener("click", () => {
      if (!this.mpActiveRoom) return;
      const nextReady = !this.mpLocalReady;
      const user = ensureMpUser();
      const v = ensureValidLocalMpVehicle(false);
      void this.mpBackend
        .updatePlayerState(this.mpActiveRoom.code, user, {
          teamId: v.teamId,
          seat: v.seat,
          teamLocked: this.mpDiscipline === "f1" ? this.mpTeamLockEnabled : false,
          vehicleId: v.id,
          vehicleCategory: v.category,
          vehicleName: v.name,
          carClass: v.carClass,
          ready: nextReady,
        })
        .then((res) => {
          if (!res.ok) {
            this.mpLocalReady = false;
            if (mpReadyStatus) mpReadyStatus.textContent = res.error || "Vehicle already taken — pick another!";
            syncGatheringRoom();
            return;
          }
          this.mpLocalReady = nextReady;
          if (res.playerStates && this.mpActiveRoom) {
            this.mpActiveRoom = { ...this.mpActiveRoom, playerStates: res.playerStates };
          }
          syncGatheringRoom();
        });
    });

    const syncGatheringRoom = (): void => {
      populateMpRoomPickers();
      syncVoiceChatUI();
      const titleEl = document.getElementById("mp-gather-title");
      const pageCodeEl = document.getElementById("mp-page-code");
      const pillEl = document.getElementById("mp-gather-count-pill");
      const roleEl = document.getElementById("mp-gather-role-badge");
      const playersEl = document.getElementById("mp-gather-players");
      const lockHint = document.getElementById("mp-gather-lock-hint");
      const launchBtn = document.getElementById("mp-page-launch-btn") as HTMLButtonElement | null;
      const room = this.mpActiveRoom;
      if (!room) return;
      const me = (this.mpUser ?? "Driver").trim();
      const meKey = me.toLowerCase();
      const isAdmin = this.mpIsHost || room.host.toLowerCase() === meKey;
      const humans = Array.from(new Set(room.humanPlayers.length ? room.humanPlayers : [room.host]));
      const aiCount = this.mpAiGridFill ? Math.max(0, room.maxDrivers - humans.length) : 0;
      const statesMap = room.playerStates ?? {};

      // Live read-only pills summary (especially helpful for Guests)
      if (mpLivePillsEl) {
        const trackName = TRACK_PRESETS.find((t) => t.id === this.selectedTrackId)?.name ?? this.selectedTrackId;
        mpLivePillsEl.innerHTML = [
          `<span class="mp-live-pill">Mode: <strong>${modeLabel(this.mpMode)}</strong></span>`,
          `<span class="mp-live-pill">Class: <strong>${discLabel(this.mpDiscipline)}</strong></span>`,
          `<span class="mp-live-pill">Track: <strong>${trackName}</strong></span>`,
          `<span class="mp-live-pill">Laps: <strong>${this.mpLaps}</strong></span>`,
          `<span class="mp-live-pill">Weather: <strong>${this.weatherMode}</strong></span>`,
          `<span class="mp-live-pill">AI Fill: <strong>${this.mpAiGridFill ? "ON" : "OFF"}</strong></span>`,
          `<span class="mp-live-pill">AI: <strong>${this.aiDifficulty.toUpperCase()} / ${this.mpAiMode}</strong></span>`,
        ].join("");
      }

      if (mpF1EraRow) {
        mpF1EraRow.classList.toggle("hidden", this.mpDiscipline !== "f1");
      }
      if (mpWeekendRows) {
        mpWeekendRows.classList.toggle(
          "hidden",
          this.mpMode === "gp_race" || this.mpMode === "mario_kart"
        );
      }
      if (mpTeamLockBtn) {
        mpTeamLockBtn.classList.toggle("hidden", this.mpDiscipline !== "f1");
        mpTeamLockBtn.textContent = this.mpTeamLockEnabled ? "🔒 Team Lock: ON" : "Team Lock: OFF";
        mpTeamLockBtn.classList.toggle("active", this.mpTeamLockEnabled);
        mpTeamLockBtn.classList.toggle("secondary", !this.mpTeamLockEnabled);
      }
      if (mpLockedTeamsBar) {
        mpLockedTeamsBar.innerHTML = "";
        if (this.mpDiscipline === "f1") {
          const lockedByTeam = new Map<string, Array<{ user: string; seat: 1 | 2 }>>();
          for (const [uname, st] of Object.entries(statesMap)) {
            if (!st.teamLocked) continue;
            const list = lockedByTeam.get(st.teamId) ?? [];
            list.push({ user: uname, seat: st.seat === 2 ? 2 : 1 });
            lockedByTeam.set(st.teamId, list);
          }
          for (const [tid, list] of lockedByTeam.entries()) {
            const spec = CAR_CATALOG.find((c) => c.id === tid);
            if (!spec) continue;
            const hasS1 = list.some((x) => x.seat === 1);
            const hasS2 = list.some((x) => x.seat === 2);
            if (hasS1 && hasS2) continue;
            const freeSeat: 1 | 2 = hasS1 ? 2 : 1;
            const freeName = freeSeat === 2 ? spec.driver2Name : spec.driverName;
            const freeNum = freeSeat === 2 ? spec.car2Number : spec.carNumber;
            const owner = list[0].user;
            if (owner.toLowerCase() === meKey) continue;
            const btn = document.createElement("button");
            btn.type = "button";
            btn.className = "mini-btn";
            btn.textContent = `Join ${owner}'s ${spec.teamName} as ${freeName} (#${freeNum})`;
            btn.addEventListener("click", () => {
              const vid = getF1VehicleIdForTeam(tid as CarModelId, this.mpF1Era);
              this.selectedRacerSlot = freeSeat;
              this.selectCar(tid as CarModelId);
              this.mpSelectedVehicle = {
                id: vid,
                category: "f1",
                name: `${freeName} (#${freeNum})`,
                teamId: tid as CarModelId,
                seat: freeSeat,
                carClass: `F1 ${this.mpF1Era}`,
                color: `#${spec.primaryHex.toString(16).padStart(6, "0")}`,
              };
              this.mpTeamLockEnabled = true;
              this.mpLocalReady = false;
              void this.mpBackend
                .updatePlayerState(room.code, ensureMpUser(), {
                  teamId: tid,
                  seat: freeSeat,
                  teamLocked: true,
                  vehicleId: vid,
                  vehicleCategory: "f1",
                  vehicleName: `${freeName} (#${freeNum})`,
                  carClass: `F1 ${this.mpF1Era}`,
                  ready: false,
                })
                .then((res) => {
                  if (res.ok && res.playerStates && this.mpActiveRoom) {
                    this.mpActiveRoom = { ...this.mpActiveRoom, playerStates: res.playerStates };
                  } else if (!res.ok && mpReadyStatus) {
                    mpReadyStatus.textContent = res.error || "Seat already taken";
                  }
                  syncGatheringRoom();
                });
            });
            mpLockedTeamsBar.appendChild(btn);
          }
        }
      }
      if (mpReadyBtn) {
        mpReadyBtn.textContent = this.mpLocalReady
          ? "✓ Locked In (Click to Change)"
          : "OK — Lock In Pick";
        mpReadyBtn.classList.toggle("active", this.mpLocalReady);
        mpReadyBtn.classList.toggle("secondary", this.mpLocalReady);
      }

      let readyCount = 0;
      const chipHtmls = humans.map((name) => {
        const key = name.toLowerCase();
        const isMe = key === meKey;
        const myCur = this.mpSelectedVehicle;
        const st = isMe
          ? {
              teamId: myCur?.teamId ?? this.selectedCarId,
              seat: myCur?.seat ?? this.selectedRacerSlot,
              vehicleId: myCur?.id ?? "f1",
              vehicleName: myCur?.name,
              carClass: myCur?.carClass,
              ready: this.mpLocalReady,
            }
          : statesMap[key];
        const isReady = Boolean(st?.ready);
        if (isReady) readyCount += 1;
        let carLabel = st?.vehicleName || "";
        if (!carLabel && st?.teamId) {
          const teamEntry = CAR_CATALOG.find((c) => c.id === st.teamId);
          if (teamEntry) {
            carLabel = st.seat === 2 ? teamEntry.driver2Name : teamEntry.driverName;
          }
        }
        const classTag = st?.carClass ? ` [${st.carClass}]` : "";
        const teamTag = carLabel ? ` • ${carLabel}${classTag}` : "";
        const adminMark = key === room.host.toLowerCase();
        const statusTag = isReady ? " ✓ OK" : " Picking...";
        return `<span class="mp-player-chip${adminMark ? " is-admin" : ""}${isReady ? " is-ready" : " is-picking"}">${adminMark ? "★ " : ""}${name}${teamTag}${statusTag}</span>`;
      });
      const allReady = humans.length > 0 && readyCount === humans.length;

      if (mpReadyStatus) {
        mpReadyStatus.textContent = this.mpLocalReady
          ? `Locked in (${readyCount}/${humans.length} players OK).`
          : `Step 1: Pick Team & Car → Step 2: Click OK (${readyCount}/${humans.length} OK).`;
      }
      if (titleEl) titleEl.textContent = room.name;
      if (pageCodeEl) pageCodeEl.textContent = room.code;
      if (pillEl) pillEl.textContent = `${humans.length} Human${humans.length === 1 ? "" : "s"} + ${aiCount} AI = ${room.maxDrivers} Grid`;
      if (roleEl) {
        roleEl.textContent = isAdmin ? "HOST / ADMIN" : "PLAYER (VIEW ONLY)";
        roleEl.className = isAdmin ? "pill career" : "pill muted";
      }
      const waitNote = document.getElementById("mp-page-wait-note");
      if (waitNote) {
        waitNote.classList.toggle("hidden", isAdmin);
        if (!isAdmin) {
          waitNote.textContent = allReady
            ? `All OK — waiting for Host (${room.host}) to launch (auto-starts)...`
            : `Waiting for all players to click OK (${readyCount}/${humans.length})...`;
        }
      }
      if (launchBtn) {
        if (isAdmin) {
          launchBtn.disabled = !allReady;
          launchBtn.textContent = allReady
            ? "All OK — Launch Multiplayer Session →"
            : `Waiting for OK (${readyCount}/${humans.length})...`;
        } else {
          launchBtn.disabled = !this.mpLocalReady;
          launchBtn.textContent = this.mpLocalReady
            ? "Enter Track Now →"
            : "Click OK to Lock Character";
        }
      }
      if (lockHint) {
        lockHint.textContent = isAdmin
          ? "You are the Admin — changes apply to this weekend."
          : `Only Admin (${room.host}) can change these settings.`;
      }
      if (playersEl) {
        const aiChip =
          aiCount > 0 ? `<span class="mp-player-chip is-ai">+${aiCount} AI Backfill</span>` : "";
        playersEl.innerHTML = chipHtmls.join("") + aiChip;
      }
      document.querySelectorAll<HTMLButtonElement | HTMLSelectElement>(".mp-adm-ctrl").forEach((ctrl) => {
        ctrl.disabled = !isAdmin;
      });
      populateMpTrackSel();
      document.querySelectorAll<HTMLElement>("[data-mp-room-mode]").forEach((b) => {
        b.classList.toggle("active", b.dataset.mpRoomMode === this.mpMode);
      });
      document.querySelectorAll<HTMLElement>("[data-mp-disc]").forEach((b) => {
        b.classList.toggle("active", b.dataset.mpDisc === this.mpDiscipline);
      });
      document.querySelectorAll<HTMLElement>("[data-mp-f1-era]").forEach((b) => {
        b.classList.toggle("active", Number(b.dataset.mpF1Era) === this.mpF1Era);
      });
      document.querySelectorAll<HTMLElement>("[data-mp-laps]").forEach((b) => {
        b.classList.toggle("active", Number(b.dataset.mpLaps) === this.mpLaps);
      });
      document.querySelectorAll<HTMLElement>("[data-mp-weather]").forEach((b) => {
        b.classList.toggle("active", b.dataset.mpWeather === this.weatherMode);
      });
      document.querySelectorAll<HTMLElement>("[data-mp-aimode]").forEach((b) => {
        b.classList.toggle("active", b.dataset.mpAimode === this.mpAiMode);
      });
      const aiFillBtn = document.getElementById("mp-adm-ai-fill");
      if (aiFillBtn) {
        aiFillBtn.textContent = this.mpAiGridFill ? "AI Grid Fill: ON" : "AI Grid Fill: OFF";
        aiFillBtn.classList.toggle("active", this.mpAiGridFill);
      }
      document.querySelectorAll<HTMLElement>("[data-mp-fp]").forEach((b) => {
        b.classList.toggle("active", Number(b.dataset.mpFp) === this.practiceCount);
      });
      document.querySelectorAll<HTMLElement>("[data-mp-q]").forEach((b) => {
        b.classList.toggle("active", Number(b.dataset.mpQ) === this.qualiCount);
      });
      document.querySelectorAll<HTMLElement>("[data-mp-diff]").forEach((b) => {
        b.classList.toggle("active", b.dataset.mpDiff === this.aiDifficulty);
      });
      this.syncSelectorHighlights();
      const sprintOn = !!(this.enabledSessions.sprint_quali && this.enabledSessions.sprint_race);
      const spBtn = document.getElementById("mp-adm-sprint");
      if (spBtn) {
        spBtn.textContent = sprintOn ? "Sprint: ON" : "Sprint: OFF";
        spBtn.classList.toggle("active", sprintOn);
      }
      const fmBtn = document.getElementById("mp-adm-form");
      if (fmBtn) {
        fmBtn.textContent = this.formationLapEnabled ? "SC Form: ON" : "SC Form: OFF";
        fmBtn.classList.toggle("active", this.formationLapEnabled);
      }
    };
    const isCurrentUserRoomAdmin = (): boolean => {
      if (!this.mpActiveRoom) return false;
      const me = (this.mpUser ?? "Driver").trim().toLowerCase();
      return this.mpIsHost || this.mpActiveRoom.host.toLowerCase() === me;
    };
    document.querySelectorAll<HTMLElement>("[data-mp-room-mode]").forEach((b) => {
      b.addEventListener("click", () => {
        if (!isCurrentUserRoomAdmin()) return;
        const m = b.dataset.mpRoomMode as MpGameMode | undefined;
        if (!m) return;
        this.mpMode = m;
        if (m === "race_weekend" && this.qualiCount === 0) {
          this.qualiCount = 1;
          this.enabledSessions.quali = true;
        }
        syncGatheringRoom();
        pushAdminRoomSettings();
      });
    });
    document.querySelectorAll<HTMLElement>("[data-mp-disc]").forEach((b) => {
      b.addEventListener("click", () => {
        if (!isCurrentUserRoomAdmin()) return;
        const d = b.dataset.mpDisc as MpDiscipline | undefined;
        if (!d || d === this.mpDiscipline) return;
        this.mpDiscipline = d;
        ensureValidLocalMpVehicle(true);
        const matchingTracks = getTracksForDiscipline(mpDiscGroup(d));
        if (matchingTracks.length > 0 && !matchingTracks.some((t) => t.id === this.selectedTrackId)) {
          this.selectTrack(matchingTracks[0].id);
        }
        syncGatheringRoom();
        pushAdminRoomSettings();
      });
    });
    document.querySelectorAll<HTMLElement>("[data-mp-f1-era]").forEach((b) => {
      b.addEventListener("click", () => {
        if (!isCurrentUserRoomAdmin()) return;
        const era = Number(b.dataset.mpF1Era) === 2025 ? 2025 : 2026;
        if (era === this.mpF1Era) return;
        this.mpF1Era = era;
        setF1RegYear(era);
        ensureValidLocalMpVehicle(true);
        syncGatheringRoom();
        pushAdminRoomSettings();
      });
    });
    mpAdmTrackSel?.addEventListener("change", () => {
      if (!isCurrentUserRoomAdmin() || !mpAdmTrackSel) return;
      const tid = mpAdmTrackSel.value;
      if (TRACK_PRESETS.some((t) => t.id === tid)) {
        this.selectTrack(tid as TrackId);
        syncGatheringRoom();
        pushAdminRoomSettings();
      }
    });
    document.querySelectorAll<HTMLElement>("[data-mp-laps]").forEach((b) => {
      b.addEventListener("click", () => {
        if (!isCurrentUserRoomAdmin()) return;
        const n = Number(b.dataset.mpLaps);
        if (Number.isFinite(n) && n >= 1) {
          this.mpLaps = n;
          syncGatheringRoom();
          pushAdminRoomSettings();
        }
      });
    });
    document.querySelectorAll<HTMLElement>("[data-mp-weather]").forEach((b) => {
      b.addEventListener("click", () => {
        if (!isCurrentUserRoomAdmin()) return;
        const w = b.dataset.mpWeather;
        if (w === "chaos" || w === "random" || w === "dry" || w === "damp" || w === "wet") {
          this.weatherMode = w;
          syncGatheringRoom();
          pushAdminRoomSettings();
        }
      });
    });
    document.getElementById("mp-adm-ai-fill")?.addEventListener("click", () => {
      if (!isCurrentUserRoomAdmin()) return;
      this.mpAiGridFill = !this.mpAiGridFill;
      syncGatheringRoom();
      pushAdminRoomSettings();
    });
    document.querySelectorAll<HTMLElement>("[data-mp-aimode]").forEach((b) => {
      b.addEventListener("click", () => {
        if (!isCurrentUserRoomAdmin()) return;
        const m = b.dataset.mpAimode === "AGGRO + TOW" ? "AGGRO + TOW" : "STD";
        this.mpAiMode = m;
        this.teammateTow = m === "AGGRO + TOW";
        syncGatheringRoom();
        pushAdminRoomSettings();
      });
    });
    document.querySelectorAll<HTMLElement>("[data-mp-fp]").forEach((b) => {
      b.addEventListener("click", () => {
        if (!isCurrentUserRoomAdmin()) return;
        const n = Number(b.dataset.mpFp);
        if (n === 0 || n === 1 || n === 2 || n === 3) {
          this.practiceCount = n;
          this.enabledSessions.practice = n > 0;
          syncGatheringRoom();
          pushAdminRoomSettings();
        }
      });
    });
    document.querySelectorAll<HTMLElement>("[data-mp-q]").forEach((b) => {
      b.addEventListener("click", () => {
        if (!isCurrentUserRoomAdmin()) return;
        const n = Number(b.dataset.mpQ);
        if (n === 0 || n === 1 || n === 2 || n === 3) {
          this.qualiCount = n;
          this.enabledSessions.quali = n > 0;
          syncGatheringRoom();
          pushAdminRoomSettings();
        }
      });
    });
    document.querySelectorAll<HTMLElement>("[data-mp-diff]").forEach((b) => {
      const id = b.dataset.mpDiff;
      if (isF1AiDifficulty(id)) {
        b.addEventListener("mouseenter", () => this.renderF1DifficultyCards(id));
        b.addEventListener("mouseleave", () => this.renderF1DifficultyCards(this.aiDifficulty));
      }
      b.addEventListener("click", () => {
        if (!isCurrentUserRoomAdmin()) return;
        const d = b.dataset.mpDiff;
        if (isF1AiDifficulty(d)) {
          this.applyF1Difficulty(d);
          syncGatheringRoom();
          pushAdminRoomSettings();
        }
      });
    });
    document.getElementById("mp-adm-sprint")?.addEventListener("click", () => {
      if (!isCurrentUserRoomAdmin()) return;
      const next = !(this.enabledSessions.sprint_quali && this.enabledSessions.sprint_race);
      this.enabledSessions.sprint_quali = next;
      this.enabledSessions.sprint_race = next;
      syncGatheringRoom();
      pushAdminRoomSettings();
    });
    document.getElementById("mp-adm-form")?.addEventListener("click", () => {
      if (!isCurrentUserRoomAdmin()) return;
      this.formationLapEnabled = !this.formationLapEnabled;
      syncGatheringRoom();
      pushAdminRoomSettings();
    });
    const mpShareBox = document.getElementById("mp-host-share-box");
    const mpShareCodeEl = document.getElementById("mp-share-code-text");
    const mpSharePassEl = document.getElementById("mp-share-pass-text");
    const mpJoinCodeIn = document.getElementById("mp-join-code") as HTMLInputElement | null;
    const mpJoinPassIn = document.getElementById("mp-join-pass") as HTMLInputElement | null;
    const mpJoinStatus = document.getElementById("mp-join-status");

    let pausePassVisible = false;
    const syncPauseMpBox = (): void => {
      const netEl = document.getElementById("pause-mp-net");
      const activeEl = document.getElementById("pause-mp-active-info");
      const emptyEl = document.getElementById("pause-mp-empty-info");
      const codeEl = document.getElementById("pause-mp-code");
      const passEl = document.getElementById("pause-mp-pass");
      const toggleBtn = document.getElementById("pause-mp-toggle-pass");
      const room = this.mpActiveRoom;
      if (!room) {
        if (netEl) {
          netEl.textContent = "SOLO";
          netEl.className = "pill muted";
        }
        activeEl?.classList.add("hidden");
        emptyEl?.classList.remove("hidden");
        return;
      }
      if (netEl) {
        netEl.textContent = room.visibility === "private" ? "PRIVATE • GLOBAL" : "PUBLIC • GLOBAL";
        netEl.className = room.visibility === "private" ? "pill career" : "pill flag-green";
      }
      activeEl?.classList.remove("hidden");
      emptyEl?.classList.add("hidden");
      if (codeEl) codeEl.textContent = room.code;
      if (passEl) {
        if (!room.password) {
          passEl.textContent = "None";
          toggleBtn?.classList.add("hidden");
        } else {
          toggleBtn?.classList.remove("hidden");
          passEl.textContent = pausePassVisible ? room.password : "••••••••";
          if (toggleBtn) toggleBtn.textContent = pausePassVisible ? "Hide" : "Show";
        }
      }
    };
    (this as unknown as { _syncPauseMpBox?: () => void })._syncPauseMpBox = syncPauseMpBox;
    document.getElementById("pause-mp-toggle-pass")?.addEventListener("click", () => {
      pausePassVisible = !pausePassVisible;
      syncPauseMpBox();
    });
    document.getElementById("pause-mp-copy")?.addEventListener("click", async () => {
      const room = this.mpActiveRoom;
      if (!room) return;
      const url = typeof window !== "undefined" ? window.location.origin : "https://f1-3d-grand-prix.pages.dev";
      const invite = room.password
        ? `Join my F1 3D room!\nURL: ${url}\nCode: ${room.code}\nPassword: ${room.password}`
        : `Join my F1 3D room!\nURL: ${url}\nCode: ${room.code}`;
      try {
        await navigator.clipboard.writeText(invite);
        const btn = document.getElementById("pause-mp-copy");
        if (btn) btn.textContent = "Copied Invite ✓";
        window.setTimeout(() => {
          if (btn) btn.textContent = "Copy Invite (Link + Code + Pass)";
        }, 1800);
      } catch {
        // Ignore clipboard errors
      }
    });
    const openMpFromPause = (): void => {
      this.paused = false;
      if (this.mpActiveRoom) {
        openMpRoomPage();
      } else {
        this.multiplayerOpen = true;
        this.syncMultiplayerUI();
      }
      this.updateOverlays();
    };
    document.getElementById("pause-mp-open")?.addEventListener("click", openMpFromPause);
    document.getElementById("pause-mp-open-empty")?.addEventListener("click", openMpFromPause);

    document.getElementById("mp-btn-gen-code")?.addEventListener("click", () => {
      if (mpRoomCodeIn) mpRoomCodeIn.value = genRoomCode();
    });
    document.getElementById("mp-btn-copy-code")?.addEventListener("click", async () => {
      const code = (mpShareCodeEl?.textContent ?? "").trim();
      if (!code) return;
      try {
        await navigator.clipboard.writeText(code);
        if (mpWsStatus) mpWsStatus.textContent = `Copied room code: ${code}`;
      } catch {
        if (mpWsStatus) mpWsStatus.textContent = `Share code: ${code}`;
      }
    });

    const attemptJoinByCode = async (rawCode: string, rawPass: string, silent = false): Promise<boolean> => {
      const code = rawCode.trim().toUpperCase();
      const pass = rawPass.trim();
      if (!code) {
        if (!silent && mpJoinStatus) mpJoinStatus.textContent = "Enter a room code first.";
        return false;
      }
      this.mpBackend.saveConfig(mpDbUrlIn?.value ?? "", mpDbKeyIn?.value ?? "");
      const joinUser = ensureMpUser();
      const res = await this.mpBackend.joinRoom(code, pass, joinUser);
      if (!res.ok || !res.room) {
        if (!silent) {
          if (mpJoinStatus) mpJoinStatus.textContent = res.msg;
          if (mpWsStatus) mpWsStatus.textContent = res.msg;
        }
        return false;
      }
      this.mpActiveRoom = res.room;
      this.mpIsHost = res.room.host.toLowerCase() === joinUser.trim().toLowerCase();
      this.mpMode = res.room.mode;
      this.mpGridSize = res.room.maxDrivers;
      this.mpPartnerName = res.room.partnerName;
      this.mpVisibility = res.room.visibility;
      if (res.room.settings) {
        applyMpRoomSettings(res.room.settings);
      } else if (res.room.trackId && TRACK_PRESETS.some((t) => t.id === res.room!.trackId)) {
        this.selectTrack(res.room.trackId as TrackId);
      }
      if (mpRoomCodeIn) mpRoomCodeIn.value = res.room.code;
      const status = this.mpBackend.connectTransport(res.room);
      const okMsg = `✓ Entered ${res.room.name} (${res.room.code}) • ${status}`;
      if (mpJoinStatus) mpJoinStatus.textContent = okMsg;
      if (mpWsStatus) mpWsStatus.textContent = okMsg;
      openMpRoomPage();
      refreshMpConfigUI();
      void refreshPublicServers();
      return true;
    };

    let autoJoinTimer: number | null = null;
    mpJoinCodeIn?.addEventListener("input", () => {
      if (mpJoinCodeIn) mpJoinCodeIn.value = mpJoinCodeIn.value.toUpperCase();
    });
    mpJoinPassIn?.addEventListener("input", () => {
      if (autoJoinTimer !== null) window.clearTimeout(autoJoinTimer);
      const c = (mpJoinCodeIn?.value ?? "").trim();
      const p = (mpJoinPassIn?.value ?? "").trim();
      if (c.length >= 3 && p.length >= 1) {
        autoJoinTimer = window.setTimeout(() => {
          void attemptJoinByCode(c, p, true);
        }, 280);
      }
    });
    mpJoinPassIn?.addEventListener("keydown", (ev) => {
      if (ev.key === "Enter") {
        ev.preventDefault();
        void attemptJoinByCode(mpJoinCodeIn?.value ?? "", mpJoinPassIn?.value ?? "", false);
      }
    });
    mpJoinCodeIn?.addEventListener("keydown", (ev) => {
      if (ev.key === "Enter") {
        ev.preventDefault();
        void attemptJoinByCode(mpJoinCodeIn?.value ?? "", mpJoinPassIn?.value ?? "", false);
      }
    });
    document.getElementById("mp-btn-join-private")?.addEventListener("click", () => {
      void attemptJoinByCode(mpJoinCodeIn?.value ?? "", mpJoinPassIn?.value ?? "", false);
    });

    document.getElementById("mp-btn-create")?.addEventListener("click", async () => {
      this.mpBackend.saveConfig(mpDbUrlIn?.value ?? "", mpDbKeyIn?.value ?? "");
      const host = ensureMpUser();
      const codeInput = (mpRoomCodeIn?.value ?? "").trim().toUpperCase();
      const passInput = (mpRoomPassIn?.value ?? "").trim();
      const roomCode = codeInput || genRoomCode();
      if (mpRoomCodeIn) mpRoomCodeIn.value = roomCode;
      let room: MpServerRoom;
      try {
        room = await this.mpBackend.createRoom({
          name: (mpRoomNameIn?.value ?? "").trim() || `${host}'s Server`,
          code: roomCode,
          visibility: this.mpVisibility,
          password: passInput || undefined,
          host,
          mode: this.mpMode,
          maxDrivers: this.mpGridSize,
          humanPlayers: this.mpPartnerName ? [host, this.mpPartnerName] : [host],
          partnerName: this.mpPartnerName,
          trackId: this.selectedTrackId,
          transport: this.mpTransport,
          status: "waiting",
          settings: currentMpRoomSettings(),
        });
      } catch (err) {
        if (mpWsStatus) {
          mpWsStatus.textContent = err instanceof Error ? err.message : "Could not create room (code already exists).";
        }
        return;
      }
      this.mpActiveRoom = room;
      this.mpIsHost = true;
      const status = this.mpBackend.connectTransport(room);
      if (mpShareBox && mpShareCodeEl && mpSharePassEl) {
        mpShareBox.classList.remove("hidden");
        mpShareCodeEl.textContent = room.code;
        mpSharePassEl.textContent = room.password
          ? "Password protected — share code + password with your friend."
          : "No password set — share this code with your friend to join.";
      }
      if (mpWsStatus) mpWsStatus.textContent = `Hosted ${room.visibility.toUpperCase()} server (${room.code}) • ${status}`;
      openMpRoomPage();
      void refreshPublicServers();
    });
    document.getElementById("mp-btn-connect")?.addEventListener("click", async () => {
      const code = (mpJoinCodeIn?.value || mpRoomCodeIn?.value || "").trim();
      const pass = (mpJoinPassIn?.value || mpRoomPassIn?.value || "").trim();
      await attemptJoinByCode(code, pass, false);
    });
    document.getElementById("mp-btn-start-race")?.addEventListener("click", () => {
      void launchMultiplayerRace();
    });
    refreshMpConfigUI();
    this.syncMultiplayerUI();

    // Career Profiles (3 Slots)
    document.getElementById("btn-open-profiles")?.addEventListener("click", () => {
      this.profilesOpen = true;
      this.renderCareerProfiles();
      this.updateOverlays();
    });
    document.getElementById("prof-btn-back")?.addEventListener("click", () => {
      this.profilesOpen = false;
      this.updateOverlays();
    });
    document.getElementById("prof-btn-continue")?.addEventListener("click", () => {
      this.loadProfileSlot(this.selectedProfileSlot, false);
    });
    document.getElementById("prof-btn-load")?.addEventListener("click", () => {
      this.loadProfileSlot(this.selectedProfileSlot, false);
    });
    document.getElementById("prof-btn-new")?.addEventListener("click", () => {
      this.loadProfileSlot(this.selectedProfileSlot, true);
    });
    document.getElementById("prof-btn-delete")?.addEventListener("click", () => {
      SaveManager.deleteCareerSlot(this.selectedProfileSlot);
      this.renderCareerProfiles();
    });

    document.querySelectorAll<HTMLElement>("[data-cam]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const mode = btn.dataset.cam as CameraMode;
        this.cameraRig.setMode(mode);
        this.syncPauseUI();
      });
    });

    this.pauseFovInput.addEventListener("input", () => {
      const fov = Number(this.pauseFovInput.value) || 62;
      this.cameraRig.setBaseFov(fov);
      this.syncPauseUI();
    });
    this.pauseSensInput.addEventListener("input", () => {
      const sens = Number(this.pauseSensInput.value) || 1.0;
      this.cameraRig.setSensitivity(sens);
      this.syncPauseUI();
    });
    this.pauseBtnHud.addEventListener("click", () => {
      this.hudVisible = !this.hudVisible;
      this.hudTopEl.classList.toggle("hidden", !this.hudVisible);
      this.hudBottomEl.classList.toggle("hidden", !this.hudVisible);
      this.minimapCanvas.classList.toggle("hidden", !this.hudVisible);
      this.elCockpitBox.classList.toggle("hidden", !this.hudVisible);
      this.syncPauseUI();
    });
    this.pauseBtnAudio.addEventListener("click", () => {
      this.sound.unlock();
      this.sound.setMuted(!this.sound.muted);
      this.syncPauseUI();
    });
    this.pauseBtnLine.addEventListener("click", () => {
      this.racingLineVisible = !this.racingLineVisible;
      if (this.racingLineMesh) {
        this.racingLineMesh.visible = this.racingLineVisible;
      }
      this.syncPauseUI();
    });
    document.getElementById("pause-btn-resume")?.addEventListener("click", () => {
      this.paused = false;
      this.sound.resumeAudio();
      this.updateOverlays();
    });
    document.getElementById("pause-btn-restart")?.addEventListener("click", () => {
      this.paused = false;
      this.sound.stopAll();
      this.sound.resumeAudio();
      this.restartCurrentSession();
    });
    document.getElementById("pause-btn-menu")?.addEventListener("click", () => {
      this.paused = false;
      this.sound.stopAll();
      this.returnToMenu();
    });

    // Interactive 3D Showcase Drag & Zoom on #game-canvas in Title/Garage
    const canvas = document.getElementById("game-canvas");
    if (canvas) {
      let dragging = false;
      let lastX = 0;
      canvas.addEventListener("mousedown", (e) => {
        if (this.phase.kind === "title" || this.phase.kind === "garage") {
          dragging = true;
          lastX = e.clientX;
        }
      });
      window.addEventListener("mousemove", (e) => {
        if (!dragging) return;
        const dx = e.clientX - lastX;
        lastX = e.clientX;
        this.showcaseAngle += dx * 0.008;
      });
      window.addEventListener("mouseup", () => {
        dragging = false;
      });
      canvas.addEventListener(
        "wheel",
        (e) => {
          if (this.phase.kind === "title" || this.phase.kind === "garage") {
            this.showcaseDistance = Math.max(4.0, Math.min(11.0, this.showcaseDistance + e.deltaY * 0.005));
          }
        },
        { passive: true }
      );
    }

    document.getElementById("timing-tower-toggle")?.addEventListener("click", () => {
      this.timingTowerCollapsed = !this.timingTowerCollapsed;
      this.elTimingTower.classList.toggle("collapsed", this.timingTowerCollapsed);
      this.elTimingIcon.textContent = this.timingTowerCollapsed ? "▸" : "▾";
    });
    document.querySelectorAll<HTMLElement>("[data-chb-tab]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const next = btn.dataset.chbTab as "tyres" | "weather" | "pit" | "car" | "radio";
        this.cockpitTab = next;
        this.cockpitCollapsed = false;
        this.syncCockpitTabs();
      });
    });
    document.getElementById("rad-mic-btn")?.addEventListener("click", () => {
      this.sound.unlock();
      this.startEngineerVoiceListen();
    });
    document.getElementById("rad-test-voice-btn")?.addEventListener("click", () => {
      document.getElementById("engineer-test-voice-btn")?.click();
    });
    document.getElementById("rad-cache-btn")?.addEventListener("click", () => {
      document.getElementById("engineer-cache-btn")?.click();
    });
    this.elChbCollapse.addEventListener("click", () => {
      this.cockpitCollapsed = !this.cockpitCollapsed;
      this.elCockpitBox.classList.toggle("collapsed", this.cockpitCollapsed);
      this.elChbCollapse.textContent = this.cockpitCollapsed ? "▸" : "▾";
    });
    this.syncCockpitTabs();

    document.querySelectorAll<HTMLElement>("[data-eng-quick]").forEach((btn) => {
      btn.addEventListener("click", () => {
        this.sound.unlock();
        const q = btn.dataset.engQuick ?? "tires";
        this.handleEngineerVoiceCommand(q);
      });
    });

    document.getElementById("btn-rf-restart")?.addEventListener("click", () => {
      this.restartFromRedFlag();
    });

    // HUD Mode Switcher (PRO default / CASUAL / IMMERSIVE) persisted in localStorage
    const applyHudMode = (mode: "pro" | "casual" | "immersive") => {
      document.body.dataset.hudMode = mode;
      try {
        localStorage.setItem("f1_hud_mode", mode);
      } catch {
        // ignore storage errors
      }
      document.querySelectorAll<HTMLElement>("[data-hud-mode-btn]").forEach((b) => {
        b.classList.toggle("active", b.dataset.hudModeBtn === mode);
      });
    };
    let savedHudMode: "pro" | "casual" | "immersive" = "pro";
    try {
      const stored = localStorage.getItem("f1_hud_mode");
      if (stored === "pro" || stored === "casual" || stored === "immersive") {
        savedHudMode = stored;
      }
    } catch {
      // ignore storage errors
    }
    applyHudMode(savedHudMode);
    document.querySelectorAll<HTMLElement>("[data-hud-mode-btn]").forEach((b) => {
      b.addEventListener("click", () => {
        const next = b.dataset.hudModeBtn as "pro" | "casual" | "immersive";
        applyHudMode(next);
      });
    });

    // Draggable Race Engineer panel + Minimize / Close buttons
    const engDrag = document.getElementById("engineer-drag-handle");
    const engMinBtn = document.getElementById("engineer-min-btn");
    const engCloseBtn = document.getElementById("engineer-close-btn");
    engMinBtn?.addEventListener("click", (ev) => {
      ev.stopPropagation();
      this.engineerRadio.classList.toggle("minimized");
    });
    engCloseBtn?.addEventListener("click", (ev) => {
      ev.stopPropagation();
      this.engineerRadio.classList.add("hidden");
    });
    if (engDrag) {
      let dragging = false;
      let startX = 0;
      let startY = 0;
      let origLeft = 0;
      let origTop = 0;
      engDrag.addEventListener("pointerdown", (ev) => {
        const t = ev.target as HTMLElement | null;
        if (t && t.closest("button")) return;
        const rect = this.engineerRadio.getBoundingClientRect();
        dragging = true;
        startX = ev.clientX;
        startY = ev.clientY;
        origLeft = rect.left;
        origTop = rect.top;
        this.engineerRadio.style.right = "auto";
        this.engineerRadio.style.bottom = "auto";
        this.engineerRadio.style.left = `${origLeft}px`;
        this.engineerRadio.style.top = `${origTop}px`;
        engDrag.setPointerCapture(ev.pointerId);
      });
      engDrag.addEventListener("pointermove", (ev) => {
        if (!dragging) return;
        const nx = Math.max(8, Math.min(window.innerWidth - 180, origLeft + (ev.clientX - startX)));
        const ny = Math.max(8, Math.min(window.innerHeight - 60, origTop + (ev.clientY - startY)));
        this.engineerRadio.style.left = `${nx}px`;
        this.engineerRadio.style.top = `${ny}px`;
      });
      engDrag.addEventListener("pointerup", () => {
        dragging = false;
      });
    }
    document.getElementById("btn-rf-abandon")?.addEventListener("click", () => {
      this.abandonFromRedFlag();
    });
    document.getElementById("btn-gb-start")?.addEventListener("click", () => {
      if (this.phase.kind !== "grid_briefing") return;
      if (this.mpActiveRoom && !this.mpIsHost) return;
      if (this.mpActiveRoom && this.mpIsHost) {
        this.mpBackend.notifyRoomEvent(this.mpActiveRoom.code, "race-go");
      }
      if (this.formationLapEnabled) this.startFormationLap();
      else this.skipToCountdownFromBriefing();
    });
    document.getElementById("btn-ws-cancel")?.addEventListener("click", () => {
      document.getElementById("overlay-weekend-setup")?.classList.add("hidden");
    });
    document.getElementById("btn-ws-confirm")?.addEventListener("click", () => {
      document.getElementById("overlay-weekend-setup")?.classList.add("hidden");
      this.weatherSeedShown = true;
      this.startWeekend();
    });
    document.querySelectorAll<HTMLElement>("[data-ws-diff]").forEach((btn) => {
      const id = btn.dataset.wsDiff;
      if (isF1AiDifficulty(id)) {
        btn.addEventListener("mouseenter", () => this.renderF1DifficultyCards(id));
        btn.addEventListener("mouseleave", () => this.renderF1DifficultyCards(this.aiDifficulty));
      }
      btn.addEventListener("click", () => {
        const diff = btn.dataset.wsDiff;
        if (isF1AiDifficulty(diff)) {
          this.applyF1Difficulty(diff);
          this.syncWeekendSetupUI();
          this.autoSave();
        }
      });
    });
    document.querySelectorAll<HTMLElement>("[data-ws-fp-count]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const n = Number(btn.dataset.wsFpCount);
        if (n === 0 || n === 1 || n === 2 || n === 3) {
          this.practiceCount = n;
          this.enabledSessions.practice = n > 0;
          this.syncWeekendSetupUI();
        }
      });
    });
    document.querySelectorAll<HTMLElement>("[data-ws-fp-len]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const mins = Number(btn.dataset.wsFpLen);
        if (mins > 0) {
          this.practiceDurationMins = mins;
          this.syncWeekendSetupUI();
        }
      });
    });
    document.querySelectorAll<HTMLElement>("[data-ws-q-count]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const n = Number(btn.dataset.wsQCount);
        if (n === 0 || n === 1 || n === 2 || n === 3) {
          this.qualiCount = n;
          this.enabledSessions.quali = n > 0;
          this.syncWeekendSetupUI();
        }
      });
    });
    document.querySelectorAll<HTMLElement>("[data-ws-q-len]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const mins = Number(btn.dataset.wsQLen);
        if (mins > 0) {
          this.qualiDurationMins = mins;
          this.syncWeekendSetupUI();
        }
      });
    });
    document.querySelectorAll<HTMLElement>("[data-ws-weather]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const w = btn.dataset.wsWeather as "random" | "chaos" | TrackWeather;
        if (w === "random" || w === "chaos" || w === "dry" || w === "damp" || w === "wet") {
          this.weatherMode = w;
          this.rollWeatherIfRandom();
          this.syncWeekendSetupUI();
          this.syncSelectorHighlights();
          this.autoSave();
        }
      });
    });
    document.querySelectorAll<HTMLElement>("[data-ws-accuracy]").forEach((btn) => {
      btn.addEventListener("click", () => {
        this.forecastAccuracy = btn.dataset.wsAccuracy === "perfect" ? "perfect" : "approximate";
        this.rollWeatherIfRandom();
        this.syncWeekendSetupUI();
        this.autoSave();
      });
    });
    const useSeed = (seed: number): void => {
      if (!(seed >= 1)) return;
      this.weatherSeed = Math.floor(seed);
      this.rollWeatherIfRandom();
      this.syncWeekendSetupUI();
    };
    document.getElementById("ws-seed")?.addEventListener("change", (ev) => useSeed(Number((ev.target as HTMLInputElement).value)));
    document.getElementById("btn-ws-reroll")?.addEventListener("click", () => useSeed(F1Game.newSeed()));
    document.getElementById("btn-ws-sprint")?.addEventListener("click", () => {
      const next = !(this.enabledSessions.sprint_quali && this.enabledSessions.sprint_race);
      this.enabledSessions.sprint_quali = next;
      this.enabledSessions.sprint_race = next;
      this.syncWeekendSetupUI();
      this.syncSelectorHighlights();
    });
    document.getElementById("btn-ws-formation")?.addEventListener("click", () => {
      this.formationLapEnabled = !this.formationLapEnabled;
      this.syncWeekendSetupUI();
    });
    document.getElementById("btn-ws-line")?.addEventListener("click", () => {
      this.racingLineVisible = !this.racingLineVisible;
      if (this.racingLineMesh) this.racingLineMesh.visible = this.racingLineVisible;
      this.syncWeekendSetupUI();
    });
    document.getElementById("btn-ws-pit")?.addEventListener("click", () => {
      this.raceRules.mandatoryPit = !this.raceRules.mandatoryPit;
      this.syncWeekendSetupUI();
    });
    document.getElementById("ws-laps-slider")?.addEventListener("input", (ev) => {
      const val = Number((ev.target as HTMLInputElement).value);
      if (val >= 1) {
        if (this.gameMode === "simple_race") this.simpleLaps = val;
        else this.gpLaps = val;
        this.syncWeekendSetupUI();
        this.syncSelectorHighlights();
      }
    });
    document.querySelectorAll<HTMLElement>("[data-gb-tire]").forEach((btn) => {
      btn.addEventListener("click", () => {
        if (this.mpActiveRoom && !this.mpIsHost) return;
        const comp = btn.dataset.gbTire as TireCompound;
        const pCar = this.cars[this.playerIdx];
        if (pCar) pCar.setTireCompound(comp);
        this.briefingTire = comp;
        this.gbPitStrategy.textContent = this.buildGridBriefingStrategy();
        this.syncGridBriefingChoices();
      });
    });
    document.querySelectorAll<HTMLElement>("[data-gb-style]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const st = btn.dataset.gbStyle as "conserve" | "balanced" | "attack";
        this.drivingStyle = st;
        if (st === "conserve") {
          this.playerSetup.fuelMix = "lean";
          this.playerSetup.ersLevel = 1;
        } else if (st === "balanced") {
          this.playerSetup.fuelMix = "standard";
          this.playerSetup.ersLevel = 2;
        } else {
          this.playerSetup.fuelMix = "rich";
          this.playerSetup.ersLevel = 3;
        }
        this.syncGridBriefingChoices();
        this.syncSetupUI();
      });
    });
    document.querySelectorAll<HTMLElement>("[data-gb-diff]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const diff = btn.dataset.gbDiff;
        if (isF1AiDifficulty(diff)) {
          this.applyF1Difficulty(diff);
          this.syncGridBriefingChoices();
          this.autoSave();
        }
      });
    });
    document.querySelectorAll<HTMLElement>("[data-gb-weather]").forEach((btn) => {
      btn.addEventListener("click", () => {
        if (this.mpActiveRoom && !this.mpIsHost) return;
        const w = btn.dataset.gbWeather as "random" | "chaos" | TrackWeather;
        if (w !== "random" && w !== "chaos" && w !== "dry" && w !== "damp" && w !== "wet") return;
        this.weatherMode = w;
        this.rollWeatherIfRandom();
        this.startSessionWeather(this.wxSessionSecs);
        this.syncBriefingWeather();
        this.gbPitStrategy.textContent = this.buildTeamStrategyText();
        const autoTire: TireCompound =
          this.weather === "wet" ? "wet" : this.weather === "damp" ? "inter" : "soft";
        this.briefingTire = autoTire;
        const pCar = this.cars[this.playerIdx];
        if (pCar) pCar.setTireCompound(autoTire);
        this.syncGridBriefingChoices();
        this.syncSelectorHighlights();
        this.autoSave();
      });
    });
    document.getElementById("btn-gb-sprint")?.addEventListener("click", () => {
      if (this.mpActiveRoom && !this.mpIsHost) return;
      const next = !(this.enabledSessions.sprint_quali && this.enabledSessions.sprint_race);
      this.enabledSessions.sprint_quali = next;
      this.enabledSessions.sprint_race = next;
      this.weekendQueue = SESSION_ORDER.filter((s) => this.enabledSessions[s]);
      this.syncGridBriefingChoices();
      this.syncSelectorHighlights();
      this.autoSave();
    });
    document.getElementById("btn-gb-line")?.addEventListener("click", () => {
      if (this.mpActiveRoom && !this.mpIsHost) return;
      this.racingLineVisible = !this.racingLineVisible;
      if (this.racingLineMesh) this.racingLineMesh.visible = this.racingLineVisible;
      this.syncGridBriefingChoices();
      this.autoSave();
    });
    document.getElementById("btn-gb-pit")?.addEventListener("click", () => {
      if (this.mpActiveRoom && !this.mpIsHost) return;
      this.raceRules.mandatoryPit = !this.raceRules.mandatoryPit;
      this.gbPitStrategy.textContent = this.buildGridBriefingStrategy();
      this.syncGridBriefingChoices();
      this.autoSave();
    });
    document.querySelectorAll<HTMLElement>("[data-gb-cam]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const mode = btn.dataset.gbCam as "orbit" | "pitwall" | "heli";
        this.briefingCamMode = mode;
        document.querySelectorAll<HTMLElement>("[data-gb-cam]").forEach((b) => {
          b.classList.toggle("active", b.dataset.gbCam === mode);
        });
      });
    });
    document.querySelectorAll<HTMLElement>("[data-rf-tire]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const comp = btn.dataset.rfTire as TireCompound;
        const pCar = this.cars[this.playerIdx];
        if (!pCar) return;
        pCar.setTireCompound(comp);
        pCar.tireWear = 100;
        pCar.tireWearCorners = { fl: 100, fr: 100, rl: 100, rr: 100 };
        this.nextPitTire = comp;
        this.syncRedFlagTireButtons();
      });
    });

    this.syncPauseUI();
  }

  private syncPauseUI(): void {
    const camMode = this.cameraRig.getMode();
    this.elCameraBadge.textContent = `CAM: ${CAMERA_MODE_LABELS[camMode]}`;
    document.querySelectorAll<HTMLElement>("[data-cam]").forEach((el) => {
      const active = el.dataset.cam === camMode;
      el.style.borderColor = active ? "#22d3ee" : "";
      el.style.background = active ? "rgba(34, 211, 238, 0.18)" : "";
    });
    const fov = Math.round(this.cameraRig.getBaseFov());
    this.pauseFovInput.value = String(fov);
    this.pauseFovVal.textContent = `${fov}°`;
    const sens = this.cameraRig.getSensitivity();
    this.pauseSensInput.value = sens.toFixed(1);
    this.pauseSensVal.textContent = `${sens.toFixed(2)}x`;
    this.pauseBtnHud.textContent = `HUD: ${this.hudVisible ? "ON" : "OFF"}`;
    this.pauseBtnAudio.textContent = `Audio: ${this.sound.muted ? "OFF" : "ON"}`;
    this.pauseBtnLine.textContent = `Racing Line: ${this.racingLineVisible ? "ON" : "OFF"}`;
    useTelemetryStore.getState().syncTelemetry({
      pauseState: {
        open: this.paused,
        cameraMode: camMode,
        fov,
        muted: this.sound.muted,
        radioVoice: this.radioVoice.enabled,
        racingLine: this.racingLineVisible,
        isMultiplayer: Boolean(this.mpActiveRoom),
        roomCode: this.mpActiveRoom?.code ?? "",
        f1EngineSound: this.sound.f1EngineMode,
        vehicleQuality: getVehicleQuality(),
        showKeyHints: this.showKeyHints,
      },
    });
  }

  private renderCareerProfiles(): void {
    const slots = SaveManager.loadCareerSlots();
    this.profileSlotsList.innerHTML = "";
    for (const s of slots) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = `profile-slot-card${s.slot === this.selectedProfileSlot ? " selected" : ""}`;
      const badge = s.occupied
        ? `<span class="pill career">ACTIVE</span>`
        : `<span class="pill muted">EMPTY</span>`;
      const meta = s.occupied
        ? `
          <div class="profile-slot-meta">
            <span>Career: <strong>${s.careerName}</strong></span>
            <span>Level: <strong>${s.level}</strong></span>
            <span>Credits: <strong>${s.credits.toLocaleString()}</strong></span>
            <span>Progress: <strong>${s.progressPct}%</strong></span>
          </div>
        `
        : `<div class="profile-slot-meta"><span>No saved career in this slot</span></div>`;
      btn.innerHTML = `
        <div class="profile-slot-head">
          <strong>[ SLOT ${s.slot} ]</strong>
          ${badge}
        </div>
        ${meta}
      `;
      btn.addEventListener("click", () => {
        this.selectedProfileSlot = s.slot;
        SaveManager.setActiveCareerSlot(s.slot);
        this.renderCareerProfiles();
      });
      this.profileSlotsList.appendChild(btn);
    }
  }

  private loadProfileSlot(slot: 1 | 2 | 3, forceNew: boolean): void {
    SaveManager.setActiveCareerSlot(slot);
    const slots = SaveManager.loadCareerSlots();
    const data = slots[slot - 1];
    this.profilesOpen = false;

    if (forceNew || !data.occupied) {
      this.gameMode = "team_career";
      this.startCareerSeason();
      return;
    }

    this.gameMode = data.gameMode;
    this.selectedCarId = data.selectedCarId;
    this.selectedRacerSlot = data.selectedRacerSlot;
    this.careerRound = data.careerRound;
    this.careerBudget = this.unlimitedMoney ? 999999 : data.careerBudget;
    this.careerUpgrades = { ...defaultTeamUpgrades(), ...data.careerUpgrades };
    this.careerPendingUpgrades = Array.isArray(data.careerPendingUpgrades) ? [...data.careerPendingUpgrades] : [];
    this.careerRdLog = Array.isArray(data.careerRdLog) ? [...data.careerRdLog] : [];
    if (Array.isArray(data.seasonCalendar) && data.seasonCalendar.length > 0) {
      this.seasonCalendar = [...data.seasonCalendar];
    }
    this.careerSprintRounds = data.careerSprintRounds ? [...data.careerSprintRounds] : null;
    this.careerDuo = { ...newDuo(), ...data.careerDuo };
    this.careerDynamics = normalizeCareerDynamics(data.careerDynamics);
    this.careerWeekendProgress = data.weekendProgress ?? null;
    this.careerPoints = new Map(data.careerPoints);
    this.constructorPoints = new Map(data.constructorPoints);
    this.openCareerHq();
  }

  private syncMultiplayerUI(): void {
    const authPanel = document.getElementById("mp-auth-panel");
    const lobbyPanel = document.getElementById("mp-lobby-panel");
    const badge = document.getElementById("mp-auth-badge");
    const welcome = document.getElementById("mp-welcome-text");
    const nameInput = document.getElementById("mp-driver-name") as HTMLInputElement | null;
    if (!this.mpUser) {
      try {
        const saved = (localStorage.getItem("f1_mp_driver_name") ?? "").trim();
        this.mpUser = saved || `Driver_${Math.floor(100 + Math.random() * 900)}`;
        localStorage.setItem("f1_mp_driver_name", this.mpUser);
      } catch {
        this.mpUser = `Driver_${Math.floor(100 + Math.random() * 900)}`;
      }
    }

    authPanel?.classList.add("hidden");
    lobbyPanel?.classList.remove("hidden");
    if (nameInput && nameInput.value !== this.mpUser) {
      nameInput.value = this.mpUser;
    }
    if (badge) {
      badge.textContent = `ONLINE: ${this.mpUser}`;
      badge.className = "pill flag-green";
    }
    if (welcome) {
      welcome.textContent = `Signed in as ${this.mpUser}`;
    }
  }

  private renderLeaderboards(): void {
    const records = SaveManager.loadLapRecords();
    const rows = TRACK_PRESETS.map((t) => {
      const rec = records[t.id];
      const timeStr = rec ? formatTime(rec.bestLap) : "--:--.--";
      const modeStr = rec ? rec.mode.toUpperCase() : "-";
      const carStr = rec ? rec.carName : "-";
      return `<tr><td>${t.name}</td><td><strong>${timeStr}</strong></td><td>${modeStr}</td><td>${carStr}</td></tr>`;
    }).join("");
    this.leaderboardsRows.innerHTML = rows;
  }

  private openWeekendSetup(): void {
    this.weatherSeed = F1Game.newSeed();
    this.weatherSeedShown = true;
    this.rollWeatherIfRandom();
    const overlay = document.getElementById("overlay-weekend-setup");
    if (!overlay) {
      this.rollWeatherIfRandom();
      this.startWeekend();
      return;
    }
    const pill = document.getElementById("ws-track-pill");
    if (pill) pill.textContent = this.track.spec.name.toUpperCase();
    this.syncWeekendSetupUI();
    overlay.classList.remove("hidden");
  }

  private applyF1Difficulty(diff: F1AiDifficultyId): void {
    this.aiDifficulty = diff;
    const spec = F1_AI_DIFFICULTY[diff];
    for (const c of this.cars) {
      c.aiDifficulty = diff;
      c.aiDifficultyLevel = spec.level;
      if (this.gameMode !== "creator") {
        c.aiDifficultyMult = spec.paceMult;
      }
    }
    this.syncRaceSetupToStore();
    this.renderF1DifficultyCards(diff);
  }

  private syncRaceSetupToStore(): void {
    const teamSpec = getCarSpec(this.selectedCarId);
    const accent = `#${teamSpec.primaryHex.toString(16).padStart(6, "0")}`;
    document.documentElement.style.setProperty("--team-accent", accent);
    const inMpRoom = Boolean(this.mpActiveRoom);
    const me = (this.mpUser ?? "Driver").trim().toLowerCase();
    const isMpHost = !inMpRoom || this.mpIsHost || this.mpActiveRoom!.host.toLowerCase() === me;
    useRaceSetupStore.getState().syncSetup({
      aiDifficulty: this.aiDifficulty,
      aiDifficultyLevel: f1DifficultyLevel(this.aiDifficulty),
      teamAccent: accent,
      inMpRoom,
      isMpHost,
    });
  }

  private renderF1DifficultyCards(_preview: F1AiDifficultyId): void {
    this.syncRaceSetupToStore();
  }

  private syncWeekendSetupUI(): void {
    this.renderF1DifficultyCards(this.aiDifficulty);
    document.querySelectorAll<HTMLElement>("[data-ws-fp-count]").forEach((b) => {
      b.classList.toggle("active", Number(b.dataset.wsFpCount) === this.practiceCount);
    });
    document.querySelectorAll<HTMLElement>("[data-ws-fp-len]").forEach((b) => {
      b.classList.toggle("active", Number(b.dataset.wsFpLen) === this.practiceDurationMins);
    });
    document.querySelectorAll<HTMLElement>("[data-ws-q-count]").forEach((b) => {
      b.classList.toggle("active", Number(b.dataset.wsQCount) === this.qualiCount);
    });
    document.querySelectorAll<HTMLElement>("[data-ws-q-len]").forEach((b) => {
      b.classList.toggle("active", Number(b.dataset.wsQLen) === this.qualiDurationMins);
    });
    document.querySelectorAll<HTMLElement>("[data-ws-weather]").forEach((b) => {
      b.classList.toggle("active", b.dataset.wsWeather === this.weatherMode);
    });
    document.querySelectorAll<HTMLElement>("[data-ws-accuracy]").forEach((b) => {
      b.classList.toggle("active", b.dataset.wsAccuracy === this.forecastAccuracy);
    });
    this.renderWeekendForecast();
    const sprintOn = !!(this.enabledSessions.sprint_quali && this.enabledSessions.sprint_race);
    const btnSprint = document.getElementById("btn-ws-sprint");
    if (btnSprint) {
      btnSprint.classList.toggle("is-on", sprintOn);
      btnSprint.setAttribute("aria-pressed", String(sprintOn));
    }
    const btnForm = document.getElementById("btn-ws-formation");
    if (btnForm) {
      btnForm.classList.toggle("is-on", this.formationLapEnabled);
      btnForm.setAttribute("aria-pressed", String(this.formationLapEnabled));
    }
    const btnLine = document.getElementById("btn-ws-line");
    if (btnLine) {
      btnLine.classList.toggle("is-on", this.racingLineVisible);
      btnLine.setAttribute("aria-pressed", String(this.racingLineVisible));
    }
    const btnPit = document.getElementById("btn-ws-pit");
    if (btnPit) {
      btnPit.classList.toggle("is-on", this.raceRules.mandatoryPit);
      btnPit.setAttribute("aria-pressed", String(this.raceRules.mandatoryPit));
    }
    const slider = document.getElementById("ws-laps-slider") as HTMLInputElement | null;
    const valEl = document.getElementById("ws-laps-val");
    const maxLaps = this.getMaxLapsFor305km();
    const curLaps = Math.min(maxLaps, this.gameMode === "simple_race" ? this.simpleLaps : this.gpLaps);
    if (slider) {
      slider.max = String(maxLaps);
      slider.value = String(curLaps);
    }
    if (valEl) valEl.textContent = `${curLaps} Laps`;
  }

  private startWeekend(): void {
    // A new weekend gets new weather, unless the player has just been shown this one.
    if (!this.weatherSeedShown && !this.mpActiveRoom) this.weatherSeed = F1Game.newSeed();
    this.weatherSeedShown = false;
    this.rollWeatherIfRandom();
    this.careerRoundCommitted = false;
    applyRoster(this.isCareerWeekend() ? this.careerDuo.roster : {}, this.selectedCarId);
    this.playerChosePitTire = false;
    this.mpHostAiSnapshot.clear();
    const buildCustomQueue = (): SessionType[] => {
      const q: SessionType[] = [];
      for (let i = 0; i < this.practiceCount; i++) {
        q.push("practice");
      }
      const career = this.isCareerWeekend();
      const sprintRound = career && this.getSprintRounds().includes(this.selectedTrackId);
      if (career ? sprintRound : this.enabledSessions.sprint_quali) q.push("sprint_quali");
      if (career ? sprintRound : this.enabledSessions.sprint_race) q.push("sprint_race");
      if (this.qualiCount === 1) q.push("quali");
      else if (this.qualiCount === 2) q.push("quali_q1", "quali_q2");
      else if (this.qualiCount === 3) q.push("quali_q1", "quali_q2", "quali_q3");
      if (this.enabledSessions.gp_race || q.length === 0) q.push("gp_race");
      return q;
    };
    if (this.gameMode === "time_trial" || this.gameMode === "free_roam") {
      this.weekendQueue = ["practice"];
    } else if (this.gameMode === "challenge" || this.gameMode === "mario_kart") {
      this.weekendQueue = ["gp_race"];
    } else {
      this.weekendQueue = buildCustomQueue();
    }
    this.sessionIdx = 0;
    this.sprintGridOrder = null;
    this.gpGridOrder = null;
    this.sprintGridEntries = null;
    this.gpGridEntries = null;
    this.qNextEntries = null;
    this.q1Eliminated = [];
    this.q2Eliminated = [];
    this.weekendPoints.clear();
    for (const c of CAR_CATALOG) {
      this.weekendPoints.set(c.id, 0);
    }
    this.beginCurrentSession();
  }

  private setSessionTimeScale(scale: 1 | 2 | 5 | 10 | 30): void {
    const effectiveScale: 1 | 2 | 5 | 10 | 30 = this.mpActiveRoom ? 1 : scale;
    this.sessionTimeScale = effectiveScale;
    if (this.elTimeSpeed) {
      this.elTimeSpeed.textContent = `SPEED ${effectiveScale}×`;
      this.elTimeSpeed.classList.toggle("fast", effectiveScale > 1);
    }
    document.querySelectorAll<HTMLElement>("[data-time-speed]").forEach((b) => {
      b.classList.toggle("active", Number(b.dataset.timeSpeed) === effectiveScale);
    });
  }

  private cycleSessionTimeScale(dir: 1 | -1 = 1): void {
    if (this.mpActiveRoom) return;
    const options: ReadonlyArray<1 | 2 | 5 | 10 | 30> = [1, 2, 5, 10, 30];
    const idx = options.indexOf(this.sessionTimeScale);
    const next = options[(idx + dir + options.length) % options.length];
    this.setSessionTimeScale(next);
  }

  private isSetupLocked(): boolean {
    const firstQuali = this.weekendQueue.findIndex((s) => s === "sprint_quali" || s.startsWith("quali"));
    return this.phase.kind === "garage" && firstQuali >= 0 && this.sessionIdx > firstQuali;
  }

  private beginCurrentSession(): void {
    this.setSessionTimeScale(1);
    this.pitExitBoostUsed = false;
    this.pitExitClockFloor = null;
    const session = this.currentSession();
    const meta = this.currentMeta();
    this.pointsAwardedThisSession = false;
    this.vscTimer = 0;
    this.scCooldown = 0;
    this.redFlagTimer = 0;
    this.redFlagCooldown = 0;
    this.overlayRedFlag.classList.add("hidden");
    this.safetyCar.recall();
    this.raceControl.reset();
    this.raceControlManager.reset();
    this.prevCompletedLaps.clear();
    this.carEnteredPitLaneWithoutStop.clear();
    this.vscRadioWarnCooldown = 0;
    this.overtimeAttempts = 0;
    this.overtimeActive = false;
    this.luckyDogAwardedThisCaution = false;
    this.doubleYellowWarnCooldown = 0;
    this.spotterCooldown = 0;
    this.clearEngineerRadioState();
    this.paceNoteCooldown = 0;
    this.rallyJumpStartChecked = false;
    this.fcyLimiterActive = false;
    this.activeSlowZoneSector = null;
    const rbId = this.activeRulebook.id;
    const rcCategory: RacingCategory =
      rbId === "ENDURANCE"
        ? "endurance"
        : rbId === "GT"
          ? "gt"
          : rbId === "RALLY"
            ? "rally"
            : rbId === "NASCAR"
              ? "nascar"
              : "f1";
    this.raceControlManager.setCategory(rcCategory);
    this.syncRulebookBadge();
    this.applyAuthenticEngineSound();
    const diffTier = (this.aiDifficulty.toUpperCase() as F1DifficultyTier);
    this.f1AiBridge.init(
      diffTier === "EASY" || diffTier === "MEDIUM" || diffTier === "HARD" || diffTier === "EXPERT" || diffTier === "LEGEND"
        ? diffTier
        : "MEDIUM"
    );
    if (this.engine) {
      const lowMode = this.engine.graphicsQuality === "low" || this.engine.isMobileDevice;
      setLowMemoryLodMode(lowMode);
      this.sound.setLightweightMode(lowMode);
    }
    const mcBoostBtn = document.getElementById("mc-boost-btn");
    if (mcBoostBtn) {
      mcBoostBtn.textContent =
        this.vehicleClass === "f1"
          ? "ERS"
          : this.vehicleClass === "endurance"
            ? "HYBRID"
            : this.vehicleClass === "rally"
              ? "SURGE"
              : "P2P";
    }
    // Trained AI drivers: used only on tracks where the model passed evaluation.
    void Car.enableAutonomousPolicy(rcCategory === "endurance" ? "gt" : rcCategory);
    this.prevOrder.clear();
    this.replay.reset();
    this.momentTimer = 0;
    this.nearMissCooldown = 0;
    this.finalLapAnnounced = false;
    this.lastCollisionTimer = 0;
    this.lastPlayerDamageSum = 0;
    this.elMomentToast.classList.add("hidden");
    this.lastPlayerPos = this.cars.length || 6;
    this.lastLightLit = 0;

    if (meta.isTimed) {
      this.totalLaps = 999;
      // Long circuits need room for an out-lap and a flying lap, whatever length was picked.
      const minSecs = Math.ceil((this.track.totalLen / 40) * 2.5);
      this.sessionTimeLeft =
        this.gameMode === "free_roam"
          ? 3600
          : Math.max(
              minSecs,
              this.gameMode === "time_trial"
                ? 180
                : session === "practice"
                  ? this.practiceDurationMins * 60
                  : this.qualiDurationMins * 60
            );
      this.startSessionWeather(this.sessionTimeLeft);
      const initialEntries =
        (session === "quali_q2" || session === "quali_q3") && this.qNextEntries
          ? this.qNextEntries
          : null;
      if (this.gameMode !== "creator") {
        this.selectedTire = pickTyre(this.weather, this.totalLaps, this.totalLaps, true);
        this.nextPitTire = this.weather === "dry" ? "medium" : this.selectedTire;
      }
      this.spawnGrid(initialEntries, false);
      if (this.gameMode === "time_trial" || this.gameMode === "free_roam") {
        // Solo hotlap / free roam: keep only player car on track
        if (this.engine) {
          for (const c of this.cars) {
            if (!c.isPlayer) {
              c.removeFrom(this.engine.scene);
            }
          }
        }
        this.cars = [this.cars[this.playerIdx]];
        this.playerIdx = 0;
      }
      // Everyone starts parked in the pits during Qualifying & Free Practice,
      // with AI cars releasing one-by-one into clean air
      let aiOrder = 0;
      for (const c of this.cars) {
        c.placeInGarage(this.track);
        c.waitingInGarage = true;
        if (!c.isPlayer) {
          c.garageReleaseDelay = 1.5 + aiOrder * 1.5;
          aiOrder += 1;
        } else {
          c.garageReleaseDelay = 0;
        }
      }
      this.garageTitle.textContent =
        this.gameMode === "time_trial"
          ? "TIME TRIAL — GARAGE"
          : this.gameMode === "free_roam"
            ? "FREE ROAM — GARAGE"
            : `${meta.label.toUpperCase()} — TEAM GARAGE`;
      this.garageSubtitle.textContent =
        session === "practice"
          ? "Test setups, downforce & tire compounds freely"
          : "Dial in your qualifying setup before heading out";
      this.garageStrategy.textContent = `Team Strategy (${this.weather.toUpperCase()}): ${this.buildTeamStrategyText()}`;
      this.syncSetupUI();
      this.phase = { kind: "garage" };
      if (this.isSetupLocked()) {
        const rain = this.wxNow().weekend.days.sun.rainChancePct;
        this.garageSubtitle.textContent = `Parc fermé: wing, brake bias and gearing are locked • race-day rain ${rain}%`;
      }
    } else {
      this.totalLaps =
        session === "sprint_race"
          ? this.getSprintLaps()
          : this.raceRules.customLaps !== null
            ? this.raceRules.customLaps
            : this.gameMode === "simple_race"
              ? this.simpleLaps
              : this.gameMode === "challenge" || this.isMarioModeActive()
                ? 3
                : this.gameMode === "creator"
                  ? this.creatorProject.race.laps
                  : this.gpLaps;
      this.sessionTimeLeft = 0;
      this.missedMandatoryPit = false;
      this.startSessionWeather((this.totalLaps * this.track.totalLen) / 55);
      const gridOrder =
        session === "sprint_race"
          ? this.sprintGridEntries
          : this.gpGridEntries ?? this.sprintGridEntries;
      if (this.gameMode !== "creator") {
        this.selectedTire = pickTyre(this.weather, this.totalLaps, this.totalLaps, true);
        this.nextPitTire = this.weather === "dry" ? "medium" : this.selectedTire;
      }
      this.spawnGrid(gridOrder, false);
      this.lastGridOrderForFormation = gridOrder;
      if (this.engine) {
        const p = this.cars[this.playerIdx];
        this.cameraRig.snap(this.engine.camera, p.x, p.z, p.yaw);
      }
      this.openGridBriefing();
      this.phase = { kind: "grid_briefing", remaining: 600 };
    }

    this.updateOverlays();
    this.rebuildMarioKartProps();
    const activeSnap = this.buildWeekendResumeSnapshot(this.sessionIdx);
    if (activeSnap) {
      this.weekendResume = activeSnap;
      saveWeekendResume(activeSnap);
    }
    this.autoSave();
  }

  private cycleErsLevel(delta: -1 | 1): void {
    const idx = this.playerSetup.ersLevel - 1; // 0..2
    const next = (((idx + delta) % 3) + 3) % 3 + 1;
    this.playerSetup.ersLevel = next as ErsLevel;
    this.syncSetupUI();
  }

  private cycleNextTire(): void {
    const order: TireCompound[] = ["soft", "medium", "hard", "inter", "wet"];
    const idx = order.indexOf(this.nextPitTire);
    this.setPitCompound(order[(idx + 1) % order.length]);
    this.autoSave();
  }

  private autoSave(): void {
    if (this.qaConfig) return;
    if (this.pendingSavedGame && this.phase.kind === "title") return;
    if (this.cars.length === 0) return;
    const phaseKind: "title" | "career_hq" | "creator" | "garage" | "grid_briefing" | "active" | "finished" =
      this.phase.kind === "countdown" ||
      this.phase.kind === "grid_briefing" ||
      this.phase.kind === "formation"
        ? "grid_briefing"
        : this.phase.kind;

    if (this.isCareerMode() && !this.mpActiveRoom && this.phase.kind !== "title") {
      this.saveActiveCareerProfile();
    }

    const ok = SaveManager.save({
      version: 1,
      savedAt: Date.now(),
      gameMode: this.gameMode,
      vehicleClass: this.vehicleClass,
      selectedCarId: this.selectedCarId,
      selectedRacerSlot: this.selectedRacerSlot,
      selectedTrackId: this.selectedTrackId,
      selectedTire: this.selectedTire,
      nextPitTire: this.nextPitTire,
      weatherMode: this.weatherMode,
      weather: this.weather,
      weatherSeed: this.weatherSeed,
      forecastAccuracy: this.forecastAccuracy,
      weatherState: this.wx?.exportState(),
      gpLaps: this.gpLaps,
      simpleLaps: this.simpleLaps,
      aiDifficulty: this.aiDifficulty,
      racingCoins: this.racingCoins,
      unlimitedMoney: this.unlimitedMoney,
      simpleUpgrades: { ...this.simpleUpgrades },
      creatorProject: JSON.parse(JSON.stringify(this.creatorProject)) as CreatorProject,
      racingLineVisible: this.racingLineVisible,
      muted: this.sound.muted,
      playerSetup: { ...this.playerSetup },
      enabledSessions: { ...this.enabledSessions },
      weekendQueue: [...this.weekendQueue],
      sessionIdx: this.sessionIdx,
      phaseKind,
      raceTime: this.raceTime,
      sessionTimeLeft: this.sessionTimeLeft,
      sprintGridOrder: this.sprintGridOrder ? [...this.sprintGridOrder] : null,
      gpGridOrder: this.gpGridOrder ? [...this.gpGridOrder] : null,
      weekendPoints: Array.from(this.weekendPoints.entries()),
      careerRound: this.careerRound,
      careerBudget: this.careerBudget,
      careerUpgrades: { ...this.careerUpgrades },
      careerPendingUpgrades: this.careerPendingUpgrades.map((x) => ({ ...x })),
      careerRdLog: [...this.careerRdLog],
      seasonCalendar: [...this.seasonCalendar],
      careerSprintRounds: this.careerSprintRounds ? [...this.careerSprintRounds] : undefined,
      careerRoundCommitted: this.careerRoundCommitted,
      careerDuo: { ...this.careerDuo },
      racingSeriesEnabled: this.racingSeriesEnabled,
      careerPoints: Array.from(this.careerPoints.entries()),
      constructorPoints: Array.from(this.constructorPoints.entries()),
      lastPrizeEarned: this.lastPrizeEarned,
      missedMandatoryPit: this.missedMandatoryPit,
      cars: this.cars.map((c) => c.exportState()),
    });
    if (ok) {
      this.elAutosave.textContent = "SAVED";
    }
  }

  private tryRestoreSave(): boolean {
    const s = SaveManager.load();
    if (!s) return false;

    this.gameMode = s.gameMode;
    this.vehicleClass = s.vehicleClass ?? "f1";
    this.selectedCarId = s.selectedCarId;
    this.selectedRacerSlot = s.selectedRacerSlot ?? 1;
    this.selectedTrackId = s.selectedTrackId;
    this.selectedTire = s.selectedTire;
    this.nextPitTire = s.nextPitTire;
    this.weatherMode = s.weatherMode ?? "random";
    this.weather = s.weather;
    this.weatherSeed = s.weatherSeed ?? this.weatherSeed;
    this.forecastAccuracy = s.forecastAccuracy ?? this.forecastAccuracy;
    this.gpLaps = s.gpLaps;
    this.simpleLaps = Math.max(3, s.simpleLaps ?? 3);
    this.aiDifficulty = isF1AiDifficulty(s.aiDifficulty) ? s.aiDifficulty : "medium";
    this.unlimitedMoney = !!s.unlimitedMoney;
    this.racingCoins = this.unlimitedMoney ? 999999 : (s.racingCoins ?? 0);
    this.simpleUpgrades = { ...defaultTeamUpgrades(), ...(s.simpleUpgrades ?? {}) };
    if (s.creatorProject) {
      this.creatorProject = s.creatorProject;
    }
    this.racingLineVisible = s.racingLineVisible;
    this.sound.setMuted(s.muted);
    this.playerSetup = { ...defaultCarSetup(), ...s.playerSetup };
    this.enabledSessions = { ...this.enabledSessions, ...s.enabledSessions };
    this.weekendQueue = (s.weekendQueue as SessionType[]).length
      ? (s.weekendQueue as SessionType[])
      : [...SESSION_ORDER];
    this.sessionIdx = Math.min(s.sessionIdx, this.weekendQueue.length - 1);
    this.sprintGridOrder = s.sprintGridOrder;
    this.gpGridOrder = s.gpGridOrder;
    this.weekendPoints = new Map(s.weekendPoints);
    this.careerRound = s.careerRound;
    this.careerBudget = this.unlimitedMoney ? 999999 : s.careerBudget;
    this.careerUpgrades = { ...defaultTeamUpgrades(), ...s.careerUpgrades };
    this.careerPendingUpgrades = Array.isArray(s.careerPendingUpgrades) ? [...s.careerPendingUpgrades] : [];
    this.careerRdLog = Array.isArray(s.careerRdLog) ? [...s.careerRdLog] : [];
    if (Array.isArray(s.seasonCalendar) && s.seasonCalendar.length > 0) {
      this.seasonCalendar = [...s.seasonCalendar];
    }
    this.careerSprintRounds = s.careerSprintRounds ? [...s.careerSprintRounds] : null;
    this.careerDuo = { ...newDuo(), ...s.careerDuo };
    this.careerDynamics = normalizeCareerDynamics(s.careerDynamics);
    this.careerRoundCommitted = Boolean(s.careerRoundCommitted);
    this.racingSeriesEnabled = Boolean(s.racingSeriesEnabled);
    this.careerPoints = new Map(s.careerPoints);
    this.constructorPoints = new Map(s.constructorPoints ?? []);
    this.lastPrizeEarned = s.lastPrizeEarned;
    this.missedMandatoryPit = s.missedMandatoryPit;

    this.loadTrack(
      this.gameMode === "creator" || this.selectedTrackId === "custom_creator"
        ? buildCreatorTrackSpec(this.creatorProject)
        : getTrackPreset(this.selectedTrackId)
    );
    this.raceTime = s.raceTime;
    this.sessionTimeLeft = s.sessionTimeLeft;
    this.rollWeatherIfRandom();
    if (s.weatherState) {
      this.wx!.importState(s.weatherState);
      this.weather = this.wx!.surface;
    }
    const meta = this.currentMeta();
    this.totalLaps = meta.isTimed
      ? 999
      : this.currentSession() === "sprint_race"
        ? this.getSprintLaps()
        : this.gameMode === "simple_race"
          ? this.simpleLaps
          : this.gameMode === "creator"
            ? this.creatorProject.race.laps
            : this.gpLaps;

    if (s.cars.length === this.cars.length) {
      const used = new Set<number>();
      s.cars.forEach((savedCar, idx) => {
        let matchIdx = this.cars.findIndex(
          (c, i) => !used.has(i) && c.team.id === savedCar.teamId && c.isPlayer === savedCar.isPlayer
        );
        if (matchIdx < 0 && !used.has(idx)) {
          matchIdx = idx;
        }
        if (matchIdx >= 0) {
          used.add(matchIdx);
          this.cars[matchIdx].restoreState(savedCar);
        }
      });
    }

    this.phase =
      s.phaseKind === "grid_briefing"
        ? { kind: "grid_briefing", remaining: 600 }
        : { kind: s.phaseKind };
    if (this.phase.kind === "career_hq") {
      this.renderCareerHq();
    } else if (this.phase.kind === "creator") {
      this.syncCreatorUI();
      this.renderCreatorTrackCanvas();
    } else if (this.phase.kind === "finished") {
      this.populateFinishTable();
    } else if (this.phase.kind === "grid_briefing") {
      if (this.engine) {
        const p = this.cars[this.playerIdx];
        this.cameraRig.snap(this.engine.camera, p.x, p.z, p.yaw);
      }
      this.openGridBriefing();
      this.phase = { kind: "grid_briefing", remaining: 600 };
    } else if (this.phase.kind === "active" && this.engine) {
      const p = this.cars[this.playerIdx];
      this.cameraRig.snap(this.engine.camera, p.x, p.z, p.yaw);
    }

    this.syncSelectorHighlights();
    this.syncSetupUI();
    this.updateOverlays();
    this.elAutosave.textContent = "LOADED";
    return true;
  }

  private enterGarage(): void {
    const p = this.cars[this.playerIdx];
    if (p.pitting) return;
    p.beginGarageEntry(this.track, () => {
      this.syncSetupUI();
      this.phase = { kind: "garage" };
      this.updateOverlays();
    });
  }

  private exitGarageToTrack(): void {
    const p = this.cars[this.playerIdx];
    p.setup = { ...this.playerSetup };
    p.exitGarage(this.track);
    this.setSessionTimeScale(1);
    if (this.currentMeta().isTimed && !this.pitExitBoostUsed && !this.mpActiveRoom) {
      this.pitExitBoostUsed = true;
      // never burn more than a quarter of the remaining session
      this.pitExitClockFloor = this.sessionTimeLeft * 0.75;
      this.setSessionTimeScale(30);
    }
    if (this.engine) {
      this.cameraRig.snap(this.engine.camera, p.x, p.z, p.yaw);
    }
    this.phase = { kind: "active" };
    this.updateOverlays();
    this.rebuildMarioKartProps();
  }

  private carToGridEntry(c: Car): GridEntry {
    const spec = getCarSpec(c.team.id);
    const seat: 1 | 2 = c.name.includes(spec.driver2Name) ? 2 : 1;
    return { teamId: c.team.id, seat, isPlayer: c.isPlayer, name: c.name };
  }

  private simLapTimeForEntry(entry: GridEntry, seed: number): number {
    const spec = getCarSpec(entry.teamId);
    const spread = isGtRoster() ? 1 + (90 - gtDriver(entry.teamId, entry.seat).consistency) * 0.06 : 1;
    const baseSpeed = 54 * Math.max(0.75, seatPace(spec, entry.seat)) * AI_DIFFICULTY_MULT[this.aiDifficulty];
    const jitter = Math.sin(seed * 12.9898 + spec.carNumber * 4.141) * 0.65 * spread;
    return this.track.totalLen / baseSpeed + jitter;
  }

  private ensureAiQualiTimes(): void {
    const diffMult = AI_DIFFICULTY_MULT[this.aiDifficulty];
    this.cars.forEach((c, idx) => {
      if (!c.isPlayer && c.bestLap === null) {
        const baseSpeed = 54 * Math.max(0.75, c.team.aiPace) * diffMult;
        const jitter = Math.sin((idx + 1) * 19.37 + c.team.carNumber * 7.13) * 0.72;
        c.bestLap = Math.max(20, this.track.totalLen / baseSpeed + jitter);
      }
    });
  }

  private finishCurrentSession(): void {
    const session = this.currentSession();
    const meta = this.currentMeta();

    if (meta.isTimed) {
      this.ensureAiQualiTimes();
      const order = sortQualifyingStandings(this.cars);
      if (this.isCareerWeekend() && (session === "quali" || session === "quali_q3")) {
        const pPos = order.findIndex((i) => this.cars[i].isPlayer) + 1;
        const mPos = order.findIndex((i) => !this.cars[i].isPlayer && this.cars[i].team.id === this.selectedCarId) + 1;
        const rv = this.careerDynamics.rivalry;
        const rPos = rv ? order.findIndex((i) => this.cars[i].team.id === rv.rivalTeamId) + 1 : 0;
        scoreQualiH2H(this.careerDynamics, this.careerRound, pPos, mPos, rPos);
      }
      const entriesOrder = order.map((idx) => this.carToGridEntry(this.cars[idx]));
      const idOrder = entriesOrder.map((e) => e.teamId);
      if (session === "sprint_quali") {
        this.sprintGridEntries = entriesOrder;
        this.sprintGridOrder = idOrder;
      } else if (session === "quali") {
        this.gpGridEntries = entriesOrder;
        this.gpGridOrder = idOrder;
      } else if (session === "quali_q1") {
        const advancing = entriesOrder.slice(0, 16);
        this.q1Eliminated = entriesOrder.slice(16);
        this.qNextEntries = advancing;
        const playerPos = entriesOrder.findIndex((e) => e.isPlayer) + 1;
        if (playerPos > 16) {
          // Player knocked out in Q1 — simulate Q2 (16->10) & Q3 (top 10) for full 22-car grid
          const q2Sorted = [...advancing].sort((a, b) => this.simLapTimeForEntry(a, 2) - this.simLapTimeForEntry(b, 2));
          this.q2Eliminated = q2Sorted.slice(10);
          const q3Sorted = q2Sorted.slice(0, 10).sort((a, b) => this.simLapTimeForEntry(a, 3) - this.simLapTimeForEntry(b, 3));
          this.gpGridEntries = [...q3Sorted, ...this.q2Eliminated, ...this.q1Eliminated];
          this.gpGridOrder = this.gpGridEntries.map((e) => e.teamId);
          this.weekendQueue = this.weekendQueue.filter((s) => s !== "quali_q2" && s !== "quali_q3");
          this.showMoment("Q1 ELIMINATED", `Starting P${playerPos} on the Grand Prix Grid`);
        } else {
          this.showMoment("Q1 CLEARED!", `P${playerPos} — Advancing to Q2 (Top 16)`, true);
        }
      } else if (session === "quali_q2") {
        const advancing = entriesOrder.slice(0, 10);
        this.q2Eliminated = entriesOrder.slice(10);
        this.qNextEntries = advancing;
        const playerPos = entriesOrder.findIndex((e) => e.isPlayer) + 1;
        if (playerPos > 10) {
          // Player knocked out in Q2 — simulate Q3 for top 10
          const q3Sorted = [...advancing].sort((a, b) => this.simLapTimeForEntry(a, 3) - this.simLapTimeForEntry(b, 3));
          this.gpGridEntries = [...q3Sorted, ...this.q2Eliminated, ...this.q1Eliminated];
          this.gpGridOrder = this.gpGridEntries.map((e) => e.teamId);
          this.weekendQueue = this.weekendQueue.filter((s) => s !== "quali_q3");
          this.showMoment("Q2 ELIMINATED", `Starting P${playerPos} on the Grand Prix Grid`);
        } else {
          this.showMoment("Q2 CLEARED!", `P${playerPos} — Advancing to Q3 Shootout!`, true);
        }
      } else if (session === "quali_q3") {
        this.gpGridEntries = [...entriesOrder, ...this.q2Eliminated, ...this.q1Eliminated];
        this.gpGridOrder = this.gpGridEntries.map((e) => e.teamId);
        const playerPos = entriesOrder.findIndex((e) => e.isPlayer) + 1;
        if (playerPos === 1) {
          this.showMoment("POLE POSITION!", "P1 on the Grand Prix Grid!", true);
        } else {
          this.showMoment("Q3 COMPLETE", `Qualified P${playerPos} for the Grand Prix`, playerPos <= 3);
        }
      }
    } else if (!this.pointsAwardedThisSession) {
      const finishOrder = sortStandings(this.cars);
      const pFinishPos = finishOrder.indexOf(this.playerIdx) + 1;
      if (pFinishPos > 0) {
        const res = this.progression.recordFinish(pFinishPos);
        this.showMoment(
          res.leveledUp ? `LVL ${res.newLevel}` : `P${pFinishPos} FINISH`,
          res.leveledUp
            ? `Level Up! Lv.${res.newLevel} (+${res.xpEarned} XP)`
            : `Race complete! +${res.xpEarned} XP earned`,
          pFinishPos <= 3 || res.leveledUp
        );
      }
      const player = this.cars[this.playerIdx];
      const pitRequired =
        session === "gp_race" &&
        this.activeRulebook.tech.mandatoryTwoDryCompounds &&
        this.raceRules.mandatoryPit &&
        this.areFlagsEnabled() &&
        !this.isMarioModeActive() &&
        this.gameMode !== "simple_race" &&
        this.gameMode !== "challenge" &&
        (this.gameMode !== "creator" || this.creatorProject.race.mandatoryPit);
      if (pitRequired && player.pitStopsCompleted === 0) {
        player.penaltySeconds += 20;
        this.missedMandatoryPit = true;
      }

      if (session === "gp_race" && this.isCareerWeekend()) {
        for (const c of this.cars) {
          if (c.team.id === this.selectedCarId) c.penaltySeconds += puPenalty(this.careerDuo.team, c.isPlayer ? 0 : 1);
        }
      }
      const order = sortStandings(this.cars);
      const table = session === "sprint_race" ? SPRINT_POINTS : GP_POINTS;
      if (this.isCareerWeekend()) {
        const mine = order.findIndex((i) => this.cars[i].isPlayer);
        const mate = order.findIndex((i) => !this.cars[i].isPlayer && this.cars[i].team.id === this.selectedCarId);
        scoreDuo(this.careerDuo, mine, mate, table, session === "gp_race" ? this.careerRound + 1 : null);
        if (session === "gp_race" && mine >= 0 && mate >= 0) {
          const best = this.cars[order[mine]].bestLap;
          const fastest = best !== null && this.cars.every((c) => c.bestLap === null || c.bestLap >= best);
          const t = this.careerDuo.team;
          const salary = AGENTS.find((a) => a[0] === this.careerDuo.roster[this.selectedCarId])?.[2] ?? 0.3;
          this.careerBudget -= salary * (t.left ? 1 : 2);
          afterRace(t, mine + 1, mate + 1);
          this.careerBudget += paySponsors(this.careerDuo, { me: mine + 1, mate: mate + 1, fastest });
          const rv = this.careerDynamics.rivalry;
          const rivalIdx = rv ? order.findIndex((i) => this.cars[i].team.id === rv.rivalTeamId) : -1;
          const rivalBest = rivalIdx >= 0 ? this.cars[order[rivalIdx]].bestLap : null;
          const rivalFastest =
            rivalBest !== null && this.cars.every((c) => c.bestLap === null || c.bestLap >= rivalBest);
          const dyn = scoreRaceRivalryAndH2H(this.careerDynamics, {
            round: this.careerRound,
            playerPos: mine + 1,
            matePos: mate + 1,
            rivalPos: rivalIdx >= 0 ? rivalIdx + 1 : 0,
            playerFastestLap: fastest,
            rivalFastestLap: rivalFastest,
          });
          t.morale = Math.max(0, Math.min(100, t.morale + dyn.moraleDelta));
          if (dyn.repDelta !== 0) {
            this.progression.data.reputation = Math.max(0, this.progression.data.reputation + dyn.repDelta);
          }
          if (dyn.xpDelta > 0) this.progression.data.xp += dyn.xpDelta;
          if (dyn.arcSummary) this.careerRdLog.unshift(dyn.arcSummary);
          const ch = this.careerDynamics.activeSponsorChallenge;
          if (ch) {
            const met = ch.kind === "double_points" ? mine + 1 <= 10 && mate + 1 <= 10 : mine + 1 <= 3 || mate + 1 <= 3;
            if (met) {
              this.careerBudget += ch.bonus;
              this.careerDuo.notes.push(`Sponsor Challenge met: +$${ch.bonus.toFixed(1)}M`);
            } else {
              this.careerDynamics.boardConfidence = Math.max(0, this.careerDynamics.boardConfidence - 5);
              this.careerDuo.notes.push(`Sponsor Challenge missed (-5 Board)`);
            }
            this.careerDynamics.activeSponsorChallenge = null;
          }
          advanceAiTeamsRd(
            this.careerDynamics,
            this.selectedCarId,
            this.careerUpgrades,
            this.constructorPoints,
            this.careerRound + 1,
            false
          );
          maybeTriggerDilemma(this.careerDynamics, this.careerRound + 1);
          const nextOrder = [...CAR_CATALOG]
            .sort((a, b) => (this.constructorPoints.get(b.id) ?? 0) - (this.constructorPoints.get(a.id) ?? 0))
            .map((c) => c.id);
          ensureActiveRival(this.careerDynamics, this.selectedCarId, nextOrder);
        }
      }
      order.forEach((idx, pos) => {
        const car = this.cars[idx];
        const id = car.team.id;
        const pts = table[pos] ?? 0;
        this.weekendPoints.set(id, (this.weekendPoints.get(id) ?? 0) + pts);
        if (this.gameMode === "team_career" || this.gameMode === "driver_only") {
          if (car.isPlayer || car.team.id !== this.selectedCarId) {
            this.careerPoints.set(id, (this.careerPoints.get(id) ?? 0) + pts);
          }
          this.constructorPoints.set(id, (this.constructorPoints.get(id) ?? 0) + pts);
        }
      });

      if (this.gameMode === "simple_race" && session === "gp_race") {
        const playerPos = order.indexOf(this.playerIdx);
        const baseCoins = SIMPLE_COINS_TABLE[playerPos] ?? 50;
        const lapMult = 1 + Math.max(0, this.simpleLaps - 3) / 10;
        this.lastCoinsEarned = Math.round(baseCoins * lapMult);
        this.racingCoins += this.lastCoinsEarned;
      } else {
        this.lastCoinsEarned = 0;
      }

      if (this.gameMode === "team_career" && this.sessionIdx + 1 >= this.weekendQueue.length) {
        const playerPos = order.indexOf(this.playerIdx);
        const mult = session === "gp_race" ? this.lapPrizeMultiplier() : 1.0;
        let prize = (PRIZE_MONEY[playerPos] ?? 1.0) * mult;
        const playerBest = this.cars[this.playerIdx].bestLap;
        const fastestOverall = this.cars.every(
          (c) => c.bestLap === null || (playerBest !== null && playerBest <= c.bestLap + 0.001)
        );
        if (playerBest !== null && fastestOverall) {
          prize += 1.5 * mult;
        }
        this.lastPrizeEarned = prize;
        this.careerBudget += prize;
      } else {
        this.lastPrizeEarned = 0;
      }

      this.pointsAwardedThisSession = true;
    }

    // Outside the race-only branch: a weekend can also end on a qualifying session
    if (this.isCareerWeekend() && !this.careerRoundCommitted && this.sessionIdx + 1 >= this.weekendQueue.length) {
      this.careerRound += 1; // equal to calendar length means season complete
      this.careerRoundCommitted = true;
    }

    // Immediately lock completed session into f1_gp_weekend_resume_v1 BEFORE showing results
    if (!this.mpActiveRoom) {
      if (this.sessionIdx + 1 < this.weekendQueue.length) {
        const sprintRes: WeekendSprintResult[] | null =
          session === "sprint_race"
            ? sortStandings(this.cars).map((idx, pos) => ({
                teamId: this.cars[idx].team.id,
                driverName: this.cars[idx].name,
                pos: pos + 1,
                points: SPRINT_POINTS[pos] ?? 0,
              }))
            : this.weekendResume?.sprintResults ?? null;
        const baseSnap =
          this.weekendResume && this.weekendResume.rawQueue.length === this.weekendQueue.length
            ? this.weekendResume
            : this.buildWeekendResumeSnapshot(this.sessionIdx, sprintRes);
        if (baseSnap) {
          const fresh = this.buildWeekendResumeSnapshot(this.sessionIdx, sprintRes) ?? baseSnap;
          const locked = lockCompletedSession(fresh, this.sessionIdx, {
            completedSessions: Array.from(
              new Set([...baseSnap.completedSessions, baseSnap.sessionOrder[this.sessionIdx]])
            ),
            sprintGrid: this.sprintGridOrder ? [...this.sprintGridOrder] : fresh.sprintGrid,
            sprintGridEntries: this.gridEntriesToSlots(this.sprintGridEntries) ?? fresh.sprintGridEntries,
            sprintResults: sprintRes,
            raceGrid: this.gpGridOrder ? [...this.gpGridOrder] : fresh.raceGrid,
            raceGridEntries: this.gridEntriesToSlots(this.gpGridEntries) ?? fresh.raceGridEntries,
          });
          if (locked) {
            this.weekendResume = locked;
            saveWeekendResume(locked);
          } else {
            this.weekendResume = null;
            clearWeekendResume();
          }
        }
      } else {
        // Final session (RACE) finished — clear active weekend checkpoint (round progression saved separately)
        this.weekendResume = null;
        clearWeekendResume();
      }
    }

    this.phase = { kind: "finished" };
    this.populateFinishTable();
    this.updateOverlays();
    if (this.careerRoundCommitted) this.saveActiveCareerProfile();
    this.autoSave();
  }

  private advanceToNextSession(): void {
    const cal = this.getActiveCalendar();
    if (this.sessionIdx + 1 < this.weekendQueue.length) {
      this.sessionIdx += 1;
      this.beginCurrentSession();
    } else if (this.isCareerMode() && !this.mpActiveRoom) {
      if (!this.isCareerWeekend()) {
        this.returnToMenu(); // one-off race such as NASCAR
        return;
      }
      // Round complete — clear mid-weekend checkpoint before opening Career HQ
      this.careerWeekendProgress = null;
      if (!this.careerRoundCommitted) this.careerRound += 1;
      this.openCareerHq();
    } else if (this.gameMode === "simple_race" && this.racingSeriesEnabled && cal.length > 1) {
      this.careerRound = (this.careerRound + 1) % cal.length;
      const roundPreset = cal[this.careerRound] ?? cal[0];
      this.selectedTrackId = roundPreset.id;
      this.rollWeatherIfRandom();
      this.loadTrack(roundPreset);
      this.startWeekend();
    } else {
      this.rollWeatherIfRandom();
      this.startWeekend();
    }
  }

  private restartCurrentSession(): void {
    if (this.careerRoundCommitted) return;
    this.paused = false;
    this.cancelActiveRadio();
    this.sound.stopAll();
    this.sound.resumeAudio();
    this.mudSplashOverlay.classList.add("hidden");
    this.beginCurrentSession();
  }

  private returnToMenu(): void {
    if (this.phase.kind !== "title") {
      this.autoSave();
    }
    this.discardResumeArmed = false;
    this.paused = false;
    this.cancelActiveRadio();
    this.sound.stopAll();
    this.mudSplashOverlay.classList.add("hidden");
    this.overlayPit.classList.add("hidden");
    this.spawnGrid(null, false);
    this.phase = { kind: "title" };
    this.weekendResume = loadWeekendResume();
    const saved = SaveManager.load();
    this.pendingSavedGame = saved && saved.phaseKind !== "title" && !this.weekendResume ? saved : null;
    this.renderMainMenuResumeCard(this.weekendResume, this.pendingSavedGame);
    this.updateOverlays();
    this.rebuildMarioKartProps();
  }

  public update(dt: number, input: InputManager, engine: Engine3D): void {
    engine.setPausedState(this.paused || this.phase.kind !== "active");
    const activePlayerCar = this.cars[this.playerIdx];
    if (activePlayerCar) {
      engine.updateShadowTarget(activePlayerCar.x, activePlayerCar.trackY, activePlayerCar.z);
      const perfNow = performance.now();
      if (perfNow - this.lastPerfShadowCull >= 250) {
        this.lastPerfShadowCull = perfNow;
        const maxDistSq = engine.graphicsQuality === "high" ? 120 * 120 : 65 * 65;
        for (let i = 0; i < this.cars.length; i++) {
          const c = this.cars[i];
          if (c.isPlayer) continue;
          const dx = c.x - activePlayerCar.x;
          const dz = c.z - activePlayerCar.z;
          const showShadow = engine.graphicsQuality !== "low" && dx * dx + dz * dz <= maxDistSq;
          if (c.root.userData._shadowActive !== showShadow) {
            c.root.userData._shadowActive = showShadow;
            c.root.traverse((obj) => {
              if (obj instanceof THREE.Mesh) obj.castShadow = showShadow;
            });
          }
        }
      }
    }
    if (this.garageCarHidden && this.phase.kind !== "garage") {
      const pc = this.cars[this.playerIdx];
      if (pc) pc.root.visible = true;
      this.garageCarHidden = false;
    }
    if (this.garageKeyLight && this.phase.kind !== "garage") {
      this.garageKeyLight.intensity = 0;
    }
    if (this.pitCrew && this.pitCrew.group.visible !== (this.phase.kind !== "garage")) {
      this.pitCrew.group.visible = this.phase.kind !== "garage";
    }
    // The driving line is a driving aid: on a stationary grid it just reads as a strip across the asphalt.
    if (this.racingLineMesh) {
      const lining = this.phase.kind === "title" || this.phase.kind === "grid_briefing" || this.phase.kind === "formation" || this.phase.kind === "countdown";
      this.racingLineMesh.visible = this.racingLineVisible && !lining;
    }
    if (input.wasPressed("Escape") && this.phase.kind === "title") {
      const ms = document.getElementById("overlay-menu-settings");
      if (ms && !ms.classList.contains("hidden")) {
        ms.classList.add("hidden");
        return;
      }
      const ws = document.getElementById("overlay-weekend-setup");
      if (ws && !ws.classList.contains("hidden")) {
        ws.classList.add("hidden");
        return;
      }
    }
    if (!this.visibilityListenerBound) {
      this.visibilityListenerBound = true;
      document.body.classList.toggle("hide-key-hints", !this.showKeyHints);
      document.addEventListener("visibilitychange", () => {
        if (document.hidden) {
          this.sound.pauseAudio();
        } else if (!this.paused && !this.sound.muted) {
          this.sound.resumeAudio();
        }
      });
    }
    if (
      input.wasPressed("Escape") &&
      (this.phase.kind === "active" ||
        this.phase.kind === "garage" ||
        this.phase.kind === "countdown")
    ) {
      this.paused = !this.paused;
      if (this.paused) {
        this.cancelActiveRadio();
        this.sound.pauseAudio();
      } else {
        this.sound.resumeAudio();
      }
      this.syncPauseUI();
      this.updateOverlays();
      return;
    }

    if (this.paused) {
      if (input.wasPressed("KeyM")) {
        this.paused = false;
        this.cancelActiveRadio();
        this.sound.stopAll();
        this.returnToMenu();
      }
      return;
    }

    if (input.wasPressed("KeyC") && this.phase.kind !== "title") {
      this.cameraRig.cycleMode();
      this.syncPauseUI();
    }

    if (input.wasPressed("Tab")) {
      const tabOrder: Array<"tyres" | "weather" | "pit" | "car" | "radio"> = [
        "tyres",
        "weather",
        "pit",
        "car",
        "radio",
      ];
      const nextIdx = (tabOrder.indexOf(this.cockpitTab) + 1) % tabOrder.length;
      this.cockpitTab = tabOrder[nextIdx];
      this.cockpitCollapsed = false;
      this.syncCockpitTabs();
      useTelemetryStore.getState().setMfdTab(this.cockpitTab);
    }
    if (input.wasPressed("KeyL")) {
      this.racingLineVisible = !this.racingLineVisible;
      if (this.racingLineMesh) {
        this.racingLineMesh.visible = this.racingLineVisible;
      }
    }
    if (input.wasPressed("KeyV")) {
      this.sound.unlock();
      this.sound.setMuted(!this.sound.muted);
    }
    // Dual-Mode F1 Team Radio: Tap E (<250ms) = Quick Command Menu; Hold E (>=250ms) = Push-to-Talk AI Engineer
    if (this.phase.kind !== "title") {
      const eHeld = input.isHeld("KeyE");
      if (eHeld) {
        if (!this.eKeyWasHeld) {
          this.eKeyWasHeld = true;
          this.eKeyHoldSecs = 0;
          this.eKeyPttTriggered = false;
        }
        this.eKeyHoldSecs += dt;
        if (this.eKeyHoldSecs >= 0.25 && !this.eKeyPttTriggered) {
          this.eKeyPttTriggered = true;
          this.startVoiceRadio();
        }
      } else if (this.eKeyWasHeld) {
        this.eKeyWasHeld = false;
        if (this.eKeyPttTriggered) {
          this.stopVoiceRadio();
        } else {
          this.toggleRadioMenu();
        }
        this.eKeyHoldSecs = 0;
        this.eKeyPttTriggered = false;
      }
      if (this.radioMenuOpen) {
        this.radioMenuTimer -= dt;
        if (this.radioMenuTimer <= 0) {
          this.radioMenuOpen = false;
          useTelemetryStore.getState().syncTelemetry({ radioMenuOpen: false });
        } else {
          for (let d = 1; d <= 5; d++) {
            if (input.wasPressed(`Digit${d}`)) {
              this.executeRadioCommand(d as 1 | 2 | 3 | 4 | 5);
              break;
            }
          }
          if (input.wasPressed("Digit6")) {
            this.radioMenuOpen = false;
            this.cockpitTab = "radio";
            this.cockpitCollapsed = false;
            this.syncCockpitTabs();
            useTelemetryStore.getState().syncTelemetry({ radioMenuOpen: false, mfdTab: "radio" });
          }
        }
      }
    }
    if (this.engineerTimer > 0 && !this.engineerListening) {
      this.engineerTimer = Math.max(this.engineerTimer - dt, 0);
      if (this.engineerTimer <= 0) {
        this.engineerRadio.classList.add("hidden");
      }
    }

    this.updateTeamOrders(dt);
    const shift = input.isHeld("ShiftLeft") || input.isHeld("ShiftRight");
    if (shift) {
      for (const n of [1, 2, 3, 4]) if (input.wasPressed(`Digit${n}`)) this.issueTeamOrder(n);
    }

    if (this.vehicleClass === "f1" && !shift) {
      if (input.wasPressed("Digit1")) {
        this.playerSetup.ersLevel = 1;
        this.syncSetupUI();
      } else if (input.wasPressed("Digit2")) {
        this.playerSetup.ersLevel = 2;
        this.syncSetupUI();
      } else if (input.wasPressed("Digit3")) {
        this.playerSetup.ersLevel = 3;
        this.syncSetupUI();
      }
    }

    const pitCar = this.cars[this.playerIdx];
    if (
      this.phase.kind === "active" &&
      pitCar?.pitting &&
      (pitCar.pitStage === "entering" || pitCar.pitStage === "servicing")
    ) {
      if (input.wasPressed("KeyT")) this.cyclePitCompound(input.isHeld("ShiftLeft") || input.isHeld("ShiftRight") ? -1 : 1);
      if (input.wasPressed("BracketLeft")) this.setPitWing((this.pitWingTarget ?? this.playerSetup.downforce) - 1);
      if (input.wasPressed("BracketRight")) this.setPitWing((this.pitWingTarget ?? this.playerSetup.downforce) + 1);
      if (input.wasPressed("KeyX")) pitCar.pitSession?.abort("Aborted by driver");
    }

    if (input.wasPressed("KeyM") && this.phase.kind !== "title") {
      this.returnToMenu();
      return;
    }

    const meta = this.currentMeta();

    if (this.phase.kind === "active") {
      if (this.isMarioModeActive()) {
        if (input.wasPressed("KeyQ")) {
          this.useMarioKartItem(this.playerIdx);
        }
        if (input.wasPressed("KeyX")) {
          this.swapMarioKartSlots(this.playerIdx);
        }
        if (input.wasPressed("KeyF") || input.wasPressed("KeyG")) {
          const p = this.cars[this.playerIdx];
          if (p && p.mkSlots[0] && p.mkSlots[1]) {
            this.fuseMarioKartSlots(this.playerIdx);
          } else if (input.wasPressed("KeyF")) {
            this.useMarioKartItem(this.playerIdx);
          }
        }
      }
      if (input.wasPressed("KeyT")) {
        this.cycleNextTire();
      }

      if (input.wasPressed("KeyP")) {

      if (meta.isTimed) {
          this.enterGarage();
          return;
        } else {
          const player = this.cars[this.playerIdx];
          player.pitRequested = !player.pitRequested;
          if (player.pitRequested) {
            this.talkToEngineer();
          }
        }
      }
    }

    if (this.phase.kind === "career_hq") {
      if (input.wasPressed("Enter")) {
        this.startCareerRound();
        return;
      }
      this.showcaseAngle += dt * 0.45;
      const p = this.cars[this.playerIdx];
      const rad = this.showcaseDistance;
      engine.camera.position.set(
        p.x + Math.cos(this.showcaseAngle) * rad,
        2.3,
        p.z + Math.sin(this.showcaseAngle) * rad
      );
      engine.camera.lookAt(p.x, 0.7, p.z);
    } else if (this.phase.kind === "garage") {
      if (input.wasPressed("Enter")) {
        this.exitGarageToTrack();
        return;
      }
      if (meta.isTimed) {
        if (input.wasPressed("BracketRight")) this.cycleSessionTimeScale(1);
        if (input.wasPressed("BracketLeft")) this.cycleSessionTimeScale(-1);
      }

      // AI cars continue running practice/quali laps on track while player tunes setup in garage
      const scaledDt = dt * this.sessionTimeScale;
      this.raceTime += scaledDt;
      this.sessionTimeLeft = Math.max(this.sessionTimeLeft - scaledDt, 0);
      const aiSteps = Math.max(1, Math.min(Math.ceil(scaledDt / 0.025), 18));
      const subDt = scaledDt / aiSteps;
      for (let step = 0; step < aiSteps; step++) {
        for (let i = 0; i < this.cars.length; i++) {
          const car = this.cars[i];
          if (car.isPlayer) continue;
          if (car.waitingInGarage) {
            car.garageReleaseDelay -= subDt;
            if (car.garageReleaseDelay <= 0) {
              car.exitGarage(this.track);
            } else {
              if (step === aiSteps - 1) car.syncTransform();
              continue;
            }
          }
          const ctrl = car.aiControls(
            this.track,
            this.cars,
            i,
            this.weather,
            this.totalLaps,
            false,
            this.currentMeta().isTimed
          );
          car.update(
            subDt,
            ctrl,
            this.track,
            this.totalLaps,
            this.raceTime,
            this.cars,
            i,
            this.weather
          );
        }
      }

      if (this.sessionTimeLeft <= 0) {
        this.finishCurrentSession();
        return;
      }

      // 3/4 hero view showcasing the player's car cleanly in the center of the garage
      const p = this.cars[this.playerIdx];
      if (this.garageCarHidden) {
        p.root.visible = true;
        this.garageCarHidden = false;
      }
      p.root.visible = true;
      if (this.pitCrew) this.pitCrew.group.visible = false;
      this.garageLook += dt;
      this.syncGarageWeather();
      if (Math.floor(this.garageLook * 4) !== Math.floor((this.garageLook - dt) * 4)) {
        this.syncGarageDebrief();
      }
      const fx = Math.cos(p.yaw);
      const fz = -Math.sin(p.yaw);
      const rx = Math.sin(p.yaw);
      const rz = Math.cos(p.yaw);
      const sway = Math.sin(this.garageLook * 0.75) * 0.02;
      const lookSide = this.garageLookX * 0.65;
      const lookUp = this.garageLookY * 0.2;
      const camX = p.x + rx * 3.9 + fx * 3.2 + fx * lookSide * 0.45;
      const camY = p.trackY + 1.65 + sway + lookUp * 0.2;
      const camZ = p.z + rz * 3.9 + fz * 3.2 + fz * lookSide * 0.45;
      engine.camera.position.set(camX, camY, camZ);
      engine.camera.lookAt(
        p.x + fx * 0.1 + fx * lookSide * 0.35,
        p.trackY + 0.55 + lookUp * 0.15,
        p.z + fz * 0.1 + fz * lookSide * 0.35
      );
      if (!this.garageKeyLight) {
        this.garageKeyLight = new THREE.PointLight(0xffffff, 0, 20, 1.3);
        engine.scene.add(this.garageKeyLight);
      }
      this.garageKeyLight.position.set(p.x + rx * 2.8 + fx * 2.6, p.trackY + 3.2, p.z + rz * 2.8 + fz * 2.6);
      this.garageKeyLight.intensity = 24;
      engine.camera.fov += (46 - engine.camera.fov) * Math.min(dt * 4, 1);
      engine.camera.updateProjectionMatrix();
    } else if (this.phase.kind === "title") {
      const msOpen = !document.getElementById("overlay-menu-settings")?.classList.contains("hidden");
      const wsOpen = !document.getElementById("overlay-weekend-setup")?.classList.contains("hidden");
      if (msOpen || wsOpen) {
        // Keep orbit running quietly without consuming menu shortcuts
      } else if (input.wasPressed("ArrowRight")) {
        const idx = CAR_CATALOG.findIndex((c) => c.id === this.selectedCarId);
        this.selectCar(CAR_CATALOG[(idx + 1) % CAR_CATALOG.length].id);
      } else if (input.wasPressed("ArrowLeft")) {
        const idx = CAR_CATALOG.findIndex((c) => c.id === this.selectedCarId);
        this.selectCar(
          CAR_CATALOG[(idx + CAR_CATALOG.length - 1) % CAR_CATALOG.length].id
        );
      } else if (input.wasPressed("ArrowDown")) {
        const idx = TRACK_PRESETS.findIndex((t) => t.id === this.selectedTrackId);
        this.selectTrack(TRACK_PRESETS[(idx + 1) % TRACK_PRESETS.length].id);
      } else if (input.wasPressed("ArrowUp")) {
        const idx = TRACK_PRESETS.findIndex((t) => t.id === this.selectedTrackId);
        this.selectTrack(
          TRACK_PRESETS[(idx + TRACK_PRESETS.length - 1) % TRACK_PRESETS.length].id
        );
      } else if (input.wasPressed("Enter")) {
        this.launchSelectedMode();
      }

      this.showcaseAngle += dt * 0.45;
      const p = this.cars[this.playerIdx];
      const rad = this.showcaseDistance;
      engine.camera.position.set(
        p.x + Math.cos(this.showcaseAngle) * rad,
        2.3,
        p.z + Math.sin(this.showcaseAngle) * rad
      );
      engine.camera.lookAt(p.x, 0.7, p.z);
    } else if (this.phase.kind === "grid_briefing") {
      this.phase.remaining = Math.max(this.phase.remaining - dt, 0);
      const mins = Math.floor(this.phase.remaining / 60);
      const secs = Math.floor(this.phase.remaining % 60);
      this.gbTimerEl.textContent = `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
      const p = this.cars[this.playerIdx];
      this.showcaseAngle += dt * 0.25;
      if (this.briefingCamMode === "pitwall") {
        // Low telephoto pit-wall broadcast camera looking back across the grid straight
        const fwdX = Math.sin(p.yaw);
        const fwdZ = Math.cos(p.yaw);
        const rightX = Math.cos(p.yaw);
        const rightZ = -Math.sin(p.yaw);
        const sway = Math.sin(this.showcaseAngle * 0.6) * 1.4;
        engine.camera.position.set(
          p.x + fwdX * 14.5 - rightX * 8.2 + rightX * sway,
          1.95,
          p.z + fwdZ * 14.5 - rightZ * 8.2 + rightZ * sway
        );
        engine.camera.lookAt(p.x + fwdX * 0.8, 0.82, p.z + fwdZ * 0.8);
      } else if (this.briefingCamMode === "heli") {
        // High sweeping TV helicopter establishing shot over the grid & pit complex
        engine.camera.position.set(
          p.x + Math.cos(this.showcaseAngle * 0.7) * 22,
          13.5,
          p.z + Math.sin(this.showcaseAngle * 0.7) * 22
        );
        engine.camera.lookAt(p.x, 0.5, p.z);
      } else {
        // Low sweeping grid orbit showcasing the player car unblurred
        engine.camera.position.set(
          p.x + Math.cos(this.showcaseAngle) * 7.8,
          2.4,
          p.z + Math.sin(this.showcaseAngle) * 7.8
        );
        engine.camera.lookAt(p.x, 0.72, p.z);
      }
    if ((!this.mpActiveRoom || this.mpIsHost) && (input.wasPressed("Enter") || this.phase.remaining <= 0)) {
        if (this.formationLapEnabled) this.startFormationLap();
        else this.skipToCountdownFromBriefing();
      }
    } else if (this.phase.kind === "formation") {
      this.phase.remaining -= dt;
      this.formationTime += dt;
      const trackLen = Math.max(this.track.totalLen, 100);
      const scSpeed = 28; // ~100 km/h formation lap speed behind Safety Car
      const scDp = (scSpeed * dt) / trackLen;
      this.formationLapProgress = Math.min(1.0, this.formationLapProgress + scDp);

      const remLapM = (1 - this.formationLapProgress) * trackLen;
      if (!this.formationGridding && (this.formationLapProgress >= 0.94 || remLapM <= 120)) {
        this.formationGridding = true;
        this.formationGridLockTimer = 0;
        this.safetyCar.recall();
      }
      if (this.formationGridding) {
        this.formationGridLockTimer += dt;
      } else {
        // Keep the discipline Safety Car / Pace Car leading with real remaining seconds (no 999S!)
        const formSecsLeft = Math.max(1, Math.min(120, Math.ceil(remLapM / Math.max(scSpeed, 12))));
        if (!this.safetyCar.active) {
          this.safetyCar.deploy(this.track, 0, formSecsLeft);
          this.safetyCar.progress = this.track.lapFraction(50);
        }
        this.safetyCar.speed = scSpeed;
        this.safetyCar.timer = formSecsLeft;
        this.safetyCar.placeAt(this.track, this.safetyCar.progress + scDp);
      }

      const playerControls: Controls = {
        throttle: input.isAnyHeld(["KeyW", "ArrowUp"]),
        brake: input.isAnyHeld(["KeyS", "ArrowDown"]),
        left: input.isAnyHeld(["KeyA", "ArrowLeft"]),
        right: input.isAnyHeld(["KeyD", "ArrowRight"]),
        boost: false,
      };
      const leaderSpeedCap = 26.5;
      const maxWeaveAmp = Math.min(3.0, this.track.halfWidth * 0.35);

      const gapAheadToSC = (carProg: number): number => {
        if (!this.safetyCar.active) return 0.5;
        let g = this.safetyCar.progress - (((carProg % 1) + 1) % 1);
        if (g < -0.5) g += 1;
        if (g > 0.5) g -= 1;
        return g;
      };

      const wrapDelta = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));

      let allAiGridded = true;
      for (let i = 0; i < this.cars.length; i++) {
        const car = this.cars[i];
        const scGap = gapAheadToSC(car.totalProgress);
        // Hard rule: NO car can overtake the Safety Car during formation lap
        const blockedBySC = this.safetyCar.active && scGap < this.track.lapFraction(30);
        if (car.isPlayer) {
          const ctrl: Controls = {
            ...playerControls,
            throttle: playerControls.throttle && !blockedBySC && car.speed < 29,
            brake: playerControls.brake || blockedBySC || car.speed > 31,
          };
          car.update(dt, ctrl, this.track, this.totalLaps, this.formationTime, this.cars, i, this.weather, true, true, false);
          if (this.safetyCar.active && scGap < this.track.lapFraction(15) && car.speed > scSpeed * 0.85) {
            car.speed = scSpeed * 0.85;
          }
          const weave = playerControls.left || playerControls.right ? 1 : 0.3;
          const t = car.tireTemps;
          t.fl = Math.min(92, t.fl + dt * (0.9 + weave * 2.0));
          t.fr = Math.min(92, t.fr + dt * (0.9 + weave * 2.0));
          t.rl = Math.min(92, t.rl + dt * (1.1 + weave * 2.2));
          t.rr = Math.min(92, t.rr + dt * (1.1 + weave * 2.2));
        } else {
          // Pure-pursuit spline lookahead controller (zero circles, zero bang-bang oscillation)
          const q = this.track.query(car.x, car.z, car.trackY);
          const curProg = ((q.progress % 1) + 1) % 1;
          const curPt = this.track.pointAtProgress(curProg);
          const slotPos = gridSlotPosition(i, trackLen);
          const slotPt = this.track.pointAtProgress(slotPos.progress);
          const boxX = slotPt.x + slotPt.nx * slotPos.lateral;
          const boxZ = slotPt.z + slotPt.nz * slotPos.lateral;

          // Upcoming corner curvature check across 0m / 30m / 65m
          const s1 = this.track.pointAtProgress((curProg + this.track.lapFraction(30)) % 1);
          const s2 = this.track.pointAtProgress((curProg + this.track.lapFraction(65)) % 1);
          const maxCurv = Math.max(Math.abs(curPt.curvature), Math.abs(s1.curvature), Math.abs(s2.curvature));
          const inCorner = maxCurv > 0.006;

          let targetLat = 0;
          let targetSpeedCap = leaderSpeedCap;
          let lookM = Math3D.clamp(14 + Math.max(0, car.speed) * 0.45, 14, 24);
          let tx: number;
          let tz: number;
          let lockedInBox = false;

          if (this.formationGridding) {
            // Smooth arrival into staggered starting grid box; weaving disabled in final 120m
            const distToBox = Math.hypot(boxX - car.x, boxZ - car.z);
            let progAhead = slotPos.progress - curProg;
            if (progAhead < -0.5) progAhead += 1;
            if (progAhead > 0.5) progAhead -= 1;
            const alongBoxM = progAhead * trackLen;

            if (distToBox <= 0.55 || (alongBoxM <= 1.2 && Math.abs(car.speed) < 2.0 && distToBox <= 8.0)) {
              // Lock smoothly into assigned grid box
              car.x = boxX;
              car.z = boxZ;
              car.vx = 0;
              car.vz = 0;
              car.speed = 0;
              car.yaw = Math.atan2(-slotPt.tz, slotPt.tx);
              car.syncTransform();
              lockedInBox = true;
            } else {
              allAiGridded = false;
              targetLat = slotPos.lateral;
              targetSpeedCap = Math.min(20, Math.max(2.5, Math.sqrt(2 * 6.5 * Math.max(0, alongBoxM))));
              if (alongBoxM > 0 && alongBoxM < lookM + 8) {
                tx = boxX;
                tz = boxZ;
              } else {
                const lookPt = this.track.pointAtProgress((curProg + this.track.lapFraction(lookM)) % 1);
                tx = lookPt.x + lookPt.nx * targetLat;
                tz = lookPt.z + lookPt.nz * targetLat;
              }
            }
          } else {
            // Blend gentle tyre-warming weave ONLY on straight sections, strictly inside ±35% track width
            const weaveBlend = inCorner ? 0 : Math3D.clamp(1 - maxCurv / 0.006, 0, 1);
            targetLat = Math3D.clamp(
              Math.sin(this.formationTime * 1.6 + i * 0.9) * maxWeaveAmp * weaveBlend,
              -maxWeaveAmp,
              maxWeaveAmp
            );
            const lookPt = this.track.pointAtProgress((curProg + this.track.lapFraction(lookM)) % 1);
            tx = lookPt.x + lookPt.nx * targetLat;
            tz = lookPt.z + lookPt.nz * targetLat;
            if (inCorner) {
              targetSpeedCap = Math.min(targetSpeedCap, Math3D.clamp(24 - maxCurv * 420, 11, leaderSpeedCap));
            }
          }

          if (!lockedInBox) {
            // Longitudinal overshoot guard: if target fell behind car tangent, advance lookahead +16m
            const fwdDot = (tx! - car.x) * curPt.tx + (tz! - car.z) * curPt.tz;
            if (fwdDot < 0) {
              const advPt = this.track.pointAtProgress((curProg + this.track.lapFraction(lookM + 16)) % 1);
              tx = advPt.x + advPt.nx * targetLat;
              tz = advPt.z + advPt.nz * targetLat;
            }

            // Strictly normalized heading error in [-PI, PI]
            const desiredYaw = Math.atan2(-(tz! - car.z), tx! - car.x);
            const headingErr = wrapDelta(desiredYaw - car.yaw);
            const steerAxis = Math3D.clamp(headingErr / 0.42, -1, 1);

            // Maintain safe longitudinal spacing behind any car directly ahead
            let tooClose = blockedBySC;
            let veryClose = this.safetyCar.active && scGap < this.track.lapFraction(20);
            const carFwd = Math3D.forwardFromYaw(car.yaw);
            for (let j = 0; j < this.cars.length; j++) {
              if (j === i) continue;
              const other = this.cars[j];
              const dx = other.x - car.x;
              const dz = other.z - car.z;
              const along = dx * carFwd.x + dz * carFwd.z;
              const lat = Math.abs(dx * -carFwd.z + dz * carFwd.x);
              if (along > 0 && along < 18 && lat < 4.2) {
                tooClose = true;
                if (along < 11) veryClose = true;
                targetSpeedCap = Math.min(targetSpeedCap, Math.max(0, other.speed * 0.9));
              }
            }

            const formCtrl: Controls = {
              throttle: !tooClose && car.speed < targetSpeedCap - 0.5,
              brake: veryClose || car.speed > targetSpeedCap + 1.5,
              left: false,
              right: false,
              steerAxis,
              boost: false,
            };
            car.update(dt, formCtrl, this.track, this.totalLaps, this.formationTime, this.cars, i, this.weather, true, true, false);
          }

          const warm = !this.formationGridding && !inCorner ? 1.6 : 0.7;
          const t = car.tireTemps;
          t.fl = Math.min(88, t.fl + dt * warm);
          t.fr = Math.min(88, t.fr + dt * warm);
          t.rl = Math.min(88, t.rl + dt * (warm + 0.3));
          t.rr = Math.min(88, t.rr + dt * (warm + 0.3));
        }
      }
      const p = this.cars[this.playerIdx];
      this.cameraRig.follow(engine.camera, p.x, p.z, p.yaw, false, false, dt, p.trackY);
      const lapComplete =
        this.formationLapProgress >= 0.995 ||
        this.phase.remaining <= 0 ||
        (this.formationGridding && (allAiGridded || this.formationGridLockTimer >= 3.0));
      const canAdvanceFormation = !this.mpActiveRoom || this.mpIsHost;
      if (canAdvanceFormation && (lapComplete || input.wasPressed("Enter"))) {
        this.completeFormationToCountdown();
      } else {
        const pct = Math.min(99, Math.round(this.formationLapProgress * 100));
        this.elScBanner.classList.remove("hidden", "red-flag", "in-lap");
        const isRolling =
          this.activeRulebook.startProcedure === "rolling_2x2" ||
          this.activeRulebook.startProcedure === "rolling_multiclass";
        this.elScBanner.querySelector(".sc-badge")!.textContent = isRolling
          ? "2×2 ROLLING"
          : this.formationGridding
            ? "GRID UP"
            : "SC FORM";
        this.elScText.textContent = isRolling
          ? "2×2 ROLLING START — HOLD LANE UNTIL GREEN"
          : this.formationGridding
            ? "FINAL 120M • LINE UP ON YOUR GRID BOX"
            : canAdvanceFormation
              ? "STAY BEHIND SAFETY CAR • WEAVE TO WARM TYRES • ENTER TO GRID UP"
              : "STAY BEHIND SAFETY CAR • WEAVE TO WARM TYRES • WAITING FOR HOST";
        this.elScTimer.textContent = `${pct}%`;
      }
    } else if (this.phase.kind === "countdown") {
      this.phase.remaining -= dt;
      const rem = this.phase.remaining;
      const lit = rem > 2.4 ? 1 : rem > 1.8 ? 2 : rem > 1.2 ? 3 : rem > 0.6 ? 4 : 5;
      if (lit !== this.lastLightLit) {
        this.lastLightLit = lit;
        this.track.setStartLights(lit);
        this.sound.playBeep(520, 0.1, 0.08);
      }
      if (this.phase.remaining <= 0) {
        this.track.setStartLights(0); // lights out / green flag
        this.sound.playBeep(880, 0.22, 0.11);
        this.phase = { kind: "active" };
        if (this.activeRulebook.startProcedure === "staggered_stage") {
          this.announceRadio("GO! GO! GO! Stage is live — trust your co-driver notes!");
        }
      } else if (
        this.activeRulebook.startProcedure === "staggered_stage" &&
        !this.rallyJumpStartChecked &&
        this.phase.remaining > 0.25 &&
        (input.isHeld("KeyW") || input.isHeld("ArrowUp"))
      ) {
        this.rallyJumpStartChecked = true;
        const penSecs = this.activeRulebook.trackLimits.jumpStartPenaltySecs || 10;
        const pRally = this.cars[this.playerIdx];
        if (pRally) {
          this.raceControlManager.penalties.issueDirectTimePenalty(
            this.playerIdx,
            pRally.team.teamName,
            penSecs,
            "Jump start",
            this.raceTime,
            pRally.lap
          );
          pRally.penaltySeconds += penSecs;
        }
        this.announceRadio(`Jump start! +${penSecs}s stage penalty applied.`);
      }
      this.updateOverlays();
      const p = this.cars[this.playerIdx];
      if (p.surface === "Gravel" && Math.abs(p.speed) > 10 && Math.random() < 0.65) {
        this.spawnGravelDust(p.x, p.z, engine);
      }
      this.cameraRig.follow(engine.camera, p.x, p.z, p.yaw, false, false, dt, p.trackY);
    } else if (this.phase.kind === "active") {
      this.raceTime += dt;

      if (meta.isTimed) {
        if (input.wasPressed("BracketRight")) this.cycleSessionTimeScale(1);
        if (input.wasPressed("BracketLeft")) this.cycleSessionTimeScale(-1);
        this.sessionTimeLeft = Math.max(this.sessionTimeLeft - dt * this.sessionTimeScale, 0);
        if (this.pitExitClockFloor !== null) {
          const me = this.cars[this.playerIdx];
          if ((!me.pitting && !me.inPitLane) || this.sessionTimeLeft <= this.pitExitClockFloor) {
            this.pitExitClockFloor = null;
            this.setSessionTimeScale(1);
          }
        }
      }
      if (this.vscTimer > 0) {
        this.vscTimer = Math.max(this.vscTimer - dt, 0);
      }
      if (this.scCooldown > 0) {
        this.scCooldown = Math.max(this.scCooldown - dt, 0);
      }
      if (this.vscRadioWarnCooldown > 0) {
        this.vscRadioWarnCooldown = Math.max(this.vscRadioWarnCooldown - dt, 0);
      }
      if (this.redFlagCooldown > 0) {
        this.redFlagCooldown = Math.max(this.redFlagCooldown - dt, 0);
      }
      if (this.redFlagTimer > 0) {
        this.redFlagTimer = Math.max(this.redFlagTimer - dt, 0);
        // Update live 6-step FIA Red Flag progression
        if (this.redFlagTimer > 11) {
          this.rfStep4.className = "active";
          this.rfStep5.className = "";
          this.rfStep6.className = "";
          this.rfStatusText.textContent = "Step 4/6: Cars in pit lane — FIA repairs & free tire change allowed.";
        } else if (this.redFlagTimer > 4) {
          this.rfStep4.className = "done";
          this.rfStep5.className = "active";
          this.rfStep6.className = "";
          this.rfStatusText.textContent = "Step 5/6: Race Control assessing track safety & clearing debris...";
        } else {
          this.rfStep4.className = "done";
          this.rfStep5.className = "done";
          this.rfStep6.className = "active";
          this.rfStatusText.textContent = `Step 6/6: Track clear! Standing restart in ${Math.ceil(this.redFlagTimer)}s (or choose below).`;
        }
        if (this.redFlagTimer === 0) {
          this.restartFromRedFlag();
        }
        return;
      }
      // Optional manual Red Flag trigger (F9) during races
      if (
        !meta.isTimed &&
        input.wasPressed("F9") &&
        this.redFlagTimer <= 0
      ) {
        this.triggerRedFlag("Red flag! Session suspended — return to pit lane, overtaking prohibited.");
        return;
      }

      const analogSteer = input.getAnalogSteer();
      const brakingInput = input.isAnyHeld(["KeyS", "ArrowDown"]);
      const rawPlayerControls: Controls = {
        throttle: input.isAnyHeld(["KeyW", "ArrowUp"]) || (this.autoGasEnabled && !brakingInput),
        brake: brakingInput,
        left: analogSteer !== null ? analogSteer < -0.08 : input.isAnyHeld(["KeyA", "ArrowLeft"]),
        right: analogSteer !== null ? analogSteer > 0.08 : input.isAnyHeld(["KeyD", "ArrowRight"]),
        boost: input.isHeld("Space"),
        steerAxis: analogSteer !== null ? -analogSteer : undefined,
      };
      const playerControls = this.applyLivePlayerAssists(rawPlayerControls, this.cars[this.playerIdx]);
      this.lastBoostHeld = playerControls.boost;

      // Update Safety Car if deployed
      if (this.safetyCar.active) {
        const leaderIdx = sortStandings(this.cars)[0] ?? this.playerIdx;
        const leader = this.cars[leaderIdx] ?? this.cars[this.playerIdx];
        const scEvents = this.safetyCar.update(dt, this.track, leader.totalProgress, this.raceTime);
        if (scEvents.justEnteredInLap) {
          this.announceRadio("Safety Car in this lap. Hold pace until green lights — restart ready!");
        } else if (scEvents.justRecalled) {
          this.scCooldown = 38;
          this.announceRadio("Green flag, green flag! Accelerate now!");
        }
      }

      const flagsOn = this.areFlagsEnabled();
      if (!flagsOn) {
        this.safetyCar.recall();
        this.vscTimer = 0;
        this.redFlagTimer = 0;
        this.overlayRedFlag.classList.add("hidden");
      }
      const redFlagActive = flagsOn && !meta.isTimed && this.redFlagTimer > 0;
      const vscActive = flagsOn && !meta.isTimed && !redFlagActive && this.vscTimer > 0;
      const scActive = flagsOn && !meta.isTimed && !redFlagActive && this.safetyCar.active;
      const scRestartWindow = scActive && this.safetyCar.inThisLap && this.safetyCar.timer <= 2.5;
      const remotePeerCarMap = new Map<number, MpPeerTelemetry>();
      if (this.mpActiveRoom && this.mpRemotePeers.size > 0) {
        const nowMs = Date.now();
        const used = new Set<number>([this.playerIdx]);
        for (const peer of this.mpRemotePeers.values()) {
          if (nowMs - peer.updatedAt > 12_000) continue;
          // Exact (teamId, seat) match first so LECLERC/HAMILTON bind to their authentic cars
          let targetIdx = this.cars.findIndex(
            (c, idx) =>
              !used.has(idx) &&
              !c.isPlayer &&
              c.team.id === peer.teamId &&
              c.seat === (peer.seat === 2 ? 2 : 1)
          );
          if (targetIdx < 0) {
            targetIdx = this.cars.findIndex(
              (c, idx) => !used.has(idx) && !c.isPlayer && c.team.id === peer.teamId
            );
          }
          if (targetIdx < 0) {
            targetIdx = this.cars.findIndex((c, idx) => !used.has(idx) && !c.isPlayer);
          }
          if (targetIdx >= 0) {
            used.add(targetIdx);
            remotePeerCarMap.set(targetIdx, peer);
          }
        }
      }
      const isMpGuest = Boolean(this.mpActiveRoom && !this.mpIsHost);

      // Fixed 60Hz physics accumulator so lap times, steering & tyre wear match identically at 60 vs 120 FPS
      const FIXED_DT = 1 / 60;
      let subSteps = 0;
      if (this.qaConfig) {
        if (this.inspectorPaused) {
          subSteps = 0;
        } else {
          // 16 deterministic 1/60s substeps per frame at simSpeed=4 (~5.3x real-time even at 20 FPS SwiftShader)
          const mult = this.qaConfig.inspect ? this.inspectorSpeedMult : 1;
          subSteps = this.qaComplete ? 0 : Math.max(0, Math.min(24, Math.round(this.qaConfig.simSpeed * 4 * mult)));
          this.qaElapsedSec += dt;
        }
      } else {
        this.physicsAccum = Math.min(this.physicsAccum + dt, FIXED_DT * 3);
        while (this.physicsAccum >= FIXED_DT - 0.001 && subSteps < 3) {
          this.physicsAccum = Math.max(0, this.physicsAccum - FIXED_DT);
          subSteps += 1;
        }
      }

      // Step batched 22-car ONNX Web Worker asynchronously (non-blocking, hybrid physics-guarded)
      if (!isMpGuest && this.cars.length > 0 && this.activeRulebook.id === "F1") {
        const diffUpper = this.aiDifficulty.toUpperCase() as F1DifficultyTier;
        const tier: F1DifficultyTier =
          diffUpper === "EASY" || diffUpper === "MEDIUM" || diffUpper === "HARD" || diffUpper === "EXPERT" || diffUpper === "LEGEND"
            ? diffUpper
            : "MEDIUM";
        const rcState = redFlagActive ? "RED" : scActive ? "SC" : vscActive ? "VSC" : "GREEN";
        const sessMode = this.currentMeta().isTimed ? "QUALI_PUSH" : "RACE";
        this.f1AiBridge.tick(
          this.cars,
          this.track,
          this.weather,
          getF1RegYear() === 2025 ? 2025 : 2026,
          rcState,
          sessMode,
          tier,
          this.totalLaps
        );
      }

      for (let i = 0; i < this.cars.length; i++) {
        const car = this.cars[i];
        const remotePeer = remotePeerCarMap.get(i);
        if (remotePeer) {
          car.waitingInGarage = false;
          car.root.visible = true;
          car.applyRemoteState(
            remotePeer.x,
            remotePeer.y,
            remotePeer.z,
            remotePeer.yaw,
            remotePeer.speed,
            remotePeer.lap,
            remotePeer.totalProgress,
            (remotePeer.tire as TireCompound) || "soft",
            dt,
            remotePeer.lapTime,
            remotePeer.bestLap,
            false
          );
          const spec = getCarSpec(car.team.id);
          const f1Name = car.seat === 2 ? spec.driver2Name : spec.driverName;
          car.name = `${f1Name} (${remotePeer.username})`;
          continue;
        }
        if (!car.isPlayer && isMpGuest && this.mpHostAiSnapshot.size > 0) {
          const aiSnap = this.mpHostAiSnapshot.get(`${car.team.id}:${car.seat}`);
          if (aiSnap) {
            car.root.visible = true;
            car.applyRemoteState(
              aiSnap[2],
              aiSnap[3],
              aiSnap[4],
              aiSnap[5],
              aiSnap[6],
              aiSnap[7],
              aiSnap[10],
              (aiSnap[11] as TireCompound) || "soft",
              dt,
              aiSnap[8],
              aiSnap[9],
              Boolean(aiSnap[13]),
              aiSnap[12],
              Boolean(aiSnap[14])
            );
            continue;
          }
        }
        car.isRemoteControlled = false;
        if (!car.isPlayer && car.waitingInGarage) {
          car.garageReleaseDelay -= dt;
          if (car.garageReleaseDelay <= 0) {
            car.exitGarage(this.track);
          } else {
            car.syncTransform();
            continue;
          }
        }
        // AI executes mandatory 1-stop pit strategy around mid-distance in Grand Prix Race
        if (
          !car.isPlayer &&
          this.currentSession() === "gp_race" &&
          car.pitStopsCompleted === 0 &&
          !car.pitting &&
          car.completedLaps >= Math.floor(this.totalLaps * 0.5)
        ) {
          const lapsLeft = this.totalLaps - car.completedLaps;
          // Mandatory stop: switch to the fastest unused dry compound.
          const targetTire: TireCompound =
            this.weather === "dry" &&
            this.activeRulebook.tech.mandatoryTwoDryCompounds &&
            this.raceRules.mandatoryPit
              ? car.tireCompound === "soft" ? "medium" : "soft"
              : pickTyre(this.weather, this.totalLaps, lapsLeft);
          car.startPitStop(targetTire, this.track);
        }

        // Keep pending pit-box penalty synced onto the car before entering the pit box
        const nextPitPen = this.raceControlManager.penalties.getNextPitPenalty(i);
        if (nextPitPen && !car.pitting) {
          car.pendingPitPenaltySecs = nextPitPen.seconds;
          car.pendingStopAndGo = nextPitPen.stopAndGo;
        } else if (!car.pitting) {
          car.pendingPitPenaltySecs = 0;
          car.pendingStopAndGo = false;
        }

        const rcDir = flagsOn
          ? this.raceControlManager.getAIDirectiveForCar({
              id: `car_${i}`,
              index: i,
              code: car.team.teamName,
              isPlayer: car.isPlayer,
              speed: car.speed,
              completedLaps: car.completedLaps,
              totalProgress: car.totalProgress,
              lateralOffset: 0,
              trackHalfWidth: this.track.halfWidth,
              damageMax: Math.max(car.frontWingDamage, car.rearWingDamage, car.suspensionDamage),
              inPitLane: car.inPitLane,
              pitting: car.pitting,
              finished: car.finished,
              spinning: car.mkSpinTimer > 0.2,
              collidedRecently: false,
              collisionIntensity: 0,
              trackWarnings: car.trackWarnings,
            })
          : null;

        const drsAllowedRc =
          !scActive &&
          !vscActive &&
          !redFlagActive &&
          (flagsOn
            ? this.raceControlManager.isDrsAllowed(car.totalProgress, car.completedLaps)
            : true);
        if (!drsAllowedRc) {
          car.drsActive = false;
        }

        const ctrl =
          car.isPlayer && !this.qaConfig
            ? playerControls
            : car.aiControls(
              this.track,
              this.cars,
              i,
              this.weather,
              this.totalLaps,
              scActive && !scRestartWindow,
              this.currentMeta().isTimed,
              rcDir?.maxSpeedFactor ?? 1.0,
              rcDir?.maxSpeedMs ?? null,
              rcDir?.allowOvertake ?? true,
              this.activeRulebook.id === "F1"
                ? this.f1AiBridge.getDirective(i, this.cars, this.track, car, this.weather, this.totalLaps)
                : undefined
            );
        if (car.isPlayer) {
          this.lapRecorder?.record(
            dt,
            {
              car,
              track: this.track,
              others: this.cars,
              sessionMode: this.currentMeta().isTimed ? 1 : 0,
              weather: this.weather,
              totalLaps: this.totalLaps,
            },
            ctrl
          );
        }
        // QA mode: trigger 1 deterministic pit-lane pass near pit entry on lap 1
        if (
          this.qaConfig?.pitTest &&
          car.isPlayer &&
          !this.qaPitTriggered &&
          !car.pitting &&
          car.pitStopsCompleted === 0 &&
          car.totalProgress >= 0.88
        ) {
          this.qaPitTriggered = true;
          car.startPitStop("medium", this.track);
        }

        if (subSteps === 0) {
          car.syncTransform();
        } else {
          for (let s = 0; s < subSteps; s++) {
            if (this.qaConfig && i === 0) {
              this.raceTime += FIXED_DT;
            }
            if (
              this.qaConfig?.pitTest &&
              car.isPlayer &&
              !this.qaPitTriggered &&
              !car.pitting &&
              car.pitStopsCompleted === 0 &&
              car.totalProgress >= 0.88
            ) {
              this.qaPitTriggered = true;
              car.startPitStop("medium", this.track);
            }
            const stepCtrl = this.qaConfig
              ? car.aiControls(
                  this.track,
                  this.cars,
                  i,
                  this.weather,
                  this.totalLaps,
                  scActive && !scRestartWindow,
                  this.currentMeta().isTimed,
                  rcDir?.maxSpeedFactor ?? 1.0,
                  rcDir?.maxSpeedMs ?? null,
                  rcDir?.allowOvertake ?? true,
                  this.activeRulebook.id === "F1"
                    ? this.f1AiBridge.getDirective(i, this.cars, this.track, car, this.weather, this.totalLaps)
                    : undefined
                )
              : ctrl;
            car.update(
              FIXED_DT,
              stepCtrl,
              this.track,
              this.qaConfig && this.qaConfig.pitTest ? Math.max(2, this.totalLaps) : this.totalLaps,
              this.raceTime,
              this.cars,
              i,
              this.weather,
              vscActive,
              scActive && !scRestartWindow,
              redFlagActive,
              drsAllowedRc
            );
          }
        }

        // Double-yellow-line breach on NASCAR superspeedways
        if (car.doubleYellowBreachJustOccurred) {
          car.doubleYellowBreachJustOccurred = false;
          if (
            car.isPlayer &&
            this.activeRulebook.trackLimits.doubleYellowLineRule &&
            this.doubleYellowWarnCooldown <= 0
          ) {
            this.doubleYellowWarnCooldown = 6.0;
            this.announceRadio(
              "Double yellow line violation! Give the position back or face a black flag."
            );
          }
        }

        // Track-limits breach -> rulebook-gated PenaltyManager (disabled on NASCAR ovals)
        if (flagsOn && this.activeRulebook.trackLimits.enabled && car.trackLimitBreachJustOccurred) {
          const tlRes = this.raceControlManager.penalties.recordTrackLimitBreach(
            i,
            car.team.teamName,
            this.raceTime,
            car.lap
          );
          if (car.isPlayer && tlRes.message) {
            this.announceRadio(tlRes.message);
          }
        }

        // Drive-Through serving check: drove through pit lane without stopping under green
        if (flagsOn && !meta.isTimed) {
          if (car.inPitLane && !car.pitting) {
            if (this.raceControlManager.penalties.hasUnservedDriveThrough(i)) {
              this.carEnteredPitLaneWithoutStop.add(i);
            }
          } else if (car.pitting) {
            this.carEnteredPitLaneWithoutStop.delete(i);
          } else if (this.carEnteredPitLaneWithoutStop.has(i)) {
            this.carEnteredPitLaneWithoutStop.delete(i);
            const dtRes = this.raceControlManager.penalties.markDriveThroughServed(
              i,
              this.raceControlManager.isUnderNeutralization()
            );
            if (car.isPlayer && dtRes.message) {
              this.announceRadio(dtRes.message);
              if (dtRes.served) this.showMoment("DRIVE-THROUGH", "Penalty served.", false);
            }
          }
        }

        // Lap completion -> decrement 3-lap penalty window & invalidate quali lap on Double Yellow
        const prevLap = this.prevCompletedLaps.get(i) ?? 0;
        if (car.completedLaps > prevLap) {
          this.prevCompletedLaps.set(i, car.completedLaps);
          if (flagsOn && !meta.isTimed) {
            const lcRes = this.raceControlManager.penalties.onLapCompleted(
              i,
              this.raceControlManager.isUnderNeutralization()
            );
            if (lcRes.disqualified && car.isPlayer && lcRes.message) {
              this.raceControl.disqualified = true;
              this.announceRadio(lcRes.message);
            }
          }
          if (
            meta.isTimed &&
            this.raceControlManager.shouldInvalidateQualiLap(car.currentSector) &&
            car.isPlayer
          ) {
            this.lapRecorder?.invalidate();
            this.announceRadio("Lap time deleted — Double Waved Yellow in sector.");
          }
        }

        // Sync unserved time penalties onto Car.penaltySeconds (prevents double-counting served stops)
        if (flagsOn && !meta.isTimed) {
          car.penaltySeconds = this.raceControlManager.penalties.getUnservedTimePenaltySeconds(i);
        }
      }

      const isSuperspeedwayNow = getNascarTrackPackage(this.track).kind === "superspeedway";
      const collisions = subSteps > 0 ? resolveCarCollisions(this.cars, isSuperspeedwayNow) : [];
      for (const ev of collisions) {
        if (!ev.isCosmeticRub && !ev.isBumpDraft) {
          this.spawnSparks(ev.x, ev.z, ev.intensity, engine);
        } else if (ev.involvesPlayer && ev.isBumpDraft && this.spotterCooldown <= 0) {
          this.spotterCooldown = 2.0;
          this.lastSpotterCall = "BUMP DRAFT!";
        }
        for (const cIdx of [ev.i, ev.j]) {
          const hitCar = this.cars[cIdx];
          if (hitCar?.justDetachedPart) {
            const detached = hitCar.justDetachedPart;
            hitCar.justDetachedPart = null;
            this.spawnSparks(hitCar.x, hitCar.z, 1.0, engine);
            if (hitCar.isPlayer) {
              this.announceRadio(`Damage alert: ${detached.replace(/([A-Z])/g, " $1").toUpperCase()} detached! Box for repairs.`);
            }
          }
          if (hitCar?.justPuncturedCorner) {
            const pCorner = hitCar.justPuncturedCorner;
            hitCar.justPuncturedCorner = null;
            if (hitCar.isPlayer) {
              const cName =
                pCorner === "FL"
                  ? "Front-Left"
                  : pCorner === "FR"
                    ? "Front-Right"
                    : pCorner === "RL"
                      ? "Rear-Left"
                      : "Rear-Right";
              this.announceRadio(`${cName} puncture! Box this lap!`);
            }
          }
        }
        if (ev.involvesPlayer && !ev.isCosmeticRub && !ev.isBumpDraft) {
          this.lapRecorder?.invalidate();
          this.lastCollisionTimer = 2.5;
          this.cameraRig.addShake(0.45 + ev.intensity * 0.55);
          this.sound.playImpact(ev.intensity);
          this.focusTyresTabForDamage();
          if (flagsOn && !meta.isTimed) {
            const pCarCol = this.cars[this.playerIdx];
            const colRes = this.raceControlManager.penalties.evaluateCollision(
              this.playerIdx,
              pCarCol.team.teamName,
              ev.relativeImpactMs,
              this.raceTime,
              pCarCol.lap,
              this.activeRulebook
            );
            if (colRes.message) {
              this.announceRadio(colRes.message);
            }
          }
        } else if (ev.involvesPlayer) {
          this.cameraRig.addShake(0.12);
        }
      }

      // Cleanly ghost/move retired AI cars off the racing line to prevent secondary pile-ups
      for (let i = 0; i < this.cars.length; i++) {
        const c = this.cars[i];
        if (c.isPlayer || c.pitting || c.finished) continue;
        const dmgMax = Math.max(c.frontWingDamage, c.rearWingDamage, c.suspensionDamage);
        if (dmgMax >= 0.995 && Math.abs(c.speed) < 3.0) {
          const cq = this.track.query(c.x, c.z, c.trackY);
          const offLat = this.track.halfWidth + 4.5;
          const pt = this.track.pointAtProgress(cq.progress);
          c.x = pt.x + pt.nx * offLat;
          c.z = pt.z + pt.nz * offLat;
          c.mkGhostTimer = Math.max(c.mkGhostTimer, 5.0);
          c.syncTransform();
        }
      }

      // Authoritative FIA RaceControlManager update (single source of truth for Yellow / VSC / SC / Red Flag)
      if (flagsOn && this.raceRules.safetyCar) {
        const leaderIdxRc = sortStandings(this.cars)[0] ?? this.playerIdx;
        const leaderCarRc = this.cars[leaderIdxRc] ?? this.cars[this.playerIdx];
        const wxHazard = {
          weather: this.weather as "dry" | "damp" | "wet",
          rainIntensity: Math.min(1, (this.wx?.snapshot()?.wetnessPct ?? 0) / 100),
          standingWater: this.weather === "wet" && (this.wx?.snapshot()?.wetnessPct ?? 0) >= 80,
        };
        const rcMgrOut = this.raceControlManager.update(
          dt,
          this.raceTime,
          this.track.totalLen,
          this.cars.map((c, idx) => {
            const cq = this.track.query(c.x, c.z, c.trackY);
            const lat = (c.x - cq.closestX) * cq.nx + (c.z - cq.closestZ) * cq.nz;
            const dmgMax = Math.max(c.frontWingDamage, c.rearWingDamage, c.suspensionDamage);
            return {
              id: `car_${idx}`,
              index: idx,
              code: c.team.teamName,
              isPlayer: c.isPlayer,
              speed: c.speed,
              completedLaps: c.completedLaps,
              lap: c.lap,
              totalProgress: c.totalProgress,
              lateralOffset: lat,
              trackHalfWidth: this.track.halfWidth,
              damageMax: dmgMax,
              inPitLane: c.inPitLane,
              pitting: c.pitting,
              finished: c.finished,
              retired: dmgMax >= 0.995,
              offTrack: c.surface === "Gravel" || c.surface === "OffTrack",
              spinning: c.mkSpinTimer > 0.2,
              collidedRecently: c.lastCollisionTimer > 0,
              collisionIntensity: c.lastCollisionIntensity,
              relativeImpactSpeed: c.lastRelativeImpactMs,
              trackWarnings: c.trackWarnings,
            };
          }),
          wxHazard,
          this.playerIdx,
          meta.isTimed,
          this.totalLaps,
          leaderCarRc.completedLaps
        );

        // Sync legacy mirrors & 3D Safety Car mesh from authoritative manager
        this.vscTimer = this.raceControlManager.vsc.active
          ? this.raceControlManager.vsc.remainingSecs
          : 0;
        if (this.raceControlManager.safetyCar.active && !this.safetyCar.active) {
          this.safetyCar.deploy(
            this.track,
            leaderCarRc.totalProgress,
            this.raceControlManager.safetyCar.duration
          );
          if (this.activeRulebook.id === "NASCAR") {
            this.handleNascarCautionAndOvertime(leaderCarRc.completedLaps, false);
          }
        } else if (!this.raceControlManager.safetyCar.active && this.safetyCar.active) {
          this.safetyCar.recall();
          this.luckyDogAwardedThisCaution = false;
        }
        this.fcyLimiterActive =
          this.activeRulebook.caution.allowFcy && this.raceControlManager.vsc.active;
        if (this.activeRulebook.caution.allowSlowZones) {
          const pSec = progressToSector(this.cars[this.playerIdx]?.totalProgress ?? 0);
          this.activeSlowZoneSector =
            this.raceControlManager.yellows.getSectorFlag(pSec) !== "GREEN" ? pSec : null;
        } else {
          this.activeSlowZoneSector = null;
        }
        if (this.raceControlManager.redFlag.active && this.redFlagTimer <= 0) {
          this.triggerRedFlag(
            `Red flag! ${this.raceControlManager.redFlag.reason || "Session suspended — return to pit lane."}`
          );
        }

        // Surface Race Control events on Race Engineer radio
        for (const evText of rcMgrOut.newEvents) {
          this.announceRadio(evText);
        }
        if (
          this.raceControlManager.vsc.playerSpeeding &&
          this.vscRadioWarnCooldown <= 0
        ) {
          this.vscRadioWarnCooldown = 4.0;
          const d = this.raceControlManager.vsc.playerDeltaSecs;
          const rec = Math.max(
            0,
            5.0 - this.raceControlManager.vsc.negativeDeltaTimer
          );
          this.announceRadio(
            `Negative VSC delta (${d.toFixed(2)}s)! Slow down within ${rec.toFixed(1)}s.`
          );
        }
      }

      const dmgCheckPlayer = this.cars[this.playerIdx];
      if (dmgCheckPlayer) {
        const dmgSum =
          dmgCheckPlayer.frontWingDamage +
          dmgCheckPlayer.rearWingDamage +
          dmgCheckPlayer.suspensionDamage;
        if (dmgSum > this.lastPlayerDamageSum + 0.001) {
          this.lastPlayerDamageSum = dmgSum;
          this.focusTyresTabForDamage();
        }
      }

      let rcMessage: string | null = null;
      if (flagsOn) {
        const rcOut = this.raceControl.update(
          dt,
          this.raceTime,
          meta.isTimed,
          redFlagActive,
          scActive,
          vscActive,
          this.cars.map((c) => ({
            isPlayer: c.isPlayer,
            code: c.team.teamName,
            speed: c.speed,
            completedLaps: c.completedLaps,
            totalProgress: c.totalProgress,
            trackWarnings: c.trackWarnings,
            penaltySeconds: c.penaltySeconds,
            finished: c.finished,
            pitting: c.pitting,
            inPitLane: c.inPitLane,
            mkSpinTimer: c.mkSpinTimer,
          })),
          this.playerIdx
        );
        if (rcOut.addPlayerPenaltySecs > 0) {
          this.cars[this.playerIdx].penaltySeconds += rcOut.addPlayerPenaltySecs;
        }
        rcMessage = rcOut.newMessage ?? null;
      }
      if (this.momentTimer > 0) {
        this.momentTimer = Math.max(this.momentTimer - dt, 0);
        if (this.momentTimer === 0) this.elMomentToast.classList.add("hidden");
      }
      if (this.nearMissCooldown > 0) this.nearMissCooldown = Math.max(this.nearMissCooldown - dt, 0);
      if (this.lastCollisionTimer > 0) this.lastCollisionTimer = Math.max(this.lastCollisionTimer - dt, 0);
      if (this.pitSpeedWarnCooldown > 0) this.pitSpeedWarnCooldown = Math.max(this.pitSpeedWarnCooldown - dt, 0);

      // Priority 5: Pit-stop timing toast & pit-lane speed-limit penalty enforcement
      const pitPlayer = this.cars[this.playerIdx];
      if (this.doubleYellowWarnCooldown > 0) this.doubleYellowWarnCooldown = Math.max(0, this.doubleYellowWarnCooldown - dt);
      if (this.spotterCooldown > 0) this.spotterCooldown = Math.max(0, this.spotterCooldown - dt);
      if (this.paceNoteCooldown > 0) this.paceNoteCooldown = Math.max(0, this.paceNoteCooldown - dt);
      this.updateDisciplineCallouts(pitPlayer);
      if (pitPlayer?.pitJustFinished) {
        if (this.activeRulebook.tech.virtualEnergyStint) {
          pitPlayer.virtualEnergy = 100;
        }
        pitPlayer.pitJustFinished = false;
        const t = (pitPlayer.lastPitDuration ?? 2.2).toFixed(2);
        const fast = (pitPlayer.lastPitDuration ?? 2.2) <= 2.3;
        this.showMoment(
          fast ? "FAST STOP" : "PIT STOP",
          `Stationary time: ${t}s — Box exit clear!`,
          fast
        );
      }
      if (
        flagsOn &&
        !meta.isTimed &&
        pitPlayer &&
        pitPlayer.inPitLane &&
        !pitPlayer.pitting &&
        pitPlayer.displayKmh() > 64 &&
        this.pitSpeedWarnCooldown <= 0
      ) {
        this.pitSpeedWarnCooldown = 6.0;
        const speedPen = this.raceControlManager.penalties.issuePenalty(
          this.playerIdx,
          pitPlayer.team.teamName,
          "TIME_5S",
          "Pit Lane Speeding",
          this.raceTime,
          pitPlayer.lap
        );
        if (speedPen) {
          pitPlayer.penaltySeconds =
            this.raceControlManager.penalties.getUnservedTimePenaltySeconds(this.playerIdx);
          this.raceControl.addPenalty(
            this.playerIdx,
            pitPlayer.team.teamName,
            "Pit Lane Speeding",
            5,
            this.raceTime
          );
          this.announceRadio("Penalty: +5 seconds for speeding in the pit lane (60 km/h limit). Serve at next pit stop.");
        }
      }

      // Dynamic Race Moments: clean overtake, near miss, final-lap drama
      if (!meta.isTimed && this.phase.kind === "active" && !redFlagActive) {
        const orderNow = sortStandings(this.cars);
        const curPos = orderNow.indexOf(this.playerIdx) + 1;
        const pCar = this.cars[this.playerIdx];
        if (curPos > 0 && curPos < this.lastPlayerPos && this.raceTime > 4 && this.lastCollisionTimer <= 0 && !pCar.pitting) {
          const ov = this.progression.recordOvertake();
          this.showMoment(
            ov.leveledUp ? `LVL ${ov.newLevel}` : "OVERTAKE",
            ov.badge ?? (ov.leveledUp ? `Level Up! Driver Lv.${ov.newLevel} (+40 XP)` : `Clean overtake for P${curPos}! +40 XP`),
            ov.leveledUp || Boolean(ov.badge)
          );
        }
        if (curPos > 0) this.lastPlayerPos = curPos;

        if (!this.finalLapAnnounced && pCar.lap >= this.totalLaps && this.totalLaps >= 2 && this.raceTime > 6) {
          this.finalLapAnnounced = true;
          this.showMoment("FINAL LAP", "Last lap — push everything to the flag!", true);
          this.announceRadio("Final lap! Give it everything you've got!");
        }

        if (this.nearMissCooldown <= 0 && Math.abs(pCar.speed) > 30 && !pCar.pitting && this.lastCollisionTimer <= 0) {
          for (let i = 0; i < this.cars.length; i++) {
            if (i === this.playerIdx || this.cars[i].pitting) continue;
            const d = Math.hypot(this.cars[i].x - pCar.x, this.cars[i].z - pCar.z);
            if (d > 2.95 && d < 4.2) {
              this.nearMissCooldown = 6.0;
              const nm = this.progression.recordNearMiss();
              this.showMoment("NEAR MISS", nm.badge ?? "Razor-close pass! +25 XP", false);
              break;
            }
          }
        }
      }

      if (rcMessage) {
        this.announceRadio(rcMessage);
      }

      if (this.qaConfig) {
        this.publishTrackQaSnapshot(dt, subSteps * FIXED_DT);
        if (this.inspectorOverlay && this.cars[this.playerIdx]) {
          this.inspectorOverlay.updateProgress(this.cars[this.playerIdx].totalProgress);
        }
      } else if (meta.isTimed) {
        if (this.sessionTimeLeft <= 0 || input.wasPressed("KeyN")) {
          this.finishCurrentSession();
        }
      } else if (this.cars[this.playerIdx].finished) {
        this.finishCurrentSession();
      }

      const p = this.cars[this.playerIdx];
      this.updatePitComplexSystems(dt, input);
      this.pitCrew?.update(this.cars, dt);
      this.ambientFx.update(dt, p.x, p.trackY, p.z);
      this.podiumCeremony.update(dt);
      if (p.frontWheelsLocked && Math.abs(p.speed) > 10 && Math.random() < 0.75) {
        this.ambientFx.emitSmoke(p.x, p.trackY, p.z, 0xf1f5f9, 1.15);
        this.gamepad.triggerRumble(0.55, 0.75, 90);
      } else if ((p.surface === "Kerb" || p.surface === "Gravel") && Math.abs(p.speed) > 15) {
        this.gamepad.triggerRumble(0.32, 0.25, 70);
      }
      if (this.gameMode === "time_trial") {
        this.ghostSystem.record(dt, {
          t: p.lapTime,
          x: p.x,
          z: p.z,
          yaw: p.yaw,
          speed: p.speed,
          throttle: p.throttlePct,
          brake: p.brakePct,
          gear: p.gear(),
          steer: p.steerAngle,
        });
        this.ghostSystem.updateGhostVisual(p.lapTime, p.trackY, true);
      } else {
        this.ghostSystem.updateGhostVisual(0, p.trackY, false);
      }
      if (p.surface === "Gravel" && Math.abs(p.speed) > 10 && Math.random() < 0.65) {
        this.spawnGravelDust(p.x, p.z, engine);
      }
      if (this.qaConfig?.inspect) {
        this.applyInspectorCamera(engine, p, dt);
      } else if (p.pitting && p.pitStage === "servicing") {
        this.pitGunSoundTimer -= dt;
        if (this.pitGunSoundTimer <= 0) {
          this.pitGunSoundTimer = 0.48;
          this.sound.playWheelGunZip();
        }
        this.applyCinematicPitCamera(engine, p);
      } else {
        this.pitGunSoundTimer = 0.15;
        this.cameraRig.follow(
          engine.camera,
          p.x,
          p.z,
          p.yaw,
          p.boosting,
          p.drsActive || p.inSlipstream,
          dt,
          p.trackY
        );
      }
    } else if (this.phase.kind === "finished") {
      if (input.wasPressed("Enter") && (!this.mpActiveRoom || this.mpIsHost)) {
        this.advanceToNextSession();
        return;
      }

      this.raceTime += dt;
      for (let i = 0; i < this.cars.length; i++) {
        const ctrl = this.cars[i].aiControls(
          this.track,
          this.cars,
          i,
          this.weather,
          this.totalLaps,
          false,
          this.currentMeta().isTimed
        );
        this.cars[i].update(
          dt,
          ctrl,
          this.track,
          this.totalLaps,
          this.raceTime,
          this.cars,
          i,
          this.weather
        );
      }
      resolveCarCollisions(this.cars);

      const p = this.cars[this.playerIdx];
      this.track.pit.update(dt);
      this.pitCrew?.update(this.cars, dt);
      if (p.surface === "Gravel" && Math.abs(p.speed) > 10 && Math.random() < 0.65) {
        this.spawnGravelDust(p.x, p.z, engine);
      }
      if (this.qaConfig?.inspect) {
        this.applyInspectorCamera(engine, p, dt);
      } else if (p.pitting && p.pitStage === "servicing") {
        this.pitGunSoundTimer -= dt;
        if (this.pitGunSoundTimer <= 0) {
          this.pitGunSoundTimer = 0.48;
          this.sound.playWheelGunZip();
        }
        this.applyCinematicPitCamera(engine, p);
      } else {
        this.pitGunSoundTimer = 0.15;
        this.cameraRig.follow(
          engine.camera,
          p.x,
          p.z,
          p.yaw,
          p.boosting,
          p.drsActive || p.inSlipstream,
          dt,
          p.trackY
        );
      }
    }

    this.autoSaveTimer += dt;
    if (this.autoSaveTimer >= 1.5) {
      this.autoSaveTimer = 0;
      this.autoSave();
    }

    this.updateSparks(dt, engine);
    this.updateWeatherAndRain(dt, engine);
    if (this.isMarioModeActive() && this.phase.kind === "active") {
      this.updateMarioKart(dt);
    }
    if (input.wasPressed("KeyK") && this.phase.kind === "active") {
      if (this.replay.playing) {
        this.replay.stopPlayback();
        this.showMoment("LIVE", "Returned to live racing!", false);
      } else if (this.replay.startPlayback()) {
        this.showMoment("REPLAY", "Instant replay (K to exit)", true);
      }
    }
    if (this.replay.playing && this.phase.kind === "active") {
      const frame = this.replay.stepPlayback(dt);
      if (frame) {
        frame.cars.forEach((pose, idx) => {
          const c = this.cars[idx];
          if (!c) return;
          c.x = pose.x;
          c.z = pose.z;
          c.yaw = pose.yaw;
          c.speed = pose.speed;
          c.syncTransform();
        });
        const p = this.cars[this.playerIdx];
        if (p) {
          this.cameraRig.follow(engine.camera, p.x, p.z, p.yaw, false, false, dt, p.trackY);
        }
        return;
      }
      this.showMoment("LIVE", "Replay ended — back to live race!", false);
    }

    if (this.phase.kind === "active") {
      this.replay.record(
        dt,
        this.raceTime,
        this.cars.map((c) => ({ x: c.x, z: c.z, yaw: c.yaw, speed: c.speed }))
      );
      const pNet = this.cars[this.playerIdx];
      if (pNet) {
        const netPayload = {
          trackId: this.track.spec.id,
          x: pNet.x,
          z: pNet.z,
          yaw: pNet.yaw,
          speed: pNet.speed,
          lap: pNet.lap,
          tire: pNet.tireCompound,
          flag: this.raceControl.flag,
        };
        this.mpSync.tickSend(dt, this.mpSocket, this.mpUser, netPayload);
        if (this.mpActiveRoom) {
          this.mpBackend.broadcastState({ driver: this.mpUser ?? "Host", ...netPayload });
        }
      }
    }

    // Full-phase cross-network telemetry, weather, phase & clock sync
    if (
      this.mpActiveRoom &&
      (this.phase.kind === "active" ||
        this.phase.kind === "garage" ||
        this.phase.kind === "grid_briefing" ||
        this.phase.kind === "formation" ||
        this.phase.kind === "countdown" ||
        this.phase.kind === "finished")
    ) {
      const pNet = this.cars[this.playerIdx];
      if (pNet) {
        this.mpTelemetryAccum += dt;
        if (!this.mpTelemetryInFlight && this.mpTelemetryAccum >= 0.18) {
          this.mpTelemetryAccum = 0;
          this.mpTelemetryInFlight = true;
          const seat = this.selectedRacerSlot;
          const code = this.mpActiveRoom.code;
          const user = (this.mpUser ?? "Driver").trim();
          const isHostNow = this.mpIsHost;
          const round2 = (v: number): number => Math.round(v * 100) / 100;
          let aiSnapshot: MpAiCarSnapshot[] | undefined;
          if (isHostNow) {
            const nowMs = Date.now();
            const peerCarKeys = new Set<string>();
            for (const peer of this.mpRemotePeers.values()) {
              if (nowMs - peer.updatedAt > 12_000) continue;
              peerCarKeys.add(`${peer.teamId}:${peer.seat === 2 ? 2 : 1}`);
            }
            aiSnapshot = [];
            for (const c of this.cars) {
              if (c.isPlayer) continue;
              if (peerCarKeys.has(`${c.team.id}:${c.seat}`)) continue;
              aiSnapshot.push([
                c.team.id,
                c.seat,
                round2(c.x),
                round2(c.trackY),
                round2(c.z),
                round2(c.yaw),
                round2(c.speed),
                Math.max(1, c.lap),
                round2(c.lapTime),
                c.bestLap !== null && c.bestLap > 0 ? round2(c.bestLap) : null,
                round2(c.totalProgress),
                c.tireCompound,
                round2(c.tireWear),
                c.pitting ? 1 : 0,
                c.finished ? 1 : 0,
              ]);
            }
          }
          void this.mpBackend
            .syncTelemetry({
              code,
              username: user,
              seat,
              teamId: pNet.team.id,
              isHost: isHostNow,
              x: pNet.x,
              y: pNet.trackY,
              z: pNet.z,
              yaw: pNet.yaw,
              speed: pNet.speed,
              lap: pNet.lap,
              lapTime: pNet.lapTime,
              bestLap: pNet.bestLap,
              totalProgress: pNet.totalProgress,
              tire: pNet.tireCompound,
              weather: this.weather,
              sessionTimeLeft: this.sessionTimeLeft,
              raceTime: this.raceTime,
              sessionIdx: this.sessionIdx,
              phaseKind: this.phase.kind,
              aiSnapshot,
            })
            .then(({ peers, hostSync }) => {
              this.mpRemotePeers.clear();
              for (const peer of peers) {
                this.mpRemotePeers.set(peer.username.toLowerCase(), peer);
              }
              // Sync remote peer lap times/names even while sitting in garage
              const peerUsed = new Set<number>([this.playerIdx]);
              if (this.phase.kind === "garage" && this.mpRemotePeers.size > 0) {
                const nowMs = Date.now();
                for (const peer of this.mpRemotePeers.values()) {
                  if (nowMs - peer.updatedAt > 12_000) continue;
                  const idx = this.cars.findIndex(
                    (c, i2) =>
                      !peerUsed.has(i2) &&
                      !c.isPlayer &&
                      c.team.id === peer.teamId &&
                      c.seat === (peer.seat === 2 ? 2 : 1)
                  );
                  if (idx >= 0) {
                    peerUsed.add(idx);
                    const rc = this.cars[idx];
                    rc.lap = Math.max(1, peer.lap);
                    rc.lapTime = peer.lapTime;
                    if (peer.bestLap !== null && peer.bestLap > 0) rc.bestLap = peer.bestLap;
                    const spec = getCarSpec(rc.team.id);
                    const f1Name = rc.seat === 2 ? spec.driver2Name : spec.driverName;
                    rc.name = `${f1Name} (${peer.username})`;
                  }
                }
              }
              // Guests stay strictly locked to Host's weather, session timer & AI snapshot in every phase
              if (!isHostNow && hostSync) {
                if (Array.isArray(hostSync.aiSnapshot)) {
                  this.mpHostAiSnapshot.clear();
                  for (const entry of hostSync.aiSnapshot) {
                    if (Array.isArray(entry) && entry.length >= 15) {
                      this.mpHostAiSnapshot.set(`${entry[0]}:${entry[1]}`, entry);
                    }
                  }
                  if (this.phase.kind === "garage" && this.mpHostAiSnapshot.size > 0) {
                    for (let i2 = 0; i2 < this.cars.length; i2++) {
                      if (peerUsed.has(i2)) continue;
                      const rc = this.cars[i2];
                      if (rc.isPlayer) continue;
                      const snap = this.mpHostAiSnapshot.get(`${rc.team.id}:${rc.seat}`);
                      if (!snap) continue;
                      rc.lap = Math.max(1, snap[7]);
                      rc.completedLaps = Math.max(0, rc.lap - 1);
                      rc.lapTime = snap[8];
                      if (snap[9] !== null && snap[9] > 0) rc.bestLap = snap[9];
                      rc.totalProgress = snap[10];
                      const snapTire = snap[11] as TireCompound;
                      if (snapTire && snapTire !== rc.tireCompound && snapTire in TIRE_SPECS) {
                        rc.setTireCompound(snapTire);
                      }
                      rc.tireWear = Math.max(0, Math.min(100, snap[12]));
                      rc.pitting = Boolean(snap[13]);
                      rc.finished = Boolean(snap[14]);
                    }
                  }
                }
                if (Math.abs(this.sessionTimeLeft - hostSync.sessionTimeLeft) > 0.35) {
                  this.sessionTimeLeft = hostSync.sessionTimeLeft;
                }
                if (Math.abs(this.raceTime - hostSync.raceTime) > 0.35) {
                  this.raceTime = hostSync.raceTime;
                }
                // Same seed everywhere; this keeps a guest's weather clock level with the host's.
                this.wx?.syncElapsed(
                  this.currentMeta().isTimed ? this.wxSessionSecs - this.sessionTimeLeft : this.raceTime,
                  this.cars.length
                );
                if (
                  hostSync.sessionIdx !== undefined &&
                  hostSync.sessionIdx !== this.sessionIdx &&
                  hostSync.sessionIdx >= 0 &&
                  hostSync.sessionIdx < this.weekendQueue.length
                ) {
                  this.sessionIdx = hostSync.sessionIdx;
                  this.beginCurrentSession();
                  return;
                }
                if (this.phase.kind === "grid_briefing") {
                  if (hostSync.phaseKind === "formation") {
                    this.startFormationLap();
                  } else if (
                    hostSync.phaseKind === "countdown" ||
                    hostSync.phaseKind === "active"
                  ) {
                    this.skipToCountdownFromBriefing();
                  }
                } else if (this.phase.kind === "formation") {
                  if (
                    hostSync.phaseKind === "countdown" ||
                    hostSync.phaseKind === "active"
                  ) {
                    this.completeFormationToCountdown();
                  }
                }
              }
            })
            .finally(() => {
              this.mpTelemetryInFlight = false;
            });
        }
      }
    }

    if (this.phase.kind === "active") {
      this.updateLiquidsAndSpray(dt, engine);
    }
    const activePlayer = this.cars[this.playerIdx];
    if (activePlayer) {
      this.sound.updateEngine(
        activePlayer.rpmRatio(),
        activePlayer.speed,
        this.phase.kind === "active" && !activePlayer.pitting,
        activePlayer.boosting,
        activePlayer.hasErs(),
        activePlayer.brakePct > 10
      );
      if (this.exhaustPopCooldown > 0) this.exhaustPopCooldown -= dt;
      if (this.flutterCooldown > 0) this.flutterCooldown -= dt;
      if (this.phase.kind === "active" && !activePlayer.pitting) {
        if (activePlayer.justUpshifted && activePlayer.vehicleClass === "f1") {
          this.sound.playShiftCut();
        }
        if (activePlayer.justDownshifted && this.exhaustPopCooldown <= 0) {
          this.exhaustPopCooldown = 0.22;
          if (activePlayer.vehicleClass === "rally") {
            this.sound.playExhaustPop(1.0);
          } else if (activePlayer.vehicleClass === "gt" || activePlayer.vehicleClass === "endurance") {
            this.sound.playExhaustPop(0.55);
          }
        }
        if (
          activePlayer.justLiftedThrottle &&
          activePlayer.vehicleClass === "rally" &&
          this.flutterCooldown <= 0
        ) {
          this.flutterCooldown = 0.55;
          this.sound.playTurboFlutter();
        }
      }
      if (this.tireSquealTimer > 0) this.tireSquealTimer -= dt;
      if (
        this.phase.kind === "active" &&
        !activePlayer.pitting &&
        this.tireSquealTimer <= 0 &&
        (Math.abs(activePlayer.gLat) > 2.2 ||
          (activePlayer.brakePct > 85 && activePlayer.displayKmh() > 95))
      ) {
        this.tireSquealTimer = 0.15;
        const intensity = Math.min(
          1,
          Math.max(Math.abs(activePlayer.gLat) / 4.2, activePlayer.brakePct / 110)
        );
        this.sound.playTireSqueal(intensity);
      }
    }
    this.updateHud();
    this.drawMinimap();
  }

  private spawnGravelDust(x: number, z: number, engine: Engine3D): void {
    for (let k = 0; k < 2; k++) {
      const mesh = new THREE.Mesh(this.sparkGeo, this.gravelMat);
      mesh.position.set(x + (Math.random() - 0.5) * 1.4, 0.25, z + (Math.random() - 0.5) * 1.4);
      engine.scene.add(mesh);
      this.sparks.push({
        mesh,
        vx: (Math.random() - 0.5) * 5,
        vy: 1.5 + Math.random() * 3.5,
        vz: (Math.random() - 0.5) * 5,
        life: 0.35 + Math.random() * 0.2,
      });
    }
  }

  private spawnSparks(x: number, z: number, intensity: number, engine: Engine3D): void {
    const isLow = engine.graphicsQuality === "low" || engine.isMobileDevice;
    const count = isLow ? 2 : 6 + Math.round(intensity * 8);
    for (let k = 0; k < count; k++) {
      const mesh = new THREE.Mesh(this.sparkGeo, this.sparkMat);
      mesh.position.set(x, 0.45, z);
      engine.scene.add(mesh);
      const angle = Math.random() * Math.PI * 2;
      const spd = 6 + Math.random() * 14 * (0.5 + intensity);
      this.sparks.push({
        mesh,
        vx: Math.cos(angle) * spd,
        vy: 3 + Math.random() * 7,
        vz: Math.sin(angle) * spd,
        life: 0.32 + Math.random() * 0.2,
      });
    }
  }

  private updateSparks(dt: number, engine: Engine3D): void {
    // Emit continuous orange-yellow rim/floor sparks from punctured tyre corners above ~40 km/h
    const isLowFx = engine.graphicsQuality === "low" || engine.isMobileDevice;
    for (const car of this.cars) {
      if (!car.damageState.hasAnyPuncture() || car.pitting || car.finished) continue;
      if (car.displayKmh() < 40) continue;
      const flatCorners = car.getPuncturedCornersWorldPositions();
      for (const fc of flatCorners) {
        if (this.sparks.length > (isLowFx ? 40 : 140)) break;
        const n = fc.shredded ? (isLowFx ? 1 : 3) : 1;
        for (let k = 0; k < n; k++) {
          const mesh = new THREE.Mesh(this.sparkGeo, this.sparkMat);
          mesh.position.set(fc.x, fc.y, fc.z);
          engine.scene.add(mesh);
          this.sparks.push({
            mesh,
            vx: -Math.cos(car.yaw) * (10 + Math.random() * 14) + (Math.random() - 0.5) * 4,
            vy: 1.5 + Math.random() * 3.8,
            vz: -Math.sin(car.yaw) * (10 + Math.random() * 14) + (Math.random() - 0.5) * 4,
            life: 0.16 + Math.random() * 0.16,
          });
        }
      }
    }

    for (let i = this.sparks.length - 1; i >= 0; i--) {
      const s = this.sparks[i];
      s.life -= dt;
      if (s.life <= 0) {
        engine.scene.remove(s.mesh);
        this.sparks.splice(i, 1);
        continue;
      }
      s.vy -= 22 * dt;
      s.mesh.position.x += s.vx * dt;
      s.mesh.position.y = Math.max(s.mesh.position.y + s.vy * dt, 0.05);
      s.mesh.position.z += s.vz * dt;
    }
  }

  private rebuildMarioKartProps(): void {
    if (!this.engine) return;
    for (const b of this.mkBoxes) {
      this.engine.scene.remove(b.mesh);
      b.mesh.geometry.dispose();
    }
    for (const p of this.mkBoostPads) {
      this.engine.scene.remove(p.mesh);
      p.mesh.geometry.dispose();
    }
    for (const h of this.mkHazards) {
      this.engine.scene.remove(h.mesh);
      h.mesh.geometry.dispose();
    }
    for (const l of this.mkLiquids) {
      this.engine.scene.remove(l.mesh);
      l.mesh.geometry.dispose();
    }
    this.mkPlusWorld.clear(this.engine.scene);
    this.mkBoxes = [];
    this.mkBoostPads = [];
    this.mkHazards = [];
    this.mkLiquids = [];

    // Calendar circuits grow puddles from the weather itself; NASCAR venues keep fixed ones.
    if (this.weather === "wet" && this.track.spec.id.startsWith("nascar_")) {
      for (const prog of [0.14, 0.42, 0.68, 0.88]) {
        const pt = this.track.pointAtProgress(prog);
        this.spawnLiquidPool("water", pt.x, pt.z, 6.2, 999);
      }
    }

    if (!this.isMarioModeActive()) return;

    // Lock MEDIUM zero-noise damage & disable Red Flag / Full Safety Car inside Mario Kart PLUS
    this.raceRules.safetyCar = false;
    const dummyGeo = new THREE.BoxGeometry(0.01, 0.01, 0.01);
    const dummyMat = new THREE.MeshBasicMaterial({ visible: false });
    const cats: PowerupCategory[] = ["speed", "offensive", "defensive", "liquid", "ultimate"];

    const rowProgs = [0.16, 0.38, 0.62, 0.84];
    const blockPositions: Array<{ x: number; z: number }> = [];
    rowProgs.forEach((prog, rIdx) => {
      const pt = this.track.pointAtProgress(prog);
      [-8.0, 0, 8.0].forEach((lat, lIdx) => {
        const cat = rIdx === 3 && lIdx === 1 ? "ultimate" : cats[(rIdx + lIdx) % 4];
        const bx = pt.x + pt.nx * lat;
        const bz = pt.z + pt.nz * lat;
        const mesh = new THREE.Mesh(dummyGeo, dummyMat);
        mesh.position.set(bx, 1.5, bz);
        mesh.visible = false;
        this.mkBoxes.push({ mesh, x: bx, z: bz, respawn: 0, category: cat, phase: rIdx + lIdx });
        blockPositions.push({ x: bx, z: bz });
      });
    });

    // Uniform Lucky Blocks (1 InstancedMesh draw call) + Holographic Split Gates
    this.mkPlusWorld.buildUniformLuckyBlocks(this.engine.scene, blockPositions);
    this.mkPlusWorld.buildSplitGates(this.engine.scene, this.track);

    const padGeo = new THREE.BoxGeometry(5.8, 0.08, 9.5);
    const padMat = new THREE.MeshBasicMaterial({ color: 0x22d3ee });
    for (const prog of [0.08, 0.28, 0.52, 0.74]) {
      const pt = this.track.pointAtProgress(prog);
      const mesh = new THREE.Mesh(padGeo, padMat);
      mesh.position.set(pt.x, 0.06, pt.z);
      mesh.rotation.y = Math.atan2(-pt.tz, pt.tx);
      this.engine.scene.add(mesh);
      this.mkBoostPads.push({ mesh, x: pt.x, z: pt.z });
    }
  }

  private swapMarioKartSlots(carIdx: number): void {
    const car = this.cars[carIdx];
    if (!car) return;
    if (car.mkSlots[1] !== null) {
      const tmp = car.mkSlots[0];
      car.mkSlots[0] = car.mkSlots[1];
      car.mkSlots[1] = tmp;
      this.sound.playBeep(620, 0.06, 0.06);
    }
  }

  private useMarioKartItem(carIdx: number): void {
    const car = this.cars[carIdx];
    if (!car || car.mkCooldown > 0 || !this.engine) return;
    const item = car.mkSlots[0];
    if (!item) return;
    car.mkSlots[0] = car.mkSlots[1];
    car.mkSlots[1] = null;
    car.mkCooldown = 0.45;

    const def = POWERUP_CATALOG[item];
    const fx = Math.cos(car.yaw);
    const fz = -Math.sin(car.yaw);

    if (item === "ers_mushroom") {
      car.ers = 100;
      car.mkTurboTimer = def.duration;
      this.sound.playBoostBurst();
    } else if (item === "drs_burst") {
      car.mkDrsBurstTimer = def.duration;
      this.sound.playBoostBurst();
    } else if (item === "turbo_drift") {
      car.mkTurboDriftTimer = def.duration;
      this.sound.playBoostBurst();
    } else if (item === "slipstream_surge") {
      car.mkTurboTimer = def.duration;
      this.sound.playBoostBurst();
    } else if (item === "overboost_x") {
      car.mkOverboostTimer = def.duration;
      this.sound.playBoostBurst();
    } else if (item === "tyre_bomb") {
      const bx = car.x - fx * 4.0;
      const bz = car.z - fz * 4.0;
      const mesh = new THREE.Mesh(
        new THREE.TorusGeometry(0.9, 0.38, 10, 16),
        new THREE.MeshStandardMaterial({ color: 0x111827, emissive: 0xf97316, emissiveIntensity: 0.7 })
      );
      mesh.rotation.x = Math.PI / 2;
      mesh.position.set(bx, 0.55, bz);
      this.engine.scene.add(mesh);
      this.mkHazards.push({
        kind: "tyre_bomb",
        mesh,
        x: bx,
        z: bz,
        vx: 0,
        vz: 0,
        ownerIdx: carIdx,
        targetIdx: -1,
        life: 26,
      });
      this.sound.playBeep(260, 0.12, 0.08);
    } else if (item === "aero_missile") {
      // Target nearest opponent ahead in race order
      const order = sortStandings(this.cars);
      const myPos = order.indexOf(carIdx);
      const targetIdx = myPos > 0 ? order[myPos - 1] : order[(myPos + 1) % order.length];
      const sx = car.x + fx * 3.8;
      const sz = car.z + fz * 3.8;
      const mesh = new THREE.Mesh(
        new THREE.ConeGeometry(0.65, 2.2, 10),
        new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0xdc2626, emissiveIntensity: 0.8 })
      );
      mesh.rotation.x = Math.PI / 2;
      mesh.position.set(sx, 0.9, sz);
      this.engine.scene.add(mesh);
      const spd = Math.max(115, Math.abs(car.speed) + 45);
      this.mkHazards.push({
        kind: "aero_missile",
        mesh,
        x: sx,
        z: sz,
        vx: fx * spd,
        vz: fz * spd,
        ownerIdx: carIdx,
        targetIdx,
        life: 6.5,
      });
      this.sound.playMissileLaunch();
    } else if (item === "exhaust_blast" || item === "kers_shockwave") {
      const radius = item === "kers_shockwave" ? 26 : 18;
      for (let i = 0; i < this.cars.length; i++) {
        if (i === carIdx) continue;
        const other = this.cars[i];
        if (Math.hypot(other.x - car.x, other.z - car.z) <= radius) {
          if (other.mkStarTimer <= 0 && other.mkShieldTimer <= 0) {
            other.mkSpinTimer = 0.95;
            if (item === "kers_shockwave") {
              car.ers = Math.min(100, car.ers + 25);
            }
          } else if (other.mkShieldTimer > 0) {
            other.mkShieldTimer = 0;
          }
        }
      }
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(1.5, 2.6, 24),
        new THREE.MeshBasicMaterial({
          color: item === "kers_shockwave" ? 0xa855f7 : 0xf97316,
          side: THREE.DoubleSide,
          transparent: true,
          opacity: 0.85,
        })
      );
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(car.x, 0.35, car.z);
      this.engine.scene.add(ring);
      this.mkHazards.push({
        kind: "shockwave",
        mesh: ring,
        x: car.x,
        z: car.z,
        vx: 0,
        vz: 0,
        ownerIdx: carIdx,
        targetIdx: -1,
        life: 0.45,
      });
      this.sound.playShockwave();
    } else if (item === "emp_drs") {
      for (let i = 0; i < this.cars.length; i++) {
        if (i !== carIdx && this.cars[i].mkStarTimer <= 0) {
          this.cars[i].mkEmpTimer = 4.5;
        }
      }
      this.sound.playShockwave();
    } else if (item === "carbon_shield" || item === "active_aero_shield") {
      car.mkShieldTimer = def.duration;
      this.sound.playShieldActivate();
    } else if (item === "ghost_tyres") {
      car.mkGhostTimer = def.duration;
      this.sound.playShieldActivate();
    } else if (item === "pit_crew_repair") {
      car.frontWingDamage = 0;
      car.rearWingDamage = 0;
      car.suspensionDamage = 0;
      car.tireWear = Math.min(100, car.tireWear + 35);
      car.ers = Math.min(100, car.ers + 25);
      this.sound.playShieldActivate();
    } else if (item === "traction_overdrive") {
      car.mkTractionTimer = def.duration;
      this.sound.playShieldActivate();
    } else if (item === "formula_star") {
      car.mkStarTimer = def.duration;
      this.sound.playUltimate();
    } else if (item === "red_flag") {
      for (let i = 0; i < this.cars.length; i++) {
        if (i !== carIdx && this.cars[i].mkStarTimer <= 0) {
          this.cars[i].mkSlowTimer = 3.5;
        }
      }
      this.sound.playUltimate();
    } else if (item === "drs_storm") {
      car.mkDrsBurstTimer = def.duration;
      this.sound.playUltimate();
    } else if (item === "champion_mode") {
      car.mkShieldTimer = def.duration;
      car.mkTractionTimer = def.duration;
      car.mkOverboostTimer = def.duration;
      car.ers = 100;
      this.sound.playUltimate();
    } else if (item === "overboost_x_ultimate") {
      car.mkOverboostTimer = def.duration;
      car.mkStarTimer = 2.0;
      this.sound.playUltimate();
    } else if (item === "sticky_slime") {
      for (let i = 0; i < this.cars.length; i++) {
        if (i !== carIdx && this.cars[i].mkStarTimer <= 0 && this.cars[i].mkShieldTimer <= 0) {
          this.cars[i].liqSlimeTimer = def.duration;
        }
      }
      this.sound.playShockwave();
    } else if (item === "oil_spill") {
      this.spawnLiquidPool("oil", car.x - fx * 4.5, car.z - fz * 4.5, 5.2, 22);
      this.sound.playBeep(240, 0.12, 0.08);
    } else if (item === "water_bomb") {
      this.spawnLiquidPool("water", car.x - fx * 4.5, car.z - fz * 4.5, 6.8, 24);
      this.sound.playShockwave();
    } else if (item === "sticky_goo") {
      this.spawnLiquidPool("goo", car.x - fx * 4.5, car.z - fz * 4.5, 5.4, 22);
      this.sound.playBeep(280, 0.12, 0.08);
    } else if (item === "liquid_nitrogen") {
      this.spawnLiquidPool("ice", car.x - fx * 4.5, car.z - fz * 4.5, 6.0, 20);
      this.sound.playShieldActivate();
    } else if (item === "mud_splash") {
      for (let i = 0; i < this.cars.length; i++) {
        if (i !== carIdx && this.cars[i].mkStarTimer <= 0 && this.cars[i].mkShieldTimer <= 0) {
          this.cars[i].mudSplashTimer = def.duration;
        }
      }
      this.sound.playShockwave();
    } else if (item === "glue_bomb") {
      for (let i = 0; i < this.cars.length; i++) {
        if (
          i !== carIdx &&
          Math.hypot(this.cars[i].x - car.x, this.cars[i].z - car.z) < 28 &&
          this.cars[i].mkStarTimer <= 0
        ) {
          this.cars[i].liqGlueTimer = def.duration;
        }
      }
      this.sound.playShockwave();
    } else if (item === "foam_flood") {
      this.spawnLiquidPool("foam", car.x - fx * 4.5, car.z - fz * 4.5, 7.2, 22);
      this.sound.playShieldActivate();
    } else if (item === "tar_trap") {
      this.spawnLiquidPool("tar", car.x - fx * 4.5, car.z - fz * 4.5, 5.6, 22);
      this.sound.playBeep(200, 0.14, 0.08);
    } else if (item === "hydro_boost") {
      car.mkTurboTimer = def.duration;
      this.sound.playBoostBurst();
    } else if (item === "spare_chassis") {
      car.mkLives = Math.min(3, car.mkLives + 1);
      car.mkSpawnShieldTimer = Math.max(car.mkSpawnShieldTimer, 3.0);
      this.sound.playReviveSurgeCue();
      if (carIdx === this.playerIdx) this.announceRadio("SPARE CHASSIS! +1 Life restored — back in the fight!");
    } else if (item === "steward_penalty") {
      let targetIdx = -1;
      let bestDist = Infinity;
      for (let i = 0; i < this.cars.length; i++) {
        if (i === carIdx) continue;
        const d = Math.hypot(this.cars[i].x - car.x, this.cars[i].z - car.z);
        if (d < bestDist) {
          bestDist = d;
          targetIdx = i;
        }
      }
      if (targetIdx >= 0) this.cars[targetIdx].mkStewardPenaltyTimer = 5.0;
      this.sound.playChaosBannerCue();
    } else if (item === "pit_express") {
      car.mkPitExpressArmed = true;
      this.sound.playBoostBurst();
      if (carIdx === this.playerIdx) this.announceRadio("Pit Express armed — NO limiter on your next stop!");
    } else if (item === "double_lucky") {
      const order = sortStandings(this.cars);
      const pos1 = order.indexOf(carIdx) + 1;
      car.mkSlots[0] = pickWeightedPowerupPlus(car.mkLives, pos1, this.cars.length);
      car.mkSlots[1] = pickWeightedPowerupPlus(car.mkLives, pos1, this.cars.length);
      this.sound.playPowerupPickup();
    } else if (item === "kerb_hopper") {
      car.mkKerbHopperTimer = 6.0;
      this.sound.playBoostBurst();
    } else if (item === "aero_slingshot") {
      car.mkTurboTimer = Math.max(car.mkTurboTimer, 3.5);
      for (let i = 0; i < this.cars.length; i++) {
        if (i === carIdx) continue;
        if (Math.hypot(this.cars[i].x - car.x, this.cars[i].z - car.z) < 26) {
          this.cars[i].mkSlowTimer = Math.max(this.cars[i].mkSlowTimer, 2.5);
        }
      }
      this.sound.playBoostBurst();
    } else if (item === "thermal_overheat") {
      for (let i = 0; i < this.cars.length; i++) {
        if (i === carIdx) continue;
        if (Math.hypot(this.cars[i].x - car.x, this.cars[i].z - car.z) < 32) {
          this.cars[i].tireTemp = 122;
          this.cars[i].mkSlowTimer = Math.max(this.cars[i].mkSlowTimer, 3.5);
        }
      }
      this.sound.playShockwave();
    } else if (item === "ecu_glitch") {
      for (let i = 0; i < this.cars.length; i++) {
        if (i === carIdx) continue;
        if (Math.hypot(this.cars[i].x - car.x, this.cars[i].z - car.z) < 28) {
          this.cars[i].mkEcuGlitchTimer = 2.5;
          this.cars[i].yaw += (Math.random() - 0.5) * 0.2;
        }
      }
      this.sound.playShockwave();
    } else if (item === "hologram_decoy") {
      car.mkHologramTimer = 6.0;
      car.mkGhostTimer = Math.max(car.mkGhostTimer, 2.2);
      this.sound.playShieldActivate();
    } else if (item === "carbon_armour") {
      car.mkCarbonArmourTimer = 8.0;
      this.sound.playShieldActivate();
    }

    if (carIdx === this.playerIdx) {
      this.spawnSparks(car.x, car.z, 0.9, this.engine);
    }
  }

  private chargeApexFever(car: Car, amount: number): void {
    if (!this.isMarioModeActive() || car.mkFeverTimer > 0) return;
    car.mkFeverPct = Math.min(100, car.mkFeverPct + amount);
    if (car.mkFeverPct >= 100) {
      car.mkFeverTimer = 7.0;
      car.ers = 100;
      car.mkTurboTimer = Math.max(car.mkTurboTimer, 3.0);
      if (car.isPlayer) {
        this.sound.playApexFeverCue();
        this.showMoment("APEX FEVER!", "7s OVERCHARGE — 2× power-up & boost punch!", true);
      }
    }
  }

  private fuseMarioKartSlots(carIdx: number): void {
    const car = this.cars[carIdx];
    if (!car || !car.mkSlots[0] || !car.mkSlots[1] || !this.engine) return;
    const outcome = resolvePlusFusion(car.mkSlots[0], car.mkSlots[1]);
    car.mkSlots[0] = null;
    car.mkSlots[1] = null;
    car.mkCooldown = 0.5;
    car.mkTurboTimer = Math.max(car.mkTurboTimer, outcome.turboSecs);
    if (outcome.shieldSecs > 0) car.mkShieldTimer = Math.max(car.mkShieldTimer, outcome.shieldSecs);
    if (outcome.juggernautSecs > 0) car.mkJuggernautTimer = Math.max(car.mkJuggernautTimer, outcome.juggernautSecs);
    if (outcome.thunderstormSecs > 0) car.mkThunderstormTimer = Math.max(car.mkThunderstormTimer, outcome.thunderstormSecs);
    car.ers = 100;

    if (outcome.shockwave) {
      for (let i = 0; i < this.cars.length; i++) {
        if (i === carIdx || this.cars[i].mkShieldTimer > 0 || this.cars[i].mkSpawnShieldTimer > 0) continue;
        if (Math.hypot(this.cars[i].x - car.x, this.cars[i].z - car.z) < 20) {
          this.cars[i].mkSlowTimer = Math.max(this.cars[i].mkSlowTimer, 2.8);
        }
      }
    }
    if (outcome.missiles > 0) {
      for (let m = 0; m < outcome.missiles; m++) {
        const ang = car.yaw + (m - 1) * 0.24;
        const mesh = new THREE.Mesh(
          new THREE.SphereGeometry(0.42, 8, 8),
          new THREE.MeshBasicMaterial({ color: 0xef4444 })
        );
        mesh.position.set(car.x, 0.9, car.z);
        this.engine.scene.add(mesh);
        this.mkHazards.push({
          kind: "aero_missile",
          mesh,
          ownerIdx: carIdx,
          targetIdx: (carIdx + 1) % this.cars.length,
          x: car.x,
          z: car.z,
          vx: Math.cos(ang) * 95,
          vz: -Math.sin(ang) * 95,
          life: 3.0,
        });
      }
    }
    this.chargeApexFever(car, 22);
    if (carIdx === this.playerIdx) {
      this.sound.playFusionCue();
      this.showMoment("MEGA FUSION!", `${outcome.name} — ${outcome.desc}`, true);
    }
  }

  private triggerPitRevive(carIdx: number, attackerIdx: number | null): void {
    const car = this.cars[carIdx];
    if (!car) return;
    if (car.mkLives > 1) {
      car.mkLives -= 1;
      car.frontWingDamage = 0;
      car.rearWingDamage = 0;
      car.suspensionDamage = 0;
      car.damageState.repairAll();
      car.tireWear = 100;
      car.tireWearCorners = { fl: 100, fr: 100, rl: 100, rr: 100 };
      car.tireTemp = 88;
      car.mkPitSurgeTimer = 3.0;
      car.mkSpawnShieldTimer = 5.0;
      car.mkTurboTimer = Math.max(car.mkTurboTimer, 3.0);
      car.ers = 100;
      car.mkSlots[0] = pickWeightedPowerupPlus(car.mkLives, this.cars.length, this.cars.length);

      const exitPt = this.track.pointAtProgress(this.track.pit.exitEnd);
      car.x = exitPt.x;
      car.z = exitPt.z;
      car.yaw = Math.atan2(-exitPt.tz, exitPt.tx);
      car.speed = 46;

      if (attackerIdx !== null && attackerIdx !== carIdx) {
        car.mkNemesisIdx = attackerIdx;
      }
      if (carIdx === this.playerIdx) {
        this.sound.playReviveSurgeCue();
        const tag = car.mkLives === 1 ? "LAST STAND ACTIVE! +25% toughness & High-Tier Lucky Blocks!" : `${car.mkLives} Lives left — Surge + Shield + Free Item!`;
        this.showMoment("PIT-LANE REVIVE", tag, true);
      }
    } else {
      car.mkLives = 0;
      car.suspensionDamage = 1.0;
      car.finished = true;
      car.speed = 0;
      if (carIdx === this.playerIdx) {
        this.announceRadio("0 Lives remaining — car retired (DNF).");
      }
    }
  }

  private updateMarioKart(dt: number): void {
    if (!this.engine) return;
    const order = sortStandings(this.cars);
    if (this.mkBountyToastTimer > 0) {
      this.mkBountyToastTimer = Math.max(0, this.mkBountyToastTimer - dt);
      if (this.mkBountyToastTimer === 0) this.mkBountyToast = "";
    }

    // Uniform Lucky Block instanced spin/bob animation (1 draw call)
    this.mkPlusWorld.updateLuckyBlockInstances(this.mkBoxes, this.raceTime);
    this.mkPlusWorld.update(dt, this.raceTime);

    // Trigger 1 dynamic Chaos Sector per lap (guaranteed Final Lap)
    const playerCar = this.cars[this.playerIdx];
    if (playerCar && playerCar.lap >= 1 && playerCar.lap !== this.mkPlusWorld.lastChaosLap && !this.mkPlusWorld.activeChaos) {
      const ev = this.mkPlusWorld.triggerChaosEvent(playerCar.lap, this.totalLaps, this.track);
      this.sound.playChaosBannerCue();
      this.showMoment("CHAOS SECTOR", `${ev.title} — ${ev.subtitle}`, true);
    }

    // Active Chaos Sector gameplay effects
    const chaos = this.mkPlusWorld.activeChaos;
    if (chaos && chaos.kind === "neon_hyper_zone") {
      for (const c of this.cars) {
        const sIdx = Math.min(2, Math.floor((((c.totalProgress % 1) + 1) % 1) * 3));
        if (sIdx === chaos.sectorIdx) {
          c.mkTurboTimer = Math.max(c.mkTurboTimer, 0.35);
          c.ers = Math.min(100, c.ers + dt * 45);
        }
      }
    } else if (chaos && chaos.kind === "golden_lucky_drop" && !chaos.goldenClaimed) {
      for (let cIdx = 0; cIdx < this.cars.length; cIdx++) {
        const c = this.cars[cIdx];
        if (Math.hypot(c.x - chaos.goldenX, c.z - chaos.goldenZ) < 4.5) {
          chaos.goldenClaimed = true;
          if (this.mkPlusWorld.goldenBoxMesh) this.mkPlusWorld.goldenBoxMesh.visible = false;
          if (c.mkLives < 3 && Math.random() < 0.45) {
            c.mkLives += 1;
            if (cIdx === this.playerIdx) this.showMoment("GOLDEN DROP!", "+1 SPARE LIFE!", true);
          } else {
            c.mkSlots[0] = "double_lucky";
            c.mkTurboTimer = Math.max(c.mkTurboTimer, 3.0);
            if (cIdx === this.playerIdx) this.showMoment("GOLDEN DROP!", "MEGA DOUBLE LUCKY + TURBO!", true);
          }
          if (cIdx === this.playerIdx) this.sound.playFusionCue();
          break;
        }
      }
    }

    // Holographic Split Gates (Crimson Speed vs Emerald Repair)
    for (const sg of this.mkPlusWorld.splitGates) {
      if (sg.cooldown > 0) continue;
      for (let cIdx = 0; cIdx < this.cars.length; cIdx++) {
        const c = this.cars[cIdx];
        if (Math.hypot(c.x - sg.xSpeed, c.z - sg.zSpeed) < 3.6) {
          c.mkTurboTimer = Math.max(c.mkTurboTimer, 2.2);
          c.tireTemp = Math.min(125, c.tireTemp + 14);
          sg.cooldown = 1.6;
          this.chargeApexFever(c, 18);
          if (cIdx === this.playerIdx) this.sound.playBoostBurst();
          break;
        }
        if (Math.hypot(c.x - sg.xRepair, c.z - sg.zRepair) < 3.6) {
          c.frontWingDamage = Math.max(0, c.frontWingDamage - 0.25);
          c.rearWingDamage = Math.max(0, c.rearWingDamage - 0.25);
          c.suspensionDamage = Math.max(0, c.suspensionDamage - 0.25);
          c.tireTemp = Math.max(76, c.tireTemp - 12);
          sg.cooldown = 1.6;
          if (cIdx === this.playerIdx) {
            this.sound.playShieldActivate();
            this.announceRadio("Emerald Gate — 25% damage repaired & tyres cooled!");
          }
          break;
        }
      }
    }

    // 3-Life Pit-Lane Revive check (100% terminal damage triggers Revive until 0 lives)
    for (let cIdx = 0; cIdx < this.cars.length; cIdx++) {
      const c = this.cars[cIdx];
      if (!c.pitting && !c.finished && c.mkLives > 0 && c.suspensionDamage >= 0.99) {
        this.triggerPitRevive(cIdx, c.mkNemesisIdx);
      }
    }

    // Nemesis Bounty claimed when overtaking the player's marked rival
    if (playerCar && playerCar.mkNemesisIdx !== null) {
      const nemIdx = playerCar.mkNemesisIdx;
      if (order.indexOf(this.playerIdx) < order.indexOf(nemIdx)) {
        playerCar.mkNemesisIdx = null;
        playerCar.ers = 100;
        if (playerCar.mkSlots[0] === null) {
          playerCar.mkSlots[0] = pickWeightedPowerupPlus(1, 1, this.cars.length);
        } else if (playerCar.mkSlots[1] === null) {
          playerCar.mkSlots[1] = pickWeightedPowerupPlus(1, 1, this.cars.length);
        }
        this.mkBountyToast = "BOUNTY CLAIMED! +100% ERS & HIGH-TIER DROP!";
        this.mkBountyToastTimer = 3.5;
        this.sound.playBountyClaimedCue();
        this.chargeApexFever(playerCar, 35);
      }
    }

    // Uniform Lucky Block pickups (tiered by 3-Life Comeback system)
    for (const box of this.mkBoxes) {
      if (box.respawn > 0) {
        box.respawn = Math.max(0, box.respawn - dt);
        continue;
      }

      for (let cIdx = 0; cIdx < this.cars.length; cIdx++) {
        const car = this.cars[cIdx];
        if (Math.hypot(car.x - box.x, car.z - box.z) < 3.6) {
          box.respawn = 4.5;
          const pos1 = order.indexOf(cIdx) + 1;
          const rolled = pickWeightedPowerupPlus(car.mkLives, pos1, this.cars.length);
          if (car.mkSlots[0] === null) {
            car.mkSlots[0] = rolled;
          } else if (car.mkSlots[1] === null) {
            car.mkSlots[1] = rolled;
          }
          if (cIdx === this.playerIdx) {
            this.sound.playPowerupPickup();
            this.spawnSparks(box.x, box.z, 0.7, this.engine);
          }
          break;
        }
      }
    }

    for (const pad of this.mkBoostPads) {
      for (let cIdx = 0; cIdx < this.cars.length; cIdx++) {
        const car = this.cars[cIdx];
        if (Math.hypot(car.x - pad.x, car.z - pad.z) < 4.8) {
          if (car.mkTurboTimer < 0.5 && cIdx === this.playerIdx) {
            this.sound.playBoostBurst();
          }
          car.mkTurboTimer = Math.max(car.mkTurboTimer, car.mkLives === 1 ? 1.85 : 1.4);
          this.chargeApexFever(car, 14);
        }
      }
    }

    // AI cars activate their held power-ups strategically
    for (let i = 0; i < this.cars.length; i++) {
      if (i !== this.playerIdx && this.cars[i].mkSlots[0] !== null && Math.random() < dt * 0.5) {
        this.useMarioKartItem(i);
      }
    }

    for (let i = this.mkHazards.length - 1; i >= 0; i--) {
      const h = this.mkHazards[i];
      h.life -= dt;
      if (h.kind === "shockwave") {
        const s = 1 + (0.45 - h.life) * 24;
        h.mesh.scale.set(s, s, 1);
        if (h.life <= 0) {
          this.engine.scene.remove(h.mesh);
          h.mesh.geometry.dispose();
          this.mkHazards.splice(i, 1);
        }
        continue;
      }

      if (h.kind === "aero_missile") {
        const target = this.cars[h.targetIdx];
        if (target) {
          const dx = target.x - h.x;
          const dz = target.z - h.z;
          const dist = Math.max(Math.hypot(dx, dz), 0.1);
          const spd = Math.hypot(h.vx, h.vz);
          const desiredVx = (dx / dist) * spd;
          const desiredVz = (dz / dist) * spd;
          h.vx += (desiredVx - h.vx) * Math.min(4.5 * dt, 1);
          h.vz += (desiredVz - h.vz) * Math.min(4.5 * dt, 1);
        }
        h.x += h.vx * dt;
        h.z += h.vz * dt;
        h.mesh.position.set(h.x, 0.9, h.z);
        h.mesh.rotation.y = Math.atan2(h.vx, h.vz);
      }

      let hit = false;
      for (let cIdx = 0; cIdx < this.cars.length; cIdx++) {
        if (cIdx === h.ownerIdx && h.life > (h.kind === "tyre_bomb" ? 24.5 : 5.9)) continue;
        const car = this.cars[cIdx];
        if (car.mkGhostTimer > 0) continue;
        if (Math.hypot(car.x - h.x, car.z - h.z) < 3.2) {
          if (car.mkShieldTimer > 0) {
            car.mkShieldTimer = 0; // Shield absorbs the hit
            if (cIdx === this.playerIdx) this.sound.playShieldActivate();
          } else if (car.mkStarTimer <= 0) {
            car.mkSpinTimer = 1.1;
            this.spawnSparks(car.x, car.z, 1.0, this.engine);
            if (cIdx === this.playerIdx) this.sound.playImpact(1.0);
          }
          hit = true;
          break;
        }
      }
      if (hit || h.life <= 0) {
        this.engine.scene.remove(h.mesh);
        h.mesh.geometry.dispose();
        this.mkHazards.splice(i, 1);
      }
    }
  }

  private spawnLiquidPool(
    kind: "oil" | "water" | "goo" | "ice" | "foam" | "tar",
    x: number,
    z: number,
    targetRadius: number,
    life: number
  ): void {
    if (!this.engine) return;
    const colors: Record<typeof kind, number> = {
      oil: 0x0f172a,
      water: 0x0ea5e9,
      goo: 0x84cc16,
      ice: 0x67e8f9,
      foam: 0xf8fafc,
      tar: 0x18181b,
    };
    const mat = new THREE.MeshStandardMaterial({
      color: colors[kind],
      roughness: kind === "oil" || kind === "water" || kind === "ice" ? 0.08 : 0.75,
      metalness: kind === "oil" || kind === "ice" ? 0.65 : 0.1,
      transparent: true,
      opacity: kind === "water" ? 0.65 : 0.88,
    });
    const mesh = new THREE.Mesh(new THREE.CircleGeometry(1, 20), mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(x, 0.055, z);
    mesh.scale.set(0.4, 0.4, 1);
    this.engine.scene.add(mesh);
    this.mkLiquids.push({
      kind,
      mesh,
      x,
      z,
      radius: 0.4,
      targetRadius,
      life,
    });
  }

  private updateLiquidsAndSpray(dt: number, engine: Engine3D): void {
    for (const car of this.cars) {
      car.onPuddle = false;
    }

    for (let i = this.mkLiquids.length - 1; i >= 0; i--) {
      const l = this.mkLiquids[i];
      l.life -= dt;
      if (l.radius < l.targetRadius) {
        l.radius = Math.min(l.targetRadius, l.radius + dt * 14);
        l.mesh.scale.set(l.radius, l.radius, 1);
      }

      for (const car of this.cars) {
        if (car.pitting || car.mkGhostTimer > 0) continue;
        if (Math.hypot(car.x - l.x, car.z - l.z) <= l.radius + 0.8) {
          if (l.kind === "water") {
            car.onPuddle = true;
          } else if (car.mkStarTimer <= 0 && car.mkShieldTimer <= 0) {
            if (l.kind === "oil" || l.kind === "foam") {
              if (car.mkSpinTimer <= 0 && Math.abs(car.speed) > 25) {
                car.mkSpinTimer = 0.75;
              }
            } else if (l.kind === "goo") {
              car.liqGooTimer = Math.max(car.liqGooTimer, 2.2);
            } else if (l.kind === "ice") {
              car.liqIceTimer = Math.max(car.liqIceTimer, 2.0);
            } else if (l.kind === "tar") {
              car.liqTarTimer = Math.max(car.liqTarTimer, 2.4);
            }
          }
        }
      }

      if (l.life <= 0) {
        engine.scene.remove(l.mesh);
        l.mesh.geometry.dispose();
        this.mkLiquids.splice(i, 1);
      }
    }

    // Emit 3D water spray particles behind cars on wet tracks or puddles
    for (const car of this.cars) {
      if (!car.pitting && this.track.onStandingWater(car.x, car.z)) car.onPuddle = true;
      const sw = car.surfaceWeather;
      const spray = car.onPuddle ? 0.7 : sw ? sprayDensity(this.wx?.condition.rain ?? 0, sw.wetness, sw.standing) : 0;
      if (Math.abs(car.speed) > 22 && Math.random() < spray * 0.8) {
        const fx = Math.cos(car.yaw);
        const fz = -Math.sin(car.yaw);
        const mesh = new THREE.Mesh(this.sparkGeo, this.sprayMat);
        mesh.position.set(
          car.x - fx * 2.4 + (Math.random() - 0.5) * 1.2,
          0.3,
          car.z - fz * 2.4 + (Math.random() - 0.5) * 1.2
        );
        engine.scene.add(mesh);
        this.sparks.push({
          mesh,
          vx: -fx * 6 + (Math.random() - 0.5) * 4,
          vy: 2.2 + Math.random() * 2.5,
          vz: -fz * 6 + (Math.random() - 0.5) * 4,
          life: 0.25 + Math.random() * 0.15,
        });
      }
    }
  }

  private updateWeatherAndRain(dt: number, engine: Engine3D): void {
    if (this.inMenu() || !this.cars.length) {
      if (this.rainPoints) this.rainPoints.visible = false;
      return;
    }
    this.stepWeather(dt);
    const c = this.wxNow().condition;
    // Spray and rain close in the view.
    const fog = engine.scene.fog as THREE.Fog | null;
    if (fog && "far" in fog) {
      let base = this.fogBase.get(fog);
      if (!base) this.fogBase.set(fog, (base = { near: fog.near, far: fog.far }));
      const murk = sprayDensity(c.rain, c.lineWetness, c.standingWater);
      fog.near = base.near * (1 - 0.65 * murk);
      fog.far = base.far * (1 - 0.6 * murk);
    }
    if (!this.rainPoints) return;
    const raining = c.rain > 0.02;
    this.rainPoints.visible = raining;
    if (!raining) return;
    (this.rainPoints.material as THREE.PointsMaterial).opacity = 0.15 + 0.6 * c.rain;
    this.rainPoints.position.set(engine.camera.position.x, 0, engine.camera.position.z);
    const pos = this.rainPoints.geometry.getAttribute("position") as THREE.BufferAttribute;
    const fallSpeed = 24 + 26 * c.rain;
    for (let i = 0; i < pos.count; i++) {
      let y = pos.getY(i) - fallSpeed * dt;
      if (y < 0) y = 42;
      pos.setY(i, y);
    }
    pos.needsUpdate = true;
  }

  private updateOverlays(): void {
    if (!this.inMenu()) this.leftMenu = true;
    else if (this.leftMenu && this.phase.kind === "title") {
      this.leftMenu = false;
      this.loadPrefs();
    }
    this.overlayTitle.classList.toggle(
      "hidden",
      this.phase.kind !== "title" ||
        this.leaderboardsOpen ||
        this.multiplayerOpen ||
        this.mpRoomPageOpen ||
        this.profilesOpen
    );
    this.overlayLeaderboards.classList.toggle("hidden", !this.leaderboardsOpen);
    this.overlayMultiplayer.classList.toggle("hidden", !this.multiplayerOpen);
    document.getElementById("overlay-mp-room")?.classList.toggle("hidden", !this.mpRoomPageOpen);
    this.overlayProfiles.classList.toggle("hidden", !this.profilesOpen);
    this.overlayPause.classList.toggle("hidden", !this.paused);
    document.body.classList.toggle("react-pause-active", this.paused);
    if (this.paused) {
      (this as unknown as { _syncPauseMpBox?: () => void })._syncPauseMpBox?.();
    }
    this.overlayCareer.classList.toggle("hidden", this.phase.kind !== "career_hq");
    document.body.classList.toggle("react-career-active", this.phase.kind === "career_hq");
    useCareerStore.getState().syncCareer({ open: this.phase.kind === "career_hq" });
    this.syncRaceSetupToStore();
    const hudActive =
      !this.paused &&
      (this.phase.kind === "active" ||
        this.phase.kind === "formation" ||
        this.phase.kind === "countdown");
    document.body.classList.toggle("react-hud-active", hudActive);
    document.body.classList.toggle("react-finish-active", this.phase.kind === "finished");
    useTelemetryStore.getState().syncTelemetry({
      active: hudActive,
      phaseKind: this.phase.kind,
      graphicsQuality: this.engine?.graphicsQuality ?? "high",
      pauseState: {
        open: this.paused,
        cameraMode: this.cameraRig.getMode(),
        fov: Math.round(this.engine?.camera.fov ?? 62),
        muted: this.sound.muted,
        radioVoice: this.radioVoice.enabled,
        racingLine: this.racingLineVisible,
        isMultiplayer: Boolean(this.mpActiveRoom),
        roomCode: this.mpActiveRoom?.code ?? "",
        f1EngineSound: this.sound.f1EngineMode,
        vehicleQuality: getVehicleQuality(),
        showKeyHints: this.showKeyHints,
      },
      finishState: {
        ...useTelemetryStore.getState().finishState,
        open: this.phase.kind === "finished",
      },
    });
    document.body.classList.toggle("menu-open", this.phase.kind === "title");
    document.body.classList.toggle("garage-open", this.phase.kind === "garage");
    this.overlayCreator.classList.toggle("hidden", this.phase.kind !== "creator");
    this.overlayGarage.classList.toggle("hidden", this.phase.kind !== "garage");
    this.overlayGridBriefing.classList.toggle("hidden", this.phase.kind !== "grid_briefing");
    document.body.classList.toggle("tv-briefing-active", this.phase.kind === "grid_briefing");
    this.overlayLights.classList.toggle("hidden", this.phase.kind !== "countdown");
    this.overlayFinish.classList.toggle("hidden", this.phase.kind !== "finished");
    if (this.phase.kind !== "active" || this.paused) {
      this.overlayPit.classList.add("hidden");
      this.mudSplashOverlay.classList.add("hidden");
    }

    const meta = this.currentMeta();
    const isMp = Boolean(this.mpActiveRoom);
    this.elTimeSpeed?.classList.toggle("hidden", !meta.isTimed || isMp);
    document.querySelector<HTMLElement>(".ck-speed-group")?.classList.toggle("hidden", isMp);
    const showMobileControls =
      !this.paused &&
      (this.phase.kind === "active" ||
        this.phase.kind === "formation" ||
        this.phase.kind === "countdown");
    document.body.classList.toggle("racing-mobile-active", showMobileControls);
    this.elSkipHint.classList.toggle(
      "hidden",
      !(this.phase.kind === "active" && meta.isTimed)
    );

    if (this.phase.kind === "countdown") {
      const rem = this.phase.remaining;
      const lit = rem > 2.4 ? 1 : rem > 1.8 ? 2 : rem > 1.2 ? 3 : rem > 0.6 ? 4 : 5;
      this.lightEls.forEach((el, idx) => {
        el.classList.toggle("on", idx < lit);
      });
    }
  }

  private populateFinishTable(): void {
    const session = this.currentSession();
    const meta = this.currentMeta();
    const hasNext = this.sessionIdx + 1 < this.weekendQueue.length;
    const nextMeta = hasNext ? SESSION_META[this.weekendQueue[this.sessionIdx + 1]] : null;

    this.finishTitle.textContent = meta.isTimed
      ? `${meta.label.toUpperCase()} CLASSIFICATION`
      : `${meta.label.toUpperCase()} — CHECKERED FLAG!`;
    const penaltyNote = this.missedMandatoryPit ? " • NO MANDATORY PIT (+20s PENALTY)" : "";
    this.finishSubtitle.textContent =
      session === "sprint_quali"
        ? `Sprint Qualifying (${this.qualiDurationMins}m) — Sets the starting grid for Sprint Race`
        : session === "quali_q1"
          ? "Q1 (18m) • Top 16 advance to Q2 • 6 slowest eliminated"
          : session === "quali_q2"
            ? "Q2 (15m) • Top 10 advance to Q3 • 6 slowest eliminated"
            : session === "quali_q3"
              ? "Q3 (13m) • Final shootout sets Top 10 & Pole Position"
              : session === "quali"
                ? "Sets the starting grid for Grand Prix Race"
                : !hasNext
            ? this.gameMode === "team_career"
              ? this.displayRoundIdx() + 1 < this.getActiveCalendar().length
                ? `Round ${this.displayRoundIdx() + 1} Complete! Prize: +$${this.lastPrizeEarned.toFixed(1)}M${penaltyNote}`
                : `SEASON FINALE COMPLETE! Prize: +$${this.lastPrizeEarned.toFixed(1)}M${penaltyNote}`
              : this.gameMode === "driver_only"
                ? `Driver Round ${this.displayRoundIdx() + 1}/${this.getActiveCalendar().length} Complete!${penaltyNote}`
                : this.gameMode === "simple_race"
                  ? `Simple Race Complete! +${this.lastCoinsEarned} 🪙 Coins Earned (Total: ${this.racingCoins} 🪙)`
                  : `Weekend Complete!${penaltyNote}`
            : `Session ${this.sessionIdx + 1} of ${this.weekendQueue.length}${penaltyNote}`;

    this.finishColTime.textContent = meta.isTimed ? "STATUS" : "TIME";
    const calLen = this.getActiveCalendar().length;
    const isMpGuestFinish = Boolean(this.mpActiveRoom && !this.mpIsHost);
    (this.btnNextSession as HTMLButtonElement).disabled = isMpGuestFinish;
    const btnRestart = document.getElementById("btn-restart") as HTMLButtonElement | null;
    if (btnRestart) btnRestart.disabled = isMpGuestFinish || this.careerRoundCommitted;
    const btnMenu = document.getElementById("btn-menu") as HTMLButtonElement | null;
    if (btnMenu) btnMenu.disabled = isMpGuestFinish;
    this.btnNextSession.textContent = isMpGuestFinish
      ? "Waiting for Host..."
      : nextMeta
        ? `Next: ${nextMeta.label} (Enter)`
        : this.gameMode === "team_career"
          ? this.displayRoundIdx() + 1 < calLen
            ? `Career HQ: Round ${this.displayRoundIdx() + 2} (Enter)`
            : "New Season (Enter)"
          : this.gameMode === "driver_only"
            ? this.displayRoundIdx() + 1 < calLen
              ? `Next Round ${this.displayRoundIdx() + 2} (Enter)`
              : "New Driver Season (Enter)"
            : this.gameMode === "simple_race" && this.racingSeriesEnabled && calLen > 1
              ? this.displayRoundIdx() + 1 < calLen
                ? `Next Series Track ${this.displayRoundIdx() + 2}/${calLen} (Enter)`
                : "Restart Series (Enter)"
              : "New Weekend (Enter)";

    if (!hasNext && this.isCareerMode() && !this.mpActiveRoom && !this.isCareerWeekend()) {
      this.btnNextSession.textContent = "Main Menu (Enter)";
    }

    const order = meta.isTimed
      ? sortQualifyingStandings(this.cars)
      : sortStandings(this.cars);

    this.finishRows.innerHTML = order
      .map((idx, pos) => {
        const c = this.cars[idx];
        const cls = c.isPlayer ? ' class="player-row"' : "";
        const timeStr = meta.isTimed
          ? session === "quali_q1"
            ? pos < 16
              ? "ADVANCES TO Q2"
              : "ELIMINATED"
            : session === "quali_q2"
              ? pos < 10
                ? "ADVANCES TO Q3"
                : "ELIMINATED"
              : session === "quali_q3"
                ? pos === 0
                  ? "POLE POSITION"
                  : "Q3 GRID"
                : c.bestLap !== null
                  ? "TIMED"
                  : "NO TIME"
          : c.finishTime !== null
            ? formatTime(c.finishTime)
            : "RACING";
        const bestStr = c.bestLap !== null ? formatTime(c.bestLap) : "--:--.--";
        const pts = this.weekendPoints.get(c.team.id) ?? 0;
        return `<tr${cls}><td>P${pos + 1}</td><td>${c.name}</td><td>${c.team.teamName}</td><td>${timeStr}</td><td>${bestStr}</td><td>${pts}</td></tr>`;
      })
      .join("");
    useTelemetryStore.getState().syncTelemetry({
      finishState: {
        open: this.phase.kind === "finished",
        title: this.finishTitle.textContent ?? "CHECKERED FLAG",
        subtitle: this.finishSubtitle.textContent ?? "",
        nextLabel: this.btnNextSession.textContent ?? "Continue (Enter)",
        canRestart: !(isMpGuestFinish || this.careerRoundCommitted),
        isMpGuest: isMpGuestFinish,
        xpEarned: this.progression.data.xp,
        repEarned: this.progression.data.reputation,
        prizeEarned: this.lastPrizeEarned,
        sponsorNotes: [...this.careerDuo.notes],
        rows: order.map((idx, pos) => {
          const c = this.cars[idx];
          const timeStr = meta.isTimed
            ? session === "quali_q1"
              ? pos < 16 ? "Q2" : "OUT"
              : session === "quali_q2"
                ? pos < 10 ? "Q3" : "OUT"
                : session === "quali_q3"
                  ? pos === 0 ? "POLE" : `P${pos + 1}`
                  : c.bestLap !== null ? "TIMED" : "NO TIME"
            : c.finishTime !== null ? formatTime(c.finishTime) : "RACING";
          return {
            pos: pos + 1,
            driver: c.name,
            team: c.team.teamName,
            teamColor: `#${c.team.primaryHex.toString(16).padStart(6, "0")}`,
            timeStr,
            bestLap: c.bestLap !== null ? formatTime(c.bestLap) : "--:--.--",
            stops: c.pitStopsCompleted,
            pts: this.weekendPoints.get(c.team.id) ?? 0,
            isPlayer: c.isPlayer,
          };
        }),
      },
    });
  }

  private buildRadarCache(): void {
    const samples = 84;
    const pts: Array<{ x: number; z: number; drs: boolean }> = [];
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (let i = 0; i < samples; i++) {
      const p = i / samples;
      const pt = this.track.pointAtProgress(p);
      const q = this.track.query(pt.x, pt.z, pt.y);
      pts.push({ x: pt.x, z: pt.z, drs: q.isDrsZone });
      if (pt.x < minX) minX = pt.x;
      if (pt.x > maxX) maxX = pt.x;
      if (pt.z < minZ) minZ = pt.z;
      if (pt.z > maxZ) maxZ = pt.z;
    }
    const padX = Math.max(20, (maxX - minX) * 0.1);
    const padZ = Math.max(20, (maxZ - minZ) * 0.1);
    minX -= padX; maxX += padX; minZ -= padZ; maxZ += padZ;
    this.radarBounds = { minX, maxX, minZ, maxZ };
    const span = Math.max(maxX - minX, maxZ - minZ, 1);
    const offX = (span - (maxX - minX)) * 0.5;
    const offZ = (span - (maxZ - minZ)) * 0.5;
    this.radarPointsCache = pts.map((p) => [(p.x - minX + offX) / span, (p.z - minZ + offZ) / span]);
    this.radarDrsCache = pts.filter((p) => p.drs).map((p) => [(p.x - minX + offX) / span, (p.z - minZ + offZ) / span]);
  }
  private updateHud(): void {
    const p = this.cars[this.playerIdx];
    if (!p) return;
    document.body.classList.toggle("no-ers-class", !p.hasErs());
    const meta = this.currentMeta();
    const order = meta.isTimed
      ? sortQualifyingStandings(this.cars)
      : sortStandings(this.cars);
    const pos = order.indexOf(this.playerIdx) + 1;

    this.elSession.textContent = meta.badge;
    const showRound =
      this.gameMode === "team_career" ||
      this.gameMode === "driver_only" ||
      (this.gameMode === "simple_race" && this.racingSeriesEnabled);
    this.elCareerBadge.classList.toggle("hidden", !showRound);
    if (showRound) {
      const calLen = this.getActiveCalendar().length;
      this.elCareerBadge.textContent =
        this.gameMode === "team_career"
          ? `RND ${this.displayRoundIdx() + 1}/${calLen} • $${this.careerBudget.toFixed(1)}M`
          : this.gameMode === "driver_only"
            ? `RND ${this.displayRoundIdx() + 1}/${calLen} (DRIVER)`
            : `SERIES ${this.displayRoundIdx() + 1}/${calLen}`;
    }
    this.elWeatherBadge.textContent = this.weather.toUpperCase();
    this.elWeatherBadge.className = `pill ${this.weather === "wet" ? "session" : this.weather === "damp" ? "slipstream" : "muted"}`;
    this.elTrackName.textContent = this.track.spec.name;
    this.elCarName.textContent = `${p.team.carCode} #${carNo(p.team)}`;
    this.elPos.textContent = `P${pos}/${this.cars.length}`;

    const nowMs = typeof performance !== "undefined" ? performance.now() : Date.now();
    const gfxQ = this.engine?.graphicsQuality ?? "high";
    const throttleMs = gfxQ === "low" ? 85 : gfxQ === "medium" ? 60 : 50;
    if (nowMs - this.lastTelemetrySyncMs >= throttleMs) {
      const dtSec = Math.min(0.25, Math.max(0.01, (nowMs - this.lastTelemetrySyncMs) / 1000));
      this.lastTelemetrySyncMs = nowMs;
      const curFps = Math.round(this.engine?.currentFps ?? 60);
      if (gfxQ !== "low" && curFps < 35 && this.phase.kind === "active" && !this.paused) {
        this.lowFpsAccumSecs += dtSec;
      } else {
        this.lowFpsAccumSecs = Math.max(0, this.lowFpsAccumSecs - dtSec * 0.5);
      }
      const storeNow = useTelemetryStore.getState();
      const showLowFpsPrompt =
        !storeNow.lowFpsDismissed && gfxQ !== "low" && this.lowFpsAccumSecs >= 5.0;

      const teamColor = `#${p.team.primaryHex.toString(16).padStart(6, "0")}`;
      const leaderProg = this.cars[order[0]]?.totalProgress ?? p.totalProgress;
      const activeHud =
        !this.paused &&
        (this.phase.kind === "active" ||
          this.phase.kind === "formation" ||
          this.phase.kind === "countdown");
      const isTerminalDmg = (c: Car) =>
        Math.round(((c.frontWingDamage + c.rearWingDamage + c.suspensionDamage) / 3) * 100) >= 100 ||
        c.suspensionDamage >= 0.995;
      const playerRetired = isTerminalDmg(p);
      const mateCar = this.cars.find((c, i) => i !== this.playerIdx && c.team.id === p.team.id && !isTerminalDmg(c)) ?? null;
      const takeoverMate = playerRetired && mateCar && !mateCar.finished ? mateCar : null;
      const matePos = takeoverMate ? order.indexOf(this.cars.indexOf(takeoverMate)) + 1 : 0;
      const mateGapS = takeoverMate ? Math.max(0, ((leaderProg - takeoverMate.totalProgress) * this.track.totalLen) / 55) : 0;
      const pQ = this.track.query(p.x, p.z, p.trackY);

      // Fastest lap lookup
      let fastestIdx = -1;
      let fastestTime = Infinity;
      this.cars.forEach((c, idx) => {
        if (c.bestLap !== null && c.bestLap < fastestTime) {
          fastestTime = c.bestLap;
          fastestIdx = idx;
        }
      });

      // Flag / VSC / SC / Red Flag banner (live positive/negative VSC delta from RaceControlManager)
      const rcNotif = this.raceControlManager.getNotification();
      const flagBanner =
        this.redFlagTimer > 0
          ? {
              kind: "red" as const,
              label: "RED FLAG — SESSION SUSPENDED",
              deltaText: `${Math.ceil(this.redFlagTimer)}s`,
            }
          : this.safetyCar.active
            ? {
                kind: "sc" as const,
                label: this.safetyCar.inThisLap
                  ? `${this.safetyCar.label} — IN THIS LAP`
                  : this.raceControlManager.safetyCar.playerInQueue
                    ? `${this.safetyCar.label} — HOLD QUEUE`
                    : `${this.safetyCar.label}`,
                deltaText:
                  this.phase.kind === "formation"
                    ? "FORMATION LAP"
                    : this.safetyCar.timer >= 60
                      ? `${Math.min(2, Math.max(1, Math.ceil(this.safetyCar.timer / 30)))} LAPS`
                      : `${Math.min(45, Math.max(1, Math.ceil(this.safetyCar.timer)))}s`,
              }
            : this.vscTimer > 0 || this.raceControlManager.vsc.active
              ? {
                  kind: "vsc" as const,
                  label: rcNotif.title,
                  deltaText: rcNotif.deltaText ?? `${Math.ceil(this.vscTimer)}s`,
                  vscDeltaSecs: this.raceControlManager.vsc.playerDeltaSecs,
                  vscRecoveryTimer: rcNotif.vscRecoveryTimer ?? null,
                  vscGraceActive: this.raceControlManager.vsc.phase === "VSC_DEPLOYING",
                }
              : this.raceControlManager.yellows.anyDoubleYellow()
                ? { kind: "yellow" as const, label: "DOUBLE WAVED YELLOW — PREPARE TO STOP" }
                : this.raceControlManager.yellows.anyYellow() || this.elFlag.textContent?.includes("YELLOW")
                  ? { kind: "yellow" as const, label: "YELLOW FLAG — CAUTION" }
                  : { kind: "none" as const, label: "GREEN" };

      const activePenaltyBadges = this.raceControlManager.penalties.getFormattedBadges(this.playerIdx);
      const pitPenCountdown =
        p.pitSession && p.pitSession.phase === "penalty_hold"
          ? p.pitSession.stopAndGo
            ? `10s STOP-AND-GO: ${p.pitSession.penaltyRemaining.toFixed(1)}s`
            : `SERVING PENALTY: ${p.pitSession.penaltyRemaining.toFixed(1)}s`
          : null;

      const dmgPct = Math.round(((p.frontWingDamage + p.rearWingDamage + p.suspensionDamage) / 3) * 100);
      const { minX, maxX, minZ, maxZ } = this.radarBounds;
      const span = Math.max(maxX - minX, maxZ - minZ, 1);
      const offX = (span - (maxX - minX)) * 0.5;
      const offZ = (span - (maxZ - minZ)) * 0.5;

      const tp = p.damageState.tyrePunctures;
      const tyrePunctures: [typeof tp.FL, typeof tp.FR, typeof tp.RL, typeof tp.RR] = [
        tp.FL,
        tp.FR,
        tp.RL,
        tp.RR,
      ];
      if (p.justPuncturedCorner) {
        const pCorner = p.justPuncturedCorner;
        p.justPuncturedCorner = null;
        const cName =
          pCorner === "FL"
            ? "Front-Left"
            : pCorner === "FR"
              ? "Front-Right"
              : pCorner === "RL"
                ? "Rear-Left"
                : "Rear-Right";
        this.announceRadio(`${cName} puncture! Box this lap!`);
      }
      const cornerWear: [number, number, number, number] = [
        tp.FL !== "intact" ? 0 : Math.round(p.tireWearCorners.fl),
        tp.FR !== "intact" ? 0 : Math.round(p.tireWearCorners.fr),
        tp.RL !== "intact" ? 0 : Math.round(p.tireWearCorners.rl),
        tp.RR !== "intact" ? 0 : Math.round(p.tireWearCorners.rr),
      ];
      const cornerTemps: [number, number, number, number] = [
        Math.round(p.tireTemps.fl),
        Math.round(p.tireTemps.fr),
        Math.round(p.tireTemps.rl),
        Math.round(p.tireTemps.rr),
      ];
      const wxSnap = this.wx?.snapshot();
      const wxNow = this.wx;
      const wxFc = wxNow ? wxNow.forecast() : [];
      const wxWetPct = Math.round(wxSnap?.wetnessPct ?? 0);
      const wxSurface: "DRY" | "DAMP" | "WET" | "DRYING" =
        this.weather === "wet"
          ? "WET"
          : (wxNow && wxNow.condition.rain < 0.05 && wxNow.condition.wetness > 0.15)
            ? "DRYING"
            : this.weather === "damp"
              ? "DAMP"
              : "DRY";
      const optimalTyreTag: "SLICK" | "INTER" | "WET" =
        wxSurface === "WET" ? "WET" : wxSurface === "DAMP" || wxSurface === "DRYING" ? "INTER" : "SLICK";
      const wxIconFor = (pct: number, wet: boolean, heavy: boolean) =>
        heavy && pct >= 40 ? "⛈️" : pct >= 35 || (wet && pct >= 20) ? "🌧️" : pct >= 15 || wet ? "⛅" : "☀️";
      const wxWindows = [
        { label: "NOW", min: 0 },
        { label: "+5m", min: 5 },
        { label: "+10m", min: 10 },
      ].map((w, idx) => {
        let pct = idx === 0 && wxNow ? Math.round(wxNow.condition.rain * 100) : 0;
        let heavy = idx === 0 && Boolean(wxNow && wxNow.condition.rain > 0.55);
        for (const f of wxFc) {
          if (w.min >= f.inMins - 3 && w.min <= f.endsInMins + 2) {
            pct = Math.max(pct, Math.round(f.probability * 100));
            if (f.heavy) heavy = true;
          }
        }
        if (idx === 0 && pct === 0) {
          pct = wxSurface === "WET" ? 90 : wxSurface === "DAMP" ? 45 : 0;
        }
        return { label: w.label, icon: wxIconFor(pct, idx === 0 && wxSurface !== "DRY", heavy), rainPct: pct };
      });
      const effLapsForFuel = Math.max(1, this.totalLaps >= 100 ? 20 : this.totalLaps);
      const remLaps = Math.max(0.2, effLapsForFuel - p.totalProgress);
      const fuelDeltaLaps = Number(((p.fuel / 100) * effLapsForFuel - remLaps).toFixed(1));
      const mateOrder = mateCar?.teamOrder
        ? mateCar.teamOrder === "push"
          ? "PUSHING"
          : "MANAGING"
        : mateCar?.pitRequested
          ? "BOXING"
          : mateCar && mateCar.yieldSecs > 0
            ? "SWAPPING"
            : "NORMAL";
      const tyreSetsRemaining: Record<string, number> = {
        soft: Math.max(0, 3 - Math.floor(p.pitStopsCompleted * 0.5)),
        medium: Math.max(0, 2 - Math.floor((p.pitStopsCompleted + 1) * 0.3)),
        hard: 2,
        inter: 4,
        wet: 3,
      };

      const pSlot1 = p.mkSlots[0] ? POWERUP_CATALOG[p.mkSlots[0]] : null;
      const pSlot2 = p.mkSlots[1] ? POWERUP_CATALOG[p.mkSlots[1]] : null;
      const canFuseNow = Boolean(this.isMarioModeActive() && pSlot1 && pSlot2);
      const bountyTargetCar = p.mkNemesisIdx !== null ? this.cars[p.mkNemesisIdx] : null;
      const chaosEv = this.mkPlusWorld.activeChaos;

      storeNow.syncTelemetry({
        active: activeHud,
        phaseKind: this.phase.kind,
        teamAccent: teamColor,
        graphicsQuality: gfxQ,
        perfStats: this.engine ? this.engine.getPerfStats() : storeNow.perfStats,
        f1RegYear: getF1RegYear(),
        vehicleClass: this.vehicleClass,
        rulebookId: this.activeRulebook.id,
        rulebookLabel: this.activeRulebook.badgeShort,
        engineerRole: this.activeRulebook.hud.engineerRole,
        fcyLimiterActive: this.fcyLimiterActive,
        slowZoneSector: this.activeSlowZoneSector,
        overtimeLabel: this.overtimeActive
          ? `OVERTIME ${this.overtimeAttempts}/${this.activeRulebook.caution.maxOvertimeAttempts}`
          : null,
        paceNoteText: this.lastPaceNote,
        spotterCall: this.lastSpotterCall,
        virtualEnergyPct: p.virtualEnergy,
        fps: curFps,
        lowFpsPrompt: showLowFpsPrompt,
        mfdTab: this.cockpitTab as MfdTab,
        mkPlus: {
          active: this.isMarioModeActive(),
          lives: p.mkLives,
          maxLives: 3,
          lastStand: p.mkLives === 1,
          spawnShieldSecs: p.mkSpawnShieldTimer,
          pitSurgeSecs: p.mkPitSurgeTimer,
          slot1: pSlot1
            ? { id: pSlot1.id, name: pSlot1.name, short: pSlot1.short, icon: pSlot1.icon, color: pSlot1.cssColor }
            : null,
          slot2: pSlot2
            ? { id: pSlot2.id, name: pSlot2.name, short: pSlot2.short, icon: pSlot2.icon, color: pSlot2.cssColor }
            : null,
          canFuse: canFuseNow,
          fusionName: canFuseNow && pSlot1 && pSlot2 ? resolvePlusFusion(p.mkSlots[0]!, p.mkSlots[1]!).name : null,
          feverPct: p.mkFeverPct,
          feverActive: p.mkFeverTimer > 0,
          chaosBanner: chaosEv
            ? { title: chaosEv.title, subtitle: chaosEv.subtitle, color: chaosEv.color, remaining: chaosEv.remaining }
            : null,
          bountyTargetCode: bountyTargetCar ? bountyTargetCar.team.driverName.slice(0, 3).toUpperCase() : null,
          bountyToast: this.mkBountyToastTimer > 0 ? this.mkBountyToast : null,
        },
        speedKmh: p.displayKmh(),
        gear: p.gear(),
        rpmRatio: p.rpmRatio(),
        throttlePct: p.throttlePct,
        brakePct: p.brakePct,
        drsAvailable: p.hasDrs() && pQ.isDrsZone && !p.drsBanned,
        drsActive: p.drsActive,
        inSlipstream: p.inSlipstream,
        nascarPkgLabel: this.vehicleClass === "nascar" ? getNascarTrackPackage(this.track).label : "",
        boostLabel: p.getBoostLabel(),
        ersPct: p.ers,
        ersLevel: p.setup.ersLevel === 1 || p.setup.ersLevel === 3 ? p.setup.ersLevel : 2,
        fuelPct: p.fuel,
        fuelMix: p.setup.fuelMix === "lean" || p.setup.fuelMix === "rich" ? p.setup.fuelMix : "standard",
        lap: Math.max(1, Math.min(this.totalLaps, p.lap)),
        totalLaps: this.totalLaps,
        position: pos,
        gridCount: this.cars.length,
        lapTime: p.lapTime,
        bestLap: p.bestLap,
        sectors: [...p.sectorTimes] as [number | null, number | null, number | null],
        tyreCompound: p.tireCompound,
        tyreWear: p.tireWear,
        tyreAgeLaps: Math.max(1, p.lap),
        tyreTemps: cornerTemps,
        tyreCornerWear: cornerWear,
        tyrePunctures,
        nextPitTire: this.nextPitTire,
        pitRequested: p.pitRequested,
        frontWingSetting: this.pitWingTarget ?? this.playerSetup.downforce,
        autoRepairWing: this.repairWingMode !== "No",
        estPitLossSec: this.track.spec.streetCircuit ? 22.8 : 20.5,
        tyreSetsRemaining,
        pitCountdown: p.pitting
          ? {
              active: true,
              text:
                p.pitSession?.phase === "penalty_hold"
                  ? p.pitSession.currentOperation
                  : `BOX STOP · ${p.tireCompound.toUpperCase()}`,
            }
          : p.pitRequested
            ? { active: true, text: "BOX THIS LAP" }
            : null,
        pitPenaltyCountdown: pitPenCountdown,
        weather: this.weather.toUpperCase(),
        weatherSurface: wxSurface,
        optimalTyreTag,
        weatherForecast: wxWindows,
        weatherDetail: {
          trackC: Math.round(wxSnap?.trackC ?? 32),
          airC: Math.round(wxSnap?.airC ?? 23),
          wetnessPct: wxWetPct,
          forecast: this.wx?.forecastText() ?? "Dry conditions",
        },
        damagePct: dmgPct,
        damageParts: {
          frontLeft: Math.round(p.frontWingDamage * 100),
          frontRight: Math.round(Math.min(1, p.frontWingDamage * 0.92 + p.suspensionDamage * 0.15) * 100),
          floor: Math.round(p.suspensionDamage * 100),
          rearWing: Math.round(p.rearWingDamage * 100),
        },
        engineTempC: Math.round(p.engineTemp ?? 94),
        brakeTempC: Math.round(p.brakeTemp ?? 260),
        brakeBiasPct: Math.round(p.setup.brakeBias),
        fuelDeltaLaps,
        lastEngineerMsg: this.lastEngineerMsg,
        teammateOrderStatus: mateOrder,
        flagBanner,
        activePenalties: activePenaltyBadges,
        stewardBanner:
          p.penaltySeconds > 0 || p.trackWarnings > 0
            ? {
                text:
                  p.penaltySeconds > 0
                    ? "TIME PENALTY"
                    : p.trackWarnings >= 3
                      ? "B&W FINAL WARNING"
                      : "TRACK LIMITS WARNING",
                penaltySecs: p.penaltySeconds,
                warnings: p.trackWarnings,
              }
            : null,
        activeTeamOrder: nowMs - this.lastTeamOrderMs < 4000 ? this.lastTeamOrderSlot : null,
        orderCooldown: Math.max(0, (4000 - (nowMs - this.lastTeamOrderMs)) / 1000),
        trackName: this.track.spec.name,
        sessionLabel: meta.badge,
        radarPoints: this.radarPointsCache,
        radarDrs: this.radarDrsCache,
        radarCars: this.cars.map((c) => ({
          x: (c.x - minX + offX) / span,
          y: (c.z - minZ + offZ) / span,
          yaw: c.yaw,
          color: `#${c.team.primaryHex.toString(16).padStart(6, "0")}`,
          isPlayer: c.isPlayer,
          isTeammate: !c.isPlayer && c.team.id === p.team.id,
        })),
        timingTower: order.slice(0, 22).map((idx, rank) => {
          const c = this.cars[idx];
          const gapS = Math.max(0, ((leaderProg - c.totalProgress) * this.track.totalLen) / 55);
          const prevCar = rank > 0 ? this.cars[order[rank - 1]] : c;
          const intS = Math.max(0, ((prevCar.totalProgress - c.totalProgress) * this.track.totalLen) / 55);
          const upperName = c.name.toUpperCase();
          return {
            pos: rank + 1,
            code: gtCode(upperName) ?? upperName.replace(/[^A-Z0-9]/g, "").slice(0, 3),
            teamColor: `#${c.team.primaryHex.toString(16).padStart(6, "0")}`,
            compound: c.tireCompound,
            gap: rank === 0 ? "LDR" : `+${gapS.toFixed(1)}`,
            interval: rank === 0 ? "LDR" : `+${intS.toFixed(1)}`,
            isPlayer: c.isPlayer,
            isTeammate: !c.isPlayer && c.team.id === p.team.id,
            hasFastestLap: idx === fastestIdx,
            pitting: c.pitting,
            retired: isTerminalDmg(c),
          };
        }),
        pitWallTakeover: {
          active: Boolean(takeoverMate),
          reason: p.suspensionDamage >= 0.995 ? "Terminal chassis damage" : "Car retired from session",
          teammateName: takeoverMate?.name ?? "",
          teammatePos: matePos,
          teammateTire: takeoverMate?.tireCompound ?? "medium",
          teammateWear: takeoverMate?.tireWear ?? 100,
          teammateGap: takeoverMate ? (matePos === 1 ? "LDR" : `+${mateGapS.toFixed(1)}s`) : "--",
          teammateMorale: this.careerDuo.team.morale,
          teammateFuelMix:
            takeoverMate?.setup.fuelMix === "lean" || takeoverMate?.setup.fuelMix === "rich"
              ? takeoverMate.setup.fuelMix
              : "standard",
          teammateErsLevel:
            takeoverMate?.setup.ersLevel === 1 || takeoverMate?.setup.ersLevel === 3
              ? takeoverMate.setup.ersLevel
              : 2,
          activeOrder: takeoverMate?.teamOrder ?? null,
        },
      });
    }

    if (meta.isTimed) {
      this.elLapLabel.textContent = "LAPS";
      this.elLap.textContent = String(p.completedLaps);
      this.elClockLabel.textContent = "LEFT";
      this.elRaceTime.textContent = formatTime(this.sessionTimeLeft);
    } else {
      this.elLapLabel.textContent = "LAP";
      this.elLap.textContent = `${Math.min(p.lap, this.totalLaps)}/${this.totalLaps}`;
      this.elClockLabel.textContent = "RACE";
      this.elRaceTime.textContent = formatTime(p.finishTime ?? this.raceTime);
    }

    this.elLapTime.textContent = formatTime(p.lapTime);
    this.elBestLap.textContent = p.bestLap !== null ? formatTime(p.bestLap) : "--:--.--";
    this.elSpeed.textContent = String(p.displayKmh());
    this.elGear.textContent = String(p.gear());
    this.elRpmFill.style.width = `${Math.round(p.rpmRatio() * 100)}%`;
    this.elErsFill.style.width = `${Math.round(p.ers)}%`;
    this.elErsPct.textContent = `${Math.round(p.ers)}%`;
    const ersSpec = ERS_LEVELS[this.playerSetup.ersLevel];
    this.elErsFill.style.background = ersSpec.cssColor;
    this.elErsLevel.textContent = ersSpec.short;
    this.elErsLevel.style.borderColor = ersSpec.cssColor;

    // Broadcast Bottom-Center Telemetry Pod (real live state)
    if (this.elBcastPod) {
      const showPod = !this.hudTopEl.classList.contains("hidden") && this.phase.kind !== "title";
      this.elBcastPod.classList.toggle("hidden", !showPod);
      if (showPod) {
        const kmh = p.displayKmh();
        if (this.elBcastSpeed) this.elBcastSpeed.textContent = String(kmh);
        if (this.elBcastGear) this.elBcastGear.textContent = kmh <= 1 ? "N" : String(p.gear());
        const rpmR = p.rpmRatio();
        const litCount = Math.round(rpmR * this.elBcastLeds.length);
        for (let li = 0; li < this.elBcastLeds.length; li++) {
          const led = this.elBcastLeds[li];
          led.classList.toggle("lit", li < litCount);
          led.classList.toggle("zone-g", li < 4);
          led.classList.toggle("zone-r", li >= 4 && li < 8);
          led.classList.toggle("zone-p", li >= 8);
        }
        if (this.elBcastErsFill) {
          this.elBcastErsFill.style.width = `${Math.round(p.ers)}%`;
          this.elBcastErsFill.style.background = ersSpec.cssColor;
        }
        if (this.elBcastErsPct) this.elBcastErsPct.textContent = `${Math.round(p.ers)}%`;
        if (this.elBcastErsMode) {
          this.elBcastErsMode.textContent = ersSpec.short;
          this.elBcastErsMode.style.color = ersSpec.cssColor;
        }
        if (this.elBcastDrs) {
          this.elBcastDrs.classList.toggle("active", p.drsActive);
          this.elBcastDrs.textContent = p.drsActive ? "DRS OPEN" : "DRS";
        }
        if (this.elBcastThr) this.elBcastThr.style.width = `${Math.round(p.throttlePct)}%`;
        if (this.elBcastBrk) this.elBcastBrk.style.width = `${Math.round(p.brakePct)}%`;
      }
    }
    this.elErsLevel.style.background = ersSpec.bgRgba;
    this.elErsLevel.style.color = "#ffffff";

    const tireSpec = TIRE_SPECS[p.tireCompound];
    const nextSpec = TIRE_SPECS[this.nextPitTire];
    this.elTireBadge.textContent = tireSpec.short;
    this.elTireBadge.style.background = tireSpec.cssColor;
    this.elTireWear.textContent = `${Math.round(p.tireWear)}%`;
    this.elTirePush.textContent = `(${p.tirePushLevel})`;
    this.elTirePush.style.color =
      p.tirePushLevel === "PUSHING"
        ? "#ef4444"
        : p.tirePushLevel === "CONSERVE"
          ? "#4ade80"
          : "#98a2b3";
    this.elNextTire.textContent = `(NEXT: ${nextSpec.short})`;
    this.elBoxPill.classList.toggle("hidden", !p.pitRequested);

    // Unified tabbed Cockpit MFD box (Tyres, Weather, Pit Window, Car Controls)
    const showTd =
      this.hudVisible &&
      !this.paused &&
      (this.phase.kind === "active" ||
        this.phase.kind === "countdown" ||
        this.phase.kind === "formation");
    this.elCockpitBox.classList.toggle("hidden", !showTd);
    this.elTimingTower.classList.toggle("hidden", !showTd || this.cars.length < 2);
    // Priority 7: Dynamic high-speed motion vignette & boost/DRS edge glow
    const kmh = p.displayKmh();
    gameStore.getState().syncTelemetry({
      phase: this.phase.kind,
      speedKmh: kmh,
      gear: p.gear(),
      rpmRatio: p.rpmRatio(),
      ers: p.ers,
      drsActive: p.drsActive,
      position: pos,
      totalCars: this.cars.length,
      lap: p.lap,
      totalLaps: this.totalLaps,
      weather: this.weather,
      flag: this.raceControl.flag,
      safetyCarActive: this.safetyCar.active,
      tireCompound: p.tireCompound,
      tireWear: p.tireWear,
      fuel: p.fuel,
      postProcessing: this.engine?.postProcessingEnabled ?? true,
    });
    const vigOp =
      showTd && kmh > 160
        ? Math.min(0.85, ((kmh - 160) / 140) * (p.boosting || p.drsActive ? 0.85 : 0.52))
        : 0;
    this.elSpeedVignette.style.opacity = vigOp.toFixed(2);
    this.elSpeedVignette.classList.toggle("boost", p.boosting || p.drsActive);
    if (showTd && !this.timingTowerCollapsed && this.cars.length >= 2) {
      this.timingTowerTimer += 1;
      if (this.timingTowerTimer >= 10) {
        this.timingTowerTimer = 0;
        const isTimedSession = meta.isTimed;
        const order = isTimedSession ? sortQualifyingStandings(this.cars) : sortStandings(this.cars);
        const leaderProg = this.cars[order[0]]?.totalProgress ?? 0;
        const sessionNow = this.currentSession();
        const knockoutCutoff =
          sessionNow === "quali_q1" ? 16 : sessionNow === "quali_q2" ? 10 : -1;
        this.elTimingMeta.textContent = isTimedSession
          ? `${meta.badge} • ${formatTime(this.sessionTimeLeft)}`
          : `LAP ${Math.min(p.lap, this.totalLaps)}/${this.totalLaps}`;

        // Find overall fastest lap across all cars
        let flCarIdx = -1;
        let flTime = Infinity;
        for (let ci = 0; ci < this.cars.length; ci++) {
          const bt = this.cars[ci].bestLap;
          if (bt !== null && bt < flTime) {
            flTime = bt;
            flCarIdx = ci;
          }
        }

        let html = "";
        for (let r = 0; r < order.length; r++) {
          if (knockoutCutoff > 0 && r === knockoutCutoff) {
            html += `<div class="tt-cutoff">ELIMINATION ZONE (6 OUT)</div>`;
          }
          const ci = order[r];
          const c = this.cars[ci];
          const hex = `#${c.colorHex.toString(16).padStart(6, "0")}`;
          const tSpec = TIRE_SPECS[c.tireCompound];
          const gapProg = Math.max(0, leaderProg - c.totalProgress);
          const estGapSecs = gapProg * (this.track.totalLen / 52);
          const inPits = c.pitting || c.inPitLane;
          const gapLabel = isTimedSession
            ? c.bestLap !== null
              ? formatTime(c.bestLap)
              : "NO TIME"
            : inPits
              ? "PIT"
              : r === 0
                ? "LEAD"
                : estGapSecs >= 60
                  ? `+${Math.floor(estGapSecs / 60)}L`
                  : `+${estGapSecs.toFixed(1)}s`;
          const key = c.name;
          const prevPos = this.prevOrder.get(key);
          const deltaChar =
            prevPos === undefined || prevPos === r + 1
              ? "·"
              : r + 1 < prevPos
                ? "▲"
                : "▼";
          const deltaCls =
            prevPos === undefined || prevPos === r + 1
              ? ""
              : r + 1 < prevPos
                ? " up"
                : " down";
          this.prevOrder.set(key, r + 1);
          const badgeHtml = inPits
            ? `<span class="tt-badge pit">PIT</span>`
            : c.drsActive
              ? `<span class="tt-badge drs">DRS</span>`
              : `<span></span>`;
          const flDot = ci === flCarIdx ? `<span class="tt-fl-dot" title="Fastest Lap"></span>` : "";
          const cleanName = c.name.replace(/^YOU\s*\((.+)\)$/, "$1").trim();
          const upper = cleanName.toUpperCase();
          const tlaMap: Record<string, string> = {
            VERSTAPPEN: "VER",
            LECLERC: "LEC",
            PIASTRI: "PIA",
            NORRIS: "NOR",
            RUSSELL: "RUS",
            LAWSON: "LAW",
            STROLL: "STR",
            ALONSO: "ALO",
            ANTONELLI: "ANT",
            HAMILTON: "HAM",
            GASLY: "GAS",
            DOOHAN: "DOO",
            ALBON: "ALB",
            TSUNODA: "TSU",
            SAINZ: "SAI",
            HULKENBERG: "HUL",
            HADJAR: "HAD",
            OCON: "OCO",
            PEREZ: "PER",
            BEARMAN: "BEA",
            BORTOLETO: "BOR",
            COLAPINTO: "COL",
            BOTTAS: "BOT",
          };
          const shortCode = gtCode(upper) ?? tlaMap[upper] ?? upper.replace(/[^A-Z0-9]/g, "").slice(0, 3);
          const wearPct = Math.round(c.tireWear);
          const isKo = knockoutCutoff > 0 && r >= knockoutCutoff;
          html +=
            `<div class="tt-row${c.isPlayer ? " player" : ""}${isKo ? " knockout" : ""}">` +
            `<span class="tt-pos">${r + 1}</span>` +
            `<span class="tt-delta${deltaCls}">${deltaChar}</span>` +
            `<span class="tt-stripe" style="background:${hex}"></span>` +
            `<span class="tt-name-wrap"><span class="tt-name">${shortCode}</span>${flDot}</span>` +
            badgeHtml +
            `<span class="tt-tire-wrap"><span class="tt-tire" style="background:${tSpec.cssColor}">${tSpec.short}</span><span class="tt-tire-pct">${wearPct}%</span></span>` +
            `<span class="tt-gap${inPits && !isTimedSession ? " pit" : ""}">${gapLabel}</span>` +
            `</div>`;
        }
        this.elTimingRows.innerHTML = html;
        if (flCarIdx >= 0 && flTime < Infinity) {
          const flName = this.cars[flCarIdx].name.replace(/^YOU\s*\((.+)\)$/, "$1").slice(0, 8).toUpperCase();
          this.elTimingFastest.textContent = `FL • ${flName} ${formatTime(flTime)}`;
          this.elTimingFastest.classList.remove("hidden");
        } else {
          this.elTimingFastest.classList.add("hidden");
        }
      }
    }
    if (showTd) {
      // Weather Report
      this.elSwWeatherPill.className = `sw-pill ${this.weather}`;
      if (this.weather === "dry") {
        this.elSwWeatherPill.textContent = "☀ DRY";
        this.elSwSurfaceNote.textContent = "Track: Dry • Optimal Grip";
      } else if (this.weather === "damp") {
        this.elSwWeatherPill.textContent = "🌦 DAMP";
        this.elSwSurfaceNote.textContent = "Track: Damp • Slippery Kerbs";
      } else {
        this.elSwWeatherPill.textContent = "🌧 RAIN";
        this.elSwSurfaceNote.textContent = "Track: Wet • Aquaplane Risk";
      }
      this.elSwForecast.textContent = this.wxNow().forecastText();

      // Tire Recommendations (Longest vs Fastest vs Best Now)
      const effectiveLaps = this.totalLaps >= 100 ? 20 : Math.max(this.totalLaps, 3);
      const remLaps = Math.max(1, effectiveLaps - p.completedLaps);
      const longComp: TireCompound =
        this.weather === "wet" ? "wet" : this.weather === "damp" ? "inter" : "hard";
      const fastComp: TireCompound =
        this.weather === "wet" ? "wet" : this.weather === "damp" ? "inter" : "soft";
      const longEst = Math.round(
        effectiveLaps * (TIRE_SPECS.medium.wearRate / TIRE_SPECS[longComp].wearRate) * 0.92
      );
      const longSpec = TIRE_SPECS[longComp];
      const fastSpec = TIRE_SPECS[fastComp];

      this.elSwLongDot.textContent = longSpec.short;
      this.elSwLongDot.style.background = longSpec.cssColor;
      this.elSwLongDot.style.color = longComp === "hard" ? "#111" : "#fff";
      this.elSwLongVal.textContent = `${longSpec.label} (~${Math.max(remLaps, longEst)}L)`;

      this.elSwFastDot.textContent = fastSpec.short;
      this.elSwFastDot.style.background = fastSpec.cssColor;
      this.elSwFastDot.style.color = "#fff";
      this.elSwFastVal.textContent =
        this.weather === "dry" ? "Soft (Best Pace)" : `${fastSpec.label} (Best Grip)`;

      this.elSwBestNow.textContent =
        this.weather === "wet"
          ? "Full Wet (Mandatory)"
          : this.weather === "damp"
            ? "Inter (Best Balance)"
            : remLaps <= Math.ceil(effectiveLaps * 0.45)
              ? "Soft (Attack Pace)"
              : remLaps >= Math.ceil(effectiveLaps * 0.75)
                ? "Hard (Longest Stint)"
                : "Medium (Balance)";

      const road = this.wxNow().condition;
      this.elSwTrackTemp.textContent = `${Math.round(road.trackC)}° / ${Math.round(road.airC)}°C`;
      const psi = 21.6 + Math.max(0, (p.tireTemp - 65) * 0.085);
      this.elSwTyrePsi.textContent = `${psi.toFixed(1)} PSI`;
      this.elSwFuelPct.textContent = `${Math.round(p.fuel)}% (${this.playerSetup.fuelMix.toUpperCase()})`;

      this.elTdCompound.textContent = tireSpec.short;
      this.elTdCompound.style.background = tireSpec.cssColor;
      const corners = p.tireWearCorners;
      const temps = p.tireTemps;
      for (const key of ["fl", "fr", "rl", "rr"] as const) {
        const pct = Math.max(0, Math.min(100, corners[key]));
        const degC = Math.round(temps[key]);
        const ui = this.elTdWheels[key];
        ui.val.textContent = `${Math.round(pct)}%`;
        ui.temp.textContent = `${degC}°C`;
        ui.temp.style.color =
          degC >= 102 ? "#ef4444" : degC >= 90 ? "#facc15" : degC <= 64 ? "#38bdf8" : "#86efac";
        ui.fill.style.width = `${pct.toFixed(1)}%`;
        ui.box.classList.remove("warn", "hot", "crit");
        if (pct < 20) {
          ui.box.classList.add("crit");
          ui.fill.style.background = "#ef4444";
        } else if (pct < 40) {
          ui.box.classList.add("hot");
          ui.fill.style.background = "#f97316";
        } else if (pct < 70) {
          ui.box.classList.add("warn");
          ui.fill.style.background = "#facc15";
        } else {
          ui.fill.style.background = "#22c55e";
        }
      }
      this.elTdThrFill.style.width = `${Math.round(p.throttlePct)}%`;
      this.elTdBrkFill.style.width = `${Math.round(p.brakePct)}%`;
      this.elTdGforce.textContent = `G ${p.gLong.toFixed(1)} / ${p.gLat.toFixed(1)}`;
    }

    const isGpRace = this.currentSession() === "gp_race" && !meta.isTimed;
    this.elPitReq.classList.toggle("hidden", !isGpRace);
    if (isGpRace) {
      const done = p.pitStopsCompleted >= 1;
      this.elPitReq.textContent = done ? "PIT 1/1 ✓" : "PIT 0/1 REQ";
      this.elPitReq.className = `pill ${done ? "pit-done" : "pit-req"}`;
    }

    // Flag & Penalty status (completely removed in Mario Kart Mode or when Flags are OFF)
    const flagsOn = this.areFlagsEnabled();
    const isRed = flagsOn && !meta.isTimed && this.redFlagTimer > 0 && this.phase.kind === "active";
    const isSc = flagsOn && !meta.isTimed && !isRed && this.safetyCar.active && this.phase.kind === "active";
    const isVsc = flagsOn && !meta.isTimed && !isRed && !isSc && this.vscTimer > 0 && this.phase.kind === "active";
    this.elFlag.classList.toggle("hidden", !flagsOn);
    if (flagsOn) {
      this.elFlag.textContent = RaceControl.flagLabel(this.raceControl.flag, isSc, isVsc);
      this.elFlag.className = `pill ${RaceControl.flagCssClass(this.raceControl.flag, isSc, isVsc)}`;
    }
    this.elScBanner.classList.toggle("hidden", !flagsOn || (!isSc && !isRed && !isVsc));
    this.elScBanner.classList.toggle("red-flag", isRed);
    if (isRed) {
      this.elScBanner.classList.remove("in-lap");
      this.elScBanner.querySelector(".sc-badge")!.textContent = "RED";
      this.elScText.textContent = "RED FLAG — SESSION SUSPENDED (HOLD POSITION)";
      this.elScTimer.textContent = `${Math.ceil(this.redFlagTimer)}s`;
    } else if (isSc) {
      this.elScBanner.querySelector(".sc-badge")!.textContent = "SC";
      this.elScBanner.classList.toggle("in-lap", this.safetyCar.inThisLap);
      const restartGo = this.safetyCar.inThisLap && this.safetyCar.timer <= 2.5;
      this.elScText.textContent = restartGo
        ? `${this.safetyCar.label} RESTART — GO ON GREEN!`
        : this.safetyCar.inThisLap
          ? `${this.safetyCar.label} — IN THIS LAP`
          : `${this.safetyCar.label} — NO OVERTAKING`;
      this.elScTimer.textContent =
        this.phase.kind === "formation"
          ? "FORMATION"
          : this.safetyCar.timer >= 60
            ? `${Math.min(2, Math.max(1, Math.ceil(this.safetyCar.timer / 30)))} LAPS`
            : `${Math.min(45, Math.max(1, Math.ceil(this.safetyCar.timer)))}s`;
    } else if (isVsc) {
      this.elScBanner.classList.remove("in-lap");
      this.elScBanner.querySelector(".sc-badge")!.textContent = "VSC";
      const d = this.raceControlManager.vsc.playerDeltaSecs;
      const sign = d >= 0 ? "+" : "";
      const grace = this.raceControlManager.vsc.phase === "VSC_DEPLOYING";
      const recLeft = Math.max(0, 5.0 - this.raceControlManager.vsc.negativeDeltaTimer);
      this.elScText.textContent = grace
        ? `VSC DEPLOYED — SLOW DOWN (${this.raceControlManager.vsc.graceRemaining.toFixed(1)}s GRACE)`
        : this.raceControlManager.vsc.playerSpeeding
          ? `VSC NEGATIVE DELTA ${sign}${d.toFixed(2)}s — RECOVER IN ${recLeft.toFixed(1)}s!`
          : `VIRTUAL SAFETY CAR — DELTA ${sign}${d.toFixed(2)}s`;
      this.elScTimer.textContent = `${Math.ceil(this.vscTimer)}s`;
    }
    this.elPenalty.classList.toggle("hidden", !flagsOn || p.penaltySeconds <= 0);
    if (flagsOn && p.penaltySeconds > 0) {
      this.elPenalty.textContent = `+${p.penaltySeconds}s`;
    }
    this.mfdWarnings.textContent = `${p.trackWarnings} / 3`;

    // Sector splits (Purple = overall best among all cars, Green = personal best, Yellow = slower)
    const secEls = [this.elS1, this.elS2, this.elS3];
    for (let s = 0; s < 3; s++) {
      const el = secEls[s];
      const t = p.sectorTimes[s];
      el.classList.remove("purple", "green", "yellow");
      if (t !== null) {
        let overallBest = t;
        for (const c of this.cars) {
          const cb = c.bestSectors[s];
          if (cb !== null && cb < overallBest) overallBest = cb;
        }
        if (t <= overallBest + 0.001) el.classList.add("purple");
        else if (p.bestSectors[s] !== null && t <= p.bestSectors[s]! + 0.001) el.classList.add("green");
        else el.classList.add("yellow");
      }
    }

    this.elDrs.textContent = p.drsActive ? "DRS OPEN" : "DRS";
    this.elDrs.classList.toggle("muted", !p.drsActive);
    const isMk = this.isMarioModeActive();
    this.elMkItem.classList.toggle("hidden", !isMk);
    this.elMkSlot2.classList.toggle("hidden", !isMk);
    if (isMk) {
      const s0 = p.mkSlots[0] ? POWERUP_CATALOG[p.mkSlots[0]] : null;
      const s1 = p.mkSlots[1] ? POWERUP_CATALOG[p.mkSlots[1]] : null;
      this.elMkItem.textContent = s0 ? `${s0.icon} ${s0.short} (Space)` : "SLOT 1: --";
      this.elMkItem.style.borderColor = s0 ? s0.cssColor : "";
      this.elMkSlot2.textContent = s1 ? `${s1.icon} ${s1.short} (Q)` : "SLOT 2: --";
      this.elMkSlot2.style.borderColor = s1 ? s1.cssColor : "";

      const activeBuff =
        p.mkStarTimer > 0
          ? `⭐ STAR ${p.mkStarTimer.toFixed(1)}s`
          : p.mkShieldTimer > 0
            ? `🛡️ SHIELD ${p.mkShieldTimer.toFixed(1)}s`
            : p.mkGhostTimer > 0
              ? `👻 GHOST ${p.mkGhostTimer.toFixed(1)}s`
              : p.mkOverboostTimer > 0
                ? `🚀 OVERBOOST ${p.mkOverboostTimer.toFixed(1)}s`
                : p.mkDrsBurstTimer > 0
                  ? `🪶 DRS BURST ${p.mkDrsBurstTimer.toFixed(1)}s`
                  : p.mkTractionTimer > 0
                    ? `🧲 TRACTION ${p.mkTractionTimer.toFixed(1)}s`
                    : p.mkEmpTimer > 0
                      ? `📡 EMP LOCKED ${p.mkEmpTimer.toFixed(1)}s`
                      : "";
      this.elMkActive.classList.toggle("hidden", !activeBuff);
      if (activeBuff) this.elMkActive.textContent = activeBuff;

      const incoming = this.mkHazards.some(
        (h) => h.kind === "aero_missile" && h.targetIdx === this.playerIdx
      );
      this.elMkWarn.classList.toggle("hidden", !incoming);
    } else {
      this.elMkActive.classList.add("hidden");
      this.elMkWarn.classList.add("hidden");
    }

    const liqTag = p.aquaplaning
      ? "⚠ AQUAPLANING"
      : p.liqSlimeTimer > 0
        ? "SLIME GRIP LOSS"
        : p.liqGlueTimer > 0
          ? "GLUE STEER"
          : p.liqGooTimer > 0
            ? "STICKY GOO"
            : p.liqTarTimer > 0
              ? "TAR DRAG"
              : p.liqIceTimer > 0
                ? "FROZEN ICE"
                : "";
    if (liqTag) {
      this.elMkActive.classList.remove("hidden");
      this.elMkActive.textContent = liqTag;
    }
    this.mudSplashOverlay.classList.toggle(
      "hidden",
      !(this.phase.kind === "active" && p.mudSplashTimer > 0)
    );

    const showPw = this.phase.kind === "active" && this.hudVisible && !this.paused;
    if (showPw) {

      if (meta.isTimed) {
        this.pwStatusEl.textContent = "N/A";
      } else if (p.pitRequested) {
        this.pwStatusEl.textContent = "BOX!";
      } else if (p.tireWear < 45 || p.lap >= Math.ceil(this.totalLaps * 0.35)) {
        this.pwStatusEl.textContent = "OPEN";
      } else {
        const openLap = Math.max(1, Math.floor(this.totalLaps * 0.35));
        const closeLap = Math.max(openLap + 1, Math.ceil(this.totalLaps * 0.7));
        this.pwStatusEl.textContent = `LAP ${openLap}–${closeLap}`;
      }
      const rejoinPos = Math.min(this.cars.length, pos + 2);
      const suffix =
        rejoinPos === 1 ? "st" : rejoinPos === 2 ? "nd" : rejoinPos === 3 ? "rd" : "th";
      this.pwRejoinEl.textContent = `${rejoinPos}${suffix}`;
      this.pwDfValEl.textContent = String(this.pitWingTarget ?? this.playerSetup.downforce);
      this.pwRepValEl.textContent = this.repairWingMode;
      this.pwTireValEl.textContent = `${TIRE_SPECS[this.nextPitTire].short} New`;
      const pwDot = document.getElementById("pw-tire-dot");
      if (pwDot) {
        const ns = TIRE_SPECS[this.nextPitTire];
        pwDot.textContent = ns.short;
        pwDot.style.background = ns.cssColor;
        pwDot.style.color = this.nextPitTire === "hard" || this.nextPitTire === "medium" ? "#111" : this.nextPitTire === "inter" ? "#08120c" : "#fff";
      }
      document.querySelectorAll<HTMLElement>("[data-pw-tire]").forEach((chip) => {
        chip.classList.toggle("active", chip.dataset.pwTire === this.nextPitTire);
      });
    }
    this.elSlipstream.classList.toggle("hidden", !p.inSlipstream);
    if (p.boosting) {
      this.elBoost.textContent = "ERS BOOST";
      this.elBoost.className = "pill boost";
    } else if (this.lastBoostHeld && p.ersLockReason !== null) {
      this.elBoost.textContent = `ERS LOCKED: ${p.ersLockReason}`;
      this.elBoost.className = "pill penalty";
    } else {
      this.elBoost.className = "pill boost hidden";
    }
    this.elCameraBadge.textContent = `CAM: ${CAMERA_MODE_LABELS[this.cameraRig.getMode()]}`;
    const tmPill = document.getElementById("hud-teammate-pill");
    if (tmPill) {
      const tmIdx = this.cars.findIndex(
        (c, idx) => idx !== this.playerIdx && c.team.id === p.team.id
      );
      if (tmIdx >= 0) {
        const tm = this.cars[tmIdx];
        const tmPos = order.indexOf(tmIdx) + 1;
        const spec = getCarSpec(tm.team.id);
        const tmName = tm.seat === 2 ? spec.driver2Name : spec.driverName;
        const bestStr = tm.bestLap !== null ? formatTime(tm.bestLap) : "--:--.--";
        tmPill.textContent = `TM ${tmName} • ${tm.displayKmh()} KM/H • ${bestStr}${tmPos > 0 ? ` • P${tmPos}` : ""}`;
      } else {
        tmPill.textContent = "TM: --";
      }
    }
    const dmgPct = Math.round(
      Math.max(p.frontWingDamage, p.rearWingDamage, p.suspensionDamage) * 100
    );
    this.elDamageBadge.textContent = `DMG ${dmgPct}%`;
    this.elDamageBadge.className = `td-dmg-pill ${dmgPct >= 30 ? "crit" : dmgPct > 0 ? "warn" : "ok"}`;
    if (this.phase.kind === "active" && !p.finished && dmgPct >= 100) {
      p.finished = true;
      p.speed = 0;
      p.vx = 0;
      p.vz = 0;
      this.announceRadio(
        this.engineerPersona === "bonnington"
          ? "Terminal damage mate — switch the engine off, we are out of the session."
          : "Critical damage at 100%. Box off, car is retired from the session."
      );
      this.finishCurrentSession();
      return;
    }
    const radMsgEl = document.getElementById("rad-msg");
    const radHeardEl = document.getElementById("rad-heard");
    const radStatusEl = document.getElementById("rad-status-pill");
    const radMicEl = document.getElementById("rad-mic-btn");
    const radCacheEl = document.getElementById("rad-cache-btn");
    const engHeardEl = document.getElementById("engineer-heard");
    const engCacheEl = document.getElementById("engineer-cache-btn");
    if (radMsgEl && this.engineerMsg.textContent) {
      radMsgEl.textContent = this.engineerMsg.textContent;
    }
    if (radHeardEl && engHeardEl?.textContent) {
      radHeardEl.textContent = engHeardEl.textContent;
    }
    if (radCacheEl && engCacheEl?.textContent) {
      radCacheEl.textContent = engCacheEl.textContent.toLowerCase().includes("cached") ? "Cached ✓" : "Cache";
    }
    if (radStatusEl) {
      radStatusEl.textContent = this.engineerListening ? "LISTENING" : "STANDBY";
      radStatusEl.classList.toggle("listening", this.engineerListening);
    }
    if (radMicEl) {
      radMicEl.textContent = this.engineerListening ? "● LISTENING... (E)" : "🎤 SPEAK (E)";
      radMicEl.classList.toggle("listening", this.engineerListening);
    }

    this.elTempBadge.textContent = `BRK ${Math.round(p.brakeTemp)}°C`;
    const engTempEl = document.getElementById("hud-eng-temp");
    if (engTempEl) engTempEl.textContent = `ENG ${Math.round(p.engineTemp)}°C`;
    const vEngEl = document.getElementById("pm-veh-eng");
    const vBrkEl = document.getElementById("pm-veh-brk");
    const vFuelEl = document.getElementById("pm-veh-fuel");
    const vWingEl = document.getElementById("pm-veh-wing");
    const vCondEl = document.getElementById("pm-veh-cond");
    if (vEngEl) vEngEl.textContent = `${Math.round(p.engineTemp)}°C`;
    if (vBrkEl) vBrkEl.textContent = `${Math.round(p.brakeTemp)}°C`;
    if (vFuelEl) vFuelEl.textContent = `${Math.round(p.fuel)}%`;
    if (vWingEl) vWingEl.textContent = `${Math.round(Math.max(p.frontWingDamage, p.rearWingDamage) * 100)}%`;
    if (vCondEl) vCondEl.textContent = `${Math.max(0, 100 - dmgPct)}%`;
    this.elSurface.textContent = p.pitting
      ? p.pitStage === "entering" || p.pitStage === "garage_entering"
        ? "PIT ENTRY"
        : p.pitStage === "exiting" || p.pitStage === "garage_exiting"
          ? "PIT EXIT (60 KM/H)"
          : "PIT BOX"
      : p.inPitLane
        ? "PIT LIMITER (60 KM/H)"
        : p.surface.toUpperCase();

    if (p.bestLap !== null && this.phase.kind === "active") {
      SaveManager.saveLapRecord({
        trackId: this.track.spec.id,
        trackName: this.track.spec.name,
        bestLap: p.bestLap,
        mode: this.gameMode,
        carName: `${p.team.carCode} #${carNo(p.team)}`,
        updatedAt: Date.now(),
      });
    }

    if (!p.onPitEvent) p.onPitEvent = (e) => this.onPlayerPitEvent(e);
    if (this.phase.kind === "active") {
      const live = p.pitSession && !p.pitSession.finished ? p.pitSession : null;
      const pitOpen = this.pitHud.update(p, {
        weather: this.weather,
        wingCurrent: live ? live.wingValue : this.playerSetup.downforce,
        wingTarget: live ? (live.plan.wingTarget ?? live.wingValue) : (this.pitWingTarget ?? this.playerSetup.downforce),
        laneLoss: this.pitLaneLoss(p),
      });
      document.body.classList.toggle("pitx-mode", pitOpen);
    } else {
      document.body.classList.remove("pitx-mode");
      this.overlayPit.classList.add("hidden");
    }
  }

  /** Seconds lost by driving the pit lane at the limiter instead of racing the same stretch. */
  private pitLaneLoss(p: Car): number {
    const pit = this.track.pit;
    let d = pit.exitEnd - pit.entryStart;
    if (d < 0) d += 1;
    const dist = d * this.track.totalLen;
    const limit = 60 / 4.1;
    const pace = p.bestLap ? this.track.totalLen / p.bestLap : 55;
    return Math.max(dist / limit - dist / Math.max(pace, limit + 1), 0);
  }

  private setPitCompound(c: TireCompound): void {
    const p = this.cars[this.playerIdx];
    this.playerChosePitTire = true;
    if (p) {
      if (p.requestPitCompound(c)) {
        this.nextPitTire = c;
      }
    } else {
      this.nextPitTire = c;
    }
    this.pwTireValEl.textContent = `${TIRE_SPECS[this.nextPitTire].short} New`;
    this.syncSetupUI();
  }

  private cyclePitCompound(dir: number): void {
    const order: TireCompound[] = ["soft", "medium", "hard", "inter", "wet"];
    const idx = order.indexOf(this.nextPitTire);
    this.setPitCompound(order[(idx + order.length + dir) % order.length]);
  }

  private setPitWing(level: number): void {
    const p = this.cars[this.playerIdx];
    const v = Math.max(1, Math.min(10, Math.round(level)));
    const target = v === this.playerSetup.downforce ? null : v;
    if (p && !p.requestPitWing(target)) return;
    this.pitWingTarget = target;
    this.pwDfValEl.textContent = String(v);
  }

  /** Real stop events -> player-facing state (setup, selected tyre, queued wing, Web Audio cues). */
  private onPlayerPitEvent(e: PitEvent): void {
    if (e.type === "jack_up") {
      this.sound.playJackClunk(true);
    } else if (e.type === "jack_down") {
      this.sound.playJackClunk(false);
    } else if (e.type === "wheel_off" || e.type === "wheel_on") {
      this.sound.playWheelGunZip();
    } else if (e.type === "wing_step") {
      this.playerSetup.downforce = e.value;
      this.syncSetupUI();
    } else if (e.type === "compound_fitted") {
      this.selectedTire = e.compound;
      this.syncSetupUI();
    } else if (e.type === "wing_done") {
      this.pitWingTarget = null;
    } else if (e.type === "released") {
      this.pitWingTarget = null;
      this.sound.playPitReleaseCue();
      // In RACE only, warn/penalize if Pit Release Assist OFF exits directly into fast-lane traffic
      const store = useTelemetryStore.getState();
      const p = this.cars[this.playerIdx];
      if (p && !store.pitReleaseAssist && !this.currentMeta().isTimed) {
        const fwdX = Math.cos(p.yaw);
        const fwdZ = -Math.sin(p.yaw);
        for (let i = 0; i < this.cars.length; i++) {
          if (i === this.playerIdx) continue;
          const o = this.cars[i];
          if (!o.inPitLane || Math.abs(o.speed) < 2) continue;
          const dx = o.x - p.x;
          const dz = o.z - p.z;
          const along = dx * fwdX + dz * fwdZ;
          if (along < 4 && along > -25 && dx * dx + dz * dz < 26 * 26) {
            p.penaltySeconds += 5;
            this.announceRadio("Stewards: +5s penalty for Unsafe Release in the pit lane.");
            break;
          }
        }
      }
    }
  }

  private pitTurnInResult: "" | "perfect" | "early" | "late" = "";

  /**
   * Central F1 25 Pit Complex tick:
   * - Animates Windsock & flashing blue pit-exit warning LEDs
   * - Drives dynamic Pit-Exit Gantry Light (Red Flag / Blue Traffic / Green)
   * - Smart Pit-Lane Ghosting (fades overlapping rival cars inside pit lane cleanly)
   * - Auto Pit Entry braking/limiter assist OR Manual Turn-In Timing Mini-Game
   * - Double Stack queuing for teammates entering the same pit box
   */
  private updatePitComplexSystems(dt: number, input: InputManager): void {
    const pit = this.track.pit;
    pit.update(dt);

    // 1. Dynamic Pit-Exit Gantry Light
    if (this.redFlagTimer > 0) {
      pit.setExitLight("red");
    } else {
      const exitP = pit.exitEnd;
      let trafficNearExit = false;
      for (let i = 0; i < this.cars.length; i++) {
        const c = this.cars[i];
        if (c.inPitLane || c.pitting || c.finished) continue;
        const d = pit.metresAhead(c.lastProgress, exitP);
        if (d > 0 && d < 50 && Math.abs(c.speed) > 12) {
          trafficNearExit = true;
          break;
        }
      }
      pit.setExitLight(trafficNearExit ? "blue_flash" : "green");
    }

    // 2. Smart Pit-Lane Ghosting (translucent visual fade when two cars in pit lane are < 8.5m apart)
    for (let i = 0; i < this.cars.length; i++) {
      const c = this.cars[i];
      if (!c.inPitLane && !c.pitting) {
        c.setPitGhost(1.0);
        continue;
      }
      let overlap = false;
      for (let j = 0; j < this.cars.length; j++) {
        if (i === j) continue;
        const o = this.cars[j];
        if (!o.inPitLane && !o.pitting) continue;
        const dx = o.x - c.x;
        const dz = o.z - c.z;
        if (dx * dx + dz * dz < 8.5 * 8.5) {
          overlap = true;
          break;
        }
      }
      // Keep player crisp; smoothly fade overlapping rival cars translucent
      c.setPitGhost(overlap && !c.isPlayer ? 0.38 : 1.0);
    }

    // 3. Double Stack Queuing: hold teammate behind pit box if lead car is servicing
    for (let i = 0; i < this.cars.length; i++) {
      const c = this.cars[i];
      if (c.pitting || !c.inPitLane || c.finished) continue;
      for (let j = 0; j < this.cars.length; j++) {
        if (i === j) continue;
        const lead = this.cars[j];
        if (lead.team.id === c.team.id && lead.pitting && lead.pitStage === "servicing") {
          const dx = lead.x - c.x;
          const dz = lead.z - c.z;
          const dist = Math.hypot(dx, dz);
          if (dist < 10.5 && dist > 1.0 && Math.abs(c.speed) > 0.5) {
            c.vx *= Math.max(0, 1 - 6.5 * dt);
            c.vz *= Math.max(0, 1 - 6.5 * dt);
            c.speed = Math.hypot(c.vx, c.vz);
          }
        }
      }
    }

    // 4. Player Pit Entry Assist (ON) vs Manual Turn-In Timing Mini-Game (OFF)
    const p = this.cars[this.playerIdx];
    const store = useTelemetryStore.getState();
    p.pitReleaseAssistEnabled = store.pitReleaseAssist;

    if (p.inPitLane && !p.pitting && !p.finished) {
      const slot = this.track.getTeamSlotIndex(p.team.id);
      const boxPose = this.track.getPitBoxPose(slot);
      const distToBox = Math.hypot(boxPose.x - p.x, boxPose.z - p.z);
      const limitMs = 60 / 4.1;

      if (store.pitEntryAssist) {
        // Automatic braking + pit speed limiter safety (never overspeed accidentally)
        if (p.speed > limitMs) {
          const factor = Math.max(0.75, 1 - 3.6 * dt);
          p.vx *= factor;
          p.vz *= factor;
          p.speed = Math.hypot(p.vx, p.vz);
        }
        p.pitTurnInQuality = "normal";
        if (store.pitTurnIn.active) {
          store.syncTelemetry({ pitTurnIn: { active: false, progress: 0, result: "" } });
        }
      } else if (distToBox < 30 && distToBox > 2.5) {
        const barProg = Math.max(0, Math.min(1, 1 - distToBox / 30));
        if (this.pitTurnInResult === "" && input.wasPressed("Space")) {
          if (barProg >= 0.42 && barProg <= 0.72) {
            this.pitTurnInResult = "perfect";
            p.pitTurnInQuality = "perfect";
            this.sound.playPitReleaseCue();
          } else if (barProg < 0.42) {
            this.pitTurnInResult = "early";
            p.pitTurnInQuality = "poor";
          } else {
            this.pitTurnInResult = "late";
            p.pitTurnInQuality = "poor";
          }
        }
        store.syncTelemetry({
          pitTurnIn: { active: true, progress: barProg, result: this.pitTurnInResult },
        });
      } else {
        if (this.pitTurnInResult === "" && distToBox <= 2.5) p.pitTurnInQuality = "poor";
        if (store.pitTurnIn.active) {
          store.syncTelemetry({ pitTurnIn: { active: false, progress: 0, result: "" } });
        }
      }
    } else {
      if (!p.pitting) this.pitTurnInResult = "";
      if (store.pitTurnIn.active) {
        store.syncTelemetry({ pitTurnIn: { active: false, progress: 0, result: "" } });
      }
    }
  }

  /** Smooth F1 TV broadcast pit camera alternating Overhead Gantry and Front-Right Gunner angles. */
  private applyCinematicPitCamera(engine: Engine3D, p: Car): void {
    const store = useTelemetryStore.getState();
    if (!store.cinematicPitCam) {
      this.cameraRig.follow(engine.camera, p.x, p.z, p.yaw, false, false, 1 / 60, p.trackY);
      return;
    }
    const fx = Math.cos(p.yaw);
    const fz = -Math.sin(p.yaw);
    const rx = Math.sin(p.yaw);
    const rz = Math.cos(p.yaw);
    const elapsed = p.pitSession ? p.pitSession.stopTime : 0;
    if (elapsed < 1.25) {
      // Front-right wheel gunner broadcast shot
      engine.camera.position.set(p.x + fx * 3.6 + rx * 4.9, p.trackY + 2.05, p.z + fz * 3.6 + rz * 4.9);
    } else {
      // High overhead gantry shot showing crew + release traffic light
      engine.camera.position.set(p.x - fx * 1.4 + rx * 2.2, p.trackY + 5.1, p.z - fz * 1.4 + rz * 2.2);
    }
    engine.camera.lookAt(p.x + fx * 0.4, p.trackY + 0.72, p.z + fz * 0.4);
  }

  private setEngineerPersona(persona: EngineerPersona): void {
    this.engineerPersona = persona;
    this.radioVoice.persona = persona;
    this.radioVoice.rate = ENGINEER_PERSONAS[persona].rate;
    this.radioVoice.pitch = ENGINEER_PERSONAS[persona].pitch;
    this.syncEngineerPersonaUI();
    const intro =
      persona === "bonnington"
        ? "Bono on the radio mate. Say box box whenever you're ready."
        : "Gianpiero here. Press E and speak clearly — say box box to pit.";
    this.announceRadio(intro);
  }

  private syncEngineerPersonaUI(): void {
    const callsign = document.getElementById("engineer-callsign");
    if (callsign) callsign.textContent = ENGINEER_PERSONAS[this.engineerPersona].callsign;
    document.querySelectorAll<HTMLElement>("[data-eng-persona]").forEach((btn) => {
      const active = btn.dataset.engPersona === this.engineerPersona;
      btn.classList.toggle("active", active);
      btn.classList.toggle("secondary", !active);
    });
  }

  private syncRadioUi(): void {
    useTelemetryStore.getState().syncTelemetry({
      pttActive: this.engineerListening,
      radioStatus: this.radioStatus,
      radioStatusText: this.radioStatusText,
      radioMenuOpen: this.radioMenuOpen,
    });
  }

  private cancelActiveRadio(): void {
    this.eKeyWasHeld = false;
    this.eKeyHoldSecs = 0;
    this.eKeyPttTriggered = false;
    this.radioMenuOpen = false;
    this.radioMenuTimer = 0;
    this.engineerListening = false;
    this.radioStatus = "standby";
    this.radioStatusText = "";
    if (this.activeRecognition) {
      try {
        this.activeRecognition.abort();
      } catch {
        // Ignore
      }
      this.activeRecognition = null;
    }
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Ignore
      }
    }
    this.syncRadioUi();
  }

  private toggleRadioMenu(): void {
    this.sound.unlock();
    this.radioMenuOpen = !this.radioMenuOpen;
    this.cockpitTab = "radio";
    this.cockpitCollapsed = false;
    this.syncCockpitTabs();
    this.radioMenuTimer = this.radioMenuOpen ? 6.0 : 0;
    this.sound.playRadioBeep(this.radioMenuOpen);
    useTelemetryStore.getState().setMfdTab("radio");
    this.syncRadioUi();
  }

  private executeRadioCommand(cmd: 1 | 2 | 3 | 4 | 5): void {
    this.sound.unlock();
    this.radioMenuOpen = false;
    this.radioMenuTimer = 0;
    this.syncRadioUi();
    const p = this.cars[this.playerIdx];
    if (!p) return;

    const order = sortStandings(this.cars);
    const pos = Math.max(0, order.indexOf(this.playerIdx));
    let reply = "";
    if (cmd === 1) {
      p.pitRequested = !p.pitRequested;
      if (p.pitRequested) {
        p.nextTireCompound = this.nextPitTire;
        const loss = this.track.spec.streetCircuit ? "22.8" : "20.5";
        reply = `Copy, box this lap. ${this.nextPitTire.toUpperCase()} tyres ready, pit loss ~${loss}s.`;
      } else {
        reply = "Copy, box cancelled. Stay out, push on current tyres.";
      }
    } else if (cmd === 2) {
      const wxSnap = this.wx?.snapshot();
      const wet = Math.round(wxSnap?.wetnessPct ?? 0);
      const fc = this.wx?.forecast()?.[0];
      const rainTxt = fc
        ? `${fc.heavy ? "heavy" : "light"} rain ${Math.round(fc.probability * 100)}% in ~${Math.max(1, Math.ceil(fc.inMins))} min`
        : "no rain expected";
      const rec = this.weather === "wet" ? "stay on Wets" : this.weather === "damp" ? "stay on Inters" : "stay on Slicks";
      reply = `Track ${this.weather.toUpperCase()} (${wet}% wet), ${rainTxt} — ${rec}.`;
    } else if (cmd === 3) {
      const corners = [
        ["FL", p.tireWearCorners.fl, p.tireTemps.fl],
        ["FR", p.tireWearCorners.fr, p.tireTemps.fr],
        ["RL", p.tireWearCorners.rl, p.tireTemps.rl],
        ["RR", p.tireWearCorners.rr, p.tireTemps.rr],
      ] as const;
      const worst = [...corners].sort((a, b) => a[1] - b[1])[0];
      const fw = Math.round(p.frontWingDamage * 100);
      const rw = Math.round(p.rearWingDamage * 100);
      const tempState = worst[2] < 70 ? "cold" : worst[2] <= 105 ? "optimal" : "hot";
      reply = `${worst[0]} worst at ${Math.round(worst[1])}% (${Math.round(worst[2])}°C, ${tempState}). Front wing ${fw}% dmg, rear ${rw}%.`;
    } else if (cmd === 4) {
      const ahead = pos > 0 ? this.cars[order[pos - 1]] : null;
      const behind = pos < order.length - 1 ? this.cars[order[pos + 1]] : null;
      const gapAhead = ahead ? Math.max(0, ((ahead.totalProgress - p.totalProgress) * this.track.totalLen) / 55) : null;
      const gapBehind = behind ? Math.max(0, ((p.totalProgress - behind.totalProgress) * this.track.totalLen) / 55) : null;
      const drsTxt = gapAhead !== null && gapAhead < 1.0 ? " DRS available!" : "";
      reply =
        gapAhead === null
          ? `You lead the race.${gapBehind !== null ? ` Gap behind +${gapBehind.toFixed(1)}s.` : ""}`
          : `Gap ahead +${gapAhead.toFixed(1)}s.${drsTxt}${gapBehind !== null ? ` Behind +${gapBehind.toFixed(1)}s.` : ""}`;
    } else {
      const effLaps = Math.max(1, this.totalLaps >= 100 ? 20 : this.totalLaps);
      const rem = Math.max(0.2, effLaps - p.totalProgress);
      const delta = (p.fuel / 100) * effLaps - rem;
      const mixRec = delta < -0.2 ? "switch to LEAN" : delta > 0.6 ? "RICH available" : "hold STD";
      reply = `Fuel ${Math.round(p.fuel)}% (${delta >= 0 ? "+" : ""}${delta.toFixed(1)} laps), ${mixRec}. ERS at ${Math.round(p.ers)}%.`;
    }
    this.sound.playRadioBeep(true);
    this.announceRadio(reply);
    this.sound.playRadioBeep(false);
  }

  private startVoiceRadio(): void {
    this.sound.unlock();
    this.radioMenuOpen = false;
    this.cockpitTab = "radio";
    this.cockpitCollapsed = false;
    this.syncCockpitTabs();
    useTelemetryStore.getState().setMfdTab("radio");
    this.sound.playRadioBeep(true);
    if (typeof window !== "undefined" && !window.isSecureContext) {
      this.radioStatus = "mic_blocked";
      this.radioStatusText = "MIC BLOCKED (INSECURE) — USE PRE-DEFINED OR TYPE";
      this.syncRadioUi();
      return;
    }
    this.startEngineerVoiceListen();
  }

  private stopVoiceRadio(): void {
    if (this.activeRecognition) {
      try {
        this.activeRecognition.stop();
      } catch {
        // Ignore
      }
    }
    if (this.engineerListening) {
      this.sound.playRadioBeep(false);
    }
  }

  private async queryAiRaceEngineer(question: string): Promise<void> {
    const q = question.trim();
    if (!q) return;
    this.sound.unlock();
    this.radioStatus = "thinking";
    this.radioStatusText = "ENGINEER THINKING...";
    this.syncRadioUi();

    const p = this.cars[this.playerIdx];
    const order = sortStandings(this.cars);
    const pos = Math.max(1, order.indexOf(this.playerIdx) + 1);
    const wxSnap = this.wx?.snapshot();
    const effLaps = Math.max(1, this.totalLaps >= 100 ? 20 : this.totalLaps);
    const rem = Math.max(0.2, effLaps - (p?.totalProgress ?? 0));
    const telemetry = p
      ? {
          pos,
          lap: p.lap,
          totalLaps: this.totalLaps,
          tyre: p.tireCompound,
          wearPct: Math.round(p.tireWear),
          tempsC: [Math.round(p.tireTemps.fl), Math.round(p.tireTemps.fr), Math.round(p.tireTemps.rl), Math.round(p.tireTemps.rr)],
          frontWingDmgPct: Math.round(p.frontWingDamage * 100),
          rearWingDmgPct: Math.round(p.rearWingDamage * 100),
          fuelPct: Math.round(p.fuel),
          fuelDeltaLaps: Number((((p.fuel / 100) * effLaps) - rem).toFixed(1)),
          ersPct: Math.round(p.ers),
          weather: this.weather,
          wetnessPct: Math.round(wxSnap?.wetnessPct ?? 0),
          forecast: this.wx?.forecastText() ?? "Clear",
          flag: this.raceControlManager.phase,
        }
      : {};

    const sysPrompt =
      "You are an authentic F1 Race Engineer talking over team radio. Reply in 1-2 short, calm, technical sentences using ONLY the live telemetry provided. " +
      "If the driver asks to pit/box or change compound, append an action tag at the end: [BOX], [STAY_OUT], or [TIRE:SOFT|MEDIUM|HARD|INTER|WET]. " +
      `Live telemetry: ${JSON.stringify(telemetry)}`;

    try {
      const res = await fetch("/api/engineer", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: AbortSignal.timeout(7000),
        body: JSON.stringify({
          messages: [
            { role: "system", content: sysPrompt },
            { role: "user", content: q },
          ],
          temperature: 0.4,
          max_tokens: 140,
        }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = (await res.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      const raw = String(data.choices?.[0]?.message?.content ?? "").trim();
      if (!raw) throw new Error("Empty reply");

      let reply = raw;
      if (p) {
        if (/\[BOX\]/i.test(reply)) p.pitRequested = true;
        if (/\[STAY_OUT\]/i.test(reply)) p.pitRequested = false;
        const tireMatch = reply.match(/\[TIRE:(SOFT|MEDIUM|HARD|INTER|WET)\]/i);
        if (tireMatch) {
          const comp = tireMatch[1].toLowerCase() as TireCompound;
          this.setPitCompound(comp);
        }
      }
      reply = reply.replace(/\[(BOX|STAY_OUT|TIRE:[A-Z]+)\]/gi, "").trim();
      this.radioStatus = "standby";
      this.radioStatusText = "";
      this.syncRadioUi();
      this.announceRadio(reply);
      this.sound.playRadioBeep(false);
    } catch {
      // Graceful local telemetry fallback so Team Radio never dead-ends offline / without API key
      this.radioStatus = "standby";
      this.radioStatusText = "";
      this.syncRadioUi();
      if (/weather|rain|wet|inter/i.test(q)) {
        this.executeRadioCommand(2);
      } else if (/tyre|tire|wear|damage|wing/i.test(q)) {
        this.executeRadioCommand(3);
      } else if (/gap|drs|behind|ahead|pace/i.test(q)) {
        this.executeRadioCommand(4);
      } else if (/fuel|ers|battery|energy/i.test(q)) {
        this.executeRadioCommand(5);
      } else {
        this.handleEngineerVoiceCommand(q);
      }
    }
  }

  private startEngineerVoiceListen(): void {
    this.engineerRadio.classList.remove("hidden");
    this.engineerTimer = 14.0;
    this.syncEngineerPersonaUI();

    const micBtn = document.getElementById("engineer-mic-btn");
    const heardEl = document.getElementById("engineer-heard");

    // Cancel ongoing speech synthesis so the engineer doesn't trigger the mic
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Ignore
      }
    }

    type SpeechRecEvent = {
      resultIndex?: number;
      results: ArrayLike<{ isFinal?: boolean; length: number; [k: number]: { transcript: string } }>;
    };
    type SpeechRecInstance = {
      lang: string;
      interimResults: boolean;
      maxAlternatives: number;
      onresult: ((ev: SpeechRecEvent) => void) | null;
      onerror: ((ev: { error?: string }) => void) | null;
      onend: (() => void) | null;
      start: () => void;
      stop: () => void;
      abort: () => void;
    };
    const win = window as unknown as {
      SpeechRecognition?: new () => SpeechRecInstance;
      webkitSpeechRecognition?: new () => SpeechRecInstance;
    };
    const SpeechRec = win.SpeechRecognition ?? win.webkitSpeechRecognition;
    if (!SpeechRec || this.preferOfflineSpeech) {
      this.radioStatus = "mic_blocked";
      this.radioStatusText = "MIC UNAVAILABLE — USE PRE-DEFINED OR TYPE";
      this.syncRadioUi();
      return;
    }

    // Pressing E again while listening cleanly stops the active session
    if (this.engineerListening && this.activeRecognition) {
      try {
        this.activeRecognition.stop();
      } catch {
        // Ignore
      }
      return;
    }

    const rec = new SpeechRec();
    rec.lang = "en-US";
    rec.interimResults = true;
    rec.maxAlternatives = 3;
    this.activeRecognition = rec;
    this.engineerListening = true;
    this.radioStatus = "listening";
    this.radioStatusText = "TRANSMITTING...";
    this.syncRadioUi();
    let handledFinal = false;
    let latestTranscript = "";
    let lastErr: string | null = null;

    if (micBtn) {
      micBtn.textContent = "🎤 LISTENING...";
      micBtn.classList.add("listening");
    }
    if (heardEl) heardEl.textContent = 'Listening... say "Box Box", "Stay Out", "Softs", "Hammer Time"';

    const resetMic = (status: "standby" | "mic_blocked" = "standby", statusText = "") => {
      this.engineerListening = false;
      this.activeRecognition = null;
      this.radioStatus = status;
      this.radioStatusText = statusText;
      this.syncRadioUi();
      if (micBtn) {
        micBtn.textContent = "🎤 Listen (E)";
        micBtn.classList.remove("listening");
      }
    };

    rec.onresult = (ev) => {
      const startIdx = ev.resultIndex ?? 0;
      let picked = "";
      let isFinal = false;
      for (let i = startIdx; i < ev.results.length; i++) {
        const res = ev.results[i];
        if (res?.isFinal) isFinal = true;
        if (res) {
          for (let k = 0; k < res.length; k++) {
            const t = (res[k]?.transcript ?? "").trim();
            if (/\bbox\b|\bpit\b/i.test(t)) {
              picked = t;
              break;
            }
            if (!picked && t) picked = t;
          }
        }
      }
      if (picked) {
        latestTranscript = picked;
        if (heardEl) heardEl.textContent = isFinal ? `Heard: "${picked}"` : `Listening: "${picked}..."`;
      }
      if (isFinal && picked && !handledFinal) {
        handledFinal = true;
        resetMic();
        void this.queryAiRaceEngineer(picked);
      }
    };
    rec.onerror = (ev) => {
      const err = ev?.error ?? "unknown";
      lastErr = err;
      const blocked = err === "not-allowed" || err === "service-not-allowed" || err === "audio-capture";
      resetMic(
        blocked ? "mic_blocked" : "standby",
        blocked ? "MIC BLOCKED — USE PRE-DEFINED OR TYPE" : ""
      );
      if (!heardEl) return;
      if (err === "not-allowed" || err === "service-not-allowed") {
        if (err === "service-not-allowed") {
          this.preferOfflineSpeech = true;
          void this.startOfflineVoiceListen();
          return;
        }
        heardEl.textContent = "Mic permission blocked — allow microphone in browser settings";
      } else if (err === "network") {
        // Brave blocks Google's Web Speech cloud — automatically switch to local Whisper WASM!
        this.preferOfflineSpeech = true;
        heardEl.textContent = "Cloud speech blocked — switching to offline on-device voice...";
        void this.startOfflineVoiceListen();
        return;
      } else if (err === "audio-capture") {
        heardEl.textContent = "No microphone detected — check system input device";
      } else if (err === "no-speech") {
        heardEl.textContent = "No speech heard — press E and speak clearly, or tap a command";
      } else {
        heardEl.textContent = `Mic error (${err}) — press E to retry or tap a command`;
      }
    };
    rec.onend = () => {
      const fallback = !handledFinal && !lastErr ? latestTranscript : "";
      if (!lastErr) resetMic();
      if (fallback) {
        handledFinal = true;
        void this.queryAiRaceEngineer(fallback);
      }
    };
    try {
      rec.start();
    } catch {
      resetMic();
      if (heardEl) heardEl.textContent = "Could not start mic — press E again or tap a command";
    }
  }

  private async startOfflineVoiceListen(): Promise<void> {
    this.engineerRadio.classList.remove("hidden");
    this.engineerTimer = 14.0;
    this.syncEngineerPersonaUI();

    const micBtn = document.getElementById("engineer-mic-btn");
    const heardEl = document.getElementById("engineer-heard");

    if (this.localSpeech.isRecording) {
      this.localSpeech.stopEarly();
      return;
    }
    if (this.engineerListening) return;

    this.engineerListening = true;
    if (micBtn) {
      micBtn.textContent = "🎤 SPEAK (OFFLINE)";
      micBtn.classList.add("listening");
    }

    try {
      const transcript = await this.localSpeech.listenOnce((msg) => {
        if (heardEl) heardEl.textContent = msg;
      });
      this.engineerListening = false;
      if (micBtn) {
        micBtn.textContent = "🎤 Listen (E)";
        micBtn.classList.remove("listening");
      }
      if (transcript) {
        if (heardEl) heardEl.textContent = `Heard (Offline): "${transcript}"`;
        this.handleEngineerVoiceCommand(transcript);
      } else if (heardEl) {
        heardEl.textContent = "No clear words detected — press E to retry or tap a command";
      }
    } catch (err) {
      this.engineerListening = false;
      if (micBtn) {
        micBtn.textContent = "🎤 Listen (E)";
        micBtn.classList.remove("listening");
      }
      const msg = err instanceof Error ? err.message : "Offline voice failed";
      if (heardEl) heardEl.textContent = `${msg} — tap any command below`;
    }
  }

  private handleEngineerVoiceCommand(spoken: string): void {
    const p = this.cars[this.playerIdx];
    const heardEl = document.getElementById("engineer-heard");
    if (heardEl) heardEl.textContent = `Command: "${spoken}"`;
    const cmd = RaceEngineerAI.parseVoiceCommand(spoken);

    if (p) {
      if (cmd.action === "box") {
        p.pitRequested = true;
        this.announceRadio(RaceEngineerAI.confirmAction(cmd, this.engineerPersona));
        return;
      }
      if (cmd.action === "stay_out") {
        p.pitRequested = false;
        this.announceRadio(RaceEngineerAI.confirmAction(cmd, this.engineerPersona));
        return;
      }
      if (cmd.action === "set_tire") {
        this.setPitCompound(cmd.compound);
        this.announceRadio(RaceEngineerAI.confirmAction(cmd, this.engineerPersona, cmd.compound));
        return;
      }
      if (cmd.action === "repair_wing") {
        this.repairWingMode = cmd.mode;
        p.requestPitRepair(cmd.mode);
        this.pwRepValEl.textContent = cmd.mode;
        this.announceRadio(RaceEngineerAI.confirmAction(cmd, this.engineerPersona));
        return;
      }
      if (cmd.action === "wing_adjust") {
        const cur = this.pitWingTarget ?? this.playerSetup.downforce;
        const next = Math.max(1, Math.min(10, cur + cmd.delta));
        this.setPitWing(next);
        this.announceRadio(RaceEngineerAI.confirmAction(cmd, this.engineerPersona, undefined, String(next)));
        return;
      }
      if (cmd.action === "brake_bias") {
        const nextBias = Math.max(52, Math.min(62, this.playerSetup.brakeBias + cmd.delta));
        this.playerSetup.brakeBias = nextBias;
        p.setup.brakeBias = nextBias;
        this.syncSetupUI();
        this.announceRadio(RaceEngineerAI.confirmAction(cmd, this.engineerPersona, undefined, String(nextBias)));
        return;
      }
      if (cmd.action === "push") {
        this.playerSetup.ersLevel = 3;
        this.playerSetup.fuelMix = "rich";
        p.setup.ersLevel = 3;
        p.setup.fuelMix = "rich";
        this.syncSetupUI();
        this.announceRadio(RaceEngineerAI.confirmAction(cmd, this.engineerPersona));
        return;
      }
      if (cmd.action === "balanced") {
        this.playerSetup.ersLevel = 2;
        this.playerSetup.fuelMix = "standard";
        p.setup.ersLevel = 2;
        p.setup.fuelMix = "standard";
        this.syncSetupUI();
        this.announceRadio(RaceEngineerAI.confirmAction(cmd, this.engineerPersona));
        return;
      }
      if (cmd.action === "save") {
        this.playerSetup.ersLevel = 1;
        this.playerSetup.fuelMix = "lean";
        p.setup.ersLevel = 1;
        p.setup.fuelMix = "lean";
        this.syncSetupUI();
        this.announceRadio(RaceEngineerAI.confirmAction(cmd, this.engineerPersona));
        return;
      }
      if (cmd.action === "traction") {
        this.playerSetup.tractionAssist = cmd.level;
        p.setup.tractionAssist = cmd.level;
        this.syncSetupUI();
        this.announceRadio(RaceEngineerAI.confirmAction(cmd, this.engineerPersona));
        return;
      }
      if (cmd.action === "tow") {
        this.teammateTow = true;
        for (const c of this.cars) c.teammateTow = true;
        this.announceRadio(RaceEngineerAI.confirmAction(cmd, this.engineerPersona));
        return;
      }
      if (cmd.action === "camera") {
        this.cameraRig.cycleMode();
        this.announceRadio(RaceEngineerAI.confirmAction(cmd, this.engineerPersona));
        return;
      }
      if (cmd.action === "quiet") {
        this.announceRadio(RaceEngineerAI.confirmAction(cmd, this.engineerPersona));
        this.engineerTimer = 1.6;
        return;
      }
    }
    this.talkToEngineer(spoken);
  }

  private talkToEngineer(question?: string): void {
    const p = this.cars[this.playerIdx];
    if (!p) return;
    const order = sortStandings(this.cars);
    const pos = order.indexOf(this.playerIdx) + 1;
    let gapAheadSecs: number | null = null;
    let gapBehindSecs: number | null = null;
    if (pos > 1) {
      const ahead = this.cars[order[pos - 2]];
      if (ahead) {
        const dp = Math.max(0, ahead.totalProgress - p.totalProgress);
        gapAheadSecs = (dp * this.track.totalLen) / Math.max(Math.abs(p.speed), 35);
      }
    }
    if (pos < order.length) {
      const behind = this.cars[order[pos]];
      if (behind) {
        const dp = Math.max(0, p.totalProgress - behind.totalProgress);
        gapBehindSecs = (dp * this.track.totalLen) / Math.max(Math.abs(p.speed), 35);
      }
    }

    const msg = RaceEngineerAI.generateMessage({
      player: p,
      position: pos,
      totalCars: this.cars.length,
      lap: p.lap,
      totalLaps: this.totalLaps,
      weather: this.weather,
      sessionKind:
        this.phase.kind === "garage"
          ? "garage"
          : this.currentMeta().isTimed
            ? "timed"
            : "race",
      gapAheadSecs,
      gapBehindSecs,
      flagStatus: this.raceControl.flag,
      safetyCarActive: this.safetyCar.active,
      vscActive: this.vscTimer > 0,
      bestLapSecs: p.bestLap,
      question,
      persona: this.engineerPersona,
    });

    if (question && question.trim().length > 0 && this.engineerService.groq.connected && this.engineerService.groq.modelAvailable) {
      const snap = this.buildEngineerTelemetry(p, pos, gapAheadSecs, gapBehindSecs);
      this.engineerService.pushTelemetry(snap, this.engineerPersona, {
        ...this.radioVoice,
        persona: this.engineerPersona,
      });
      const radMsgEl = document.getElementById("rad-msg");
      if (radMsgEl) radMsgEl.textContent = "Thinking...";
      void this.engineerService
        .askDriverQuestion(
          question,
          this.engineerPersona,
          msg,
          { ...this.radioVoice, persona: this.engineerPersona },
          (partial) => {
            if (radMsgEl && partial) radMsgEl.textContent = partial;
          }
        )
        .then((res) => {
          this.announceRadio(res.text);
        });
      return;
    }

    this.announceRadio(msg);
  }

  private buildEngineerTelemetry(
    p: Car,
    pos: number,
    gapAheadSecs: number | null,
    gapBehindSecs: number | null
  ): EngineerTelemetrySnapshot {
    const estLife = estimateRemainingLifeLaps(p.tireCompound, p.tireWear, this.weather);
    return {
      timestampMs: Date.now(),
      flag: normalizeFlag(this.raceControl.flag, this.safetyCar.active, this.vscTimer > 0),
      safetyCarActive: this.safetyCar.active,
      vscActive: this.vscTimer > 0,
      vehicle: {
        speedKmh: Math.max(0, p.displayKmh()),
        rpmRatio: p.rpmRatio(),
        gear: p.gear(),
        throttlePct: Math.round(p.throttlePct),
        brakePct: Math.round(p.brakePct),
        engineTempC: p.engineTemp,
        brakeTempC: p.brakeTemp,
        frontWingDamagePct: p.frontWingDamage * 100,
        rearWingDamagePct: p.rearWingDamage * 100,
        suspensionDamagePct: p.suspensionDamage * 100,
        fuelPct: p.fuel,
      },
      tyres: {
        compound: p.tireCompound,
        nextCompound: p.nextTireCompound,
        wearPct: p.tireWear,
        flTempC: p.tireTemps.fl,
        frTempC: p.tireTemps.fr,
        rlTempC: p.tireTemps.rl,
        rrTempC: p.tireTemps.rr,
        flWearPct: p.tireWearCorners.fl,
        frWearPct: p.tireWearCorners.fr,
        rlWearPct: p.tireWearCorners.rl,
        rrWearPct: p.tireWearCorners.rr,
        pressurePsi: null,
        estimatedLifeLaps: estLife,
      },
      race: {
        sessionKind:
          this.phase.kind === "garage"
            ? "garage"
            : this.currentMeta().isTimed
              ? "timed"
              : "race",
        lap: Math.max(1, p.lap),
        totalLaps: Math.max(1, this.totalLaps),
        position: Math.max(1, pos),
        totalCars: Math.max(1, this.cars.length),
        gapToLeaderSecs: null,
        gapAheadSecs,
        gapBehindSecs,
        lastLapSecs: p.lastLap ?? null,
        bestLapSecs: p.bestLap ?? null,
        sectorTimesSecs: [null, null, null],
        penaltySecs: p.penaltySeconds,
        pitRequested: p.pitRequested,
        inPitLane: p.inPitLane,
        pitStopsCompleted: p.pitStopsCompleted,
      },
      ers: {
        batteryPct: p.ers,
        deploymentMode: p.setup.ersLevel,
        boosting: p.boosting,
        harvesting: null,
        batteryTempC: null,
      },
      env: {
        weather: this.weather,
        airTempC: Math.round(this.wxNow().condition.airC),
        trackTempC: Math.round(this.wxNow().condition.trackC),
        rainIntensityPct: Math.round(this.wxNow().condition.rain * 100),
        trackGripPct: null,
        forecast: null,
        windSpeedKmh: null,
      },
    };
  }

  private initAiRaceEngineer(): void {
    const statusPill = document.getElementById("rad-ai-status");
    const historyEl = document.getElementById("rad-history");
    const muteBtn = document.getElementById("rad-mute-btn");
    const askInput = document.getElementById("rad-ask-input") as HTMLInputElement | null;
    const askBtn = document.getElementById("rad-ask-btn");
    const keyInput = document.getElementById("rad-groq-key-input") as HTMLInputElement | null;
    const keyBtn = document.getElementById("rad-groq-key-btn");

    const renderStatus = () => {
      if (!statusPill) return;
      const st = this.engineerService.getStatus();
      statusPill.classList.toggle("online", st.groqConnected && st.modelAvailable && !st.thinking);
      statusPill.classList.toggle("thinking", st.thinking);
      statusPill.classList.toggle("offline", !(st.groqConnected && st.modelAvailable) && !st.thinking);
      statusPill.textContent = st.thinking
        ? "THINKING"
        : st.groqConnected && st.modelAvailable
          ? "GROQ"
          : "LOCAL";
      statusPill.title = st.groqConnected
        ? `Groq connected (${st.mode}: ${st.modelName})`
        : "Offline fallback — configure GROQ_API_KEY on server or enter key below";
      if (muteBtn) muteBtn.textContent = st.muted ? "Unmute" : "Mute";
    };

    const renderHistory = () => {
      if (!historyEl) return;
      const items = this.engineerService.getHistory().slice(0, 3);
      historyEl.innerHTML = items
        .map(
          (m) =>
            `<div class="rad-history-item${m.source === "groq" ? " groq" : ""}" title="${m.text.replace(/"/g, "&quot;")}">${m.source === "groq" ? "AI" : "RC"}: ${m.text}</div>`
        )
        .join("");
    };

    this.engineerService.on("engineer:status", renderStatus);
    this.engineerService.on("engineer:message", renderHistory);
    this.engineerService.on("engineer:warning", (w) => {
      if (this.phase.kind === "active") {
        this.announceRadio(w.message);
      }
    });

    muteBtn?.addEventListener("click", () => {
      const next = !this.engineerService.getStatus().muted;
      this.engineerService.setMuted(next);
      this.radioVoice.enabled = !next;
      renderStatus();
    });

    const submitAsk = () => {
      const q = (askInput?.value ?? "").trim();
      if (!q) return;
      if (askInput) askInput.value = "";
      this.talkToEngineer(q);
    };
    askBtn?.addEventListener("click", submitAsk);
    askInput?.addEventListener("keydown", (ev) => {
      ev.stopPropagation();
      if (ev.key === "Enter") submitAsk();
    });

    const saveGroqKey = () => {
      const k = (keyInput?.value ?? "").trim();
      this.engineerService.setGroqApiKey(k);
      if (keyInput) keyInput.value = "";
      renderStatus();
    };
    keyBtn?.addEventListener("click", saveGroqKey);
    keyInput?.addEventListener("keydown", (ev) => {
      ev.stopPropagation();
      if (ev.key === "Enter") saveGroqKey();
    });

    void this.engineerService.probeGroq().then(renderStatus);
    renderStatus();
  }

  private triggerRedFlag(msg: string): void {
    this.redFlagTimer = 18;
    this.safetyCar.recall();
    
    this.vscTimer = 0;
    // Steps 1-4: stop racing, return all cars to designated pit-lane area, apply FIA repairs & fresh tires
    const recTire: TireCompound =
      this.weather === "wet" ? "wet" : this.weather === "damp" ? "inter" : "medium";
    for (const c of this.cars) {
      c.placeInGarage(this.track);
      c.frontWingDamage = 0;
      c.rearWingDamage = 0;
      c.suspensionDamage = 0;
      c.tireWear = 100;
      c.tireWearCorners = { fl: 100, fr: 100, rl: 100, rr: 100 };
      c.brakeTemp = 240;
      c.ers = Math.min(c.ers + 40, 100);
      if (!c.isPlayer) {
        c.setTireCompound(recTire);
      }
    }
    this.syncRedFlagTireButtons();
    this.overlayRedFlag.classList.remove("hidden");
    this.announceRadio(msg);
  }

  private syncRedFlagTireButtons(): void {
    const pCar = this.cars[this.playerIdx];
    const current = pCar?.tireCompound ?? this.nextPitTire;
    document.querySelectorAll<HTMLElement>("[data-rf-tire]").forEach((btn) => {
      const active = btn.dataset.rfTire === current;
      btn.style.borderColor = active ? "#facc15" : "";
      btn.style.background = active ? "rgba(250, 204, 21, 0.22)" : "";
    });
  }

  private restartFromRedFlag(): void {
    this.redFlagTimer = 0;
    this.redFlagCooldown = 45;
    this.overlayRedFlag.classList.add("hidden");
    const isHeavyWet = this.weather === "wet";
    const restartStyle: "standing" | "rolling" = isHeavyWet ? "rolling" : "standing";
    this.raceControlManager.resumeFromRedFlag(restartStyle);

    // Step 6: Standing restart on grid (dry/damp) or Rolling Start behind SC (heavy wet)
    const order = sortStandings(this.cars);
    order.forEach((carIdx, gridSlot) => {
      const car = this.cars[carIdx];
      const { progress: prog, lateral: lat } = gridSlotPosition(gridSlot, this.track.totalLen);
      const pt = this.track.pointAtProgress(prog);
      car.x = pt.x + pt.nx * lat;
      car.z = pt.z + pt.nz * lat;
      car.yaw = Math.atan2(-pt.tz, pt.tx);
      if (isHeavyWet) {
        car.vx = pt.tx * 28;
        car.vz = pt.tz * 28;
        car.speed = 28;
      } else {
        car.vx = 0;
        car.vz = 0;
        car.speed = 0;
      }
      car.pitting = false;
      car.pitStage = "none";
      car.syncTransform();
    });
    if (this.engine) {
      const p = this.cars[this.playerIdx];
      this.cameraRig.snap(this.engine.camera, p.x, p.z, p.yaw);
    }
    if (isHeavyWet) {
      const leaderProg = this.cars[order[0]]?.totalProgress ?? 0;
      this.raceControlManager.triggerSafetyCar(leaderProg, 16);
      this.safetyCar.deploy(this.track, leaderProg, 16);
      this.phase = { kind: "active" };
      this.announceRadio("Green flag! Heavy wet conditions — rolling restart behind Safety Car.");
    } else {
      this.phase = { kind: "countdown", remaining: 3.0 };
      this.announceRadio("Green flag! Standing restart — watch the lights!");
    }
  }

  private abandonFromRedFlag(): void {
    this.redFlagTimer = 0;
    this.redFlagCooldown = 45;
    this.overlayRedFlag.classList.add("hidden");
    this.announceRadio("Race abandoned under Red Flag. Final classification confirmed.");
    this.finishCurrentSession();
  }

  private getGridForecastSummary(): {
    surfaceLabel: string;
    surfaceKey: "dry" | "damp" | "wet" | "drying";
    liveIcon: string;
    overallRainPct: number;
    modeTag: string;
    accuracyTag: string;
    hint: string;
    rainLap: number | null;
    dryLap: number | null;
    slots: Array<{ label: string; icon: string; rainPct: number; state: string }>;
  } {
    const wx = this.wxNow();
    const c = wx.condition;
    const forecasts = wx.forecast();
    const laps = Math.max(1, this.totalLaps);
    const raceMins = this.currentSession() === "sprint_race" ? 35 : 95;
    const isDrying = c.rain < 0.05 && c.wetness > 0.15;
    const surfaceKey: "dry" | "damp" | "wet" | "drying" =
      this.weather === "wet"
        ? "wet"
        : isDrying
          ? "drying"
          : this.weather === "damp"
            ? "damp"
            : "dry";
    const surfaceLabel =
      surfaceKey === "wet"
        ? "WET"
        : surfaceKey === "drying"
          ? "DRYING LINE"
          : surfaceKey === "damp"
            ? "DAMP"
            : "DRY";

    const modeTag =
      this.weatherMode === "chaos"
        ? "CHAOS"
        : this.weatherMode === "random"
          ? "DYNAMIC"
          : "FIXED";
    const accuracyTag = this.forecastAccuracy === "perfect" ? "EXACT" : "APPROX";

    const windowIcon = (rainPct: number, heavy: boolean, wetStart: boolean) => {
      if (heavy && rainPct >= 40) return "⛈️";
      if (rainPct >= 35 || (wetStart && rainPct >= 20)) return "🌧️";
      if (rainPct >= 15 || wetStart) return "⛅";
      return "☀️";
    };

    const fracs = [0, 0.5, 0.92];
    const labels = [
      "L1",
      `L${Math.max(1, Math.min(laps, Math.ceil(laps * 0.5)))}`,
      `L${laps}`,
    ];
    let rainLap: number | null = null;
    let dryLap: number | null = null;
    const slots = fracs.map((frac, idx) => {
      const tMin = frac * raceMins;
      let rainPct = idx === 0 ? Math.round(c.rain * 100) : 0;
      let heavy = idx === 0 && c.rain > 0.55;
      for (const f of forecasts) {
        if (tMin >= f.inMins - 6 && tMin <= f.endsInMins + 4) {
          rainPct = Math.max(rainPct, Math.round(f.probability * 100));
          if (f.heavy) heavy = true;
        }
      }
      if (idx === 0 && rainPct === 0) {
        rainPct =
          surfaceKey === "wet"
            ? 90
            : surfaceKey === "damp"
              ? 45
              : wx.weekend.days.sun.rainChancePct > 0
                ? Math.min(25, wx.weekend.days.sun.rainChancePct)
                : 0;
      }
      if (idx > 0 && surfaceKey !== "dry" && rainPct < 35 && dryLap === null) {
        dryLap = Math.max(2, Math.min(laps, Math.round(frac * laps)));
      }
      if (idx > 0 && surfaceKey === "dry" && rainPct >= 35 && rainLap === null) {
        rainLap = Math.max(2, Math.min(laps, Math.round(frac * laps)));
      }
      const state =
        heavy && rainPct >= 40
          ? "Storm"
          : rainPct >= 35
            ? "Rain"
            : idx === 0 && surfaceKey === "drying"
              ? "Drying"
              : idx === 0 && surfaceKey === "damp"
                ? "Damp"
                : rainPct >= 15
                  ? "Cloudy"
                  : "Clear";
      return {
        label: labels[idx],
        icon: windowIcon(rainPct, heavy, idx === 0 && surfaceKey !== "dry"),
        rainPct,
        state,
      };
    });

    const liveIcon =
      surfaceKey === "wet"
        ? c.rain > 0.55
          ? "⛈️"
          : "🌧️"
        : surfaceKey === "damp" || surfaceKey === "drying"
          ? "⛅"
          : "☀️";
    const overallRainPct = Math.max(
      slots[0].rainPct,
      forecasts[0] ? Math.round(forecasts[0].probability * 100) : wx.weekend.days.sun.rainChancePct
    );

    const hint =
      surfaceKey === "wet"
        ? dryLap !== null
          ? `Wets required • Inter/Slick window ~L${dryLap}`
          : "Wets required — heavy standing water"
        : surfaceKey === "drying"
          ? `Drying track • Slicks expected ~L${dryLap ?? Math.min(laps, 2)}`
          : surfaceKey === "damp"
            ? dryLap !== null
              ? `Inters now • Slicks ~L${dryLap}`
              : "Intermediates optimal"
            : rainLap !== null
              ? `Intermediates expected ~Lap ${rainLap}`
              : "Slicks Optimal";

    return {
      surfaceLabel,
      surfaceKey,
      liveIcon,
      overallRainPct,
      modeTag,
      accuracyTag,
      hint,
      rainLap,
      dryLap,
      slots,
    };
  }

  private buildGridBriefingStrategy(): string {
    const laps = Math.max(1, this.totalLaps);
    const midPit = Math.max(1, Math.min(Math.max(1, laps - 1), Math.round(laps * 0.5)));
    const startName = (this.briefingTire ?? "soft").toUpperCase();
    const wx = this.getGridForecastSummary();
    const mandatory = this.raceRules.mandatoryPit;

    if (wx.surfaceKey === "wet") {
      if (wx.dryLap !== null) {
        return `Wet Start: Start ${startName} → Watch drying line to INTER (~L${wx.dryLap}).`;
      }
      return mandatory
        ? `Heavy Wet: Start WET → Box Lap ${midPit} for fresh WET/INTER.`
        : `Heavy Wet: Start WET — stay out unless track dries.`;
    }
    if (wx.surfaceKey === "damp" || wx.surfaceKey === "drying") {
      if (wx.dryLap !== null) {
        return `Drying Crossover: Start INTER → Box Lap ${wx.dryLap} for MEDIUM.`;
      }
      return mandatory
        ? `Damp Track: Start INTER → Box Lap ${midPit} for fresh INTER.`
        : `Damp Track: Start INTER — hold track position on damp tarmac.`;
    }
    if (wx.rainLap !== null) {
      return `Weather Crossover: Start ${startName} → Box Lap ${wx.rainLap} for INTER.`;
    }
    const nextComp = this.briefingTire === "medium" ? "SOFT" : this.briefingTire === "hard" ? "SOFT" : "MEDIUM";
    if (laps <= 3) {
      return mandatory
        ? `Mandatory 1-Stop: Start ${startName} → Box Lap ${Math.max(2, laps - 1)} for ${nextComp}.`
        : `${laps}-Lap Sprint: Start ${startName} — no-stop to the flag.`;
    }
    return mandatory
      ? `Dry 1-Stop: Start ${startName} → Box Lap ${midPit} for ${nextComp}.`
      : `Dry Race: Start ${startName} — optional pit around Lap ${midPit} (${nextComp}).`;
  }

  private syncBriefingWeather(): void {
    const wx = this.wxNow();
    const c = wx.condition;
    const info = this.getGridForecastSummary();
    if (this.gbTvEnv) {
      this.gbTvEnv.textContent = `${info.liveIcon} ${info.surfaceLabel} • TRACK ${Math.round(c.trackC)}°C • AIR ${Math.round(c.airC)}°C`;
    }
    const slotsHtml = info.slots
      .map(
        (s, i) =>
          `${i > 0 ? `<span class="gb-wx-arrow">→</span>` : ""}` +
          `<div class="gb-wx-slot">` +
          `<span class="gb-wx-lap">${s.label}</span>` +
          `<span class="gb-wx-icon" aria-label="${s.state}">${s.icon}</span>` +
          `<span class="gb-wx-pct">${s.rainPct}%</span>` +
          `</div>`
      )
      .join("");
    this.gbWeatherInfo.innerHTML =
      `<div class="gb-wx-head">` +
      `<span class="gb-wx-state is-${info.surfaceKey}">${info.surfaceLabel} • ${info.overallRainPct}% RAIN</span>` +
      `<span class="gb-wx-mode">${info.modeTag} • ${info.accuracyTag}</span>` +
      `</div>` +
      `<div class="gb-wx-timeline">${slotsHtml}</div>` +
      `<div class="gb-wx-hint">${info.hint}</div>`;
  }

  private openGridBriefing(): void {
    const climate = getRegionalClimate(this.track.spec.id);
    const sessionTag = document.getElementById("gb-session-tag");
    if (sessionTag) {
      sessionTag.textContent = this.currentSession() === "sprint_race" ? "GRID / SPRINT" : "GRID / RACE";
    }
    this.gbCircuitTitle.textContent = `${this.track.spec.name} — ${climate.regionName}`;
    this.gbTrackInfo.textContent =
      `${climate.realLengthKm.toFixed(3)} km • ${this.totalLaps} Laps • ` +
      `${this.track.spec.drsZones.length} DRS Zone${this.track.spec.drsZones.length === 1 ? "" : "s"} • 60 km/h Pit Limit`;
    this.syncBriefingWeather();
    // Auto-match starting compound to weather if mismatch
    const pCar = this.cars[this.playerIdx];
    const startTire: TireCompound =
      this.weather === "wet"
        ? "wet"
        : this.weather === "damp"
          ? "inter"
          : this.briefingTire === "wet" || this.briefingTire === "inter"
            ? "soft"
            : this.briefingTire;
    this.briefingTire = startTire;
    if (pCar) pCar.setTireCompound(startTire);
    this.gbPitStrategy.textContent = this.buildGridBriefingStrategy();
    this.syncGridBriefingChoices();
    this.briefingCamMode = "orbit";
    document.querySelectorAll<HTMLElement>("[data-gb-cam]").forEach((b) => {
      b.classList.toggle("active", b.dataset.gbCam === "orbit");
    });
    this.renderGridBriefingTower();
    this.gbTimerEl.textContent = "10:00";
  }

  private renderGridBriefingTower(): void {
    if (!this.gbGridRows) return;
    const countEl = document.getElementById("gb-grid-count");
    if (countEl) {
      countEl.textContent = `${this.cars.length} CARS`;
    }
    let html = "";
    this.cars.forEach((c, idx) => {
      const hex = `#${c.colorHex.toString(16).padStart(6, "0")}`;
      const tSpec = TIRE_SPECS[c.tireCompound];
      const cleanName = c.name.replace(/^YOU\s*\((.+)\)$/i, "$1").replace(/\s*\(YOU\)$/i, "").trim();
      const nameHtml = c.isPlayer
        ? `<span class="tv-grid-name">${cleanName}<span class="tv-you-tag">YOU</span></span>`
        : `<span class="tv-grid-name">${cleanName}</span>`;
      html +=
        `<div class="tv-grid-row${c.isPlayer ? " is-player" : ""}">` +
        `<span class="tv-grid-pos">${idx + 1}</span>` +
        `<span class="tv-grid-stripe" style="background:${hex}"></span>` +
        nameHtml +
        `<span class="tv-grid-tire" style="background:${tSpec.cssColor}">${tSpec.short}</span>` +
        `</div>`;
    });
    this.gbGridRows.innerHTML = html;
  }

  private syncGridBriefingChoices(): void {
    document.querySelectorAll<HTMLElement>("[data-gb-tire]").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.gbTire === this.briefingTire);
    });
    document.querySelectorAll<HTMLElement>("[data-gb-style]").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.gbStyle === this.drivingStyle);
    });
    document.querySelectorAll<HTMLElement>("[data-gb-diff]").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.gbDiff === this.aiDifficulty);
    });
    document.querySelectorAll<HTMLElement>("[data-gb-weather]").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.gbWeather === this.weatherMode);
    });
    const sprintOn = !!(this.enabledSessions.sprint_quali && this.enabledSessions.sprint_race);
    const btnSprint = document.getElementById("btn-gb-sprint");
    if (btnSprint) {
      btnSprint.textContent = sprintOn ? "Sprint: ON" : "Sprint: OFF";
      btnSprint.classList.toggle("active", sprintOn);
    }
    const btnLine = document.getElementById("btn-gb-line");
    if (btnLine) {
      btnLine.classList.toggle("active", this.racingLineVisible);
      btnLine.setAttribute("aria-checked", this.racingLineVisible ? "true" : "false");
    }
    const btnPit = document.getElementById("btn-gb-pit");
    if (btnPit) {
      btnPit.classList.toggle("active", this.raceRules.mandatoryPit);
      btnPit.setAttribute("aria-checked", this.raceRules.mandatoryPit ? "true" : "false");
    }
    const isMpGuestGrid = Boolean(this.mpActiveRoom && !this.mpIsHost);
    document
      .querySelectorAll<HTMLButtonElement>("#overlay-grid-briefing .tv-control-strip button")
      .forEach((b) => {
        b.disabled = isMpGuestGrid;
      });
    const btnStart = document.getElementById("btn-gb-start") as HTMLButtonElement | null;
    if (btnStart) {
      btnStart.textContent = isMpGuestGrid
        ? "Waiting for Host..."
        : this.currentSession() === "sprint_race"
          ? "Start Sprint (Enter)"
          : "Start Race (Enter)";
      btnStart.disabled = isMpGuestGrid;
    }
    this.renderGridBriefingTower();
  }

  private getSprintLaps(): number {
    const baseLaps =
      this.raceRules.customLaps ??
      (this.gameMode === "simple_race"
        ? this.simpleLaps
        : this.gameMode === "creator"
          ? this.creatorProject.race.laps
          : this.gpLaps);
    return Math.max(1, Math.round(baseLaps / 2));
  }

  private applyAuthenticEngineSound(): void {
    const id = this.selectedCarId;
    if (this.vehicleClass === "f1") {
      this.sound.setEngineProfile(this.sound.f1EngineMode === "v8" ? "f1_v8" : "f1_v6_hybrid");
    } else if (this.vehicleClass === "endurance") {
      this.sound.setEngineProfile("endurance_proto");
    } else if (this.vehicleClass === "nascar") {
      this.sound.setEngineProfile("nascar_v8");
    } else if (this.vehicleClass === "rally") {
      if (id === "hinwil" || id === "detroit") {
        this.sound.setEngineProfile("rally_groupb_i5");
      } else {
        this.sound.setEngineProfile("rally_i4_turbo");
      }
    } else {
      // GT3 real-life engine architecture mapping
      if (id === "apex_rb") {
        this.sound.setEngineProfile("gt_flat6"); // Porsche 911 GT3 R
      } else if (id === "faenza" || id === "grove") {
        this.sound.setEngineProfile("gt_v10"); // Huracan / R8 LMS
      } else {
        this.sound.setEngineProfile("gt_v8"); // Ferrari, AMG, BMW, Mustang, Aston, Lexus, McLaren, Acura
      }
    }
  }

  private syncDamageModeButtons(): void {
    const mode = getDamageMode();
    document.querySelectorAll<HTMLElement>("[data-damage-mode]").forEach((btn) => {
      const active = btn.dataset.damageMode === mode;
      btn.classList.toggle("active", active);
      btn.setAttribute("aria-pressed", String(active));
    });
  }

  private focusTyresTabForDamage(): void {
    this.cockpitCollapsed = false;
    this.cockpitTab = "tyres";
    this.syncCockpitTabs();
  }

  private bindMobileControls(input: InputManager): void {
    document.querySelectorAll<HTMLButtonElement>("[data-touch-key]").forEach((btn) => {
      const code = btn.dataset.touchKey;
      if (!code) return;
      const activePointers = new Set<number>();
      const setState = (down: boolean): void => {
        btn.classList.toggle("mc-active", down);
        input.setVirtualHeld(code, down);
      };
      btn.addEventListener("pointerdown", (e) => {
        e.preventDefault();
        activePointers.add(e.pointerId);
        try {
          btn.setPointerCapture(e.pointerId);
        } catch {
          // Ignore browsers rejecting capture
        }
        setState(true);
      });
      const release = (e: PointerEvent): void => {
        activePointers.delete(e.pointerId);
        if (activePointers.size === 0) setState(false);
      };
      btn.addEventListener("pointerup", release);
      btn.addEventListener("pointercancel", release);
      btn.addEventListener("lostpointercapture", () => {
        activePointers.clear();
        setState(false);
      });
      btn.addEventListener("contextmenu", (e) => e.preventDefault());
    });

    const autoGasBtn = document.getElementById("mc-autogas-btn");
    if (autoGasBtn) {
      autoGasBtn.addEventListener("click", () => {
        this.autoGasEnabled = !this.autoGasEnabled;
        autoGasBtn.classList.toggle("mc-active-toggle", this.autoGasEnabled);
        autoGasBtn.setAttribute("aria-pressed", String(this.autoGasEnabled));
        autoGasBtn.textContent = this.autoGasEnabled ? "AUTO: ON" : "AUTO GAS";
      });
    }

    document.querySelectorAll<HTMLButtonElement>("[data-touch-tap]").forEach((btn) => {
      const code = btn.dataset.touchTap;
      if (!code) return;
      btn.addEventListener("pointerdown", (e) => {
        e.preventDefault();
        input.triggerVirtualPress(code);
      });
      btn.addEventListener("contextmenu", (e) => e.preventDefault());
    });
  }

  private handleNascarCautionAndOvertime(leaderCompletedLaps: number, force = false): void {
    const rb = this.activeRulebook;
    if (!rb.caution.allowFreePassLuckyDog && !rb.caution.allowOvertime) return;
    if (!force && this.luckyDogAwardedThisCaution) return;
    this.luckyDogAwardedThisCaution = true;
    const msgs: string[] = [];

    if (rb.caution.allowFreePassLuckyDog) {
      const order = sortStandings(this.cars);
      const luckyIdx = order.find((idx) => this.cars[idx].completedLaps === leaderCompletedLaps - 1);
      if (luckyIdx !== undefined) {
        const ld = this.cars[luckyIdx];
        ld.completedLaps += 1;
        ld.lap = ld.completedLaps + 1;
        msgs.push(`Lucky Dog Free Pass: #${ld.team.carNumber} ${ld.name} back on the lead lap!`);
      }
    }

    const lapsLeft = this.totalLaps - leaderCompletedLaps;
    if (
      rb.caution.allowOvertime &&
      lapsLeft <= 1 &&
      this.overtimeAttempts < rb.caution.maxOvertimeAttempts
    ) {
      this.overtimeActive = true;
      this.overtimeAttempts += 1;
      this.totalLaps = Math.max(this.totalLaps, leaderCompletedLaps + rb.caution.overtimeLaps);
      msgs.push(
        `Caution out — NASCAR Overtime (Attempt ${this.overtimeAttempts}/${rb.caution.maxOvertimeAttempts})! Green-White-Checkered shootout!`
      );
    }

    if (msgs.length > 0) {
      this.announceRadio(msgs.join(" "));
    }
  }

  private updateDisciplineCallouts(p: Car | undefined): void {
    if (!p || this.phase.kind !== "active") return;
    const rb = this.activeRulebook;
    if (rb.id === "NASCAR" && this.spotterCooldown <= 0) {
      let inside = false;
      let outside = false;
      const pFwdX = Math.sin(p.yaw);
      const pFwdZ = Math.cos(p.yaw);
      const pRightX = Math.cos(p.yaw);
      const pRightZ = -Math.sin(p.yaw);
      for (let i = 0; i < this.cars.length; i++) {
        if (i === this.playerIdx) continue;
        const c = this.cars[i];
        if (c.pitting || c.inPitLane || c.finished) continue;
        const dx = c.x - p.x;
        const dz = c.z - p.z;
        const fwd = dx * pFwdX + dz * pFwdZ;
        const lat = dx * pRightX + dz * pRightZ;
        if (Math.abs(fwd) < 5.2 && Math.abs(lat) < 4.2) {
          if (lat < 0) inside = true;
          else outside = true;
        }
      }
      const nextCall =
        inside && outside
          ? "THREE WIDE — HOLD LINE"
          : inside
            ? "CAR INSIDE"
            : outside
              ? "CAR OUTSIDE"
              : this.lastSpotterCall && this.lastSpotterCall !== "CLEAR HIGH"
                ? "CLEAR HIGH"
                : null;
      if (nextCall && nextCall !== this.lastSpotterCall) {
        this.lastSpotterCall = nextCall;
        this.spotterCooldown = 1.4;
      }
    } else if (rb.hud.showPaceNotes && this.paceNoteCooldown <= 0) {
      this.paceNoteCooldown = 1.8;
      const pNow = ((p.totalProgress % 1) + 1) % 1;
      const p0 = this.track.pointAtProgress(pNow);
      const p1 = this.track.pointAtProgress((pNow + 0.025) % 1);
      const p2 = this.track.pointAtProgress((pNow + 0.05) % 1);
      const ax = p1.x - p0.x, az = p1.z - p0.z;
      const bx = p2.x - p1.x, bz = p2.z - p1.z;
      const la = Math.hypot(ax, az) || 1;
      const lb = Math.hypot(bx, bz) || 1;
      const cross = (ax * bz - az * bx) / (la * lb);
      const absC = Math.abs(cross);
      const dir = cross >= 0 ? "RIGHT" : "LEFT";
      const grade = absC > 0.55 ? "2 HAIRPIN — DON'T CUT" : absC > 0.35 ? "3 TIGHTENS" : absC > 0.18 ? "4" : "FLAT CREST";
      this.lastPaceNote = absC > 0.18 ? `${dir} ${grade}` : "FLAT CREST — 6 FULL";
    }
  }

  private completeFormationToCountdown(): void {
    this.safetyCar.recall();
    const rb = this.activeRulebook;
    if (rb.startProcedure === "rolling_2x2" || rb.startProcedure === "rolling_multiclass") {
      // Double-file rolling start goes directly to GREEN FLAG (no 5-red-light standing start!)
      this.track.setStartLights(0);
      this.elScBanner.classList.add("hidden");
      this.phase = { kind: "active" };
      this.updateOverlays();
      this.announceRadio(
        rb.id === "NASCAR"
          ? "Green flag! Green flag! Double-file rolling start — hold your lane through the zone!"
          : "Green flag! Clean 2×2 rolling start — watch traffic into Turn 1!"
      );
      return;
    }
    // Preserve warmed tyre temperatures while snapping cleanly to the standing grid (F1)
    const savedTemps = this.cars.map((c) => ({ ...c.tireTemps }));
    const savedComps = this.cars.map((c) => c.tireCompound);
    this.spawnGrid(this.lastGridOrderForFormation, false);
    this.cars.forEach((c, idx) => {
      if (savedComps[idx]) c.setTireCompound(savedComps[idx]);
      if (savedTemps[idx]) {
        c.tireTemps = { ...savedTemps[idx] };
        c.tireTemp = (c.tireTemps.fl + c.tireTemps.fr + c.tireTemps.rl + c.tireTemps.rr) / 4;
      }
    });
    if (this.engine) {
      const pNow = this.cars[this.playerIdx];
      this.cameraRig.snap(this.engine.camera, pNow.x, pNow.z, pNow.yaw);
    }
    this.elScBanner.classList.add("hidden");
    this.phase = { kind: "countdown", remaining: 3.0 };
    this.updateOverlays();
    this.announceRadio(
      this.engineerPersona === "bonnington"
        ? "Safety Car is in, tyres warmed nicely. Watch the red lights!"
        : "Formation lap complete. Cars lined up on grid — stand by for lights out."
    );
  }

  private startFormationLap(): void {
    const rb = this.activeRulebook;
    // Rally Staggered Point-to-Point Stage Start (no pack grid, no Safety Car, countdown launch)
    if (rb.startProcedure === "staggered_stage") {
      this.safetyCar.recall();
      this.rallyJumpStartChecked = false;
      this.spawnGrid(this.lastGridOrderForFormation, false);
      const pOnly = this.cars[this.playerIdx];
      if (pOnly) {
        pOnly.setTireCompound(this.briefingTire);
        pOnly.setup.fuelMix = this.playerSetup.fuelMix;
      }
      this.cars.forEach((c, idx) => {
        if (idx !== this.playerIdx) {
          // Stagger AI rally competitors cleanly behind stage start clock
          const pt = this.track.pointAtProgress(((1 - (idx + 1) * 0.04) % 1 + 1) % 1);
          c.x = pt.x;
          c.z = pt.z;
          c.syncTransform();
        }
      });
      this.phase = { kind: "countdown", remaining: 3.0 };
      this.updateOverlays();
      this.announceRadio("Stage start in 3... 2... 1... Watch for jump start (+10s penalty)!");
      return;
    }

    this.formationTime = 0;
    this.formationLapProgress = 0;
    this.formationGridding = false;
    this.formationGridLockTimer = 0;
    const pCar = this.cars[this.playerIdx];
    if (pCar) {
      pCar.setTireCompound(this.briefingTire);
      pCar.setup.fuelMix = this.playerSetup.fuelMix;
      pCar.setup.ersLevel = this.playerSetup.ersLevel;
    }
    const aiTire: TireCompound =
      this.weather === "wet" ? "wet" : this.weather === "damp" ? "inter" : "medium";
    const gapM = rb.startProcedure === "rolling_2x2" || rb.startProcedure === "rolling_multiclass" ? 9 : 14;
    const maxSpreadFrac = Math.min((this.cars.length * gapM) / Math.max(this.track.totalLen, 500), 0.14);
    const stepFrac = this.cars.length > 1 ? maxSpreadFrac / (this.cars.length - 1) : 0;
    const orderIdx = this.cars.map((_, idx) => idx);
    if (rb.startProcedure === "rolling_multiclass") {
      const rankClass = (c: Car) =>
        c.vehicleClass === "endurance" ? 0 : c.vehicleClass === "gt" ? 2 : 1;
      orderIdx.sort((a, b) => rankClass(this.cars[a]) - rankClass(this.cars[b]));
    }
    orderIdx.forEach((carIdx, gridPos) => {
      const c = this.cars[carIdx];
      if (!c.isPlayer) c.setTireCompound(gridPos % 2 === 0 && this.weather === "dry" ? "soft" : aiTire);
      c.tireTemps = { fl: 62, fr: 62, rl: 62, rr: 62 };
      c.tireTemp = 62;
      const startProg = (((1 - this.track.lapFraction(35) - gridPos * stepFrac) % 1) + 1) % 1;
      const pt = this.track.pointAtProgress(startProg);
      c.setRollingStart(startProg, rb.startProcedure === "standing" ? 20 : 25, this.track);
      const colLat = gridPos % 2 === 0 ? -Math.min(3.0, this.track.halfWidth * 0.25) : Math.min(3.0, this.track.halfWidth * 0.25);
      c.x = pt.x + pt.nx * colLat;
      c.z = pt.z + pt.nz * colLat;
      c.syncTransform();
    });
    // Deploy real-life discipline Safety Car / Pace Car with realistic lap duration (no 9999!)
    const fullLapSecs =
      rb.startProcedure === "rolling_2x2" || rb.startProcedure === "rolling_multiclass"
        ? 14
        : Math.max(25, Math.min(120, Math.ceil(this.track.totalLen / 25) + 12));
    this.safetyCar.setDiscipline(this.vehicleClass, this.selectedTrackId);
    this.safetyCar.deploy(this.track, 0.0, fullLapSecs);
    this.safetyCar.speed = 28;
    this.safetyCar.placeAt(this.track, this.track.lapFraction(35));

    this.phase = { kind: "formation", remaining: fullLapSecs };
    this.updateOverlays();
    this.announceRadio(
      rb.id === "NASCAR"
        ? "Pace Car leading 2×2 rolling start. Hold your lane until green flag in the Restart Zone!"
        : rb.startProcedure === "rolling_2x2" || rb.startProcedure === "rolling_multiclass"
          ? "2×2 Rolling Start behind the Safety Car — hold lane order until green flag!"
          : this.engineerPersona === "bonnington"
            ? "Formation lap behind the Safety Car, mate. Stay behind it, weave on straights to warm the tyres!"
            : "Formation lap underway behind the Safety Car. Do not overtake — warm your tyres for the start."
    );
  }

  private skipToCountdownFromBriefing(): void {
    const pCar = this.cars[this.playerIdx];
    if (pCar) {
      pCar.setTireCompound(this.briefingTire);
      pCar.setup.fuelMix = this.playerSetup.fuelMix;
      pCar.setup.ersLevel = this.playerSetup.ersLevel;
    }
    this.phase = { kind: "countdown", remaining: 3.0 };
    this.updateOverlays();
  }

  private showMoment(tag: string, text: string, gold = false): void {
    this.elMomentTag.textContent = tag;
    this.elMomentText.textContent = text;
    this.elMomentToast.classList.toggle("gold", gold);
    this.elMomentToast.classList.remove("hidden");
    this.momentTimer = 3.2;
    gsap.killTweensOf(this.elMomentToast);
    gsap.fromTo(
      this.elMomentToast,
      { y: -12, opacity: 0, scale: 0.94 },
      { y: 0, opacity: 1, scale: 1, duration: 0.28, ease: "power2.out" }
    );
  }

  private clearEngineerRadioState(): void {
    this.lastEngineerMsg = "";
    this.engineerTimer = 0;
    this.engineerMsg.textContent = "";
    this.engineerRadio.classList.add("hidden");
    gsap.killTweensOf(this.engineerRadio);
    this.lastSpotterCall = null;
    this.lastPaceNote = null;
    const radMsgEl = document.getElementById("rad-msg");
    if (radMsgEl) radMsgEl.textContent = "";
    useTelemetryStore.getState().clearRadio();
    useTelemetryStore.getState().syncTelemetry({ spotterCall: null, paceNoteText: null });
  }

  private announceRadio(msg: string): void {
    this.lastEngineerMsg = msg;
    this.engineerMsg.textContent = msg;
    this.engineerRadio.classList.remove("hidden");
    this.engineerTimer = 7.5;
    const upper = msg.toUpperCase();
    const urgency =
      upper.includes("RED FLAG") || upper.includes("OUT") || upper.includes("DAMAGE")
        ? "critical"
        : upper.includes("YELLOW") || upper.includes("VSC") || upper.includes("SAFETY CAR") || upper.includes("RAIN") || upper.includes("BOX")
          ? "warn"
          : "normal";
    useTelemetryStore.getState().pushRadio(this.activeRulebook.hud.engineerRole, msg, urgency);
    gsap.killTweensOf(this.engineerRadio);
    gsap.fromTo(
      this.engineerRadio,
      { y: -10, opacity: 0 },
      { y: 0, opacity: 1, duration: 0.26, ease: "power2.out" }
    );
    this.sound.playBeep(880, 0.07, 0.06);
    setTimeout(() => this.sound.playBeep(1120, 0.09, 0.06), 85);
    if (this.sound.muted) {
      const heardEl = document.getElementById("engineer-heard");
      if (heardEl) heardEl.textContent = "Audio is muted — press V or tap Test Voice to hear engineer";
    } else if (!this.radioVoice.enabled) {
      const heardEl = document.getElementById("engineer-heard");
      if (heardEl) heardEl.textContent = "Radio Voice is OFF — enable it in Pause Menu or tap Test Voice";
    } else {
      RaceEngineerAI.speak(msg, { ...this.radioVoice, persona: this.engineerPersona });
    }
  }

  private syncCockpitTabs(): void {
    this.elCockpitBox.classList.toggle("collapsed", this.cockpitCollapsed);
    this.elChbCollapse.textContent = this.cockpitCollapsed ? "▸" : "▾";
    document.querySelectorAll<HTMLElement>("[data-chb-tab]").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.chbTab === this.cockpitTab);
    });
    this.elTireDegPod.classList.toggle("hidden", this.cockpitTab !== "tyres");
    this.elSwPod.classList.toggle("hidden", this.cockpitTab !== "weather");
    this.pitWindowBox.classList.toggle("hidden", this.cockpitTab !== "pit");
    this.mfdPanel.classList.toggle("hidden", this.cockpitTab !== "car");
    document.getElementById("radio-tab-pane")?.classList.toggle("hidden", this.cockpitTab !== "radio");
  }

  private drawMinimap(): void {
    const ctx = this.minimapCtx;
    const w = this.minimapCanvas.width;
    const h = this.minimapCanvas.height;
    ctx.clearRect(0, 0, w, h);

    const pad = 12;
    const spanX = Math.max(this.track.maxX - this.track.minX, 1);
    const spanZ = Math.max(this.track.maxZ - this.track.minZ, 1);

    const mapX = (x: number) => pad + ((x - this.track.minX) / spanX) * (w - pad * 2);
    const mapY = (z: number) => pad + ((z - this.track.minZ) / spanZ) * (h - pad * 2);

    // Base circuit outline
    ctx.beginPath();
    this.track.points.forEach((pt, idx) => {
      const mx = mapX(pt.x);
      const my = mapY(pt.z);
      if (idx === 0) ctx.moveTo(mx, my);
      else ctx.lineTo(mx, my);
    });
    ctx.closePath();
    ctx.strokeStyle = "#475569";
    ctx.lineWidth = 4.5;
    ctx.lineJoin = "round";
    ctx.stroke();

    // DRS zones highlight (emerald green)
    for (const [start, end] of this.track.spec.drsZones) {
      ctx.beginPath();
      let started = false;
      for (const pt of this.track.points) {
        if (pt.progress >= start && pt.progress <= end) {
          const mx = mapX(pt.x);
          const my = mapY(pt.z);
          if (!started) {
            ctx.moveTo(mx, my);
            started = true;
          } else {
            ctx.lineTo(mx, my);
          }
        }
      }
      if (started) {
        ctx.strokeStyle = "#21d58b";
        ctx.lineWidth = 4;
        ctx.stroke();
      }
    }

    // Dual-lane Pit Complex on minimap: Fast Lane (bright cyan) + Working Pit Lane (soft sky)
    const drawPitStrip = (offsetM: number, color: string, lw: number) => {
      const ptsOut: Array<{ x: number; y: number }> = [];
      for (let pp = 0.925; pp <= 1.055; pp += 0.008) {
        const pt = this.track.pointAtProgress(pp % 1);
        ptsOut.push({
          x: mapX(pt.x + pt.nx * offsetM),
          y: mapY(pt.z + pt.nz * offsetM),
        });
      }
      if (ptsOut.length > 1) {
        ctx.beginPath();
        ptsOut.forEach((p, idx) => {
          if (idx === 0) ctx.moveTo(p.x, p.y);
          else ctx.lineTo(p.x, p.y);
        });
        ctx.strokeStyle = color;
        ctx.lineWidth = lw;
        ctx.stroke();
      }
      return ptsOut;
    };
    const fastPts = drawPitStrip(-(this.track.halfWidth + PIT_CFG.fastLaneO), "#00d9ff", 2.2);
    drawPitStrip(-(this.track.halfWidth + PIT_CFG.boxCenterO), "rgba(56, 189, 248, 0.6)", 1.6);
    if (fastPts.length > 1) {
      const mid = fastPts[Math.floor(fastPts.length / 2)];
      ctx.fillStyle = "#00d9ff";
      ctx.font = "bold 7px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "bottom";
      ctx.fillText("PIT", mid.x, mid.y - 4);
    }

    // Start/Finish line tick
    const sf = this.track.pointAtProgress(0);
    ctx.beginPath();
    ctx.moveTo(mapX(sf.x - sf.nx * this.track.halfWidth), mapY(sf.z - sf.nz * this.track.halfWidth));
    ctx.lineTo(mapX(sf.x + sf.nx * this.track.halfWidth), mapY(sf.z + sf.nz * this.track.halfWidth));
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 2;
    ctx.stroke();

    // Sector division ticks (S1/S2 & S2/S3)
    for (const sProg of [0.333, 0.667]) {
      const sp = this.track.pointAtProgress(sProg);
      ctx.beginPath();
      ctx.moveTo(mapX(sp.x - sp.nx * (this.track.halfWidth + 2)), mapY(sp.z - sp.nz * (this.track.halfWidth + 2)));
      ctx.lineTo(mapX(sp.x + sp.nx * (this.track.halfWidth + 2)), mapY(sp.z + sp.nz * (this.track.halfWidth + 2)));
      ctx.strokeStyle = "#F0C44D";
      ctx.lineWidth = 1.4;
      ctx.stroke();
    }

    // Pit Entry / Pit Exit markers
    const pIn = this.track.pointAtProgress(this.track.pit.entryStart);
    const pOut = this.track.pointAtProgress(this.track.pit.exitEnd);
    for (const [pt, col] of [
      [pIn, "#32C878"],
      [pOut, "#4388ED"],
    ] as const) {
      ctx.beginPath();
      ctx.arc(mapX(pt.x), mapY(pt.z), 2.8, 0, Math.PI * 2);
      ctx.fillStyle = col;
      ctx.fill();
    }

    for (const car of this.cars) {
      const cx = mapX(car.x);
      const cy = mapY(car.z);
      const inPits = car.pitting || car.inPitLane;
      if (inPits) {
        ctx.beginPath();
        ctx.arc(cx, cy, car.isPlayer ? 7.2 : 5.8, 0, Math.PI * 2);
        ctx.strokeStyle = "#00d9ff";
        ctx.lineWidth = 1.6;
        ctx.stroke();
      }
      ctx.beginPath();
      ctx.arc(cx, cy, car.isPlayer ? 4.8 : 3.4, 0, Math.PI * 2);
      ctx.fillStyle = car.isPlayer
        ? "#facc15"
        : `#${car.colorHex.toString(16).padStart(6, "0")}`;
      ctx.fill();
      if (car.isPlayer) {
        ctx.strokeStyle = "#ffffff";
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }
      if (inPits) {
        ctx.fillStyle = "#080a0f";
        ctx.font = "bold 5.5px system-ui, sans-serif";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText("P", cx, cy + 0.4);
      }
    }

    // Live Safety Car indicator on minimap
    if (this.safetyCar.active) {
      const sx = mapX(this.safetyCar.x);
      const sy = mapY(this.safetyCar.z);
      ctx.beginPath();
      ctx.arc(sx, sy, 5.4, 0, Math.PI * 2);
      ctx.fillStyle = this.safetyCar.inThisLap ? "#20d58a" : "#ffb020";
      ctx.fill();
      ctx.strokeStyle = "#090b10";
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.fillStyle = "#090b10";
      ctx.font = "bold 6px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("S", sx, sy + 0.5);
    }
  }

  private assistTrackCache: { track: Track; data: F1TrackData } | null = null;
  private lastAssistLineSetting: string | null = null;
  private lastAssistPitSetting: boolean | null = null;

  private getAssistTrackData(): F1TrackData {
    if (this.assistTrackCache && this.assistTrackCache.track === this.track) {
      return this.assistTrackCache.data;
    }
    const pts = this.track.points;
    const n = pts.length;
    const halfW = new Float32Array(n);
    const cumS = new Float32Array(n);
    const curv = new Float32Array(n);
    const hw = Math.max(4.5, Math.min(18.0, this.track.halfWidth || 6.5));
    for (let i = 0; i < n; i++) {
      halfW[i] = hw;
      cumS[i] = pts[i].arcLen;
      curv[i] = pts[i].curvature;
    }
    const data: F1TrackData = {
      id: this.track.spec.id,
      halfW,
      cumS,
      totalLen: Math.max(1, this.track.totalLen),
      curv,
      direction: "CW",
      pitEntryP: 0.92,
      pitExitP: 0.07,
      pitSpeedLimit: 80 / 3.6,
      drsZones: this.track.spec.drsZones ?? [],
    };
    this.assistTrackCache = { track: this.track, data };
    return data;
  }

  private applyLivePlayerAssists(raw: Controls, car: Car): Controls {
    const rs = useRaceSetupStore.getState();
    const rawTier = String(rs.aiDifficulty ?? "medium").toUpperCase();
    const tier: F1DifficultyTier =
      rawTier === "EASY" || rawTier === "MEDIUM" || rawTier === "HARD" || rawTier === "EXPERT" || rawTier === "LEGEND"
        ? rawTier
        : "MEDIUM";
    const cfg = resolveAssistConfig(tier, rs.assistOverrides);

    // 1) Sync ABS directly into Car.ts physics (controls front-wheel lockup & trail-braking bite)
    car.setup.absAssist = cfg.abs === "ON";

    // 2) Sync Racing Line visibility when Race Setup / Pause Menu setting changes (preserves L-key toggle)
    if (this.lastAssistLineSetting !== cfg.racingLineIndicator) {
      this.lastAssistLineSetting = cfg.racingLineIndicator;
      this.racingLineVisible = cfg.racingLineIndicator !== "OFF";
      if (this.racingLineMesh) {
        this.racingLineMesh.visible = this.racingLineVisible;
      }
    }

    // 3) Sync Pit Entry Assist toggle into telemetry store
    const pitOn = cfg.pitAndAeroAssist === "ON";
    if (this.lastAssistPitSetting !== pitOn) {
      this.lastAssistPitSetting = pitOn;
      useTelemetryStore.getState().setPitEntryAssist(pitOn);
    }

    // Fast path when all active input assists are OFF
    if (
      cfg.brakingAssist === "OFF" &&
      cfg.abs === "OFF" &&
      cfg.tractionControl === "OFF" &&
      cfg.steeringAssist === "OFF" &&
      cfg.pitAndAeroAssist === "OFF"
    ) {
      return raw;
    }

    const trackData = this.getAssistTrackData();
    const totalLen = trackData.totalLen;
    const prog = ((car.totalProgress % 1) + 1) % 1;
    const s = prog * totalLen;
    const pts = this.track.points;
    const idx = Math.min(pts.length - 1, Math.max(0, Math.floor(prog * pts.length)));
    const pt = pts[idx];
    // Track.ts: nx = -tz, nz = tx (+n = RIGHT); Car.ts: fwdX = cos(yaw), fwdZ = -sin(yaw)
    const lat = pt ? (car.x - pt.x) * pt.nx + (car.z - pt.z) * pt.nz : 0;
    const trackYaw = pt ? Math.atan2(-pt.tz, pt.tx) : car.yaw;
    // Negate so +yawErr means nose pointing RIGHT (matching drivingAssists convention)
    const yawErr = -Math.atan2(Math.sin(car.yaw - trackYaw), Math.cos(car.yaw - trackYaw));

    const compIdx =
      car.tireCompound === "soft"
        ? 0
        : car.tireCompound === "medium"
          ? 1
          : car.tireCompound === "hard"
            ? 2
            : car.tireCompound === "inter"
              ? 3
              : 4;
    const wx: F1WeatherState = this.weather === "wet" ? "WET" : this.weather === "damp" ? "DAMP" : "DRY";
    const punctureOffsets = car.damageState?.getPunctureChassisOffsets?.();
    const puncture = punctureOffsets && punctureOffsets.gripMultiplier < 0.9 ? 1 : 0;
    const rulesYear = getF1RegYear() === 2025 ? 2025 : 2026;

    // Car.ts steerAxis: + = left; drivingAssists steer: + = right
    const rawSteerRight =
      raw.steerAxis !== undefined ? -raw.steerAxis : (raw.right ? 1 : 0) - (raw.left ? 1 : 0);
    const rawThr = raw.throttleAxis !== undefined ? raw.throttleAxis : raw.throttle ? 1 : 0;
    const rawBrk = raw.brakeAxis !== undefined ? raw.brakeAxis : raw.brake ? 1 : 0;

    const res = applyDrivingAssists(
      {
        steer: rawSteerRight,
        throttle: rawThr,
        brake: rawBrk,
        aero: raw.boost ? 1 : 0,
        s,
        lat,
        speed: Math.abs(car.speed),
        yawErr,
        compound: compIdx,
        tyreWear: Math.max(0, Math.min(1, 1 - car.tireWear / 100)),
        wingDmg: Math.max(0, Math.min(1, car.frontWingDamage)),
        puncture,
        inPit: car.inPitLane || car.pitting ? 1 : 0,
        weather: wx,
        rulesYear,
      },
      trackData,
      cfg,
    );

    const outSteerLeft = -res.steer;
    const activeFlags: AssistActiveFlags = res.telemetry.active;
    const win = window as unknown as Record<string, unknown>;
    const existingDev = win.__F1_AI_DEV_STATE__ as
      | { backend?: string; difficulty?: string; inferMs?: number; stride?: number; states?: string[]; assistFlags?: AssistActiveFlags[] }
      | undefined;
    const flagsArr = existingDev?.assistFlags ? existingDev.assistFlags.slice() : new Array<AssistActiveFlags>(22).fill({ brk: false, abs: false, tc: false, str: false });
    if (this.playerIdx >= 0 && this.playerIdx < 22) flagsArr[this.playerIdx] = activeFlags;
    win.__F1_AI_DEV_STATE__ = {
      backend: existingDev?.backend ?? "FALLBACK",
      difficulty: tier,
      inferMs: existingDev?.inferMs ?? 0,
      stride: existingDev?.stride ?? 1,
      states: existingDev?.states ?? [],
      assistFlags: flagsArr,
    };

    // 4) Sync 2025 DRS / 2026 Active Aero (X-Mode straight / Z-Mode corner) directly on car without firing ERS boost
    if (pitOn && !car.inPitLane && !car.pitting) {
      const rcGreen = !this.safetyCar.active && this.vscTimer <= 0 && this.redFlagTimer <= 0;
      const drsAllowed = rcGreen && res.aero > 0.35 && res.brake < 0.1;
      if (rulesYear === 2026) {
        car.drsActive = drsAllowed;
      } else {
        car.drsActive = drsAllowed && this.raceControlManager.isDrsAllowed(car.totalProgress, car.completedLaps);
      }
    }

    const steerActive = Math.abs(outSteerLeft) > 0.04;
    return {
      throttle: res.throttle > 0.04,
      brake: res.brake > 0.04,
      left: steerActive ? outSteerLeft > 0.04 : raw.left,
      right: steerActive ? outSteerLeft < -0.04 : raw.right,
      boost: raw.boost,
      steerAxis: steerActive || raw.steerAxis !== undefined ? outSteerLeft : undefined,
      throttleAxis: res.throttle,
      brakeAxis: res.brake,
    };
  }
}
