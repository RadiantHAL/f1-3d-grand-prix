import * as THREE from "three";
import { DRACOLoader } from "three/examples/jsm/loaders/DRACOLoader.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { type CarModelId, type CarTeamSpec, type VehicleClass } from "./CarCatalog";
import { type F1CarRig, addF1RearKit } from "./F1CarModel";
import { isGtRoster } from "./GtRoster";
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
const UNIQUE_GT_IDS = Array.from(new Set(Object.values(TEAM_TO_GT_VEHICLE_ID)));
const UNIQUE_RALLY_IDS = Array.from(new Set(Object.values(TEAM_TO_RALLY_VEHICLE_ID)));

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

  const vehicleLoads: Array<{ cacheKeys: string[]; url: string }> = [
    {
      url: "/models/vehicles/f1/custom_f1_lod0.glb",
      cacheKeys: UNIQUE_VEHICLE_IDS.map((vid) => `f1_${vid}_lod0`),
    },
    {
      url: "/models/vehicles/f1/custom_f1_lod1.glb",
      cacheKeys: UNIQUE_VEHICLE_IDS.map((vid) => `f1_${vid}_lod1`),
    },
  ];
  // Background-preload flagship GT3 & Rally GLBs so class switches render 1:1 vehicles seamlessly
  const secondaryLoads: Array<{ cacheKey: string; url: string }> = [];
  for (const gid of UNIQUE_GT_IDS) {
    secondaryLoads.push({ cacheKey: `gt_${gid}_lod1`, url: `/models/vehicles/gt/${gid}_lod1.glb` });
  }
  for (const rid of UNIQUE_RALLY_IDS) {
    secondaryLoads.push({ cacheKey: `rally_${rid}_lod1`, url: `/models/vehicles/rally/${rid}_lod1.glb` });
  }
  for (const teamId of Object.keys(TEAM_TO_VEHICLE_ID)) {
    secondaryLoads.push({
      cacheKey: `f1norm_${teamId}`,
      url: `/models/vehicles/f1_normalized/f1_${teamId}.glb`,
    });
  }
  for (const rid of ["papaya", "enstone", "grove", "kannapolis", "hinwil", "silver_arrow"]) {
    secondaryLoads.push({
      cacheKey: `rallynorm_${rid}`,
      url: `/models/vehicles/rally_normalized/rally_${rid}.glb`,
    });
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
      PROP_KEYS.has(key) ? `/models/props/${key}.glb` : `/models/${key}.glb`,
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
        for (const k of item.cacheKeys) {
          vehicleCache.set(k, gltf.scene);
        }
        doneOne();
      },
      undefined,
      () => doneOne()
    );
  }
}

const F1_PAINT_FINISH: Record<
  CarModelId,
  { color: number; roughness: number; metalness: number; envMapIntensity: number }
> = {
  rossa: { color: 0xd40000, roughness: 0.16, metalness: 0.22, envMapIntensity: 1.35 },
  apex_rb: { color: 0x0c173d, roughness: 0.56, metalness: 0.14, envMapIntensity: 0.95 },
  silver_arrow: { color: 0xc8d2dc, roughness: 0.18, metalness: 0.78, envMapIntensity: 1.55 },
  papaya: { color: 0xff7b00, roughness: 0.22, metalness: 0.20, envMapIntensity: 1.30 },
  emerald: { color: 0x00685b, roughness: 0.20, metalness: 0.55, envMapIntensity: 1.40 },
  enstone: { color: 0x0088f0, roughness: 0.20, metalness: 0.45, envMapIntensity: 1.40 },
  grove: { color: 0x0052e8, roughness: 0.20, metalness: 0.40, envMapIntensity: 1.35 },
  faenza: { color: 0xeef2f7, roughness: 0.18, metalness: 0.18, envMapIntensity: 1.25 },
  kannapolis: { color: 0xeceff4, roughness: 0.22, metalness: 0.14, envMapIntensity: 1.20 },
  hinwil: { color: 0x00e018, roughness: 0.22, metalness: 0.25, envMapIntensity: 1.30 },
  detroit: { color: 0xcfa01e, roughness: 0.22, metalness: 0.62, envMapIntensity: 1.45 },
};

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
  const finish = (isGtRoster() ? undefined : F1_PAINT_FINISH[spec.id]) ?? {
    color: spec.primaryHex,
    roughness: 0.20,
    metalness: 0.35,
    envMapIntensity: 1.35,
  };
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
        } else if (!cloned.map) {
          // 100% symmetric physically calibrated solid automotive paint (no UV seam split)
          cloned.color.setHex(finish.color);
          cloned.map = null;
          cloned.roughness = finish.roughness;
          cloned.metalness = finish.metalness;
        }
        if (isGtRoster() && customPaintHex === undefined) {
          cloned.vertexColors = false;
          cloned.map = lower.includes("livery") ? gtLiveryTexture(spec) : null;
          cloned.color.setHex(lower.includes("livery") ? 0xffffff : finish.color);
        }
        cloned.envMapIntensity = finish.envMapIntensity;
      } else if (lower.includes("caliper") || lower.includes("wheelnut")) {
        cloned.color.setHex(spec.accentHex);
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
    drsOpenAngle: drsFlap.userData.openAngle as number | undefined,
    flame,
    tireRingMat,
    brakeGlowMat,
    rainLightMat,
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

/** F1 only: apply the rear kit and the trailing-edge DRS hinge to the normalized GLB. */
function upgradeF1Rear(root: THREE.Group, rig: F1CarRig): F1CarRig {
  root.updateMatrixWorld(true);
  let coverMat: THREE.Material | undefined;
  let carbonMat: THREE.Material | undefined;
  const at = new THREE.Vector3();
  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh) || Array.isArray(obj.material)) return;
    root.worldToLocal(obj.getWorldPosition(at));
    if (Math.abs(at.x + 1.05) < 0.02 && Math.abs(at.y - 0.54) < 0.02 && Math.abs(at.z) < 0.02) {
      coverMat = obj.material;
      obj.visible = false; // the old box cover
    } else if (Math.abs(at.x + 2.22) < 0.02 && Math.abs(at.y - 0.92) < 0.02) {
      carbonMat = obj.material; // rear main plane
    }
  });
  if (!coverMat || !carbonMat) return rig; // unfamiliar layout: leave it as exported

  addF1RearKit(root, coverMat, carbonMat, carbonMat);

  // The exported nodes are unnamed, so find the flap by its position and give it a hinge
  let blade: THREE.Mesh | undefined;
  root.traverse((obj) => {
    if (blade || !(obj instanceof THREE.Mesh)) return;
    root.worldToLocal(obj.getWorldPosition(at));
    if (Math.abs(at.x + 2.32) < 0.02 && Math.abs(at.y - 1.08) < 0.02 && Math.abs(at.z) < 0.02) blade = obj;
  });
  if (blade) {
    const hinge = new THREE.Group();
    hinge.name = "DRS_Flap";
    hinge.position.set(-2.43, 1.1, 0);
    root.add(hinge);
    hinge.add(blade);
    blade.position.set(0.12, -0.066, 0);
    blade.rotation.set(0, 0, -0.5);
    rig.drsFlap = hinge;
    rig.drsOpenAngle = 0.5;
  }
  return rig;
}

export function buildBlenderCarRig(
  root: THREE.Group,
  vehicleClass: VehicleClass,
  spec: CarTeamSpec,
  isPlayer: boolean
): F1CarRig | null {
  if (vehicleQualityMode === "normal" && vehicleClass !== "gt") {
    if (vehicleClass === "f1") {
      const normSrc = vehicleCache.get(`f1norm_${spec.id}`);
      if (normSrc) return upgradeF1Rear(root, buildNormalizedF1Rig(root, normSrc, spec));
    } else if (vehicleClass === "rally") {
      const normSrc = vehicleCache.get(`rallynorm_${spec.id}`);
      if (normSrc) return buildNormalizedF1Rig(root, normSrc, spec);
    }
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
      const rig = build2025F1Rig(root, gtSrc, spec, isPlayer);
      addGtTrim(root, spec);
      return rig;
    }
  } else if (vehicleClass === "rally") {
    const rid = TEAM_TO_RALLY_VEHICLE_ID[spec.id];
    const rallySrc = vehicleCache.get(`rally_${rid}_lod1`) ?? vehicleCache.get(`rally_${rid}_lod0`);
    if (rallySrc) {
      return build2025F1Rig(root, rallySrc, spec, isPlayer);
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
