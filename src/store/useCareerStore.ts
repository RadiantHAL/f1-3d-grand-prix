import { create } from "zustand";
import { newDuo, type Duo } from "../ui/careerDuo";
import {
  newCareerDynamics,
  type CareerDynamicsState,
  type DriverRatingSet,
  type GridRankCategory,
  type GridRankEntry,
} from "../game/CareerDynamics";
import type { WeekendResumeState } from "../game/WeekendResumeManager";

export type CareerTab = "overview" | "car" | "drivers" | "teams" | "season";

export interface CareerStandingRow {
  pos: number;
  name: string;
  team: string;
  color: string;
  pts: number;
  isPlayer: boolean;
}

export interface CareerConstructorRow {
  pos: number;
  team: string;
  color: string;
  pts: number;
  isPlayer: boolean;
}

export interface CareerCalendarEntry {
  id: string;
  name: string;
  country: string;
  roundNum: number | null;
  active: boolean;
  isSprint: boolean;
  status: "done" | "next" | "upcoming" | "off";
}

export interface CareerPendingItem {
  partKey: string;
  label: string;
  mode: "STD" | "RUSH";
  readyRound: number;
  racesLeft: number;
  targetLevel: number;
  riskFail: boolean;
}

export interface CareerState {
  open: boolean;
  activeTab: CareerTab;
  settingsOpen: boolean;

  gameMode: string;
  round: number;
  totalRounds: number;
  resumeSessionLabel: string | null;
  weekendResume: WeekendResumeState | null;
  budget: number;
  costCapLimit: number;
  costCapSpent: number;
  constructorsRank: number;
  seasonalTarget: string;

  nextTrack: {
    id: string;
    name: string;
    country: string;
    isSprint: boolean;
    laps: number;
  } | null;

  driverName: string;
  teamName: string;
  teamId: string;
  teamAccent: string;
  carNumber: number;
  driver2Number: number;
  driverLevel: number;
  driverXp: number;
  driverXpNext: number;
  myPoints: number;

  weatherMode: string;
  customLaps: number;
  maxLaps: number;
  racingSeriesEnabled: boolean;
  rules: {
    mandatoryPit: boolean;
    safetyCar: boolean;
    flagsEnabled: boolean;
  };

  upgrades: Record<string, number>;
  engineSupplier: string;
  pendingUpgrades: CareerPendingItem[];
  failedUpgradeParts: string[];
  rdLog: string[];

  carStats: {
    aero: number;
    power: number;
    chassis: number;
    reliability: number;
    pit: number;
  };
  driverStats: {
    pace: number;
    racecraft: number;
    awareness: number;
    tyreMgmt: number;
  };
  playerRatings: DriverRatingSet;
  teammateRatings: DriverRatingSet;

  duo: Duo;
  teammateName: string;
  teammateSalary: number;

  dynamics: CareerDynamicsState;
  gridRanking: GridRankEntry[];
  gridRankFilter: GridRankCategory;

  driverStandings: CareerStandingRow[];
  constructorStandings: CareerConstructorRow[];
  calendar: CareerCalendarEntry[];
  boardConfidence: number;
  regulationNote: string;

  syncCareer: (
    partial: Partial<Omit<CareerState, "syncCareer" | "setTab" | "setSettingsOpen" | "setGridRankFilter">>
  ) => void;
  setTab: (tab: CareerTab) => void;
  setSettingsOpen: (open: boolean) => void;
  setGridRankFilter: (filter: GridRankCategory) => void;
}

export const useCareerStore = create<CareerState>((set) => ({
  open: false,
  activeTab: "overview",
  settingsOpen: false,

  gameMode: "team_career",
  round: 1,
  totalRounds: 11,
  resumeSessionLabel: null,
  weekendResume: null,
  budget: 10,
  costCapLimit: 135,
  costCapSpent: 0,
  constructorsRank: 1,
  seasonalTarget: "Finish Top 5 in Constructors",

  nextTrack: null,

  driverName: "DRIVER",
  teamName: "TEAM",
  teamId: "rossa",
  teamAccent: "#e10600",
  carNumber: 16,
  driver2Number: 44,
  driverLevel: 1,
  driverXp: 0,
  driverXpNext: 100,
  myPoints: 0,

  weatherMode: "random",
  customLaps: 20,
  maxLaps: 53,
  racingSeriesEnabled: false,
  rules: {
    mandatoryPit: true,
    safetyCar: true,
    flagsEnabled: true,
  },

  upgrades: {},
  engineSupplier: "honda",
  pendingUpgrades: [],
  failedUpgradeParts: [],
  rdLog: [],

  carStats: { aero: 55, power: 55, chassis: 55, reliability: 60, pit: 50 },
  driverStats: { pace: 78, racecraft: 76, awareness: 74, tyreMgmt: 75 },
  playerRatings: { pace: 86, consist: 82, tyreMgmt: 80, wetSkill: 79 },
  teammateRatings: { pace: 84, consist: 80, tyreMgmt: 81, wetSkill: 78 },

  duo: newDuo(),
  teammateName: "TEAMMATE",
  teammateSalary: 0.3,

  dynamics: newCareerDynamics(),
  gridRanking: [],
  gridRankFilter: "overall",

  driverStandings: [],
  constructorStandings: [],
  calendar: [],
  boardConfidence: 72,
  regulationNote:
    "2026 Active Aero & 50/50 Hybrid PU regulations active. Lower-ranked teams receive extra wind-tunnel catch-up allocation.",

  syncCareer: (partial) => set((state) => ({ ...state, ...partial })),
  setTab: (activeTab) => set({ activeTab }),
  setSettingsOpen: (settingsOpen) => set({ settingsOpen }),
  setGridRankFilter: (gridRankFilter) => set({ gridRankFilter }),
}));
