import * as THREE from "three";
import { classifyMeshSurface, type TrackSurfaceId } from "./TrackSurfaces";

export interface GroundHit {
  height: number;
  normal: THREE.Vector3;
  surface: TrackSurfaceId;
  meshName: string;
}

/**
 * Collision GLBs carry no materials, so three.js would give them a single-sided one
 * and rays from above would pass through the road (its faces are wound downwards).
 */
export function makeDoubleSided(root: THREE.Object3D): void {
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.isMesh) (mesh.material as THREE.Material).side = THREE.DoubleSide;
  });
}

export class TrackCollision {
  private readonly raycaster = new THREE.Raycaster();
  private readonly down = new THREE.Vector3(0, -1, 0);
  private readonly origin = new THREE.Vector3();
  private readonly meshes: THREE.Mesh[] = [];

  constructor(collisionRoot: THREE.Object3D) {
    collisionRoot.updateMatrixWorld(true);
    collisionRoot.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) this.meshes.push(obj as THREE.Mesh);
    });
  }

  public queryGround(x: number, y: number, z: number, probeHeight = 4.0): GroundHit | null {
    if (this.meshes.length === 0) return null;
    this.origin.set(x, y + probeHeight, z);
    this.raycaster.set(this.origin, this.down);
    const hits = this.raycaster.intersectObjects(this.meshes, false);
    if (hits.length === 0) return null;
    const h = hits[0];
    const normal = h.face ? h.face.normal.clone().transformDirection(h.object.matrixWorld) : new THREE.Vector3(0, 1, 0);
    return {
      height: h.point.y,
      normal,
      surface: classifyMeshSurface(h.object.name),
      meshName: h.object.name,
    };
  }
}
