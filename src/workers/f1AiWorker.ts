/**
 * Client-side Web Worker running batched `[22, 32]` (+ `[22, 32]` GRU hidden state)
 * Driver and `[11, 24]` Team Strategist inference via `onnxruntime-web` (`wasm`), with:
 * - Strict `schemaVersion` validation (`v2.0.0` GRU default, automatic rollback to `archive/v1` `v1.0.0`)
 * - Adaptive frame-time budget / automatic stride (`stride = 1..4`)
 * - Deterministic seeded PRNG replay & per-car GRU hidden-state resets
 * - Zero-crash automatic fallback to `src/ai/f1AiController.ts`
 */
import * as ort from "onnxruntime-web/wasm";
import {
  F1_AI_ACT_DIM,
  F1_AI_NUM_CARS,
  F1_AI_NUM_TEAMS,
  F1_AI_OBS_DIM,
  F1_AI_TEAM_ACT_DIM,
  F1_AI_TEAM_OBS_DIM,
  computeFallbackDriverActions,
  createSeededRng,
  decodeDriverActions,
  validateAiSchema,
  type F1AiSchema,
  type F1DifficultyTier,
} from "../ai/f1AiController";

export interface AiWorkerInitMessage {
  type: "init";
  schemaUrl?: string;
  seed?: number;
  difficulty?: F1DifficultyTier;
  budgetMs?: number;
}

export interface AiWorkerStepMessage {
  type: "step";
  obs: Float32Array;
  teamObs?: Float32Array;
  difficulty?: F1DifficultyTier;
  substep?: number;
  /** Reset all GRU hidden states (true) or specific car indices (Uint8Array length 22). */
  resetHidden?: boolean | Uint8Array;
}

export interface AiWorkerResponse {
  type: "ready" | "actions" | "error";
  backend?: "ONNX-WASM" | "FALLBACK";
  schemaVersion?: string;
  reason?: string;
  actions?: Float32Array;
  teamActions?: Float32Array;
  strategyConfidence?: Float32Array;
  inferMs?: number;
  stride?: number;
}

let driverSession: ort.InferenceSession | null = null;
let teamSession: ort.InferenceSession | null = null;
let activeSchema: F1AiSchema | null = null;
let hiddenState: Float32Array | null = null;
let hiddenDim = 0;
let backend: "ONNX-WASM" | "FALLBACK" = "FALLBACK";
let rng = createSeededRng(1337);
let difficulty: F1DifficultyTier = "HARD";
let budgetMs = 4.5;
let stride = 1;
let rollingMs = 0;
let lastActions: Float32Array | null = null;
let lastTeamActions: Float32Array | null = null;
let lastStrategyConfidence: Float32Array | null = null;

async function tryLoadSchema(schemaUrl: string): Promise<F1AiSchema> {
  const resp = await fetch(schemaUrl);
  if (!resp.ok) throw new Error(`HTTP ${resp.status} fetching ${schemaUrl}`);
  const parsed = validateAiSchema(await resp.json());
  if (!parsed.ok) throw new Error(parsed.reason);

  ort.env.wasm.numThreads = 1;
  const drv = await ort.InferenceSession.create(parsed.schema.driver.modelPath, {
    executionProviders: ["wasm"],
  });
  const tm = await ort.InferenceSession.create(parsed.schema.team.modelPath, {
    executionProviders: ["wasm"],
  });
  driverSession = drv;
  teamSession = tm;
  activeSchema = parsed.schema;
  if (parsed.schema.driver.hiddenInputName && parsed.schema.driver.hiddenOutputName && parsed.schema.driver.hiddenShape) {
    hiddenDim = parsed.schema.driver.hiddenShape[1];
    hiddenState = new Float32Array(F1_AI_NUM_CARS * hiddenDim);
  } else {
    hiddenDim = 0;
    hiddenState = null;
  }
  return parsed.schema;
}

async function initWorker(msg: AiWorkerInitMessage): Promise<AiWorkerResponse> {
  if (typeof msg.seed === "number") rng = createSeededRng(msg.seed);
  if (msg.difficulty) difficulty = msg.difficulty;
  if (typeof msg.budgetMs === "number") budgetMs = Math.max(1.0, msg.budgetMs);

  const primaryUrl = msg.schemaUrl ?? "/models/ai/f1_ai_schema_v2.json";
  const rollbackUrl = "/models/ai/archive/v1/f1_ai_schema.json";
  try {
    const loaded = await tryLoadSchema(primaryUrl);
    backend = "ONNX-WASM";
    return { type: "ready", backend, schemaVersion: loaded.schemaVersion };
  } catch (primaryErr) {
    if (primaryUrl !== rollbackUrl) {
      try {
        const rb = await tryLoadSchema(rollbackUrl);
        backend = "ONNX-WASM";
        return {
          type: "ready",
          backend,
          schemaVersion: rb.schemaVersion,
          reason: `Rolled back to v1: ${primaryErr instanceof Error ? primaryErr.message : String(primaryErr)}`,
        };
      } catch {
        // Fall through to deterministic heuristic fallback
      }
    }
    driverSession = null;
    teamSession = null;
    activeSchema = null;
    hiddenState = null;
    hiddenDim = 0;
    backend = "FALLBACK";
    return {
      type: "ready",
      backend,
      reason: primaryErr instanceof Error ? primaryErr.message : String(primaryErr),
    };
  }
}

async function stepWorker(msg: AiWorkerStepMessage): Promise<AiWorkerResponse> {
  const diff = msg.difficulty ?? difficulty;
  const substep = msg.substep ?? 0;

  // Frame-time budget adaptive stride: reuse last batched actions on skipped substeps
  if (stride > 1 && lastActions && substep % stride !== 0) {
    return {
      type: "actions",
      backend,
      actions: lastActions,
      teamActions: lastTeamActions ?? undefined,
      inferMs: 0,
      stride,
    };
  }

  const t0 = performance.now();
  let actions: Float32Array;
  let teamActions: Float32Array | undefined;
  let strategyConfidence: Float32Array | undefined;

  if (backend === "ONNX-WASM" && driverSession && activeSchema) {
    try {
      const obsTensor = new ort.Tensor("float32", msg.obs, [F1_AI_NUM_CARS, F1_AI_OBS_DIM]);
      const feeds: Record<string, ort.Tensor> = { [activeSchema.driver.inputName]: obsTensor };
      const useGru =
        Boolean(activeSchema.driver.hiddenInputName && activeSchema.driver.hiddenOutputName && hiddenState && hiddenDim > 0);
      if (useGru && hiddenState && activeSchema.driver.hiddenInputName) {
        if (msg.resetHidden === true) {
          hiddenState.fill(0);
        } else if (msg.resetHidden instanceof Uint8Array) {
          for (let i = 0; i < Math.min(F1_AI_NUM_CARS, msg.resetHidden.length); i++) {
            if (msg.resetHidden[i]) hiddenState.fill(0, i * hiddenDim, (i + 1) * hiddenDim);
          }
        }
        feeds[activeSchema.driver.hiddenInputName] = new ort.Tensor("float32", hiddenState, [F1_AI_NUM_CARS, hiddenDim]);
      }

      const drvRes = await driverSession.run(feeds);
      const rawOut = drvRes[activeSchema.driver.outputName].data as Float32Array;
      let hasNan = false;
      for (let i = 0; i < rawOut.length; i++) {
        if (!Number.isFinite(rawOut[i])) {
          hasNan = true;
          break;
        }
      }
      if (useGru && hiddenState && activeSchema.driver.hiddenOutputName) {
        const hOut = drvRes[activeSchema.driver.hiddenOutputName].data as Float32Array;
        for (let i = 0; i < hOut.length; i++) {
          if (!Number.isFinite(hOut[i])) {
            hasNan = true;
            break;
          }
        }
        if (!hasNan && hOut.length === hiddenState.length) hiddenState.set(hOut);
      }
      if (hasNan || rawOut.length !== F1_AI_NUM_CARS * F1_AI_ACT_DIM) {
        throw new Error("Invalid driver ONNX output");
      }
      actions = decodeDriverActions(rawOut, diff, rng);

      if (msg.teamObs && teamSession && msg.teamObs.length === F1_AI_NUM_TEAMS * F1_AI_TEAM_OBS_DIM) {
        const tmTensor = new ort.Tensor("float32", msg.teamObs, [F1_AI_NUM_TEAMS, F1_AI_TEAM_OBS_DIM]);
        const tmRes = await teamSession.run({ [activeSchema.team.inputName]: tmTensor });
        const tmRaw = tmRes[activeSchema.team.outputName].data as Float32Array;
        if (tmRaw.length === F1_AI_NUM_TEAMS * F1_AI_TEAM_ACT_DIM) {
          teamActions = new Float32Array(tmRaw);
          strategyConfidence = new Float32Array(F1_AI_NUM_TEAMS);
          for (let ti = 0; ti < F1_AI_NUM_TEAMS; ti++) {
            const margin = Math.max(Math.abs(tmRaw[ti * F1_AI_TEAM_ACT_DIM]), Math.abs(tmRaw[ti * F1_AI_TEAM_ACT_DIM + 4]));
            const wxConf = msg.teamObs[ti * F1_AI_TEAM_OBS_DIM + 21] ?? 0.85;
            strategyConfidence[ti] = Math.min(1, Math.max(0, 0.5 * margin + 0.5 * wxConf));
          }
        }
      }
    } catch {
      backend = "FALLBACK";
      actions = computeFallbackDriverActions(msg.obs, diff, rng);
    }
  } else {
    actions = computeFallbackDriverActions(msg.obs, diff, rng);
  }

  const inferMs = performance.now() - t0;
  rollingMs = rollingMs === 0 ? inferMs : rollingMs * 0.8 + inferMs * 0.2;
  if (rollingMs > budgetMs * 1.6) stride = 4;
  else if (rollingMs > budgetMs * 1.15) stride = 2;
  else stride = 1;

  lastActions = actions;
  if (teamActions) lastTeamActions = teamActions;
  if (strategyConfidence) lastStrategyConfidence = strategyConfidence;

  return {
    type: "actions",
    backend,
    actions,
    teamActions,
    strategyConfidence: strategyConfidence ?? lastStrategyConfidence ?? undefined,
    inferMs: Number(inferMs.toFixed(2)),
    stride,
  };
}

self.onmessage = async (ev: MessageEvent<AiWorkerInitMessage | AiWorkerStepMessage>) => {
  const msg = ev.data;
  if (!msg) return;
  if (msg.type === "init") {
    const res = await initWorker(msg);
    self.postMessage(res);
  } else if (msg.type === "step") {
    const res = await stepWorker(msg);
    self.postMessage(res);
  }
};
