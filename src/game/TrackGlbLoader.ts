import * as THREE from "three";
import { makeDoubleSided } from "../engine/TrackCollision";
import { DRACOLoader } from "three/examples/jsm/loaders/DRACOLoader.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";

const draco = new DRACOLoader().setDecoderPath("/draco/gltf/");

export interface TrackGridSlot {
  slot?: number;
  position?: number;
  pos?: [number, number, number];
  position3?: [number, number, number];
  forward: [number, number, number];
}

export interface TrackCheckpoint {
  index: number;
  progress?: number;
  pos?: [number, number, number];
  position?: [number, number, number];
  forward?: [number, number, number];
  widthMeters?: number;
}

export interface TrackRacingLineSample {
  p?: number;
  s?: number;
  pos?: [number, number, number];
  position?: [number, number, number];
}

export interface TrackInstanceEntry {
  propId: string;
  pos: [number, number, number];
  rotY: number;
  scale: number;
}

export interface TrackChunkMeta {
  index: number;
  file: string;
  startM: number;
  endM: number;
}

export interface TrackGlbMeta {
  id: string;
  name?: string;
  categories?: string[];
  country?: string;
  lengthMeters: number;
  direction?: string;
  closed?: boolean;
  surface?: string;
  nightCapable?: boolean;
  dataSource?: string;
  elevationMinM?: number;
  elevationMaxM?: number;
  elevationDeltaM?: number;
  startingGrid?: TrackGridSlot[];
  startGrid?: TrackGridSlot[];
  checkpoints: TrackCheckpoint[];
  racingLine: TrackRacingLineSample[];
  pitLane?: Record<string, unknown> | null;
  pitLaneData?: Record<string, unknown>;
  corners: Array<Record<string, unknown>>;
  drsZones: Array<Record<string, unknown>>;
  chunks?: TrackChunkMeta[];
  instanceCount?: number;
  dataQuality?: Record<string, string>;
}

export interface LoadedTrackGlb {
  visual: THREE.Group;
  collision: THREE.Group;
  propsGroup: THREE.Group;
  meta: TrackGlbMeta;
  spawn: { pos: THREE.Vector3; yaw: number };
  updateChunks?: (playerPos: THREE.Vector3, viewRadiusM?: number) => void;
}

const propCache = new Map<string, Promise<THREE.Group | null>>();

function loadSharedProp(loader: GLTFLoader, propsBase: string, propId: string): Promise<THREE.Group | null> {
  const key = `${propsBase}/${propId}.glb`;
  const existing = propCache.get(key);
  if (existing) return existing;
  const p = loader
    .loadAsync(key)
    .then((gltf) => gltf.scene)
    .catch(() => null);
  propCache.set(key, p);
  return p;
}

async function buildInstancedProps(
  loader: GLTFLoader,
  propsBase: string,
  instances: TrackInstanceEntry[]
): Promise<THREE.Group> {
  const group = new THREE.Group();
  group.name = "Track_Instanced_Props";

  const byProp = new Map<string, TrackInstanceEntry[]>();
  for (const inst of instances) {
    let arr = byProp.get(inst.propId);
    if (!arr) {
      arr = [];
      byProp.set(inst.propId, arr);
    }
    arr.push(inst);
  }

  const dummy = new THREE.Object3D();
  for (const [propId, list] of byProp.entries()) {
    const src = await loadSharedProp(loader, propsBase, propId);
    if (!src) continue;
    src.updateMatrixWorld(true);
    const meshes: THREE.Mesh[] = [];
    src.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) meshes.push(obj as THREE.Mesh);
    });
    for (const srcMesh of meshes) {
      const im = new THREE.InstancedMesh(srcMesh.geometry, srcMesh.material, list.length);
      im.name = `Instanced_${propId}`;
      im.castShadow = false;
      im.receiveShadow = true;
      for (let i = 0; i < list.length; i++) {
        const it = list[i];
        dummy.position.set(it.pos[0], it.pos[1], it.pos[2]);
        dummy.rotation.set(0, it.rotY, 0);
        dummy.scale.setScalar(it.scale);
        dummy.updateMatrix();
        im.setMatrixAt(i, dummy.matrix);
      }
      im.instanceMatrix.needsUpdate = true;
      im.computeBoundingSphere();
      group.add(im);
    }
  }
  return group;
}

/**
 * Loads a Blender-exported 1:1 circuit or chunked rally stage:
 *   - Circuits: <base>/<id>.glb + <id>_collision.glb + <id>_meta.json + <id>_instances.json
 *   - Rally stages: chunk_00.glb..chunk_NN.glb (distance-streamed) + <id>_collision.glb + _meta.json + _instances.json
 * Also supports legacy flat layout (<base>/<id>.json).
 */
export async function loadTrackGlb(
  base: string,
  id: string,
  scene: THREE.Scene,
  propsBase = "/models/props"
): Promise<LoadedTrackGlb> {
  const loader = new GLTFLoader();
  // Collision meshes are Draco-compressed (blender/compress_glb.mjs).
  loader.setDRACOLoader(draco);

  const metaUrl = `${base}/${id}_meta.json`;
  const legacyMetaUrl = `${base}/${id}.json`;
  let meta: TrackGlbMeta;
  const r1 = await fetch(metaUrl);
  if (r1.ok) {
    meta = (await r1.json()) as TrackGlbMeta;
  } else {
    const r2 = await fetch(legacyMetaUrl);
    if (!r2.ok) throw new Error(`Failed to fetch track metadata: ${metaUrl}`);
    meta = (await r2.json()) as TrackGlbMeta;
  }

  const col = await loader.loadAsync(`${base}/${id}_collision.glb`);
  col.scene.visible = false;
  makeDoubleSided(col.scene);
  scene.add(col.scene);

  const visual = new THREE.Group();
  visual.name = `Track_${id}`;
  scene.add(visual);

  let updateChunks: ((playerPos: THREE.Vector3, viewRadiusM?: number) => void) | undefined;
  if (Array.isArray(meta.chunks) && meta.chunks.length > 0) {
    // Spatial 1 km chunk streaming for long rally/endurance stages
    const chunkGroups: Array<{ group: THREE.Group; center: THREE.Vector3 }> = [];
    for (const c of meta.chunks) {
      const gltf = await loader.loadAsync(`${base}/${c.file}`);
      const box = new THREE.Box3().setFromObject(gltf.scene);
      const center = box.getCenter(new THREE.Vector3());
      gltf.scene.traverse((o) => {
        if ((o as THREE.Mesh).isMesh) o.frustumCulled = true;
      });
      visual.add(gltf.scene);
      chunkGroups.push({ group: gltf.scene, center });
    }
    updateChunks = (playerPos: THREE.Vector3, viewRadiusM = 1800) => {
      for (const ch of chunkGroups) {
        ch.group.visible = ch.center.distanceTo(playerPos) <= viewRadiusM;
      }
    };
  } else {
    const vis = await loader.loadAsync(`${base}/${id}.glb`);
    vis.scene.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) o.frustumCulled = true;
    });
    visual.add(vis.scene);
  }

  // Load shared instanced props if _instances.json is present
  let propsGroup = new THREE.Group();
  try {
    const instRes = await fetch(`${base}/${id}_instances.json`);
    if (instRes.ok) {
      const instances = (await instRes.json()) as TrackInstanceEntry[];
      propsGroup = await buildInstancedProps(loader, propsBase, instances);
      scene.add(propsGroup);
    }
  } catch {
    // Optional for legacy flat track exports
  }

  const grid = meta.startGrid ?? meta.startingGrid ?? [];
  const g = grid[0];
  const gPos = g?.pos ?? g?.position3 ?? [0, 0, 0];
  const gFwd = g?.forward ?? [1, 0, 0];
  const spawn = {
    pos: new THREE.Vector3(...gPos),
    yaw: Math.atan2(gFwd[0], gFwd[2]),
  };

  return { visual, collision: col.scene, propsGroup, meta, spawn, updateChunks };
}
