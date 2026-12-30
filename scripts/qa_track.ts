#!/usr/bin/env bun
/**
 * Full per-track QA runner: runs Blender car sweep + Full-Scene AI Inspect (1-lap + pit + HTML/WebM report).
 * Usage: bun scripts/qa_track.ts <trackId> [--discipline <d>] [--no-pit]
 */
import path from "path";

const ROOT = path.resolve(import.meta.dir, "..");
const args = process.argv.slice(2);
const trackId = args.find((a) => !a.startsWith("-"));
if (!trackId) {
  console.error("Usage: bun scripts/qa_track.ts <trackId> [--discipline <d>] [--no-pit]");
  process.exit(1);
}

const extraArgs = args.filter((a) => a !== trackId);

console.log(`\n=== TRACK QA: ${trackId} (1/2 Blender Sweep) ===`);
const sweepProc = Bun.spawnSync(["bun", path.join(ROOT, "scripts", "qa_sweep.ts"), trackId], {
  cwd: ROOT,
  stdout: "inherit",
  stderr: "inherit",
});
const sweepPass = (sweepProc.exitCode ?? 1) === 0;

console.log(`\n=== TRACK QA: ${trackId} (2/2 Full-Scene AI Inspect + Video/HTML) ===`);
const driveProc = Bun.spawnSync(["bun", path.join(ROOT, "scripts", "ai_track_qa.ts"), trackId, "--inspect", ...extraArgs], {
  cwd: ROOT,
  stdout: "inherit",
  stderr: "inherit",
});
const drivePass = (driveProc.exitCode ?? 1) === 0;

console.log("\n=== TRACK QA SUMMARY ===");
console.log(`  Track          : ${trackId}`);
console.log(`  Blender Sweep  : ${sweepPass ? "PASS" : "FAIL"} (qa_reports/${trackId}/blender_sweep.json)`);
console.log(`  AI Inspect     : ${drivePass ? "PASS" : "FAIL"} (qa_reports/${trackId}/placement_report.html)`);
console.log(`  Overall Status : ${sweepPass && drivePass ? "PASS" : "FAIL"}`);
if (sweepPass && drivePass) {
  console.log(`  Lock Command   : bun run qa:lock -- ${trackId}`);
}
process.exit(sweepPass && drivePass ? 0 : 1);
