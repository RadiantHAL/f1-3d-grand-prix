import type { TireCompound } from "./Car";

/**
 * PitStopSession — the single source of truth for a pit stop.
 *
 * Nothing here is a scripted "stop lasts N seconds" timer. Each crew operation owns an amount of
 * WORK that is integrated at the crew's work rate, operations are gated by the real state of the
 * car (jacks up -> wheels off -> wheels on -> wing -> jacks down -> safe release), and every
 * gameplay effect (lift height, per-corner tyre wear, compound, wing setup, damage) is emitted as an
 * event that the car / HUD / 3D crew consume. Stop duration is the *result*, not an input.
 */

export type PitOpId =
  | "jackFront"
  | "jackRear"
  | "wheelFL"
  | "wheelFR"
  | "wheelRL"
  | "wheelRR"
  | "frontWing";

export const PIT_OPS: readonly PitOpId[] = [
  "jackFront",
  "jackRear",
  "wheelFL",
  "wheelFR",
  "wheelRL",
  "wheelRR",
  "frontWing",
];
export const WHEEL_OPS: readonly PitOpId[] = ["wheelFL", "wheelFR", "wheelRL", "wheelRR"];
export const WHEEL_CORNER: Record<string, "fl" | "fr" | "rl" | "rr"> = {
  wheelFL: "fl",
  wheelFR: "fr",
  wheelRL: "rl",
  wheelRR: "rr",
};

export type PitOpStatus = "waiting" | "preparing" | "working" | "completed" | "failed";
export type WheelStage = "mounted_old" | "removing" | "removed" | "fitting" | "mounted_new";
export type PitPhase =
  | "penalty_hold"
  | "arrival"
  | "lifting"
  | "service"
  | "lowering"
  | "release"
  | "done"
  | "aborted";

export interface PitOp {
  readonly id: PitOpId;
  readonly label: string;
  readonly crew: string;
  status: PitOpStatus;
  /** 0..1 of this operation's real work */
  progress: number;
  required: boolean;
  /** wheels only */
  stage: WheelStage;
  faults: number;
  startedAt: number | null;
  completedAt: number | null;
}

export type PitEvent =
  | { type: "stationary"; t: number }
  | { type: "penalty_served"; seconds: number; stopAndGo: boolean; t: number }
  | { type: "jack_up"; op: PitOpId; t: number }
  | { type: "wheel_off"; op: PitOpId; corner: "fl" | "fr" | "rl" | "rr"; t: number }
  | { type: "wheel_fault"; op: PitOpId; t: number }
  | { type: "wheel_on"; op: PitOpId; corner: "fl" | "fr" | "rl" | "rr"; t: number }
  | { type: "compound_fitted"; compound: TireCompound; t: number }
  | { type: "wing_step"; value: number; t: number }
  | { type: "wing_repaired"; t: number }
  | { type: "wing_done"; t: number }
  | { type: "jack_down"; op: PitOpId; t: number }
  | { type: "release_hold"; t: number }
  | { type: "released"; t: number; stopTime: number }
  | { type: "aborted"; reason: string; t: number };

export interface PitStopPlan {
  compound: TireCompound;
  /** target front-wing level 1..10, or null to keep the current level */
  wingTarget: number | null;
  repairWing: "Auto" | "Yes" | "No";
}

export interface PitSessionInit {
  plan: PitStopPlan;
  wingCurrent: number;
  frontWingDamage: number;
  /** work rate of the crew, 1 = baseline, grows with the Pit Crew upgrade level */
  crewRate: number;
  /** crew faults per wheel fit (0..1) */
  faultChance: number;
  seed: number;
  /** Optional FIA pit-box penalty hold (5s/10s time penalty or 10s stop-and-go) */
  penaltyHoldSecs?: number;
  /** If true, NO work is allowed on the car after holding in the pit box */
  stopAndGo?: boolean;
  /** Manual Turn-In timing mini-game bonus/penalty */
  turnInQuality?: "perfect" | "normal" | "poor";
  onEvent?: (e: PitEvent) => void;
}

export interface PitSessionContext {
  /** pit-exit traffic check, evaluated by the car every tick */
  safeRelease: boolean;
  /** optional crew gate: lets the 3D crew hold an operation until its mechanic is physically in position */
  crewReady?: (op: PitOpId) => boolean;
}

// ---- work model (seconds of work at crew rate 1) ----------------------------------------------
const W_POSITION = 0.12; // crew settling at their mark once the car is stationary
const W_JACK_UP = 0.42;
const W_REMOVE = 0.6;
const W_FIT = 0.66;
const W_FAULT_RECOVER = 0.32;
const W_WING_STEP = 0.24;
const W_WING_REPAIR = 4.6; // authentic F1 25 nosecone swap (+~4.6–5.5s extra stationary time)
const W_JACK_DOWN = 0.34;
export const PIT_LIFT_M = 0.18; // car body lift at full jack extension (shared with the 3D jacks)
const LIFT_READY = 0.96; // wheels may be worked once the car is this far up
const REPAIR_DAMAGE_THRESHOLD = 0.05;

const clamp01 = (v: number): number => Math.max(0, Math.min(1, v));

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface OpInternal {
  /** work units done in the current sub-stage */
  done: number;
  /** work needed in the current sub-stage */
  need: number;
  positioned: number;
  jitter: number;
  faulted: boolean;
  recovering: boolean;
  wingWorkDone: number;
}

const OP_META: Record<PitOpId, { label: string; crew: string }> = {
  jackFront: { label: "Front Jack", crew: "Front jack operator" },
  jackRear: { label: "Rear Jack", crew: "Rear jack operator" },
  wheelFL: { label: "Front-Left Wheel", crew: "FL gun + tyre crew" },
  wheelFR: { label: "Front-Right Wheel", crew: "FR gun + tyre crew" },
  wheelRL: { label: "Rear-Left Wheel", crew: "RL gun + tyre crew" },
  wheelRR: { label: "Rear-Right Wheel", crew: "RR gun + tyre crew" },
  frontWing: { label: "Front Wing", crew: "Front wing mechanics" },
};

export class PitStopSession {
  public readonly ops: Record<PitOpId, PitOp>;
  public phase: PitPhase = "arrival";
  public plan: PitStopPlan;
  public compoundLocked = false;
  public wingLocked = false;
  public wingValue: number;
  public wingStartValue: number;
  public frontWingDamage: number;

  /** seconds since the car came to rest (the official stationary clock) */
  public stopTime = 0;
  public finalStopTime: number | null = null;
  public tyreChangeTime = 0;
  public repairTime = 0;
  public holdTime = 0;
  public releaseSafe = false;
  public readonly baselineTime: number;
  public readonly crewRate: number;
  public readonly penaltyHoldSecs: number;
  public readonly stopAndGo: boolean;
  public penaltyRemaining = 0;
  public penaltyServed = false;

  private readonly internal: Record<PitOpId, OpInternal>;
  private readonly rng: () => number;
  private readonly onEvent?: (e: PitEvent) => void;
  private readonly faultChance: number;
  private readonly events: PitEvent[] = [];
  private jackExt = { jackFront: 0, jackRear: 0 };
  private tyreStart: number | null = null;
  private tyreEnd: number | null = null;
  private wingStart: number | null = null;
  private wingEnd: number | null = null;
  private wheelsOn = 0;
  private abortReason: string | null = null;
  private wingTargetDir = 0;
  private started = false;
  private holdAnnounced = false;

  constructor(init: PitSessionInit) {
    this.plan = { ...init.plan };
    const qMult =
      init.turnInQuality === "perfect" ? 1.15 : init.turnInQuality === "poor" ? 0.72 : 1.0;
    this.crewRate = Math.max(0.2, init.crewRate * qMult);
    this.faultChance =
      init.turnInQuality === "poor" ? Math.min(0.42, init.faultChance + 0.22) : init.faultChance;
    this.rng = mulberry32(init.seed);
    this.onEvent = init.onEvent;
    this.wingValue = init.wingCurrent;
    this.wingStartValue = init.wingCurrent;
    this.frontWingDamage = init.frontWingDamage;
    this.penaltyHoldSecs = Math.max(0, init.penaltyHoldSecs ?? 0);
    this.stopAndGo = Boolean(init.stopAndGo);
    this.penaltyRemaining = this.penaltyHoldSecs;
    this.phase = this.penaltyHoldSecs > 0 ? "penalty_hold" : "arrival";

    this.ops = {} as Record<PitOpId, PitOp>;
    this.internal = {} as Record<PitOpId, OpInternal>;
    for (const id of PIT_OPS) {
      this.ops[id] = {
        id,
        label: OP_META[id].label,
        crew: OP_META[id].crew,
        status: "waiting",
        progress: 0,
        required: true,
        stage: "mounted_old",
        faults: 0,
        startedAt: null,
        completedAt: null,
      };
      this.internal[id] = {
        done: 0,
        need: 0,
        positioned: 0,
        jitter: 0.9 + this.rng() * 0.22,
        faulted: false,
        recovering: false,
        wingWorkDone: 0,
      };
    }
    this.refreshWingRequirement();
    this.baselineTime = this.idealTime();
  }

  // ---- plan edits (rejected once the crew has committed) -------------------------------------
  public setCompound(c: TireCompound): boolean {
    if (this.compoundLocked || this.phase === "done" || this.phase === "aborted") return false;
    this.plan.compound = c;
    return true;
  }

  public setWingTarget(v: number): boolean {
    if (this.wingLocked || this.phase === "done" || this.phase === "aborted") return false;
    this.plan.wingTarget = Math.max(1, Math.min(10, Math.round(v)));
    this.refreshWingRequirement();
    return true;
  }

  public setRepairMode(m: "Auto" | "Yes" | "No"): boolean {
    if (this.wingLocked || this.phase === "done" || this.phase === "aborted") return false;
    this.plan.repairWing = m;
    this.refreshWingRequirement();
    return true;
  }

  /** Abort is only legal before any tyre has been removed (a car can't leave on three wheels). */
  public abort(reason: string): boolean {
    if (this.phase === "done" || this.phase === "aborted" || this.phase === "penalty_hold") return false;
    if (this.compoundLocked) return false;
    this.abortReason = reason;
    this.phase = "lowering";
    for (const id of WHEEL_OPS) this.ops[id].required = false;
    this.ops.frontWing.required = false;
    this.emit({ type: "aborted", reason, t: this.stopTime });
    return true;
  }

  // ---- derived state -------------------------------------------------------------------------
  /** 0..1 body lift, both jacks must be extended */
  public get lift(): number {
    const e = Math.min(this.jackExt.jackFront, this.jackExt.jackRear);
    return e * e * (3 - 2 * e);
  }

  public jackExtension(id: "jackFront" | "jackRear"): number {
    return this.jackExt[id];
  }

  public get finished(): boolean {
    return this.phase === "done" || this.phase === "aborted";
  }

  public get aborted(): boolean {
    return this.phase === "aborted";
  }

  public get abortedReason(): string | null {
    return this.abortReason;
  }

  public get eventLog(): readonly PitEvent[] {
    return this.events;
  }

  public get wingRequired(): boolean {
    return this.ops.frontWing.required;
  }

  /** whole-stop progress 0..1 from the real state of every operation */
  public get progress(): number {
    if (this.phase === "done") return 1;
    const wheels = WHEEL_OPS.reduce((s, id) => s + this.ops[id].progress, 0) / 4;
    const jacksUp = (this.jackExt.jackFront + this.jackExt.jackRear) / 2;
    const wing = this.ops.frontWing.required ? this.ops.frontWing.progress : 1;
    const lowered = this.phase === "lowering" || this.phase === "release" ? 1 - jacksUp : 0;
    return clamp01(jacksUp * 0.2 + wheels * 0.5 + wing * 0.1 + lowered * 0.2);
  }

  /** Current headline operation for the HUD. */
  public get currentOperation(): string {
    switch (this.phase) {
      case "penalty_hold":
        return this.stopAndGo
          ? `10s STOP-AND-GO: ${this.penaltyRemaining.toFixed(1)}s`
          : `SERVING PENALTY: ${this.penaltyRemaining.toFixed(1)}s`;
      case "arrival":
        return "Crew moving to position";
      case "lifting":
        return "Jacks raising the car";
      case "service": {
        const removing = WHEEL_OPS.some((id) => this.ops[id].stage === "removing");
        const fitting = WHEEL_OPS.some((id) => this.ops[id].stage === "fitting");
        const faulted = WHEEL_OPS.some((id) => this.ops[id].status === "failed");
        if (faulted) return "Wheel nut fault — re-fitting";
        if (removing && !fitting) return "Removing worn tyres";
        if (fitting) return "Fitting new tyres";
        if (this.ops.frontWing.status === "working") return "Adjusting front wing";
        return "Servicing";
      }
      case "lowering":
        return this.abortReason ? "Stop aborted — lowering car" : "Lowering the car";
      case "release":
        return this.releaseSafe ? "Release — GO" : "Holding — pit exit not clear";
      case "done":
        return "Stop complete";
      case "aborted":
        return "Stop aborted";
    }
  }

  /** Remaining critical-path estimate from the live work state (not a countdown). */
  public get estimatedRemaining(): number {
    if (this.finished) return 0;
    if (this.phase === "penalty_hold" && this.stopAndGo) {
      return this.penaltyRemaining;
    }
    let t = 0;
    const early =
      this.phase === "penalty_hold" || this.phase === "arrival" || this.phase === "lifting";
    if (this.phase === "penalty_hold" || this.phase === "arrival") t += W_POSITION;
    if (early) {
      t += Math.max(
        (1 - this.jackExt.jackFront) * W_JACK_UP,
        (1 - this.jackExt.jackRear) * W_JACK_UP
      );
    }
    if (early || this.phase === "service") {
      let wheelsLeft = 0;
      for (const id of WHEEL_OPS) {
        const op = this.ops[id];
        const st = this.internal[id];
        if (!op.required || op.stage === "mounted_new") continue;
        let left: number;
        if (op.stage === "fitting") left = Math.max(st.need - st.done, 0) + (st.recovering ? W_FIT * st.jitter : 0);
        else if (op.stage === "removing") left = Math.max(st.need - st.done, 0) + W_FIT * st.jitter;
        else left = (W_REMOVE + W_FIT) * st.jitter;
        wheelsLeft = Math.max(wheelsLeft, left);
      }
      t += Math.max(wheelsLeft, this.wingWorkLeft());
      t += W_JACK_DOWN;
    } else if (this.phase === "lowering") {
      t += W_JACK_DOWN * Math.max(this.jackExt.jackFront, this.jackExt.jackRear);
    }
    return (this.phase === "penalty_hold" ? this.penaltyRemaining : 0) + t / this.crewRate;
  }

  public get estimatedTotal(): number {
    return this.stopTime + this.estimatedRemaining;
  }

  /** 0..100 crew rating from measured vs ideal stop time */
  public get crewPerformance(): number {
    const t = (this.finalStopTime ?? this.estimatedTotal) - this.holdTime;
    if (t <= 0) return 100;
    return Math.round(Math.max(0, Math.min(100, (this.baselineTime / t) * 100)));
  }

  // ---- simulation ----------------------------------------------------------------------------
  public update(dt: number, ctx: PitSessionContext): void {
    if (this.finished) return;
    this.releaseSafe = ctx.safeRelease;
    if (!this.started) {
      this.started = true;
      this.emit({ type: "stationary", t: 0 });
    }
    this.stopTime += dt;
    if (this.phase === "release" && !ctx.safeRelease) this.holdTime += dt;

    // 0. FIA penalty hold: car sits stationary and mechanics are LOCKED from touching the car.
    if (this.phase === "penalty_hold") {
      this.penaltyRemaining = Math.max(0, this.penaltyRemaining - dt);
      if (this.penaltyRemaining <= 0) {
        this.penaltyServed = true;
        this.emit({
          type: "penalty_served",
          seconds: this.penaltyHoldSecs,
          stopAndGo: this.stopAndGo,
          t: this.stopTime,
        });
        if (this.stopAndGo) {
          // Stop-and-Go: NO work allowed on the car — release immediately
          for (const id of PIT_OPS) this.ops[id].required = false;
          this.phase = "release";
        } else {
          this.phase = "arrival";
        }
      }
      return;
    }

    const work = dt * this.crewRate;
    const gate = ctx.crewReady ?? ((): boolean => true);

    // 1. positioning — every op goes waiting -> preparing -> working
    for (const id of PIT_OPS) {
      const op = this.ops[id];
      const st = this.internal[id];
      if (!op.required || (op.status !== "waiting" && op.status !== "preparing")) continue;
      if (this.phase === "lowering" && this.abortReason) continue;
      op.status = "preparing";
      if (gate(id)) st.positioned = Math.min(st.positioned + work, W_POSITION);
    }

    const positioned = (id: PitOpId): boolean => this.internal[id].positioned >= W_POSITION - 1e-6;

    // 2. jacks up
    if (this.phase === "arrival" || this.phase === "lifting") {
      let any = false;
      for (const id of ["jackFront", "jackRear"] as const) {
        const op = this.ops[id];
        if (op.status === "completed") continue;
        if (positioned(id)) {
          any = true;
          if (op.status !== "working") this.begin(op);
          this.jackExt[id] = Math.min(this.jackExt[id] + work / W_JACK_UP, 1);
          op.progress = this.jackExt[id];
          if (this.jackExt[id] >= 1) {
            op.status = "completed";
            op.completedAt = this.stopTime;
            this.emit({ type: "jack_up", op: id, t: this.stopTime });
          }
        }
      }
      if (any && this.phase === "arrival") this.phase = "lifting";
      if (this.ops.jackFront.status === "completed" && this.ops.jackRear.status === "completed") {
        this.phase = "service";
      }
    }

    // 3. service: wheels and wing in parallel, gated by lift
    if (this.phase === "service") {
      const lifted = this.lift >= LIFT_READY;
      for (const id of WHEEL_OPS) this.stepWheel(id, work, lifted, positioned(id));
      this.stepWing(work, positioned("frontWing"));

      const wheelsDone = WHEEL_OPS.every((id) => !this.ops[id].required || this.ops[id].stage === "mounted_new");
      const wingDone = !this.ops.frontWing.required || this.ops.frontWing.status === "completed";
      if (wheelsDone && wingDone) {
        this.phase = "lowering";
        this.wingLocked = true;
        this.compoundLocked = true;
      }
    }

    // 4. jacks down
    if (this.phase === "lowering") {
      let allDown = true;
      for (const id of ["jackFront", "jackRear"] as const) {
        const op = this.ops[id];
        if (this.jackExt[id] > 0) {
          this.jackExt[id] = Math.max(this.jackExt[id] - work / W_JACK_DOWN, 0);
          if (this.jackExt[id] <= 0) {
            this.emit({ type: "jack_down", op: id, t: this.stopTime });
          } else allDown = false;
        }
        op.progress = this.jackExt[id];
      }
      if (allDown) this.phase = "release";
    }

    // 5. coordinator: safe-release gate
    if (this.phase === "release") {
      if (ctx.safeRelease) {
        this.finalStopTime = this.stopTime;
        if (this.abortReason) {
          this.phase = "aborted";
        } else {
          this.phase = "done";
          for (const id of PIT_OPS) {
            this.ops[id].progress = 1;
            if (this.ops[id].required) this.ops[id].status = "completed";
          }
          this.emit({ type: "released", t: this.stopTime, stopTime: this.stopTime });
        }
      } else if (!this.holdAnnounced) {
        this.holdAnnounced = true;
        this.emit({ type: "release_hold", t: this.stopTime });
      }
    }

    if (this.tyreStart !== null) this.tyreChangeTime = (this.tyreEnd ?? this.stopTime) - this.tyreStart;
    if (this.wingStart !== null) this.repairTime = (this.wingEnd ?? this.stopTime) - this.wingStart;
  }

  // ---- internals -----------------------------------------------------------------------------
  private begin(op: PitOp): void {
    op.status = "working";
    op.startedAt = this.stopTime;
  }

  private stepWheel(id: PitOpId, work: number, lifted: boolean, positioned: boolean): void {
    const op = this.ops[id];
    const st = this.internal[id];
    if (!op.required || op.stage === "mounted_new") return;
    if (!lifted || !positioned) return;

    if (op.stage === "mounted_old") {
      op.stage = "removing";
      op.status = "working";
      op.startedAt = this.stopTime;
      st.done = 0;
      st.need = W_REMOVE * st.jitter;
      if (this.tyreStart === null) this.tyreStart = this.stopTime;
    }

    st.done += work;
    if (op.stage === "removing") {
      op.progress = (st.done / st.need) * (W_REMOVE / (W_REMOVE + W_FIT));
      if (st.done >= st.need) {
        op.stage = "removed";
        if (!this.compoundLocked) this.compoundLocked = true;
        this.emit({ type: "wheel_off", op: id, corner: WHEEL_CORNER[id], t: this.stopTime });
        op.stage = "fitting";
        st.done = 0;
        st.need = W_FIT * st.jitter;
        st.faulted = false;
        st.recovering = false;
      }
    } else if (op.stage === "fitting") {
      const base = W_REMOVE / (W_REMOVE + W_FIT);
      if (st.recovering) {
        op.status = "failed";
        if (st.done >= W_FAULT_RECOVER) {
          st.recovering = false;
          st.done = 0;
          op.status = "working";
        }
        return;
      }
      op.progress = base + (st.done / st.need) * (1 - base);
      // a fumbled wheel nut — rolled once per wheel, at roughly mid-fit
      if (!st.faulted && st.done > st.need * 0.55 && this.rng() < this.faultChance) {
        st.faulted = true;
        st.recovering = true;
        st.done = 0;
        op.faults += 1;
        op.status = "failed";
        this.emit({ type: "wheel_fault", op: id, t: this.stopTime });
        return;
      }
      if (st.done >= st.need) {
        op.stage = "mounted_new";
        op.status = "completed";
        op.progress = 1;
        op.completedAt = this.stopTime;
        this.wheelsOn += 1;
        this.emit({ type: "wheel_on", op: id, corner: WHEEL_CORNER[id], t: this.stopTime });
        if (this.wheelsOn >= WHEEL_OPS.filter((w) => this.ops[w].required).length) {
          this.tyreEnd = this.stopTime;
          this.emit({ type: "compound_fitted", compound: this.plan.compound, t: this.stopTime });
        }
      }
    }
  }

  private stepWing(work: number, positioned: boolean): void {
    const op = this.ops.frontWing;
    const st = this.internal.frontWing;
    if (!op.required || op.status === "completed") return;
    if (this.ops.jackFront.status !== "completed" || !positioned) return;

    if (op.status !== "working") {
      op.status = "working";
      op.startedAt = this.stopTime;
      this.wingLocked = true;
      this.wingStart = this.stopTime;
      this.wingTargetDir = Math.sign((this.plan.wingTarget ?? this.wingValue) - this.wingValue);
      st.wingWorkDone = 0;
    }

    const target = this.plan.wingTarget ?? this.wingValue;
    const steps = Math.abs(target - this.wingStartValue);
    const repair = this.needsRepair();
    // Replacing a damaged nosecone installs the replacement already set to target — do not stack adjustment time on top
    const total = repair && this.frontWingDamage > 0 ? W_WING_REPAIR : steps * W_WING_STEP;
    st.wingWorkDone += work;
    op.progress = total <= 0 ? 1 : clamp01(st.wingWorkDone / total);

    // adjustment clicks land as real setup changes while the mechanics work
    const stepUnit = repair && this.frontWingDamage > 0 && steps > 0 ? W_WING_REPAIR / (steps + 1) : W_WING_STEP;
    const stepsDone = Math.min(steps, Math.floor(st.wingWorkDone / Math.max(stepUnit, 1e-4)));
    const want = this.wingStartValue + this.wingTargetDir * stepsDone;
    while (this.wingValue !== want) {
      this.wingValue += Math.sign(want - this.wingValue);
      this.emit({ type: "wing_step", value: this.wingValue, t: this.stopTime });
    }
    if (repair && this.frontWingDamage > 0 && st.wingWorkDone >= W_WING_REPAIR) {
      this.frontWingDamage = 0;
      this.emit({ type: "wing_repaired", t: this.stopTime });
    }
    if (st.wingWorkDone >= total) {
      op.status = "completed";
      op.progress = 1;
      op.completedAt = this.stopTime;
      this.wingEnd = this.stopTime;
      this.emit({ type: "wing_done", t: this.stopTime });
    }
  }

  private needsRepair(): boolean {
    if (this.plan.repairWing === "No") return false;
    if (this.plan.repairWing === "Yes") return true;
    return this.frontWingDamage > REPAIR_DAMAGE_THRESHOLD;
  }

  private refreshWingRequirement(): void {
    if (this.wingLocked) return;
    const target = this.plan.wingTarget ?? this.wingValue;
    const required = target !== this.wingValue || (this.needsRepair() && this.frontWingDamage > 0);
    const op = this.ops.frontWing;
    op.required = required;
    if (!required) {
      op.status = "waiting";
      op.progress = 0;
    }
  }

  private wingWorkLeft(): number {
    const op = this.ops.frontWing;
    if (!op.required || op.status === "completed") return 0;
    const target = this.plan.wingTarget ?? this.wingValue;
    const total =
      this.needsRepair() && this.frontWingDamage > 0
        ? W_WING_REPAIR
        : Math.abs(target - this.wingStartValue) * W_WING_STEP;
    const left = Math.max(total - this.internal.frontWing.wingWorkDone, 0);
    return left + (op.status === "working" ? 0 : W_POSITION);
  }

  private idealTime(): number {
    // fault-free, hold-free stop for the same plan: jacks + longest wheel + jacks down
    const wheel = W_REMOVE + W_FIT;
    const wing = this.wingWorkLeft();
    return (W_POSITION + W_JACK_UP + Math.max(wheel, wing) + W_JACK_DOWN) / this.crewRate;
  }

  private emit(e: PitEvent): void {
    this.events.push(e);
    this.onEvent?.(e);
  }
}
