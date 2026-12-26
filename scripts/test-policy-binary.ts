import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PolicyRunner } from "../src/game/autonomousAI/PolicyRunner";
import { decodePolicyBinary } from "../src/game/autonomousAI/policyBinary";
import { AUTONOMOUS_ACTION_DIM, AUTONOMOUS_F1_OBS_DIM, AUTONOMOUS_SCHEMA_VERSION, obsDimForCategory, type AutonomousPolicyWeights } from "../src/game/autonomousAI/types";
import { observations } from "./policyObservations";

const read = (dir: string) => {
  const bin = readFileSync(join(dir, "policy_weights.bin"));
  const meta = JSON.parse(readFileSync(join(dir, "policy_meta.json"), "utf8"));
  return { bin, meta, weights: decodePolicyBinary(meta, new Uint8Array(bin).buffer) };
};

const run = (weights: unknown, category: AutonomousPolicyWeights["category"]) => {
  const runner = new PolicyRunner();
  const res = runner.loadWeights(weights);
  assert.equal(res.ok, true, res.error ?? "");
  return observations(obsDimForCategory(category)).map((obs) => Array.from(runner.infer(category, obs).output!));
};

const close = (got: number[][], want: number[][], label: string) =>
  want.forEach((row, i) => row.forEach((v, k) => assert.ok(Math.abs(got[i][k] - v) < 1e-5, `${label} obs ${i} out ${k}`)));

// 1. JSON -> the real Python converter -> binary gives the same outputs as the JSON.
const root = mkdtempSync(join(tmpdir(), "policy-"));
try {
  const float = (i: number) => Math.fround(Math.sin(i * 12.9898) * 0.3);
  const matrix = (rows: number, cols: number) =>
    Array.from({ length: rows }, (_, r) => Array.from({ length: cols }, (_, c) => float(r * cols + c + 1)));
  const json: AutonomousPolicyWeights = {
    schemaVersion: AUTONOMOUS_SCHEMA_VERSION, category: "f1", version: "test", obsDim: AUTONOMOUS_F1_OBS_DIM, actionDim: AUTONOMOUS_ACTION_DIM,
    layers: [
      { type: "linear", weight: matrix(16, AUTONOMOUS_F1_OBS_DIM), bias: matrix(1, 16)[0] },
      { type: "tanh" },
      { type: "linear", weight: matrix(AUTONOMOUS_ACTION_DIM, 16), bias: matrix(1, AUTONOMOUS_ACTION_DIM)[0] },
      { type: "tanh_head", n: 3 },
    ],
  };
  mkdirSync(join(root, "f1"));
  writeFileSync(join(root, "f1", "policy_weights.json"), JSON.stringify(json));
  execFileSync("python3", ["rl_ai/policy_binary.py", root], { stdio: "pipe" });
  close(run(read(join(root, "f1")).weights, "f1"), run(json, "f1"), "round trip");
  console.log("ok  : binary inference matches JSON inference");
  assert.throws(() => decodePolicyBinary(read(join(root, "f1")).meta, new ArrayBuffer(8)), /expected/);
  console.log("ok  : truncated weights are rejected");
} finally {
  rmSync(root, { recursive: true, force: true });
}

// 2. The shipped weights still give the outputs recorded from the original JSON files.
const reference = JSON.parse(readFileSync("scripts/fixtures/policy_reference.json", "utf8"));
for (const category of ["f1", "gt", "nascar", "rally"] as const) {
  const { bin, weights } = read(`public/models/ai/${category}`);
  const outputs = run(weights, category);
  if (createHash("sha256").update(bin).digest("hex") !== reference[category].sha256) {
    console.log(`skip: ${category} weights were retrained since the reference was recorded`);
    continue;
  }
  close(outputs, reference[category].outputs, category);
  console.log(`ok  : ${category} matches its original JSON outputs`);
}
