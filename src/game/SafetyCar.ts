import * as THREE from "three";
import { disposeObject3D, getSafetyCarGlbScene, getVehicleQuality } from "./BlenderAssets";
import { Track } from "./Track";

export class SafetyCar {
  public readonly group = new THREE.Group();
  private readonly bodyGroup = new THREE.Group();
  private readonly lightbarGroup = new THREE.Group();
  public active = false;
  public inThisLap = false;
  public timer = 0;
  public duration = 26;
  public progress = 0;
  public speed = 0;
  public x = 0;
  public y = 0;
  public z = 0;
  public yaw = 0;

  private readonly wheels: THREE.Object3D[] = [];
  private wheelSpinAxis: "x" | "z" = "x";
  private readonly amberLeft: THREE.MeshBasicMaterial;
  private readonly amberRight: THREE.MeshBasicMaterial;
  private readonly barCenter: THREE.MeshBasicMaterial;
  private readonly brakeLightMat: THREE.MeshBasicMaterial;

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
    this.rebuildVisual();
  }

  public rebuildVisual(): void {
    for (let i = this.bodyGroup.children.length - 1; i >= 0; i--) {
      const child = this.bodyGroup.children[i];
      disposeObject3D(child, false);
      this.bodyGroup.remove(child);
    }
    this.wheels.length = 0;

    const glbSrc = getVehicleQuality() === "blender" ? getSafetyCarGlbScene() : null;
    if (glbSrc) {
      const clone = glbSrc.clone(true);
      clone.rotation.y = -Math.PI / 2; // GLB is +X forward; SafetyCar is +Z forward
      clone.traverse((obj) => {
        if (!(obj instanceof THREE.Mesh)) return;
        obj.castShadow = true;
        obj.receiveShadow = true;
        const apply = (m: THREE.Material): THREE.Material => {
          if (!(m instanceof THREE.MeshStandardMaterial)) return m;
          const lower = m.name.toLowerCase();
          if (lower.includes("brakelight") || lower.includes("rainlight")) {
            return this.brakeLightMat;
          }
          const cloned = m.clone();
          if (lower.includes("livery") || lower.includes("primary")) {
            cloned.map = null;
            cloned.color.setHex(0xcbd2db);
            cloned.metalness = 0.78;
            cloned.roughness = 0.22;
          } else if (lower.includes("gtsecondary") || lower.includes("gtaccent") || lower.includes("accent") || lower.includes("drsflap")) {
            cloned.map = null;
            cloned.color.setHex(0xd90429);
            cloned.metalness = 0.52;
            cloned.roughness = 0.28;
          }
          return cloned;
        };
        obj.material = Array.isArray(obj.material) ? obj.material.map(apply) : apply(obj.material);
      });
      this.bodyGroup.add(clone);
      for (const n of ["Wheel_FL", "Wheel_FR", "Wheel_RL", "Wheel_RR"]) {
        const w = clone.getObjectByName(n);
        if (w) this.wheels.push(w);
      }
      this.wheelSpinAxis = "z";
      this.lightbarGroup.position.set(0, -0.10, 0.05);
      return;
    }

    this.wheelSpinAxis = "x";
    this.lightbarGroup.position.set(0, 0, 0);

    const bodyMat = new THREE.MeshStandardMaterial({
      color: 0xcbd2db,
      metalness: 0.78,
      roughness: 0.22,
    });
    const accentMat = new THREE.MeshStandardMaterial({
      color: 0xd90429,
      metalness: 0.55,
      roughness: 0.3,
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
    for (const [wx, wz] of wheelCoords) {
      const w = new THREE.Mesh(wheelGeo, tireMat);
      w.position.set(wx, 0.36, wz);
      const r = new THREE.Mesh(rimGeo, rimMat);
      w.add(r);
      this.bodyGroup.add(w);
      this.wheels.push(w);
    }
  }

  public deploy(track: Track, leaderProgress: number, durationSec = 26): void {
    this.active = true;
    this.inThisLap = false;
    this.timer = durationSec;
    this.duration = durationSec;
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

    this.placeAt(track, this.progress);

    // Spin wheels
    const wheelDelta = (this.speed / 0.36) * dt;
    for (const w of this.wheels) {
      w.rotation[this.wheelSpinAxis] += wheelDelta;
    }

    // Flash roof beacons: alternating AMBER when active, GREEN when coming in this lap
    const phase = Math.floor(elapsedTime * 7.5) % 2 === 0;
    if (this.inThisLap) {
      this.amberLeft.color.setHex(phase ? 0x22c55e : 0x064e3b);
      this.amberRight.color.setHex(phase ? 0x064e3b : 0x22c55e);
      this.barCenter.color.setHex(0x86efac);
    } else {
      this.amberLeft.color.setHex(phase ? 0xffa200 : 0x3b2200);
      this.amberRight.color.setHex(phase ? 0x3b2200 : 0xffa200);
      this.barCenter.color.setHex(phase ? 0xfff3c4 : 0x6b4f00);
    }
    this.brakeLightMat.color.setHex(targetSpeed < 31 ? 0xff0022 : 0x990011);

    return { justEnteredInLap, justRecalled: false };
  }

  /** Puts the car on the road surface at `progress`, facing along the lap. */
  public placeAt(track: Track, progress: number): void {
    this.progress = Number.isFinite(progress) ? ((progress % 1) + 1) % 1 : 0;
    const pt = track.pointAtProgress(this.progress);
    this.x = pt.x;
    this.y = pt.y + 0.02; // road ribbon height
    this.z = pt.z;
    this.yaw = Math.atan2(pt.tx, pt.tz);
    this.group.position.set(this.x, this.y, this.z);
    this.group.rotation.set(-Math.atan(pt.slope), this.yaw, 0);
    this.group.visible = this.active;
  }
}
