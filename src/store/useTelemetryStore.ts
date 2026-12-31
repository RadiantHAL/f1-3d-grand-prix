import { create } from "zustand";
import type { FrameCapMode, GraphicsQuality } from "../engine3d/Engine3D";
import type { F1EngineSoundMode } from "../engine3d/SoundEngine";
import type { TyrePunctureState } from "../game/DamageSystem";
import type { RulebookId } from "../game/RulebookConfig";

export type HudMode = "pro" | "casual" | "immersive";
export type FuelMixMode = "lean" | "standard" | "rich";
export type ErsDeployLevel = 1 | 2 | 3;
export type MfdTab = "tyres" | "weather" | "pit" | "car" | "radio";
export type TouchControlsMode = "auto" | "on" | "off";
export type TouchSteerMode = "buttons" | "slider" | "tilt";

export interface MkPlusSlotView {
  id: string;
  name: string;
  short: string;
  icon: string;
  color: string;
}

export interface MkPlusHudState {
  active: boolean;
  lives: number;
  maxLives: number;
  lastStand: boolean;
  spawnShieldSecs: number;
  pitSurgeSecs: number;
  slot1: MkPlusSlotView | null;
  slot2: MkPlusSlotView | null;
  canFuse: boolean;
  fusionName: string | null;
  feverPct: number;
  feverActive: boolean;
  chaosBanner: { title: string; subtitle: string; color: string; remaining: number } | null;
  bountyTargetCode: string | null;
  bountyToast: string | null;
}

export function detectTouchCapable(): boolean {
  if (typeof window === "undefined") return false;
  return (
    "ontouchstart" in window ||
    navigator.maxTouchPoints > 0 ||
    window.matchMedia("(pointer: coarse)").matches
  );
}

function readLs<T extends string>(key: string, allowed: readonly T[], fallback: T): T {
  try {
    if (typeof localStorage === "undefined") return fallback;
    const v = localStorage.getItem(key) as T | null;
    return v && allowed.includes(v) ? v : fallback;
  } catch {
    return fallback;
  }
}

export interface TimingTowerEntry {
  pos: number;
  code: string;
  teamColor: string;
  compound: string;
  gap: string;
  interval: string;
  isPlayer: boolean;
  isTeammate: boolean;
  hasFastestLap: boolean;
  pitting: boolean;
  retired: boolean;
}

export interface RadioTickerMessage {
  id: number;
  speaker: string;
  text: string;
  urgency: "normal" | "warn" | "critical";
}

export interface FlagBannerState {
  kind: "none" | "yellow" | "vsc" | "sc" | "red";
  label: string;
  deltaText?: string;
  vscDeltaSecs?: number | null;
  vscRecoveryTimer?: number | null;
  vscGraceActive?: boolean;
}

export interface ActivePenaltyBadge {
  id: string;
  label: string;
  kind: string;
}

export interface StewardBannerState {
  text: string;
  penaltySecs: number;
  warnings: number;
}

export interface RadarCarDot {
  x: number;
  y: number;
  yaw: number;
  color: string;
  isPlayer: boolean;
  isTeammate: boolean;
}

export interface PitWallTakeoverState {
  active: boolean;
  reason: string;
  teammateName: string;
  teammatePos: number;
  teammateTire: string;
  teammateWear: number;
  teammateGap: string;
  teammateMorale: number;
  teammateFuelMix: FuelMixMode;
  teammateErsLevel: ErsDeployLevel;
  activeOrder: string | null;
}

export interface PauseOverlayState {
  open: boolean;
  cameraMode: string;
  fov: number;
  muted: boolean;
  radioVoice: boolean;
  racingLine: boolean;
  isMultiplayer: boolean;
  roomCode: string;
  f1EngineSound: F1EngineSoundMode;
  vehicleQuality: "normal" | "blender";
  showKeyHints: boolean;
}

export interface DebriefRow {
  pos: number;
  driver: string;
  team: string;
  teamColor: string;
  timeStr: string;
  bestLap: string;
  stops: number;
  pts: number;
  isPlayer: boolean;
}

export interface DebriefOverlayState {
  open: boolean;
  title: string;
  subtitle: string;
  nextLabel: string;
  canRestart: boolean;
  isMpGuest: boolean;
  xpEarned: number;
  repEarned: number;
  prizeEarned: number;
  sponsorNotes: string[];
  rows: DebriefRow[];
}

export interface TelemetryState {
  active: boolean;
  phaseKind: string;
  hudMode: HudMode;
  teamAccent: string;

  graphicsQuality: GraphicsQuality;
  frameCapMode: FrameCapMode;
  showPerfOverlay: boolean;
  perfStats: {
    fps: number;
    avgFps: number;
    frameTimeMs: number;
    drawCalls: number;
    dpr: number;
    targetFps: number;
  };
  f1RegYear: 2025 | 2026;
  vehicleClass: string;
  rulebookId: RulebookId;
  rulebookLabel: string;
  engineerRole: string;
  fcyLimiterActive: boolean;
  slowZoneSector: number | null;
  overtimeLabel: string | null;
  paceNoteText: string | null;
  spotterCall: string | null;
  virtualEnergyPct: number;
  fps: number;
  lowFpsPrompt: boolean;
  lowFpsDismissed: boolean;

  mfdTab: MfdTab;
  speedKmh: number;
  gear: number;
  rpmRatio: number;
  throttlePct: number;
  brakePct: number;

  drsAvailable: boolean;
  drsActive: boolean;
  inSlipstream: boolean;
  nascarPkgLabel: string;
  boostLabel: string;
  ersPct: number;
  ersLevel: ErsDeployLevel;
  fuelPct: number;
  fuelMix: FuelMixMode;

  lap: number;
  totalLaps: number;
  position: number;
  gridCount: number;
  lapTime: number;
  bestLap: number | null;
  sectors: [number | null, number | null, number | null];

  tyreCompound: string;
  tyreWear: number;
  tyreAgeLaps: number;
  tyreTemps: [number, number, number, number];
  tyreCornerWear: [number, number, number, number];
  /** Canonical [FL, FR, RL, RR] puncture state from driver's perspective. */
  tyrePunctures: [TyrePunctureState, TyrePunctureState, TyrePunctureState, TyrePunctureState];
  nextPitTire: string;
  pitRequested: boolean;
  pitCountdown: { active: boolean; text: string } | null;
  pitPenaltyCountdown: string | null;
  frontWingSetting: number;
  autoRepairWing: boolean;
  estPitLossSec: number;
  tyreSetsRemaining: Record<string, number>;

  weather: string;
  weatherSurface: "DRY" | "DAMP" | "WET" | "DRYING";
  optimalTyreTag: "SLICK" | "INTER" | "WET";
  weatherForecast: Array<{ label: string; icon: string; rainPct: number }>;
  weatherDetail: { trackC: number; airC: number; wetnessPct: number; forecast: string };
  damagePct: number;
  damageParts: { frontLeft: number; frontRight: number; floor: number; rearWing: number };
  engineTempC: number;
  brakeTempC: number;
  brakeBiasPct: number;
  fuelDeltaLaps: number;
  lastEngineerMsg: string;
  teammateOrderStatus: string;

  flag: string;
  flagBanner: FlagBannerState;
  stewardBanner: StewardBannerState | null;
  activePenalties: ActivePenaltyBadge[];
  pttActive: boolean;
  radioStatus: "standby" | "listening" | "thinking" | "mic_blocked";
  radioStatusText: string;
  radioMenuOpen: boolean;
  activeTeamOrder: number | null;
  orderCooldown: number;

  trackName: string;
  sessionLabel: string;

  radarPoints: Array<[number, number]>;
  radarDrs: Array<[number, number]>;
  radarCars: RadarCarDot[];

  timingTower: TimingTowerEntry[];
  radioTicker: RadioTickerMessage | null;
  pitWallTakeover: PitWallTakeoverState;
  pauseState: PauseOverlayState;
  finishState: DebriefOverlayState;

  // Mobile Touch Controls & Responsive UI state
  isTouchDevice: boolean;
  selectedTrackId: string;
  activeDiscipline: string;
  touchControlsMode: TouchControlsMode;
  touchSteerMode: TouchSteerMode;
  tiltSensitivity: number;
  touchMfdOpen: boolean;
  portraitDismissed: boolean;
  pitEntryAssist: boolean;
  pitReleaseAssist: boolean;
  cinematicPitCam: boolean;
  pitTurnIn: {
    active: boolean;
    progress: number; // 0..1 bar cursor
    result: "" | "perfect" | "early" | "late";
  };
  mkPlus: MkPlusHudState;

  syncTelemetry: (
    partial: Partial<
      Omit<
        TelemetryState,
        | "syncTelemetry"
        | "pushRadio"
        | "clearRadio"
        | "dismissLowFps"
        | "setMfdTab"
        | "setTouchControlsMode"
        | "setTouchSteerMode"
        | "setTiltSensitivity"
        | "setTouchMfdOpen"
        | "dismissPortrait"
        | "setFrameCapMode"
        | "setShowPerfOverlay"
      >
    >
  ) => void;
  pushRadio: (speaker: string, text: string, urgency?: "normal" | "warn" | "critical") => void;
  clearRadio: () => void;
  dismissLowFps: () => void;
  setMfdTab: (tab: MfdTab) => void;
  setTouchControlsMode: (mode: TouchControlsMode) => void;
  setTouchSteerMode: (mode: TouchSteerMode) => void;
  setTiltSensitivity: (val: number) => void;
  setTouchMfdOpen: (open: boolean) => void;
  dismissPortrait: () => void;
  setSelectedTrackId: (selectedTrackId: string) => void;
  setActiveDiscipline: (activeDiscipline: string) => void;
  setFrameCapMode: (mode: FrameCapMode) => void;
  setShowPerfOverlay: (show: boolean) => void;
  setPitEntryAssist: (v: boolean) => void;
  setPitReleaseAssist: (v: boolean) => void;
  setCinematicPitCam: (v: boolean) => void;
}

let radioSeq = 0;
let radioClearTimer: ReturnType<typeof setTimeout> | null = null;

export const useTelemetryStore = create<TelemetryState>((set) => ({
  active: false,
  phaseKind: "title",
  hudMode: "pro",
  teamAccent: "#e10600",

  graphicsQuality: "medium",
  frameCapMode: readLs<FrameCapMode>("f1_frame_cap", ["auto", "60", "120"], "auto"),
  showPerfOverlay: readLs("f1_perf_overlay", ["1", "0"], "0") === "1",
  perfStats: { fps: 60, avgFps: 60, frameTimeMs: 16.7, drawCalls: 0, dpr: 1, targetFps: 60 },
  f1RegYear: 2026,
  vehicleClass: "f1",
  rulebookId: "F1",
  rulebookLabel: "FIA F1",
  engineerRole: "RACE ENGINEER",
  fcyLimiterActive: false,
  slowZoneSector: null,
  overtimeLabel: null,
  paceNoteText: null,
  spotterCall: null,
  virtualEnergyPct: 100,
  fps: 60,
  lowFpsPrompt: false,
  lowFpsDismissed: false,

  mfdTab: "tyres",
  speedKmh: 0,
  gear: 1,
  rpmRatio: 0,
  throttlePct: 0,
  brakePct: 0,

  drsAvailable: false,
  drsActive: false,
  inSlipstream: false,
  nascarPkgLabel: "",
  boostLabel: "ERS",
  ersPct: 100,
  ersLevel: 2,
  fuelPct: 100,
  fuelMix: "standard",

  lap: 1,
  totalLaps: 5,
  position: 1,
  gridCount: 22,
  lapTime: 0,
  bestLap: null,
  sectors: [null, null, null],

  tyreCompound: "soft",
  tyreWear: 100,
  tyreAgeLaps: 1,
  tyreTemps: [85, 85, 85, 85],
  tyreCornerWear: [100, 100, 100, 100],
  tyrePunctures: ["intact", "intact", "intact", "intact"],
  nextPitTire: "medium",
  pitRequested: false,
  pitCountdown: null,
  pitPenaltyCountdown: null,
  frontWingSetting: 5,
  autoRepairWing: true,
  estPitLossSec: 20.5,
  tyreSetsRemaining: { soft: 3, medium: 2, hard: 2, inter: 4, wet: 3 },

  weather: "DRY",
  weatherSurface: "DRY",
  optimalTyreTag: "SLICK",
  weatherForecast: [
    { label: "NOW", icon: "☀️", rainPct: 0 },
    { label: "+5m", icon: "☀️", rainPct: 0 },
    { label: "+10m", icon: "☀️", rainPct: 0 },
  ],
  weatherDetail: { trackC: 32, airC: 23, wetnessPct: 0, forecast: "Dry conditions" },
  damagePct: 0,
  damageParts: { frontLeft: 0, frontRight: 0, floor: 0, rearWing: 0 },
  engineTempC: 94,
  brakeTempC: 260,
  brakeBiasPct: 56,
  fuelDeltaLaps: 0.8,
  lastEngineerMsg: "",
  teammateOrderStatus: "NORMAL",

  flag: "GREEN",
  flagBanner: { kind: "none", label: "GREEN" },
  stewardBanner: null,
  activePenalties: [],
  pttActive: false,
  radioStatus: "standby",
  radioStatusText: "",
  radioMenuOpen: false,
  activeTeamOrder: null,
  orderCooldown: 0,

  trackName: "",
  sessionLabel: "RACE",

  radarPoints: [],
  radarDrs: [],
  radarCars: [],

  timingTower: [],
  radioTicker: null,
  pitWallTakeover: {
    active: false,
    reason: "",
    teammateName: "",
    teammatePos: 0,
    teammateTire: "medium",
    teammateWear: 100,
    teammateGap: "--",
    teammateMorale: 60,
    teammateFuelMix: "standard",
    teammateErsLevel: 2,
    activeOrder: null,
  },
  pauseState: {
    open: false,
    cameraMode: "chase",
    fov: 62,
    muted: false,
    radioVoice: true,
    racingLine: true,
    isMultiplayer: false,
    roomCode: "",
    f1EngineSound: "v6_hybrid",
    vehicleQuality: "normal",
    showKeyHints: true,
  },
  finishState: {
    open: false,
    title: "CHECKERED FLAG",
    subtitle: "",
    nextLabel: "Continue (Enter)",
    canRestart: true,
    isMpGuest: false,
    xpEarned: 0,
    repEarned: 0,
    prizeEarned: 0,
    sponsorNotes: [],
    rows: [],
  },

  isTouchDevice: detectTouchCapable(),
  selectedTrackId: "monza_park",
  activeDiscipline: "f1",
  touchControlsMode: readLs<TouchControlsMode>("f1_touch_mode", ["auto", "on", "off"], "auto"),
  touchSteerMode: readLs<TouchSteerMode>("f1_touch_steer", ["buttons", "slider", "tilt"], "buttons"),
  tiltSensitivity: (() => {
    try {
      const v = Number(localStorage.getItem("f1_tilt_sens"));
      return Number.isFinite(v) && v >= 0.5 && v <= 2.0 ? v : 1.0;
    } catch {
      return 1.0;
    }
  })(),
  touchMfdOpen: false,
  portraitDismissed: false,
  pitEntryAssist: readLs("f1_pit_entry_assist", ["1", "0"], "1") === "1",
  pitReleaseAssist: readLs("f1_pit_release_assist", ["1", "0"], "1") === "1",
  cinematicPitCam: readLs("f1_cinematic_pit_cam", ["1", "0"], "1") === "1",
  pitTurnIn: { active: false, progress: 0, result: "" },
  mkPlus: {
    active: false,
    lives: 3,
    maxLives: 3,
    lastStand: false,
    spawnShieldSecs: 0,
    pitSurgeSecs: 0,
    slot1: null,
    slot2: null,
    canFuse: false,
    fusionName: null,
    feverPct: 0,
    feverActive: false,
    chaosBanner: null,
    bountyTargetCode: null,
    bountyToast: null,
  },

  syncTelemetry: (partial) => set((state) => ({ ...state, ...partial })),
  pushRadio: (speaker, text, urgency = "normal") => {
    if (radioClearTimer) clearTimeout(radioClearTimer);
    set({ radioTicker: { id: ++radioSeq, speaker, text, urgency } });
    radioClearTimer = setTimeout(() => {
      radioClearTimer = null;
      set({ radioTicker: null });
    }, 5000);
  },
  clearRadio: () => {
    if (radioClearTimer) {
      clearTimeout(radioClearTimer);
      radioClearTimer = null;
    }
    set({ radioTicker: null });
  },
  dismissLowFps: () => set({ lowFpsPrompt: false, lowFpsDismissed: true }),
  setMfdTab: (mfdTab) => set({ mfdTab }),
  setTouchControlsMode: (touchControlsMode) => {
    try {
      localStorage.setItem("f1_touch_mode", touchControlsMode);
    } catch {
      // ignore
    }
    set({ touchControlsMode });
  },
  setTouchSteerMode: (touchSteerMode) => {
    try {
      localStorage.setItem("f1_touch_steer", touchSteerMode);
    } catch {
      // ignore
    }
    set({ touchSteerMode });
  },
  setTiltSensitivity: (val) => {
    const tiltSensitivity = Math.max(0.5, Math.min(2.0, val));
    try {
      localStorage.setItem("f1_tilt_sens", String(tiltSensitivity));
    } catch {
      // ignore
    }
    set({ tiltSensitivity });
  },
  setTouchMfdOpen: (touchMfdOpen) => set({ touchMfdOpen }),
  dismissPortrait: () => set({ portraitDismissed: true }),
  setSelectedTrackId: (selectedTrackId) => set({ selectedTrackId }),
  setActiveDiscipline: (activeDiscipline) => set({ activeDiscipline }),
  setFrameCapMode: (frameCapMode) => {
    try { localStorage.setItem("f1_frame_cap", frameCapMode); } catch { /* ignore */ }
    set({ frameCapMode });
  },
  setShowPerfOverlay: (showPerfOverlay) => {
    try { localStorage.setItem("f1_perf_overlay", showPerfOverlay ? "1" : "0"); } catch { /* ignore */ }
    set({ showPerfOverlay });
  },
  setPitEntryAssist: (pitEntryAssist) => {
    try { localStorage.setItem("f1_pit_entry_assist", pitEntryAssist ? "1" : "0"); } catch { /* ignore */ }
    set({ pitEntryAssist });
  },
  setPitReleaseAssist: (pitReleaseAssist) => {
    try { localStorage.setItem("f1_pit_release_assist", pitReleaseAssist ? "1" : "0"); } catch { /* ignore */ }
    set({ pitReleaseAssist });
  },
  setCinematicPitCam: (cinematicPitCam) => {
    try { localStorage.setItem("f1_cinematic_pit_cam", cinematicPitCam ? "1" : "0"); } catch { /* ignore */ }
    set({ cinematicPitCam });
  },
}));
