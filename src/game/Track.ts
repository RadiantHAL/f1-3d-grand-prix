import * as THREE from "three";
import { MaterialLibrary, MeshBuilder, type RibbonQuad } from "../engine3d";
import { cloneBlenderAsset } from "./BlenderAssets";
import { CAR_CATALOG } from "./CarCatalog";
import { buildTrackside, racingLineFor, findCorners } from "./trackside";
import { TRACK_PRESETS, type TrackSpec } from "./TrackPresets";
import { Banking, bankPoints } from "./banking";
import { buildLandmarks } from "./landmarks";
import { pitLayout, PitLane, PIT_CFG } from "./PitLane";
import { clipQuad, RoadSpace } from "./roadClearance";
import { Earthworks, findCrossover } from "./crossover";

export type Surface = "Asphalt" | "Kerb" | "Gravel" | "OffTrack" | "Barrier";

export interface TrackPoint {
  x: number;
  z: number;
  y: number;
  slope: number;
  tx: number;
  tz: number;
  nx: number;
  nz: number;
  arcLen: number;
  progress: number;
  curvature: number;
  /** Cross slope: rise per metre towards +n. Absent on flat road. */
  bank?: number;
}

export interface SegmentProjection {
  dist: number;
  arcLen: number;
  progress: number;
  tx: number;
  tz: number;
  nx: number;
  nz: number;
  closestX: number;
  closestZ: number;
}

export interface TrackQuery {
  dist: number;
  progress: number;
  closestX: number;
  closestZ: number;
  nx: number;
  nz: number;
  y: number;
  slope: number;
  /** Cross slope at this point: rise per metre towards (nx, nz). */
  bank: number;
  surface: Surface;
  isDrsZone: boolean;
  inPitLane: boolean;
}

const PIT_FLAT_MARGIN_M = 20;
/** Terrain grid spacing around the circuit, and out towards the horizon. */
/** Finest terrain cell; long circuits use larger ones to keep the grid near TERRAIN_NEAR_VERTS. */
const TERRAIN_CELL_M = 9;
const TERRAIN_NEAR_VERTS = 14000;
const TERRAIN_FAR_CELL_M = 40;

/** Grid lines: fine between lo and hi, coarse for `margin` metres beyond. */
function terrainAxis(lo: number, hi: number, margin: number, cell: number): number[] {
  const out: number[] = [];
  const add = (from: number, to: number, cell: number): void => {
    const n = Math.max(1, Math.ceil((to - from) / cell));
    for (let i = 0; i < n; i++) out.push(from + ((to - from) * i) / n);
  };
  add(lo - margin, lo - 50, TERRAIN_FAR_CELL_M);
  add(lo - 50, hi + 50, cell);
  add(hi + 50, hi + margin, TERRAIN_FAR_CELL_M);
  out.push(hi + margin);
  return out;
}

function sampleElevation(progress: number, totalLen: number, profile?: [number, number][], exitM?: number): number {
  if (!profile || profile.length < 2) return 0;
  const p = ((progress % 1) + 1) % 1;
  // The pit complex is flat so boxes and garages stay flush; ease into it to avoid a step.
  const u = p >= 0.5 ? p - 1 : p;
  const { entryStartU, exitEndU } = pitLayout(totalLen, exitM);
  const outsideM = Math.max(entryStartU - u, u - exitEndU) * totalLen - PIT_FLAT_MARGIN_M;
  if (outsideM <= 0) return 0;
  const ease = Math.min(outsideM / 90, 1);
  const flat = ease * ease * (3 - 2 * ease);
  for (let i = 0; i < profile.length - 1; i++) {
    const [p0, h0] = profile[i];
    const [p1, h1] = profile[i + 1];
    if (p >= p0 && p <= p1) {
      const span = Math.max(p1 - p0, 1e-6);
      const t = (p - p0) / span;
      const smooth = 0.5 - 0.5 * Math.cos(t * Math.PI);
      return (h0 + (h1 - h0) * smooth) * flat;
    }
  }
  return 0;
}

function catmullRom(
  p0: [number, number],
  p1: [number, number],
  p2: [number, number],
  p3: [number, number],
  t: number
): [number, number] {
  const t2 = t * t;
  const t3 = t2 * t;
  const x =
    0.5 *
    (2 * p1[0] +
      (-p0[0] + p2[0]) * t +
      (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 +
      (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3);
  const z =
    0.5 *
    (2 * p1[1] +
      (-p0[1] + p2[1]) * t +
      (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 +
      (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3);
  return [x, z];
}

export const GRID_SLOTS = 22;

/** Grid slot: two staggered columns behind the start line, spaced in metres. */
export function gridSlotPosition(slot: number, totalLen: number): { progress: number; lateral: number } {
  const row = Math.floor(slot / 2);
  const col = slot % 2;
  const backM = 30 + row * 20 + col * 9;
  return { progress: (((1 - backM / totalLen) % 1) + 1) % 1, lateral: col === 0 ? -4.2 : 4.2 };
}

/**
 * Where the lap folds back so close that two stretches of road overlap, both must
 * sit at one height or one surface pokes through the other. Those stretches are
 * grouped and levelled, and the change is eased out along the lap either side.
 * Only heights move: the centreline, width and lap length are untouched.
 */
function joinOverlappingRoads(points: TrackPoint[], totalLen: number, spec: TrackSpec): void {
  const n = points.length;
  const reach = 2 * (spec.halfWidth + spec.kerbWidth) + 1;
  const layout = pitLayout(totalLen, spec.pitExitM);
  const pinned = (p: number) => p >= 1 + layout.entryStartU || p <= layout.exitEndU;
  const parent = points.map((_, i) => i);
  const find = (i: number): number => {
    while (parent[i] !== i) i = parent[i] = parent[parent[i]];
    return i;
  };
  const joined = new Array<boolean>(n).fill(false);
  for (let i = 0; i < n; i++) {
    const a = points[i];
    for (let j = i + 1; j < n; j++) {
      const b = points[j];
      // squared first: this runs for every pair of samples, and Math.hypot is slow
      const d2 = (a.x - b.x) * (a.x - b.x) + (a.z - b.z) * (a.z - b.z);
      if (d2 >= reach * reach) continue;
      const d = Math.sqrt(d2);
      const gap = Math.abs(a.arcLen - b.arcLen);
      // neighbours along the road are not a fold; an overpass stays an overpass
      if (Math.min(gap, totalLen - gap) < d * 1.2 + 8) continue;
      if (spec.hasOverpass && Math.abs(a.y - b.y) > 4.5) continue;
      parent[find(i)] = find(j);
      joined[i] = joined[j] = true;
    }
  }
  const sum = new Map<number, { y: number; n: number; pin?: number }>();
  for (let i = 0; i < n; i++) {
    if (!joined[i]) continue;
    const root = find(i);
    const g = sum.get(root) ?? { y: 0, n: 0 };
    g.y += points[i].y;
    g.n++;
    if (pinned(points[i].progress)) g.pin = points[i].y;
    sum.set(root, g);
  }
  if (!sum.size) return;
  const delta = points.map((p, i) => {
    if (!joined[i]) return pinned(p.progress) ? 0 : NaN;
    const g = sum.get(find(i))!;
    return (g.pin ?? g.y / g.n) - p.y;
  });
  const EASE_M = 140;
  const fixed = delta.map((d) => !Number.isNaN(d));
  const nearest = (i: number, step: number): { d: number; w: number } => {
    for (let k = 1; k < n; k++) {
      const j = (i + step * k + n * 2) % n;
      const along = Math.abs(points[j].arcLen - points[i].arcLen);
      const m = Math.min(along, totalLen - along);
      if (m > EASE_M) break;
      if (fixed[j]) {
        const t = 1 - m / EASE_M;
        return { d: delta[j], w: t * t * (3 - 2 * t) };
      }
    }
    return { d: 0, w: 0 };
  };
  const eased = delta.map((d, i) => {
    if (fixed[i]) return d;
    const a = nearest(i, -1), b = nearest(i, 1);
    // each side fades with distance; between two close groups it blends from one to the other
    const wa = a.w / Math.max(1e-6, 1 - a.w), wb = b.w / Math.max(1e-6, 1 - b.w);
    return (a.d * wa + b.d * wb) / (1 + wa + wb);
  });
  for (let i = 0; i < n; i++) points[i].y += eased[i];
}

export class Track {
  public readonly spec: TrackSpec;
  public readonly points: TrackPoint[] = [];
  public readonly totalLen: number;
  public readonly halfWidth: number;
  public readonly kerbWidth: number;
  public readonly barrierDist: number;
  public readonly minX: number;
  public readonly maxX: number;
  public readonly minZ: number;
  public readonly maxZ: number;
  /** Pit entry road, pit lane, pit wall and exit road (geometry + queries). */
  public readonly pit: PitLane;
  private readonly banking?: Banking;

  /** Unbanked ground level at a sample: a banked stretch's centre line stands above it. */
  private baseY(p: TrackPoint): number {
    return p.y - Math.abs(p.bank ?? 0) * (this.halfWidth + this.kerbWidth);
  }

  /** Cross slope (rise per metre towards +n) at a lap fraction. */
  public bankAt(progress: number): number {
    return this.banking ? this.pointAtProgress(progress).bank ?? 0 : 0;
  }

  /** Height the finished scene has been tilted by at (x, z). */
  public tiltAt(x: number, z: number): number {
    return this.banking?.offsetAt(x, z) ?? 0;
  }

  /** Height the banking adds `lat` metres towards +n from the centre line. */
  public bankLift(progress: number, lat: number): number {
    return this.banking?.lift(this.bankAt(progress), lat) ?? 0;
  }

  constructor(spec: TrackSpec = TRACK_PRESETS[0]) {
    this.spec = spec;
    this.halfWidth = spec.halfWidth;
    this.kerbWidth = spec.kerbWidth;
    this.barrierDist = spec.barrierDist;

    const TRACK_WORLD_SCALE = 1.9;
    const controlPoints: [number, number][] = spec.controlPoints.map(([x, z]) => [
      x * TRACK_WORLD_SCALE,
      z * TRACK_WORLD_SCALE,
    ]);
    const nCtrl = controlPoints.length;
    // Hand-drawn layouts have a few far-apart points; surveyed ones have hundreds. Aim for ~3 m segments.
    const spacing =
      controlPoints.reduce((sum, [x, z], i) => {
        const [bx, bz] = controlPoints[(i + 1) % nCtrl];
        return sum + Math.hypot(bx - x, bz - z);
      }, 0) / nCtrl;
    const subSteps = nCtrl > 60 ? Math.max(2, Math.ceil(spacing / 3)) : 64;
    const raw: [number, number][] = [];

    for (let i = 0; i < nCtrl; i++) {
      const p0 = controlPoints[(i + nCtrl - 1) % nCtrl];
      const p1 = controlPoints[i];
      const p2 = controlPoints[(i + 1) % nCtrl];
      const p3 = controlPoints[(i + 2) % nCtrl];
      for (let s = 0; s < subSteps; s++) {
        raw.push(catmullRom(p0, p1, p2, p3, s / subSteps));
      }
    }

    const n = raw.length;
    const arcLens = new Array<number>(n).fill(0);
    let totalLen = 0;
    for (let i = 0; i < n; i++) {
      const next = (i + 1) % n;
      const dx = raw[next][0] - raw[i][0];
      const dz = raw[next][1] - raw[i][1];
      totalLen += Math.hypot(dx, dz);
      if (next !== 0) {
        arcLens[next] = totalLen;
      }
    }
    this.totalLen = totalLen;

    let minX = Infinity;
    let maxX = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;

    for (let i = 0; i < n; i++) {
      const prev = raw[(i + n - 1) % n];
      const curr = raw[i];
      const next = raw[(i + 1) % n];

      const dx = next[0] - prev[0];
      const dz = next[1] - prev[1];
      const len = Math.max(Math.hypot(dx, dz), 1e-6);
      const tx = dx / len;
      const tz = dz / len;
      const nx = -tz;
      const nz = tx;

      const v1x = curr[0] - prev[0];
      const v1z = curr[1] - prev[1];
      const v2x = next[0] - curr[0];
      const v2z = next[1] - curr[1];
      const l1 = Math.max(Math.hypot(v1x, v1z), 1e-6);
      const l2 = Math.max(Math.hypot(v2x, v2z), 1e-6);
      const cross = (v1x * v2z - v1z * v2x) / (l1 * l2);

      minX = Math.min(minX, curr[0]);
      maxX = Math.max(maxX, curr[0]);
      minZ = Math.min(minZ, curr[1]);
      maxZ = Math.max(maxZ, curr[1]);

      this.points.push({
        x: curr[0],
        z: curr[1],
        y: sampleElevation(arcLens[i] / totalLen, totalLen, spec.elevationProfile, spec.pitExitM),
        slope: 0,
        tx,
        tz,
        nx,
        nz,
        arcLen: arcLens[i],
        progress: arcLens[i] / totalLen,
        curvature: cross,
      });
    }

    // Gentle wrap-around elevation smoothing so steep crests (e.g. Eau Rouge) never break wheel contact
    for (let pass = 0; pass < 16; pass++) {
      const nextY = new Array<number>(n);
      for (let i = 0; i < n; i++) {
        const yPrev = this.points[(i + n - 1) % n].y;
        const yCurr = this.points[i].y;
        const yNext = this.points[(i + 1) % n].y;
        nextY[i] = yCurr * 0.5 + (yPrev + yNext) * 0.25;
      }
      for (let i = 0; i < n; i++) {
        this.points[i].y = nextY[i];
      }
    }

    if (TRACK_PRESETS.some((t) => t.id === spec.id)) joinOverlappingRoads(this.points, totalLen, spec);

    if (spec.banking) {
      const halfRoad = this.halfWidth + this.kerbWidth;
      bankPoints(this.points, totalLen, halfRoad, spec.banking);
      // the verge apron behind the wall is 4 m wide; the bank beyond it takes up the rise
      this.banking = new Banking(this.points, halfRoad, this.barrierDist + 4.85, this.barrierDist + 8.5);
    }

    // Compute longitudinal slope (dy / ds) for realistic uphill/downhill car pitch & gravity
    for (let i = 0; i < this.points.length; i++) {
      const pPrev = this.points[(i + n - 1) % n];
      const pNext = this.points[(i + 1) % n];
      const ds = Math.max(Math.hypot(pNext.x - pPrev.x, pNext.z - pPrev.z), 1e-4);
      const sl = (pNext.y - pPrev.y) / ds;
      this.points[i].slope = Math.max(-0.22, Math.min(0.22, sl));
    }

    this.minX = minX;
    this.maxX = maxX;
    this.minZ = minZ;
    this.maxZ = maxZ;
    this.pit = new PitLane(this);
  }

  /** A distance along the lap as a fraction of it, so spacings keep their size on long circuits. */
  public lapFraction(metres: number): number {
    return metres / this.totalLen;
  }

  public isDrsProgress(progress: number): boolean {
    return this.spec.drsZones.some(
      ([start, end]) => progress >= start && progress <= end
    );
  }

  public getTeamSlotIndex(teamId: string): number {
    const idx = CAR_CATALOG.findIndex((c) => c.id === teamId);
    return idx >= 0 ? idx : 0;
  }

  private pitBoxProgress(teamIndex: number): number {
    const boxes = this.pit.boxProgress;
    return boxes[((teamIndex % boxes.length) + boxes.length) % boxes.length];
  }

  public getPitBoxPose(teamIndex = 0): { x: number; z: number; yaw: number; progress: number } {
    const prog = this.pitBoxProgress(teamIndex);
    const pt = this.pointAtProgress(prog);
    const pitOffset = -(this.halfWidth + PIT_CFG.boxCenterO);
    return {
      x: pt.x + pt.nx * pitOffset,
      z: pt.z + pt.nz * pitOffset,
      yaw: Math.atan2(-pt.tz, pt.tx),
      progress: prog,
    };
  }

  public isInPitBox(x: number, z: number, teamIndex?: number): boolean {
    const q = this.query(x, z);
    if (!q.inPitLane) return false;
    if (teamIndex !== undefined) {
      const pose = this.getPitBoxPose(teamIndex);
      return Math.hypot(x - pose.x, z - pose.z) < 4.2;
    }
    const pitOffset = -(this.halfWidth + PIT_CFG.boxCenterO);
    for (const p of this.pit.boxProgress) {
      const pt = this.pointAtProgress(p);
      const bx = pt.x + pt.nx * pitOffset;
      const bz = pt.z + pt.nz * pitOffset;
      if (Math.hypot(x - bx, z - bz) < 4.2) {
        return true;
      }
    }
    return false;
  }

  public getGaragePose(teamIndex = 0): { x: number; z: number; yaw: number } {
    const prog = this.pitBoxProgress(teamIndex);
    const pt = this.pointAtProgress(prog);
    const garageOffset = -(this.halfWidth + PIT_CFG.laneOuterO + 1.8);
    // Face outward toward the pit lane (+nx, +nz)
    const outYaw = Math.atan2(-pt.nz, pt.nx);
    return {
      x: pt.x + pt.nx * garageOffset,
      z: pt.z + pt.nz * garageOffset,
      yaw: outYaw,
    };
  }

  public pointAtProgress(progress: number): TrackPoint {
    const p = ((progress % 1) + 1) % 1;
    const targetArc = p * this.totalLen;
    const n = this.points.length;

    let lo = 0;
    let hi = n - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (this.points[mid].arcLen <= targetArc) {
        lo = mid;
      } else {
        hi = mid - 1;
      }
    }

    const a = this.points[lo];
    const nextIdx = (lo + 1) % n;
    const b = this.points[nextIdx];
    const bArc = nextIdx === 0 ? this.totalLen : b.arcLen;
    const span = Math.max(bArc - a.arcLen, 1e-6);
    const t = Math.min(Math.max((targetArc - a.arcLen) / span, 0), 1);

    const txRaw = a.tx + (b.tx - a.tx) * t;
    const tzRaw = a.tz + (b.tz - a.tz) * t;
    const tLen = Math.max(Math.hypot(txRaw, tzRaw), 1e-6);
    const tx = txRaw / tLen;
    const tz = tzRaw / tLen;

    return {
      x: a.x + (b.x - a.x) * t,
      z: a.z + (b.z - a.z) * t,
      y: a.y + (b.y - a.y) * t,
      slope: a.slope + (b.slope - a.slope) * t,
      bank: (a.bank ?? 0) + ((b.bank ?? 0) - (a.bank ?? 0)) * t,
      tx,
      tz,
      nx: -tz,
      nz: tx,
      arcLen: targetArc,
      progress: p,
      curvature: a.curvature + (b.curvature - a.curvature) * t,
    };
  }

  public projectNear(centerIdx: number, x: number, z: number): SegmentProjection {
    const n = this.points.length;
    const offsets = [n - 2, n - 1, 0, 1];
    let bestD2 = Infinity;
    let best: SegmentProjection = {
      dist: 0,
      arcLen: 0,
      progress: 0,
      tx: 1,
      tz: 0,
      nx: 0,
      nz: 1,
      closestX: 0,
      closestZ: 0,
    };

    for (const off of offsets) {
      const i = (centerIdx + off) % n;
      const j = (i + 1) % n;
      const a = this.points[i];
      const b = this.points[j];

      const abx = b.x - a.x;
      const abz = b.z - a.z;
      const ab2 = abx * abx + abz * abz;
      const t =
        ab2 > 1e-12
          ? Math.min(Math.max(((x - a.x) * abx + (z - a.z) * abz) / ab2, 0), 1)
          : 0;

      const cx = a.x + abx * t;
      const cz = a.z + abz * t;
      const dx = x - cx;
      const dz = z - cz;
      const d2 = dx * dx + dz * dz;

      if (d2 < bestD2) {
        bestD2 = d2;
        const segLen = Math.max(Math.sqrt(ab2), 1e-6);
        const tx = abx / segLen;
        const tz = abz / segLen;
        const nx = -tz;
        const nz = tx;
        const arcLen = (((a.arcLen + t * segLen) % this.totalLen) + this.totalLen) % this.totalLen;
        const progress = arcLen / this.totalLen;

        best = {
          dist: Math.sqrt(d2),
          arcLen,
          progress,
          tx,
          tz,
          nx,
          nz,
          closestX: cx,
          closestZ: cz,
        };
      }
    }

    return best;
  }

  /**
   * Nearest point of the lap. Where the lap crosses itself, pass the caller's
   * current height as `nearY` so it stays on its own deck.
   */
  public query(x: number, z: number, nearY?: number): TrackQuery {
    let bestIdx = 0;
    let bestD2 = Infinity;

    for (let i = 0; i < this.points.length; i++) {
      const pt = this.points[i];
      const dx = x - pt.x;
      const dz = z - pt.z;
      let d2 = dx * dx + dz * dz;
      if (this.spec.hasOverpass && nearY !== undefined && Math.abs(pt.y - nearY) > 4) d2 += 900;
      if (d2 < bestD2) {
        bestD2 = d2;
        bestIdx = i;
      }
    }

    const proj = this.projectNear(bestIdx, x, z);
    const signedDist = (x - proj.closestX) * proj.nx + (z - proj.closestZ) * proj.nz;
    const pitO = signedDist < 0 ? -signedDist - this.halfWidth : -Infinity;
    const pz = this.pit.classify(proj.progress, pitO);
    const inPitLane = pz.kind === "lane" && pz.limiter;

    let surface: Surface = "Barrier";
    const gravelOuter = Math.min(this.halfWidth + this.kerbWidth + 5.8, this.barrierDist - 0.5);
    if (pz.kind === "wall") {
      surface = "Barrier";
    } else if (pz.kind === "lane" || pz.kind === "gore" || pz.kind === "apron" || proj.dist <= this.halfWidth - 0.8) {
      surface = "Asphalt";
    } else if (pz.kind === "void") {
      surface = proj.dist <= this.barrierDist ? "OffTrack" : "Barrier";
    } else if (proj.dist <= this.halfWidth + this.kerbWidth) {
      surface = "Kerb";
    } else if (proj.dist <= gravelOuter) {
      surface = "Gravel";
    } else if (proj.dist <= this.barrierDist) {
      surface = "OffTrack";
    }

    const ptAt = this.pointAtProgress(proj.progress);
    // the same field that tilted the mesh, so the car sits on what is drawn
    const lift = this.banking?.offsetAt(x, z) ?? 0;
    const surfaceY =
      surface === "Kerb"
        ? ptAt.y + lift + 0.03
        : surface === "Gravel"
          ? ptAt.y + lift + 0.015
          : surface === "Asphalt"
            ? ptAt.y + lift + 0.02
            : ptAt.bank && proj.dist <= this.barrierDist
              ? ptAt.y + lift
              : this.terrainHeightAt(x, z).y;
    return {
      dist: proj.dist,
      progress: proj.progress,
      closestX: proj.closestX,
      closestZ: proj.closestZ,
      nx: proj.nx,
      nz: proj.nz,
      y: surfaceY,
      slope: ptAt.slope,
      bank: ptAt.bank ?? 0,
      surface,
      isDrsZone: this.isDrsProgress(proj.progress),
      inPitLane,
    };
  }

  public getTerrainHeight(x: number, z: number): number {
    return this.terrainHeightAt(x, z).y;
  }

  private coarseSamples?: Float64Array;
  private coarseGrid?: Map<number, number[]>;
  private coarseCellSize = 0;
  private terrainHeightAt(x: number, z: number): { y: number; dist: number } {
    // a flat array of every fourth sample: this runs for each terrain vertex
    const s = (this.coarseSamples ??= Float64Array.from(
      this.points.filter((_, i) => i % 4 === 0).flatMap((p) => [p.x, p.z, this.baseY(p)])));
    if (!this.coarseGrid) {
      const cs = Math.max(80, Math.min(200, Math.max(this.maxX - this.minX, this.maxZ - this.minZ) / 14));
      this.coarseCellSize = cs;
      const g = new Map<number, number[]>();
      for (let i = 0; i < s.length; i += 3) {
        const k = Math.floor(s[i] / cs) * 100003 + Math.floor(s[i + 1] / cs);
        let b = g.get(k);
        if (!b) g.set(k, (b = []));
        b.push(i);
      }
      this.coarseGrid = g;
    }
    const cs = this.coarseCellSize;
    const gx = Math.floor(x / cs);
    const gz = Math.floor(z / cs);
    let bestD2 = Infinity;
    let bestY = 0;
    // Check nearest ring first, expanding only until a bucket is hit (guarantees exact nearest match within +1 ring)
    for (let r = 0; r <= 6; r++) {
      let foundRing = false;
      for (let dx = -r; dx <= r; dx++) {
        for (let dz = -r; dz <= r; dz++) {
          if (r > 0 && Math.abs(dx) !== r && Math.abs(dz) !== r) continue;
          const b = this.coarseGrid.get((gx + dx) * 100003 + (gz + dz));
          if (!b) continue;
          foundRing = true;
          for (let j = 0; j < b.length; j++) {
            const idx = b[j];
            const d2 = (x - s[idx]) * (x - s[idx]) + (z - s[idx + 1]) * (z - s[idx + 1]);
            if (d2 < bestD2) {
              bestD2 = d2;
              bestY = s[idx + 2];
            }
          }
        }
      }
      // Once we have a hit, check one extra ring so diagonal cell boundaries never miss a closer point
      if (bestD2 < (r * cs) * (r * cs) && foundRing) break;
    }
    if (bestD2 === Infinity) {
      for (let i = 0; i < s.length; i += 3) {
        const d2 = (x - s[i]) * (x - s[i]) + (z - s[i + 1]) * (z - s[i + 1]);
        if (d2 < bestD2) {
          bestD2 = d2;
          bestY = s[i + 2];
        }
      }
    }
    const dist = Math.sqrt(bestD2);
    if (this.spec.scenery === "coastal_harbor" && this.isCalendarCircuit() && z > this.seaEdgeZ()) return { y: -6, dist };
    const pad = this.barrierDist + 7.0;
    if (dist <= pad) {
      return { y: bestY - 0.14, dist };
    }
    const amp = this.spec.terrainAmplitude ?? 16;
    const blend = Math.min(1, (dist - pad) / 105);
    const smooth = blend * blend * (3 - 2 * blend);
    const ridge =
      Math.sin(x * 0.0065) * Math.cos(z * 0.0058) * 0.55 +
      Math.sin((x + z) * 0.011) * 0.28 +
      Math.cos((x - z) * 0.017) * 0.17;
    const outerLift = Math.max(0, (dist - 140) * 0.065);
    return { y: bestY - 0.14 + smooth * (ridge * amp + outerLift), dist };
  }

  /**
   * Height of a terrain mesh vertex. Near any part of the road it sits below the
   * lowest road within reach, where reach covers the corridor plus one grid cell,
   * so no triangle spanning the corridor can rise through it.
   */
  private reachGrid?: Map<number, number[]>;
  private reachCellSize = 0;

  private terrainMeshHeight(x: number, z: number): number {
    const reach = Math.max(this.barrierDist, this.halfWidth + PIT_CFG.garageCenterO) + 3 + this.terrainCell() * Math.SQRT2;
    const reach2 = reach * reach;
    if (!this.reachGrid || this.reachCellSize !== reach) {
      this.reachCellSize = reach;
      const grid = new Map<number, number[]>();
      const pts = this.points;
      for (let i = 0; i < pts.length; i += 2) {
        const p = pts[i];
        const by = this.baseY(p);
        const cx = Math.floor(p.x / reach);
        const cz = Math.floor(p.z / reach);
        const k = cx * 100003 + cz;
        let bucket = grid.get(k);
        if (!bucket) grid.set(k, (bucket = []));
        bucket.push(p.x, p.z, by);
      }
      this.reachGrid = grid;
    }
    const open = this.terrainHeightAt(x, z).y;
    const cx = Math.floor(x / reach);
    const cz = Math.floor(z / reach);
    let minY = Infinity;
    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        const bucket = this.reachGrid.get((cx + dx) * 100003 + (cz + dz));
        if (!bucket) continue;
        for (let i = 0; i < bucket.length; i += 3) {
          const ddx = x - bucket[i];
          const ddz = z - bucket[i + 1];
          if (ddx * ddx + ddz * ddz <= reach2 && bucket[i + 2] < minY) {
            minY = bucket[i + 2];
          }
        }
      }
    }
    return minY < Infinity ? Math.min(open, minY - 0.3) : open;
  }

  private lineFn?: (metres: number) => number;
  /** Lateral offset (metres) of the racing line at a lap fraction. */
  public racingLineAt(progress: number): number {
    this.lineFn ??= racingLineFor(this);
    return this.lineFn(progress * this.totalLen);
  }

  private wetOffLine?: THREE.MeshStandardMaterial;
  private wetOnLine?: THREE.MeshStandardMaterial;
  private wetMeshes: THREE.Mesh[] = [];
  private puddles: { mesh: THREE.Mesh; x: number; z: number; max: number; at: number }[] = [];

  /** Sheen over the road (heavier off the racing line) plus puddles; all hidden until it rains. */
  private buildWeatherSurface(): THREE.Group {
    const group = new THREE.Group();
    group.name = "weather_surface";
    this.wetMeshes = [];
    const half = this.halfWidth - 0.8;
    const sheet = () => new THREE.MeshStandardMaterial({
      color: 0x54749c, roughness: 0.12, metalness: 0.45, transparent: true, opacity: 0, depthWrite: false,
      polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    });
    this.wetOffLine = sheet();
    this.wetOnLine = sheet();
    const off: RibbonQuad[] = [];
    const on: RibbonQuad[] = [];
    const n = this.points.length;
    const edges = (p: TrackPoint) => {
      const c = Math.max(-half + 2.6, Math.min(half - 2.6, this.racingLineAt(p.progress)));
      return [-half, c - 2.6, c + 2.6, half];
    };
    const at = (p: TrackPoint, o: number): [number, number, number] => [p.x + p.nx * o, p.y + 0.034, p.z + p.nz * o];
    for (let i = 0; i < n; i += 2) {
      const p0 = this.points[i], p1 = this.points[(i + 2) % n];
      const a = edges(p0), b = edges(p1);
      for (const [out, k] of [[off, 0], [on, 1], [off, 2]] as const) {
        out.push({ p0Left: at(p0, a[k]), p0Right: at(p0, a[k + 1]), p1Right: at(p1, b[k + 1]), p1Left: at(p1, b[k]), color: 0xffffff });
      }
    }
    for (const [quads, material] of [[off, this.wetOffLine], [on, this.wetOnLine]] as const) {
      const mesh = MeshBuilder.createRibbonMesh(quads, 0.5);
      mesh.material = material;
      mesh.visible = false;
      group.add(mesh);
      this.wetMeshes.push(mesh);
    }
    // Puddles collect off line at the same spots every time.
    this.puddles = [];
    const water = new THREE.MeshStandardMaterial({
      color: 0x6f8fb4, roughness: 0.03, metalness: 0.85, transparent: true, opacity: 0.55, depthWrite: false,
      polygonOffset: true, polygonOffsetFactor: -5,
    });
    const disc = new THREE.CircleGeometry(1, 24);
    disc.rotateX(-Math.PI / 2);
    [0.07, 0.15, 0.24, 0.33, 0.41, 0.52, 0.61, 0.72, 0.83, 0.91].forEach((progress, i) => {
      const p = this.pointAtProgress(progress);
      const line = this.racingLineAt(progress);
      const o = (line > 0 ? -1 : 1) * (half - 3.2 - (i % 3) * 0.6);
      const mesh = new THREE.Mesh(disc, water);
      mesh.position.set(p.x + p.nx * o, p.y + 0.045, p.z + p.nz * o);
      mesh.visible = false;
      group.add(mesh);
      // low-drainage spots fill first
      this.puddles.push({ mesh, x: mesh.position.x, z: mesh.position.z, max: 2.4 + (i % 4) * 0.5, at: 0.06 + (i % 5) * 0.08 });
    });
    return group;
  }

  /** Show the road as the weather left it. */
  public setRoadWetness(wetness: number, lineWetness: number, standing: number): void {
    const apply = (m: THREE.MeshStandardMaterial | undefined, w: number) => {
      if (!m) return;
      m.opacity = Math.min(0.62, w * 0.66);
      m.visible = w > 0.02;
    };
    apply(this.wetOffLine, wetness);
    apply(this.wetOnLine, lineWetness);
    for (const mesh of this.wetMeshes) mesh.visible = (mesh.material as THREE.Material).visible;
    for (const p of this.puddles) {
      const fill = Math.max(0, Math.min(1, (standing - p.at) / 0.4));
      p.mesh.visible = fill > 0;
      p.mesh.scale.set(p.max * fill, 1, p.max * fill * 1.5);
    }
  }

  public onStandingWater(x: number, z: number): boolean {
    return this.puddles.some((p) => p.mesh.visible && Math.hypot(x - p.x, z - p.z) < p.mesh.scale.x + 0.6);
  }

  /** Height of the rendered ground away from the road; scenery stands on this. */
  public groundAt(x: number, z: number): number {
    const ground = this.isCalendarCircuit() ? this.terrainMeshHeight(x, z) : this.getTerrainHeight(x, z);
    // beside a banked corner things are placed in the road's frame, before the tilt
    return ground + (this.banking?.frameRise(x, z) ?? 0);
  }

  /**
   * Lowest visible ground under a yawed footprint, so wide props never hang over a slope.
   * The margin covers the terrain mesh cutting below the analytic height between vertices.
   */
  public footingAt(x: number, z: number, yaw: number, halfAlong: number, halfAcross: number): number {
    const c = Math.cos(yaw), s = Math.sin(yaw);
    let low = Infinity;
    for (const a of [-1, -0.5, 0, 0.5, 1])
      for (const b of [-1, 0, 1]) {
        const along = a * halfAlong, across = b * halfAcross;
        low = Math.min(low, this.groundAt(x + c * along + s * across, z - s * along + c * across));
      }
    return low - 0.3;
  }

  /** Base height for a prop beside the road: calendar circuits seat it on the terrain. */
  private seat(x: number, z: number, roadY: number): number {
    return this.isCalendarCircuit() ? Math.min(roadY, this.groundAt(x, z)) : roadY;
  }

  private terrainCell(): number {
    const area = (this.maxX - this.minX + 100) * (this.maxZ - this.minZ + 100);
    return Math.max(TERRAIN_CELL_M, Math.min(28, Math.sqrt(area / TERRAIN_NEAR_VERTS)));
  }

  private buildTerrainMesh(): THREE.Mesh {
    const margin = 560;
    const xs = terrainAxis(this.minX, this.maxX, margin, this.terrainCell());
    const zs = terrainAxis(this.minZ, this.maxZ, margin, this.terrainCell());
    const vertCount = xs.length * zs.length;
    const pos = new Float32Array(vertCount * 3);
    const col = new Float32Array(vertCount * 3);
    const baseCol = new THREE.Color(this.spec.groundColor);
    const highCol = baseCol.clone().offsetHSL(-0.02, -0.06, 0.10);
    const lowCol = baseCol.clone().offsetHSL(0.01, 0.02, -0.06);
    const tmp = new THREE.Color();

    let vi = 0;
    for (const z of zs) {
      for (const x of xs) {
        const h = { y: this.terrainMeshHeight(x, z) };
        pos[vi * 3] = x;
        pos[vi * 3 + 1] = h.y;
        pos[vi * 3 + 2] = z;
        const t = Math.max(0, Math.min(1, (h.y + 12) / 48));
        tmp.copy(lowCol).lerp(highCol, t);
        const edgeShade = Math.max(0.84, Math.min(1.06, 0.94 + Math.sin(x * 0.015 + z * 0.012) * 0.06));
        col[vi * 3] = tmp.r * edgeShade;
        col[vi * 3 + 1] = tmp.g * edgeShade;
        col[vi * 3 + 2] = tmp.b * edgeShade;
        vi += 1;
      }
    }

    const idx: number[] = [];
    for (let iz = 0; iz < zs.length - 1; iz++) {
      for (let ix = 0; ix < xs.length - 1; ix++) {
        const a = iz * xs.length + ix;
        const b = a + 1;
        const c = a + xs.length;
        const d2 = c + 1;
        idx.push(a, c, b, b, c, d2);
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    const mat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.94,
      metalness: 0.02,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.receiveShadow = true;
    mesh.name = "terrain";
    return mesh;
  }

  private cells?: Map<string, TrackPoint[]>;
  private space?: RoadSpace;
  private earthworks?: Earthworks | null;

  /** The volume over every road surface; props and walls must stay out of it. */
  public get roadSpace(): RoadSpace {
    return (this.space ??= new RoadSpace(this.points, this.halfWidth, this.kerbWidth, this.pit));
  }

  /** Abutments and embankments at a figure-of-eight crossing, if the lap has one. */
  private get crossing(): Earthworks | null {
    if (this.earthworks === undefined) {
      const at = this.spec.hasOverpass && this.isCalendarCircuit() ? findCrossover(this.points, this.barrierDist) : null;
      this.earthworks = at
        ? new Earthworks(this.points, this.totalLen, at, this.barrierDist, (x, z) => this.terrainMeshHeight(x, z))
        : null;
    }
    return this.earthworks;
  }

  /** True if a flat footprint (half sizes along and across `yaw`) is clear of every road. */
  public footprintClear(x: number, z: number, yaw: number, halfA: number, halfC: number, base: number, height: number, margin = 1): boolean {
    const c = Math.cos(yaw), sn = Math.sin(yaw);
    for (let a = -halfA; a <= halfA + 1e-3; a += Math.min(2, halfA))
      for (let b = -halfC; b <= halfC + 1e-3; b += Math.min(2, halfC))
        if (this.roadSpace.blocks(x + a * c + b * sn, z - a * sn + b * c, base, base + height, margin)) return false;
    return true;
  }

  /**
   * Stand a large prop beside the road. The wanted spot comes first; if any part of
   * it would be over a road, it slides along the lap, further out, or to the other side.
   */
  private placeClear(prop: THREE.Object3D, progress: number, side: 1 | -1, offset: number, yawOffset: number, margin = 3): boolean {
    for (const s of [side, -side])
      for (const out of [0, 4, 9, 15])
        for (const slide of [0, 0.012, -0.012, 0.025, -0.025, 0.045, -0.045]) {
          const p = this.pointAtProgress(progress + slide);
          if (s === -1 && this.pit.inZone(p.progress)) continue;
          const x = p.x + p.nx * (offset + out) * s, z = p.z + p.nz * (offset + out) * s;
          const groundH = this.groundAt(x, z);
          prop.position.set(x, Math.min(this.seat(x, z, p.y), groundH - 0.05), z);
          prop.rotation.y = Math.atan2(-p.tz, p.tx) + yawOffset + (s === side ? 0 : Math.PI);
          if (!this.isCalendarCircuit()) return true;
          const size = new THREE.Box3().setFromObject(prop).getSize(new THREE.Vector3());
          const half = Math.min(size.x, size.z) / 2;
          const foot = this.footingAt(x, z, 0, half, half);
          if (prop.position.y - foot > 2.5) continue; // too steep: it would sit half buried
          prop.position.y = Math.min(prop.position.y, foot);
          if (!this.roadSpace.objectBlocked(prop, margin)) return true;
        }
    return false;
  }

  /**
   * True if road or kerb lies under (x, z) whose height, relative to `at`, passes
   * `level`. Catches both other parts of the lap and the inside of tight corners.
   */
  private otherRoadAt(
    x: number, z: number, at: TrackPoint, level: (dy: number) => boolean,
    r = this.halfWidth + this.kerbWidth - 0.1
  ): boolean {
    const size = 32;
    if (!this.cells) {
      this.cells = new Map();
      for (const p of this.points) {
        const key = `${Math.floor(p.x / size)},${Math.floor(p.z / size)}`;
        let list = this.cells.get(key);
        if (!list) this.cells.set(key, (list = []));
        list.push(p);
      }
    }
    const cx = Math.floor(x / size);
    const cz = Math.floor(z / size);
    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        for (const p of this.cells.get(`${cx + dx},${cz + dz}`) ?? []) {
          if ((x - p.x) ** 2 + (z - p.z) ** 2 < r * r && level(p.y - at.y)) return true;
        }
      }
    }
    return false;
  }

  /**
   * Grass at road height between the gravel and the wall, then a bank down to the
   * terrain, which is carved below the whole corridor.
   */
  private buildVerges(): THREE.Mesh {
    const quads: RibbonQuad[] = [];
    const color = new THREE.Color(this.spec.groundColor).getHex();
    const inner = Math.min(this.halfWidth + this.kerbWidth + 5.8, this.barrierDist - 0.4);
    // Calendar circuits keep a level apron behind the wall so posts, flags and huts stand on it.
    const apron = this.isCalendarCircuit() ? 4.0 : 0;
    const bands: [number, number, number, number][] = [
      [inner, this.barrierDist + 0.85 + apron, -0.02, -0.02],
      [this.barrierDist + 0.85 + apron, this.barrierDist + 4.5 + apron, -0.02, -2.6],
    ];
    const n = this.points.length;
    for (let i = 0; i < n; i += 2) {
      const p0 = this.points[i];
      const p1 = this.points[(i + 2) % n];
      for (const side of [-1, 1]) {
        if (side === -1 && this.pit.inZone(p0.progress)) continue;
        // the embankment is the verge of the raised leg of a crossing
        const raised = this.crossing?.isUpper(p0) ?? false;
        for (const [o0, flat, y0, fixedY1] of bands) {
          if (raised) break;
          // beside a banked corner the outer slope runs further out to reach the ground
          const o1 = fixedY1 === -0.02 ? flat : flat + Math.abs(p0.bank ?? 0) * (this.halfWidth + this.kerbWidth) * 2;
          const at = (p: TrackPoint, o: number, y: number): [number, number, number] =>
            [p.x + p.nx * o * side, p.y + y, p.z + p.nz * o * side];
          const [ox, , oz] = at(p0, o1, 0);
          if (!this.isCalendarCircuit()) {
            const onRoad = [o0, (o0 + o1) / 2, o1].some((o) => [p0, p1].some((p) => {
              const [x, , z] = at(p, o, 0);
              return this.otherRoadAt(x, z, p, (dy) => dy < 4);
            }));
            if (onRoad) break;
          }
          // The outer bank reaches down to the carved terrain, so raised sections never float.
          const y1 = fixedY1 === -0.02 ? fixedY1 : Math.min(fixedY1, this.terrainMeshHeight(ox, oz) - p0.y - 0.5);
          const a = at(p0, o0, y0), b = at(p0, o1, y1), c = at(p1, o1, y1), d = at(p1, o0, y0);
          const quad: RibbonQuad = side === 1
            ? { p0Left: a, p0Right: b, p1Right: c, p1Left: d, color }
            : { p0Left: b, p0Right: a, p1Right: d, p1Left: c, color };
          if (this.isCalendarCircuit()) quads.push(...clipQuad(quad, (cs) => this.offRoad(cs), 1.6));
          else quads.push(quad);
        }
      }
    }
    const mesh = MeshBuilder.createRibbonMesh(quads, 0.94);
    mesh.name = "verge";
    return mesh;
  }

  /**
   * Where the lap folds back on itself, one kerb or edge line would paint over the other
   * stretch's asphalt, or two would fight. Cells on asphalt are cut; where two kerbs
   * meet, the stretch met first in the lap lies on top.
   */
  private joinKerbs(quads: RibbonQuad[]): RibbonQuad[] {
    const asphalt = this.halfWidth - 0.85;
    const outer = this.halfWidth + this.kerbWidth - 0.05;
    const outer2 = outer * outer;
    const cellM = 16;
    const cells = new Map<number, TrackPoint[]>();
    for (const p of this.points) {
      const key = Math.floor(p.x / cellM) * 100003 + Math.floor(p.z / cellM);
      let list = cells.get(key);
      if (!list) cells.set(key, (list = []));
      list.push(p);
    }
    const hasCrowded = (mx: number, mz: number, size: number, ownArc: number): boolean => {
      const r = outer + size;
      const r2 = r * r;
      const reach = Math.ceil(r / cellM);
      const bx = Math.floor(mx / cellM);
      const bz = Math.floor(mz / cellM);
      for (let i = -reach; i <= reach; i++) {
        for (let j = -reach; j <= reach; j++) {
          const list = cells.get((bx + i) * 100003 + (bz + j));
          if (!list) continue;
          for (let k = 0; k < list.length; k++) {
            const p = list[k];
            const dx = p.x - mx, dz = p.z - mz;
            const d2 = dx * dx + dz * dz;
            if (d2 >= r2) continue;
            const gap = Math.abs(p.arcLen - ownArc);
            const dist = Math.sqrt(d2);
            if (Math.min(gap, this.totalLen - gap) >= Math.max(0, dist - size) * 1.25 + 8) return true;
          }
        }
      }
      return false;
    };
    const near = (x: number, z: number): TrackPoint[] => {
      const reach = Math.ceil(outer / cellM);
      const bx = Math.floor(x / cellM);
      const bz = Math.floor(z / cellM);
      const found: TrackPoint[] = [];
      for (let i = -reach; i <= reach; i++) {
        for (let j = -reach; j <= reach; j++) {
          const list = cells.get((bx + i) * 100003 + (bz + j));
          if (!list) continue;
          for (let k = 0; k < list.length; k++) {
            const p = list[k];
            const dx = p.x - x, dz = p.z - z;
            if (dx * dx + dz * dz < outer2) found.push(p);
          }
        }
      }
      return found;
    };
    return quads.flatMap((q) => {
      const c = [q.p0Left, q.p0Right, q.p1Right, q.p1Left];
      const mx = (c[0][0] + c[2][0]) / 2, mz = (c[0][2] + c[2][2]) / 2;
      const own = this.query(mx, mz, q.p0Left[1]);
      const ownArc = own.progress * this.totalLen;
      let size = 0;
      for (let i = 0; i < 4; i++) {
        const d = Math.hypot(c[i][0] - mx, c[i][2] - mz);
        if (d > size) size = d;
      }
      if (!hasCrowded(mx, mz, size, ownArc)) return [q];
      /** Another stretch's sample within kerb reach of the point, at about the same height. */
      const others = (x: number, y: number, z: number): { d: number; arc: number }[] =>
        near(x, z).flatMap((p) => {
          if (Math.abs(p.y - y) > 1) return [];
          const d = Math.hypot(p.x - x, p.z - z);
          const gap = Math.abs(p.arcLen - ownArc);
          // much further along the lap than in a straight line: that is another stretch
          return Math.min(gap, this.totalLen - gap) < d * 1.25 + 8 ? [] : [{ d, arc: p.arcLen }];
        });
      return clipQuad(q,
        (cs) => !others(...cs[4]).some((o) => o.d < asphalt),
        0.45,
        // two kerbs on one spot: the later one lies just underneath, so there is neither a hole nor a fight
        (mid) => (others(...mid).some((o) => o.arc < ownArc) ? -0.007 : 0));
    });
  }

  /** No corner of a ground strip cell lies on (or over) a road. */
  private offRoad(corners: [number, number, number][]): boolean {
    return corners.every(([x, y, z]) => !this.roadSpace.covers(x, z, y));
  }

  /** Underside and fascia of the road where it passes over another part of the lap. */
  private buildFlyoverDeck(): THREE.Mesh {
    const quads: RibbonQuad[] = [];
    const n = this.points.length;
    const w = this.barrierDist + 0.85;
    for (let i = 0; i < n; i++) {
      const p0 = this.points[i];
      const p1 = this.points[(i + 1) % n];
      const crossing = this.crossing;
      const over = crossing
        ? crossing.isUpper(p0) && [-w, -w / 2, 0, w / 2, w].some((o) =>
            crossing.lowerDistance(p0.x + p0.nx * o, p0.z + p0.nz * o) < crossing.at.face + 2)
        : [-w, -w / 2, 0, w / 2, w].some((o) =>
            this.otherRoadAt(p0.x + p0.nx * o, p0.z + p0.nz * o, p0, (dy) => dy < -4));
      if (!over) continue;
      const at = (p: TrackPoint, o: number, y: number): [number, number, number] =>
        [p.x + p.nx * o, p.y + y, p.z + p.nz * o];
      const face = (a: number, ay: number, b: number, by: number, color: number) =>
        quads.push({ p0Left: at(p0, a, ay), p0Right: at(p0, b, by), p1Right: at(p1, b, by), p1Left: at(p1, a, ay), color });
      face(-w, -1.2, w, -1.2, 0x475569);
      face(-w, -0.02, -w, -1.2, 0x94a3b8);
      face(w, -1.2, w, -0.02, 0x94a3b8);
      face(-w, -0.05, w, -0.05, 0x3f4754);
    }
    const mesh = MeshBuilder.createRibbonMesh(quads, 0.8);
    (mesh.material as THREE.MeshStandardMaterial).side = THREE.DoubleSide;
    mesh.name = "flyover";
    return mesh;
  }

  public buildSceneObjects(mats: MaterialLibrary): THREE.Group {
    const group = new THREE.Group();
    group.add(this.buildTerrainMesh());
    group.add(this.buildVerges());

    const n = this.points.length;
    const roadQuads: RibbonQuad[] = [];
    const kerbQuads: RibbonQuad[] = [];
    const gravelQuads: RibbonQuad[] = [];
    const wallQuads: RibbonQuad[] = [];
    const roadW = this.halfWidth - 0.8;
    const kerbOuter = this.halfWidth + this.kerbWidth;
    const gravelOuter = Math.min(kerbOuter + 5.8, this.barrierDist - 0.4);
    const wallInner = this.barrierDist;
    const wallOuter = this.barrierDist + 0.85;
    const wallH = 1.45;
    const calendar = this.isCalendarCircuit();

    for (let i = 0; i < n; i++) {
      const p0 = this.points[i];
      const p1 = this.points[(i + 1) % n];

      // Calendar circuits paint a real chequered line instead (buildFinishLine).
      const isStartLine = !calendar && (p0.arcLen < 8 || p0.arcLen > this.totalLen - 8);
      const isDrs = this.isDrsProgress(p0.progress);

      roadQuads.push({
        p0Left: [p0.x - p0.nx * roadW, p0.y + 0.02, p0.z - p0.nz * roadW],
        p0Right: [p0.x + p0.nx * roadW, p0.y + 0.02, p0.z + p0.nz * roadW],
        p1Right: [p1.x + p1.nx * roadW, p1.y + 0.02, p1.z + p1.nz * roadW],
        p1Left: [p1.x - p1.nx * roadW, p1.y + 0.02, p1.z - p1.nz * roadW],
        color: isStartLine
          ? 0xf1f5f9
          : isDrs
            ? this.spec.drsAsphaltColor
            : this.spec.asphaltColor,
      });

      const inPitZone = this.pit.inZone(p0.progress);

      const kerbCol =
        Math.floor(p0.arcLen / 4.5) % 2 === 0
          ? this.spec.kerbColorA
          : this.spec.kerbColorB;
      // Inside very tight corners, a kerb or edge line must not fold onto the asphalt.
      const onAsphalt = (side: number): boolean => calendar && [p0, p1].some((p) => {
        const o = (roadW + kerbOuter) / 2;
        return this.otherRoadAt(p.x + p.nx * o * side, p.z + p.nz * o * side, p, (dy) => Math.abs(dy) < 4, roadW - 0.6);
      });

      if (!inPitZone && !onAsphalt(-1)) {
        kerbQuads.push(
          {
            p0Left: [p0.x - p0.nx * kerbOuter, p0.y + 0.03, p0.z - p0.nz * kerbOuter],
            p0Right: [p0.x - p0.nx * roadW, p0.y + 0.03, p0.z - p0.nz * roadW],
            p1Right: [p1.x - p1.nx * roadW, p1.y + 0.03, p1.z - p1.nz * roadW],
            p1Left: [p1.x - p1.nx * kerbOuter, p1.y + 0.03, p1.z - p1.nz * kerbOuter],
            color: kerbCol,
          },
          // FIA white track-edge boundary line (pit side)
          {
            p0Left: [p0.x - p0.nx * roadW, p0.y + 0.036, p0.z - p0.nz * roadW],
            p0Right: [p0.x - p0.nx * (roadW - 0.42), p0.y + 0.036, p0.z - p0.nz * (roadW - 0.42)],
            p1Right: [p1.x - p1.nx * (roadW - 0.42), p1.y + 0.036, p1.z - p1.nz * (roadW - 0.42)],
            p1Left: [p1.x - p1.nx * roadW, p1.y + 0.036, p1.z - p1.nz * roadW],
            color: 0xf8fafc,
          }
        );
      }
      if (!onAsphalt(1)) kerbQuads.push(
        {
          p0Left: [p0.x + p0.nx * roadW, p0.y + 0.03, p0.z + p0.nz * roadW],
          p0Right: [p0.x + p0.nx * kerbOuter, p0.y + 0.03, p0.z + p0.nz * kerbOuter],
          p1Right: [p1.x + p1.nx * kerbOuter, p1.y + 0.03, p1.z + p1.nz * kerbOuter],
          p1Left: [p1.x + p1.nx * roadW, p1.y + 0.03, p1.z + p1.nz * roadW],
          color: kerbCol,
        },
        // FIA white track-edge boundary line (outer side)
        {
          p0Left: [p0.x + p0.nx * (roadW - 0.42), p0.y + 0.036, p0.z + p0.nz * (roadW - 0.42)],
          p0Right: [p0.x + p0.nx * roadW, p0.y + 0.036, p0.z + p0.nz * roadW],
          p1Right: [p1.x + p1.nx * roadW, p1.y + 0.036, p1.z + p1.nz * roadW],
          p1Left: [p1.x + p1.nx * (roadW - 0.42), p1.y + 0.036, p1.z + p1.nz * (roadW - 0.42)],
          color: 0xf8fafc,
        }
      );

      // Run-off and walls must not cross another stretch of the lap at the same level.
      const blocked = (side: number, o: number) =>
        [p0, p1].some((p) =>
          this.otherRoadAt(p.x + p.nx * o * side, p.z + p.nz * o * side, p, (dy) => Math.abs(dy) < 4));

      // Sand / Gravel Traps on both sides (skip pit-lane side in pit zone)
      // painted run-off (COTA): three coloured stripes through the corners, bare asphalt between
      const paint = calendar ? this.spec.runoffColors : undefined;
      const gravelCol = paint
        ? 0x3f4650
        : this.spec.streetCircuit
        ? 0x4a515e
        : Math.floor(p0.arcLen / 3.5) % 2 === 0 ? 0xc2a375 : 0xb39262;
      const addGravel = (q: RibbonQuad) => {
        const stripes = paint && Math.abs(p0.curvature) > 0.02 ? paint.length : 1;
        const mix = (a: [number, number, number], b: [number, number, number], t: number): [number, number, number] =>
          [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
        for (let k = 0; k < stripes; k++) {
          const u = k / stripes, v = (k + 1) / stripes;
          addStrip(stripes === 1 ? q : {
            p0Left: mix(q.p0Left, q.p0Right, u), p0Right: mix(q.p0Left, q.p0Right, v),
            p1Right: mix(q.p1Left, q.p1Right, v), p1Left: mix(q.p1Left, q.p1Right, u), color: paint![k],
          });
        }
      };
      const addStrip = (q: RibbonQuad) =>
        calendar ? gravelQuads.push(...clipQuad(q, (cs) => this.offRoad(cs), 1.6)) : gravelQuads.push(q);
      if (!inPitZone && (calendar || !blocked(-1, gravelOuter))) {
        addGravel({
          p0Left: [p0.x - p0.nx * gravelOuter, p0.y + 0.015, p0.z - p0.nz * gravelOuter],
          p0Right: [p0.x - p0.nx * kerbOuter, p0.y + 0.015, p0.z - p0.nz * kerbOuter],
          p1Right: [p1.x - p1.nx * kerbOuter, p1.y + 0.015, p1.z - p1.nz * kerbOuter],
          p1Left: [p1.x - p1.nx * gravelOuter, p1.y + 0.015, p1.z - p1.nz * gravelOuter],
          color: gravelCol,
        });
      }
      if (calendar || !blocked(1, gravelOuter)) addGravel({
        p0Left: [p0.x + p0.nx * kerbOuter, p0.y + 0.015, p0.z + p0.nz * kerbOuter],
        p0Right: [p0.x + p0.nx * gravelOuter, p0.y + 0.015, p0.z + p0.nz * gravelOuter],
        p1Right: [p1.x + p1.nx * gravelOuter, p1.y + 0.015, p1.z + p1.nz * gravelOuter],
        p1Left: [p1.x + p1.nx * kerbOuter, p1.y + 0.015, p1.z + p1.nz * kerbOuter],
        color: gravelCol,
      });

      // Continuous 3D Wall Barrier (open on pit-lane side in pit zone so all teams can enter/exit)
      const isCorner = Math.abs(p0.curvature) > 0.012;
      const wallPhase = Math.floor(p0.arcLen / 4.0) % 2 === 0;
      const wallCol = isCorner
        ? wallPhase
          ? this.spec.kerbColorA
          : this.spec.kerbColorB
        : 0x94a3b8;
      const capCol = isCorner ? wallCol : 0xcbd5e1;

      for (const side of [-1, 1]) {
        if ((side === -1 && inPitZone) || (!calendar && blocked(side, wallInner))) continue;
        const firstQuad = wallQuads.length;
        // Clamp inner barrier offset on tight curves so walls never fold across chicanes
        const safeInnerFor = (pt: TrackPoint): number => {
          const minClear = this.halfWidth + this.kerbWidth + 0.85;
          const inside = (pt.curvature > 0.004 && side === 1) || (pt.curvature < -0.004 && side === -1);
          if (!inside) return wallInner;
          return Math.max(minClear, Math.min(wallInner, 0.72 / Math.abs(pt.curvature)));
        };
        const wIn0 = safeInnerFor(p0);
        const wIn1 = safeInnerFor(p1);
        const wOut0 = wIn0 + (wallOuter - wallInner);
        const wOut1 = wIn1 + (wallOuter - wallInner);
        const in0x = p0.x + p0.nx * wIn0 * side;
        const in0z = p0.z + p0.nz * wIn0 * side;
        const in1x = p1.x + p1.nx * wIn1 * side;
        const in1z = p1.z + p1.nz * wIn1 * side;
        const out0x = p0.x + p0.nx * wOut0 * side;
        const out0z = p0.z + p0.nz * wOut0 * side;
        const out1x = p1.x + p1.nx * wOut1 * side;
        const out1z = p1.z + p1.nz * wOut1 * side;
        const overLower =
          this.otherRoadAt(in0x, in0z, p0, (dy) => dy < -1.5) ||
          this.otherRoadAt(in1x, in1z, p1, (dy) => dy < -1.5);
        const bot0 = overLower ? p0.y - 0.6 : Math.min(p0.y - 0.6, this.groundAt(in0x, in0z) - 0.55);
        const bot1 = overLower ? p1.y - 0.6 : Math.min(p1.y - 0.6, this.groundAt(in1x, in1z) - 0.55);

        // Inner vertical wall face + top cap (anchored into terrain on slopes)
        if (side === -1) {
          wallQuads.push(
            {
              p0Left: [in0x, bot0, in0z],
              p0Right: [in0x, p0.y + wallH, in0z],
              p1Right: [in1x, p1.y + wallH, in1z],
              p1Left: [in1x, bot1, in1z],
              color: wallCol,
            },
            {
              p0Left: [out0x, p0.y + wallH, out0z],
              p0Right: [in0x, p0.y + wallH, in0z],
              p1Right: [in1x, p1.y + wallH, in1z],
              p1Left: [out1x, p1.y + wallH, out1z],
              color: capCol,
            }
          );
        } else {
          wallQuads.push(
            {
              p0Left: [in0x, p0.y + wallH, in0z],
              p0Right: [in0x, bot0, in0z],
              p1Right: [in1x, bot1, in1z],
              p1Left: [in1x, p1.y + wallH, in1z],
              color: wallCol,
            },
            {
              p0Left: [in0x, p0.y + wallH, in0z],
              p0Right: [out0x, p0.y + wallH, out0z],
              p1Right: [out1x, p1.y + wallH, out1z],
              p1Left: [in1x, p1.y + wallH, in1z],
              color: capCol,
            }
          );
        }
        if (calendar) {
          // cut away the parts that would stand in another stretch of road
          for (const q of wallQuads.splice(firstQuad)) {
            wallQuads.push(...clipQuad(q, (cs) =>
              cs.every(([x, y, z]) => !this.roadSpace.blocks(x, z, y - 0.3, y + 0.3, 0))));
          }
        }
      }
    }

    if (this.spec.hasOverpass) group.add(this.buildFlyoverDeck());
    if (this.crossing) group.add(this.crossing.build(new THREE.Color(this.spec.groundColor).getHex()));
    const gravelMesh = MeshBuilder.createRibbonMesh(gravelQuads, 0.96, 0.14);
    gravelMesh.name = "gravel";
    group.add(gravelMesh);
    const roadMesh = MeshBuilder.createRibbonMesh(roadQuads, 0.84, 0.12);
    if (roadMesh.material instanceof THREE.MeshStandardMaterial && typeof document !== "undefined") {
      const c = document.createElement("canvas");
      c.width = 256;
      c.height = 256;
      const ctx = c.getContext("2d");
      if (ctx) {
        ctx.fillStyle = "#c8ccd2";
        ctx.fillRect(0, 0, 256, 256);
        let seed = 42;
        const rand = () => {
          seed = (seed * 1664525 + 1013904223) >>> 0;
          return seed / 4294967296;
        };
        for (let i = 0; i < 4200; i++) {
          const v = 148 + Math.floor(rand() * 78);
          ctx.fillStyle = `rgb(${v},${v},${v})`;
          const sz = rand() > 0.72 ? 2 : 1;
          ctx.fillRect(Math.floor(rand() * 256), Math.floor(rand() * 256), sz, sz);
        }
        const tex = new THREE.CanvasTexture(c);
        tex.wrapS = THREE.RepeatWrapping;
        tex.wrapT = THREE.RepeatWrapping;
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.anisotropy = 4;
        roadMesh.material.map = tex;
        roadMesh.material.bumpMap = tex;
        roadMesh.material.bumpScale = 0.045;
        roadMesh.material.roughness = 0.86;
        roadMesh.material.metalness = 0.04;
      }
    }
    roadMesh.name = "road";
    group.add(roadMesh);
    const kerbMesh = MeshBuilder.createRibbonMesh(calendar ? this.joinKerbs(kerbQuads) : kerbQuads, 0.72, 0.18);
    kerbMesh.name = "kerbs";
    group.add(kerbMesh);
    const walls = MeshBuilder.createRibbonMesh(wallQuads, 0.62, 0.15);
    // Both faces: one side of the lap was wound away from the road and showed only its cap.
    (walls.material as THREE.MeshStandardMaterial).side = THREE.DoubleSide;
    walls.name = "walls";
    group.add(walls);

    // Pit entry road, pit lane, pit wall, exit road, markings and signage
    group.add(this.pit.build(mats));

    // Team-specific pit gantry & garage bay for every team
    const gFloorMat = mats.standard(0x334155, 0.55, 0.15);
    const gWallMat = mats.standard(0x1e293b, 0.6, 0.3);
    const gLightMat = new THREE.MeshBasicMaterial({ color: 0xf8fafc });

    for (let tIdx = 0; tIdx < this.pit.boxProgress.length; tIdx++) {
      const team = CAR_CATALOG[tIdx];
      const prog = this.pit.boxProgress[tIdx];
      const pitBoxPt = this.pointAtProgress(prog);
      const teamMat = mats.standard(team.primaryHex, 0.35, 0.2);

      const garage = new THREE.Group();
      const garageExtraO = Math.abs(pitBoxPt.curvature) > 0.01 ? 2.6 : 0;
      garage.position.set(
        pitBoxPt.x + pitBoxPt.nx * -(this.halfWidth + PIT_CFG.garageCenterO + garageExtraO),
        0,
        pitBoxPt.z + pitBoxPt.nz * -(this.halfWidth + PIT_CFG.garageCenterO + garageExtraO)
      );
      garage.rotation.y = Math.atan2(-pitBoxPt.tz, pitBoxPt.tx);
      const blenderGarage = null; // keep 11 uniform garages lightweight (saves ~506 meshes / ~140k tris in browser)
      if (blenderGarage) {
        garage.add(blenderGarage);
      } else {
        // local +Z faces the lane. The front stays behind the lane edge, and the roof behind the pit gantry masts.
        garage.add(
          MeshBuilder.createBox(9.6, 0.45, 8.4, gFloorMat, [0, -0.2, -0.1]),
          MeshBuilder.createBox(9.6, 3.7, 0.35, gWallMat, [0, 1.85, -4.1]),
          MeshBuilder.createBox(0.35, 3.7, 8.0, gWallMat, [-4.6, 1.85, -0.3]),
          MeshBuilder.createBox(0.35, 3.7, 8.0, gWallMat, [4.6, 1.85, -0.3]),
          MeshBuilder.createBox(10.0, 0.3, 8.4, gWallMat, [0, 3.85, -0.8]),
          MeshBuilder.createBox(10.0, 0.4, 0.4, teamMat, [0, 3.5, 2.9]),
          MeshBuilder.createBox(6.4, 0.1, 0.4, gLightMat, [0, 3.65, 0], false)
        );
      }
      garage.name = "pit_garage";
      group.add(garage);
    }

    // Blender Track Environment Props: DRS activation boards, covered grandstands & floodlight towers
    for (const [start] of this.spec.drsZones) {
      const drsGlb = cloneBlenderAsset("drs_board", 0x22c55e);
      if (drsGlb && this.placeClear(drsGlb, start, 1, this.barrierDist + (this.isCalendarCircuit() ? 4.8 : 1.8), 0, 0)) {
        drsGlb.name = "drs_board";
        group.add(drsGlb);
      }
    }

    const grandstandPositions: Array<{ x: number; z: number }> = [];
    const brakingBoardPositions: Array<{ x: number; z: number }> = [];

    const stands: [number, number][] = [...(this.spec.grandstands ?? [[0.02, 1]]), [0.36, 1], [0.72, 1]];
    for (const [gsProg, gsSide] of stands) {
      const gsGlb = cloneBlenderAsset("grandstand", this.spec.kerbColorA);
      if (gsGlb && grandstandPositions.every((g) => {
        const at = this.pointAtProgress(gsProg);
        return Math.hypot(g.x - at.x, g.z - at.z) > 30;
      }) && this.placeClear(gsGlb, gsProg, gsSide as 1 | -1, this.barrierDist + 14.5, Math.PI)) {
        gsGlb.userData.propKind = "grandstand";
        grandstandPositions.push({ x: gsGlb.position.x, z: gsGlb.position.z });
        gsGlb.name = "grandstand";
        group.add(gsGlb);
      }
    }

    for (const flProg of [0.0, 0.16, 0.34, 0.52, 0.70, 0.86]) {
      const flGlb = cloneBlenderAsset("floodlight_tower");
      if (flGlb && this.placeClear(flGlb, flProg, flProg === 0.0 ? 1 : -1, this.barrierDist + 9.0, 0)) {
        flGlb.name = "floodlight_tower";
        group.add(flGlb);
      }
    }

    // Modular tyre walls handled by lightweight InstancedMesh tyre barriers below
    // (skipping per-corner tyre_wall.glb clones saves ~300k–400k triangles per circuit in browser)

    // Debris catch fences along the start/finish main straight (outer side)
    if (this.isCalendarCircuit()) {
      this.addCatchFenceRun(group);
    } else {
      for (let fp = 0.01; fp <= 0.09; fp += 0.016) {
        const cf = cloneBlenderAsset("catch_fence");
        if (cf) {
          const fpt = this.pointAtProgress(fp);
          cf.position.set(
            fpt.x + fpt.nx * (this.barrierDist + 1.2),
            fpt.y,
            fpt.z + fpt.nz * (this.barrierDist + 1.2)
          );
          cf.rotation.y = Math.atan2(fpt.tx, fpt.tz);
          cf.name = "catch_fence";
          group.add(cf);
        }
      }
    }

    // Braking distance boards handled by lightweight InstancedMesh boards below
    // (skipping per-zone braking_board.glb clones saves ~72–120 meshes per circuit in browser)

    const nearStructure = (x: number, z: number): boolean => {
      for (const gs of grandstandPositions) {
        if (Math.hypot(x - gs.x, z - gs.z) < 28) return true;
      }
      for (const bb of brakingBoardPositions) {
        if (Math.hypot(x - bb.x, z - bb.z) < 10) return true;
      }
      return false;
    };

    // Store for biome scenery builders & automated EnvironmentTests
    group.userData.nearStructure = nearStructure;
    group.userData.grandstandPositions = grandstandPositions;

    // Forests rendered via 5-draw-call InstancedMesh biome builders below
    // (skipping track_trees.glb clones saves ~72 meshes & ~30k tris per circuit in browser)

    // 3D Start/Finish Gantry Arch
    const startPt = this.pointAtProgress(0);
    const gantry = new THREE.Group();
    gantry.position.set(startPt.x, startPt.y, startPt.z);
    gantry.rotation.y = Math.atan2(-startPt.tz, startPt.tx);

    const pillarMat = mats.standard(0xe2e8f0, 0.4, 0.4);
    const bannerMat = mats.standard(this.spec.gantryBannerColor, 0.4, 0.1);
    const blenderGantry = calendar ? null : cloneBlenderAsset("track_gantry", this.spec.gantryBannerColor);
    if (calendar) {
      // replaced by the track-sized start-light gantry below
    } else if (blenderGantry) {
      gantry.add(blenderGantry);
    } else {
      gantry.add(
        MeshBuilder.createBox(1.0, 7.5, 1.0, pillarMat, [0, 3.75, -(this.halfWidth + 1.2)]),
        MeshBuilder.createBox(1.0, 7.5, 1.0, pillarMat, [0, 3.75, this.halfWidth + 1.2]),
        MeshBuilder.createBox(1.4, 1.8, (this.halfWidth + 1.4) * 2, bannerMat, [0, 6.8, 0])
      );
    }
    gantry.name = "start_gantry";
    group.add(calendar ? this.buildStartGantry(mats) : gantry);

    // Trackside catch-fence posts along the wall barrier (skip pit-lane opening)
    const postSpots: Array<[number, number, number]> = [];
    for (let i = 0; i < n; i += 16) {
      const pt = this.points[i];
      const inPitZone = this.pit.inZone(pt.progress);
      for (const side of [-1, 1]) {
        if (side === -1 && inPitZone) continue;
        const lat = (this.barrierDist + 0.45) * side;
        // no post where the barrier itself is left out because another stretch passes there
        if (this.isCalendarCircuit() &&
          this.otherRoadAt(pt.x + pt.nx * lat, pt.z + pt.nz * lat, pt, (dy) => dy < 4)) continue;
        postSpots.push([pt.x + pt.nx * lat, pt.y + 1.1, pt.z + pt.nz * lat]);
      }
    }
    const posts = new THREE.InstancedMesh(
      new THREE.BoxGeometry(0.22, 2.2, 0.22), mats.standard(0x64748b, 0.5, 0.5), postSpots.length);
    const postMatrix = new THREE.Matrix4();
    postSpots.forEach((p, i) => posts.setMatrixAt(i, postMatrix.makeTranslation(...p)));
    posts.computeBoundingSphere();
    posts.name = "fence_posts";
    group.add(posts);

    // Main-straight 3D Grandstands (opposite pit lane side)
    this.addGrandstand(group, 0.04, 1, mats);
    this.addGrandstand(group, 0.94, 1, mats);

    this.addTrackFurniture(group);

    // Biome-specific 3D Scenery
    switch (this.spec.scenery) {
      case "parkland":
        this.buildParklandScenery(group, mats);
        break;
      case "desert_twilight":
        this.buildDesertTwilightScenery(group, mats);
        break;
      case "coastal_harbor":
        this.buildCoastalHarborScenery(group, mats);
        break;
      case "sakura_highlands":
        this.buildSakuraHighlandsScenery(group, mats);
        break;
    }
    // Night-city scenery (skyline, floodlights) is part of the trackside dressing.
    // NASCAR venues keep their original look.
    if (this.isCalendarCircuit()) {
      group.add(buildTrackside(this));
      if (this.spec.landmarks) group.add(buildLandmarks(this));
      // nothing instanced may be left standing in a road, or hanging over the cut at a crossing
      const crossing = this.crossing;
      this.roadSpace.sweep(group, /^(serrated_kerbs$|pit_prop:)/, crossing ? (box) => {
        const x = (box.min.x + box.max.x) / 2, z = (box.min.z + box.max.z) / 2;
        const buried = crossing.fillHeight(x, z) > box.max.y - 0.4;
        const hanging = crossing.lowerDistance(x, z) < crossing.at.face + 1 &&
          box.min.y > crossing.at.lower.y + 3 && !this.roadSpace.surfacesAt(x, z, 8).some((r) => r.y > crossing.at.lower.y + 4);
        return buried || hanging;
      } : undefined);
    }
    if (this.isCalendarCircuit()) group.add(this.buildWeatherSurface());
    this.banking?.apply(group, /^terrain$/);

    return group;
  }

  /** Chequered band across the whole asphalt at lap distance 0, with a white border each side. */
  private buildFinishLine(): THREE.Mesh {
    const half = this.halfWidth - 0.8;
    const cols = Math.round((half * 2) / 1.15);
    const cell = (half * 2) / cols;
    const rows = 3;
    const border = 0.35;
    const quads: RibbonQuad[] = [];
    // Built from track samples along its length, so it follows any slope or bend and stays flush.
    const band = (from: number, to: number, latA: number, latB: number, color: number) => {
      const P = (m: number, lat: number): [number, number, number] => {
        const p = this.pointAtProgress(this.lapFraction(m));
        return [p.x + p.nx * lat, p.y + 0.05, p.z + p.nz * lat];
      };
      quads.push({ p0Left: P(from, latA), p0Right: P(from, latB), p1Right: P(to, latB), p1Left: P(to, latA), color });
    };
    const start = -(rows * cell) / 2;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        band(start + r * cell, start + (r + 1) * cell, -half + c * cell, -half + (c + 1) * cell,
          (r + c) % 2 === 0 ? 0xffffff : 0x050608);
      }
    }
    band(start - border, start, -half, half, 0xffffff);
    band(-start, -start + border, -half, half, 0xffffff);
    const mesh = MeshBuilder.createRibbonMesh(quads, 0.7);
    const material = mesh.material as THREE.MeshStandardMaterial;
    material.polygonOffset = true;
    material.polygonOffsetFactor = -4;
    material.polygonOffsetUnits = -4;
    mesh.name = "finish_line";
    return mesh;
  }

  /** Metres past the finish line where the start-light gantry stands (ahead of pole). */
  private static readonly GANTRY_AT_M = 6;
  private startLamps: THREE.MeshBasicMaterial[] = [];

  /** Lights the first `count` of the five start-light pods (0 = lights out). */
  public setStartLights(count: number): void {
    this.startLamps.forEach((m, i) => m.color.setHex(i < count ? 0xff1a1a : 0x3a0a0a));
  }

  /**
   * Overhead truss on two pillars: one behind the wall and catch fence, one inside the
   * pit wall (between the track and the pit lane), with five light pods facing the grid.
   */
  private buildStartGantry(mats: MaterialLibrary): THREE.Group {
    const gantry = new THREE.Group();
    const p = this.pointAtProgress(this.lapFraction(Track.GANTRY_AT_M));
    gantry.position.set(p.x, p.y, p.z);
    gantry.rotation.y = Math.atan2(-p.tz, p.tx); // local x = direction of travel, z = lateral

    const steel = mats.standard(0xb8c2cc, 0.4, 0.6);
    const concrete = mats.standard(0x94a3b8, 0.9, 0.05);
    const black = mats.standard(0x0b0d11, 0.6, 0.2);
    const banner = mats.standard(this.spec.gantryBannerColor, 0.5, 0.1);
    const zOuter = this.barrierDist + 3.0;
    const zPit = -(this.halfWidth + (PIT_CFG.wallInnerO + PIT_CFG.wallOuterO) / 2);
    const bottom = 7.6, top = 9.2, depth = 0.7;
    const add = (w: number, h: number, d: number, m: THREE.Material, x: number, y: number, z: number) =>
      gantry.add(MeshBuilder.createBox(w, h, d, m, [x, y, z]));

    add(1.6, 0.5, 1.6, concrete, 0, 0.25, zOuter);
    add(0.9, top, 0.9, steel, 0, top / 2, zOuter);
    // Slim enough to stay within the 1.2 m pit wall, clear of both the road and the lane.
    add(1.3, 1.3, 1.1, concrete, 0, 0.65, zPit);
    add(0.7, top, 0.7, steel, 0, top / 2, zPit);

    const span = zOuter - zPit;
    const mid = (zOuter + zPit) / 2;
    const bays = Math.ceil(span / 3);
    const bay = span / bays;
    const diagonal = Math.hypot(bay, top - bottom);
    for (const x of [-depth, depth]) {
      add(0.22, 0.22, span, steel, x, bottom, mid);
      add(0.22, 0.22, span, steel, x, top, mid);
      for (let i = 0; i <= bays; i++) add(0.16, top - bottom, 0.16, steel, x, (top + bottom) / 2, zPit + i * bay);
      for (let i = 0; i < bays; i++) {
        const brace = MeshBuilder.createBox(0.1, 0.1, diagonal, steel, [x, (top + bottom) / 2, zPit + (i + 0.5) * bay]);
        brace.rotation.x = (i % 2 ? 1 : -1) * Math.atan2(top - bottom, bay);
        gantry.add(brace);
      }
    }
    for (let i = 0; i <= bays; i++) {
      add(depth * 2, 0.14, 0.14, steel, 0, bottom, zPit + i * bay);
      add(depth * 2, 0.14, 0.14, steel, 0, top, zPit + i * bay);
    }
    add(0.12, 1.3, this.halfWidth * 1.5, banner, -depth - 0.18, top + 0.55, 0);

    this.startLamps = [];
    const lamp = new THREE.CircleGeometry(0.36, 20);
    const dark = new THREE.MeshBasicMaterial({ color: 0x1a1d24 });
    for (let pod = 0; pod < 5; pod++) {
      const z = (pod - 2) * 2.1;
      add(0.5, 2.3, 1.15, black, -depth - 0.1, bottom - 1.05, z);
      const red = new THREE.MeshBasicMaterial({ color: 0xff1a1a });
      this.startLamps.push(red);
      [dark, dark, red, red].forEach((m, row) => {
        const disc = new THREE.Mesh(lamp, m);
        disc.position.set(-depth - 0.36, bottom - 0.25 - row * 0.54, z);
        disc.scale.setScalar(0.66);
        disc.rotation.y = -Math.PI / 2; // face the grid (-x)
        gantry.add(disc);
      });
    }
    gantry.name = "start_gantry";
    return gantry;
  }

  /** Continuous debris fence behind the outer wall of the main straight, one draw call per part. */
  private addCatchFenceRun(group: THREE.Group): void {
    const source = cloneBlenderAsset("catch_fence");
    if (!source) return;
    source.updateMatrixWorld(true);
    const panel = 10.2;
    const frames: THREE.Matrix4[] = [];
    const dummy = new THREE.Object3D();
    for (let m = 14; m <= this.totalLen * 0.09; m += panel) {
      const p = this.pointAtProgress(this.lapFraction(m));
      const o = this.barrierDist + 1.3;
      const x = p.x + p.nx * o, z = p.z + p.nz * o;
      if (this.otherRoadAt(x, z, p, (dy) => Math.abs(dy) < 4)) continue;
      dummy.position.set(x, p.y, z);
      dummy.rotation.set(0, Math.atan2(-p.tz, p.tx), 0); // the panel's long side is its local x
      dummy.updateMatrix();
      frames.push(dummy.matrix.clone());
    }
    const run = new THREE.Group();
    run.name = "catch_fence";
    source.traverse((child) => {
      if (!(child instanceof THREE.Mesh)) return;
      const part = new THREE.InstancedMesh(child.geometry, child.material, frames.length);
      frames.forEach((f, i) => part.setMatrixAt(i, f.clone().multiply(child.matrixWorld)));
      part.computeBoundingSphere();
      run.add(part);
    });
    group.add(run);
  }

  /**
   * Distance boards on the outside of every real braking corner, met in order
   * 150, 100, 50 m. A board that would fall inside the previous corner is left out.
   */
  private addBrakingBoards(group: THREE.Group): void {
    const corners = findCorners(this).filter((c) => c.angle > 1.1);
    const lat = this.halfWidth + this.kerbWidth + 1.4;
    const dummy = new THREE.Object3D();
    for (const dist of [150, 100, 50]) {
      const spots: { x: number; y: number; z: number; yaw: number }[] = [];
      corners.forEach((c, i) => {
        const previous = corners[(i + corners.length - 1) % corners.length];
        const run = (((c.start - previous.end) % this.totalLen) + this.totalLen) % this.totalLen;
        if (run < dist + 10) return;
        const p = this.pointAtProgress(this.lapFraction(c.start - dist));
        const side = -c.inside;
        if (side === -1 && this.pit.inZone(p.progress)) return;
        spots.push({ x: p.x + p.nx * lat * side, y: p.y, z: p.z + p.nz * lat * side, yaw: Math.atan2(-p.tz, p.tx) });
      });
      if (!spots.length) continue;
      const face = PitLane.canvasTex(128, 128, (g, w, h) => {
        g.fillStyle = "#f8fafc";
        g.fillRect(0, 0, w, h);
        g.fillStyle = "#111318";
        g.font = `900 ${h * 0.46}px Arial Black, Arial, sans-serif`;
        g.textAlign = "center";
        g.textBaseline = "middle";
        g.fillText(String(dist), w / 2, h / 2 + 4);
      });
      // the panel is thin along the road (local x), so the number is read on approach
      const panel = new THREE.InstancedMesh(new THREE.BoxGeometry(0.14, 1.1, 1.3),
        new THREE.MeshStandardMaterial({ map: face, roughness: 0.6 }), spots.length);
      const legs = new THREE.InstancedMesh(new THREE.BoxGeometry(0.1, 0.95, 0.9),
        new THREE.MeshStandardMaterial({ color: 0x3f4754, roughness: 0.7 }), spots.length);
      spots.forEach((b, i) => {
        dummy.rotation.set(0, b.yaw, 0);
        for (const [mesh, y] of [[panel, 1.0], [legs, -0.025]] as const) {
          dummy.position.set(b.x, b.y + y, b.z);
          dummy.updateMatrix();
          mesh.setMatrixAt(i, dummy.matrix);
        }
      });
      panel.name = `brake_boards_${dist}`;
      legs.name = `brake_board_legs_${dist}`;
      group.add(panel, legs);
    }
  }

  /**
   * Racing-circuit furniture: start grid boxes, checkered start line, sector & DRS lines,
   * braking-distance boards, tyre barriers in tight corners and team advertising hoardings.
   */
  private addTrackFurniture(group: THREE.Group): void {
    const n = this.points.length;
    const roadW = this.halfWidth - 0.5;
    const quads: RibbonQuad[] = [];

    const strip = (
      progress: number,
      lenM: number,
      latA: number,
      latB: number,
      color: number,
      y = 0.042
    ): void => {
      const pt = this.pointAtProgress(progress);
      const h = lenM * 0.5;
      const P = (lat: number, along: number): [number, number, number] => [
        pt.x + pt.nx * lat + pt.tx * along,
        pt.y + y + pt.slope * along,
        pt.z + pt.nz * lat + pt.tz * along,
      ];
      quads.push({
        p0Left: P(latA, -h),
        p0Right: P(latB, -h),
        p1Right: P(latB, h),
        p1Left: P(latA, h),
        color,
      });
    };

    if (this.isCalendarCircuit()) group.add(this.buildFinishLine());

    // Checkered start/finish line (2 rows of alternating squares); NASCAR venues only
    const squares = this.isCalendarCircuit() ? 0 : 14;
    const sqW = (roadW * 2) / squares;
    for (let row = 0; row < 2; row++) {
      for (let s = 0; s < squares; s++) {
        const col = (s + row) % 2 === 0 ? 0xf8fafc : 0x0b0e14;
        strip(0, 0.9, -roadW + s * sqW, -roadW + (s + 1) * sqW, col, 0.044);
        // shift second row ahead by re-adding at offset progress
      }
    }
    const rowShift = 0.9 / this.totalLen;
    for (let s = 0; s < squares; s++) {
      const col = (s + 1) % 2 === 0 ? 0xf8fafc : 0x0b0e14;
      strip(rowShift, 0.9, -roadW + s * sqW, -roadW + (s + 1) * sqW, col, 0.044);
    }

    // Starting grid boxes, one behind each car's grid slot
    for (let slot = 0; slot < GRID_SLOTS; slot++) {
      const { progress: p, lateral: lat } = gridSlotPosition(slot, this.totalLen);
      strip(p + this.lapFraction(2.6), 0.28, lat - 1.25, lat + 1.25, 0xf8fafc);
      strip(p + this.lapFraction(0.4), 4.2, lat - 1.3, lat - 1.18, 0xf8fafc);
      strip(p + this.lapFraction(0.4), 4.2, lat + 1.18, lat + 1.3, 0xf8fafc);
    }

    // Sector lines (yellow S1/S2, blue S2/S3) and DRS activation lines (green)
    strip(0.333, 0.6, -roadW, roadW, 0xfacc15);
    strip(0.667, 0.6, -roadW, roadW, 0x38bdf8);
    for (const [start] of this.spec.drsZones) {
      const fromLine = Math.min(start, 1 - start) * this.totalLen;
      if (this.isCalendarCircuit() && fromLine < 5) continue; // hidden under the finish line
      strip(start, 0.55, -roadW, roadW, 0x22c55e);
    }

    if (quads.length > 0) {
      const markings = MeshBuilder.createRibbonMesh(quads, 0.7);
      markings.name = "markings";
      group.add(markings);
    }

    const dummy = new THREE.Object3D();

    if (this.isCalendarCircuit()) this.addBrakingBoards(group);

    // NASCAR venues keep their original 100 m / 50 m boards
    const boardSpots: Array<{ x: number; y: number; z: number; yaw: number; red: boolean }> = [];
    let lastBoardArc = -1e9;
    for (let i = 8; i < n; i++) {
      const pt = this.points[i];
      const prev = this.points[i - 8];
      if (!this.isCalendarCircuit() && Math.abs(pt.curvature) > 0.016 && Math.abs(prev.curvature) < 0.006) {
        if (pt.arcLen - lastBoardArc < 160) continue;
        lastBoardArc = pt.arcLen;
        for (const dist of [100, 50]) {
          const bp = this.pointAtProgress((pt.arcLen - dist) / this.totalLen);
          const lat = this.halfWidth + this.kerbWidth + 1.4;
          for (const side of [-1, 1]) {
            if (side === -1 && this.pit.inZone(bp.progress)) continue;
            const bx = bp.x + bp.nx * lat * side;
            const bz = bp.z + bp.nz * lat * side;
            if (this.query(bx, bz).dist < this.halfWidth + 1.0) continue;
            boardSpots.push({
              x: bx,
              y: bp.y,
              z: bz,
              yaw: Math.atan2(-bp.tz, bp.tx),
              red: dist === 50,
            });
          }
        }
      }
    }
    if (boardSpots.length > 0) {
      const boardMesh = new THREE.InstancedMesh(
        new THREE.BoxGeometry(0.18, 1.5, 2.0),
        new THREE.MeshStandardMaterial({ roughness: 0.5, metalness: 0.1 }),
        boardSpots.length
      );
      boardSpots.forEach((b, idx) => {
        dummy.position.set(b.x, b.y + (this.isCalendarCircuit() ? 0.75 : 1.0), b.z);
        dummy.rotation.set(0, b.yaw, 0);
        dummy.updateMatrix();
        boardMesh.setMatrixAt(idx, dummy.matrix);
        boardMesh.setColorAt(idx, new THREE.Color(b.red ? 0xdc2626 : 0xf8fafc));
      });
      boardMesh.instanceMatrix.needsUpdate = true;
      if (boardMesh.instanceColor) boardMesh.instanceColor.needsUpdate = true;
      boardMesh.name = "brake_boards";
      group.add(boardMesh);
    }

    // Tyre barriers in front of the wall in tight corners + advertising hoardings on straights
    const tyreSpots: Array<{ x: number; z: number; y: number }> = [];
    const adSpots: Array<{ x: number; y: number; z: number; yaw: number; colorIdx: number }> = [];
    const gsPositions = (group.userData.grandstandPositions as Array<{ x: number; z: number }> | undefined) ?? [];
    const gsAvoid = (x: number, z: number): boolean => {
      for (const gs of gsPositions) {
        if (Math.hypot(x - gs.x, z - gs.z) < 20) return true;
      }
      return false;
    };
    for (let i = 0; i < n; i += 6) {
      const pt = this.points[i];
      const inPit = this.pit.inZone(pt.progress);
      const tight = Math.abs(pt.curvature) > 0.018;
      const straight = Math.abs(pt.curvature) < 0.004;
      for (const side of [-1, 1]) {
        if (side === -1 && inPit) continue;
        if (tight) {
          const lat = (this.barrierDist - 1.1) * side;
          const tx = pt.x + pt.nx * lat;
          const tz = pt.z + pt.nz * lat;
          // Never place tyre stacks inside overlapping tight-hairpin asphalt or grandstands!
          const tq = this.query(tx, tz);
          if (tq.dist < this.barrierDist - 2.0 || Math.abs(this.pointAtProgress(tq.progress).y - pt.y) > 1.5) continue;
          if (gsAvoid(tx, tz)) continue;
          for (let h = 0; h < 3; h++) {
            tyreSpots.push({ x: tx, z: tz, y: pt.y + 0.3 + h * 0.58 });
          }
        } else if (straight && i % 18 === 0) {
          const lat = (this.barrierDist - 0.5) * side;
          const ax = pt.x + pt.nx * lat;
          const az = pt.z + pt.nz * lat;
          const aq = this.query(ax, az);
          if (aq.dist < this.barrierDist - 1.5 || Math.abs(this.pointAtProgress(aq.progress).y - pt.y) > 1.5) continue;
          if (gsAvoid(ax, az)) continue;
          adSpots.push({
            x: ax,
            y: pt.y,
            z: az,
            yaw: Math.atan2(-pt.tz, pt.tx),
            colorIdx: (i / 18 + (side === 1 ? 1 : 0)) | 0,
          });
        }
      }
    }
    if (tyreSpots.length > 0) {
      const tyreMesh = new THREE.InstancedMesh(
        new THREE.CylinderGeometry(0.62, 0.62, 0.56, 10),
        new THREE.MeshStandardMaterial({ roughness: 0.9, metalness: 0.05 }),
        tyreSpots.length
      );
      tyreMesh.userData.propKind = "tyre_barrier";
      tyreSpots.forEach((t, idx) => {
        dummy.position.set(t.x, t.y, t.z);
        dummy.rotation.set(0, 0, 0);
        dummy.updateMatrix();
        tyreMesh.setMatrixAt(idx, dummy.matrix);
        const band = Math.floor(idx / 9) % 3;
        tyreMesh.setColorAt(
          idx,
          new THREE.Color(band === 0 ? 0x0f1115 : band === 1 ? 0xf8fafc : 0x1d4ed8)
        );
      });
      tyreMesh.instanceMatrix.needsUpdate = true;
      if (tyreMesh.instanceColor) tyreMesh.instanceColor.needsUpdate = true;
      tyreMesh.name = "tyre_barriers";
      group.add(tyreMesh);
    }
    if (adSpots.length > 0) {
      const adMesh = new THREE.InstancedMesh(
        // local x runs along the track (a.yaw), so the long side must be x
        this.isCalendarCircuit() ? new THREE.BoxGeometry(8.0, 1.6, 0.14) : new THREE.BoxGeometry(0.14, 1.6, 8.0),
        new THREE.MeshStandardMaterial({ roughness: 0.45, metalness: 0.1 }),
        adSpots.length
      );
      adSpots.forEach((a, idx) => {
        dummy.position.set(a.x, a.y + (this.isCalendarCircuit() ? 0.8 : 1.0), a.z);
        dummy.rotation.set(0, a.yaw, 0);
        dummy.updateMatrix();
        adMesh.setMatrixAt(idx, dummy.matrix);
        adMesh.setColorAt(idx, new THREE.Color(CAR_CATALOG[a.colorIdx % CAR_CATALOG.length].primaryHex));
      });
      adMesh.instanceMatrix.needsUpdate = true;
      if (adMesh.instanceColor) adMesh.instanceColor.needsUpdate = true;
      adMesh.name = "ad_boards";
      group.add(adMesh);
    }
  }

  public buildRacingLine(): THREE.Mesh {
    const n = this.points.length;
    const quads: RibbonQuad[] = [];
    const lineHalfW = 0.48;

    for (let i = 0; i < n; i++) {
      const p0 = this.points[i];
      const p1 = this.points[(i + 1) % n];
      const look = this.points[(i + 10) % n];
      const sev = Math.min(Math.max(Math.abs(look.curvature) * 16, 0), 1);

      const color =
        sev > 0.45 ? 0xef4444 : sev > 0.2 ? 0xfacc15 : 0x22c55e;

      quads.push({
        p0Left: [p0.x - p0.nx * lineHalfW, p0.y + 0.045, p0.z - p0.nz * lineHalfW],
        p0Right: [p0.x + p0.nx * lineHalfW, p0.y + 0.045, p0.z + p0.nz * lineHalfW],
        p1Right: [p1.x + p1.nx * lineHalfW, p1.y + 0.045, p1.z + p1.nz * lineHalfW],
        p1Left: [p1.x - p1.nx * lineHalfW, p1.y + 0.045, p1.z - p1.nz * lineHalfW],
        color,
      });
    }

    return MeshBuilder.createRibbonMesh(quads, 0.5);
  }

  private addGrandstand(
    group: THREE.Group,
    progress: number,
    side: -1 | 1,
    mats: MaterialLibrary
  ): void {
    const pt = this.pointAtProgress(progress);
    const offset = this.barrierDist + 11;
    const gx = pt.x + pt.nx * offset * side;
    const gz = pt.z + pt.nz * offset * side;
    if (!this.isCalendarCircuit() && this.query(gx, gz).dist < this.barrierDist + 7) return;

    const stand = new THREE.Group();
    stand.position.set(gx, this.isCalendarCircuit() ? this.seat(gx, gz, pt.y) : 0, gz);
    stand.rotation.y = Math.atan2(-pt.tz, pt.tx);

    const concreteMat = mats.standard(0x64748b, 0.85, 0.1);
    const seatMat = mats.standard(this.spec.gantryBannerColor, 0.6, 0.1);
    const roofMat = mats.standard(0xe2e8f0, 0.4, 0.3);

    stand.add(
      MeshBuilder.createBox(28, 3.0, 9, concreteMat, [0, 1.5, 0]),
      MeshBuilder.createBox(27, 2.2, 5.5, seatMat, [0, 3.8, side * 1.4]),
      MeshBuilder.createBox(29, 0.5, 10.5, roofMat, [0, 7.6, side * 0.4])
    );
    stand.name = "grandstand";
    if (this.isCalendarCircuit() && !this.placeClear(stand, progress, side, offset, 0)) return;
    group.add(stand);
  }

  private buildParklandScenery(group: THREE.Group, mats: MaterialLibrary): void {
    const trunkMat = mats.standard(0x5c4033, 0.92, 0.0);
    const pineMat = mats.standard(0x1b4d32, 0.92, 0.0);
    const pineLightMat = mats.standard(0x286342, 0.9, 0.0);
    const nearStructure = group.userData.nearStructure as
      | ((x: number, z: number) => boolean)
      | undefined;

    const placements: Array<{ x: number; y: number; z: number; scale: number }> = [];
    for (let i = 0; i < this.points.length; i += 14) {
      const pt = this.points[i];
      for (const side of [-1, 1]) {
        const dist = this.barrierDist + 13 + ((i * 7) % 16);
        const tx = pt.x + pt.nx * dist * side;
        const tz = pt.z + pt.nz * dist * side;
        if (nearStructure && nearStructure(tx, tz)) continue;
        if (this.query(tx, tz).dist > this.barrierDist + 8) {
          const ty = this.isCalendarCircuit() ? this.groundAt(tx, tz) : this.terrainHeightAt(tx, tz).y;
          const scale = 0.88 + ((i * 11 + (side > 0 ? 3 : 0)) % 5) * 0.08;
          placements.push({ x: tx, y: ty, z: tz, scale });
        }
      }
    }
    if (placements.length === 0) return;

    const dummy = new THREE.Object3D();
    const trunkGeo = new THREE.CylinderGeometry(0.24, 0.42, 2.4, 7);
    const t1Geo = new THREE.ConeGeometry(2.15, 2.8, 8);
    const t2Geo = new THREE.ConeGeometry(1.65, 2.5, 8);
    const t3Geo = new THREE.ConeGeometry(1.05, 2.1, 8);

    const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, placements.length);
    trunks.userData.propKind = "instanced_tree";
    const tier1 = new THREE.InstancedMesh(t1Geo, pineMat, placements.length);
    const tier2 = new THREE.InstancedMesh(t2Geo, pineLightMat, placements.length);
    const tier3 = new THREE.InstancedMesh(t3Geo, pineMat, placements.length);
    trunks.castShadow = true;
    tier1.castShadow = true;
    tier2.castShadow = true;
    tier3.castShadow = true;

    placements.forEach((p, idx) => {
      dummy.scale.setScalar(p.scale);
      dummy.position.set(p.x, p.y + 1.2 * p.scale, p.z);
      dummy.updateMatrix();
      trunks.setMatrixAt(idx, dummy.matrix);

      dummy.position.set(p.x, p.y + 3.0 * p.scale, p.z);
      dummy.updateMatrix();
      tier1.setMatrixAt(idx, dummy.matrix);

      dummy.position.set(p.x, p.y + 4.45 * p.scale, p.z);
      dummy.updateMatrix();
      tier2.setMatrixAt(idx, dummy.matrix);

      dummy.position.set(p.x, p.y + 5.75 * p.scale, p.z);
      dummy.updateMatrix();
      tier3.setMatrixAt(idx, dummy.matrix);
    });
    group.add(trunks, tier1, tier2, tier3);
    group.userData.instancedTreeCount = placements.length;
  }

  private buildDesertTwilightScenery(group: THREE.Group, mats: MaterialLibrary): void {
    const poleMat = mats.standard(0x475569, 0.4, 0.6);
    const lampMat = new THREE.MeshBasicMaterial({ color: 0xfef3c7 });
    const trunkMat = mats.standard(0x78350f, 0.9, 0.0);
    const palmMat = mats.standard(0x3f6212, 0.85, 0.0);
    const nearStructure = group.userData.nearStructure as
      | ((x: number, z: number) => boolean)
      | undefined;

    const lamps: Array<{ x: number; y: number; z: number }> = [];
    const palms: Array<{ x: number; y: number; z: number }> = [];

    for (let i = 0; i < this.points.length; i += 24) {
      const pt = this.points[i];
      const side = (i / 24) % 2 === 0 ? 1 : -1;
      const lx = pt.x + pt.nx * (this.barrierDist + 5) * side;
      const lz = pt.z + pt.nz * (this.barrierDist + 5) * side;
      if ((!nearStructure || !nearStructure(lx, lz)) && this.query(lx, lz).dist > this.barrierDist + 3) {
        lamps.push({ x: lx, y: this.groundAt(lx, lz), z: lz });
      }

      const px = pt.x - pt.nx * (this.barrierDist + 14) * side;
      const pz = pt.z - pt.nz * (this.barrierDist + 14) * side;
      if ((!nearStructure || !nearStructure(px, pz)) && this.query(px, pz).dist > this.barrierDist + 8) {
        palms.push({ x: px, y: this.groundAt(px, pz), z: pz });
      }
    }

    const dummy = new THREE.Object3D();
    // Instanced floodlight poles & lamps (2 draw calls total instead of ~85!)
    if (lamps.length > 0) {
      const poles = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.35, 0.5, 13, 8), poleMat, lamps.length);
      const heads = new THREE.InstancedMesh(new THREE.BoxGeometry(3.4, 0.8, 1.0), lampMat, lamps.length);
      poles.castShadow = true;
      lamps.forEach((p, idx) => {
        dummy.scale.setScalar(1);
        dummy.position.set(p.x, p.y + 6.5, p.z); dummy.updateMatrix(); poles.setMatrixAt(idx, dummy.matrix);
        dummy.position.set(p.x, p.y + 13.2, p.z); dummy.updateMatrix(); heads.setMatrixAt(idx, dummy.matrix);
      });
      group.add(poles, heads);
    }

    // Instanced desert palms (2 draw calls total instead of ~85!)
    if (palms.length > 0) {
      const pTrunks = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.28, 0.45, 6.0, 6), trunkMat, palms.length);
      pTrunks.userData.propKind = "instanced_tree";
      const pCrowns = new THREE.InstancedMesh(new THREE.ConeGeometry(2.6, 2.2, 6), palmMat, palms.length);
      pTrunks.castShadow = true;
      pCrowns.castShadow = true;
      palms.forEach((p, idx) => {
        dummy.scale.setScalar(1);
        dummy.position.set(p.x, p.y + 3.0, p.z); dummy.updateMatrix(); pTrunks.setMatrixAt(idx, dummy.matrix);
        dummy.position.set(p.x, p.y + 6.5, p.z); dummy.updateMatrix(); pCrowns.setMatrixAt(idx, dummy.matrix);
      });
      group.add(pTrunks, pCrowns);
    }

    // Illuminated Yas-style futuristic bridge arch at progress 0.85
    const archPt = this.pointAtProgress(0.85);
    const arch = new THREE.Group();
    arch.position.set(archPt.x, archPt.y, archPt.z);
    arch.rotation.y = Math.atan2(-archPt.tz, archPt.tx);
    const span = this.barrierDist * 2 + 8;
    const archMat = mats.standard(0x1e293b, 0.3, 0.7);
    const neonMat = new THREE.MeshBasicMaterial({ color: 0x22d3ee });
    arch.add(
      MeshBuilder.createBox(2.4, 10.5, 2.4, archMat, [0, 5.25, -span * 0.5]),
      MeshBuilder.createBox(2.4, 10.5, 2.4, archMat, [0, 5.25, span * 0.5]),
      MeshBuilder.createBox(4.0, 2.0, span + 2.4, archMat, [0, 10.0, 0]),
      MeshBuilder.createBox(4.2, 0.45, span + 2.5, neonMat, [0, 9.2, 0], false)
    );
    group.add(arch);
  }

  /** True for the Grand Prix calendar; NASCAR venues keep their original look. */
  private isCalendarCircuit(): boolean {
    return TRACK_PRESETS.some((t) => t.id === this.spec.id);
  }

  private seaEdgeZ(): number {
    if (!this.isCalendarCircuit()) return 146;
    return this.maxZ + this.barrierDist + 40;
  }

  private buildCoastalHarborScenery(group: THREE.Group, mats: MaterialLibrary): void {
    // Sea beyond the southern edge of the circuit
    const seaZ = this.seaEdgeZ();
    const midX = (this.minX + this.maxX) / 2;
    const waterGeo = new THREE.PlaneGeometry(this.maxX - this.minX + 1100, 520);
    const waterMat = new THREE.MeshStandardMaterial({
      color: 0x0369a1,
      roughness: 0.18,
      metalness: 0.55,
    });
    const water = new THREE.Mesh(waterGeo, waterMat);
    water.rotation.x = -Math.PI / 2;
    water.position.set(midX, -1.0, seaZ + 260);
    water.receiveShadow = true;
    group.add(water);

    // Harbor seawall promenade
    group.add(
      MeshBuilder.createBox(this.maxX - this.minX + 900, 3.0, 4, mats.standard(0xcbd5e1, 0.7, 0.1), [midX, -0.8, seaZ])
    );

    // 5 Luxury 3D Yachts anchored in the bay
    const hullMat = mats.standard(0xf8fafc, 0.25, 0.2);
    const deckMat = mats.standard(0x92400e, 0.7, 0.05);
    const cabinMat = mats.standard(0x0f172a, 0.15, 0.7);
    for (let yIdx = 0; yIdx < 5; yIdx++) {
      const yx = midX - 164 + yIdx * 82;
      const yz = seaZ + 30 + (yIdx % 2) * 28;
      if (this.query(yx, yz).dist < this.barrierDist + 10) continue;
      const yacht = new THREE.Group();
      yacht.position.set(yx, -1.0, yz);
      yacht.rotation.y = (yIdx % 2 === 0 ? 1 : -1) * 0.35;
      yacht.add(
        MeshBuilder.createBox(18, 2.2, 5.2, hullMat, [0, 1.0, 0]),
        MeshBuilder.createBox(14, 0.4, 4.4, deckMat, [-0.5, 2.2, 0]),
        MeshBuilder.createBox(8.5, 2.2, 3.6, hullMat, [-1.0, 3.3, 0]),
        MeshBuilder.createBox(4.0, 1.1, 3.7, cabinMat, [1.5, 3.4, 0])
      );
      group.add(yacht);
    }

    // Pastel Mediterranean hillside buildings on the inland side (grounded to terrain)
    const nearStructure = group.userData.nearStructure as
      | ((x: number, z: number) => boolean)
      | undefined;
    const buildingColors = [0xfde68a, 0xfecaca, 0xe2e8f0, 0xfdba74];
    for (let i = 0; i < this.points.length; i += 20) {
      const pt = this.points[i];
      for (const side of [-1, 1]) {
        const bx = pt.x + pt.nx * (this.barrierDist + 18) * side;
        const bz = pt.z + pt.nz * (this.barrierDist + 18) * side;
        if (nearStructure && nearStructure(bx, bz)) continue;
        if (bz < seaZ - 8 && this.query(bx, bz).dist > this.barrierDist + 11) {
          const h = 10 + ((i * 3) % 14);
          const by = this.groundAt(bx, bz);
          const col = buildingColors[(i / 20) % buildingColors.length];
          const b = MeshBuilder.createBox(11, h, 11, mats.standard(col, 0.75, 0.05), [bx, by + h * 0.5, bz]);
          b.userData.propKind = "building";
          group.add(b);
        }
      }
    }
  }

  private buildSakuraHighlandsScenery(group: THREE.Group, mats: MaterialLibrary): void {
    const trunkMat = mats.standard(0x4a3525, 0.92, 0.0);
    const sakuraMat = mats.standard(0xefb4cb, 0.88, 0.0);
    const sakuraDeepMat = mats.standard(0xd992af, 0.9, 0.0);
    const pineMat = mats.standard(0x1b4d32, 0.92, 0.0);
    const pineLightMat = mats.standard(0x286342, 0.9, 0.0);
    const nearStructure = group.userData.nearStructure as
      | ((x: number, z: number) => boolean)
      | undefined;

    const sakuras: Array<{ x: number; y: number; z: number }> = [];
    const pines: Array<{ x: number; y: number; z: number }> = [];

    for (let i = 0; i < this.points.length; i += 14) {
      const pt = this.points[i];
      for (const side of [-1, 1]) {
        const dist = this.barrierDist + 13 + ((i * 5) % 16);
        const tx = pt.x + pt.nx * dist * side;
        const tz = pt.z + pt.nz * dist * side;
        if (nearStructure && nearStructure(tx, tz)) continue;
        if (this.query(tx, tz).dist > this.barrierDist + 8) {
          const ty = this.isCalendarCircuit() ? this.groundAt(tx, tz) : this.terrainHeightAt(tx, tz).y;
          const isSakura = (i / 14 + (side > 0 ? 1 : 0)) % 2 === 0;
          if (isSakura) sakuras.push({ x: tx, y: ty, z: tz });
          else pines.push({ x: tx, y: ty, z: tz });
        }
      }
    }

    const dummy = new THREE.Object3D();
    // Instanced multi-lobe sakura trees (5 draw calls total for entire forest!)
    if (sakuras.length > 0) {
      const sTrunk = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.28, 0.46, 2.7, 7), trunkMat, sakuras.length);
      sTrunk.userData.propKind = "instanced_tree";
      const sCore = new THREE.InstancedMesh(new THREE.SphereGeometry(1.55, 10, 8), sakuraDeepMat, sakuras.length);
      const sL1 = new THREE.InstancedMesh(new THREE.SphereGeometry(1.25, 10, 8), sakuraMat, sakuras.length);
      const sL2 = new THREE.InstancedMesh(new THREE.SphereGeometry(1.2, 10, 8), sakuraMat, sakuras.length);
      const sTop = new THREE.InstancedMesh(new THREE.SphereGeometry(1.05, 10, 8), sakuraMat, sakuras.length);
      sakuras.forEach((p, idx) => {
        dummy.scale.setScalar(1);
        dummy.position.set(p.x, p.y + 1.35, p.z); dummy.updateMatrix(); sTrunk.setMatrixAt(idx, dummy.matrix);
        dummy.position.set(p.x, p.y + 3.4, p.z); dummy.updateMatrix(); sCore.setMatrixAt(idx, dummy.matrix);
        dummy.position.set(p.x + 0.95, p.y + 3.1, p.z + 0.5); dummy.updateMatrix(); sL1.setMatrixAt(idx, dummy.matrix);
        dummy.position.set(p.x - 0.85, p.y + 3.25, p.z - 0.55); dummy.updateMatrix(); sL2.setMatrixAt(idx, dummy.matrix);
        dummy.position.set(p.x + 0.25, p.y + 4.15, p.z - 0.35); dummy.updateMatrix(); sTop.setMatrixAt(idx, dummy.matrix);
      });
      group.add(sTrunk, sCore, sL1, sL2, sTop);
    }

    // Instanced multi-tiered evergreen pines (4 draw calls total!)
    if (pines.length > 0) {
      const pTrunk = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.24, 0.42, 2.4, 7), trunkMat, pines.length);
      pTrunk.userData.propKind = "instanced_tree";
      const pT1 = new THREE.InstancedMesh(new THREE.ConeGeometry(2.15, 2.8, 8), pineMat, pines.length);
      const pT2 = new THREE.InstancedMesh(new THREE.ConeGeometry(1.65, 2.5, 8), pineLightMat, pines.length);
      const pT3 = new THREE.InstancedMesh(new THREE.ConeGeometry(1.05, 2.1, 8), pineMat, pines.length);
      pines.forEach((p, idx) => {
        dummy.scale.setScalar(1);
        dummy.position.set(p.x, p.y + 1.2, p.z); dummy.updateMatrix(); pTrunk.setMatrixAt(idx, dummy.matrix);
        dummy.position.set(p.x, p.y + 3.1, p.z); dummy.updateMatrix(); pT1.setMatrixAt(idx, dummy.matrix);
        dummy.position.set(p.x, p.y + 4.55, p.z); dummy.updateMatrix(); pT2.setMatrixAt(idx, dummy.matrix);
        dummy.position.set(p.x, p.y + 5.85, p.z); dummy.updateMatrix(); pT3.setMatrixAt(idx, dummy.matrix);
      });
      group.add(pTrunk, pT1, pT2, pT3);
    }
    group.userData.instancedTreeCount = sakuras.length + pines.length;

    // Distant 3D mountain ring
    const mtnMat = mats.standard(0x475569, 0.95, 0.0);
    const snowMat = mats.standard(0xf8fafc, 0.8, 0.0);
    // The ring encircles the whole circuit, however large it is.
    const midX = (this.minX + this.maxX) / 2;
    const midZ = (this.minZ + this.maxZ) / 2;
    const ring = Math.max(415, Math.hypot(this.maxX - this.minX, this.maxZ - this.minZ) / 2 + 260);
    for (let k = 0; k < 18; k++) {
      const angle = (k / 18) * Math.PI * 2;
      const rad = ring + (k % 3) * 28;
      const mx = midX + Math.cos(angle) * rad;
      const mz = midZ + Math.sin(angle) * rad;
      const h = 65 + (k % 4) * 22;
      group.add(
        MeshBuilder.createCone(52, h, 6, mtnMat, [mx, h * 0.5, mz], 0, false),
        MeshBuilder.createCone(18, h * 0.34, 6, snowMat, [mx, h * 0.84, mz], 0, false)
      );
    }

    // 3D Ferris Wheel landmark outside back straight
    const fwPt = this.pointAtProgress(0.6);
    const fx = fwPt.x - fwPt.nx * (this.barrierDist + 32);
    const fz = fwPt.z - fwPt.nz * (this.barrierDist + 32);
    if (this.query(fx, fz).dist > this.barrierDist + 20) {
      const wheelMat = mats.standard(0xe2e8f0, 0.35, 0.6);
      const podMat = mats.standard(0xe11d48, 0.4, 0.2);
      const wheel = new THREE.Group();
      wheel.position.set(fx, 0, fz);
      wheel.add(
        MeshBuilder.createBox(1.5, 22, 1.5, wheelMat, [0, 11, -2]),
        MeshBuilder.createBox(1.5, 22, 1.5, wheelMat, [0, 11, 2]),
        MeshBuilder.createTorus(18, 0.55, 8, 28, Math.PI * 2, wheelMat, [0, 22, 0], [0, 0, 0])
      );
      for (let g = 0; g < 10; g++) {
        const a = (g / 10) * Math.PI * 2;
        wheel.add(
          MeshBuilder.createBox(2.2, 2.2, 2.2, podMat, [Math.cos(a) * 18, 22 + Math.sin(a) * 18, 0])
        );
      }
      group.add(wheel);
    }
  }
}
