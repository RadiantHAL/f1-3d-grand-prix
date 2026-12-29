/**
 * RoadSpace - the one rule for trackside placement: nothing may stand in the space
 * over the racing surface, the kerbs or the pit road.
 */
import * as THREE from "three";
import { PIT_CFG, type PitLane } from "./PitLane";
import type { TrackPoint } from "./Track";

/** Height kept free above the road for the car and the chase camera. */
const CLEAR_M = 5.0;
/** Over the pit boxes the wheel-gun booms hang low. */
const PIT_CLEAR_M = 2.2;
/** Paint and kerb teeth are lower than this. */
const FLUSH_M = 0.12;
const CELL = 8;
/** Widest `margin` a lookup may ask for: segments are only filed this far past the road. */
const MAX_MARGIN = 8;

export interface RoadSurface { y: number; clear: number }

/** One stretch of road between two samples, with everything a lookup needs worked out once. */
interface Segment {
  ax: number; ay: number; az: number; dx: number; dy: number; dz: number;
  nx: number; nz: number; len2: number; inPit: boolean;
  /** Pit road extent beside this segment, measured from the racing surface edge. Empty when from >= to. */
  pitFrom: number; pitTo: number;
}

export class RoadSpace {
  private readonly cells = new Map<number, Segment[]>();
  /** Cells that any road surface actually reaches: everything else is clear without a lookup. */
  private readonly onRoad = new Set<number>();

  constructor(
    points: readonly TrackPoint[],
    private readonly halfWidth: number,
    private readonly kerbWidth: number,
    pit: PitLane
  ) {
    const reach = halfWidth + PIT_CFG.laneOuterO + MAX_MARGIN;
    const near = reach + CELL * Math.SQRT1_2;
    for (let i = 0; i < points.length; i++) {
      const a = points[i], b = points[(i + 1) % points.length];
      const inPit = pit.inZone(a.progress);
      const e = inPit ? pit.edges(a.progress) : null;
      const open = e !== null && e.phase !== "none";
      const seg: Segment = {
        ax: a.x, ay: a.y, az: a.z, dx: b.x - a.x, dy: b.y - a.y, dz: b.z - a.z, nx: a.nx, nz: a.nz,
        len2: (b.x - a.x) ** 2 + (b.z - a.z) ** 2 || 1, inPit,
        pitFrom: open ? Math.max(-0.8, e.inner) + 0.05 : 0, pitTo: open ? Math.min(PIT_CFG.laneOuterO, e.outer) : 0,
      };
      for (let x = Math.floor((Math.min(a.x, b.x) - reach) / CELL); x <= Math.floor((Math.max(a.x, b.x) + reach) / CELL); x++)
        for (let z = Math.floor((Math.min(a.z, b.z) - reach) / CELL); z <= Math.floor((Math.max(a.z, b.z) + reach) / CELL); z++) {
          const cx = (x + 0.5) * CELL - seg.ax, cz = (z + 0.5) * CELL - seg.az;
          const t = Math.max(0, Math.min(1, (cx * seg.dx + cz * seg.dz) / seg.len2));
          const off2 = (cx - seg.dx * t) ** 2 + (cz - seg.dz * t) ** 2;
          if (off2 > near * near) continue;
          const key = x * 100003 + z;
          const width = (inPit ? halfWidth + PIT_CFG.laneOuterO : halfWidth + kerbWidth) + 1 + CELL * Math.SQRT1_2;
          if (off2 <= width * width) this.onRoad.add(key);
          let list = this.cells.get(key);
          if (!list) this.cells.set(key, (list = []));
          list.push(seg);
        }
    }
  }

  /** Every road surface lying under or over (x, z), optionally widened by `margin` (up to MAX_MARGIN). */
  public surfacesAt(x: number, z: number, margin = 0): RoadSurface[] {
    const out: RoadSurface[] = [];
    const list = this.cells.get(Math.floor(x / CELL) * 100003 + Math.floor(z / CELL));
    if (!list) return out;
    const widest = this.halfWidth + PIT_CFG.laneOuterO + margin;
    for (const s of list) {
      const rx = x - s.ax, rz = z - s.az;
      const raw = (rx * s.dx + rz * s.dz) / s.len2;
      const t = raw < 0 ? 0 : raw > 1 ? 1 : raw;
      const ox = rx - s.dx * t, oz = rz - s.dz * t;
      const d2 = ox * ox + oz * oz;
      if (d2 > widest * widest) continue;
      const lat = ox * s.nx + oz * s.nz;
      // beside the pit complex the wall stands where the pit-side kerb would be
      const half = (lat < 0 && s.inPit ? this.halfWidth : this.halfWidth + this.kerbWidth) + margin;
      if (d2 < half * half) out.push({ y: s.ay + s.dy * t, clear: CLEAR_M });
      if (s.pitTo > s.pitFrom && lat < 0 && raw >= 0 && raw <= 1) {
        const o = -lat - this.halfWidth;
        if (o > s.pitFrom - margin && o < s.pitTo + margin) out.push({ y: s.ay + s.dy * t, clear: PIT_CLEAR_M });
      }
    }
    return out;
  }

  /** Does anything spanning heights lo..hi at (x, z) get in the way? (Zero-allocation hot path) */
  public blocks(x: number, z: number, lo: number, hi: number, margin = 0.2): boolean {
    const list = this.cells.get(Math.floor(x / CELL) * 100003 + Math.floor(z / CELL));
    if (!list) return false;
    const widest = this.halfWidth + PIT_CFG.laneOuterO + margin;
    const widest2 = widest * widest;
    for (let i = 0; i < list.length; i++) {
      const s = list[i];
      const rx = x - s.ax, rz = z - s.az;
      const raw = (rx * s.dx + rz * s.dz) / s.len2;
      const t = raw < 0 ? 0 : raw > 1 ? 1 : raw;
      const ox = rx - s.dx * t, oz = rz - s.dz * t;
      const d2 = ox * ox + oz * oz;
      if (d2 > widest2) continue;
      const sy = s.ay + s.dy * t;
      if (hi <= sy + FLUSH_M) continue;
      const lat = ox * s.nx + oz * s.nz;
      const half = (lat < 0 && s.inPit ? this.halfWidth : this.halfWidth + this.kerbWidth) + margin;
      if (d2 < half * half && lo < sy + CLEAR_M) return true;
      if (s.pitTo > s.pitFrom && lat < 0 && raw >= 0 && raw <= 1) {
        const o = -lat - this.halfWidth;
        if (o > s.pitFrom - margin && o < s.pitTo + margin && lo < sy + PIT_CLEAR_M) return true;
      }
    }
    return false;
  }

  /** As blocks(), but also true for ground-level strips that would fight with the road. (Zero-allocation hot path) */
  public covers(x: number, z: number, y: number): boolean {
    const list = this.cells.get(Math.floor(x / CELL) * 100003 + Math.floor(z / CELL));
    if (!list) return false;
    const margin = 0.6;
    const widest = this.halfWidth + PIT_CFG.laneOuterO + margin;
    const widest2 = widest * widest;
    for (let i = 0; i < list.length; i++) {
      const s = list[i];
      const rx = x - s.ax, rz = z - s.az;
      const raw = (rx * s.dx + rz * s.dz) / s.len2;
      const t = raw < 0 ? 0 : raw > 1 ? 1 : raw;
      const ox = rx - s.dx * t, oz = rz - s.dz * t;
      const d2 = ox * ox + oz * oz;
      if (d2 > widest2) continue;
      const sy = s.ay + s.dy * t;
      if (y <= sy - 0.5) continue;
      const lat = ox * s.nx + oz * s.nz;
      const half = (lat < 0 && s.inPit ? this.halfWidth : this.halfWidth + this.kerbWidth) + margin;
      const onMain = d2 < half * half;
      const onPit =
        s.pitTo > s.pitFrom && lat < 0 && raw >= 0 && raw <= 1 &&
        -lat - this.halfWidth > s.pitFrom - margin && -lat - this.halfWidth < s.pitTo + margin;
      if (!onMain && !onPit) continue;
      if (Math.abs(y - sy) > 0.3) return true;
      // Check tight (-0.05) match at same height without allocating
      const tightM = -0.05;
      const tWidest = this.halfWidth + PIT_CFG.laneOuterO + tightM;
      const tWidest2 = tWidest * tWidest;
      for (let j = 0; j < list.length; j++) {
        const s2 = list[j];
        const rx2 = x - s2.ax, rz2 = z - s2.az;
        const raw2 = (rx2 * s2.dx + rz2 * s2.dz) / s2.len2;
        const t2 = raw2 < 0 ? 0 : raw2 > 1 ? 1 : raw2;
        const ox2 = rx2 - s2.dx * t2, oz2 = rz2 - s2.dz * t2;
        const d2_2 = ox2 * ox2 + oz2 * oz2;
        if (d2_2 > tWidest2) continue;
        const sy2 = s2.ay + s2.dy * t2;
        if (Math.abs(sy2 - sy) >= 0.05) continue;
        const lat2 = ox2 * s2.nx + oz2 * s2.nz;
        const half2 = (lat2 < 0 && s2.inPit ? this.halfWidth : this.halfWidth + this.kerbWidth) + tightM;
        if (d2_2 < half2 * half2) return true;
        if (s2.pitTo > s2.pitFrom && lat2 < 0 && raw2 >= 0 && raw2 <= 1) {
          const o2 = -lat2 - this.halfWidth;
          if (o2 > s2.pitFrom - tightM && o2 < s2.pitTo + tightM) return true;
        }
      }
    }
    return false;
  }

  private readonly box = new THREE.Box3();
  private readonly v = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  private readonly p = new THREE.Vector3();

  /** Exact test of a mesh under `world`: its triangles are sampled, so thin poles count. */
  public meshBlocked(geometry: THREE.BufferGeometry, world: THREE.Matrix4, margin = 0.2): boolean {
    if (!geometry.boundingBox) geometry.computeBoundingBox();
    const box = this.box.copy(geometry.boundingBox!).applyMatrix4(world);
    if (!this.nearRoad(box)) return false;
    const pos = geometry.getAttribute("position");
    const idx = geometry.index;
    const count = idx ? idx.count : pos.count;
    const [a, b, c] = this.v;
    for (let t = 0; t < count; t += 3) {
      a.fromBufferAttribute(pos, idx ? idx.getX(t) : t).applyMatrix4(world);
      b.fromBufferAttribute(pos, idx ? idx.getX(t + 1) : t + 1).applyMatrix4(world);
      c.fromBufferAttribute(pos, idx ? idx.getX(t + 2) : t + 2).applyMatrix4(world);
      const size = Math.max(a.distanceTo(b), b.distanceTo(c), c.distanceTo(a));
      const steps = Math.min(48, Math.max(1, Math.ceil(size / 0.7)));
      for (let i = 0; i <= steps; i++)
        for (let j = 0; j <= steps - i; j++) {
          const p = this.p.copy(a).multiplyScalar(1 - (i + j) / steps).addScaledVector(b, i / steps).addScaledVector(c, j / steps);
          if (this.cellOnRoad(p.x, p.z) && this.blocks(p.x, p.z, p.y, p.y, margin)) return true;
        }
    }
    return false;
  }

  public objectBlocked(object: THREE.Object3D, margin = 0.2): boolean {
    object.updateMatrixWorld(true);
    let hit = false;
    object.traverse((o) => {
      if (!hit && o instanceof THREE.Mesh) hit = this.meshBlocked(o.geometry, o.matrixWorld, margin);
    });
    return hit;
  }

  private cellOnRoad(x: number, z: number): boolean {
    return this.onRoad.has(Math.floor(x / CELL) * 100003 + Math.floor(z / CELL));
  }

  private nearRoad(box: THREE.Box3): boolean {
    for (let x = Math.floor(box.min.x / CELL); x <= Math.floor(box.max.x / CELL); x++)
      for (let z = Math.floor(box.min.z / CELL); z <= Math.floor(box.max.z / CELL); z++)
        if (this.onRoad.has(x * 100003 + z)) return true;
    return false;
  }

  /** Last line of defence: drop any instance of an instanced prop that is in the way. */
  public sweep(root: THREE.Object3D, skip: RegExp, reject?: (box: THREE.Box3) => boolean): number {
    const m = new THREE.Matrix4(), world = new THREE.Matrix4(), color = new THREE.Color();
    const box = new THREE.Box3();
    let removed = 0;
    root.updateMatrixWorld(true);
    root.traverse((o) => {
      if (!(o instanceof THREE.InstancedMesh) || skip.test(o.name) || skip.test(o.parent?.name ?? "")) return;
      let kept = 0;
      if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
      for (let i = 0; i < o.count; i++) {
        o.getMatrixAt(i, m);
        world.multiplyMatrices(o.matrixWorld, m);
        if (this.meshBlocked(o.geometry, world) || reject?.(box.copy(o.geometry.boundingBox!).applyMatrix4(world))) continue;
        o.setMatrixAt(kept, m);
        if (o.instanceColor) { o.getColorAt(i, color); o.setColorAt(kept, color); }
        kept++;
      }
      removed += o.count - kept;
      o.count = kept;
      o.instanceMatrix.needsUpdate = true;
      if (o.instanceColor) o.instanceColor.needsUpdate = true;
      o.computeBoundingSphere();
    });
    return removed;
  }
}

type V = [number, number, number];
export interface Quad { p0Left: V; p0Right: V; p1Right: V; p1Left: V; color: number }

/** Cut a ribbon quad into cells and keep only the cells that pass, so one intrusion does not drop a whole strip. */
export function clipQuad<Q extends Quad>(
  q: Q, keep: (corners: V[]) => boolean, cellM = 1,
  /** Height change for a kept cell, to layer strips that overlap instead of cutting a hole. */
  lift?: (mid: V) => number
): Q[] {
  const l0 = q.p0Left, r0 = q.p0Right, r1 = q.p1Right, l1 = q.p1Left;
  const sA0 = Math.hypot(r0[0] - l0[0], r0[2] - l0[2]);
  const sA1 = Math.hypot(r1[0] - l1[0], r1[2] - l1[2]);
  const sB0 = Math.hypot(l1[0] - l0[0], l1[2] - l0[2]);
  const sB1 = Math.hypot(r1[0] - r0[0], r1[2] - r0[2]);
  const across = Math.max(1, Math.ceil((sA0 > sA1 ? sA0 : sA1) / cellM));
  const along = Math.max(1, Math.ceil((sB0 > sB1 ? sB0 : sB1) / cellM));
  const invA = 1 / across;
  const invB = 1 / along;

  const setPt = (out: V, u: number, v: number): void => {
    const ax = l0[0] + (r0[0] - l0[0]) * u;
    const ay = l0[1] + (r0[1] - l0[1]) * u;
    const az = l0[2] + (r0[2] - l0[2]) * u;
    const bx = l1[0] + (r1[0] - l1[0]) * u;
    const by = l1[1] + (r1[1] - l1[1]) * u;
    const bz = l1[2] + (r1[2] - l1[2]) * u;
    out[0] = ax + (bx - ax) * v;
    out[1] = ay + (by - ay) * v;
    out[2] = az + (bz - az) * v;
  };

  // Scratch 5-point buffer avoids allocating millions of temporary V tuples when nothing is dropped
  const c0: V = [0, 0, 0], c1: V = [0, 0, 0], c2: V = [0, 0, 0], c3: V = [0, 0, 0], mid: V = [0, 0, 0];
  const probe: V[] = [c0, c1, c2, c3, mid];
  let out: Q[] | null = null;
  let dropped = false;
  for (let i = 0; i < across; i++) {
    const u0 = i * invA, u1 = (i + 1) * invA;
    for (let j = 0; j < along; j++) {
      const v0 = j * invB, v1 = (j + 1) * invB;
      setPt(c0, u0, v0);
      setPt(c1, u1, v0);
      setPt(c2, u1, v1);
      setPt(c3, u0, v1);
      mid[0] = (c0[0] + c1[0] + c2[0] + c3[0]) * 0.25;
      mid[1] = (c0[1] + c1[1] + c2[1] + c3[1]) * 0.25;
      mid[2] = (c0[2] + c1[2] + c2[2] + c3[2]) * 0.25;
      if (!keep(probe)) {
        if (!dropped) {
          dropped = true;
          out = [];
          // Replay earlier kept cells only when at least one cell is actually dropped/lifted
          for (let pi = 0; pi <= i; pi++) {
            const pu0 = pi * invA, pu1 = (pi + 1) * invA;
            const pjMax = pi < i ? along : j;
            for (let pj = 0; pj < pjMax; pj++) {
              const pv0 = pj * invB, pv1 = (pj + 1) * invB;
              const p0L: V = [0, 0, 0], p0R: V = [0, 0, 0], p1R: V = [0, 0, 0], p1L: V = [0, 0, 0];
              setPt(p0L, pu0, pv0); setPt(p0R, pu1, pv0); setPt(p1R, pu1, pv1); setPt(p1L, pu0, pv1);
              out.push({ ...q, p0Left: p0L, p0Right: p0R, p1Right: p1R, p1Left: p1L });
            }
          }
        }
        continue;
      }
      const dy = lift ? lift(mid) : 0;
      if (dy && !dropped) {
        dropped = true;
        out = [];
        for (let pi = 0; pi <= i; pi++) {
          const pu0 = pi * invA, pu1 = (pi + 1) * invA;
          const pjMax = pi < i ? along : j;
          for (let pj = 0; pj < pjMax; pj++) {
            const pv0 = pj * invB, pv1 = (pj + 1) * invB;
            const p0L: V = [0, 0, 0], p0R: V = [0, 0, 0], p1R: V = [0, 0, 0], p1L: V = [0, 0, 0];
            setPt(p0L, pu0, pv0); setPt(p0R, pu1, pv0); setPt(p1R, pu1, pv1); setPt(p1L, pu0, pv1);
            out.push({ ...q, p0Left: p0L, p0Right: p0R, p1Right: p1R, p1Left: p1L });
          }
        }
      }
      if (out) {
        out.push({
          ...q,
          p0Left: [c0[0], c0[1] + dy, c0[2]],
          p0Right: [c1[0], c1[1] + dy, c1[2]],
          p1Right: [c2[0], c2[1] + dy, c2[2]],
          p1Left: [c3[0], c3[1] + dy, c3[2]],
        });
      }
    }
  }
  return out ?? [q];
}
