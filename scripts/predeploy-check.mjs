#!/usr/bin/env node
/**
 * Pre-deploy gate: build + automated test suite + CodeRabbit CLI review.
 * Fails (exit 1) on build failure, any test failure, skipped/errored CodeRabbit review,
 * or any CodeRabbit `critical` / `major` finding.
 *
 * Usage:
 *   node scripts/predeploy-check.mjs
 *   node scripts/predeploy-check.mjs --coderabbit-only
 */
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const coderabbitOnly = process.argv.includes("--coderabbit-only");

const TESTS = [
  "test:pitstop",
  "test:tracks",
  "test:surface",
  "test:clearance",
  "test:ai-laps",
  "test:damage",
  "test:racecontrol",
  "test:engineer",
  "test:tyres",
  "test:weather",
  "test:career",
];

function resolveCoderabbit() {
  const pathCheck = spawnSync("which", ["coderabbit"], { encoding: "utf8" });
  const candidates = [
    pathCheck.status === 0 ? pathCheck.stdout.trim() : "",
    "/opt/homebrew/bin/coderabbit",
    "/usr/local/bin/coderabbit",
    path.join(os.homedir(), ".local", "bin", "coderabbit"),
  ].filter(Boolean);

  for (const candidate of candidates) {
    try {
      if (fs.existsSync(candidate)) {
        return fs.realpathSync(candidate);
      }
    } catch {
      // Try next candidate
    }
  }
  return null;
}

function runNpm(script) {
  console.log(`\n==> npm run ${script}`);
  const res = spawnSync("npm", ["run", script], { stdio: "inherit" });
  if (res.status !== 0) {
    console.error(`\n[FAIL] npm run ${script} exited with code ${res.status ?? 1}`);
    return false;
  }
  return true;
}

function hasOriginMainDiff() {
  const res = spawnSync("git", ["diff", "--quiet", "origin/main..HEAD"], { stdio: "ignore" });
  return res.status === 1;
}

function runCodeRabbit() {
  const cli = resolveCoderabbit();
  if (!cli) {
    console.error("[FAIL] CodeRabbit CLI not found. Install from https://docs.coderabbit.ai/cli");
    return false;
  }

  const scopeArgs = hasOriginMainDiff() ? ["--base", "origin/main"] : ["--uncommitted"];
  console.log(`\n==> CodeRabbit review (${scopeArgs.join(" ")}, fresh --gate major)`);
  const res = spawnSync(cli, ["review", "--agent", "--gate", "major", ...scopeArgs], {
    encoding: "utf8",
    maxBuffer: 20 * 1024 * 1024,
  });

  if (res.error) {
    console.error(`[FAIL] Could not launch CodeRabbit CLI: ${res.error.message}`);
    return false;
  }

  const lines = `${res.stdout ?? ""}`.split(/\r?\n/).filter((l) => l.trim().startsWith("{"));
  const findings = [];
  const errors = [];
  let completeEvent = null;

  for (const line of lines) {
    let ev;
    try {
      ev = JSON.parse(line);
    } catch {
      continue;
    }
    if (ev.type === "finding" || (ev.severity && (ev.fileName || ev.comment))) {
      findings.push(ev);
    } else if (ev.type === "complete") {
      completeEvent = ev;
    } else if (ev.type === "error") {
      errors.push(ev);
      console.error(`[FAIL] CodeRabbit error: ${ev.message ?? JSON.stringify(ev)}`);
    }
  }

  if (res.stderr?.trim()) {
    console.error(res.stderr.trim());
  }

  if (errors.length > 0) {
    console.error(`[FAIL] CodeRabbit emitted ${errors.length} error event(s).`);
    return false;
  }

  if (!completeEvent) {
    console.error(`[FAIL] CodeRabbit did not return a completion event (exit ${res.status ?? 1}).`);
    return false;
  }

  if (completeEvent.status !== "review_completed") {
    console.error(`[FAIL] CodeRabbit review status: ${completeEvent.status ?? "unknown"}`);
    return false;
  }

  if (completeEvent.outcome && completeEvent.outcome !== "completed") {
    console.error(`[FAIL] CodeRabbit review outcome: ${completeEvent.outcome}`);
    return false;
  }

  if (Number(completeEvent.unreviewedFileCount ?? 0) > 0) {
    console.error(`[FAIL] CodeRabbit left ${completeEvent.unreviewedFileCount} file(s) unreviewed.`);
    return false;
  }

  const blocking = [];
  if (findings.length > 0) {
    console.log(`\nCodeRabbit findings (${findings.length}):`);
    for (const f of findings) {
      const sev = String(f.severity ?? "info").toLowerCase();
      const loc = f.fileName ? `${f.fileName}${f.startLine ? `:${f.startLine}` : ""}` : "unknown";
      const summary = String(f.comment ?? f.title ?? "").split("\n")[0].slice(0, 180);
      console.log(`  [${sev}] ${loc} — ${summary}`);
      if (sev === "critical" || sev === "major") blocking.push(f);
    }
  }

  if (res.status === 2 || blocking.length > 0) {
    console.error(`\n[BLOCK] ${blocking.length} critical/major CodeRabbit finding(s) must be fixed before deploy (exit ${res.status ?? 2}).`);
    return false;
  }

  if (res.status !== 0) {
    console.error(`[FAIL] CodeRabbit exited with status ${res.status ?? 1}.`);
    return false;
  }

  console.log(findings.length === 0 ? "[PASS] CodeRabbit completed with 0 findings." : "\n[PASS] CodeRabbit completed with no critical/major findings.");
  return true;
}

let ok = true;
if (!coderabbitOnly) {
  ok = runNpm("build");
  if (ok) {
    for (const t of TESTS) {
      if (!runNpm(t)) {
        ok = false;
        break;
      }
    }
  }
}

if (ok) {
  ok = runCodeRabbit();
}

process.exit(ok ? 0 : 1);
