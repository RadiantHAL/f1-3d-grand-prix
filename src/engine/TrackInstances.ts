import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";

export interface PropInstanceRecord {
  propId: string;
  pos: [number, number, number];
  rotY: number;
  scale: number | [number, number, number];
}

const propCache = new Map<string, Promise<THREE.Group | null>>();

function fetchProp(loader: GLTFLoader, baseUrl: string, propId: string): Promise<THREE.Group | null> {
  const url = `${baseUrl}/${propId}.glb`;
  const existing = propCache.get(url);
  if (existing) return existing;
  const p = loader.loadAsync(url).then((g) => g.scene).catch(() => null);
  propCache.set(url, p);
  return p;
}

export async function createInstancedPropGroup(
  loader: GLTFLoader,
  propsBase: string,
  records: PropInstanceRecord[]
): Promise<{ group: THREE.Group; floodlightAnchors: Array<[number, number, number]> }> {
  const group = new THREE.Group();
  group.name = "Track_Instanced_Props";
  const floodlightAnchors: Array<[number, number, number]> = [];

  const grouped = new Map<string, PropInstanceRecord[]>();
  for (const r of records) {
    if (r.propId.includes("floodlight")) floodlightAnchors.push(r.pos);
    let bucket = grouped.get(r.propId);
    if (!bucket) {
      bucket = [];
      grouped.set(r.propId, bucket);
    }
    bucket.push(r);
  }

  const dummy = new THREE.Object3D();
  for (const [propId, list] of grouped.entries()) {
    const src = await fetchProp(loader, propsBase, propId);
    if (!src) continue;
    src.updateMatrixWorld(true);
    const meshes: THREE.Mesh[] = [];
    src.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) meshes.push(obj as THREE.Mesh);
    });
    for (const m of meshes) {
      const im = new THREE.InstancedMesh(m.geometry, m.material, list.length);
      im.name = `Instanced_${propId}`;
      im.receiveShadow = true;
      im.frustumCulled = true;
      for (let i = 0; i < list.length; i++) {
        const it = list[i];
        dummy.position.set(it.pos[0], it.pos[1], it.pos[2]);
        dummy.rotation.set(0, it.rotY, 0);
        if (Array.isArray(it.scale)) {
          dummy.scale.set(it.scale[0], it.scale[1], it.scale[2]);
        } else {
          dummy.scale.setScalar(it.scale);
        }
        dummy.updateMatrix();
        im.setMatrixAt(i, dummy.matrix);
      }
      im.instanceMatrix.needsUpdate = true;
      im.computeBoundingSphere();
      group.add(im);
    }
  }

  return { group, floodlightAnchors };
}
