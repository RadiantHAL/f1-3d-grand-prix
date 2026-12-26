import { create } from "zustand";
import { f1DifficultyLevel, type F1AiDifficultyId } from "../game/F1AiDifficulty";

export interface RaceSetupState {
  aiDifficulty: F1AiDifficultyId;
  aiDifficultyLevel: number;
  teamAccent: string;
  isMpHost: boolean;
  inMpRoom: boolean;
  syncSetup: (partial: Partial<Omit<RaceSetupState, "syncSetup">>) => void;
}

export const useRaceSetupStore = create<RaceSetupState>((set) => ({
  aiDifficulty: "medium",
  aiDifficultyLevel: f1DifficultyLevel("medium"),
  teamAccent: "#e10600",
  isMpHost: true,
  inMpRoom: false,
  syncSetup: (partial) => set((state) => ({ ...state, ...partial })),
}));
