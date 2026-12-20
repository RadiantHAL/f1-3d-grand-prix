import type { Object3D } from "three";

export interface CornerWheelRig {
  steerFL: Object3D | null;
  steerFR: Object3D | null;
  wheelFL: Object3D | null;
  wheelFR: Object3D | null;
  wheelRL: Object3D | null;
  wheelRR: Object3D | null;
  steeringWheel: Object3D | null;
}

/**
 * Steering & wheel-spin animation controller.
 * Coordinate convention: Forward = +X, Up = +Y, Left = +Z.
 * - Positive steering angle (rad) turns nose LEFT (+Z) via -Y rotation.
 * - Positive wheel spin angle (rad) rolls wheel FORWARD (+X) via -Z rotation.
 */
export class VehicleWheels {
  private readonly rigs: CornerWheelRig[];
  private currentSteer = 0;

  constructor(rigs: CornerWheelRig[]) {
    this.rigs = rigs;
  }

  /**
   * Steer front wheels (with subtle Ackermann inner-wheel bias) & cockpit steering wheel.
   * @param angleRad radians, positive = turn left
   */
  public setSteering(angleRad: number): void {
    const clamped = Math.max(-0.55, Math.min(0.55, angleRad));
    this.currentSteer = clamped;
    const ackermannLeft = clamped > 0 ? clamped * 1.07 : clamped * 0.94;
    const ackermannRight = clamped < 0 ? clamped * 1.07 : clamped * 0.94;

    for (const rig of this.rigs) {
      if (rig.steerFL) rig.steerFL.rotation.y = -ackermannLeft;
      if (rig.steerFR) rig.steerFR.rotation.y = -ackermannRight;
      if (rig.steeringWheel) rig.steeringWheel.rotation.x = clamped * 2.2;
    }
  }

  public getSteering(): number {
    return this.currentSteer;
  }

  /**
   * Set cumulative wheel rotation angles in radians (positive = rolling forward).
   */
  public setWheelRotation(fl: number, fr: number, rl: number, rr: number): void {
    for (const rig of this.rigs) {
      if (rig.wheelFL) rig.wheelFL.rotation.z = -fl;
      if (rig.wheelFR) rig.wheelFR.rotation.z = -fr;
      if (rig.wheelRL) rig.wheelRL.rotation.z = -rl;
      if (rig.wheelRR) rig.wheelRR.rotation.z = -rr;
    }
  }
}
