import { create } from "zustand";
import { f1DifficultyLevel, type F1AiDifficultyId } from "../game/F1AiDifficulty";
import type { DrivingAssistConfig } from "../ai/drivingAssists";

export interface RaceSetupState {
  aiDifficulty: F1AiDifficultyId;
  aiDifficultyLevel: number;
  teamAccent: string;
  isMpHost: boolean;
  inMpRoom: boolean;
  assistOverrides: Partial<DrivingAssistConfig>;
  syncSetup: (partial: Partial<Omit<RaceSetupState, "syncSetup" | "setAssistOverride" | "clearAssistOverrides">>) => void;
  setAssistOverride: <K extends keyof DrivingAssistConfig>(key: K, value: DrivingAssistConfig[K]) => void;
  clearAssistOverrides: () => void;
}

export const useRaceSetupStore = create<RaceSetupState>((set) => ({
  aiDifficulty: "medium",
  aiDifficultyLevel: f1DifficultyLevel("medium"),
  teamAccent: "#e10600",
  isMpHost: true,
  inMpRoom: false,
  assistOverrides: {},
  syncSetup: (partial) => set((state) => ({ ...state, ...partial })),
  setAssistOverride: (key, value) =>
    set((state) => ({ assistOverrides: { ...state.assistOverrides, [key]: value } })),
  clearAssistOverrides: () => set({ assistOverrides: {} }),
}));
