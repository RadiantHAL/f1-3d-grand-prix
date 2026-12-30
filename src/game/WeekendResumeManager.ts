import {
  type CarSetup,
  type PendingUpgrade,
  type TeamUpgrades,
  type TireCompound,
  type TrackWeather,
} from "./Car";
import { type CarModelId, type VehicleClass } from "./CarCatalog";
import { type SavedGameState } from "./SaveManager";
import { type TrackId } from "./TrackPresets";

export const WEEKEND_RESUME_KEY = "f1_gp_weekend_resume_v1";

export type WeekendResumeMode = "WEEKEND" | "TEAM_PLUS" | "CAREER" | "CHAMPIONSHIP";
export type WeekendType = "STANDARD" | "SPRINT";

export interface WeekendSprintResult {
  teamId: CarModelId;
  driverName: string;
  pos: number;
  points: number;
}

export interface WeekendGridSlot {
  teamId: CarModelId;
  seat: 1 | 2;
  name: string;
  isPlayer: boolean;
}

export interface WeekendResumeState {
  version: 1;
  mode: WeekendResumeMode;
  rawGameMode: SavedGameState["gameMode"];
  weekendType: WeekendType;
  roundIndex: number;
  trackId: TrackId;
  trackName: string;
  discipline: VehicleClass;
  f1Era: 2025 | 2026;
  teamId: CarModelId;
  teamName: string;
  driverId: string;
  selectedRacerSlot: 1 | 2;
  vehicleId: string;
  sessionOrder: string[];
  rawQueue: string[];
  completedSessions: string[];
  nextSession: string;
  nextSessionIdx: number;
  sprintGrid: CarModelId[] | null;
  sprintGridEntries?: WeekendGridSlot[] | null;
  sprintResults: WeekendSprintResult[] | null;
  raceGrid: CarModelId[] | null;
  raceGridEntries?: WeekendGridSlot[] | null;
  carSetup: CarSetup;
  tyreAllocation: {
    selectedTire: TireCompound;
    nextPitTire: TireCompound;
  };
  weatherSchedule: {
    weatherMode: "random" | "chaos" | TrackWeather;
    weather: TrackWeather;
    weatherSeed: number;
    forecastAccuracy: "perfect" | "approximate";
    weatherState?: SavedGameState["weatherState"];
  };
  standings: {
    weekendPoints: Array<[CarModelId, number]>;
    careerPoints: Array<[CarModelId, number]>;
    constructorPoints: Array<[CarModelId, number]>;
  };
  budget: number;
  rdUpgrades: {
    upgrades: TeamUpgrades;
    pendingUpgrades: PendingUpgrade[];
    failedUpgradeParts: string[];
  };
  updatedAt: number;
}

/**
 * Converts the internal `SessionType[]` queue into canonical ordered weekend session IDs.
 * Repeated "practice" entries map sequentially to FP1, FP2, FP3.
 */
export function buildCanonicalSessionOrder(rawQueue: string[]): string[] {
  let fpCount = 0;
  return rawQueue.map((s) => {
    if (s === "practice") {
      fpCount += 1;
      return `FP${fpCount}`;
    }
    if (s === "sprint_quali") return "SPRINT_QUALI";
    if (s === "sprint_race") return "SPRINT_RACE";
    if (s === "quali") return "QUALI";
    if (s === "quali_q1") return "Q1";
    if (s === "quali_q2") return "Q2";
    if (s === "quali_q3") return "Q3";
    if (s === "gp_race") return "RACE";
    return s.toUpperCase();
  });
}

export function sessionShortPill(id: string): string {
  switch (id) {
    case "FP1":
    case "FP2":
    case "FP3":
    case "Q1":
    case "Q2":
    case "Q3":
    case "RACE":
      return id;
    case "SPRINT_QUALI":
      return "SQ";
    case "SPRINT_RACE":
      return "SR";
    case "QUALI":
      return "Q";
    default:
      return id;
  }
}

export function sessionDisplayLabel(id: string): string {
  switch (id) {
    case "FP1":
    case "FP2":
    case "FP3":
    case "Q1":
    case "Q2":
    case "Q3":
      return id;
    case "SPRINT_QUALI":
      return "SPRINT QUALI";
    case "SPRINT_RACE":
      return "SPRINT RACE";
    case "QUALI":
      return "QUALIFYING";
    case "RACE":
      return "MAIN RACE";
    default:
      return id.replace(/_/g, " ");
  }
}

export function resumeModeBadge(mode: WeekendResumeMode, weekendType: WeekendType): string {
  if (mode === "TEAM_PLUS") return weekendType === "SPRINT" ? "TEAM PLUS · SPRINT" : "TEAM PLUS";
  if (mode === "CAREER") return weekendType === "SPRINT" ? "CAREER · SPRINT" : "CAREER";
  if (mode === "CHAMPIONSHIP") return weekendType === "SPRINT" ? "CHAMPIONSHIP · SPRINT" : "CHAMPIONSHIP";
  return weekendType === "SPRINT" ? "SPRINT WEEKEND" : "RACE WEEKEND";
}

/**
 * Locks `finishedIdx` into `completedSessions` and advances `nextSession` to the next
 * uncompleted session in `sessionOrder`. Returns `null` when the final session (`RACE`)
 * completes, signaling the caller to clear the active weekend checkpoint.
 */
export function lockCompletedSession(
  state: WeekendResumeState,
  finishedIdx: number,
  patch?: Partial<WeekendResumeState>
): WeekendResumeState | null {
  const merged: WeekendResumeState = {
    ...state,
    ...patch,
    updatedAt: Date.now(),
  };
  const order = merged.sessionOrder;
  if (!order || order.length === 0) return null;

  const doneSet = new Set(merged.completedSessions);
  for (let i = 0; i <= finishedIdx && i < order.length; i++) {
    doneSet.add(order[i]);
  }
  const completedSessions = order.filter((id) => doneSet.has(id));

  let nextIdx = -1;
  for (let i = Math.max(0, finishedIdx + 1); i < order.length; i++) {
    if (!doneSet.has(order[i])) {
      nextIdx = i;
      break;
    }
  }
  if (nextIdx < 0) {
    return null;
  }

  return {
    ...merged,
    completedSessions,
    nextSessionIdx: nextIdx,
    nextSession: order[nextIdx],
    updatedAt: Date.now(),
  };
}

export function saveWeekendResume(state: WeekendResumeState): boolean {
  try {
    if (typeof localStorage === "undefined") return false;
    if (!state.sessionOrder.length || !state.nextSession) return false;
    if (state.completedSessions.includes(state.nextSession)) return false;
    localStorage.setItem(WEEKEND_RESUME_KEY, JSON.stringify(state));
    return true;
  } catch {
    return false;
  }
}

export function loadWeekendResume(): WeekendResumeState | null {
  try {
    if (typeof localStorage === "undefined") return null;
    const raw = localStorage.getItem(WEEKEND_RESUME_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<WeekendResumeState>;
    if (
      parsed.version !== 1 ||
      !Array.isArray(parsed.sessionOrder) ||
      parsed.sessionOrder.length === 0 ||
      !Array.isArray(parsed.rawQueue) ||
      parsed.rawQueue.length !== parsed.sessionOrder.length ||
      !Array.isArray(parsed.completedSessions) ||
      typeof parsed.nextSession !== "string" ||
      typeof parsed.nextSessionIdx !== "number"
    ) {
      return null;
    }
    if (
      parsed.nextSessionIdx < 0 ||
      parsed.nextSessionIdx >= parsed.sessionOrder.length
    ) {
      return null;
    }
    // Never allow a completed session to be returned as nextSession
    if (parsed.completedSessions.includes(parsed.nextSession)) {
      const firstOpen = parsed.sessionOrder.findIndex(
        (id) => !parsed.completedSessions!.includes(id)
      );
      if (firstOpen < 0) return null;
      parsed.nextSessionIdx = firstOpen;
      parsed.nextSession = parsed.sessionOrder[firstOpen];
    }
    return parsed as WeekendResumeState;
  } catch {
    return null;
  }
}

export function clearWeekendResume(): void {
  try {
    if (typeof localStorage === "undefined") return;
    localStorage.removeItem(WEEKEND_RESUME_KEY);
  } catch {
    // ignore storage errors
  }
}
