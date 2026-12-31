import type { Track } from "../game/Track";

export interface GroundCheckOutput {
  passed: boolean;
  errors: string[];
  warnings: string[];
  maxGroundDeltaM: number;
  maxWheelStepM: number;
}

/**
 * Verifies track.query(x, z).y matches actual rendered road/kerb/gravel surface height
 * within ±0.015 m (so cars neither float nor sink into the track), and checks 4-wheel
 * contact continuity across straights, corners, hills, and kerbs.
 */
export function runVehicleGroundTests(track: Track): GroundCheckOutput {
  const errors: string[] = [];
  const warnings: string[] = [];

  const samples = 48;
  let maxDelta = 0;
  let maxWheelStep = 0;
  let badSlopeCount = 0;
  let sinkFloatCount = 0;

  const halfWb = 1.8; // 3.6 m F1 wheelbase
  const halfTr = 0.81; // 1.62 m track width

  for (let s = 0; s < samples; s++) {
    const p = s / samples;
    const pt = track.pointAtProgress(p);

    // Test centerline asphalt, left kerb, right kerb
    const offsets = [0, -(track.halfWidth - 0.1), track.halfWidth - 0.1];
    for (const off of offsets) {
      const sx = pt.x + pt.nx * off;
      const sz = pt.z + pt.nz * off;
      const q = track.query(sx, sz);

      if (!Number.isFinite(q.y) || !Number.isFinite(q.slope)) {
        badSlopeCount++;
        continue;
      }

      // Compare against actual rendered surface Y at the car's projected station (q.progress)
      const ptQ = track.pointAtProgress(q.progress);
      // banked corners tilt the surface across the road
      const lift = track.bankLift(q.progress, (sx - q.closestX) * q.nx + (sz - q.closestZ) * q.nz);
      const expectedY =
        q.surface === "Kerb"
          ? ptQ.y + lift + 0.03
          : q.surface === "Gravel"
            ? ptQ.y + lift + 0.015
            : q.surface === "Asphalt"
              ? ptQ.y + lift + 0.02
              : q.y;

      const delta = Math.abs(q.y - expectedY);
      maxDelta = Math.max(maxDelta, delta);
      if (delta > 0.015) {
        sinkFloatCount++;
      }
    }

    // 4-wheel contact patch continuity around car footprint
    const wheels = [
      track.query(pt.x + pt.tx * halfWb - pt.nx * halfTr, pt.z + pt.tz * halfWb - pt.nz * halfTr).y,
      track.query(pt.x + pt.tx * halfWb + pt.nx * halfTr, pt.z + pt.tz * halfWb + pt.nz * halfTr).y,
      track.query(pt.x - pt.tx * halfWb - pt.nx * halfTr, pt.z - pt.tz * halfWb - pt.nz * halfTr).y,
      track.query(pt.x - pt.tx * halfWb + pt.nx * halfTr, pt.z - pt.tz * halfWb + pt.nz * halfTr).y,
    ].map((y, i) => y - track.bankLift(pt.progress, i % 2 ? halfTr : -halfTr));
    const minW = Math.min(...wheels);
    const maxW = Math.max(...wheels);
    const step = maxW - minW;
    maxWheelStep = Math.max(maxWheelStep, step);
    const maxStepErr =
      track.spec.disciplines?.includes("NASCAR") && track.totalLen < 1200 ? 0.95 : 0.65;
    if (step > maxStepErr) {
      errors.push(`Severe wheel height step (${step.toFixed(2)} m) at progress ${(p * 100).toFixed(1)}%`);
    }
  }

  if (badSlopeCount > 0) {
    errors.push(`${badSlopeCount} sample(s) returned non-finite ground Y or slope`);
  }
  if (sinkFloatCount > 0) {
    errors.push(
      `Vehicle grounding mismatch at ${sinkFloatCount} sample(s): query.y deviates from rendered road/kerb by max ${(maxDelta * 100).toFixed(1)} cm`
    );
  }
  if (maxWheelStep > 0.45 && maxWheelStep <= 0.65) {
    warnings.push(`Steep wheel-to-wheel grade delta (${maxWheelStep.toFixed(2)} m)`);
  }

  return {
    passed: errors.length === 0,
    errors,
    warnings,
    maxGroundDeltaM: Number(maxDelta.toFixed(4)),
    maxWheelStepM: Number(maxWheelStep.toFixed(4)),
  };
}
