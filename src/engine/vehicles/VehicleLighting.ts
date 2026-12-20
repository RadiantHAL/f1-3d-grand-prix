import * as THREE from "three";

/**
 * Controls emissive lighting meshes across all LODs:
 * Brake_Lights, Rain_Light (FIA flashing wet/ERS marker), and Headlights.
 */
export class VehicleLighting {
  private readonly brakeMats: THREE.MeshStandardMaterial[] = [];
  private readonly rainMats: THREE.MeshStandardMaterial[] = [];
  private readonly headlightMats: THREE.MeshStandardMaterial[] = [];

  constructor(nodes: {
    brakeLights: THREE.Object3D[];
    rainLights: THREE.Object3D[];
    headlights: THREE.Object3D[];
  }) {
    this.collect(nodes.brakeLights, this.brakeMats);
    this.collect(nodes.rainLights, this.rainMats);
    this.collect(nodes.headlights, this.headlightMats);
    this.setBrakeLights(false);
    this.setRainLight(false);
    this.setHeadlights(false);
  }

  private collect(roots: THREE.Object3D[], out: THREE.MeshStandardMaterial[]): void {
    const seen = new Set<THREE.Material>();
    for (const root of roots) {
      root.traverse((obj) => {
        if (!(obj as THREE.Mesh).isMesh) return;
        const mesh = obj as THREE.Mesh;
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        for (const m of mats) {
          if (m instanceof THREE.MeshStandardMaterial && !seen.has(m)) {
            seen.add(m);
            out.push(m);
          }
        }
      });
    }
  }

  public setBrakeLights(active: boolean): void {
    for (const m of this.brakeMats) {
      m.emissive.setHex(active ? 0xff140c : 0x220202);
      m.emissiveIntensity = active ? 3.2 : 0.2;
    }
  }

  public setRainLight(active: boolean): void {
    for (const m of this.rainMats) {
      m.emissive.setHex(active ? 0xff120a : 0x180202);
      m.emissiveIntensity = active ? 4.2 : 0.1;
    }
  }

  public setHeadlights(active: boolean): void {
    for (const m of this.headlightMats) {
      m.emissive.setHex(active ? 0xeef6ff : 0x1a1e24);
      m.emissiveIntensity = active ? 2.4 : 0.05;
    }
  }
}
