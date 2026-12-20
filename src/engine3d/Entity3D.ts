import * as THREE from "three";

export class Entity3D {
  public readonly root = new THREE.Group();
  public x = 0;
  public y = 0;
  public z = 0;
  public yaw = 0;

  public syncTransform(): void {
    this.root.position.set(this.x, this.y, this.z);
    this.root.rotation.y = this.yaw;
  }

  public addTo(scene: THREE.Scene): void {
    scene.add(this.root);
  }

  public removeFrom(scene: THREE.Scene): void {
    scene.remove(this.root);
  }
}
