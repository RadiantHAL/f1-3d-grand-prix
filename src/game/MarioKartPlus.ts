import * as THREE from "three";
import type { Track } from "./Track";

export type ChaosSectorKind = "neon_hyper_zone" | "golden_lucky_drop" | "slipstream_frenzy";

export interface SplitGate {
  prog: number;
  xSpeed: number;
  zSpeed: number;
  xRepair: number;
  zRepair: number;
  speedMesh: THREE.Group;
  repairMesh: THREE.Group;
  cooldown: number;
}

export interface ActiveChaosEvent {
  kind: ChaosSectorKind;
  title: string;
  subtitle: string;
  color: string;
  remaining: number;
  sectorIdx: number; // 0..2 for neon_hyper_zone
  goldenX: number;
  goldenZ: number;
  goldenClaimed: boolean;
}

/**
 * Lightweight, pooled 3D spectacle layer for F1 × Mario Kart PLUS Mode:
 * - Uniform Lucky Blocks rendered via a single THREE.InstancedMesh (1 draw call total!)
 * - Side-by-side Holographic Split Gates (Crimson Speed vs Emerald Repair)
 * - Dynamic Chaos Sector events (1 per lap, guaranteed Final Lap)
 * - Golden Lucky Block drop arch + lightweight additive shaders for locked 60 FPS on mobile/iGPU
 */
export class MarioKartPlusWorld {
  private instancedBoxes: THREE.InstancedMesh | null = null;
  private boxMatrices: THREE.Matrix4[] = [];
  private tmpPos = new THREE.Vector3();
  private tmpQuat = new THREE.Quaternion();
  private tmpScale = new THREE.Vector3(1, 1, 1);
  private tmpEuler = new THREE.Euler();

  public splitGates: SplitGate[] = [];
  public chaosSectorMesh: THREE.Mesh | null = null;
  public goldenBoxMesh: THREE.Mesh | null = null;
  public activeChaos: ActiveChaosEvent | null = null;
  public lastChaosLap = -1;

  public clear(scene: THREE.Scene): void {
    if (this.instancedBoxes) {
      scene.remove(this.instancedBoxes);
      this.instancedBoxes.geometry.dispose();
      (this.instancedBoxes.material as THREE.Material).dispose();
      this.instancedBoxes = null;
    }
    this.boxMatrices = [];

    for (const sg of this.splitGates) {
      scene.remove(sg.speedMesh);
      scene.remove(sg.repairMesh);
    }
    this.splitGates = [];

    if (this.chaosSectorMesh) {
      scene.remove(this.chaosSectorMesh);
      this.chaosSectorMesh.geometry.dispose();
      (this.chaosSectorMesh.material as THREE.Material).dispose();
      this.chaosSectorMesh = null;
    }
    if (this.goldenBoxMesh) {
      scene.remove(this.goldenBoxMesh);
      this.goldenBoxMesh.geometry.dispose();
      (this.goldenBoxMesh.material as THREE.Material).dispose();
      this.goldenBoxMesh = null;
    }
    this.activeChaos = null;
    this.lastChaosLap = -1;
  }

  public buildUniformLuckyBlocks(
    scene: THREE.Scene,
    positions: Array<{ x: number; z: number }>
  ): void {
    if (this.instancedBoxes) {
      scene.remove(this.instancedBoxes);
      this.instancedBoxes.geometry.dispose();
      (this.instancedBoxes.material as THREE.Material).dispose();
      this.instancedBoxes = null;
    }
    if (positions.length === 0) return;

    // 100% uniform Lucky Block appearance across the track using ONE InstancedMesh draw call
    const geo = new THREE.BoxGeometry(2.2, 2.2, 2.2);
    const mat = new THREE.MeshBasicMaterial({
      color: 0xfacc15,
      transparent: true,
      opacity: 0.92,
    });
    const inst = new THREE.InstancedMesh(geo, mat, positions.length);
    inst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    inst.frustumCulled = false;

    this.boxMatrices = positions.map(() => new THREE.Matrix4());
    for (let i = 0; i < positions.length; i++) {
      this.tmpPos.set(positions[i].x, 1.5, positions[i].z);
      this.tmpScale.set(1, 1, 1);
      this.boxMatrices[i].compose(this.tmpPos, this.tmpQuat, this.tmpScale);
      inst.setMatrixAt(i, this.boxMatrices[i]);
    }
    inst.instanceMatrix.needsUpdate = true;
    scene.add(inst);
    this.instancedBoxes = inst;
  }

  public updateLuckyBlockInstances(
    positions: Array<{ x: number; z: number; respawn: number; phase: number }>,
    t: number
  ): void {
    const inst = this.instancedBoxes;
    if (!inst) return;
    const n = Math.min(positions.length, inst.count);
    for (let i = 0; i < n; i++) {
      const b = positions[i];
      if (b.respawn > 0) {
        this.tmpScale.set(0, 0, 0);
        this.tmpPos.set(b.x, -10, b.z);
      } else {
        this.tmpScale.set(1, 1, 1);
        this.tmpPos.set(b.x, 1.55 + Math.sin(t * 2.6 + b.phase) * 0.28, b.z);
      }
      this.tmpEuler.set(0.32, t * 1.8 + b.phase, 0.22);
      this.tmpQuat.setFromEuler(this.tmpEuler);
      this.boxMatrices[i].compose(this.tmpPos, this.tmpQuat, this.tmpScale);
      inst.setMatrixAt(i, this.boxMatrices[i]);
    }
    inst.instanceMatrix.needsUpdate = true;
  }

  public buildSplitGates(scene: THREE.Scene, track: Track): void {
    for (const sg of this.splitGates) {
      scene.remove(sg.speedMesh);
      scene.remove(sg.repairMesh);
    }
    this.splitGates = [];

    const makeArch = (hex: number): THREE.Group => {
      const g = new THREE.Group();
      const mat = new THREE.MeshBasicMaterial({
        color: hex,
        transparent: true,
        opacity: 0.72,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const pillarGeo = new THREE.BoxGeometry(0.45, 4.4, 0.45);
      const barGeo = new THREE.BoxGeometry(0.45, 0.45, 6.4);
      const left = new THREE.Mesh(pillarGeo, mat);
      left.position.set(0, 2.2, -3.0);
      const right = new THREE.Mesh(pillarGeo, mat);
      right.position.set(0, 2.2, 3.0);
      const top = new THREE.Mesh(barGeo, mat);
      top.position.set(0, 4.3, 0);
      g.add(left, right, top);
      return g;
    };

    // Side-by-side Crimson Speed Gate vs Emerald Repair Gate on 2 wide straights
    for (const prog of [0.24, 0.68]) {
      const pt = track.pointAtProgress(prog);
      const yaw = Math.atan2(-pt.tz, pt.tx);
      const offset = 4.2;

      const xSpeed = pt.x - pt.nx * offset;
      const zSpeed = pt.z - pt.nz * offset;
      const xRepair = pt.x + pt.nx * offset;
      const zRepair = pt.z + pt.nz * offset;

      const speedMesh = makeArch(0xef4444);
      speedMesh.position.set(xSpeed, 0.02, zSpeed);
      speedMesh.rotation.y = yaw;

      const repairMesh = makeArch(0x10b981);
      repairMesh.position.set(xRepair, 0.02, zRepair);
      repairMesh.rotation.y = yaw;

      scene.add(speedMesh, repairMesh);
      this.splitGates.push({ prog, xSpeed, zSpeed, xRepair, zRepair, speedMesh, repairMesh, cooldown: 0 });
    }

    // Reusable Golden Lucky Block mesh for Chaos Sector drops
    const gGeo = new THREE.OctahedronGeometry(2.1, 0);
    const gMat = new THREE.MeshBasicMaterial({ color: 0xfde047 });
    this.goldenBoxMesh = new THREE.Mesh(gGeo, gMat);
    this.goldenBoxMesh.visible = false;
    scene.add(this.goldenBoxMesh);

    // Reusable Chaos Sector ground highlight beacon
    const cGeo = new THREE.RingGeometry(4.0, 12.0, 24);
    cGeo.rotateX(-Math.PI / 2);
    const cMat = new THREE.MeshBasicMaterial({
      color: 0x22d3ee,
      transparent: true,
      opacity: 0.45,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.chaosSectorMesh = new THREE.Mesh(cGeo, cMat);
    this.chaosSectorMesh.visible = false;
    scene.add(this.chaosSectorMesh);
  }

  public triggerChaosEvent(lap: number, totalLaps: number, track: Track): ActiveChaosEvent {
    const isFinal = lap >= totalLaps;
    const pool: ChaosSectorKind[] = isFinal
      ? ["golden_lucky_drop", "slipstream_frenzy", "neon_hyper_zone"]
      : ["neon_hyper_zone", "slipstream_frenzy", "golden_lucky_drop"];
    const kind = pool[(lap + Math.floor(Math.random() * pool.length)) % pool.length];
    const sectorIdx = Math.floor(Math.random() * 3);
    const midProg = sectorIdx / 3 + 0.16;
    const pt = track.pointAtProgress(kind === "golden_lucky_drop" ? 0.05 : midProg);

    if (kind === "neon_hyper_zone") {
      this.activeChaos = {
        kind,
        title: "NEON HYPER-ZONE",
        subtitle: `Sector ${sectorIdx + 1} electrified — turbo + instant ERS!`,
        color: "#22d3ee",
        remaining: 15,
        sectorIdx,
        goldenX: pt.x,
        goldenZ: pt.z,
        goldenClaimed: true,
      };
      if (this.chaosSectorMesh) {
        this.chaosSectorMesh.position.set(pt.x, 0.12, pt.z);
        this.chaosSectorMesh.visible = true;
      }
      if (this.goldenBoxMesh) this.goldenBoxMesh.visible = false;
    } else if (kind === "golden_lucky_drop") {
      this.activeChaos = {
        kind,
        title: "GOLDEN LUCKY BLOCK",
        subtitle: "Main straight drop — first hit wins Mega Item or +1 Life!",
        color: "#facc15",
        remaining: 12,
        sectorIdx: 0,
        goldenX: pt.x,
        goldenZ: pt.z,
        goldenClaimed: false,
      };
      if (this.goldenBoxMesh) {
        this.goldenBoxMesh.position.set(pt.x, 2.2, pt.z);
        this.goldenBoxMesh.visible = true;
      }
      if (this.chaosSectorMesh) this.chaosSectorMesh.visible = false;
    } else {
      this.activeChaos = {
        kind,
        title: "SLIPSTREAM FRENZY",
        subtitle: "2× tow drag across all straights — 370+ km/h battles!",
        color: "#a855f7",
        remaining: 15,
        sectorIdx: 0,
        goldenX: pt.x,
        goldenZ: pt.z,
        goldenClaimed: true,
      };
      if (this.chaosSectorMesh) this.chaosSectorMesh.visible = false;
      if (this.goldenBoxMesh) this.goldenBoxMesh.visible = false;
    }
    this.lastChaosLap = lap;
    return this.activeChaos;
  }

  public update(dt: number, t: number): void {
    for (const sg of this.splitGates) {
      if (sg.cooldown > 0) sg.cooldown = Math.max(0, sg.cooldown - dt);
    }
    if (this.activeChaos) {
      this.activeChaos.remaining -= dt;
      if (this.goldenBoxMesh && this.goldenBoxMesh.visible) {
        this.goldenBoxMesh.rotation.y = t * 2.4;
        this.goldenBoxMesh.rotation.x = Math.sin(t * 1.6) * 0.4;
        this.goldenBoxMesh.position.y = 2.1 + Math.sin(t * 3.0) * 0.45;
      }
      if (this.chaosSectorMesh && this.chaosSectorMesh.visible) {
        const s = 1 + Math.sin(t * 4.0) * 0.08;
        this.chaosSectorMesh.scale.set(s, s, 1);
      }
      if (this.activeChaos.remaining <= 0) {
        this.activeChaos = null;
        if (this.goldenBoxMesh) this.goldenBoxMesh.visible = false;
        if (this.chaosSectorMesh) this.chaosSectorMesh.visible = false;
      }
    }
  }
}
