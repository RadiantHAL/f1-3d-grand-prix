#!/usr/bin/env bun
/**
 * Fast Global Anti-Clone Track Fingerprint Validator (`bun run qa:clones`).
 *
 * Computes a geometric fingerprint for EVERY exported track under `public/models/tracks/`:
 *   { trackId, totalLengthMeters, boundingBoxRatio, turnCount, elevationRange, curvatureSignature[64] }
 * Compares every pair and fails non-zero with `CLONED_TRACK_DETECTED` if ANY two distinct
 * tracks exceed 90% similarity.
 */
import fs from "fs";
import path from "path";

interface TrackFingerprint {
  trackId: string;
  relPath: string;
  totalLengthMeters: number;
  boundingBoxRatio: number;
  turnCount: number;
  elevationRange: number;
  maxBankingDeg: number;
  surface: string;
  curvatureSignature: number[];
}

const ROOT = path.resolve(import.meta.dir, "..");
const TRACKS_ROOT = path.join(ROOT, "public", "models", "tracks");
const SIMILARITY_THRESHOLD = 0.90;

function extractPts(meta: any): Array<[number, number, number]> {
  const src = Array.isArray(meta.spline) && meta.spline.length >= 8
    ? meta.spline
    : Array.isArray(meta.racingLine) && meta.racingLine.length >= 8
      ? meta.racingLine
      : Array.isArray(meta.checkpoints) && meta.checkpoints.length >= 4
        ? meta.checkpoints
        : [];
  return src.map((item: any) => {
    const p = Array.isArray(item) ? item : item.pos;
    return [Number(p[0]) || 0, Number(p[1]) || 0, Number(p[2]) || 0];
  });
}

function computeFingerprint(metaPath: string): TrackFingerprint | null {
  const meta = JSON.parse(fs.readFileSync(metaPath, "utf-8"));
  const pts = extractPts(meta);
  if (pts.length < 8) return null;

  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity, minZ = Infinity, maxZ = -Infinity;
  let arcLen = 0;
  for (let i = 0; i < pts.length; i++) {
    const [x, y, z] = pts[i];
    minX = Math.min(minX, x); maxX = Math.max(maxX, x);
    minY = Math.min(minY, y); maxY = Math.max(maxY, y);
    minZ = Math.min(minZ, z); maxZ = Math.max(maxZ, z);
    const [nx, ny, nz] = pts[(i + 1) % pts.length];
    arcLen += Math.hypot(nx - x, ny - y, nz - z);
  }
  const dx = Math.max(maxX - minX, 1);
  const dz = Math.max(maxZ - minZ, 1);
  const boundingBoxRatio = Math.max(dx, dz) / Math.min(dx, dz);
  const totalLengthMeters = Number(meta.lengthMeters || meta.measuredLengthMeters || arcLen) || arcLen;
  const elevationRange = Number(meta.elevationDeltaM ?? (maxY - minY)) || (maxY - minY);

  // Resample 64 signed curvature samples along closed loop
  const N = 64;
  const sig: number[] = [];
  let turnCount = Number(meta.turns || (Array.isArray(meta.corners) ? meta.corners.length : 0)) || 0;
  let rawTurnPeaks = 0;
  for (let i = 0; i < N; i++) {
    const idx = Math.floor((i / N) * pts.length);
    const p0 = pts[(idx - 2 + pts.length) % pts.length];
    const p1 = pts[idx];
    const p2 = pts[(idx + 2) % pts.length];
    const ax = p1[0] - p0[0], az = p1[2] - p0[2];
    const bx = p2[0] - p1[0], bz = p2[2] - p1[2];
    const la = Math.hypot(ax, az), lb = Math.hypot(bx, bz);
    if (la < 1e-4 || lb < 1e-4) { sig.push(0); continue; }
    const cross = (ax * bz - az * bx) / (la * lb);
    const dot = Math.max(-1, Math.min(1, (ax * bx + az * bz) / (la * lb)));
    const ang = Math.atan2(cross, dot);
    sig.push(Math.abs(ang));
    if (Math.abs(ang) > 0.25) rawTurnPeaks++;
  }
  if (turnCount <= 0) turnCount = Math.max(2, Math.round(rawTurnPeaks / 2));

  // Normalize signature to unit L2 norm
  const norm = Math.sqrt(sig.reduce((s, v) => s + v * v, 0)) || 1;
  const curvatureSignature = sig.map((v) => v / norm);

  return {
    trackId: String(meta.id || path.basename(metaPath, "_meta.json")),
    relPath: path.relative(TRACKS_ROOT, path.dirname(metaPath)),
    totalLengthMeters: Math.round(totalLengthMeters * 10) / 10,
    boundingBoxRatio: Math.round(boundingBoxRatio * 1000) / 1000,
    turnCount,
    elevationRange: Math.round(elevationRange * 10) / 10,
    maxBankingDeg: Number(meta.maxBankingDeg ?? 0),
    surface: String(meta.surface || "asphalt"),
    curvatureSignature,
  };
}

function bestCurvCosine(a: number[], b: number[]): number {
  const N = a.length;
  let best = 0;
  for (let shift = 0; shift < N; shift += 2) {
    let fwd = 0, rev = 0;
    for (let i = 0; i < N; i++) {
      const bi = (i + shift) % N;
      const ri = (N - 1 - i + shift) % N;
      fwd += a[i] * b[bi];
      rev += a[i] * b[ri];
    }
    best = Math.max(best, fwd, rev);
  }
  return Math.max(0, Math.min(1, best));
}

function similarity(a: TrackFingerprint, b: TrackFingerprint): number {
  const lenSim = Math.min(a.totalLengthMeters, b.totalLengthMeters) / Math.max(a.totalLengthMeters, b.totalLengthMeters, 1);
  const bboxSim = Math.min(a.boundingBoxRatio, b.boundingBoxRatio) / Math.max(a.boundingBoxRatio, b.boundingBoxRatio, 1);
  const turnSim = Math.min(a.turnCount, b.turnCount) / Math.max(a.turnCount, b.turnCount, 1);
  const elevDenom = Math.max(a.elevationRange, b.elevationRange, 5);
  const elevSim = Math.max(0, 1 - Math.abs(a.elevationRange - b.elevationRange) / elevDenom);
  const curvSim = bestCurvCosine(a.curvatureSignature, b.curvatureSignature);
  const bankDenom = Math.max(a.maxBankingDeg, b.maxBankingDeg, 10);
  const bankSim = Math.max(0, 1 - Math.abs(a.maxBankingDeg - b.maxBankingDeg) / bankDenom);
  const surfSim = a.surface === b.surface ? 1 : 0;
  return 0.22 * lenSim + 0.13 * bboxSim + 0.12 * turnSim + 0.08 * elevSim + 0.30 * curvSim + 0.09 * bankSim + 0.06 * surfSim;
}

function walkMetaFiles(dir: string, out: string[] = []): string[] {
  if (!fs.existsSync(dir)) return out;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) walkMetaFiles(full, out);
    else if (e.name.endsWith("_meta.json")) out.push(full);
  }
  return out;
}

function main() {
  const args = process.argv.slice(2);
  const onlyTrack = args.find((a) => !a.startsWith("-"))?.toLowerCase();
  const files = walkMetaFiles(TRACKS_ROOT).sort();
  const fps: TrackFingerprint[] = [];
  for (const f of files) {
    const fp = computeFingerprint(f);
    if (fp) fps.push(fp);
  }

  const clones: Array<{ a: string; b: string; sim: number; lenA: number; lenB: number }> = [];
  for (let i = 0; i < fps.length; i++) {
    for (let j = i + 1; j < fps.length; j++) {
      const a = fps[i], b = fps[j];
      if (a.trackId === b.trackId) continue;
      if (onlyTrack && a.trackId !== onlyTrack && b.trackId !== onlyTrack) continue;
      const sim = similarity(a, b);
      if (sim > SIMILARITY_THRESHOLD) {
        clones.push({ a: a.trackId, b: b.trackId, sim, lenA: a.totalLengthMeters, lenB: b.totalLengthMeters });
      }
    }
  }

  console.log(`[ANTI-CLONE AUDIT] Scanned ${fps.length} exported tracks (threshold ${(SIMILARITY_THRESHOLD * 100).toFixed(0)}%)`);
  if (clones.length === 0) {
    console.log("  PASS — 0 CLONED_TRACK_DETECTED pairs found!");
    return;
  }
  console.error(`  FAIL — ${clones.length} CLONED_TRACK_DETECTED pair(s):`);
  clones.sort((x, y) => y.sim - x.sim);
  for (const c of clones.slice(0, 40)) {
    console.error(`    [CLONE ${(c.sim * 100).toFixed(1)}%] ${c.a} (${c.lenA}m)  <==>  ${c.b} (${c.lenB}m)`);
  }
  process.exit(1);
}

main();
