import { createStore } from "zustand/vanilla";

export interface RaceTelemetrySnapshot {
  phase: string;
  speedKmh: number;
  gear: number;
  rpmRatio: number;
  ers: number;
  drsActive: boolean;
  position: number;
  totalCars: number;
  lap: number;
  totalLaps: number;
  weather: string;
  flag: string;
  safetyCarActive: boolean;
  tireCompound: string;
  tireWear: number;
  fuel: number;
  postProcessing: boolean;
}

export interface RaceStoreState extends RaceTelemetrySnapshot {
  syncTelemetry: (partial: Partial<RaceTelemetrySnapshot>) => void;
}

export const gameStore = createStore<RaceStoreState>((set) => ({
  phase: "title",
  speedKmh: 0,
  gear: 1,
  rpmRatio: 0,
  ers: 100,
  drsActive: false,
  position: 1,
  totalCars: 6,
  lap: 1,
  totalLaps: 20,
  weather: "dry",
  flag: "GREEN",
  safetyCarActive: false,
  tireCompound: "medium",
  tireWear: 100,
  fuel: 100,
  postProcessing: true,
  syncTelemetry: (partial) => set(partial),
}));
