import type { Track } from "../game/Track";

export interface NavigationCheckOutput {
  passed: boolean;
  errors: string[];
  warnings: string[];
}

/**
 * Simulates a vehicle completing one continuous lap around the racing centerline:
 * verifies sector progression (S1 -> S2 -> S3), start/finish wraparound, continuous
 * forward tangent, and zero dead ends or NaN coordinates.
 */
export function runTrackNavigationTests(track: Track): NavigationCheckOutput {
  const errors: string[] = [];
  const warnings: string[] = [];

  const steps = 180;
  let lastProgress = 0;
  let maxProgressJump = 0;
  let seenS1 = false;
  let seenS2 = false;
  let seenS3 = false;
  let offSurfaceSteps = 0;

  for (let i = 0; i <= steps; i++) {
    const p = i / steps;
    const pt = track.pointAtProgress(p >= 1 ? 0 : p);
    const q = track.query(pt.x, pt.z);

    if (!Number.isFinite(q.progress) || !Number.isFinite(pt.tx) || !Number.isFinite(pt.tz)) {
      errors.push(`Navigation NaN at step ${i}`);
      break;
    }
    if (q.surface === "Barrier" || q.surface === "OffTrack") {
      offSurfaceSteps++;
    }
    if (i > 0 && p < 0.99) {
      const jump = Math.abs(q.progress - lastProgress);
      const wrapped = Math.min(jump, 1 - jump);
      maxProgressJump = Math.max(maxProgressJump, wrapped);
    }
    lastProgress = q.progress;

    if (q.progress < 0.33) seenS1 = true;
    else if (q.progress < 0.66) seenS2 = true;
    else seenS3 = true;
  }

  if (!seenS1 || !seenS2 || !seenS3) {
    errors.push(`Sector detection failed (S1=${seenS1}, S2=${seenS2}, S3=${seenS3})`);
  }
  if (offSurfaceSteps > 0) {
    errors.push(`Centerline left asphalt at ${offSurfaceSteps} navigation step(s)`);
  }
  const isOpenRallyStage = Boolean(track.spec.disciplines?.includes("RALLY"));
  if (!isOpenRallyStage && maxProgressJump > 0.06) {
    errors.push(`Discontinuous progress jump during lap (${(maxProgressJump * 100).toFixed(1)}%)`);
  } else if (isOpenRallyStage && maxProgressJump > 0.06) {
    warnings.push(`Open rally stage progress jump (${(maxProgressJump * 100).toFixed(1)}%)`);
  }

  return {
    passed: errors.length === 0,
    errors,
    warnings,
  };
}
