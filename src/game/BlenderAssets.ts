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

const UNIQUE_VEHICLE_IDS = Array.from(new Set(Object.values(TEAM_TO_VEHICLE_ID)));
const UNIQUE_VEHICLE_IDS_2026 = Array.from(new Set(Object.values(TEAM_TO_VEHICLE_ID_2026)));
const UNIQUE_GT_IDS = Array.from(new Set(Object.values(TEAM_TO_GT_VEHICLE_ID)));
const UNIQUE_RALLY_IDS = Array.from(new Set(Object.values(TEAM_TO_RALLY_VEHICLE_ID)));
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
    } catch {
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

function vehicleUrlForClass(vehicleClass: VehicleClass, teamId: CarModelId, lod: "lod0" | "lod1" = "lod1"): { url: string; cacheKey: string } {
  if (vehicleClass === "gt") {
    const gid = TEAM_TO_GT_VEHICLE_ID[teamId] ?? TEAM_TO_GT_VEHICLE_ID.rossa;
    return { url: `/models/vehicles/gt/${gid}_${lod}.glb`, cacheKey: `gt_${gid}_${lod}` };
  }
  if (vehicleClass === "rally") {
    const rid = TEAM_TO_RALLY_VEHICLE_ID[teamId] ?? TEAM_TO_RALLY_VEHICLE_ID.rossa;
    return { url: `/models/vehicles/rally/${rid}_${lod}.glb`, cacheKey: `rally_${rid}_${lod}` };
  }
  if (vehicleClass === "endurance") {
    const eid = HYPER_TEAMS[teamId]?.model ?? Object.values(HYPER_TEAMS)[0].model;
    return { url: `/models/vehicles/endurance/${eid}_${lod}.glb`, cacheKey: `endurance_${eid}_${lod}` };
  }
  const map = f1RegYear === 2026 ? TEAM_TO_VEHICLE_ID_2026 : TEAM_TO_VEHICLE_ID;
  const fid = map[teamId] ?? map.rossa;
  return { url: `/models/vehicles/f1/${fid}_${lod}.glb`, cacheKey: `f1_${fid}_${lod}` };
}

/** Lazy first-load helper: fetches ONLY the single active preview car GLB (~280 KB) for the Main Menu. */
export function preloadPreviewVehicle(
  vehicleClass: VehicleClass,
  teamId: CarModelId,
  onReady?: () => void
): void {
  const { url, cacheKey } = vehicleUrlForClass(vehicleClass, teamId, "lod1");
  if (vehicleCache.has(cacheKey)) {
    onReady?.();
    return;
  }
  loader.load(
    url,
    (gltf) => {
      optimizeGltfTextures(gltf.scene);
      vehicleCache.set(cacheKey, gltf.scene);
      onReady?.();
    },
    undefined,
    () => onReady?.()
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
    } else if (vehicleClass === "endurance") {
      for (const eid of UNIQUE_ENDURANCE_IDS) {
        vehicleLoads.push({ url: `/models/vehicles/endurance/${eid}_lod1.glb`, cacheKey: `endurance_${eid}_lod1` });
      }
    }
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
            () => done()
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
  customWheelHex?: number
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

  const frontLeftSteer = (findNode(`Steer_${mapCorner("FL")}`) as THREE.Group | null) ?? new THREE.Group();
  const frontRightSteer = (findNode(`Steer_${mapCorner("FR")}`) as THREE.Group | null) ?? new THREE.Group();
  const wheelFL = findNode(`Wheel_${mapCorner("FL")}`) as THREE.Group | null;
  const wheelFR = findNode(`Wheel_${mapCorner("FR")}`) as THREE.Group | null;
  const wheelRL = findNode(`Wheel_${mapCorner("RL")}`) as THREE.Group | null;
  const wheelRR = findNode(`Wheel_${mapCorner("RR")}`) as THREE.Group | null;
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

function buildNormalizedF1Rig(
  root: THREE.Group,
  src: THREE.Group,
  spec: CarTeamSpec
): F1CarRig {
  const clone = src.clone(true);
  const tireRingMat = new THREE.MeshStandardMaterial({
    color: spec.tireRingHex,
    roughness: 0.42,
    metalness: 0.15,
  });
  let rainLightMat: THREE.MeshStandardMaterial | undefined;
  let boundCompoundRing = false;

  clone.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    obj.visible = true;
    obj.frustumCulled = false;
    obj.castShadow = true;
    obj.receiveShadow = true;
    const applyMat = (m: THREE.Material): THREE.Material => {
      if (!(m instanceof THREE.MeshStandardMaterial)) return m;
      const lower = m.name.toLowerCase();
      if (lower.includes("compoundring") || lower.includes("tirestripe")) {
        boundCompoundRing = true;
        return tireRingMat;
      }
      const cloned = m.clone();
      if (lower.includes("taillight") || lower.includes("rainlight")) {
        rainLightMat = cloned;
      } else if (lower.includes("livery")) {
        cloned.envMapIntensity = 1.35;
      } else if (lower.includes("rim")) {
        cloned.envMapIntensity = 1.5;
      }
      return cloned;
    };
    obj.material = Array.isArray(obj.material)
      ? obj.material.map(applyMat)
      : applyMat(obj.material);
  });

  root.add(clone);
  const findNode = (name: string): THREE.Object3D | null => clone.getObjectByName(name) ?? null;
  let frontLeftSteer = (findNode("Steer_FL") as THREE.Group | null) ?? new THREE.Group();
  let frontRightSteer = (findNode("Steer_FR") as THREE.Group | null) ?? new THREE.Group();
  let wheels = ["Wheel_FL", "Wheel_FR", "Wheel_RL", "Wheel_RR"]
    .map((n) => findNode(n) as THREE.Group | null)
    .filter((w): w is THREE.Group => w !== null);

  // Normalized GLBs exported without named child nodes (only material names) get wheels
  // grouped geometrically into 4 properly centered pivot groups so spin, steering,
  // and compound sidewall rings work seamlessly across F1, GT, and Rally cars.
  if (wheels.length < 4) {
    clone.updateMatrixWorld(true);
    const invCloneMat = new THREE.Matrix4().copy(clone.matrixWorld).invert();
    const isWheelMaterial = (mat: THREE.Material): boolean => {
      const n = mat.name.toLowerCase();
      return (
        n.includes("tyre_rubber") ||
        n.includes("tire_rubber") ||
        n.includes("wheel_rim") ||
        n.includes("wheel_hub") ||
        n.includes("wheel_nut") ||
        n.includes("compoundring") ||
        n.includes("tirestripe")
      );
    };
    const isWheelMesh = (m: THREE.Mesh): boolean => {
      const mats = Array.isArray(m.material) ? m.material : [m.material];
      return mats.some(isWheelMaterial);
    };
    const buckets: Record<"FL" | "FR" | "RL" | "RR", THREE.Mesh[]> = {
      FL: [],
      FR: [],
      RL: [],
      RR: [],
    };
    const tempBox = new THREE.Box3();
    const tempCenter = new THREE.Vector3();
    const relMat = new THREE.Matrix4();
    clone.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh) || !isWheelMesh(obj)) return;
      obj.geometry.computeBoundingBox();
      if (!obj.geometry.boundingBox) return;
      relMat.multiplyMatrices(invCloneMat, obj.matrixWorld);
      tempBox.copy(obj.geometry.boundingBox).applyMatrix4(relMat);
      tempBox.getCenter(tempCenter);
      if (tempCenter.x >= 0) {
        if (tempCenter.z < 0) buckets.FL.push(obj);
        else buckets.FR.push(obj);
      } else {
        if (tempCenter.z < 0) buckets.RL.push(obj);
        else buckets.RR.push(obj);
      }
    });

    const builtWheels: THREE.Group[] = [];
    const corners: Array<"FL" | "FR" | "RL" | "RR"> = ["FL", "FR", "RL", "RR"];
    for (const corner of corners) {
      const meshes = buckets[corner];
      if (meshes.length === 0) continue;
      const cornerBox = new THREE.Box3();
      const meshBox = new THREE.Box3();
      for (const m of meshes) {
        m.geometry.computeBoundingBox();
        if (!m.geometry.boundingBox) continue;
        relMat.multiplyMatrices(invCloneMat, m.matrixWorld);
        meshBox.copy(m.geometry.boundingBox).applyMatrix4(relMat);
        cornerBox.union(meshBox);
      }
      const center = new THREE.Vector3();
      const size = new THREE.Vector3();
      cornerBox.getCenter(center);
      cornerBox.getSize(size);

      const spinPivot = new THREE.Group();
      spinPivot.name = `Wheel_${corner}`;
      if (corner === "FL" || corner === "FR") {
        const steerPivot = new THREE.Group();
        steerPivot.name = `Steer_${corner}`;
        steerPivot.position.copy(center);
        clone.add(steerPivot);
        steerPivot.add(spinPivot);
        if (corner === "FL") frontLeftSteer = steerPivot;
        else frontRightSteer = steerPivot;
      } else {
        spinPivot.position.copy(center);
        clone.add(spinPivot);
      }
      clone.updateMatrixWorld(true);
      for (const m of meshes) {
        spinPivot.attach(m);
      }
      if (!boundCompoundRing) {
        const r = Math.max(0.2, Math.min(size.x, size.y) * 0.36);
        const ringGeo = new THREE.TorusGeometry(r, 0.018, 8, 28);
        const isLeft = corner === "FL" || corner === "RL";
        const ring = new THREE.Mesh(ringGeo, tireRingMat);
        ring.position.set(0, 0, (isLeft ? -1 : 1) * (size.z * 0.5 + 0.008));
        spinPivot.add(ring);
      }
      builtWheels.push(spinPivot);
    }
    if (builtWheels.length > 0) {
      wheels = builtWheels;
    }
  } else if (!boundCompoundRing) {
    // Named wheel nodes exist, but no Tyre_CompoundRing material — attach outer rings directly
    clone.updateMatrixWorld(true);
    for (const w of wheels) {
      const box = new THREE.Box3().setFromObject(w);
      const size = new THREE.Vector3();
      box.getSize(size);
      const r = Math.max(0.2, Math.min(size.x, size.y) * 0.36);
      const ringGeo = new THREE.TorusGeometry(r, 0.018, 8, 28);
      const isLeft = w.name.endsWith("_FL") || w.name.endsWith("_RL");
      const ring = new THREE.Mesh(ringGeo, tireRingMat);
      ring.position.set(0, 0, (isLeft ? -1 : 1) * (size.z * 0.5 + 0.008));
      w.add(ring);
    }
  }
  const drsFlap = (findNode("DRS_Flap") as THREE.Group | null) ?? new THREE.Group();
  const flame = new THREE.Mesh(
    new THREE.ConeGeometry(0.14, 0.95, 10),
    new THREE.MeshBasicMaterial({ color: 0xffaa22 })
  );
  flame.rotation.z = Math.PI / 2;
  flame.position.set(-2.65, 0.38, 0);
  flame.visible = false;
  root.add(flame);

  return {
    frontLeftSteer,
    frontRightSteer,
    wheels,
    drsFlap,
    flame,
    tireRingMat,
    rainLightMat,
  };
}

export function buildBlenderCarRig(
  root: THREE.Group,
  vehicleClass: VehicleClass,
  spec: CarTeamSpec,
  isPlayer: boolean
): F1CarRig | null {
  if (vehicleQualityMode === "normal") {
    if (vehicleClass === "rally") {
      const normSrc = vehicleCache.get(`rallynorm_${spec.id}`);
      if (normSrc) return buildNormalizedF1Rig(root, normSrc, spec);
    }
    // F1 and GT3 use our refined 1:1 procedural 2025 F1 & modern GT3 models sharing the exact same liveries
    return null;
  }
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
        playerVehicleOverride.wheelHex
      );
    }
  }
  if (vehicleClass === "f1") {
    const map = f1RegYear === 2026 ? TEAM_TO_VEHICLE_ID_2026 : TEAM_TO_VEHICLE_ID;
    const vid = map[spec.id];
    const preferred =
      lowMemoryLodMode && !isPlayer
        ? `f1_${vid}_lod2`
        : isPlayer && !lowMemoryLodMode
          ? `f1_${vid}_lod0`
          : `f1_${vid}_lod1`;
    const fallback = `f1_${vid}_lod1`;
    const f1Src = vehicleCache.get(preferred) ?? vehicleCache.get(fallback) ?? vehicleCache.get(`f1_${vid}_lod0`);
    if (f1Src) {
      return build2025F1Rig(root, f1Src, spec, isPlayer, "f1");
    }
  } else if (vehicleClass === "gt") {
    const gid = TEAM_TO_GT_VEHICLE_ID[spec.id];
    const preferred =
      lowMemoryLodMode && !isPlayer
        ? `gt_${gid}_lod2`
        : isPlayer && !lowMemoryLodMode
          ? `gt_${gid}_lod0`
          : `gt_${gid}_lod1`;
    const fallback = `gt_${gid}_lod1`;
    const gtSrc = vehicleCache.get(preferred) ?? vehicleCache.get(fallback) ?? vehicleCache.get(`gt_${gid}_lod0`);
    if (gtSrc) {
      const rig = build2025F1Rig(root, gtSrc, spec, isPlayer, "gt");
      addGtTrim(root, spec);
      return rig;
    }
  } else if (vehicleClass === "rally") {
    const rid = TEAM_TO_RALLY_VEHICLE_ID[spec.id];
    const rallySrc =
      (lowMemoryLodMode && !isPlayer ? vehicleCache.get(`rally_${rid}_lod2`) : undefined) ??
      vehicleCache.get(`rally_${rid}_lod1`) ??
      vehicleCache.get(`rally_${rid}_lod0`);
    if (rallySrc) {
      return build2025F1Rig(root, rallySrc, spec, isPlayer, "rally");
    }
  } else if (vehicleClass === "endurance") {
    const eid = HYPER_TEAMS[spec.id].model;
    const preferred =
      lowMemoryLodMode && !isPlayer
        ? `endurance_${eid}_lod2`
        : isPlayer && !lowMemoryLodMode
          ? `endurance_${eid}_lod0`
          : `endurance_${eid}_lod1`;
    const endSrc =
      vehicleCache.get(preferred) ??
      vehicleCache.get(`endurance_${eid}_lod1`) ??
      vehicleCache.get(`endurance_${eid}_lod0`);
    if (endSrc) {
      const rig = build2025F1Rig(root, endSrc, spec, isPlayer, "endurance");
      addGtTrim(root, spec);
      return rig;
    }
  }

  // No model loaded yet: the caller falls back to the procedural F1CarModel.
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
