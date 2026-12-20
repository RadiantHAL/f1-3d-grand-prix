import type { Track } from "../game/Track";

export interface CollisionCheckOutput {
  passed: boolean;
  errors: string[];
  warnings: string[];
}

export function runCollisionTests(track: Track): CollisionCheckOutput {
  const errors: string[] = [];
  const warnings: string[] = [];

  let centerlineBarriers = 0;
  let missingRightBarriers = 0;
  let missingLeftBarriers = 0;

  const samples = 24;
  for (let i = 0; i < samples; i++) {
    const p = i / samples;
    const pt = track.pointAtProgress(p);

    // Centerline must never report Barrier
    const qCenter = track.query(pt.x, pt.z);
    if (qCenter.surface === "Barrier") {
      centerlineBarriers++;
    }

    // Far outer right (+normal) must always report Barrier
    const offOut = track.barrierDist + 2.5;
    const qRight = track.query(pt.x + pt.nx * offOut, pt.z + pt.nz * offOut);
    if (qRight.surface !== "Barrier") {
      missingRightBarriers++;
    }

    // Far outer left (-normal): allow pit lane opening if in pit zone
    const inPit = track.pit.inZone(p);
    if (!inPit) {
      const qLeft = track.query(pt.x - pt.nx * offOut, pt.z - pt.nz * offOut);
      if (qLeft.surface !== "Barrier") {
        missingLeftBarriers++;
      }
    }
  }

  if (centerlineBarriers > 0) {
    errors.push(`Centerline falsely blocked by Barrier at ${centerlineBarriers} station(s)`);
  }
  if (missingRightBarriers > 0) {
    warnings.push(`Right barrier missing/open at ${missingRightBarriers} sample(s) (tight hairpin overlap possible)`);
  }
  if (missingLeftBarriers > 0) {
    warnings.push(`Left barrier missing/open at ${missingLeftBarriers} non-pit sample(s)`);
  }

  return {
    passed: errors.length === 0,
    errors,
    warnings,
  };
}
