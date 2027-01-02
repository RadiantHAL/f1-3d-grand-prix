/**
 * Client-side Web Worker running batched `[22, 32]` Driver and `[11, 24]` Team
 * Strategist inference via `onnxruntime-web` (`wasm`), with:
 * - Strict `schemaVersion` validation against `/models/ai/f1_ai_schema.json`
 * - Adaptive frame-time budget / automatic stride (`stride = 1..4`)
 * - Deterministic seeded PRNG replay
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
}

export interface AiWorkerResponse {
  type: "ready" | "actions" | "error";
  backend?: "ONNX-WASM" | "FALLBACK";
  schemaVersion?: string;
  reason?: string;
  actions?: Float32Array;
  teamActions?: Float32Array;
  inferMs?: number;
  stride?: number;
}

let driverSession: ort.InferenceSession | null = null;
let teamSession: ort.InferenceSession | null = null;
let activeSchema: F1AiSchema | null = null;
let backend: "ONNX-WASM" | "FALLBACK" = "FALLBACK";
let rng = createSeededRng(1337);
let difficulty: F1DifficultyTier = "HARD";
let budgetMs = 4.5;
let stride = 1;
let rollingMs = 0;
let lastActions: Float32Array | null = null;
let lastTeamActions: Float32Array | null = null;

async function initWorker(msg: AiWorkerInitMessage): Promise<AiWorkerResponse> {
  if (typeof msg.seed === "number") rng = createSeededRng(msg.seed);
  if (msg.difficulty) difficulty = msg.difficulty;
  if (typeof msg.budgetMs === "number") budgetMs = Math.max(1.0, msg.budgetMs);

  const schemaUrl = msg.schemaUrl ?? "/models/ai/f1_ai_schema.json";
  try {
    const resp = await fetch(schemaUrl);
    if (!resp.ok) throw new Error(`HTTP ${resp.status} fetching ${schemaUrl}`);
    const parsed = validateAiSchema(await resp.json());
    if (!parsed.ok) {
      backend = "FALLBACK";
      return { type: "ready", backend, reason: parsed.reason };
    }
    activeSchema = parsed.schema;

    ort.env.wasm.numThreads = 1;
    driverSession = await ort.InferenceSession.create(activeSchema.driver.modelPath, {
      executionProviders: ["wasm"],
    });
    teamSession = await ort.InferenceSession.create(activeSchema.team.modelPath, {
      executionProviders: ["wasm"],
    });
    backend = "ONNX-WASM";
    return {
      type: "ready",
      backend,
      schemaVersion: activeSchema.schemaVersion,
    };
  } catch (err) {
    driverSession = null;
    teamSession = null;
    backend = "FALLBACK";
    return {
      type: "ready",
      backend,
      reason: err instanceof Error ? err.message : String(err),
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

  if (backend === "ONNX-WASM" && driverSession && activeSchema) {
    try {
      const obsTensor = new ort.Tensor("float32", msg.obs, [F1_AI_NUM_CARS, F1_AI_OBS_DIM]);
      const drvRes = await driverSession.run({ [activeSchema.driver.inputName]: obsTensor });
      const rawOut = drvRes[activeSchema.driver.outputName].data as Float32Array;
      let hasNan = false;
      for (let i = 0; i < rawOut.length; i++) {
        if (!Number.isFinite(rawOut[i])) {
          hasNan = true;
          break;
        }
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

  return {
    type: "actions",
    backend,
    actions,
    teamActions,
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
