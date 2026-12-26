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

  /** Does anything spanning heights lo..hi at (x, z) get in the way? */
  public blocks(x: number, z: number, lo: number, hi: number, margin = 0.2): boolean {
    return this.surfacesAt(x, z, margin).some((s) => hi > s.y + FLUSH_M && lo < s.y + s.clear);
  }

  /** As blocks(), but also true for ground-level strips that would fight with the road. */
  public covers(x: number, z: number, y: number): boolean {
    // its own road shares its height and edge; a road at another height gets a margin, so no lip overhangs it
    let tight: RoadSurface[] | null = null;
    return this.surfacesAt(x, z, 0.6).some((s) => y > s.y - 0.5 && // ground above any road hides it, however high
      (Math.abs(y - s.y) > 0.3 || (tight ??= this.surfacesAt(x, z, -0.05)).some((t) => Math.abs(t.y - s.y) < 0.05)));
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
  const span = (a: V, b: V) => Math.hypot(b[0] - a[0], b[2] - a[2]);
  const across = Math.max(1, Math.ceil(Math.max(span(q.p0Left, q.p0Right), span(q.p1Left, q.p1Right)) / cellM));
  const along = Math.max(1, Math.ceil(Math.max(span(q.p0Left, q.p1Left), span(q.p0Right, q.p1Right)) / cellM));
  const mix = (a: V, b: V, t: number): V => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
  const at = (u: number, v: number): V => mix(mix(q.p0Left, q.p0Right, u), mix(q.p1Left, q.p1Right, u), v);
  const out: Q[] = [];
  let dropped = false;
  for (let i = 0; i < across; i++)
    for (let j = 0; j < along; j++) {
      const cell = { ...q, p0Left: at(i / across, j / along), p0Right: at((i + 1) / across, j / along),
        p1Right: at((i + 1) / across, (j + 1) / along), p1Left: at(i / across, (j + 1) / along) };
      const c = [cell.p0Left, cell.p0Right, cell.p1Right, cell.p1Left];
      const mid = mix(mix(c[0], c[2], 0.5), mix(c[1], c[3], 0.5), 0.5);
      if (!keep([...c, mid])) { dropped = true; continue; }
      const dy = lift?.(mid) ?? 0;
      if (dy) {
        dropped = true; // the pieces are needed, not the whole quad
        for (const corner of c) corner[1] += dy;
      }
      out.push(cell);
    }
  return dropped ? out : [q];
}
