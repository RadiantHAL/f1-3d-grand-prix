import {
  type CarSetup,
  type PendingUpgrade,
  type SavedCarState,
  type TeamUpgrades,
  type TireCompound,
  type TrackWeather,
} from "./Car";
import { type CarModelId, type VehicleClass } from "./CarCatalog";
import { type CreatorProject } from "./CreatorTypes";
import { type TrackId } from "./TrackPresets";

export interface SavedGameState {
  version: 1;
  savedAt: number;
  gameMode:
    | "driver_only"
    | "team_career"
    | "simple_race"
    | "creator"
    | "time_trial"
    | "free_roam"
    | "challenge"
    | "mario_kart";
  selectedCarId: CarModelId;
  selectedRacerSlot: 1 | 2;
  selectedTrackId: TrackId;
  selectedTire: TireCompound;
  nextPitTire: TireCompound;
  weatherMode: "random" | "chaos" | TrackWeather;
  weather: TrackWeather;
  weatherSeed?: number;
  forecastAccuracy?: "perfect" | "approximate";
  weatherState?: import("./weather").WeekendWeather extends { exportState(): infer S } ? S : never;
  gpLaps: number;
  simpleLaps: number;
  aiMode?: "clean" | "balanced" | "aggressive" | "adaptive";
  aiDifficulty?: "easy" | "medium" | "hard" | "expert" | "legend";
  vehicleClass?: VehicleClass;
  racingCoins: number;
  unlimitedMoney?: boolean;
  simpleUpgrades: TeamUpgrades;
  creatorProject: CreatorProject;
  racingLineVisible: boolean;
  muted: boolean;
  playerSetup: CarSetup;
  enabledSessions: Record<string, boolean>;
  weekendQueue: string[];
  sessionIdx: number;
  phaseKind: "title" | "career_hq" | "creator" | "garage" | "grid_briefing" | "active" | "finished";
  raceTime: number;
  sessionTimeLeft: number;
  sprintGridOrder: CarModelId[] | null;
  gpGridOrder: CarModelId[] | null;
  weekendPoints: Array<[CarModelId, number]>;
  careerRound: number;
  careerBudget: number;
  careerUpgrades: TeamUpgrades;
  careerPendingUpgrades?: PendingUpgrade[];
  careerRdLog?: string[];
  seasonCalendar?: TrackId[];
  careerSprintRounds?: TrackId[];
  careerDuo?: import("../ui/careerDuo").Duo;
  careerDynamics?: import("./CareerDynamics").CareerDynamicsState;
  careerRoundCommitted?: boolean;
  racingSeriesEnabled?: boolean;
  careerPoints: Array<[CarModelId, number]>;
  constructorPoints: Array<[CarModelId, number]>;
  lastPrizeEarned: number;
  missedMandatoryPit: boolean;
  cars: SavedCarState[];
}

const SAVE_KEY = "f1_3d_gp_autosave_v1";
const RECORDS_KEY = "f1_3d_gp_records_v1";
const USERS_KEY = "f1_3d_gp_users_v1";
const ACTIVE_USER_KEY = "f1_3d_gp_active_user_v1";
const CAREER_SLOTS_KEY = "f1_3d_gp_career_slots_v1";
const ACTIVE_CAREER_SLOT_KEY = "f1_3d_gp_active_career_slot_v1";

export interface CareerWeekendProgress {
  trackId: TrackId;
  weekendQueue: string[];
  sessionIdx: number;
  phaseKind: "garage" | "grid_briefing" | "active" | "finished";
  sprintGridOrder: CarModelId[] | null;
  gpGridOrder: CarModelId[] | null;
  weekendPoints: Array<[CarModelId, number]>;
  weatherSeed: number;
  weather: TrackWeather;
  weatherState?: import("./weather").WeekendWeather extends { exportState(): infer S } ? S : never;
  playerSetup: CarSetup;
  selectedTire: TireCompound;
  nextPitTire: TireCompound;
  savedAt: number;
}

export interface CareerProfileSlot {
  slot: 1 | 2 | 3;
  occupied: boolean;
  careerName: string;
  level: number;
  credits: number;
  progressPct: number;
  gameMode: "driver_only" | "team_career";
  selectedCarId: CarModelId;
  selectedRacerSlot: 1 | 2;
  careerRound: number;
  careerBudget: number;
  careerUpgrades: TeamUpgrades;
  careerPendingUpgrades?: PendingUpgrade[];
  careerRdLog?: string[];
  seasonCalendar?: TrackId[];
  careerSprintRounds?: TrackId[];
  careerDuo?: import("../ui/careerDuo").Duo;
  careerDynamics?: import("./CareerDynamics").CareerDynamicsState;
  weekendProgress?: CareerWeekendProgress | null;
  careerPoints: Array<[CarModelId, number]>;
  constructorPoints: Array<[CarModelId, number]>;
  updatedAt: number;
}

function hashPassword(username: string, password: string): string {
  const input = `${username.toLowerCase()}::${password}::f1gp`;
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(16);
}

export interface LapRecord {
  trackId: string;
  trackName: string;
  bestLap: number;
  mode: string;
  carName: string;
  updatedAt: number;
}

export const SaveManager = {
  save(state: SavedGameState): boolean {
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify(state));
      return true;
    } catch {
      return false;
    }
  },

  load(): SavedGameState | null {
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as Partial<SavedGameState>;
      if (parsed.version !== 1 || !Array.isArray(parsed.cars)) {
        return null;
      }
      return parsed as SavedGameState;
    } catch {
      return null;
    }
  },

  clear(): void {
    try {
      localStorage.removeItem(SAVE_KEY);
    } catch {
      // ignore storage errors
    }
  },

  loadLapRecords(): Record<string, LapRecord> {
    try {
      const raw = localStorage.getItem(RECORDS_KEY);
      if (!raw) return {};
      return JSON.parse(raw) as Record<string, LapRecord>;
    } catch {
      return {};
    }
  },

  saveLapRecord(rec: LapRecord): void {
    try {
      const all = this.loadLapRecords();
      const existing = all[rec.trackId];
      if (!existing || rec.bestLap < existing.bestLap) {
        all[rec.trackId] = rec;
        localStorage.setItem(RECORDS_KEY, JSON.stringify(all));
      }
    } catch {
      // ignore storage errors
    }
  },

  registerAccount(username: string, password: string): { ok: boolean; msg: string } {
    const clean = username.trim();
    if (clean.length < 3 || password.length < 3) {
      return { ok: false, msg: "Username and password must be at least 3 characters." };
    }
    try {
      const raw = localStorage.getItem(USERS_KEY);
      const users: Record<string, string> = raw ? (JSON.parse(raw) as Record<string, string>) : {};
      const key = clean.toLowerCase();
      if (users[key]) {
        return { ok: false, msg: "Username already exists. Please log in." };
      }
      users[key] = hashPassword(clean, password);
      localStorage.setItem(USERS_KEY, JSON.stringify(users));
      localStorage.setItem(ACTIVE_USER_KEY, clean);
      return { ok: true, msg: `Account created and signed in as ${clean}.` };
    } catch {
      return { ok: false, msg: "Could not access local storage." };
    }
  },

  loginAccount(username: string, password: string): { ok: boolean; msg: string } {
    const clean = username.trim();
    if (!clean || !password) {
      return { ok: false, msg: "Enter both username and password." };
    }
    try {
      const raw = localStorage.getItem(USERS_KEY);
      const users: Record<string, string> = raw ? (JSON.parse(raw) as Record<string, string>) : {};
      const stored = users[clean.toLowerCase()];
      if (!stored || stored !== hashPassword(clean, password)) {
        return { ok: false, msg: "Invalid username or password." };
      }
      localStorage.setItem(ACTIVE_USER_KEY, clean);
      return { ok: true, msg: `Signed in as ${clean}.` };
    } catch {
      return { ok: false, msg: "Could not access local storage." };
    }
  },

  getActiveUser(): string | null {
    try {
      return localStorage.getItem(ACTIVE_USER_KEY);
    } catch {
      return null;
    }
  },

  logoutAccount(): void {
    try {
      localStorage.removeItem(ACTIVE_USER_KEY);
    } catch {
      // ignore storage errors
    }
  },

  loadCareerSlots(): [CareerProfileSlot, CareerProfileSlot, CareerProfileSlot] {
    const empty = (slot: 1 | 2 | 3): CareerProfileSlot => ({
      slot,
      occupied: false,
      careerName: "Formula Championship",
      level: 1,
      credits: 10000,
      progressPct: 0,
      gameMode: "team_career",
      selectedCarId: "rossa",
      selectedRacerSlot: 1,
      careerRound: 0,
      careerBudget: 10.0,
      careerUpgrades: { aeroLevel: 0, powerLevel: 0, pitLevel: 0 },
      careerPoints: [],
      constructorPoints: [],
      updatedAt: 0,
    });
    try {
      const raw = localStorage.getItem(CAREER_SLOTS_KEY);
      if (!raw) return [empty(1), empty(2), empty(3)];
      const parsed = JSON.parse(raw) as Partial<CareerProfileSlot>[];
      return [
        { ...empty(1), ...(parsed[0] ?? {}), slot: 1 },
        { ...empty(2), ...(parsed[1] ?? {}), slot: 2 },
        { ...empty(3), ...(parsed[2] ?? {}), slot: 3 },
      ];
    } catch {
      return [empty(1), empty(2), empty(3)];
    }
  },

  saveCareerSlot(slot: 1 | 2 | 3, data: CareerProfileSlot): void {
    try {
      const slots = this.loadCareerSlots();
      slots[slot - 1] = { ...data, slot, occupied: true, updatedAt: Date.now() };
      localStorage.setItem(CAREER_SLOTS_KEY, JSON.stringify(slots));
    } catch {
      // ignore storage errors
    }
  },

  deleteCareerSlot(slot: 1 | 2 | 3): void {
    try {
      const slots = this.loadCareerSlots();
      slots[slot - 1] = {
        slot,
        occupied: false,
        careerName: "Formula Championship",
        level: 1,
        credits: 10000,
        progressPct: 0,
        gameMode: "team_career",
        selectedCarId: "rossa",
        selectedRacerSlot: 1,
        careerRound: 0,
        careerBudget: 10.0,
        careerUpgrades: { aeroLevel: 0, powerLevel: 0, pitLevel: 0 },
        careerPoints: [],
        constructorPoints: [],
        updatedAt: 0,
      };
      localStorage.setItem(CAREER_SLOTS_KEY, JSON.stringify(slots));
    } catch {
      // ignore storage errors
    }
  },

  getActiveCareerSlot(): 1 | 2 | 3 {
    try {
      const v = Number(localStorage.getItem(ACTIVE_CAREER_SLOT_KEY));
      return v === 2 || v === 3 ? v : 1;
    } catch {
      return 1;
    }
  },

  setActiveCareerSlot(slot: 1 | 2 | 3): void {
    try {
      localStorage.setItem(ACTIVE_CAREER_SLOT_KEY, String(slot));
    } catch {
      // ignore storage errors
    }
  },
};
