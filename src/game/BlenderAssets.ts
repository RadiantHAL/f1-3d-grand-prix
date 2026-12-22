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
  for (const teamId of Object.keys(TEAM_TO_VEHICLE_ID)) {
    secondaryLoads.push({
      cacheKey: `f1norm_${teamId}`,
      url: `/models/vehicles/f1_normalized/f1_${teamId}.glb`,
    });
  }
  for (const gid of ["rossa", "apex_rb", "silver_arrow", "papaya", "emerald", "detroit"]) {
    secondaryLoads.push({
      cacheKey: `gtnorm_${gid}`,
      url: `/models/vehicles/gt_normalized/gt_${gid}.glb`,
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
        vehicleCache.set(item.cacheKey, gltf.scene);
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
  const finish = F1_PAINT_FINISH[spec.id] ?? {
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
          cloned.roughness = 0.20;
          cloned.metalness = 0.35;
        } else if (!cloned.map) {
          // 100% symmetric physically calibrated solid automotive paint (no UV seam split)
          cloned.color.setHex(finish.color);
          cloned.map = null;
          cloned.roughness = finish.roughness;
          cloned.metalness = finish.metalness;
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
    if (vehicleClass === "f1") {
      const normSrc = vehicleCache.get(`f1norm_${spec.id}`);
      if (normSrc) return buildNormalizedF1Rig(root, normSrc, spec);
    } else if (vehicleClass === "gt") {
      const normSrc = vehicleCache.get(`gtnorm_${spec.id}`);
      if (normSrc) return buildNormalizedF1Rig(root, normSrc, spec);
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
