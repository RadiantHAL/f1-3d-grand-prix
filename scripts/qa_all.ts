#!/usr/bin/env bun
/**
 * Runs headless AI QA across tracks listed in `blender/track_locks.json`.
 * Usage: bun scripts/qa_all.ts [--discipline f1|gt|endurance|rally|nascar] [--limit <n>]
 */
import fs from "fs";
import path from "path";

const ROOT = path.resolve(import.meta.dir, "..");
const LOCKS_PATH = path.join(ROOT, "blender", "track_locks.json");

const args = process.argv.slice(2);
let discipline = "";
let limit = Infinity;
for (let i = 0; i < args.length; i++) {
  if (args[i] === "--discipline" && args[i + 1]) discipline = args[++i].toLowerCase();
  if (args[i] === "--limit" && args[i + 1]) limit = Math.max(1, Number(args[++i]) || 1);
}

const data = JSON.parse(fs.readFileSync(LOCKS_PATH, "utf-8"));
let entries: Array<{ trackId: string; path: string }> = Object.values(data.tracks || {});
if (discipline) {
  entries = entries.filter((e) => e.path.includes(`/tracks/${discipline}/`));
}
entries = entries.slice(0, limit);

console.log(`[QA ALL] Testing ${entries.length} track(s)...`);
const results: Array<{ trackId: string; status: "PASS" | "FAIL" }> = [];
for (const entry of entries) {
  const proc = Bun.spawnSync(["bun", path.join(ROOT, "scripts", "ai_track_qa.ts"), entry.trackId], {
    cwd: ROOT,
    stdout: "inherit",
    stderr: "inherit",
  });
  results.push({ trackId: entry.trackId, status: (proc.exitCode ?? 1) === 0 ? "PASS" : "FAIL" });
}

const passed = results.filter((r) => r.status === "PASS").length;
const failed = results.length - passed;
console.log(`\n=== QA ALL SUMMARY: ${passed} PASS / ${failed} FAIL (${results.length} total) ===`);
for (const r of results) {
  console.log(`  [${r.status}] ${r.trackId}`);
}
process.exit(failed === 0 ? 0 : 1);
