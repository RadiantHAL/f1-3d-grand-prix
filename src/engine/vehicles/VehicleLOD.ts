import type { Group } from "three";
import type { VehicleLODLevel } from "./VehicleConfig";

/**
 * Switches between LOD0 (hero), LOD1 (mid-grid), and LOD2 (distant pack).
 */
export class VehicleLOD {
  private readonly groups: Record<VehicleLODLevel, Group | null>;
  private current: VehicleLODLevel = 0;

  constructor(lod0: Group, lod1: Group | null, lod2: Group | null) {
    this.groups = { 0: lod0, 1: lod1, 2: lod2 };
    this.setLOD(0);
  }

  public setLOD(level: VehicleLODLevel): void {
    const resolved: VehicleLODLevel = this.groups[level] ? level : 0;
    this.current = resolved;
    for (const key of [0, 1, 2] as const) {
      const g = this.groups[key];
      if (g) g.visible = key === resolved;
    }
  }

  public getLOD(): VehicleLODLevel {
    return this.current;
  }

  /**
   * Auto-select LOD based on camera distance in meters.
   */
  public updateFromDistance(distanceM: number): VehicleLODLevel {
    if (distanceM < 22) {
      this.setLOD(0);
    } else if (distanceM < 65) {
      this.setLOD(1);
    } else {
      this.setLOD(2);
    }
    return this.current;
  }
}
