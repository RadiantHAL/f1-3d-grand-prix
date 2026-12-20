import { Group } from "three";
import { DRACOLoader } from "three/examples/jsm/loaders/DRACOLoader.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import type { VehicleManifest, VehicleMetadata } from "./VehicleConfig";

export interface LoadedVehicleAssets {
  id: string;
  meta: VehicleMetadata;
  root: Group;
  lod0: Group;
  lod1: Group | null;
  lod2: Group | null;
  collision: Group | null;
}

const DEFAULT_MANIFEST_URL = "/models/vehicles/manifest.json";
const DEFAULT_DRACO_PATH = "/draco/gltf/";

let sharedDraco: DRACOLoader | null = null;
let sharedLoader: GLTFLoader | null = null;

export function getVehicleGLTFLoader(dracoPath = DEFAULT_DRACO_PATH): GLTFLoader {
  if (sharedLoader) return sharedLoader;
  sharedDraco = new DRACOLoader();
  sharedDraco.setDecoderPath(dracoPath);
  sharedLoader = new GLTFLoader();
  sharedLoader.setDRACOLoader(sharedDraco);
  return sharedLoader;
}

export async function loadVehicleManifest(url = DEFAULT_MANIFEST_URL): Promise<VehicleManifest> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Failed to fetch vehicle manifest: ${url} (${res.status})`);
  return (await res.json()) as VehicleManifest;
}

export async function loadVehicleMetadata(metaUrl: string): Promise<VehicleMetadata> {
  const res = await fetch(metaUrl);
  if (!res.ok) throw new Error(`Failed to fetch vehicle metadata: ${metaUrl} (${res.status})`);
  return (await res.json()) as VehicleMetadata;
}

/**
 * Loads LOD0 (required), LOD1, LOD2, and Collision GLB for a single vehicle.
 */
export async function loadVehicleAssets(
  metaUrl: string,
  options?: { dracoPath?: string; loadCollision?: boolean; loadLods?: boolean }
): Promise<LoadedVehicleAssets> {
  const meta = await loadVehicleMetadata(metaUrl);
  const loader = getVehicleGLTFLoader(options?.dracoPath);
  const loadLods = options?.loadLods ?? true;
  const loadCol = options?.loadCollision ?? false;

  const [g0, g1, g2, gCol] = await Promise.all([
    loader.loadAsync(meta.assets.lod0),
    loadLods ? loader.loadAsync(meta.assets.lod1).catch(() => null) : Promise.resolve(null),
    loadLods ? loader.loadAsync(meta.assets.lod2).catch(() => null) : Promise.resolve(null),
    loadCol ? loader.loadAsync(meta.assets.collision).catch(() => null) : Promise.resolve(null),
  ]);

  const root = new Group();
  root.name = `Vehicle_${meta.id}`;
  g0.scene.name = `${meta.id}_LOD0`;
  root.add(g0.scene);

  if (g1) {
    g1.scene.name = `${meta.id}_LOD1`;
    g1.scene.visible = false;
    root.add(g1.scene);
  }
  if (g2) {
    g2.scene.name = `${meta.id}_LOD2`;
    g2.scene.visible = false;
    root.add(g2.scene);
  }
  if (gCol) {
    gCol.scene.name = `${meta.id}_Collision`;
    gCol.scene.visible = false;
    root.add(gCol.scene);
  }

  return {
    id: meta.id,
    meta,
    root,
    lod0: g0.scene,
    lod1: g1 ? g1.scene : null,
    lod2: g2 ? g2.scene : null,
    collision: gCol ? gCol.scene : null,
  };
}
