import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { type CarTeamSpec, type VehicleClass } from "./CarCatalog";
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

const cache = new Map<BlenderModelKey, THREE.Group>();
const loader = new GLTFLoader();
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
  let remaining = keys.length;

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
        remaining -= 1;
        if (remaining === 0) onReady?.();
      },
      undefined,
      () => {
        remaining -= 1;
        if (remaining === 0) onReady?.();
      }
    );
  }
}

export function buildBlenderCarRig(
  root: THREE.Group,
  vehicleClass: VehicleClass,
  spec: CarTeamSpec,
  isPlayer: boolean
): F1CarRig | null {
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
