import type { Object3D } from "three";

export interface CornerSuspensionRig {
  suspFL: Object3D | null;
  suspFR: Object3D | null;
  suspRL: Object3D | null;
  suspRR: Object3D | null;
}

/**
 * Independent vertical suspension travel controller with bump-stop clamping.
 */
export class VehicleSuspension {
  private readonly entries: Array<{
    rig: CornerSuspensionRig;
    baseY: { fl: number; fr: number; rl: number; rr: number };
  }>;

  private readonly maxTravel = 0.085; // ±85 mm realistic stiff F1 suspension travel

  constructor(rigs: CornerSuspensionRig[]) {
    this.entries = rigs.map((rig) => ({
      rig,
      baseY: {
        fl: rig.suspFL?.position.y ?? 0,
        fr: rig.suspFR?.position.y ?? 0,
        rl: rig.suspRL?.position.y ?? 0,
        rr: rig.suspRR?.position.y ?? 0,
      },
    }));
  }

  /**
   * Offset suspension uprights vertically in meters (+ = compression upward).
   */
  public setSuspension(fl: number, fr: number, rl: number, rr: number): void {
    const c = (v: number) => Math.max(-this.maxTravel, Math.min(this.maxTravel, v));
    const dfl = c(fl);
    const dfr = c(fr);
    const drl = c(rl);
    const drr = c(rr);

    for (const { rig, baseY } of this.entries) {
      if (rig.suspFL) rig.suspFL.position.y = baseY.fl + dfl;
      if (rig.suspFR) rig.suspFR.position.y = baseY.fr + dfr;
      if (rig.suspRL) rig.suspRL.position.y = baseY.rl + drl;
      if (rig.suspRR) rig.suspRR.position.y = baseY.rr + drr;
    }
  }
}
