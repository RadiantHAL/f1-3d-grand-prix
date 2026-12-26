/** Stamp one GLB prop at many pit bays as instanced meshes: one draw call per material. */
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { cloneBlenderAsset } from "./BlenderAssets";

export type PitAsset = "pit_gantry" | "pit_wall_pod" | "pit_equip_front_jack" | "pit_equip_rear_jack"
  | "pit_equip_wing_trolley" | "pit_equip_tyre_trolley";

export interface Stamp {
  position: THREE.Vector3;
  rotationY: number;
  teamHex: number;
}

export function stampAsset(key: PitAsset, stamps: Stamp[]): THREE.Group | null {
  const source = cloneBlenderAsset(key);
  if (!source || !stamps.length) return null;
  source.updateMatrixWorld(true);
  const parts = new Map<THREE.Material, THREE.BufferGeometry[]>();
  source.traverse((o) => {
    if (!(o instanceof THREE.Mesh) || Array.isArray(o.material)) return;
    const geo = (o.geometry as THREE.BufferGeometry).clone().applyMatrix4(o.matrixWorld);
    let list = parts.get(o.material);
    if (!list) parts.set(o.material, (list = []));
    list.push(geo);
  });

  const group = new THREE.Group();
  group.name = `pit_prop:${key}`;
  const dummy = new THREE.Object3D();
  const color = new THREE.Color();
  for (const [material, geos] of parts) {
    // merge needs matching attributes; keep the ones every part of this material has
    const names = Object.keys(geos[0].attributes).filter((n) => geos.every((g) => g.attributes[n]));
    for (const g of geos) for (const n of Object.keys(g.attributes)) if (!names.includes(n)) g.deleteAttribute(n);
    const indexed = geos.every((g) => g.index);
    const merged = mergeGeometries(indexed ? geos : geos.map((g) => (g.index ? g.toNonIndexed() : g)));
    if (!merged) continue;
    const team = material.name === "GarageTrim" || material.name === "Banner";
    let mat = material;
    if (team && mat instanceof THREE.MeshStandardMaterial) {
      mat = mat.clone();
      (mat as THREE.MeshStandardMaterial).color.setHex(0xffffff);
    }
    const mesh = new THREE.InstancedMesh(merged, mat, stamps.length);
    stamps.forEach((s, i) => {
      dummy.position.copy(s.position);
      dummy.rotation.set(0, s.rotationY, 0);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
      if (team) mesh.setColorAt(i, color.setHex(s.teamHex));
    });
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.computeBoundingSphere();
    mesh.name = `pit_prop:${key}:${material.name}`;
    group.add(mesh);
  }
  return group;
}
