import * as THREE from "three";
import { DRACOLoader } from "three/examples/jsm/loaders/DRACOLoader.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { type CarModelId, type CarTeamSpec, type VehicleClass } from "./CarCatalog";
import { type F1CarRig } from "./F1CarModel";

export type BlenderModelKey =
  | "f1_car"
  | "gt_car"
  | "rally_car"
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
  | "pit_equipment"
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
  detroit: "haas_vf25",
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
  hinwil: "nissan_gtr_gt3",
  detroit: "corvette_z06_gt3r",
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
const UNIQUE_GT_IDS = Array.from(new Set(Object.values(TEAM_TO_GT_VEHICLE_ID)));
const UNIQUE_RALLY_IDS = Array.from(new Set(Object.values(TEAM_TO_RALLY_VEHICLE_ID)));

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
let started = false;

export function preloadBlenderAssets(onReady?: () => void): void {
  if (started) return;
  started = true;

  const keys: BlenderModelKey[] = [
    "f1_car",
    "gt_car",
    "rally_car",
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
    "pit_equipment",
    "pit_crew_figure",
  ];

  const vehicleLoads: Array<{ cacheKey: string; url: string }> = [];
  for (const vid of UNIQUE_VEHICLE_IDS) {
    vehicleLoads.push({ cacheKey: `f1_${vid}_lod0`, url: `/models/vehicles/f1/${vid}_lod0.glb` });
    vehicleLoads.push({ cacheKey: `f1_${vid}_lod1`, url: `/models/vehicles/f1/${vid}_lod1.glb` });
  }
  // Background-preload flagship GT3 & Rally GLBs so class switches render 1:1 vehicles seamlessly
  const secondaryLoads: Array<{ cacheKey: string; url: string }> = [];
  for (const gid of UNIQUE_GT_IDS) {
    secondaryLoads.push({ cacheKey: `gt_${gid}_lod1`, url: `/models/vehicles/gt/${gid}_lod1.glb` });
  }
  for (const rid of UNIQUE_RALLY_IDS) {
    secondaryLoads.push({ cacheKey: `rally_${rid}_lod1`, url: `/models/vehicles/rally/${rid}_lod1.glb` });
  }
  for (const item of secondaryLoads) {
    loader.load(
      item.url,
      (gltf) => {
        gltf.scene.traverse((obj) => {
          if (obj instanceof THREE.Mesh) {
            obj.castShadow = true;
            obj.receiveShadow = true;
          }
        });
        vehicleCache.set(item.cacheKey, gltf.scene);
      },
      undefined,
      () => {}
    );
  }

  let remaining = keys.length + vehicleLoads.length;
  const doneOne = (): void => {
    remaining -= 1;
    if (remaining === 0) onReady?.();
  };

  for (const key of keys) {
    loader.load(
      `/models/${key}.glb`,
      (gltf) => {
        gltf.scene.traverse((obj) => {
          if (obj instanceof THREE.Mesh) {
            obj.castShadow = true;
            obj.receiveShadow = true;
          }
        });
        cache.set(key, gltf.scene);
        doneOne();
      },
      undefined,
      () => doneOne()
    );
  }

  for (const item of vehicleLoads) {
    loader.load(
      item.url,
      (gltf) => {
        gltf.scene.traverse((obj) => {
          if (obj instanceof THREE.Mesh) {
            obj.castShadow = true;
            obj.receiveShadow = true;
          }
        });
        vehicleCache.set(item.cacheKey, gltf.scene);
        doneOne();
      },
      undefined,
      () => doneOne()
    );
  }
}

const liveryTexCache = new Map<string, THREE.CanvasTexture>();

function hexCss(hex: number): string {
  return `#${hex.toString(16).padStart(6, "0")}`;
}

function getTeamLiveryTexture(spec: CarTeamSpec): THREE.CanvasTexture | null {
  if (typeof document === "undefined") return null;
  const key = `${spec.id}_${spec.primaryHex}_${spec.secondaryHex}_${spec.accentHex}`;
  const cached = liveryTexCache.get(key);
  if (cached) return cached;

  const size = 512;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  const pri = hexCss(spec.primaryHex);
  const sec = hexCss(spec.secondaryHex);
  const acc = hexCss(spec.accentHex);

  // Base primary coat
  ctx.fillStyle = pri;
  ctx.fillRect(0, 0, size, size);

  // Subtle vertical sheen gradient for depth across curved aero panels
  const grad = ctx.createLinearGradient(0, 0, 0, size);
  grad.addColorStop(0, "rgba(255,255,255,0.12)");
  grad.addColorStop(0.5, "rgba(0,0,0,0)");
  grad.addColorStop(1, "rgba(0,0,0,0.20)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  // Secondary lower / rear diagonal color-block sweep
  ctx.fillStyle = sec;
  ctx.beginPath();
  ctx.moveTo(0, size * 0.66);
  ctx.lineTo(size * 0.56, size * 0.54);
  ctx.lineTo(size, size * 0.42);
  ctx.lineTo(size, size);
  ctx.lineTo(0, size);
  ctx.closePath();
  ctx.fill();

  // Sharp accent racing stripe separating primary and secondary zones
  ctx.strokeStyle = acc;
  ctx.lineWidth = 14;
  ctx.beginPath();
  ctx.moveTo(0, size * 0.65);
  ctx.lineTo(size * 0.56, size * 0.53);
  ctx.lineTo(size, size * 0.41);
  ctx.stroke();

  // Secondary fine parallel pinstripe
  ctx.strokeStyle = acc;
  ctx.globalAlpha = 0.7;
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(0, size * 0.59);
  ctx.lineTo(size * 0.54, size * 0.47);
  ctx.lineTo(size, size * 0.35);
  ctx.stroke();
  ctx.globalAlpha = 1;

  // Forward chevron accents (front/top UV region)
  ctx.fillStyle = acc;
  ctx.beginPath();
  ctx.moveTo(size * 0.14, size * 0.16);
  ctx.lineTo(size * 0.42, size * 0.20);
  ctx.lineTo(size * 0.36, size * 0.25);
  ctx.lineTo(size * 0.08, size * 0.20);
  ctx.closePath();
  ctx.fill();

  // Secondary nose/tail contrast band
  ctx.fillStyle = sec;
  ctx.fillRect(0, 0, size, size * 0.08);
  ctx.fillStyle = acc;
  ctx.fillRect(0, size * 0.08, size, size * 0.025);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  liveryTexCache.set(key, tex);
  return tex;
}

function build2025F1Rig(
  root: THREE.Group,
  src: THREE.Group,
  spec: CarTeamSpec,
  isPlayer: boolean,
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
  const darkSecondaryTeams = new Set<CarModelId>(["apex_rb", "emerald", "enstone", "hinwil"]);
  const drsHex =
    customPaintHex !== undefined
      ? customPaintHex
      : darkSecondaryTeams.has(spec.id)
        ? spec.accentHex
        : spec.secondaryHex;

  clone.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    obj.visible = true;
    obj.frustumCulled = false;
    obj.castShadow = true;
    obj.receiveShadow = true;

    const applyMat = (m: THREE.Material): THREE.Material => {
      if (!(m instanceof THREE.MeshStandardMaterial)) return m;
      const lower = m.name.toLowerCase();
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
        } else if (!cloned.map) {
          const liveryTex = getTeamLiveryTexture(spec);
          if (liveryTex) {
            cloned.color.setHex(0xffffff);
            cloned.map = liveryTex;
          } else {
            cloned.color.setHex(spec.primaryHex);
          }
        }
        cloned.roughness = 0.22;
        cloned.metalness = 0.38;
        cloned.envMapIntensity = 1.45;
      } else if (lower.includes("caliper") || lower.includes("wheelnut")) {
        cloned.color.setHex(spec.accentHex);
        cloned.envMapIntensity = 1.3;
      } else if (lower.includes("carbon")) {
        cloned.envMapIntensity = 1.15;
      } else if (lower.includes("rim")) {
        if (customWheelHex !== undefined) {
          cloned.color.setHex(customWheelHex);
        }
        cloned.envMapIntensity = 1.6;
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

  const findNode = (name: string): THREE.Object3D | null => clone.getObjectByName(name) ?? null;

  const frontLeftSteer = (findNode("Steer_FL") as THREE.Group | null) ?? new THREE.Group();
  const frontRightSteer = (findNode("Steer_FR") as THREE.Group | null) ?? new THREE.Group();
  const wheelFL = findNode("Wheel_FL") as THREE.Group | null;
  const wheelFR = findNode("Wheel_FR") as THREE.Group | null;
  const wheelRL = findNode("Wheel_RL") as THREE.Group | null;
  const wheelRR = findNode("Wheel_RR") as THREE.Group | null;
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

  return {
    frontLeftSteer,
    frontRightSteer,
    wheels,
    drsFlap,
    flame,
    tireRingMat,
    brakeGlowMat,
    rainLightMat,
  };
}

export function buildBlenderCarRig(
  root: THREE.Group,
  vehicleClass: VehicleClass,
  spec: CarTeamSpec,
  isPlayer: boolean
): F1CarRig | null {
  if (isPlayer && playerVehicleOverride) {
    const key = `${playerVehicleOverride.category}_${playerVehicleOverride.id}_lod0`;
    const customSrc = vehicleCache.get(key);
    if (customSrc) {
      return build2025F1Rig(
        root,
        customSrc,
        spec,
        true,
        playerVehicleOverride.paintHex,
        playerVehicleOverride.wheelHex
      );
    }
  }
  if (vehicleClass === "f1") {
    const vid = TEAM_TO_VEHICLE_ID[spec.id];
    const preferred = isPlayer ? `f1_${vid}_lod0` : `f1_${vid}_lod1`;
    const fallback = isPlayer ? `f1_${vid}_lod1` : `f1_${vid}_lod0`;
    const f1Src = vehicleCache.get(preferred) ?? vehicleCache.get(fallback);
    if (f1Src) {
      return build2025F1Rig(root, f1Src, spec, isPlayer);
    }
  } else if (vehicleClass === "gt") {
    const gid = TEAM_TO_GT_VEHICLE_ID[spec.id];
    const gtSrc = vehicleCache.get(`gt_${gid}_lod1`) ?? vehicleCache.get(`gt_${gid}_lod0`);
    if (gtSrc) {
      return build2025F1Rig(root, gtSrc, spec, isPlayer);
    }
  } else if (vehicleClass === "rally") {
    const rid = TEAM_TO_RALLY_VEHICLE_ID[spec.id];
    const rallySrc = vehicleCache.get(`rally_${rid}_lod1`) ?? vehicleCache.get(`rally_${rid}_lod0`);
    if (rallySrc) {
      return build2025F1Rig(root, rallySrc, spec, isPlayer);
    }
  }

  const key: BlenderModelKey =
    vehicleClass === "gt" ? "gt_car" : vehicleClass === "rally" ? "rally_car" : "f1_car";
  const src = cache.get(key);
  if (!src) return null;

  const clone = src.clone(true);
  const tireRingMat = new THREE.MeshStandardMaterial({
    color: spec.tireRingHex,
    roughness: 0.35,
    metalness: 0.2,
  });
  const brakeGlowMat = new THREE.MeshStandardMaterial({
    color: 0x3b1208,
    emissive: 0xff3b00,
    emissiveIntensity: 0,
    roughness: 0.35,
    metalness: 0.6,
  });
  let rainLightMat: THREE.MeshStandardMaterial | undefined;

  clone.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      obj.visible = true;
      obj.frustumCulled = false;
      if (obj.material instanceof THREE.MeshStandardMaterial) {
        if (obj.material.name === "TireRing") {
          obj.material = tireRingMat;
          return;
        }
        const mat = obj.material.clone();
        mat.visible = true;
        if (mat.name !== "Glass") {
          mat.transparent = false;
          mat.opacity = 1;
          mat.depthWrite = true;
        }
        if (mat.name === "BodyPrimary") {
          mat.color.setHex(spec.primaryHex);
          mat.metalness = Math.max(mat.metalness, 0.42);
          mat.roughness = Math.min(mat.roughness, 0.22);
          mat.envMapIntensity = 1.35;
        } else if (mat.name === "BodySecondary") {
          mat.color.setHex(spec.secondaryHex);
          mat.metalness = Math.max(mat.metalness, 0.42);
          mat.roughness = Math.min(mat.roughness, 0.22);
          mat.envMapIntensity = 1.35;
        } else if (mat.name === "Accent") {
          mat.color.setHex(spec.accentHex);
          mat.metalness = Math.max(mat.metalness, 0.42);
          mat.roughness = Math.min(mat.roughness, 0.22);
          mat.envMapIntensity = 1.35;
        } else if (mat.name === "CarbonFiber") {
          mat.roughness = 0.34;
          mat.metalness = 0.25;
          mat.envMapIntensity = 1.15;
        } else if (mat.name === "RimMetal") {
          mat.metalness = 0.9;
          mat.roughness = 0.16;
          mat.envMapIntensity = 1.5;
        } else if (mat.name === "Helmet") {
          mat.color.setHex(isPlayer ? 0xfacc15 : spec.helmetHex);
          mat.metalness = Math.max(mat.metalness, 0.35);
          mat.roughness = Math.min(mat.roughness, 0.18);
          mat.envMapIntensity = 1.4;
        } else if (mat.name === "RainLight") {
          rainLightMat = mat;
        }
        obj.material = mat;
      }
    }
  });

  root.add(clone);

  const findGroup = (name: string): THREE.Object3D | null => clone.getObjectByName(name) ?? null;

  const frontLeftSteer = new THREE.Group();
  const frontRightSteer = new THREE.Group();
  const fl = findGroup("Wheel_FL");
  const fr = findGroup("Wheel_FR");
  const rl = findGroup("Wheel_RL");
  const rr = findGroup("Wheel_RR");

  const brakeGeo = new THREE.TorusGeometry(0.21, 0.032, 8, 18);
  const wrapWheel = (w: THREE.Object3D | null, steerParent?: THREE.Group): THREE.Group => {
    const spin = new THREE.Group();
    if (w && w.parent) {
      spin.position.copy(w.position);
      w.position.set(0, 0, 0);
      w.parent.add(steerParent ?? spin);
      const disc = new THREE.Mesh(brakeGeo, brakeGlowMat);
      disc.position.set(0, 0, 0);
      if (steerParent) {
        steerParent.position.copy(spin.position);
        spin.position.set(0, 0, 0);
        steerParent.add(disc);
        steerParent.add(spin);
      } else {
        disc.position.copy(spin.position);
        w.parent.add(disc);
      }
      spin.add(w);
    }
    return spin;
  };

  const flWheel = wrapWheel(fl, frontLeftSteer);
  const frWheel = wrapWheel(fr, frontRightSteer);
  const rlWheel = wrapWheel(rl);
  const rrWheel = wrapWheel(rr);

  const drsFlap = new THREE.Group();
  const drsObj = findGroup("RWDRS");
  if (drsObj && drsObj.parent) {
    drsFlap.position.copy(drsObj.position);
    drsObj.position.set(0, 0, 0);
    drsObj.parent.add(drsFlap);
    drsFlap.add(drsObj);
  }

  const flame = new THREE.Mesh(
    new THREE.ConeGeometry(0.2, 1.15, 10),
    new THREE.MeshBasicMaterial({ color: 0xffaa22 })
  );
  flame.rotation.z = Math.PI / 2;
  flame.position.set(vehicleClass === "rally" ? -2.35 : -2.62, 0.42, 0);
  flame.visible = false;
  root.add(flame);

  return {
    frontLeftSteer,
    frontRightSteer,
    wheels: [flWheel, frWheel, rlWheel, rrWheel],
    drsFlap,
    flame,
    tireRingMat,
    brakeGlowMat,
    rainLightMat,
  };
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
    | "pit_equipment"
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
