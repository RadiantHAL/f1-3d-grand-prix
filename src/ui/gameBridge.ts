import type { FrameCapMode, GraphicsQuality } from "../engine3d/Engine3D";
import type { F1EngineSoundMode } from "../engine3d/SoundEngine";
import type { TireCompound, TrackWeather } from "../game/Car";
import type { DamageMode } from "../game/DamageSystem";
import type { F1AiDifficultyId } from "../game/F1AiDifficulty";
import type { ErsDeployLevel, FuelMixMode, MfdTab } from "../store/useTelemetryStore";

export type CareerRuleKey = "mandatoryPit" | "safetyCar" | "flagsEnabled";
export type CareerModeKey = "team_career" | "driver_only" | "mario_kart";

export interface GameUiActions {
  setF1Difficulty: (id: F1AiDifficultyId) => void;
  startCareerRound: () => void;
  discardWeekendResume: () => void;
  returnToMainMenu: () => void;
  setCareerWeather: (w: "random" | "chaos" | TrackWeather) => void;
  setCareerLaps: (n: number) => void;
  buyUpgrade: (key: string, rush: boolean) => void;
  selectEngine: (id: string) => void;
  selectPuCar: (carIdx: 0 | 1) => void;
  fitPuUnit: (partIdx: number, unitIdx: number) => void;
  addPuUnit: (partIdx: number) => void;
  renewTeammate: () => void;
  signAgent: (name: string) => void;
  signSponsor: (id: string) => void;
  setCareerType: (mode: CareerModeKey) => void;
  toggleRule: (rule: CareerRuleKey) => void;
  setCalendarPreset: (count: number) => void;
  toggleCalendarTrack: (trackId: string) => void;
  toggleRacingSeries: () => void;
  sendTeamOrder: (slot: 1 | 2 | 3 | 4) => void;
  setFuelMix: (mix: FuelMixMode) => void;
  setErsLevel: (lvl: ErsDeployLevel) => void;
  commandTeammatePit: (tire: TireCompound) => void;
  finishFromPitWall: () => void;
  resolveDilemma: (choice: "a" | "b") => void;
  jumpToPuPool: (carIdx: 0 | 1) => void;

  // Broadcast HUD & In-Session Overlays
  setGraphicsQuality: (q: GraphicsQuality) => void;
  setVehicleQuality: (mode: "normal" | "blender") => void;
  setFrameCapMode: (mode: FrameCapMode) => void;
  setDamageMode: (mode: DamageMode) => void;
  resumeSession: () => void;
  restartSession: () => void;
  cycleCamera: () => void;
  setCameraMode: (mode: string) => void;
  setFov: (fov: number) => void;
  toggleAudioMute: () => void;
  toggleRadioVoice: () => void;
  toggleRacingLine: () => void;
  setF1EngineSound: (mode: F1EngineSoundMode) => void;
  toggleKeyHints: () => void;
  adjustBrakeBias: (delta: number) => void;
  adjustFrontWing: (delta: number) => void;
  toggleAutoRepairWing: () => void;
  setNextPitTire: (tire: TireCompound) => void;
  requestBox: () => void;
  proceedNextSession: () => void;
  cycleMfdTab: () => void;
  setMfdTab: (tab: MfdTab) => void;
  setTeammateFuelMix: (mix: FuelMixMode) => void;
  setTeammateErsLevel: (lvl: ErsDeployLevel) => void;
  toggleRadioMenu: () => void;
  executeRadioCommand: (cmd: 1 | 2 | 3 | 4 | 5) => void;
  startVoiceRadio: () => void;
  stopVoiceRadio: () => void;
  sendTypedRadioMessage: (text: string) => void;

  // Mobile Multi-Touch & Mario Kart PLUS
  setVirtualInput: (code: string, down: boolean) => void;
  triggerVirtualPress: (code: string) => void;
  setAnalogSteer: (value: number | null) => void;
  togglePause: () => void;
  toggleFullscreen: () => void;
  useMkItem: () => void;
  swapMkSlots: () => void;
  fuseMkSlots: () => void;
}
