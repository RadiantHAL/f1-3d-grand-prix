import type { Track } from "../Track";

/**
 * Minimum-curvature racing line computed from the track geometry, plus a
 * reference speed profile. Used by training, lap recording and in-game inference
 * so that all three measure "distance from the line" the same way.
 */
export interface LinePoint {
  x: number;
  z: number;
  /** Signed offset from the centre line along the track normal (+ = driver's right). */
  offset: number;
  /** Signed curvature in 1/m (+ = turning right). */
  curvature: number;
  /** Reference speed: cornering limit plus braking distance. */
  speed: number;
  braking: boolean;
  apex: boolean;
}

export interface RacingLine {
  points: LinePoint[];
  /** Average spacing in metres of track progress between two points. */
  step: number;
  length: number;
}

const EDGE_MARGIN_M = 2.2;
const REF_TOP_SPEED = 84;
const REF_BRAKE = 55;
/** Curvature above which the straight is considered over. */
export const STRAIGHT_CURVATURE = 0.006;

const cache = new WeakMap<Track, RacingLine>();

export function getRacingLine(track: Track): RacingLine {
  let line = cache.get(track);
  if (!line) {
    line = buildRacingLine(track);
    cache.set(track, line);
  }
  return line;
}

function buildRacingLine(track: Track): RacingLine {
  const n = Math.max(64, Math.round(track.totalLen / 4));
  const centre = Array.from({ length: n }, (_, i) => track.pointAtProgress(i / n));
  const limit = Math.max(1, track.halfWidth - EDGE_MARGIN_M);
  const off = new Float64Array(n);
  const px = (i: number): number => centre[i].x + centre[i].nx * off[i];
  const pz = (i: number): number => centre[i].z + centre[i].nz * off[i];

  // Coarse-to-fine relaxation of the squared second difference (bending energy).
  for (const s of [24, 16, 8, 4, 2, 1]) {
    for (let it = 0; it < 250; it++) {
      for (let i = 0; i < n; i++) {
        const a = (i - 2 * s + 4 * n) % n;
        const b = (i - s + 2 * n) % n;
        const c = (i + s) % n;
        const d = (i + 2 * s) % n;
        const tx = (4 * (px(b) + px(c)) - (px(a) + px(d))) / 6;
        const tz = (4 * (pz(b) + pz(c)) - (pz(a) + pz(d))) / 6;
        const want = (tx - centre[i].x) * centre[i].nx + (tz - centre[i].z) * centre[i].nz;
        off[i] = Math.max(-limit, Math.min(limit, off[i] + 0.8 * (want - off[i])));
      }
    }
  }

  const step = track.totalLen / n;
  const points: LinePoint[] = centre.map((_, i) => ({
    x: px(i),
    z: pz(i),
    offset: off[i],
    curvature: 0,
    speed: REF_TOP_SPEED,
    braking: false,
    apex: false,
  }));

  const k = 3; // curvature stencil, ~12 m either side
  let length = 0;
  for (let i = 0; i < n; i++) {
    const p0 = points[(i - k + n) % n];
    const p1 = points[i];
    const p2 = points[(i + k) % n];
    const ax = p1.x - p0.x;
    const az = p1.z - p0.z;
    const bx = p2.x - p1.x;
    const bz = p2.z - p1.z;
    const turn = Math.atan2(ax * bz - az * bx, ax * bx + az * bz);
    p1.curvature = turn / Math.max(1e-3, (Math.hypot(ax, az) + Math.hypot(bx, bz)) / 2);
    const next = points[(i + 1) % n];
    length += Math.hypot(next.x - p1.x, next.z - p1.z);
  }

  for (const p of points) {
    // Fastest speed at which the car's yaw rate (see Car.update) can follow the arc.
    const curv = Math.abs(p.curvature);
    let v = REF_TOP_SPEED;
    while (v > 18 && v * curv > 2.3 * (1 - Math.min(v / 130, 0.35))) v -= 1;
    p.speed = v;
  }
  for (let pass = 0; pass < 2; pass++) {
    for (let i = n - 1; i >= 0; i--) {
      const next = points[(i + 1) % n];
      const reach = Math.sqrt(next.speed * next.speed + 2 * REF_BRAKE * step);
      if (reach < points[i].speed) {
        points[i].speed = reach;
        points[i].braking = true;
      }
    }
  }
  for (let i = 0; i < n; i++) {
    const c = Math.abs(points[i].curvature);
    if (c < 0.01) continue;
    let peak = true;
    for (let j = -8; j <= 8 && peak; j++) {
      const o = Math.abs(points[(i + j + n) % n].curvature);
      if (o > c || (o === c && j < 0)) peak = false;
    }
    points[i].apex = peak;
  }
  return { points, step, length };
}

export function lineIndex(line: RacingLine, progress: number): number {
  const n = line.points.length;
  return Math.floor((((progress % 1) + 1) % 1) * n) % n;
}

export function lineAhead(line: RacingLine, progress: number, metres: number): LinePoint {
  const n = line.points.length;
  return line.points[(lineIndex(line, progress) + Math.round(metres / line.step)) % n];
}

/** Metres until the next braking point, and until the next corner. */
export function distancesAhead(line: RacingLine, progress: number): { brake: number; straight: number } {
  const n = line.points.length;
  const from = lineIndex(line, progress);
  const max = Math.min(n - 1, Math.round(400 / line.step));
  let brake = -1;
  let straight = -1;
  for (let j = 0; j <= max && (brake < 0 || straight < 0); j++) {
    const p = line.points[(from + j) % n];
    if (brake < 0 && p.braking) brake = j * line.step;
    if (straight < 0 && Math.abs(p.curvature) > STRAIGHT_CURVATURE) straight = j * line.step;
  }
  return { brake: brake < 0 ? 400 : brake, straight: straight < 0 ? 400 : straight };
}
