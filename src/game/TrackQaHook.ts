/**
 * In-game deterministic QA mode (`?qa=1&track=<id>&discipline=<disc>&laps=1&pitTest=1&simSpeed=4`).
 * Exposes `window.__TRACK_QA__` for headless AI track testing (`scripts/ai_track_qa.ts`).
 */

import type { PlacementAuditReport } from "../qa/placementAuditor";
import type { InspectorCameraMode, InspectorFilter } from "../qa/inspectorOverlay";

export interface TrackQaConfig {
  enabled: boolean;
  inspect: boolean;
  rawTrack: string;
  presetTrackId: string;
  discipline: string;
  laps: number;
  pitTest: boolean;
  simSpeed: number;
}

export interface TrackInspectorApi {
  getReport: () => PlacementAuditReport | null;
  runAuditNow: () => PlacementAuditReport | null;
  jumpToIssue: (index: number) => boolean;
  jumpToPitPlace: (pitIndex: number) => boolean;
  clearJump: () => void;
  setCameraMode: (mode: InspectorCameraMode) => void;
  setFilter: (filter: InspectorFilter) => void;
  setPaused: (paused: boolean) => void;
  setSpeed: (mult: number) => void;
  exportJson: () => void;
}

export interface TrackQaSnapshot {
  ready: boolean;
  qaComplete: boolean;
  trackId: string;
  presetTrackId: string;
  discipline: string;
  position: { x: number; y: number; z: number };
  splineY: number;
  speedKmh: number;
  lap: number;
  completedLaps: number;
  targetLaps: number;
  sector: number;
  passedSectors: number[];
  offTrack: boolean;
  groundedWheels: number;
  verticalVelocity: number;
  isFlipped: boolean;
  collisionCount: number;
  pitState: string;
  pitCompleted: boolean;
  headingErrorDeg: number;
  fps: number;
  elapsedSec: number;
  consoleErrors: string[];
  network404s: string[];
}

export const QA_TRACK_ALIASES: Record<string, string> = {
  // Blender ID -> TrackPresets ID
  monza: "monza_park",
  monaco: "monte_azur",
  suzuka: "sakura_alps",
  silverstone: "silver_moor",
  interlagos: "inter_hills",
  cota: "cota_austin",
  zandvoort: "zandvoort_dunes",
  yas_marina: "yas_twilight",
  le_mans: "le_mans_sarthe",
  nordschleife: "nordschleife",
  sebring: "sebring_intl",
  daytona_road: "daytona_road",
  watkins_glen: "watkins_glen_gp",
  road_america: "road_america_gp",
  portimao: "portimao_algarve",
  paul_ricard: "paul_ricard",
  bathurst: "bathurst_panorama",
  bahrain: "bahrain_sakhir",
  jeddah: "jeddah_corniche",
  lusail: "lusail_qatar",
  shanghai: "shanghai_intl",
  baku: "baku_city",
  barcelona: "barcelona_catalunya",
  madring: "madring_madrid",
  montreal: "montreal_gilles",
  miami: "miami_autodrome",
  mexico_city: "mexico_rodriguez",
  las_vegas: "las_vegas_strip",
  hungaroring: "hungaroring",
  albert_park: "albert_park",
  fuji: "fuji_speedway",
  varmland: "varmland_snow",
  daytona_speedway: "daytona_oval",
  bristol_motor_speedway: "bristol_short",
  eldora_speedway: "eldora_dirt",
  spa: "spa_francorchamps",
  imola: "imola_enzo",
  // Direct identity fallbacks
  monza_park: "monza_park",
  monte_azur: "monte_azur",
  sakura_alps: "sakura_alps",
  silver_moor: "silver_moor",
  inter_hills: "inter_hills",
  spa_francorchamps: "spa_francorchamps",
  red_bull_ring: "red_bull_ring",
  cota_austin: "cota_austin",
  zandvoort_dunes: "zandvoort_dunes",
  marina_bay: "marina_bay",
  yas_twilight: "yas_twilight",
  imola_enzo: "imola_enzo",
  bathurst_panorama: "bathurst_panorama",
  le_mans_sarthe: "le_mans_sarthe",
  col_de_turini: "col_de_turini",
  varmland_snow: "varmland_snow",
  ouninpohja_finland: "ouninpohja_finland",
  daytona_oval: "daytona_oval",
  bristol_short: "bristol_short",
  charlotte_oval: "charlotte_oval",
  eldora_dirt: "eldora_dirt",
  bahrain_sakhir: "bahrain_sakhir",
  laguna_seca: "laguna_seca",
  fuji_speedway: "fuji_speedway",
  madring_madrid: "madring_madrid",
  watkins_glen_gp: "watkins_glen_gp",
  road_america_gp: "road_america_gp",
  portimao_algarve: "portimao_algarve",
};

export function inferDisciplineFromTrack(rawTrack: string): string {
  const id = rawTrack.toLowerCase();
  if (id.includes("le_mans") || id.includes("fuji") || id.includes("nordschleife") || id.includes("sebring") || id.includes("road_atlanta") || id.includes("daytona_road")) return "endurance";
  if (id.includes("bathurst") || id.includes("laguna") || id.includes("watkins_glen") || id.includes("road_america") || id.includes("portimao") || id.includes("paul_ricard") || id.includes("kyalami") || id.includes("misano") || id.includes("brands_hatch") || id.includes("donington") || id.includes("hockenheim") || id.includes("nurburgring_gp")) return "gt";
  if (id.includes("turini") || id.includes("varmland") || id.includes("fafe") || id.includes("ouninpohja")) return "rally";
  if (
    id.includes("daytona") ||
    id.includes("bristol") ||
    id.includes("charlotte") ||
    id.includes("eldora") ||
    id.includes("talladega") ||
    id.includes("pocono") ||
    id.includes("nascar") ||
    id.includes("oval")
  ) {
    return "nascar";
  }
  return "f1";
}

export function parseTrackQaConfig(): TrackQaConfig | null {
  if (typeof window === "undefined") return null;
  const params = new URLSearchParams(window.location.search);
  const qa = params.get("qa") === "1";
  const inspect = params.get("inspect") === "1";
  if (!qa && !inspect) return null;
  const rawTrack = (params.get("track") || "monza").trim().toLowerCase();
  const presetTrackId = QA_TRACK_ALIASES[rawTrack] ?? rawTrack;
  const discipline = (params.get("discipline") || inferDisciplineFromTrack(rawTrack)).trim().toLowerCase();
  const laps = Math.max(1, Math.min(5, Number(params.get("laps") || 1) || 1));
  const pitTest = params.get("pitTest") !== "0";
  const simSpeed = Math.max(1, Math.min(4, Number(params.get("simSpeed") || (inspect ? 2 : 4)) || 4));
  return { enabled: true, inspect, rawTrack, presetTrackId, discipline, laps, pitTest, simSpeed };
}

export function mapQaDisciplineToVehicleClass(discipline: string): "f1" | "gt3" | "rally" | "endurance" | "nascar" {
  switch (discipline) {
    case "gt":
    case "gt3":
    case "gt4":
    case "gte":
    case "gt2":
    case "cup":
      return "gt3";
    case "rally":
      return "rally";
    case "endurance":
    case "lmp2":
      return "endurance";
    case "nascar":
      return "nascar";
    default:
      return "f1";
  }
}

export function normalizeAngleDiffDeg(aRad: number, bRad: number): number {
  const diff = Math.atan2(Math.sin(aRad - bRad), Math.cos(aRad - bRad));
  return Math.abs((diff * 180) / Math.PI);
}

declare global {
  interface Window {
    __TRACK_QA__?: TrackQaSnapshot;
    __TRACK_INSPECTOR__?: TrackInspectorApi;
  }
}
