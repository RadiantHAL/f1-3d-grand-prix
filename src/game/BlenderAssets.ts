import * as THREE from "three";
import { DRACOLoader } from "three/examples/jsm/loaders/DRACOLoader.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { type CarModelId, type CarTeamSpec, type VehicleClass } from "./CarCatalog";
import { type F1CarRig } from "./F1CarModel";
import { type F1RegYear, f1LiveryTexture, getF1PaintFinish } from "./F1Livery";
import { isGtRoster, isHyperRoster } from "./GtRoster";
import { HYPER_TEAMS } from "./HyperRoster";
import { hyperLiveryTexture } from "./HyperLivery";
import { gtLiveryTexture } from "./GtLivery";

export type BlenderModelKey =
  | "pit_garage"
  | "track_gantry"
  | "grandstand"
  | "floodlight_tower"
  | "drs_board"
  | "tyre_wall"
  | "catch_fence"
  | "braking_board"
  | "track_trees"
  | "pit_gantry"
  | "pit_wall_pod"
  | "pit_equip_front_jack"
  | "pit_equip_rear_jack"
  | "pit_equip_wing_trolley"
  | "pit_equip_tyre_trolley"
  | "pit_crew_figure";

const TEAM_TO_VEHICLE_ID: Record<CarModelId, string> = {
  rossa: "ferrari_sf25",
  apex_rb: "redbull_rb21",
  silver_arrow: "mercedes_w16",
  papaya: "mclaren_mcl39",
  emerald: "aston_martin_amr25",
  enstone: "alpine_a525",
  grove: "williams_fw47",
  faenza: "racing_bulls_vcarb02",
  kannapolis: "haas_vf25",
  hinwil: "sauber_c45",
  detroit: "cadillac_c25",
};

const TEAM_TO_VEHICLE_ID_2026: Record<CarModelId, string> = {
  rossa: "ferrari_sf26",
  apex_rb: "redbull_rb22",
  silver_arrow: "mercedes_w17",
  papaya: "mclaren_mcl40",
  emerald: "aston_martin_amr26",
  enstone: "alpine_a526",
  grove: "williams_fw48",
  faenza: "racing_bulls_vcarb03",
  kannapolis: "haas_vf26",
  hinwil: "audi_r26",
  detroit: "cadillac_c26",
};

const TEAM_TO_GT_VEHICLE_ID: Record<CarModelId, string> = {
  rossa: "ferrari_296_gt3",
  apex_rb: "porsche_911_gt3r",
  silver_arrow: "mercedes_amg_gt3",
  papaya: "mclaren_720s_gt3",
  emerald: "aston_martin_vantage_gt3",
  enstone: "bmw_m4_gt3",
  grove: "audi_r8_lms_gt3",
  faenza: "lamborghini_huracan_gt3",
  kannapolis: "ford_mustang_gt3",
  hinwil: "acura_nsx_gt3",
  detroit: "lexus_rcf_gt3",
};

const TEAM_TO_RALLY_VEHICLE_ID: Record<CarModelId, string> = {
  rossa: "citroen_c4_wrc",
  apex_rb: "ford_puma_rally1",
  silver_arrow: "peugeot_206_wrc",
  papaya: "toyota_gr_yaris_rally1",
  emerald: "ford_focus_wrc",
  enstone: "hyundai_i20_rally1",
  grove: "subaru_impreza_wrc_2001",
  faenza: "skoda_fabia_rs_rally2",
  kannapolis: "mitsubishi_lancer_evo9",
  hinwil: "lancia_delta_integrale",
  detroit: "audi_quattro_s1",
};

const TEAM_TO_NASCAR_VEHICLE_ID: Record<CarModelId, string> = {
  rossa: "chevy_camaro_zl1_nascar",
  apex_rb: "ford_mustang_dark_horse_nascar",
  silver_arrow: "toyota_camry_xse_nascar",
  papaya: "chevy_zl1_trackhouse_1",
  emerald: "ford_dark_horse_rfk_6",
  enstone: "toyota_camry_23xi_45",
  grove: "chevy_zl1_rcr_8",
  faenza: "ford_dark_horse_frm_34",
  kannapolis: "toyota_camry_legacy_43",
  hinwil: "chevy_camaro_zl1_nascar",
  detroit: "ford_mustang_dark_horse_nascar",
};

const UNIQUE_VEHICLE_IDS = Array.from(new Set(Object.values(TEAM_TO_VEHICLE_ID)));
const UNIQUE_VEHICLE_IDS_2026 = Array.from(new Set(Object.values(TEAM_TO_VEHICLE_ID_2026)));
const UNIQUE_GT_IDS = Array.from(new Set(Object.values(TEAM_TO_GT_VEHICLE_ID)));
const UNIQUE_RALLY_IDS = Array.from(new Set(Object.values(TEAM_TO_RALLY_VEHICLE_ID)));
const UNIQUE_NASCAR_IDS = Array.from(new Set(Object.values(TEAM_TO_NASCAR_VEHICLE_ID)));
const UNIQUE_ENDURANCE_IDS = Object.values(HYPER_TEAMS).map((t) => t.model);

let lowMemoryLodMode = false;
export function setLowMemoryLodMode(enabled: boolean): void {
  lowMemoryLodMode = enabled;
}
export function isLowMemoryLodMode(): boolean {
  return lowMemoryLodMode;
}

let f1RegYear: F1RegYear = 2026;
try {
  if (typeof localStorage !== "undefined") {
    const savedY = localStorage.getItem("f1_reg_year");
    if (savedY === "2025" || savedY === "2026") f1RegYear = Number(savedY) as F1RegYear;
  }
} catch {
  // ignore storage errors
}

export function getF1RegYear(): F1RegYear {
  return f1RegYear;
}

export function setF1RegYear(year: F1RegYear): void {
  f1RegYear = year;
  try {
    if (typeof localStorage !== "undefined") {
      localStorage.setItem("f1_reg_year", String(year));
    }
  } catch {
    // ignore storage errors
  }
}

// These models live in public/models/props/, shared with the track loaders.
const PROP_KEYS = new Set<BlenderModelKey>([
  "pit_garage",
  "grandstand",
  "floodlight_tower",
  "drs_board",
  "tyre_wall",
  "catch_fence",
  "braking_board",
  "track_trees",
]);

export function disposeObject3D(root: THREE.Object3D, disposeTextures = false): void {
  root.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      obj.geometry?.dispose();
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of mats) {
        if (!m) continue;
        if (disposeTextures && m instanceof THREE.MeshStandardMaterial) {
          m.map?.dispose();
          m.normalMap?.dispose();
          m.roughnessMap?.dispose();
          m.metalnessMap?.dispose();
        }
        m.dispose();
      }
    }
  });
}

function optimizeGltfTextures(scene: THREE.Group): void {
  const maxAniso = lowMemoryLodMode ? 2 : 4;
  scene.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    obj.castShadow = true;
    obj.receiveShadow = true;
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    for (const m of mats) {
      if (m instanceof THREE.MeshStandardMaterial && m.map) {
        m.map.anisotropy = Math.min(m.map.anisotropy || maxAniso, maxAniso);
        m.map.generateMipmaps = true;
      }
    }
  });
}

const cache = new Map<BlenderModelKey, THREE.Group>();
const vehicleCache = new Map<string, THREE.Group>(); // key: `${cat}_${id}_lod0|1`
let playerVehicleOverride: {
  id: string;
  category: string;
  paintHex?: number;
  wheelHex?: number;
} | null = null;

export async function setPlayerSelectedVehicle(
  id: string,
  category: string,
  customPaintHex?: string,
  customWheelHex?: string
): Promise<boolean> {
  const cacheKey = `${category}_${id}_lod0`;
  if (!vehicleCache.has(cacheKey)) {
    const url = `/models/vehicles/${category}/${id}_lod0.glb`;
    try {
      const gltf = await loader.loadAsync(url);
      gltf.scene.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          obj.castShadow = true;
          obj.receiveShadow = true;
        }
      });
      vehicleCache.set(cacheKey, gltf.scene);
    } catch (error) {
      console.error("[BlenderAssets] Failed to load selected vehicle GLB:", {
        id,
        vehicleClass: category,
        url,
        error,
      });
      return false;
    }
  }
  const paintHex = customPaintHex ? Number.parseInt(customPaintHex.replace("#", ""), 16) : undefined;
  const wheelHex = customWheelHex ? Number.parseInt(customWheelHex.replace("#", ""), 16) : undefined;
  playerVehicleOverride = {
    id,
    category,
    paintHex: Number.isFinite(paintHex) ? paintHex : undefined,
    wheelHex: Number.isFinite(wheelHex) ? wheelHex : undefined,
  };
  return true;
}

export function clearPlayerSelectedVehicle(): void {
  playerVehicleOverride = null;
}

const remoteVehicleOverrides = new Map<string, { id: string; category: string }>();

export function getF1VehicleIdForTeam(teamId: CarModelId, era: 2025 | 2026 = f1RegYear): string {
  const map = era === 2026 ? TEAM_TO_VEHICLE_ID_2026 : TEAM_TO_VEHICLE_ID;
  return map[teamId];
}

export function getTeamForVehicleId(vehicleId: string, discipline: string): CarModelId | null {
  if (discipline === "endurance") {
    for (const [tid, spec] of Object.entries(HYPER_TEAMS)) {
      if (spec.model === vehicleId) return tid as CarModelId;
    }
  }
  if (discipline === "gt3" || discipline === "endurance") {
    for (const [tid, vid] of Object.entries(TEAM_TO_GT_VEHICLE_ID)) {
      if (vid === vehicleId) return tid as CarModelId;
    }
  }
  if (discipline === "rally") {
    for (const [tid, vid] of Object.entries(TEAM_TO_RALLY_VEHICLE_ID)) {
      if (vid === vehicleId) return tid as CarModelId;
    }
  }
  if (discipline === "nascar") {
    for (const [tid, vid] of Object.entries(TEAM_TO_NASCAR_VEHICLE_ID)) {
      if (vid === vehicleId) return tid as CarModelId;
    }
  }
  return null;
}

export async function setRemoteVehicleOverride(
  teamId: string,
  seat: 1 | 2,
  id: string,
  category: string
): Promise<boolean> {
  const cacheKey = `${category}_${id}_lod0`;
  if (!vehicleCache.has(cacheKey)) {
    const url = `/models/vehicles/${category}/${id}_lod0.glb`;
    try {
      const gltf = await loader.loadAsync(url);
      gltf.scene.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          obj.castShadow = true;
          obj.receiveShadow = true;
        }
      });
      vehicleCache.set(cacheKey, gltf.scene);
    } catch (error) {
      console.error("[BlenderAssets] Failed to load remote vehicle GLB:", {
        id,
        vehicleClass: category,
        url,
        error,
      });
      return false;
    }
  }
  remoteVehicleOverrides.set(`${teamId}:${seat}`, { id, category });
  return true;
}

export function clearRemoteVehicleOverrides(): void {
  remoteVehicleOverrides.clear();
}

export function getPlayerSelectedVehicle() {
  return playerVehicleOverride;
}
const loader = new GLTFLoader();
const dracoLoader = new DRACOLoader();
dracoLoader.setDecoderPath("/draco/gltf/");
loader.setDRACOLoader(dracoLoader);
let propsLoaded = false;
const loadedSessionClasses = new Set<string>();

const PROP_KEYS_LIST: BlenderModelKey[] = [
  "pit_garage",
  "track_gantry",
  "grandstand",
  "floodlight_tower",
  "drs_board",
  "tyre_wall",
  "catch_fence",
  "braking_board",
  "track_trees",
  "pit_gantry",
  "pit_wall_pod",
  "pit_equip_front_jack",
  "pit_equip_rear_jack",
  "pit_equip_wing_trolley",
  "pit_equip_tyre_trolley",
  "pit_crew_figure",
];

export interface SafetyCarSpec {
  id: string;
  label: string;
  category: string;
  url: string;
  cacheKey: string;
  primaryHex: number;
  accentHex: number;
  lightbarStyle: "fia" | "rally_zero" | "nascar_pace";
  hasRearStrobes: boolean;
}

export const SAFETY_CAR_GLB = {
  id: "mercedes_amg_gt3",
  category: "gt",
  url: "/models/vehicles/gt/mercedes_amg_gt3_lod1.glb",
  cacheKey: "gt_mercedes_amg_gt3_lod1",
} as const;

function trackHash(trackId?: string): number {
  const s = trackId ?? "default";
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return h;
}

export const SAFETY_CAR_SPECS: readonly SafetyCarSpec[] = [
  {
    id: "f1_aston_martin_vantage_sc",
    label: "ASTON MARTIN VANTAGE FIA SAFETY CAR",
    category: "gt",
    url: "/models/safety_cars/f1_aston_martin_vantage_sc_lod1.glb",
    cacheKey: "sc_f1_aston_martin_vantage_lod1",
    primaryHex: 0x00594f,
    accentHex: 0xc5e86c,
    lightbarStyle: "fia",
    hasRearStrobes: false,
  },
  {
    id: "f1_mercedes_amg_gt_sc",
    label: "MERCEDES-AMG GT FIA SAFETY CAR",
    category: "gt",
    url: "/models/safety_cars/f1_mercedes_amg_gt_sc_lod1.glb",
    cacheKey: "sc_f1_mercedes_amg_gt_lod1",
    primaryHex: 0xd90429,
    accentHex: 0x111318,
    lightbarStyle: "fia",
    hasRearStrobes: false,
  },
  {
    id: "gt_audi_r8_v10_sc",
    label: "AUDI R8 V10 OFFICIAL GT SAFETY CAR",
    category: "gt",
    url: "/models/safety_cars/gt_audi_r8_v10_sc_lod1.glb",
    cacheKey: "sc_gt_audi_r8_v10_lod1",
    primaryHex: 0xe2e8f0,
    accentHex: 0xdc2626,
    lightbarStyle: "fia",
    hasRearStrobes: false,
  },
  {
    id: "gt_bmw_m4_sc",
    label: "BMW M4 OFFICIAL GT SAFETY CAR",
    category: "gt",
    url: "/models/safety_cars/gt_bmw_m4_sc_lod1.glb",
    cacheKey: "sc_gt_bmw_m4_lod1",
    primaryHex: 0xf8fafc,
    accentHex: 0x2563eb,
    lightbarStyle: "fia",
    hasRearStrobes: false,
  },
  {
    id: "endurance_porsche_911_wec_sc",
    label: "PORSCHE 911 FIA WEC SAFETY CAR",
    category: "gt",
    url: "/models/safety_cars/endurance_porsche_911_wec_sc_lod1.glb",
    cacheKey: "sc_endurance_porsche_911_wec_lod1",
    primaryHex: 0xf8fafc,
    accentHex: 0xe10600,
    lightbarStyle: "fia",
    hasRearStrobes: true,
  },
  {
    id: "rally_gr_yaris_zero_car",
    label: "FIA WRC ZERO-CAR (0) COURSE SAFETY",
    category: "rally",
    url: "/models/safety_cars/rally_gr_yaris_zero_car_lod1.glb",
    cacheKey: "sc_rally_gr_yaris_zero_lod1",
    primaryHex: 0xf8fafc,
    accentHex: 0xf59e0b,
    lightbarStyle: "rally_zero",
    hasRearStrobes: false,
  },
  {
    id: "nascar_mustang_dark_horse_pace",
    label: "FORD MUSTANG DARK HORSE PACE CAR",
    category: "nascar",
    url: "/models/safety_cars/nascar_mustang_dark_horse_pace_lod1.glb",
    cacheKey: "sc_nascar_mustang_dark_horse_lod1",
    primaryHex: 0xf8fafc,
    accentHex: 0x1d4ed8,
    lightbarStyle: "nascar_pace",
    hasRearStrobes: true,
  },
  {
    id: "nascar_chevy_zl1_pace",
    label: "CHEVROLET ZL1 OFFICIAL PACE CAR",
    category: "nascar",
    url: "/models/safety_cars/nascar_chevy_zl1_pace_lod1.glb",
    cacheKey: "sc_nascar_chevy_zl1_lod1",
    primaryHex: 0xdc2626,
    accentHex: 0xf8fafc,
    lightbarStyle: "nascar_pace",
    hasRearStrobes: true,
  },
  {
    id: "nascar_toyota_camry_pace",
    label: "TOYOTA CAMRY XSE OFFICIAL PACE CAR",
    category: "nascar",
    url: "/models/safety_cars/nascar_toyota_camry_pace_lod1.glb",
    cacheKey: "sc_nascar_toyota_camry_lod1",
    primaryHex: 0xf8fafc,
    accentHex: 0xdc2626,
    lightbarStyle: "nascar_pace",
    hasRearStrobes: true,
  },
];

export function getSafetyCarSpecById(id: string): SafetyCarSpec | null {
  return SAFETY_CAR_SPECS.find((s) => s.id === id) ?? null;
}

export function getSafetyCarSpec(vehicleClass: VehicleClass, trackId?: string): SafetyCarSpec {
  const h = trackHash(trackId);
  if (vehicleClass === "f1") {
    return SAFETY_CAR_SPECS[h % 2 === 0 ? 0 : 1];
  }
  if (vehicleClass === "gt") {
    return SAFETY_CAR_SPECS[h % 2 === 0 ? 2 : 3];
  }
  if (vehicleClass === "endurance") {
    return SAFETY_CAR_SPECS[4];
  }
  if (vehicleClass === "rally") {
    return SAFETY_CAR_SPECS[5];
  }
  return SAFETY_CAR_SPECS[6 + (h % 3)];
}

export function preloadSafetyCarBySpec(spec: SafetyCarSpec, onReady?: () => void): void {
  if (vehicleCache.has(spec.cacheKey)) {
    onReady?.();
    return;
  }
  if (inFlightGlbUrls.has(spec.url)) {
    return;
  }
  inFlightGlbUrls.add(spec.url);
  loader.load(
    spec.url,
    (gltf) => {
      inFlightGlbUrls.delete(spec.url);
      failedGlbUrls.delete(spec.url);
      optimizeGltfTextures(gltf.scene);
      vehicleCache.set(spec.cacheKey, gltf.scene);
      notifyVehicleGlbLoaded();
      onReady?.();
    },
    undefined,
    (error) => {
      inFlightGlbUrls.delete(spec.url);
      failedGlbUrls.add(spec.url);
      console.error("[BlenderAssets] Failed to load Safety Car GLB:", { id: spec.id, url: spec.url, error });
      onReady?.();
    }
  );
}

const vehicleGlbListeners = new Set<() => void>();
const inFlightGlbUrls = new Set<string>();
const failedGlbUrls = new Set<string>();

export function onVehicleGlbLoaded(cb: () => void): () => void {
  vehicleGlbListeners.add(cb);
  return () => {
    vehicleGlbListeners.delete(cb);
  };
}

function notifyVehicleGlbLoaded(): void {
  for (const cb of vehicleGlbListeners) {
    try {
      cb();
    } catch (err) {
      console.error("[BlenderAssets] GLB loaded listener error:", err);
    }
  }
}

export function getSafetyCarGlbScene(spec?: SafetyCarSpec): THREE.Group | null {
  const key = spec ? spec.cacheKey : SAFETY_CAR_GLB.cacheKey;
  return vehicleCache.get(key) ?? null;
}

export function preloadSafetyCarForDiscipline(
  vehicleClass: VehicleClass,
  trackId?: string,
  onReady?: () => void
): SafetyCarSpec {
  const spec = getSafetyCarSpec(vehicleClass, trackId);
  if (vehicleCache.has(spec.cacheKey)) {
    onReady?.();
    return spec;
  }
  if (inFlightGlbUrls.has(spec.url)) {
    return spec;
  }
  inFlightGlbUrls.add(spec.url);
  loader.load(
    spec.url,
    (gltf) => {
      inFlightGlbUrls.delete(spec.url);
      failedGlbUrls.delete(spec.url);
      optimizeGltfTextures(gltf.scene);
      vehicleCache.set(spec.cacheKey, gltf.scene);
      notifyVehicleGlbLoaded();
      onReady?.();
    },
    undefined,
    (error) => {
      inFlightGlbUrls.delete(spec.url);
      failedGlbUrls.add(spec.url);
      console.error("[BlenderAssets] Failed to load discipline Safety Car GLB:", {
        id: spec.id,
        vehicleClass,
        url: spec.url,
        error,
      });
      onReady?.();
    }
  );
  return spec;
}

export function preloadSafetyCarGlb(onReady?: () => void): void {
  preloadSafetyCarForDiscipline("f1", undefined, onReady);
}

export function getVehicleGlbInfo(
  vehicleClass: VehicleClass,
  teamId: CarModelId,
  lod: "lod0" | "lod1" | "lod2" = "lod1"
): { id: string; category: string; url: string; cacheKey: string } {
  if (vehicleClass === "gt") {
    const gid = TEAM_TO_GT_VEHICLE_ID[teamId] ?? TEAM_TO_GT_VEHICLE_ID.rossa;
    return {
      id: gid,
      category: "gt",
      url: `/models/vehicles/gt/${gid}_${lod}.glb`,
      cacheKey: `gt_${gid}_${lod}`,
    };
  }
  if (vehicleClass === "rally") {
    const rid = TEAM_TO_RALLY_VEHICLE_ID[teamId] ?? TEAM_TO_RALLY_VEHICLE_ID.rossa;
    return {
      id: rid,
      category: "rally",
      url: `/models/vehicles/rally/${rid}_${lod}.glb`,
      cacheKey: `rally_${rid}_${lod}`,
    };
  }
  if (vehicleClass === "nascar") {
    const nid = TEAM_TO_NASCAR_VEHICLE_ID[teamId] ?? TEAM_TO_NASCAR_VEHICLE_ID.rossa;
    return {
      id: nid,
      category: "nascar",
      url: `/models/vehicles/nascar/${nid}_${lod}.glb`,
      cacheKey: `nascar_${nid}_${lod}`,
    };
  }
  if (vehicleClass === "endurance") {
    const eid = HYPER_TEAMS[teamId]?.model ?? Object.values(HYPER_TEAMS)[0].model;
    return {
      id: eid,
      category: "endurance",
      url: `/models/vehicles/endurance/${eid}_${lod}.glb`,
      cacheKey: `endurance_${eid}_${lod}`,
    };
  }
  const map = f1RegYear === 2026 ? TEAM_TO_VEHICLE_ID_2026 : TEAM_TO_VEHICLE_ID;
  const fid = map[teamId] ?? map.rossa;
  return {
    id: fid,
    category: "f1",
    url: `/models/vehicles/f1/${fid}_${lod}.glb`,
    cacheKey: `f1_${fid}_${lod}`,
  };
}

function ensureVehicleGlbLoaded(
  vehicleClass: VehicleClass,
  teamId: CarModelId,
  lod: "lod0" | "lod1" | "lod2"
): void {
  const info = getVehicleGlbInfo(vehicleClass, teamId, lod);
  if (vehicleCache.has(info.cacheKey) || inFlightGlbUrls.has(info.url) || failedGlbUrls.has(info.url)) {
    return;
  }
  inFlightGlbUrls.add(info.url);
  loader.load(
    info.url,
    (gltf) => {
      inFlightGlbUrls.delete(info.url);
      failedGlbUrls.delete(info.url);
      optimizeGltfTextures(gltf.scene);
      vehicleCache.set(info.cacheKey, gltf.scene);
      notifyVehicleGlbLoaded();
    },
    undefined,
    (error) => {
      inFlightGlbUrls.delete(info.url);
      failedGlbUrls.add(info.url);
      console.error("[BlenderAssets] Failed to load vehicle GLB:", {
        id: info.id,
        vehicleClass,
        url: info.url,
        error,
      });
    }
  );
}

/** Lazy first-load helper: fetches the active preview car GLB (lod0 on desktop, lod1 on low-memory) for the Main Menu. */
export function preloadPreviewVehicle(
  vehicleClass: VehicleClass,
  teamId: CarModelId,
  onReady?: () => void
): void {
  if (vehicleQualityMode === "blender") {
    preloadSafetyCarGlb();
  }
  const lod: "lod0" | "lod1" = lowMemoryLodMode ? "lod1" : "lod0";
  const info = getVehicleGlbInfo(vehicleClass, teamId, lod);
  if (vehicleCache.has(info.cacheKey)) {
    onReady?.();
    return;
  }
  if (inFlightGlbUrls.has(info.url)) {
    return;
  }
  inFlightGlbUrls.add(info.url);
  loader.load(
    info.url,
    (gltf) => {
      inFlightGlbUrls.delete(info.url);
      failedGlbUrls.delete(info.url);
      optimizeGltfTextures(gltf.scene);
      vehicleCache.set(info.cacheKey, gltf.scene);
      notifyVehicleGlbLoaded();
      onReady?.();
    },
    undefined,
    (error) => {
      inFlightGlbUrls.delete(info.url);
      failedGlbUrls.add(info.url);
      console.error("[BlenderAssets] Failed to load preview vehicle GLB:", {
        id: info.id,
        vehicleClass,
        url: info.url,
        error,
      });
      onReady?.();
    }
  );
}

let propsPromise: Promise<void> | null = null;
const classPromises = new Map<string, Promise<void>>();

/** Lazily load only the active class's vehicle GLBs (lod1) and track/pit props when entering a session/showroom. */
export function preloadSessionAssets(
  vehicleClass: VehicleClass,
  onReady?: () => void
): void {
  const classTag = vehicleClass === "f1" ? `f1_${f1RegYear}` : vehicleClass;
  const tasks: Promise<void>[] = [];

  if (!propsLoaded && !propsPromise) {
    propsPromise = new Promise<void>((resolve) => {
      let remaining = PROP_KEYS_LIST.length;
      if (remaining === 0) {
        propsLoaded = true;
        propsPromise = null;
        resolve();
        return;
      }
      const done = (): void => {
        remaining -= 1;
        if (remaining === 0) {
          propsLoaded = true;
          propsPromise = null;
          resolve();
        }
      };
      for (const key of PROP_KEYS_LIST) {
        loader.load(
          PROP_KEYS.has(key) ? `/models/props/${key}.glb` : `/models/${key}.glb`,
          (gltf) => {
            optimizeGltfTextures(gltf.scene);
            cache.set(key, gltf.scene);
            done();
          },
          undefined,
          () => done()
        );
      }
    });
  }
  if (propsPromise) tasks.push(propsPromise);

  if (!loadedSessionClasses.has(classTag) && !classPromises.has(classTag)) {
    const vehicleLoads: Array<{ cacheKey: string; url: string }> = [];
    if (vehicleClass === "f1") {
      const ids = f1RegYear === 2026 ? UNIQUE_VEHICLE_IDS_2026 : UNIQUE_VEHICLE_IDS;
      for (const vid of ids) {
        vehicleLoads.push({ url: `/models/vehicles/f1/${vid}_lod1.glb`, cacheKey: `f1_${vid}_lod1` });
      }
    } else if (vehicleClass === "gt") {
      for (const gid of UNIQUE_GT_IDS) {
        vehicleLoads.push({ url: `/models/vehicles/gt/${gid}_lod1.glb`, cacheKey: `gt_${gid}_lod1` });
      }
    } else if (vehicleClass === "rally") {
      for (const rid of UNIQUE_RALLY_IDS) {
        vehicleLoads.push({ url: `/models/vehicles/rally/${rid}_lod1.glb`, cacheKey: `rally_${rid}_lod1` });
      }
    } else if (vehicleClass === "nascar") {
      for (const nid of UNIQUE_NASCAR_IDS) {
        vehicleLoads.push({ url: `/models/vehicles/nascar/${nid}_lod1.glb`, cacheKey: `nascar_${nid}_lod1` });
      }
    } else if (vehicleClass === "endurance") {
      for (const eid of UNIQUE_ENDURANCE_IDS) {
        vehicleLoads.push({ url: `/models/vehicles/endurance/${eid}_lod1.glb`, cacheKey: `endurance_${eid}_lod1` });
      }
    }
    // Always preload the active discipline's real-life Safety Car / Pace Car GLB
    const scSpec = getSafetyCarSpec(vehicleClass);
    vehicleLoads.push({ url: scSpec.url, cacheKey: scSpec.cacheKey });
    const pendingVehicles = vehicleLoads.filter((v) => !vehicleCache.has(v.cacheKey));
    if (pendingVehicles.length === 0) {
      loadedSessionClasses.add(classTag);
    } else {
      const p = new Promise<void>((resolve) => {
        let remaining = pendingVehicles.length;
        const done = (): void => {
          remaining -= 1;
          if (remaining === 0) {
            loadedSessionClasses.add(classTag);
            classPromises.delete(classTag);
            resolve();
          }
        };
        for (const item of pendingVehicles) {
          loader.load(
            item.url,
            (gltf) => {
              optimizeGltfTextures(gltf.scene);
              vehicleCache.set(item.cacheKey, gltf.scene);
              done();
            },
            undefined,
            (error) => {
              console.error("[BlenderAssets] Failed to preload session vehicle GLB:", {
                id: item.cacheKey,
                vehicleClass,
                url: item.url,
                error,
              });
              done();
            }
          );
        }
      });
      classPromises.set(classTag, p);
    }
  }
  const existingClass = classPromises.get(classTag);
  if (existingClass) tasks.push(existingClass);

  if (tasks.length === 0) {
    onReady?.();
    return;
  }
  void Promise.all(tasks).then(() => onReady?.());
}

export function preloadPitBackdropAssets(onReady?: () => void): void {
  const keys: BlenderModelKey[] = ["pit_wall_pod", "pit_crew_figure"];
  const missing = keys.filter((k) => !cache.has(k));
  if (missing.length === 0) {
    onReady?.();
    return;
  }
  let remaining = missing.length;
  const done = (): void => {
    remaining -= 1;
    if (remaining === 0) onReady?.();
  };
  for (const key of missing) {
    loader.load(
      PROP_KEYS.has(key) ? `/models/props/${key}.glb` : `/models/${key}.glb`,
      (gltf) => {
        optimizeGltfTextures(gltf.scene);
        cache.set(key, gltf.scene);
        done();
      },
      undefined,
      () => done()
    );
  }
}

export function preloadBlenderAssets(onReady?: () => void): void {
  preloadSessionAssets("f1", onReady);
}

const bannerCache = new Map<string, THREE.MeshBasicMaterial>();

function bannerText(spec: CarTeamSpec): THREE.MeshBasicMaterial {
  let mat = bannerCache.get(spec.teamName);
  if (mat) return mat;
  const canvas = Object.assign(document.createElement("canvas"), { width: 512, height: 64 });
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#0b0d10";
  ctx.fillRect(0, 0, 512, 64);
  ctx.fillStyle = "#ffffff";
  ctx.font = "italic 800 40px system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(spec.teamName.toUpperCase(), 256, 34, 490);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  mat = new THREE.MeshBasicMaterial({ map });
  bannerCache.set(spec.teamName, mat);
  return mat;
}

/** Windshield banner, roof stripe and car numbers, placed from the model's own surfaces. */
function addGtTrim(root: THREE.Group, spec: CarTeamSpec): void {
  const model = root.children[root.children.length - 1];
  const glass = model?.getObjectByName("Glass_Canopy");
  if (!model || !glass) return;
  // Work in the root's local space, whatever its current world pose.
  const probe = model.clone(true);
  probe.updateMatrixWorld(true);
  const gBox = new THREE.Box3().setFromObject(probe.getObjectByName("Glass_Canopy")!);
  const all = new THREE.Box3().setFromObject(probe);
  const ray = new THREE.Raycaster();
  const hit = (from: THREE.Vector3, dir: THREE.Vector3) => ray.set(from, dir) ?? ray.intersectObject(probe, true)[0];
  const down = new THREE.Vector3(0, -1, 0);
  const height = gBox.max.y - gBox.min.y;
  // Walk back from the nose side of the canopy until the glass reaches a given height.
  const screenAt = (frac: number): THREE.Vector3 | null => {
    for (let x = gBox.max.x; x > gBox.min.x; x -= 0.03) {
      const h = hit(new THREE.Vector3(x, all.max.y + 1, 0), down);
      if (h && h.point.y >= gBox.min.y + height * frac) return h.point.clone();
    }
    return null;
  };

  const accent = new THREE.MeshStandardMaterial({ color: spec.accentHex, roughness: 0.3, metalness: 0.2 });
  const add = (geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number) => {
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(x, y, z);
    root.add(mesh);
    return mesh;
  };

  const low = screenAt(0.72);
  const high = screenAt(0.93);
  if (low && high) {
    const slope = high.clone().sub(low);
    const banner = add(
      new THREE.BoxGeometry(slope.length(), 0.012, (gBox.max.z - gBox.min.z) * 0.55),
      accent, (low.x + high.x) / 2, (low.y + high.y) / 2 + 0.014, 0
    );
    banner.rotation.z = Math.atan2(slope.y, slope.x);
    // Team name across the sun strip, readable from the front.
    const text = new THREE.Mesh(new THREE.PlaneGeometry((gBox.max.z - gBox.min.z) * 0.52, slope.length()), bannerText(spec));
    text.position.set(banner.position.x, banner.position.y + 0.009, 0);
    text.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(
      new THREE.Vector3(0, 0, -1), slope.clone().normalize().negate(), new THREE.Vector3(-slope.y, slope.x, 0).normalize()));
    root.add(text);
  }
}



// matte black, gunmetal or silver
const GT_RIMS: Record<CarModelId, number> = {
  rossa: 0xc3c8d0, apex_rb: 0x22242a, silver_arrow: 0x5a606b, enstone: 0x22242a, emerald: 0x5a606b, papaya: 0x22242a,
  faenza: 0x5a606b, grove: 0x22242a, kannapolis: 0xc3c8d0, hinwil: 0x5a606b, detroit: 0x22242a,
};

function build2025F1Rig(
  root: THREE.Group,
  src: THREE.Group,
  spec: CarTeamSpec,
  isPlayer: boolean,
  vehicleClass: VehicleClass,
  customPaintHex?: number,
  customWheelHex?: number,
  isCustomOverride = false
): F1CarRig {
  const clone = src.clone(true);
  const tireRingMat = new THREE.MeshStandardMaterial({
    color: spec.tireRingHex,
    roughness: 0.42,
    metalness: 0.15,
  });
  const brakeGlowMat = new THREE.MeshStandardMaterial({
    color: 0x36363a,
    emissive: 0xff3b00,
    emissiveIntensity: 0,
    roughness: 0.42,
    metalness: 0.72,
  });
  let rainLightMat: THREE.MeshStandardMaterial | undefined;
  const tailLightMats: THREE.MeshStandardMaterial[] = [];
  const isAudi2026 = vehicleClass === "f1" && !isGtRoster() && f1RegYear === 2026 && spec.id === "hinwil";
  const accentHex = isAudi2026 ? 0xf22414 : spec.accentHex;
  const secondaryHex = isAudi2026 ? 0x0d0f13 : spec.secondaryHex;
  const finish = isGtRoster()
    ? { color: spec.primaryHex, roughness: 0.20, metalness: 0.35, envMapIntensity: 1.35 }
    : getF1PaintFinish(spec.id, f1RegYear);
  const darkSecondaryTeams = new Set<CarModelId>(["apex_rb", "emerald", "enstone", "hinwil"]);
  const drsHex =
    customPaintHex !== undefined
      ? customPaintHex
      : darkSecondaryTeams.has(spec.id)
        ? accentHex
        : secondaryHex;

  let tCamMat: THREE.MeshStandardMaterial | undefined;
  clone.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    obj.visible = true;
    obj.frustumCulled = false;
    obj.castShadow = true;
    obj.receiveShadow = true;

    const applyMat = (m: THREE.Material): THREE.Material => {
      if (!(m instanceof THREE.MeshStandardMaterial)) return m;
      const lower = m.name.toLowerCase();
      if (lower.includes("tcam")) {
        const clonedTCam = m.clone();
        const isDriver2 = (spec as { isSecondSeat?: boolean }).isSecondSeat === true;
        clonedTCam.color.setHex(isDriver2 ? 0xe8ff00 : 0x111318);
        clonedTCam.roughness = 0.28;
        clonedTCam.metalness = 0.08;
        tCamMat = clonedTCam;
        return clonedTCam;
      }
      if (isGtRoster() && lower.includes("tirestripe")) {
        return new THREE.MeshStandardMaterial({ color: 0x232326, roughness: 0.85 }); // slick sidewall
      }
      if (lower.includes("tirestripe")) {
        return tireRingMat;
      }
      if (lower.includes("brakedisc")) {
        return brakeGlowMat;
      }
      const cloned = m.clone();
      if (lower.includes("rainlight")) {
        rainLightMat = cloned;
      } else if (lower.includes("taillight") || lower.includes("brakelight") || lower.includes("rearlight")) {
        cloned.emissive.setHex(0xff1118);
        cloned.emissiveIntensity = 0.35;
        tailLightMats.push(cloned);
      } else if (lower.includes("helmet")) {
        cloned.color.setHex(isPlayer ? 0xfacc15 : spec.helmetHex);
        cloned.envMapIntensity = 1.45;
      } else if (lower.includes("gtsecondary") || lower.includes("gtaccent")) {
        cloned.color.setHex(lower.includes("gtaccent") ? spec.accentHex : spec.secondaryHex);
      } else if (vehicleClass === "f1" && !isGtRoster() && (lower.endsWith("_secondary") || lower.endsWith("_accent"))) {
        cloned.color.setHex(lower.endsWith("_accent") ? accentHex : secondaryHex);
        cloned.map = null;
        cloned.roughness = 0.24;
        cloned.metalness = 0.30;
        cloned.envMapIntensity = finish.envMapIntensity;
      } else if (lower.includes("drsflap")) {
        cloned.color.setHex(drsHex);
        cloned.map = null;
        cloned.roughness = 0.25;
        cloned.metalness = 0.35;
        cloned.envMapIntensity = 1.45;
      } else if (lower.includes("livery") || lower.includes("primary")) {
        if (customPaintHex !== undefined) {
          cloned.color.setHex(customPaintHex);
          cloned.map = null;
          cloned.roughness = 0.20;
          cloned.metalness = 0.35;
        } else if (vehicleClass === "f1" && !isGtRoster()) {
          // Preserve packed 2048x2048 Blender F1 PNG livery (with team sponsors/numbers) when present
          cloned.vertexColors = false;
          if (!lower.includes("livery")) {
            cloned.map = null;
            cloned.color.setHex(finish.color);
          } else if (!cloned.map) {
            cloned.map = f1LiveryTexture(spec, f1RegYear);
            cloned.color.setHex(0xffffff);
          } else {
            cloned.color.setHex(0xffffff);
          }
          cloned.roughness = finish.roughness;
          cloned.metalness = finish.metalness;
        } else if (isCustomOverride) {
          // Preserve Showroom / Multiplayer selected vehicle's own packed Blender livery texture
          cloned.vertexColors = false;
          if (cloned.map) {
            cloned.color.setHex(0xffffff);
          }
        } else if (isGtRoster()) {
          cloned.vertexColors = false;
          cloned.map = lower.includes("livery") ? (isHyperRoster() ? hyperLiveryTexture : gtLiveryTexture)(spec) : null;
          cloned.color.setHex(lower.includes("livery") ? 0xffffff : finish.color);
        } else if (!cloned.map) {
          cloned.color.setHex(finish.color);
          cloned.map = null;
          cloned.roughness = finish.roughness;
          cloned.metalness = finish.metalness;
        }
        cloned.envMapIntensity = finish.envMapIntensity;
      } else if (lower.includes("caliper") || lower.includes("wheelnut")) {
        cloned.color.setHex(accentHex);
        cloned.envMapIntensity = 1.3;
      } else if (lower.includes("carbon")) {
        cloned.color.setHex(0x16191f);
        cloned.roughness = 0.44;
        cloned.metalness = 0.22;
        cloned.envMapIntensity = 1.0;
      } else if (lower.includes("rim")) {
        if (customWheelHex !== undefined) {
          cloned.color.setHex(customWheelHex);
        }
        cloned.envMapIntensity = 1.6;
      }
      if (isGtRoster()) {
        if (lower.includes("rim") && customWheelHex === undefined) cloned.color.setHex(GT_RIMS[spec.id]);
        if (lower.includes("glass")) Object.assign(cloned, { roughness: 0.05, metalness: 0.1, transparent: true, opacity: 0.55 });
        else if (lower.includes("carbon")) cloned.roughness = 0.35;
        if (lower.includes("livery") || lower.includes("gtsecondary") || lower.includes("gtaccent")) {
          const paint = new THREE.MeshPhysicalMaterial();
          THREE.MeshStandardMaterial.prototype.copy.call(paint, cloned);
          paint.defines = { STANDARD: "", PHYSICAL: "" };
          Object.assign(paint, { clearcoat: 1, clearcoatRoughness: 0.04, roughness: 0.16, metalness: 0.45 });
          return paint;
        }
      }
      return cloned;
    };

    if (Array.isArray(obj.material)) {
      obj.material = obj.material.map(applyMat);
    } else if (obj.material) {
      obj.material = applyMat(obj.material);
    }
  });

  root.add(clone);
  root.updateMatrixWorld(true);

  const findNode = (name: string): THREE.Object3D | null => clone.getObjectByName(name) ?? null;

  // Canonical driver's perspective in Three.js (+X forward, +Y up, -Z LEFT, +Z RIGHT):
  // Blender exports -Y (left) as glTF +Z (right). Auto-detect swapped L/R nodes via actual local Z sign!
  const localZ = (obj: THREE.Object3D | null): number | null => {
    if (!obj) return null;
    const p = new THREE.Vector3();
    obj.getWorldPosition(p);
    root.worldToLocal(p);
    return p.z;
  };
  const probeFL = localZ(findNode("Susp_FL") ?? findNode("Wheel_FL") ?? findNode("Steer_FL"));
  const probeFR = localZ(findNode("Susp_FR") ?? findNode("Wheel_FR") ?? findNode("Steer_FR"));
  const lrSwapped = probeFL !== null && probeFR !== null ? probeFL > probeFR : (probeFL !== null && probeFL > 0);
  const mapCorner = (c: "FL" | "FR" | "RL" | "RR"): "FL" | "FR" | "RL" | "RR" => {
    if (!lrSwapped) return c;
    return c === "FL" ? "FR" : c === "FR" ? "FL" : c === "RL" ? "RR" : "RL";
  };
  const mapSide = (s: "L" | "R"): "L" | "R" => (lrSwapped ? (s === "L" ? "R" : "L") : s);

  let frontLeftSteer = findNode(`Steer_${mapCorner("FL")}`) as THREE.Group | null;
  let frontRightSteer = findNode(`Steer_${mapCorner("FR")}`) as THREE.Group | null;
  const wheelFL = findNode(`Wheel_${mapCorner("FL")}`) as THREE.Group | null;
  const wheelFR = findNode(`Wheel_${mapCorner("FR")}`) as THREE.Group | null;
  const wheelRL = findNode(`Wheel_${mapCorner("RL")}`) as THREE.Group | null;
  const wheelRR = findNode(`Wheel_${mapCorner("RR")}`) as THREE.Group | null;
  const wrapSteerPivot = (wheel: THREE.Object3D | null, pivotName: string): THREE.Group => {
    const pivot = new THREE.Group();
    pivot.name = pivotName;
    if (wheel && wheel.parent) {
      pivot.position.copy(wheel.position);
      wheel.parent.add(pivot);
      wheel.position.set(0, 0, 0);
      pivot.add(wheel);
    }
    return pivot;
  };
  if (!frontLeftSteer) frontLeftSteer = wrapSteerPivot(wheelFL, "steer_pivot_fl");
  if (!frontRightSteer) frontRightSteer = wrapSteerPivot(wheelFR, "steer_pivot_fr");
  const steeringWheel =
    findNode("Steering_Wheel") ??
    findNode("steering_wheel") ??
    findNode("Wheel_Cockpit") ??
    undefined;
  const driverHelmet =
    findNode("Driver_Helmet") ??
    findNode("driver_helmet") ??
    findNode("Helmet") ??
    undefined;
  // Ensure every non-F1 Blender vehicle has bright emissive rear brake light strips
  if (tailLightMats.length === 0 && vehicleClass !== "f1") {
    const blMat = new THREE.MeshStandardMaterial({
      color: 0x6b0b10,
      emissive: 0xff141e,
      emissiveIntensity: 0.35,
      roughness: 0.25,
    });
    const blGeo = new THREE.BoxGeometry(0.06, 0.09, 0.42);
    const blL = new THREE.Mesh(blGeo, blMat);
    const blR = new THREE.Mesh(blGeo, blMat);
    blL.position.set(-2.12, 0.62, -0.58);
    blR.position.set(-2.12, 0.62, 0.58);
    blL.name = "brake_light_l";
    blR.name = "brake_light_r";
    root.add(blL, blR);
    tailLightMats.push(blMat);
  }
  const wheels: THREE.Group[] = [wheelFL, wheelFR, wheelRL, wheelRR].filter(
    (w): w is THREE.Group => w !== null
  );
  const drsFlap = (findNode("DRS_Flap") as THREE.Group | null) ?? new THREE.Group();

  const flame = new THREE.Mesh(
    new THREE.ConeGeometry(0.14, 0.95, 10),
    new THREE.MeshBasicMaterial({ color: 0xffaa22 })
  );
  flame.rotation.z = Math.PI / 2;
  const exhaustAnchor = findNode("Exhaust_Anchor");
  if (exhaustAnchor) {
    flame.position.set(-0.45, 0, 0);
    exhaustAnchor.add(flame);
  } else {
    flame.position.set(-2.65, 0.38, 0);
    root.add(flame);
  }
  flame.visible = false;

  const frontAeroNode =
    findNode("Aero_FrontWing") ??
    findNode("Body_FrontBumper") ??
    findNode("front_wing") ??
    undefined;
  const rearAeroNode =
    findNode("Aero_RearWing") ?? findNode("rear_wing") ?? undefined;
  const lightPodNode = findNode("Rally_LightPod") ?? undefined;
  const mudflapsNode = findNode("Body_Mudflaps") ?? undefined;

  const hideDefault = (node: THREE.Object3D | null) => {
    if (node) node.visible = false;
  };
  const frontWingFractureL = findNode(`front_wing_fracture_${mapSide("L")}`);
  const frontWingFractureR = findNode(`front_wing_fracture_${mapSide("R")}`);
  const sidepodDamageL = findNode(`sidepod_damage_${mapSide("L")}`);
  const sidepodDamageR = findNode(`sidepod_damage_${mapSide("R")}`);
  const floorDamageL = findNode(`floor_damage_${mapSide("L")}`);
  const floorDamageR = findNode(`floor_damage_${mapSide("R")}`);
  hideDefault(frontWingFractureL);
  hideDefault(frontWingFractureR);
  hideDefault(sidepodDamageL);
  hideDefault(sidepodDamageR);
  hideDefault(floorDamageL);
  hideDefault(floorDamageR);

  const corners = ["FL", "FR", "RL", "RR"] as const;
  const wheelByCorner: Record<(typeof corners)[number], THREE.Group | null> = {
    FL: wheelFL,
    FR: wheelFR,
    RL: wheelRL,
    RR: wheelRR,
  };
  const makeFallbackPunctureMesh = (parent: THREE.Object3D, isShredded: boolean): THREE.Group => {
    const g = new THREE.Group();
    const rimMat = new THREE.MeshStandardMaterial({
      color: isShredded ? 0x64748b : 0x334155,
      metalness: 0.85,
      roughness: isShredded ? 0.45 : 0.65,
    });
    const carcassMat = new THREE.MeshStandardMaterial({
      color: 0x111216,
      roughness: 0.96,
      metalness: 0.05,
    });
    const width = parent.name.includes("R") && !parent.name.includes("FR") ? 0.36 : 0.29;
    const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, width * 0.96, 16), rimMat);
    rim.rotation.x = Math.PI / 2;
    const outer = new THREE.Mesh(
      new THREE.CylinderGeometry(isShredded ? 0.255 : 0.305, isShredded ? 0.24 : 0.295, width * (isShredded ? 0.72 : 1.04), 16),
      carcassMat
    );
    outer.rotation.x = Math.PI / 2;
    outer.scale.set(1.06, 0.78, 1);
    const scrapeRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.225, 0.014, 6, 18),
      new THREE.MeshBasicMaterial({ color: isShredded ? 0xef4444 : 0x991b1b })
    );
    g.add(outer, rim, scrapeRing);
    g.visible = false;
    parent.add(g);
    return g;
  };
  const suspPivots: Partial<Record<(typeof corners)[number], THREE.Object3D>> = {};
  const suspBaseY: Partial<Record<(typeof corners)[number], number>> = {};
  const tireStates: Partial<Record<(typeof corners)[number], { intact?: THREE.Object3D; deflated?: THREE.Object3D; shredded?: THREE.Object3D }>> = {};
  for (const c of corners) {
    const srcC = mapCorner(c);
    const sp = findNode(`Susp_${srcC}`) ?? wheelByCorner[c] ?? undefined;
    if (sp) {
      suspPivots[c] = sp;
      suspBaseY[c] = sp.position.y;
    }
    const intact = findNode(`Tire_Mesh_${srcC}`) ?? undefined;
    let deflated = findNode(`Tire_Deflated_${srcC}`) ?? undefined;
    let shredded = findNode(`Tire_Shredded_${srcC}`) ?? undefined;
    const host = wheelByCorner[c] ?? sp;
    if (!deflated && host) deflated = makeFallbackPunctureMesh(host, false);
    if (!shredded && host) shredded = makeFallbackPunctureMesh(host, true);
    if (deflated) deflated.visible = false;
    if (shredded) shredded.visible = false;
    tireStates[c] = { intact, deflated, shredded };
  }

  return {
    frontLeftSteer,
    frontRightSteer,
    wheels,
    drsFlap,
    drsOpenAngle: drsFlap.userData.openAngle as number | undefined,
    flame,
    tireRingMat,
    brakeGlowMat,
    rainLightMat,
    steeringWheel,
    driverHelmet,
    tailLightMats,
    damagePivots: {
      frontAero: frontAeroNode,
      rearAero: rearAeroNode,
      lightPod: lightPodNode,
      mudflaps: mudflapsNode,
      frontWingMain: findNode("front_wing_main") ?? undefined,
      frontWingFlapL: findNode(`front_wing_flap_${mapSide("L")}`) ?? undefined,
      frontWingFlapR: findNode(`front_wing_flap_${mapSide("R")}`) ?? undefined,
      frontWingEndplateL: findNode(`front_wing_endplate_${mapSide("L")}`) ?? undefined,
      frontWingEndplateR: findNode(`front_wing_endplate_${mapSide("R")}`) ?? undefined,
      frontWingFractureL: frontWingFractureL ?? undefined,
      frontWingFractureR: frontWingFractureR ?? undefined,
      rearWingAssembly: findNode("rear_wing_assembly") ?? undefined,
      rearWingEndplateL: findNode(`rear_wing_endplate_${mapSide("L")}`) ?? undefined,
      rearWingEndplateR: findNode(`rear_wing_endplate_${mapSide("R")}`) ?? undefined,
      sidepodDamageL: sidepodDamageL ?? undefined,
      sidepodDamageR: sidepodDamageR ?? undefined,
      floorDamageL: floorDamageL ?? undefined,
      floorDamageR: floorDamageR ?? undefined,
      activeFrontFlapL: findNode(`Active_FrontFlap_${mapSide("L")}`) ?? undefined,
      activeFrontFlapR: findNode(`Active_FrontFlap_${mapSide("R")}`) ?? undefined,
      suspPivots,
      suspBaseY,
      tireStates,
      tCamMat,
    },
  };
}

export type VehicleQualityMode = "blender" | "normal";
let vehicleQualityMode: VehicleQualityMode = "normal";
try {
  if (typeof localStorage !== "undefined") {
    const savedQ = localStorage.getItem("f1_vehicle_quality");
    if (savedQ === "blender" || savedQ === "normal") vehicleQualityMode = savedQ;
  }
} catch {
  // ignore storage errors
}

export function getVehicleQuality(): VehicleQualityMode {
  return vehicleQualityMode;
}

export function setVehicleQuality(mode: VehicleQualityMode): void {
  vehicleQualityMode = mode;
  try {
    if (typeof localStorage !== "undefined") {
      localStorage.setItem("f1_vehicle_quality", mode);
    }
  } catch {
    // ignore storage errors
  }
}

export function buildBlenderCarRig(
  root: THREE.Group,
  vehicleClass: VehicleClass,
  spec: CarTeamSpec,
  isPlayer: boolean,
  seat?: 1 | 2
): F1CarRig | null {
  // Always respect NON-BLENDER mode across every vehicle class (including overrides)
  if (vehicleQualityMode === "normal") {
    return null;
  }

  // Honor explicit Showroom / Multiplayer per-player GLB overrides in BLENDER mode
  if (isPlayer && playerVehicleOverride) {
    const key = `${playerVehicleOverride.category}_${playerVehicleOverride.id}_lod0`;
    const customSrc = vehicleCache.get(key);
    if (customSrc) {
      return build2025F1Rig(
        root,
        customSrc,
        spec,
        true,
        vehicleClass,
        playerVehicleOverride.paintHex,
        playerVehicleOverride.wheelHex,
        true
      );
    }
    console.error("[BlenderAssets] Custom override GLB not cached in BLENDER mode:", {
      id: playerVehicleOverride.id,
      vehicleClass: playerVehicleOverride.category,
      url: `/models/vehicles/${playerVehicleOverride.category}/${playerVehicleOverride.id}_lod0.glb`,
    });
  }
  if (!isPlayer && remoteVehicleOverrides.size > 0) {
    const remoteOv =
      (seat ? remoteVehicleOverrides.get(`${spec.id}:${seat}`) : undefined) ??
      remoteVehicleOverrides.get(`${spec.id}:1`) ??
      remoteVehicleOverrides.get(`${spec.id}:2`);
    if (remoteOv) {
      const key = `${remoteOv.category}_${remoteOv.id}_lod0`;
      const rSrc = vehicleCache.get(key);
      if (rSrc) {
        return build2025F1Rig(root, rSrc, spec, false, vehicleClass, undefined, undefined, true);
      }
      console.error("[BlenderAssets] Remote override GLB not cached in BLENDER mode:", {
        id: remoteOv.id,
        vehicleClass: remoteOv.category,
        url: `/models/vehicles/${remoteOv.category}/${remoteOv.id}_lod0.glb`,
      });
    }
  }

  // Universal class resolution across F1 (2025/2026), GT, Rally, and Endurance
  const preferredLod: "lod0" | "lod1" | "lod2" =
    lowMemoryLodMode && !isPlayer
      ? "lod2"
      : isPlayer && !lowMemoryLodMode
        ? "lod0"
        : "lod1";
  const prefInfo = getVehicleGlbInfo(vehicleClass, spec.id, preferredLod);
  const lod1Info = getVehicleGlbInfo(vehicleClass, spec.id, "lod1");
  const lod0Info = getVehicleGlbInfo(vehicleClass, spec.id, "lod0");
  const src =
    vehicleCache.get(prefInfo.cacheKey) ??
    vehicleCache.get(lod1Info.cacheKey) ??
    vehicleCache.get(lod0Info.cacheKey);
  if (src) {
    const rig = build2025F1Rig(root, src, spec, isPlayer, vehicleClass);
    if (vehicleClass === "gt" || vehicleClass === "endurance") {
      addGtTrim(root, spec);
    }
    return rig;
  }

  // Not yet loaded — kick off on-demand fetch immediately so we switch once ready instead of staying stuck
  if (failedGlbUrls.has(prefInfo.url)) {
    console.error("[BlenderAssets] Cannot render Blender model (previous load failed):", {
      id: prefInfo.id,
      vehicleClass,
      url: prefInfo.url,
    });
  } else {
    ensureVehicleGlbLoaded(vehicleClass, spec.id, preferredLod);
  }
  return null;
}

/** Put an already-parsed model in the cache (headless tests load the GLBs themselves). */
export function registerBlenderAsset(key: string, scene: THREE.Group): void {
  cache.set(key as BlenderModelKey, scene);
}

export function cloneBlenderAsset(
  key:
    | "pit_garage"
    | "track_gantry"
    | "grandstand"
    | "floodlight_tower"
    | "drs_board"
    | "tyre_wall"
    | "catch_fence"
    | "braking_board"
    | "track_trees"
    | "pit_gantry"
    | "pit_wall_pod"
    | "pit_equip_front_jack"
    | "pit_equip_rear_jack"
    | "pit_equip_wing_trolley"
    | "pit_equip_tyre_trolley"
    | "pit_crew_figure",
  trimHex?: number
): THREE.Group | null {
  const src = cache.get(key);
  if (!src) return null;

  const clone = src.clone(true);
  if (trimHex !== undefined) {
    clone.traverse((obj) => {
      if (obj instanceof THREE.Mesh && obj.material instanceof THREE.MeshStandardMaterial) {
        if (obj.material.name === "GarageTrim" || obj.material.name === "Banner") {
          const mat = obj.material.clone();
          mat.color.setHex(trimHex);
          obj.material = mat;
        }
      }
    });
  }
  return clone;
}
