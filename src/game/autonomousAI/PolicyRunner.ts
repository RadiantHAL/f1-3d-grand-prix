import {
  AUTONOMOUS_ACTION_DIM,
  AUTONOMOUS_SCHEMA_VERSION,
  obsDimForCategory,
  type AutonomousCategory,
  type AutonomousPolicyWeights,
} from "./types";
import { decodePolicyBinary } from "./policyBinary";

const isVector = (v: unknown): boolean => Array.isArray(v) || v instanceof Float32Array;

export function validatePolicyWeights(
  raw: unknown
): { valid: boolean; weights: AutonomousPolicyWeights | null; error: string | null } {
  if (!raw || typeof raw !== "object") {
    return { valid: false, weights: null, error: "Policy payload is not an object" };
  }
  const w = raw as Partial<AutonomousPolicyWeights>;
  if (w.schemaVersion !== AUTONOMOUS_SCHEMA_VERSION) {
    return { valid: false, weights: null, error: `Unsupported schemaVersion: ${String(w.schemaVersion)}` };
  }
  const expectedObsDim =
    w.category === "f1" || w.category === "gt" || w.category === "rally" || w.category === "nascar"
      ? obsDimForCategory(w.category)
      : null;
  if (expectedObsDim === null || w.obsDim !== expectedObsDim || w.actionDim !== AUTONOMOUS_ACTION_DIM) {
    return {
      valid: false,
      weights: null,
      error: `Shape mismatch: expected obs=${String(expectedObsDim)}, act=${AUTONOMOUS_ACTION_DIM}`,
    };
  }
  if (!Array.isArray(w.layers) || w.layers.length === 0) {
    return { valid: false, weights: null, error: "Policy has no layers" };
  }
  for (const layer of w.layers) {
    if (layer.type === "linear") {
      if (!Array.isArray(layer.weight) || !isVector(layer.bias)) {
        return { valid: false, weights: null, error: "Linear layer missing weight or bias" };
      }
      if (layer.weight.length !== layer.bias.length) {
        return { valid: false, weights: null, error: "Linear layer weight/bias row mismatch" };
      }
    } else if (layer.type !== "tanh" && layer.type !== "tanh_head") {
      return { valid: false, weights: null, error: "Unsupported layer type" };
    }
  }
  return { valid: true, weights: w as AutonomousPolicyWeights, error: null };
}

export class PolicyRunner {
  private policies = new Map<AutonomousCategory, AutonomousPolicyWeights>();

  public hasPolicy(category: AutonomousCategory): boolean {
    return this.policies.has(category);
  }

  /** True only where evaluation showed this model is safe and quicker. */
  public isApproved(category: AutonomousCategory, trackId: string): boolean {
    return this.policies.get(category)?.approvedTracks?.includes(trackId) ?? false;
  }

  public getPolicyVersion(category: AutonomousCategory): string | null {
    return this.policies.get(category)?.version ?? null;
  }

  public loadWeights(raw: unknown): { ok: boolean; error: string | null } {
    const check = validatePolicyWeights(raw);
    if (!check.valid || !check.weights) {
      return { ok: false, error: check.error };
    }
    this.policies.set(check.weights.category, check.weights);
    return { ok: true, error: null };
  }

  public async loadFromUrl(
    category: AutonomousCategory,
    baseUrl = `/models/ai/${category}`
  ): Promise<{ ok: boolean; error: string | null }> {
    try {
      // Revalidate both files so a retrained .bin is never paired with stale metadata.
      const [metaRes, binRes] = await Promise.all([
        fetch(`${baseUrl}/policy_meta.json`, { cache: "no-cache" }),
        fetch(`${baseUrl}/policy_weights.bin`, { cache: "no-cache" }),
      ]);
      if (!metaRes.ok) return { ok: false, error: `HTTP ${metaRes.status}` };
      if (!binRes.ok) return { ok: false, error: `HTTP ${binRes.status}` };
      return this.loadWeights(decodePolicyBinary(await metaRes.json(), await binRes.arrayBuffer()));
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : "Failed to load policy weights",
      };
    }
  }

  public infer(
    category: AutonomousCategory,
    obs: Float32Array
  ): { output: Float32Array | null; latencyMs: number; error: string | null } {
    const policy = this.policies.get(category);
    if (!policy) {
      return { output: null, latencyMs: 0, error: `No trained policy loaded for ${category}` };
    }
    if (obs.length !== policy.obsDim) {
      return { output: null, latencyMs: 0, error: "Observation dimension mismatch" };
    }

    const t0 = typeof performance !== "undefined" ? performance.now() : Date.now();
    let cur: Float32Array = obs;
    for (const layer of policy.layers) {
      if (layer.type === "linear") {
        const out = new Float32Array(layer.bias.length);
        for (let r = 0; r < layer.weight.length; r++) {
          const row = layer.weight[r];
          let sum = layer.bias[r];
          for (let c = 0; c < cur.length; c++) {
            sum += row[c] * cur[c];
          }
          if (!Number.isFinite(sum)) {
            return { output: null, latencyMs: 0, error: "NaN/Infinity in neural forward pass" };
          }
          out[r] = sum;
        }
        cur = out;
      } else if (layer.type === "tanh") {
        const out = new Float32Array(cur.length);
        for (let i = 0; i < cur.length; i++) {
          out[i] = Math.tanh(cur[i]);
        }
        cur = out;
      } else {
        const out = new Float32Array(cur);
        for (let i = 0; i < layer.n; i++) out[i] = Math.tanh(cur[i]);
        cur = out;
      }
    }

    if (cur.length !== policy.actionDim) {
      return { output: null, latencyMs: 0, error: "Action dimension mismatch" };
    }
    const latencyMs =
      (typeof performance !== "undefined" ? performance.now() : Date.now()) - t0;
    return { output: cur, latencyMs, error: null };
  }
}
