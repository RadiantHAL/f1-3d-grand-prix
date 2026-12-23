import * as THREE from "three";
import { makeDoubleSided } from "./TrackCollision";
import { DRACOLoader } from "three/examples/jsm/loaders/DRACOLoader.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { TrackChunks, type TrackChunkDescriptor } from "./TrackChunks";
import { TrackCollision } from "./TrackCollision";
import { createInstancedPropGroup, type PropInstanceRecord } from "./TrackInstances";

const draco = new DRACOLoader().setDecoderPath("/draco/gltf/");

export interface TrackMeta {
  id: string;
  name: string;
  categories: string[];
  country: string;
  lengthMeters: number;
  direction: string;
  closed: boolean;
  surface: string;
  biome?: string;
  nightCapable: boolean;
  dataSource: string;
  elevationMinM: number;
  elevationMaxM: number;
  elevationDeltaM: number;
  pitLane?: Record<string, unknown> | null;
  drsZones: Array<Record<string, unknown>>;
  sectors: number[];
  corners: Array<Record<string, unknown>>;
  startGrid: Array<{ slot: number; pos: [number, number, number]; forward: [number, number, number] }>;
  racingLine: Array<Record<string, unknown>>;
  checkpoints: Array<{ index: number; progress: number; pos: [number, number, number] }>;
  chunks?: TrackChunkDescriptor[];
  instanceCount?: number;
}

export interface LoadedTrack {
  visual: THREE.Group;
  collisionRoot: THREE.Group;
  collision: TrackCollision;
  propsGroup: THREE.Group;
  floodlightAnchors: Array<[number, number, number]>;
  chunks: TrackChunks | null;
  meta: TrackMeta;
  spawn: { pos: THREE.Vector3; yaw: number };
}

export async function loadTrackPackage(
  baseUrl: string,
  trackId: string,
  scene: THREE.Scene,
  propsBase = "/models/props"
): Promise<LoadedTrack> {
  const loader = new GLTFLoader();
  // Collision meshes are Draco-compressed (blender/compress_glb.mjs).
  loader.setDRACOLoader(draco);
  const metaRes = await fetch(`${baseUrl}/${trackId}_meta.json`);
  if (!metaRes.ok) throw new Error(`Missing track metadata: ${baseUrl}/${trackId}_meta.json`);
  const meta = (await metaRes.json()) as TrackMeta;

  const colGltf = await loader.loadAsync(`${baseUrl}/${trackId}_collision.glb`);
  colGltf.scene.visible = false;
  makeDoubleSided(colGltf.scene);
  scene.add(colGltf.scene);
  const collision = new TrackCollision(colGltf.scene);

  const visual = new THREE.Group();
  visual.name = `Track_${trackId}`;
  scene.add(visual);

  let chunks: TrackChunks | null = null;
  if (meta.chunks && meta.chunks.length > 0) {
    chunks = new TrackChunks(loader, baseUrl, meta.chunks, visual);
    chunks.update(new THREE.Vector3(0, 0, 0));
  } else {
    const visGltf = await loader.loadAsync(`${baseUrl}/${trackId}.glb`);
    visGltf.scene.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) o.frustumCulled = true;
    });
    visual.add(visGltf.scene);
  }

  let propsGroup = new THREE.Group();
  let floodlightAnchors: Array<[number, number, number]> = [];
  const instRes = await fetch(`${baseUrl}/${trackId}_instances.json`);
  if (instRes.ok) {
    const records = (await instRes.json()) as PropInstanceRecord[];
    const built = await createInstancedPropGroup(loader, propsBase, records);
    propsGroup = built.group;
    floodlightAnchors = built.floodlightAnchors;
    scene.add(propsGroup);
  }

  const slot0 = meta.startGrid[0];
  const spawn = slot0
    ? {
        pos: new THREE.Vector3(...slot0.pos),
        yaw: Math.atan2(slot0.forward[0], slot0.forward[2]),
      }
    : { pos: new THREE.Vector3(0, 0, 0), yaw: 0 };

  return {
    visual,
    collisionRoot: colGltf.scene,
    collision,
    propsGroup,
    floodlightAnchors,
    chunks,
    meta,
    spawn,
  };
}
