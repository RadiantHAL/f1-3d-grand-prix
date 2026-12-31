import * as THREE from "three";
import type { Track } from "../game/Track";

export interface GeometryCheckOutput {
  passed: boolean;
  errors: string[];
  warnings: string[];
  seamGapM: number;
  elevationMinM: number;
  elevationMaxM: number;
  elevationDeltaM: number;
  maxGradePct: number;
}

export function runTrackGeometryTests(track: Track, root: THREE.Group): GeometryCheckOutput {
  const errors: string[] = [];
  const warnings: string[] = [];

  if (track.points.length < 40) {
    errors.push(`Insufficient centerline points (${track.points.length} < 40)`);
  }
  const minLengthM = track.spec.disciplines?.includes("NASCAR") ? 600 : 1000;
  if (track.totalLen < minLengthM) {
    errors.push(`Track length too short (${track.totalLen.toFixed(1)} m < ${minLengthM} m)`);
  }
  if (track.halfWidth < 5.5) {
    errors.push(`Road halfWidth too narrow (${track.halfWidth.toFixed(2)} m < 5.5 m)`);
  }
  if (track.barrierDist <= track.halfWidth + track.kerbWidth + 0.5) {
    errors.push(
      `Barrier distance (${track.barrierDist.toFixed(2)} m) overlaps road+kerb (${(track.halfWidth + track.kerbWidth).toFixed(2)} m)`
    );
  }

  let nanPoints = 0;
  let minY = Infinity;
  let maxY = -Infinity;
  let maxGradePct = 0;
  let maxSegLen = 0;

  for (let i = 0; i < track.points.length; i++) {
    const p = track.points[i];
    if (
      !Number.isFinite(p.x) ||
      !Number.isFinite(p.y) ||
      !Number.isFinite(p.z) ||
      !Number.isFinite(p.tx) ||
      !Number.isFinite(p.tz) ||
      !Number.isFinite(p.nx) ||
      !Number.isFinite(p.nz)
    ) {
      nanPoints++;
      continue;
    }
    minY = Math.min(minY, p.y);
    maxY = Math.max(maxY, p.y);

    const next = track.points[(i + 1) % track.points.length];
    const horiz = Math.hypot(next.x - p.x, next.z - p.z);
    const dy = Math.abs(next.y - p.y);
    maxSegLen = Math.max(maxSegLen, horiz);
    if (horiz > 0.25) {
      const gradePct = (dy / horiz) * 100;
      maxGradePct = Math.max(maxGradePct, gradePct);
    }
  }

  if (nanPoints > 0) {
    errors.push(`Found ${nanPoints} NaN/Infinity centerline sample(s)`);
  }

  const pFirst = track.points[0];
  const pLast = track.points[track.points.length - 1];
  const seamGapM = Math.hypot(pFirst.x - pLast.x, pFirst.y - pLast.y, pFirst.z - pLast.z);
  if (seamGapM > 6.5) {
    errors.push(`Closed-loop seam gap too large (${seamGapM.toFixed(2)} m > 6.5 m)`);
  }
  if (maxSegLen > 12.0) {
    warnings.push(`Sparse centerline segment detected (${maxSegLen.toFixed(2)} m)`);
  }
  if (maxGradePct > 25.0) {
    errors.push(`Extreme vertical road grade (${maxGradePct.toFixed(1)}% > 25%)`);
  } else if (maxGradePct > 18.0) {
    warnings.push(`Steep road grade (${maxGradePct.toFixed(1)}%)`);
  }

  // Validate built Three.js geometry meshes
  let meshCount = 0;
  let invalidVerts = 0;
  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    meshCount++;
    const pos = obj.geometry.getAttribute("position");
    if (!pos) return;
    const arr = pos.array as ArrayLike<number>;
    for (let i = 0; i < arr.length; i++) {
      if (!Number.isFinite(arr[i])) {
        invalidVerts++;
        if (invalidVerts >= 5) break;
      }
    }
  });

  if (meshCount < 4) {
    errors.push(`Missing track meshes (only ${meshCount} found; expected road/kerb/gravel/walls)`);
  }
  if (invalidVerts > 0) {
    errors.push(`Detected ${invalidVerts}+ NaN/Infinity vertices in rendered geometry`);
  }

  return {
    passed: errors.length === 0,
    errors,
    warnings,
    seamGapM: Number(seamGapM.toFixed(3)),
    elevationMinM: Number.isFinite(minY) ? Number(minY.toFixed(2)) : 0,
    elevationMaxM: Number.isFinite(maxY) ? Number(maxY.toFixed(2)) : 0,
    elevationDeltaM: Number.isFinite(maxY - minY) ? Number((maxY - minY).toFixed(2)) : 0,
    maxGradePct: Number(maxGradePct.toFixed(2)),
  };
}
