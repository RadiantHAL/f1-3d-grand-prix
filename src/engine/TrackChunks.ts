import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";

export interface TrackChunkDescriptor {
  index: number;
  file: string;
  startM: number;
  endM: number;
  center?: [number, number, number];
}

export class TrackChunks {
  private readonly loaded = new Map<number, THREE.Group>();
  private readonly loading = new Set<number>();
  private readonly centers = new Map<number, THREE.Vector3>();

  constructor(
    private readonly loader: GLTFLoader,
    private readonly baseUrl: string,
    private readonly descriptors: TrackChunkDescriptor[],
    private readonly parent: THREE.Group,
    private readonly loadAheadM = 1800,
    private readonly unloadBehindM = 2600
  ) {
    for (const d of descriptors) {
      if (d.center) this.centers.set(d.index, new THREE.Vector3(...d.center));
    }
  }

  public update(playerPos: THREE.Vector3): void {
    for (const d of this.descriptors) {
      const center = this.centers.get(d.index);
      const dist = center ? center.distanceTo(playerPos) : 0;
      const isLoaded = this.loaded.has(d.index);

      if (!isLoaded && !this.loading.has(d.index) && dist <= this.loadAheadM) {
        this.loading.add(d.index);
        void this.loader
          .loadAsync(`${this.baseUrl}/${d.file}`)
          .then((gltf) => {
            this.loading.delete(d.index);
            if (!center) {
              const box = new THREE.Box3().setFromObject(gltf.scene);
              this.centers.set(d.index, box.getCenter(new THREE.Vector3()));
            }
            gltf.scene.traverse((o) => {
              if ((o as THREE.Mesh).isMesh) o.frustumCulled = true;
            });
            this.loaded.set(d.index, gltf.scene);
            this.parent.add(gltf.scene);
          })
          .catch(() => {
            this.loading.delete(d.index);
          });
      } else if (isLoaded && dist > this.unloadBehindM) {
        const g = this.loaded.get(d.index)!;
        this.parent.remove(g);
        this.loaded.delete(d.index);
      }
    }
  }

  public dispose(): void {
    for (const g of this.loaded.values()) this.parent.remove(g);
    this.loaded.clear();
    this.loading.clear();
  }
}
