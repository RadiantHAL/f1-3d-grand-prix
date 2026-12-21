import type { Controls } from "../Car";
import { buildObservationVector } from "./ObservationBuilder";
import { PolicyRunner } from "./PolicyRunner";
import type {
  AutonomousAction,
  AutonomousCategory,
  AutonomousObservationInput,
} from "./types";

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

export class AutonomousDriverController {
  public readonly runner = new PolicyRunner();
  private lastFallbackReason: string | null = null;
  private maxInferenceMs = 5.0;

  public getLastFallbackReason(): string | null {
    return this.lastFallbackReason;
  }

  public computeAction(
    category: AutonomousCategory,
    input: AutonomousObservationInput,
    fallback: () => Controls
  ): { controls: Controls; action: AutonomousAction } {
    const built = buildObservationVector(input);
    if (!built.valid) {
      this.lastFallbackReason = built.reason;
      return {
        controls: fallback(),
        action: {
          steer: 0,
          throttle: 0,
          brake: 0,
          ersDeploy: 0,
          source: "fallback",
          latencyMs: 0,
        },
      };
    }

    const res = this.runner.infer(category, built.obs);
    if (!res.output || res.latencyMs > this.maxInferenceMs) {
      this.lastFallbackReason = res.error ?? "Inference timeout";
      return {
        controls: fallback(),
        action: {
          steer: 0,
          throttle: 0,
          brake: 0,
          ersDeploy: 0,
          source: "fallback",
          latencyMs: res.latencyMs,
        },
      };
    }

    let steer = clamp(res.output[0], -1, 1);
    let throttle = clamp((res.output[1] + 1) * 0.5, 0, 1);
    let brake = clamp((res.output[2] + 1) * 0.5, 0, 1);
    const ersDeploy = clamp((res.output[3] + 1) * 0.5, 0, 1);

    // Track boundary safety guard: nudge steering back inside if near edge
    const latRatio = input.lateralOffsetM / Math.max(1, input.trackHalfWidthM);
    if (Math.abs(latRatio) > 0.92) {
      const inwardSign = latRatio > 0 ? -1 : 1;
      steer = clamp(steer * 0.4 + inwardSign * 0.6, -1, 1);
      throttle = Math.min(throttle, 0.72);
    }

    // Prevent simultaneous full throttle + heavy brake conflict
    if (brake > 0.55) {
      throttle = Math.min(throttle, 0.1);
    }

    if (!Number.isFinite(steer) || !Number.isFinite(throttle) || !Number.isFinite(brake)) {
      this.lastFallbackReason = "Invalid post-clipped action";
      return {
        controls: fallback(),
        action: {
          steer: 0,
          throttle: 0,
          brake: 0,
          ersDeploy: 0,
          source: "fallback",
          latencyMs: res.latencyMs,
        },
      };
    }

    this.lastFallbackReason = null;
    const controls: Controls = {
      left: steer < -0.15,
      right: steer > 0.15,
      throttle: throttle > 0.35,
      brake: brake > 0.35,
      boost: ersDeploy > 0.65 && input.ers01 > 0.1,
    };

    return {
      controls,
      action: {
        steer,
        throttle,
        brake,
        ersDeploy,
        source: "policy",
        latencyMs: res.latencyMs,
      },
    };
  }
}
