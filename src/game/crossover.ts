/**
 * Earthworks for a figure-of-eight crossing: abutment walls beside the lower road,
 * and solid embankments that carry the upper road down into the landscape.
 */
import * as THREE from "three";
import { MeshBuilder, type RibbonQuad } from "../engine3d";
import type { TrackPoint } from "./Track";

/** Metres of road either side of the crossing that the earthworks reach. */
const SPAN_M = 190;
/** Fall of the embankment side: 1 m down for every this many metres out. */
const BATTER = 1.8;

export interface Crossover {
  lower: TrackPoint;
  upper: TrackPoint;
  /** distance from the lower centreline to the abutment faces */
  face: number;
}

export function findCrossover(points: readonly TrackPoint[], barrierDist: number): Crossover | null {
  let best: { d: number; a: TrackPoint; b: TrackPoint } | null = null;
  for (let i = 0; i < points.length; i++) {
    for (let j = 0; j < points.length; j++) {
      const a = points[i], b = points[j];
      if (b.y - a.y < 4.5) continue;
      const d = (a.x - b.x) ** 2 + (a.z - b.z) ** 2;
      if (!best || d < best.d) best = { d, a, b };
    }
  }
  return best && best.d < 100 ? { lower: best.a, upper: best.b, face: barrierDist + 1.5 } : null;
}

const along = (a: TrackPoint, b: TrackPoint, totalLen: number): number => {
  const d = Math.abs(a.arcLen - b.arcLen);
  return Math.min(d, totalLen - d);
};

export class Earthworks {
  private readonly lower: TrackPoint[];
  private readonly upper: TrackPoint[];
  /** half width of the upper formation: road, run-off, parapet and a narrow shoulder */
  private readonly shoulder: number;

  constructor(
    points: readonly TrackPoint[],
    private readonly totalLen: number,
    public readonly at: Crossover,
    barrierDist: number,
    private readonly ground: (x: number, z: number) => number
  ) {
    this.lower = points.filter((p) => along(p, at.lower, totalLen) <= SPAN_M);
    this.upper = points.filter((p) => along(p, at.upper, totalLen) <= SPAN_M);
    this.shoulder = barrierDist + 2.2;
  }

  /** Whether a road sample belongs to either leg of the crossing. */
  public isUpper(p: TrackPoint): boolean {
    return along(p, this.at.upper, this.totalLen) <= SPAN_M - 6;
  }

  private nearest(list: TrackPoint[], x: number, z: number): { d: number; p: TrackPoint } {
    let d = Infinity, p = list[0];
    for (const q of list) {
      const e = (q.x - x) ** 2 + (q.z - z) ** 2;
      if (e < d) { d = e; p = q; }
    }
    return { d: Math.sqrt(d), p };
  }

  /** Distance to the lower road's centreline. */
  public lowerDistance(x: number, z: number): number {
    return this.nearest(this.lower, x, z).d;
  }

  /** Height of the fill at (x, z), or -Infinity where there is none. */
  public fillHeight(x: number, z: number): number {
    const { d, p } = this.nearest(this.upper, x, z);
    const rise = p.y - this.at.lower.y;
    if (rise < 0.4) return -Infinity;
    const h = p.y - 0.25 - Math.max(0, d - this.shoulder) / BATTER;
    return h > this.ground(x, z) ? h : -Infinity;
  }

  public build(grass: number): THREE.Group {
    const group = new THREE.Group();
    group.name = "embankment";
    const fill: RibbonQuad[] = [];
    const stone: RibbonQuad[] = [];
    const { face } = this.at;
    const base = this.at.lower.y - 0.6;
    const OUT_M = 130, STEP = 2.5;
    for (const side of [-1, 1]) {
      // rows follow the lower road, so the cut beside it has a clean straight edge
      const rows = this.lower.map((p) => {
        const row: { v: [number, number, number]; h: number }[] = [];
        for (let o = face; o <= face + OUT_M; o += STEP) {
          const x = p.x + p.nx * o * side, z = p.z + p.nz * o * side;
          // where another part of the lower leg comes closer than the face, leave it open
          const h = this.lowerDistance(x, z) < face - 0.4 ? -Infinity : this.fillHeight(x, z);
          row.push({ v: [x, Number.isFinite(h) ? h : Math.min(base, this.ground(x, z) - 0.4), z], h });
        }
        return row;
      });
      for (let i = 0; i + 1 < rows.length; i++) {
        const a = rows[i], b = rows[i + 1];
        for (let k = 0; k + 1 < a.length; k++) {
          if (![a[k], a[k + 1], b[k], b[k + 1]].some((c) => Number.isFinite(c.h))) continue;
          const q = [a[k].v, a[k + 1].v, b[k + 1].v, b[k].v] as const;
          fill.push(side === 1
            ? { p0Left: q[0], p0Right: q[1], p1Right: q[2], p1Left: q[3], color: grass }
            : { p0Left: q[1], p0Right: q[0], p1Right: q[3], p1Left: q[2], color: grass });
        }
        const [t0, t1] = [a[0], b[0]];
        if (!Number.isFinite(t0.h) && !Number.isFinite(t1.h)) continue;
        const top0 = Number.isFinite(t0.h) ? t0.h : base, top1 = Number.isFinite(t1.h) ? t1.h : base;
        const P = (c: { v: [number, number, number] }, y: number): [number, number, number] => [c.v[0], y, c.v[2]];
        const tone = i % 4 < 2 ? 0x8b929d : 0x818894;
        stone.push({ p0Left: P(t0, base), p0Right: P(t0, top0), p1Right: P(t1, top1), p1Left: P(t1, base), color: tone });
        // coping stone along the head of the wall
        stone.push({ p0Left: P(t0, top0), p0Right: P(t0, top0 + 0.25), p1Right: P(t1, top1 + 0.25), p1Left: P(t1, top1), color: 0xc7ccd4 });
      }
      // buttresses carrying the deck
      for (let i = 0; i < this.lower.length; i += 4) {
        const p = this.lower[i];
        const x = p.x + p.nx * (face - 0.25) * side, z = p.z + p.nz * (face - 0.25) * side;
        const u = this.nearest(this.upper, x, z);
        if (u.d > this.shoulder || u.p.y - p.y < 4.5) continue;
        const h = u.p.y - 1.2 - base;
        const post = MeshBuilder.createBox(1.6, h, 0.55,
          new THREE.MeshStandardMaterial({ color: 0x9aa1ac, roughness: 0.85 }), [x, base + h / 2, z]);
        post.rotation.y = Math.atan2(-p.tz, p.tx);
        post.name = "abutment_support";
        group.add(post);
      }
    }
    for (const [quads, name] of [[fill, "embankment_fill"], [stone, "abutment"]] as const) {
      if (!quads.length) continue;
      const mesh = MeshBuilder.createRibbonMesh(quads, 0.92);
      (mesh.material as THREE.MeshStandardMaterial).side = THREE.DoubleSide;
      mesh.name = name;
      group.add(mesh);
    }
    return group;
  }
}
