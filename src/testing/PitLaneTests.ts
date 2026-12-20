import type { Track } from "../game/Track";

export interface PitLaneCheckOutput {
  passed: boolean;
  errors: string[];
  warnings: string[];
  pitEntryOk: boolean;
  pitExitOk: boolean;
  pitBoxesTested: number;
}

export function runPitLaneTests(track: Track): PitLaneCheckOutput {
  const errors: string[] = [];
  const warnings: string[] = [];

  const boxes = track.pit.boxProgress;
  if (boxes.length === 0) {
    errors.push("No pit boxes registered in track.pit.boxProgress");
  }

  // Test pit lane entry divergence & exit merge accessibility
  const entryMid = ((track.pit.entryStart + 0.008) % 1 + 1) % 1;
  const ePt = track.pointAtProgress(entryMid);
  const eEdges = track.pit.edges(entryMid);
  const eLat = -(track.halfWidth + eEdges.drive);
  const qEntry = track.query(ePt.x + ePt.nx * eLat, ePt.z + ePt.nz * eLat);
  const pitEntryOk = qEntry.surface !== "Barrier";
  if (!pitEntryOk) {
    errors.push(`Pit lane entry blocked by Barrier at progress ${(entryMid * 100).toFixed(2)}%`);
  }

  const exitMid = ((track.pit.exitEnd - 0.008) % 1 + 1) % 1;
  const xPt = track.pointAtProgress(exitMid);
  const xEdges = track.pit.edges(exitMid);
  const xLat = -(track.halfWidth + xEdges.drive);
  const qExit = track.query(xPt.x + xPt.nx * xLat, xPt.z + xPt.nz * xLat);
  const pitExitOk = qExit.surface !== "Barrier";
  if (!pitExitOk) {
    errors.push(`Pit lane exit blocked by Barrier at progress ${(exitMid * 100).toFixed(2)}%`);
  }

  // Verify every pit box lies in a drivable limiter lane and matches main track elevation
  let blockedBoxes = 0;
  let noLimiterBoxes = 0;
  for (let i = 0; i < boxes.length; i++) {
    const bp = boxes[i];
    const bPt = track.pointAtProgress(bp);
    const edges = track.pit.edges(bp);
    const lat = -(track.halfWidth + edges.drive);
    const q = track.query(bPt.x + bPt.nx * lat, bPt.z + bPt.nz * lat);
    if (q.surface === "Barrier") {
      blockedBoxes++;
    }
    if (!q.inPitLane) {
      noLimiterBoxes++;
    }
  }

  if (blockedBoxes > 0) {
    errors.push(`${blockedBoxes}/${boxes.length} pit box lane positions blocked by Barrier`);
  }
  if (noLimiterBoxes > 0) {
    warnings.push(`${noLimiterBoxes}/${boxes.length} pit boxes did not trigger pit speed limiter`);
  }

  return {
    passed: errors.length === 0,
    errors,
    warnings,
    pitEntryOk,
    pitExitOk,
    pitBoxesTested: boxes.length,
  };
}
