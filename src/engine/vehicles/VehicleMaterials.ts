import * as THREE from "three";
import { COMPOUND_COLORS, type TireCompound } from "./VehicleConfig";

/**
 * Runtime PBR material control for dynamic weather, tyre compounds,
 * brake disc thermal glow, and livery tinting.
 */
export class VehicleMaterials {
  private readonly tireStripeMats: THREE.MeshStandardMaterial[] = [];
  private readonly brakeDiscMats: THREE.MeshStandardMaterial[] = [];
  private readonly paintMats: THREE.MeshStandardMaterial[] = [];
  private readonly baseRoughness = new WeakMap<THREE.MeshStandardMaterial, number>();

  constructor(roots: THREE.Object3D[]) {
    const seen = new Set<THREE.Material>();
    for (const root of roots) {
      root.traverse((obj) => {
        if (!(obj as THREE.Mesh).isMesh) return;
        const mesh = obj as THREE.Mesh;
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        for (const mat of mats) {
          if (!(mat instanceof THREE.MeshStandardMaterial) || seen.has(mat)) continue;
          seen.add(mat);
          this.baseRoughness.set(mat, mat.roughness);
          const n = mat.name.toLowerCase();
          if (n.includes("tirestripe")) {
            this.tireStripeMats.push(mat);
          } else if (n.includes("brakedisc")) {
            this.brakeDiscMats.push(mat);
          } else if (n.includes("livery") || n.includes("primary") || n.includes("drsflap")) {
            this.paintMats.push(mat);
          }
        }
      });
    }
  }

  public setTireCompound(compound: TireCompound): void {
    const hex = COMPOUND_COLORS[compound];
    for (const m of this.tireStripeMats) {
      m.color.setHex(hex);
      m.needsUpdate = false;
    }
  }

  /**
   * Heat glow on ventilated carbon-carbon brake discs.
   * @param heatNorm 0 (ambient) -> 1 (white-hot heavy braking ~1000°C)
   */
  public setBrakeHeat(heatNorm: number): void {
    const h = Math.max(0, Math.min(1, heatNorm));
    for (const m of this.brakeDiscMats) {
      if (h < 0.15) {
        m.emissive.setRGB(0, 0, 0);
        m.emissiveIntensity = 0;
      } else {
        const k = (h - 0.15) / 0.85;
        m.emissive.setRGB(1.0, 0.18 + 0.42 * k, 0.02 + 0.06 * k);
        m.emissiveIntensity = k * k * 2.6;
      }
    }
  }

  /**
   * Dynamic rain wetness sheen across exterior bodywork.
   * @param wetness 0 (dry) -> 1 (soaking wet)
   */
  public setWetness(wetness: number): void {
    const w = Math.max(0, Math.min(1, wetness));
    for (const m of this.paintMats) {
      const baseR = this.baseRoughness.get(m) ?? 0.2;
      m.roughness = THREE.MathUtils.lerp(baseR, 0.05, w);
    }
  }
}
