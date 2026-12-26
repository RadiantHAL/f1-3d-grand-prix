/**
 * Banked corners.
 *
 * The circuit is built flat across, with the centre line already raised by half the
 * road's rise. `Banking.apply` then tilts everything near a banked stretch in one
 * pass, so road, kerbs, walls, run-off, paint and props all move together. The
 * inside edge ends up at the unbanked ground level and the outside edge above it.
 */
import * as THREE from "three";
import type { TrackPoint } from "./Track";

/** Metres over which the tilt winds on and off. */
const EASE_M = 45;
const CELL = 16;
/** How far past the slope a flat road is still looked for. */
const RIVAL_M = 16;
/** Lap distance within which flat road belongs to the same corner. */
const SAME_STRETCH_M = 160;

/** Set `bank` (rise per metre towards +n) and lift the centre line to suit. */
export function bankPoints(
  points: TrackPoint[], totalLen: number, halfRoad: number,
  sections: readonly [number, number, number][]
): void {
  for (const [from, to, degrees] of sections) {
    const inside = points.filter((p) => p.progress >= from && p.progress <= to);
    // positive curvature turns towards +n, so the outside is -n
    const turn = Math.sign(inside.reduce((sum, p) => sum + p.curvature, 0)) || 1;
    const slope = Math.tan((degrees * Math.PI) / 180);
    for (const p of inside) {
      const t = Math.min(1, (p.arcLen - from * totalLen) / EASE_M, (to * totalLen - p.arcLen) / EASE_M);
      const w = Math.max(0, t) ** 2 * (3 - 2 * Math.max(0, t));
      p.bank = -turn * slope * w;
      p.y += slope * w * halfRoad;
    }
  }
}

export class Banking {
  private readonly cells = new Map<number, number[]>();
  private readonly banked = new Set<number>();
  private readonly reach: number;

  constructor(
    private readonly points: readonly TrackPoint[],
    private readonly halfRoad: number,
    /** The tilt holds to here and has faded out by `fadeEnd`. */
    private readonly fadeFrom: number,
    private readonly fadeTo: number
  ) {
    const widest = Math.max(0, ...points.map((p) => this.fadeEnd(p.bank ?? 0)));
    this.reach = Math.ceil((widest + RIVAL_M) / CELL);
    points.forEach((p, i) => {
      const cx = Math.floor(p.x / CELL), cz = Math.floor(p.z / CELL);
      const key = cx * 100003 + cz;
      let list = this.cells.get(key);
      if (!list) this.cells.set(key, (list = []));
      list.push(i);
      if (!p.bank) return;
      for (let x = -this.reach; x <= this.reach; x++)
        for (let z = -this.reach; z <= this.reach; z++) this.banked.add((cx + x) * 100003 + cz + z);
    });
  }

  /** The higher the bank, the longer the slope that brings it down to the ground. */
  public fadeEnd(bank: number): number {
    return this.fadeTo + Math.abs(bank) * this.halfRoad * 2;
  }

  /** Height change at `lat` metres towards +n, for a stretch with this `bank`. */
  public lift(bank: number, lat: number): number {
    if (!bank) return 0;
    const out = Math.abs(lat);
    const end = this.fadeEnd(bank);
    if (out >= end) return 0;
    const fade = out <= this.fadeFrom ? 1 : 1 - (out - this.fadeFrom) / (end - this.fadeFrom);
    return bank * Math.max(-this.halfRoad, Math.min(this.halfRoad, lat)) * fade;
  }

  /**
   * The banked road that shapes the ground at (x, z), and how much of its tilt
   * reaches there: all of it beside its own road, none once a flat part of the lap
   * is just as near. Both vary smoothly with position, so nothing tears.
   */
  private nearest(x: number, z: number): { y: number; bank: number; lat: number; dist: number; share: number } | null {
    const cx = Math.floor(x / CELL), cz = Math.floor(z / CELL);
    if (!this.banked.has(cx * 100003 + cz)) return null;
    const around: number[] = [];
    let best = -1, bestD = Infinity;
    for (let i = -this.reach; i <= this.reach; i++)
      for (let j = -this.reach; j <= this.reach; j++)
        for (const k of this.cells.get((cx + i) * 100003 + cz + j) ?? []) {
          around.push(k);
          if (!this.points[k].bank) continue;
          const d = (this.points[k].x - x) ** 2 + (this.points[k].z - z) ** 2;
          if (d < bestD) { bestD = d; best = k; }
        }
    if (best < 0) return null;
    const n = this.points.length;
    let out: { y: number; bank: number; lat: number; dist: number; share: number } | null = null;
    for (const k of [(best + n - 1) % n, best]) {
      const a = this.points[k], b = this.points[(k + 1) % n];
      const dx = b.x - a.x, dz = b.z - a.z;
      const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz || 1)));
      const ox = x - a.x - dx * t, oz = z - a.z - dz * t;
      const dist = Math.hypot(ox, oz);
      if (!out || dist < out.dist) {
        out = { y: a.y + (b.y - a.y) * t, bank: (a.bank ?? 0) + ((b.bank ?? 0) - (a.bank ?? 0)) * t, lat: ox * a.nx + oz * a.nz, dist, share: 1 };
      }
    }
    if (!out) return null;
    let flat = Infinity;
    const at = this.points[best].arcLen;
    for (const k of around) {
      const p = this.points[k];
      // the road leading into and out of the corner is part of it, not a rival
      if (p.bank || Math.abs(p.arcLen - at) < SAME_STRETCH_M) continue;
      flat = Math.min(flat, (p.x - x) ** 2 + (p.z - z) ** 2);
    }
    // all of the tilt on the corner's own road, none on the other, a slope across the gap
    const mine = Math.max(0, out.dist - this.halfRoad);
    const theirs = Math.max(0, Math.sqrt(flat) - this.halfRoad);
    const t = mine <= 0 ? 1 : theirs === Infinity ? 1 : theirs / (mine + theirs);
    out.share = t * t * (3 - 2 * t);
    return out;
  }

  public offsetAt(x: number, z: number): number {
    const s = this.nearest(x, z);
    return s ? s.share * this.lift(s.bank, s.lat) : 0;
  }

  /** How far above the unbanked ground something on the tilted band is built, before the tilt. */
  public frameRise(x: number, z: number): number {
    const s = this.nearest(x, z);
    return s && s.dist < this.fadeEnd(s.bank) ? s.share * Math.abs(s.bank) * this.halfRoad : 0;
  }

  /** Tilt a built scene. Ribbons move vertex by vertex, placed objects move whole. */
  public apply(root: THREE.Object3D, skip: RegExp): void {
    const m = new THREE.Matrix4(), v = new THREE.Vector3();
    const walk = (o: THREE.Object3D): void => {
      if (skip.test(o.name)) return;
      if (o.position.x !== 0 || o.position.z !== 0) {
        o.position.y += this.offsetAt(o.position.x, o.position.z);
        return;
      }
      if (o instanceof THREE.InstancedMesh) {
        for (let i = 0; i < o.count; i++) {
          o.getMatrixAt(i, m);
          v.setFromMatrixPosition(m);
          const dy = this.offsetAt(v.x, v.z);
          if (!dy) continue;
          m.elements[13] += dy;
          o.setMatrixAt(i, m);
        }
        o.instanceMatrix.needsUpdate = true;
        o.computeBoundingSphere();
      } else if (o instanceof THREE.Mesh) {
        const pos = o.geometry.getAttribute("position") as THREE.BufferAttribute;
        let moved = false;
        for (let i = 0; i < pos.count; i++) {
          const dy = this.offsetAt(pos.getX(i), pos.getZ(i));
          if (!dy) continue;
          pos.setY(i, pos.getY(i) + dy);
          moved = true;
        }
        if (moved) {
          pos.needsUpdate = true;
          o.geometry.computeVertexNormals();
          o.geometry.computeBoundingSphere();
          o.geometry.computeBoundingBox();
        }
      }
      for (const child of o.children) walk(child);
    };
    walk(root);
  }
}
