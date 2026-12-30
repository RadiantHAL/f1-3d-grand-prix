#!/usr/bin/env bun
/**
 * Full-Scene 1-Lap Visual Placement Inspector runner (`bun run qa:inspect -- <trackId>`).
 */
import path from "path";

const ROOT = path.resolve(import.meta.dir, "..");
const args = process.argv.slice(2);
const trackId = args.find((a) => !a.startsWith("-"));
if (!trackId) {
  console.error("Usage: bun scripts/qa_inspect.ts <trackId> [--discipline <d>] [--timeout <sec>]");
  process.exit(1);
}
const extra = args.filter((a) => a !== trackId);
const proc = Bun.spawnSync(
  ["bun", path.join(ROOT, "scripts", "ai_track_qa.ts"), trackId, "--inspect", ...extra],
  { cwd: ROOT, stdout: "inherit", stderr: "inherit" }
);
process.exit(proc.exitCode ?? 1);
