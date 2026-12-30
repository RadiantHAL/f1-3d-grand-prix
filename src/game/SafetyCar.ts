import * as THREE from "three";
import {
  disposeObject3D,
  getSafetyCarGlbScene,
  getSafetyCarSpec,
  getSafetyCarSpecById,
  preloadSafetyCarBySpec,
  preloadSafetyCarForDiscipline,
  type SafetyCarSpec,
} from "./BlenderAssets";
import type { VehicleClass } from "./CarCatalog";
import { Track } from "./Track";

export class SafetyCar {
  public readonly group = new THREE.Group();
  private readonly bodyGroup = new THREE.Group();
  private readonly lightbarGroup = new THREE.Group();
  private readonly rearStrobeGroup = new THREE.Group();
  public active = false;
  public inThisLap = false;
  public waveBy = false;
  public timer = 0;
  public duration = 26;
  public progress = 0;
  public speed = 0;
  public x = 0;
  public y = 0;
  public z = 0;
  public yaw = 0;
  public currentSpec: SafetyCarSpec = getSafetyCarSpec("f1");

  private readonly wheels: THREE.Object3D[] = [];
  private readonly frontSteerPivots: THREE.Group[] = [];
  private wheelSpinAxis: "x" | "z" = "x";
  private deployElapsed = 0;
  private glbHasLightbar = false;
  private readonly amberLeft: THREE.MeshBasicMaterial;
  private readonly amberRight: THREE.MeshBasicMaterial;
  private readonly barCenter: THREE.MeshBasicMaterial;
  private readonly brakeLightMat: THREE.MeshBasicMaterial;
  private readonly headlightMat: THREE.MeshBasicMaterial;
  private readonly rearStrobeL: THREE.MeshBasicMaterial;
  private readonly rearStrobeR: THREE.MeshBasicMaterial;

  constructor() {
    this.group.visible = false;
    this.group.rotation.order = "YXZ"; // yaw first, then pitch with the gradient
    this.group.add(this.bodyGroup);
    this.group.add(this.lightbarGroup);

    const darkMat = new THREE.MeshStandardMaterial({
      color: 0x161922,
      metalness: 0.35,
      roughness: 0.6,
    });

    // Roof lightbar base + flashing amber/green beacons (shared across Blender & Non-Blender modes)
    const barBase = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.09, 0.26), darkMat);
    barBase.position.set(0, 1.4, -0.08);
    this.lightbarGroup.add(barBase);

    this.amberLeft = new THREE.MeshBasicMaterial({ color: 0xff9f1c });
    this.amberRight = new THREE.MeshBasicMaterial({ color: 0x332200 });
    this.barCenter = new THREE.MeshBasicMaterial({ color: 0xffffff });

    const leftBeacon = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.11, 0.2), this.amberLeft);
    leftBeacon.position.set(-0.34, 1.47, -0.08);
    this.lightbarGroup.add(leftBeacon);

    const centerBeacon = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.11, 0.2), this.barCenter);
    centerBeacon.position.set(0, 1.47, -0.08);
    this.lightbarGroup.add(centerBeacon);

    const rightBeacon = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.11, 0.2), this.amberRight);
    rightBeacon.position.set(0.34, 1.47, -0.08);
    this.lightbarGroup.add(rightBeacon);

    this.brakeLightMat = new THREE.MeshBasicMaterial({ color: 0xff1e2d });
    this.headlightMat = new THREE.MeshBasicMaterial({ color: 0xf8fafc });
    this.rearStrobeL = new THREE.MeshBasicMaterial({ color: 0xff9f1c });
    this.rearStrobeR = new THREE.MeshBasicMaterial({ color: 0x332200 });

    const strobeGeo = new THREE.BoxGeometry(0.32, 0.08, 0.06);
    const rsL = new THREE.Mesh(strobeGeo, this.rearStrobeL);
    rsL.position.set(-0.56, 0.88, -2.26);
    const rsR = new THREE.Mesh(strobeGeo, this.rearStrobeR);
    rsR.position.set(0.56, 0.88, -2.26);
    this.rearStrobeGroup.add(rsL, rsR);
    this.rearStrobeGroup.visible = false;
    this.group.add(this.rearStrobeGroup);

    this.rebuildVisual();
  }

  public setDiscipline(vehicleClass: VehicleClass, trackId?: string): SafetyCarSpec {
    const next = getSafetyCarSpec(vehicleClass, trackId);
    const changed = next.cacheKey !== this.currentSpec.cacheKey || next.label !== this.currentSpec.label;
    this.currentSpec = next;
    this.rearStrobeGroup.visible = next.hasRearStrobes && !this.glbHasLightbar;
    if (changed) this.rebuildVisual();
    preloadSafetyCarForDiscipline(vehicleClass, trackId, () => {
      if (this.currentSpec.cacheKey === next.cacheKey) {
        this.rebuildVisual();
      }
    });
    return next;
  }

  public setSpecById(safetyCarId: string): SafetyCarSpec | null {
    const next = getSafetyCarSpecById(safetyCarId);
    if (!next) return null;
    const changed = next.cacheKey !== this.currentSpec.cacheKey;
    this.currentSpec = next;
    if (changed) this.rebuildVisual();
    preloadSafetyCarBySpec(next, () => {
      if (this.currentSpec.cacheKey === next.cacheKey) {
        this.rebuildVisual();
      }
    });
    return next;
  }

  public get label(): string {
    return this.currentSpec.label;
  }

  public rebuildVisual(): void {
    for (let i = this.bodyGroup.children.length - 1; i >= 0; i--) {
      const child = this.bodyGroup.children[i];
      disposeObject3D(child, false);
      this.bodyGroup.remove(child);
    }
    this.wheels.length = 0;

    const spec = this.currentSpec;
    this.glbHasLightbar = false;
    const glbSrc = getSafetyCarGlbScene(spec);
    if (glbSrc) {
      const clone = glbSrc.clone(true);
      clone.rotation.y = -Math.PI / 2; // GLB is +X forward; SafetyCar is +Z forward
      let foundLightbarMat = false;
      clone.traverse((obj) => {
        if (!(obj instanceof THREE.Mesh)) return;
        obj.castShadow = true;
        obj.receiveShadow = true;
        const apply = (m: THREE.Material): THREE.Material => {
          if (!(m instanceof THREE.MeshStandardMaterial) && !(m instanceof THREE.MeshBasicMaterial)) return m;
          const lower = m.name.toLowerCase();
          if (lower.includes("sc_lightbar_l")) {
            foundLightbarMat = true;
            return this.amberLeft;
          }
          if (lower.includes("sc_lightbar_c")) {
            foundLightbarMat = true;
            return this.barCenter;
          }
          if (lower.includes("sc_lightbar_r")) {
            foundLightbarMat = true;
            return this.amberRight;
          }
          if (lower.includes("sc_rearstrobe_l")) {
            return this.rearStrobeL;
          }
          if (lower.includes("sc_rearstrobe_r")) {
            return this.rearStrobeR;
          }
          if (lower.includes("brakelight") || lower.includes("rainlight")) {
            return this.brakeLightMat;
          }
          if (lower.includes("headlight") && spec.lightbarStyle !== "nascar_pace") {
            return this.headlightMat;
          }
          if (!(m instanceof THREE.MeshStandardMaterial)) return m;
          const cloned = m.clone();
          if (lower.includes("livery") || lower.includes("primary")) {
            if (spec.lightbarStyle !== "nascar_pace") {
              cloned.map = null;
              cloned.color.setHex(spec.primaryHex);
            }
            cloned.metalness = 0.58;
            cloned.roughness = 0.22;
          } else if (lower.includes("gtsecondary") || lower.includes("gtaccent") || lower.includes("accent") || lower.includes("drsflap")) {
            cloned.map = null;
            cloned.color.setHex(spec.accentHex);
            cloned.metalness = 0.48;
            cloned.roughness = 0.26;
          }
          return cloned;
        };
        obj.material = Array.isArray(obj.material) ? obj.material.map(apply) : apply(obj.material);
      });
      this.glbHasLightbar = foundLightbarMat;
      this.lightbarGroup.visible = !foundLightbarMat;
      this.rearStrobeGroup.visible = spec.hasRearStrobes && !foundLightbarMat;
      this.bodyGroup.add(clone);
      this.frontSteerPivots.length = 0;
      const wrapScPivot = (w: THREE.Object3D, name: string): THREE.Group => {
        const p = new THREE.Group();
        p.name = name;
        if (w.parent) {
          p.position.copy(w.position);
          w.parent.add(p);
          w.position.set(0, 0, 0);
          p.add(w);
        }
        return p;
      };
      for (const n of ["Wheel_FL", "Wheel_FR", "Wheel_RL", "Wheel_RR"]) {
        const w = clone.getObjectByName(n);
        if (w) {
          this.wheels.push(w);
          if (n === "Wheel_FL" || n === "Wheel_FR") {
            const st = clone.getObjectByName(n.replace("Wheel_", "Steer_")) as THREE.Group | null;
            this.frontSteerPivots.push(st ?? wrapScPivot(w, `sc_steer_${n.toLowerCase()}`));
          }
        }
      }
      this.wheelSpinAxis = "z";
      this.lightbarGroup.position.set(0, spec.lightbarStyle === "rally_zero" ? 0.08 : -0.08, 0.05);
      return;
    }

    this.lightbarGroup.visible = true;
    this.rearStrobeGroup.visible = spec.hasRearStrobes;
    this.wheelSpinAxis = "x";
    this.lightbarGroup.position.set(0, 0, 0);

    const bodyMat = new THREE.MeshStandardMaterial({
      color: spec.primaryHex,
      metalness: 0.68,
      roughness: 0.22,
    });
    const accentMat = new THREE.MeshStandardMaterial({
      color: spec.accentHex,
      metalness: 0.52,
      roughness: 0.28,
    });
    const darkMat = new THREE.MeshStandardMaterial({
      color: 0x161922,
      metalness: 0.35,
      roughness: 0.6,
    });
    const glassMat = new THREE.MeshStandardMaterial({
      color: 0x0b1120,
      metalness: 0.9,
      roughness: 0.08,
    });
    const tireMat = new THREE.MeshStandardMaterial({
      color: 0x141518,
      roughness: 0.92,
      metalness: 0.05,
    });
    const rimMat = new THREE.MeshStandardMaterial({
      color: 0xd4d9e1,
      metalness: 0.85,
      roughness: 0.2,
    });

    // Main low-slung GT Safety Car chassis (+Z forward)
    const chassis = new THREE.Mesh(new THREE.BoxGeometry(2.02, 0.56, 4.75), bodyMat);
    chassis.position.set(0, 0.52, 0);
    chassis.castShadow = true;
    chassis.receiveShadow = true;
    this.bodyGroup.add(chassis);

    // Racing stripe accents along the sides and hood
    const hoodStripe = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.04, 1.9), accentMat);
    hoodStripe.position.set(0, 0.81, 1.15);
    this.bodyGroup.add(hoodStripe);

    for (const side of [-1, 1]) {
      const skirt = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.14, 3.6), accentMat);
      skirt.position.set(side * 1.02, 0.32, 0);
      this.bodyGroup.add(skirt);

      const mirror = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.11, 0.14), bodyMat);
      mirror.position.set(side * 1.08, 0.96, 0.62);
      this.bodyGroup.add(mirror);
    }

    // Front splitter & grille
    const splitter = new THREE.Mesh(new THREE.BoxGeometry(2.12, 0.08, 0.48), darkMat);
    splitter.position.set(0, 0.22, 2.38);
    this.bodyGroup.add(splitter);

    const grille = new THREE.Mesh(new THREE.BoxGeometry(1.32, 0.24, 0.08), darkMat);
    grille.position.set(0, 0.42, 2.38);
    this.bodyGroup.add(grille);

    // Cabin / greenhouse
    const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.66, 0.52, 2.15), glassMat);
    cabin.position.set(0, 1.04, -0.18);
    cabin.castShadow = true;
    this.bodyGroup.add(cabin);

    const roof = new THREE.Mesh(new THREE.BoxGeometry(1.58, 0.08, 1.48), bodyMat);
    roof.position.set(0, 1.32, -0.22);
    this.bodyGroup.add(roof);

    // Rear wing
    const wingBlade = new THREE.Mesh(new THREE.BoxGeometry(1.94, 0.07, 0.38), accentMat);
    wingBlade.position.set(0, 1.18, -2.18);
    this.bodyGroup.add(wingBlade);

    for (const side of [-0.62, 0.62]) {
      const pylon = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.36, 0.22), darkMat);
      pylon.position.set(side, 0.98, -2.14);
      this.bodyGroup.add(pylon);
    }

    // Rear diffuser
    const diffuser = new THREE.Mesh(new THREE.BoxGeometry(1.96, 0.18, 0.3), darkMat);
    diffuser.position.set(0, 0.28, -2.35);
    this.bodyGroup.add(diffuser);

    // Headlights & Taillights
    const headMat = new THREE.MeshBasicMaterial({ color: 0xf8fafc });
    for (const side of [-0.68, 0.68]) {
      const hl = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.1, 0.06), headMat);
      hl.position.set(side, 0.62, 2.38);
      this.bodyGroup.add(hl);

      const tl = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.12, 0.06), this.brakeLightMat);
      tl.position.set(side, 0.68, -2.38);
      this.bodyGroup.add(tl);
    }

    // 4 spinning wheels
    const wheelGeo = new THREE.CylinderGeometry(0.36, 0.36, 0.3, 16);
    wheelGeo.rotateZ(Math.PI / 2);
    const rimGeo = new THREE.CylinderGeometry(0.22, 0.22, 0.32, 12);
    rimGeo.rotateZ(Math.PI / 2);

    const wheelCoords: [number, number][] = [
      [-1.02, 1.45],
      [1.02, 1.45],
      [-1.02, -1.45],
      [1.02, -1.45],
    ];
    this.frontSteerPivots.length = 0;
    for (const [wx, wz] of wheelCoords) {
      const w = new THREE.Mesh(wheelGeo, tireMat);
      const r = new THREE.Mesh(rimGeo, rimMat);
      w.add(r);
      if (wz > 0) {
        const pivot = new THREE.Group();
        pivot.position.set(wx, 0.36, wz);
        pivot.add(w);
        this.bodyGroup.add(pivot);
        this.frontSteerPivots.push(pivot);
      } else {
        w.position.set(wx, 0.36, wz);
        this.bodyGroup.add(w);
      }
      this.wheels.push(w);
    }
  }

  public deploy(track: Track, leaderProgress: number, durationSec?: number, allowZeroCar = false): void {
    // WRC Zero-Car is pre-stage / course-car visual only — never deploy mid-stage pack SC
    if (this.currentSpec.lightbarStyle === "rally_zero" && !allowZeroCar) {
      return;
    }
    const scaledDur =
      durationSec !== undefined && Number.isFinite(durationSec) && durationSec > 0 && durationSec < 120
        ? durationSec
        : Math.min(45, Math.max(25, Math.round(track.totalLen / 180)));
    this.active = true;
    this.inThisLap = false;
    this.deployElapsed = 0;
    this.timer = scaledDur;
    this.duration = scaledDur;
    this.progress = ((leaderProgress % 1) + 1 + track.lapFraction(80)) % 1;
    this.speed = 34;
    this.group.visible = true;

    this.placeAt(track, this.progress);
  }

  public recall(): void {
    this.active = false;
    this.inThisLap = false;
    this.timer = 0;
    this.speed = 0;
    this.group.visible = false;
  }

  public update(dt: number, track: Track, leaderProgress: number, elapsedTime: number): {
    justEnteredInLap: boolean;
    justRecalled: boolean;
  } {
    if (!this.active) {
      return { justEnteredInLap: false, justRecalled: false };
    }

    const prevInLap = this.inThisLap;
    this.deployElapsed += dt;
    this.timer = Math.max(this.timer - dt, 0);
    if (this.timer <= 8.5 && this.timer > 0) {
      this.inThisLap = true;
    }
    const justEnteredInLap = !prevInLap && this.inThisLap;

    if (this.timer <= 0) {
      this.recall();
      return { justEnteredInLap: false, justRecalled: true };
    }

    // Keep a safe queue gap ahead of the race leader
    const lp = ((leaderProgress % 1) + 1) % 1;
    let gap = this.progress - lp;
    if (gap < -0.5) gap += 1;
    if (gap > 0.5) gap -= 1;

    const targetSpeed = gap > track.lapFraction(140) ? 29 : gap < track.lapFraction(38) ? 41 : 34.5;
    this.speed += (targetSpeed - this.speed) * Math.min(2.5 * dt, 1);

    const dp = (this.speed * dt) / Math.max(track.totalLen, 100);
    this.progress = (this.progress + dp) % 1;

    // Smooth pit-exit blend (first 3.5s) and pit-in blend (last 3.5s) while staying aligned to tangent
    let latOffset = 0;
    if (this.deployElapsed < 3.5) {
      const t = 1 - this.deployElapsed / 3.5;
      latOffset = -(track.halfWidth + 2.6) * (t * t);
    } else if (this.inThisLap && this.timer < 3.5) {
      const t = 1 - this.timer / 3.5;
      latOffset = -(track.halfWidth + 2.6) * (t * t);
    }
    this.placeAt(track, this.progress, latOffset);

    // Spin wheels & steer front wheels smoothly along upcoming track curvature
    const wheelDelta = (this.speed / 0.36) * dt;
    for (const w of this.wheels) {
      w.rotation[this.wheelSpinAxis] += wheelDelta;
    }
    const lookPt = track.pointAtProgress((this.progress + track.lapFraction(14)) % 1);
    const scSteer = Math.max(-0.42, Math.min(0.42, -lookPt.curvature * 16));
    for (const sp of this.frontSteerPivots) {
      sp.rotation.y = scSteer;
    }

    // Flash roof beacons: authentic 3-state FIA LED roof lightbar + discipline strobe patterns
    const phase = Math.floor(elapsedTime * 7.5) % 2 === 0;
    const style = this.currentSpec.lightbarStyle;
    if (this.inThisLap) {
      // Authentic FIA rule: LIGHTS OFF on the Safety Car-in lap
      this.amberLeft.color.setHex(0x181a1f);
      this.amberRight.color.setHex(0x181a1f);
      this.barCenter.color.setHex(0x23262e);
      this.rearStrobeL.color.setHex(0x181a1f);
      this.rearStrobeR.color.setHex(0x181a1f);
    } else if (this.waveBy) {
      // Wave-by phase: GREEN flashing
      this.amberLeft.color.setHex(phase ? 0x22c55e : 0x064e3b);
      this.amberRight.color.setHex(phase ? 0x064e3b : 0x22c55e);
      this.barCenter.color.setHex(0x86efac);
      this.rearStrobeL.color.setHex(phase ? 0x22c55e : 0x064e3b);
      this.rearStrobeR.color.setHex(phase ? 0x064e3b : 0x22c55e);
    } else if (style === "rally_zero") {
      // WRC Zero-Car: alternating AMBER / BLUE strobe bar
      this.amberLeft.color.setHex(phase ? 0xf59e0b : 0x3b2200);
      this.amberRight.color.setHex(phase ? 0x172554 : 0x3b82f6);
      this.barCenter.color.setHex(phase ? 0xf8fafc : 0x334155);
    } else if (style === "nascar_pace") {
      // Official NASCAR Pace Car: AMBER / WHITE roof bar + flashing rear deck strobes
      this.amberLeft.color.setHex(phase ? 0xffa200 : 0x3b2200);
      this.amberRight.color.setHex(phase ? 0xf8fafc : 0xffa200);
      this.barCenter.color.setHex(phase ? 0xf8fafc : 0xffa200);
      this.rearStrobeL.color.setHex(phase ? 0xffa200 : 0xef4444);
      this.rearStrobeR.color.setHex(phase ? 0xef4444 : 0xffa200);
    } else {
      // FIA Safety Car: AMBER flashing while leading the pack
      this.amberLeft.color.setHex(phase ? 0xffa200 : 0x3b2200);
      this.amberRight.color.setHex(phase ? 0x3b2200 : 0xffa200);
      this.barCenter.color.setHex(phase ? 0xfff3c4 : 0x6b4f00);
      this.rearStrobeL.color.setHex(phase ? 0xffa200 : 0x3b2200);
      this.rearStrobeR.color.setHex(phase ? 0x3b2200 : 0xffa200);
    }
    this.headlightMat.color.setHex(phase ? 0xffffff : 0x94a3b8);
    this.brakeLightMat.color.setHex(targetSpeed < 31 ? 0xff0022 : 0x990011);

    return { justEnteredInLap, justRecalled: false };
  }

  /** Puts the car on the road surface at `progress`, facing strictly along the lap tangent. */
  public placeAt(track: Track, progress: number, lateralOffset = 0): void {
    this.progress = Number.isFinite(progress) ? ((progress % 1) + 1) % 1 : 0;
    const pt = track.pointAtProgress(this.progress);
    this.x = pt.x + pt.nx * lateralOffset;
    this.y = pt.y + 0.02; // road ribbon height
    this.z = pt.z + pt.nz * lateralOffset;
    this.yaw = Math.atan2(pt.tx, pt.tz);
    this.group.position.set(this.x, this.y, this.z);
    this.group.rotation.set(-Math.atan(pt.slope), this.yaw, 0);
    this.group.visible = this.active;
  }
}
