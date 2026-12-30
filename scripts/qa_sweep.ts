#!/usr/bin/env bun
/**
 * Wrapper around headless Blender car-sweep QA (`blender/qa_track_sweep.py`).
 * Usage: bun scripts/qa_sweep.ts <trackId>
 */
import path from "path";

const BLENDER_BIN = process.env.BLENDER_BIN || "/Applications/Blender.app/Contents/MacOS/Blender";
const ROOT = path.resolve(import.meta.dir, "..");

const trackId = process.argv.slice(2).find((a) => !a.startsWith("-"));
if (!trackId) {
  console.error("Usage: bun scripts/qa_sweep.ts <trackId>");
  process.exit(1);
}

const proc = Bun.spawnSync(
  [
    BLENDER_BIN,
    "--background",
    "--python-exit-code",
    "1",
    "--python",
    path.join(ROOT, "blender", "qa_track_sweep.py"),
    "--",
    "--track",
    trackId,
  ],
  {
    cwd: ROOT,
    stdout: "inherit",
    stderr: "inherit",
  }
);

process.exit(proc.exitCode ?? 1);
