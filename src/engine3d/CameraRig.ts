import * as THREE from "three";
import { forwardFromYaw, lerp, lerpAngle } from "./Math3D";

export type CameraMode =
  | "chase"
  | "cockpit"
  | "tv"
  | "nose"
  | "rear"
  | "cinematic";

export const CAMERA_MODE_ORDER: readonly CameraMode[] = [
  "chase",
  "cockpit",
  "tv",
  "nose",
  "rear",
  "cinematic",
];

export const CAMERA_MODE_LABELS: Record<CameraMode, string> = {
  chase: "CHASE",
  cockpit: "COCKPIT",
  tv: "TV POD",
  nose: "NOSE CAM",
  rear: "REAR CAM",
  cinematic: "CINEMATIC",
};

export interface ChaseCameraConfig {
  distance?: number;
  boostDistance?: number;
  height?: number;
  lookAhead?: number;
  lookHeight?: number;
  baseFov?: number;
  boostFov?: number;
  yawLerpSpeed?: number;
  fovLerpSpeed?: number;
}

export class ChaseCameraRig {
  private yaw = 0;
  private lookYaw = 0;
  private shakeTrauma = 0;
  private mode: CameraMode = "chase";
  private sensitivity = 1.0;
  private cinematicTime = 0;
  private readonly cfg: Required<ChaseCameraConfig>;

  constructor(config: ChaseCameraConfig = {}) {
    this.cfg = {
      distance: config.distance ?? 9.8,
      boostDistance: config.boostDistance ?? 1.6,
      height: config.height ?? 4.4,
      lookAhead: config.lookAhead ?? 14.0,
      lookHeight: config.lookHeight ?? 1.1,
      baseFov: config.baseFov ?? 62,
      boostFov: config.boostFov ?? 72,
      yawLerpSpeed: config.yawLerpSpeed ?? 6.5,
      fovLerpSpeed: config.fovLerpSpeed ?? 8.0,
    };
  }

  public getMode(): CameraMode {
    return this.mode;
  }

  public setMode(mode: CameraMode): void {
    this.mode = mode;
  }

  public cycleMode(): CameraMode {
    const idx = CAMERA_MODE_ORDER.indexOf(this.mode);
    this.mode = CAMERA_MODE_ORDER[(idx + 1) % CAMERA_MODE_ORDER.length];
    return this.mode;
  }

  public setBaseFov(fov: number): void {
    this.cfg.baseFov = Math.max(48, Math.min(90, fov));
    this.cfg.boostFov = Math.min(100, this.cfg.baseFov + 10);
  }

  public getBaseFov(): number {
    return this.cfg.baseFov;
  }

  public setSensitivity(sens: number): void {
    this.sensitivity = Math.max(0.4, Math.min(2.0, sens));
  }

  public getSensitivity(): number {
    return this.sensitivity;
  }

  public addShake(amount: number): void {
    this.shakeTrauma = Math.min(this.shakeTrauma + amount, 1.0);
  }

  public snap(camera: THREE.PerspectiveCamera, x: number, z: number, targetYaw: number, baseY = 0): void {
    this.yaw = targetYaw;
    this.lookYaw = targetYaw;
    this.shakeTrauma = 0;
    this.apply(camera, x, z, false, false, 1, baseY);
  }

  public follow(
    camera: THREE.PerspectiveCamera,
    x: number,
    z: number,
    targetYaw: number,
    boosting: boolean,
    drsOrSlipstream: boolean,
    dt: number,
    baseY = 0
  ): void {
    const yawRate = this.cfg.yawLerpSpeed * this.sensitivity;
    this.yaw = lerpAngle(this.yaw, targetYaw, yawRate * dt);
    this.lookYaw = lerpAngle(this.lookYaw, targetYaw, 11.0 * this.sensitivity * dt);
    this.shakeTrauma = Math.max(this.shakeTrauma - 2.4 * dt, 0);
    this.cinematicTime += dt;
    this.apply(camera, x, z, boosting, drsOrSlipstream, dt, baseY);
  }

  private apply(
    camera: THREE.PerspectiveCamera,
    x: number,
    z: number,
    boosting: boolean,
    drsOrSlipstream: boolean,
    dt: number,
    baseY = 0
  ): void {
    const camDir = forwardFromYaw(this.yaw);
    const lookDir = forwardFromYaw(this.lookYaw);

    const shake = this.shakeTrauma * this.shakeTrauma * 0.45;
    const ersVibX = boosting ? Math.sin(this.cinematicTime * 58) * 0.024 : 0;
    const ersVibY = boosting ? Math.cos(this.cinematicTime * 73) * 0.018 : 0;
    const ersVibZ = boosting ? Math.sin(this.cinematicTime * 64 + 1.2) * 0.02 : 0;
    const sx = (Math.random() - 0.5) * shake + ersVibX;
    const sy = (Math.random() - 0.5) * shake + ersVibY;
    const sz = (Math.random() - 0.5) * shake + ersVibZ;

    let fovOffset = 0;

    if (this.mode === "cockpit") {
      camera.position.set(x - camDir.x * 0.1 + sx * 0.25, baseY + 0.92 + sy * 0.2, z - camDir.z * 0.1 + sz * 0.25);
      camera.lookAt(x + lookDir.x * 24, baseY + 0.78, z + lookDir.z * 24);
      fovOffset = 6;
    } else if (this.mode === "tv") {
      camera.position.set(x - camDir.x * 0.65 + sx * 0.3, baseY + 1.52 + sy * 0.25, z - camDir.z * 0.65 + sz * 0.3);
      camera.lookAt(x + lookDir.x * 22, baseY + 0.75, z + lookDir.z * 22);
      fovOffset = 2;
    } else if (this.mode === "nose") {
      camera.position.set(x + camDir.x * 2.05 + sx * 0.2, baseY + 0.52 + sy * 0.15, z + camDir.z * 2.05 + sz * 0.2);
      camera.lookAt(x + lookDir.x * 26, baseY + 0.48, z + lookDir.z * 26);
      fovOffset = 8;
    } else if (this.mode === "rear") {
      camera.position.set(x + camDir.x * 1.45 + sx * 0.25, baseY + 1.35 + sy * 0.2, z + camDir.z * 1.45 + sz * 0.25);
      camera.lookAt(x - lookDir.x * 18, baseY + 0.7, z - lookDir.z * 18);
    } else if (this.mode === "cinematic") {
      const orbit = Math.sin(this.cinematicTime * 0.45) * 0.75;
      const sideX = -camDir.z;
      const sideZ = camDir.x;
      camera.position.set(
        x - camDir.x * 8.5 + sideX * orbit * 4.5 + sx,
        baseY + 3.2 + Math.cos(this.cinematicTime * 0.6) * 0.5 + sy,
        z - camDir.z * 8.5 + sideZ * orbit * 4.5 + sz
      );
      camera.lookAt(x + lookDir.x * 6, baseY + 0.85, z + lookDir.z * 6);
      fovOffset = -4;
    } else {
      const extraPull = (boosting ? this.cfg.boostDistance : 0) + (drsOrSlipstream ? 0.75 : 0);
      const camDist = this.cfg.distance + extraPull;
      camera.position.set(
        x - camDir.x * camDist + sx,
        baseY + this.cfg.height + sy,
        z - camDir.z * camDist + sz
      );
      camera.lookAt(
        x + lookDir.x * this.cfg.lookAhead,
        baseY + this.cfg.lookHeight,
        z + lookDir.z * this.cfg.lookAhead
      );
    }

    const targetFov =
      this.cfg.baseFov +
      fovOffset +
      (boosting ? this.cfg.boostFov - this.cfg.baseFov : 0) +
      (drsOrSlipstream ? 5.0 : 0);
    if (Math.abs(camera.fov - targetFov) > 0.05) {
      camera.fov = lerp(camera.fov, targetFov, this.cfg.fovLerpSpeed * dt);
      camera.updateProjectionMatrix();
    }
  }
}
