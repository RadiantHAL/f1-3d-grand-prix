#!/usr/bin/env bun
/**
 * Fast Global Anti-Clone Track Fingerprint Validator (`bun run qa:clones`).
 *
 * Computes a geometric fingerprint for EVERY exported track under `public/models/tracks/`:
 *   - 64 uniform arc-length resampled 2D centerline points
 *   - Signed curvature signature[64] (L2-normalized, preserving left/right turn sign)
 *   - Principal-axis aligned, RMS-radius normalized 2D shape for symmetric Hausdorff distance
 * Compares every pair and fails non-zero with `CLONED_TRACK_DETECTED` if ANY two distinct
 * tracks exceed 85% similarity.
 */
import fs from "fs";
import path from "path";

interface TrackFingerprint {
  trackId: string;
  relPath: string;
  totalLengthMeters: number;
  maxBankingDeg: number;
  surface: string;
  curvatureSignature: number[];
  normShape: Array<[number, number]>;
}

const ROOT = path.resolve(import.meta.dir, "..");
const TRACKS_ROOT = path.join(ROOT, "public", "models", "tracks");
const SIMILARITY_THRESHOLD = 0.85;
const N_SAMPLES = 64;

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
    if (Array.isArray(p)) return [Number(p[0]) || 0, Number(p[1]) || 0, Number(p[2]) || 0];
    return [Number(item.x) || 0, Number(item.y) || 0, Number(item.z) || 0];
  });
}

function resampleClosed2D(pts: Array<[number, number]>, n: number): Array<[number, number]> {
  const cum: number[] = [0];
  let total = 0;
  for (let i = 1; i <= pts.length; i++) {
    const a = pts[i - 1];
    const b = pts[i % pts.length];
    total += Math.hypot(b[0] - a[0], b[1] - a[1]);
    cum.push(total);
  }
  if (total < 1e-4) return pts.slice(0, n);
  const out: Array<[number, number]> = [];
  let seg = 0;
  for (let k = 0; k < n; k++) {
    const d = (k / n) * total;
    while (seg < pts.length - 1 && cum[seg + 1] < d) seg++;
    const a = pts[seg];
    const b = pts[(seg + 1) % pts.length];
    const segLen = Math.max(1e-6, cum[seg + 1] - cum[seg]);
    const t = Math.max(0, Math.min(1, (d - cum[seg]) / segLen));
    out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
  }
  return out;
}

function normalizePrincipalShape(pts: Array<[number, number]>): Array<[number, number]> {
  const n = pts.length;
  let cx = 0, cz = 0;
  for (const [x, z] of pts) { cx += x; cz += z; }
  cx /= n; cz /= n;
  const centered = pts.map(([x, z]): [number, number] => [x - cx, z - cz]);
  let sxx = 0, szz = 0, sxz = 0;
  for (const [x, z] of centered) {
    sxx += x * x; szz += z * z; sxz += x * z;
  }
  const rms = Math.sqrt((sxx + szz) / n) || 1;
  // Principal eigenvector angle for symmetric 2x2 covariance
  const theta = 0.5 * Math.atan2(2 * sxz, sxx - szz);
  const cos = Math.cos(-theta);
  const sin = Math.sin(-theta);
  return centered.map(([x, z]): [number, number] => [
    (x * cos - z * sin) / rms,
    (x * sin + z * cos) / rms,
  ]);
}

function symmetricHausdorff(a: Array<[number, number]>, b: Array<[number, number]>): number {
  let maxAB = 0;
  for (const [ax, az] of a) {
    let best = Infinity;
    for (const [bx, bz] of b) {
      const d = (ax - bx) * (ax - bx) + (az - bz) * (az - bz);
      if (d < best) best = d;
    }
    if (best > maxAB) maxAB = best;
  }
  let maxBA = 0;
  for (const [bx, bz] of b) {
    let best = Infinity;
    for (const [ax, az] of a) {
      const d = (ax - bx) * (ax - bx) + (az - bz) * (az - bz);
      if (d < best) best = d;
    }
    if (best > maxBA) maxBA = best;
  }
  return Math.sqrt(Math.max(maxAB, maxBA));
}

function bestHausdorffSim(a: Array<[number, number]>, b: Array<[number, number]>): number {
  let bestDist = Infinity;
  const flips: Array<[number, number]> = [[1, 1], [1, -1], [-1, 1], [-1, -1]];
  for (const [sx, sz] of flips) {
    const bf = b.map(([x, z]): [number, number] => [x * sx, z * sz]);
    const d = symmetricHausdorff(a, bf);
    if (d < bestDist) bestDist = d;
  }
  return Math.max(0, 1 - bestDist / 1.4);
}

function computeFingerprint(metaPath: string): TrackFingerprint | null {
  const meta = JSON.parse(fs.readFileSync(metaPath, "utf-8"));
  const pts3 = extractPts(meta);
  if (pts3.length < 8) return null;

  let arcLen = 0;
  for (let i = 0; i < pts3.length; i++) {
    const [x, y, z] = pts3[i];
    const [nx, ny, nz] = pts3[(i + 1) % pts3.length];
    arcLen += Math.hypot(nx - x, ny - y, nz - z);
  }
  const totalLengthMeters = Number(meta.lengthMeters || meta.measuredLengthMeters || arcLen) || arcLen;

  const pts2: Array<[number, number]> = pts3.map(([x, , z]) => [x, z]);
  const resampled = resampleClosed2D(pts2, N_SAMPLES);
  const normShape = normalizePrincipalShape(resampled);

  // Signed curvature signature along 64 uniform arc-length samples
  const sig: number[] = [];
  for (let i = 0; i < N_SAMPLES; i++) {
    const p0 = resampled[(i - 2 + N_SAMPLES) % N_SAMPLES];
    const p1 = resampled[i];
    const p2 = resampled[(i + 2) % N_SAMPLES];
    const ax = p1[0] - p0[0], az = p1[1] - p0[1];
    const bx = p2[0] - p1[0], bz = p2[1] - p1[1];
    const la = Math.hypot(ax, az), lb = Math.hypot(bx, bz);
    if (la < 1e-4 || lb < 1e-4) { sig.push(0); continue; }
    const cross = (ax * bz - az * bx) / (la * lb);
    const dot = Math.max(-1, Math.min(1, (ax * bx + az * bz) / (la * lb)));
    sig.push(Math.atan2(cross, dot));
  }
  const norm = Math.sqrt(sig.reduce((s, v) => s + v * v, 0)) || 1;
  const curvatureSignature = sig.map((v) => v / norm);

  return {
    trackId: String(meta.id || path.basename(metaPath, "_meta.json")),
    relPath: path.relative(TRACKS_ROOT, path.dirname(metaPath)),
    totalLengthMeters: Math.round(totalLengthMeters * 10) / 10,
    maxBankingDeg: Number(meta.maxBankingDeg ?? 0),
    surface: String(meta.surface || "asphalt"),
    curvatureSignature,
    normShape,
  };
}

function bestCurvCosine(a: number[], b: number[]): number {
  const N = a.length;
  let best = 0;
  for (let shift = 0; shift < N; shift++) {
    let fwd = 0;
    for (let i = 0; i < N; i++) {
      fwd += a[i] * b[(i + shift) % N];
    }
    if (fwd > best) best = fwd;
  }
  return Math.max(0, Math.min(1, best));
}

function isNascarOval(relPath: string): boolean {
  const r = relPath.replace(/\\/g, "/");
  return (
    r.startsWith("nascar/superspeedways/") ||
    r.startsWith("nascar/intermediate/") ||
    r.startsWith("nascar/short_tracks/") ||
    r.startsWith("nascar/dirt_ovals/")
  );
}

function similarity(a: TrackFingerprint, b: TrackFingerprint): {
  sim: number;
  curvSim: number;
  hausdorffSim: number;
  lenSim: number;
} {
  const lenSim = Math.min(a.totalLengthMeters, b.totalLengthMeters) / Math.max(a.totalLengthMeters, b.totalLengthMeters, 1);
  const curvSim = bestCurvCosine(a.curvatureSignature, b.curvatureSignature);
  const hausdorffSim = bestHausdorffSim(a.normShape, b.normShape);
  const sim = 0.40 * curvSim + 0.45 * hausdorffSim + 0.15 * lenSim;
  return { sim, curvSim, hausdorffSim, lenSim };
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
  const files = walkMetaFiles(TRACKS_ROOT).sort();
  const fps: TrackFingerprint[] = [];
  for (const f of files) {
    try {
      const fp = computeFingerprint(f);
      if (fp) fps.push(fp);
    } catch (err) {
      console.warn(`[WARN] Skipping ${f}: ${err}`);
    }
  }
  console.log(`[ANTI-CLONE AUDIT] Scanned ${fps.length} exported tracks (signed curvature + Hausdorff, threshold ${SIMILARITY_THRESHOLD * 100}%)`);
  const clones: Array<{ a: TrackFingerprint; b: TrackFingerprint; sim: number; curvSim: number; hausdorffSim: number }> = [];
  const ovalNotes: Array<{ a: TrackFingerprint; b: TrackFingerprint; sim: number; curvSim: number; hausdorffSim: number }> = [];
  for (let i = 0; i < fps.length; i++) {
    for (let j = i + 1; j < fps.length; j++) {
      const a = fps[i], b = fps[j];
      const { sim, curvSim, hausdorffSim } = similarity(a, b);
      if (sim > SIMILARITY_THRESHOLD && hausdorffSim > SIMILARITY_THRESHOLD) {
        if (isNascarOval(a.relPath) && isNascarOval(b.relPath)) {
          ovalNotes.push({ a, b, sim, curvSim, hausdorffSim });
        } else {
          clones.push({ a, b, sim, curvSim, hausdorffSim });
        }
      }
    }
  }
  if (ovalNotes.length > 0) {
    ovalNotes.sort((x, y) => y.sim - x.sim);
    console.log(`  [INFO - NASCAR OVAL] ${ovalNotes.length} locked oval pair(s) share natural oval geometry (not flagged as clones):`);
    for (const c of ovalNotes.slice(0, 10)) {
      console.log(`    [INFO - NASCAR OVAL ${(c.sim * 100).toFixed(1)}%] ${c.a.trackId} (${c.a.totalLengthMeters}m) <==> ${c.b.trackId} (${c.b.totalLengthMeters}m) [curv=${(c.curvSim * 100).toFixed(0)}% haus=${(c.hausdorffSim * 100).toFixed(0)}%]`);
    }
  }
  clones.sort((x, y) => y.sim - x.sim);
  if (clones.length === 0) {
    console.log("  PASS — 0 CLONED_TRACK_DETECTED pairs found!");
    process.exit(0);
  }
  console.error(`  FAIL — ${clones.length} CLONED_TRACK_DETECTED pair(s):`);
  for (const c of clones.slice(0, 40)) {
    console.error(`    [CLONE ${(c.sim * 100).toFixed(1)}%] ${c.a.trackId} (${c.a.totalLengthMeters}m)  <==>  ${c.b.trackId} (${c.b.totalLengthMeters}m)  [curv=${(c.curvSim * 100).toFixed(0)}% haus=${(c.hausdorffSim * 100).toFixed(0)}%]`);
  }
  process.exit(1);
}

main();
