import type { Object3D } from "three";
import type { DamageComponent } from "./VehicleConfig";
import type { ResolvedVehicleRig } from "./VehicleRig";

/**
 * Runtime visual damage controller across all LOD rigs.
 * Supports tilt/misalignment for moderate hits and detachment for severe hits.
 */
export class VehicleDamage {
  private readonly rigs: ResolvedVehicleRig[];
  private readonly levels: Record<DamageComponent, number> = {
    front_wing: 0,
    rear_wing: 0,
    floor: 0,
    chassis: 0,
    susp_fl: 0,
    susp_fr: 0,
    susp_rl: 0,
    susp_rr: 0,
  };

  constructor(rigs: ResolvedVehicleRig[]) {
    this.rigs = rigs;
  }

  private target(rig: ResolvedVehicleRig, component: DamageComponent): Object3D | null {
    switch (component) {
      case "front_wing":
        return rig.aeroFrontWing;
      case "rear_wing":
        return rig.aeroRearWing;
      case "floor":
        return rig.aeroDiffuser;
      case "chassis":
        return rig.bodyShell;
      case "susp_fl":
        return rig.suspFL;
      case "susp_fr":
        return rig.suspFR;
      case "susp_rl":
        return rig.suspRL;
      case "susp_rr":
        return rig.suspRR;
    }
  }

  /**
   * @param amount 0 (pristine) -> 1 (destroyed / detached where applicable)
   */
  public setDamage(component: DamageComponent, amount: number): void {
    const a = Math.max(0, Math.min(1, amount));
    this.levels[component] = a;

    for (const rig of this.rigs) {
      const node = this.target(rig, component);
      if (!node) continue;

      if (component === "front_wing" || component === "rear_wing") {
        // Severe impact detaches wing completely
        node.visible = a < 0.92;
        node.rotation.x = a * 0.14;
        node.rotation.z = -a * 0.08;
      } else if (component.startsWith("susp_")) {
        const sign = component.endsWith("_l") ? 1 : -1;
        node.rotation.x = sign * a * 0.16; // buckled camber
      } else if (component === "floor") {
        node.rotation.z = a * 0.03;
      }
    }
  }

  public getDamage(component: DamageComponent): number {
    return this.levels[component];
  }

  public resetAll(): void {
    (Object.keys(this.levels) as DamageComponent[]).forEach((k) => this.setDamage(k, 0));
  }
}
