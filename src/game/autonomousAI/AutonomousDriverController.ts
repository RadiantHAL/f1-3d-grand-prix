import type { Controls, ErsLevel, FuelMix } from "../Car";
import { decodeAction, fuelShort, type DriverState } from "./decodeAction";
import { buildObservationVector, trafficNear, type ObservationContext } from "./ObservationBuilder";
import { PolicyRunner } from "./PolicyRunner";
import type { AutonomousCategory } from "./types";

export interface PolicyDecision {
  controls: Controls;
  source: "policy" | "fallback";
  fuelMix?: FuelMix;
  ersLevel?: ErsLevel;
}

export class AutonomousDriverController {
  public readonly runner = new PolicyRunner();
  private lastFallbackReason: string | null = null;

  public getLastFallbackReason(): string | null {
    return this.lastFallbackReason;
  }

  public computeAction(
    category: AutonomousCategory,
    ctx: ObservationContext,
    state: DriverState,
    fallback: () => Controls
  ): PolicyDecision {
    const give = (reason: string): PolicyDecision => {
      this.lastFallbackReason = reason;
      return { controls: fallback(), source: "fallback" };
    };
    if (!this.runner.hasPolicy(category)) return give(`No trained policy loaded for ${category}`);
    const built = buildObservationVector({ ...ctx, category }, state);
    if (!built.valid) return give(built.reason ?? "Invalid observation");
    const res = this.runner.infer(category, built.obs);
    if (!res.output) return give(res.error ?? "Inference failed");
    this.lastFallbackReason = null;

    const q = ctx.track.query(ctx.car.x, ctx.car.z, ctx.car.trackY);
    const lateral = (ctx.car.x - q.closestX) * q.nx + (ctx.car.z - q.closestZ) * q.nz;
    const d = decodeAction(res.output, state, {
      lateralRatio: lateral / Math.max(1, ctx.track.halfWidth),
      ers: ctx.car.ers,
      traffic: trafficNear(ctx.car, ctx.others),
      saveFuel: fuelShort(ctx.car, ctx.track.totalLen, ctx.totalLaps, state.fuelMode === 0),
    });
    return { ...d, source: "policy" };
  }
}
