import { type Car, TIRE_SPECS, type TireCompound, type TrackWeather } from "./Car";
import { carNo } from "./GtRoster";
import { PIT_OPS, type PitOp, type PitOpId, type PitStopSession } from "./PitStopSession";

/**
 * Streamlined 3-zone F1 TV broadcast pit-stop HUD.
 * Keeps the center 55–65% of the viewport completely open for the 3D car & pit crew,
 * with zero duplicate timers or status readouts.
 */

export interface PitHudCallbacks {
  onCompound(c: TireCompound): void;
  onWing(level: number): void;
  onRepair(mode: "Auto" | "Yes" | "No"): void;
}

export interface PitHudContext {
  weather: TrackWeather;
  wingTarget: number;
  wingCurrent: number;
  laneLoss: number;
}

const COMPOUNDS: readonly TireCompound[] = ["soft", "medium", "hard", "inter", "wet"];
const LINGER_MS = 1100;

const DIAG_LABELS: Record<PitOpId, string> = {
  frontWing: "WING",
  jackFront: "F.JACK",
  wheelFL: "FL",
  wheelFR: "FR",
  wheelRL: "RL",
  wheelRR: "RR",
  jackRear: "R.JACK",
};

const f2 = (v: number): string => v.toFixed(2);

function hasWheelFault(s: PitStopSession): boolean {
  return (["wheelFL", "wheelFR", "wheelRL", "wheelRR"] as const).some(
    (id) => s.ops[id].status === "failed"
  );
}

export class PitStopHud {
  private readonly el = {} as Record<string, HTMLElement>;
  private readonly tyreBtns = new Map<TireCompound, HTMLButtonElement>();
  private readonly diagNodes = new Map<
    PitOpId,
    { node: HTMLElement; val: HTMLElement; fill: HTMLElement }
  >();
  private wingSlider!: HTMLInputElement;
  private readonly repairBtns = new Map<string, HTMLButtonElement>();
  private lingerUntil = 0;
  private lastSession: PitStopSession | null = null;
  private wasOpen = false;

  constructor(
    private readonly root: HTMLElement,
    private readonly cb: PitHudCallbacks
  ) {
    this.build();
  }

  /** Returns true while the pit-stop overlay is visible on screen. */
  public update(car: Car, ctx: PitHudContext): boolean {
    const now = performance.now();
    const stage = car.pitStage;
    const active = car.pitting && (stage === "entering" || stage === "servicing");
    const session = car.pitSession;

    if (active) this.lingerUntil = 0;
    else if (this.wasOpen && this.lingerUntil === 0 && session?.finished) {
      this.lingerUntil = now + LINGER_MS;
    }

    const leavingFast = stage === "exiting" && Math.abs(car.speed) > 7;
    const lingering =
      !active &&
      !leavingFast &&
      now < this.lingerUntil &&
      session === this.lastSession &&
      session !== null;
    const open = active || lingering;

    this.root.classList.toggle("hidden", !open);
    if (open !== this.wasOpen) {
      this.root.classList.toggle("pitx-open", open);
      if (open) this.onOpen(car);
      this.wasOpen = open;
    }
    if (!open) return false;
    this.lastSession = session;

    this.updateTopPill(car, session, stage, lingering);
    this.updateStrategy(car, session, ctx);
    this.updateDiagram(session);
    this.updateSummary(car, session, ctx);
    return true;
  }

  private build(): void {
    this.root.className = "pitx hidden";
    this.root.setAttribute("role", "region");
    this.root.setAttribute("aria-label", "Pit stop");
    this.root.innerHTML = `
      <!-- ZONE A: Top-Center Broadcast Pit Status & Single Stationary Timer Pill -->
      <header class="pitx-top-pill pitx-in" style="--i:0">
        <div class="pitx-driver">
          <span class="pitx-teambar"></span>
          <div class="pitx-driver-meta">
            <b data-k="driver">#16 LECLERC</b>
            <small data-k="team">SCUDERIA ROSSA</small>
          </div>
        </div>

        <div class="pitx-center-readout">
          <b class="pitx-timer" data-k="timer">0.00s</b>
          <small class="pitx-op-line" data-k="op">APPROACHING PIT BOX</small>
        </div>

        <div class="pitx-gantry" data-k="gantry" data-state="amber">
          <span class="pitx-lights" aria-hidden="true">
            <i class="pitx-l red"></i>
            <i class="pitx-l amber"></i>
            <i class="pitx-l green"></i>
          </span>
          <b data-k="gantry-label">STOPPING</b>
        </div>
      </header>

      <!-- ZONE B: Compact Left Dock — Pit Strategy (Tyre & Front Wing) -->
      <aside class="pitx-dock pitx-left pitx-in" style="--i:1" data-k="left-dock">
        <div class="pitx-section-head">
          <span>TYRE STRATEGY</span>
          <em data-k="tyrelock"></em>
        </div>
        <div class="pitx-tyre-row" role="radiogroup" aria-label="Tyre compound">
          ${COMPOUNDS.map((c) => {
            const t = TIRE_SPECS[c];
            return `<button type="button" class="pitx-tyre-pill" data-c="${c}" role="radio" aria-checked="false" style="--c:${t.cssColor}" title="${t.label}">
              <span class="pitx-ring">${t.short}</span>
              <small data-k="cond-${c}">NEW</small>
            </button>`;
          }).join("")}
        </div>
        <div class="pitx-micro-row">
          <span data-k="tyre-stat">SELECT COMPOUND</span>
          <span class="pitx-kbd-hint"><kbd>T</kbd></span>
        </div>

        <div class="pitx-wing-wrap" data-k="wing-wrap">
          <div class="pitx-divider"></div>
          <div class="pitx-section-head">
            <span>FRONT WING</span>
            <span class="pitx-wing-ratio">
              <b data-k="wcur">5/10</b> &rarr; <b data-k="wtar" class="pitx-wtar">5/10</b>
            </span>
          </div>
          <input type="range" min="1" max="10" step="1" value="5" class="pitx-slider" data-k="wslider" aria-label="Front wing level" />
          <div class="pitx-wing-foot">
            <span class="pitx-dmg-tag">DMG <b data-k="dmg">0%</b></span>
            <div class="pitx-seg" role="radiogroup" aria-label="Repair damage">
              ${["Auto", "Yes", "No"]
                .map(
                  (m) =>
                    `<button type="button" data-r="${m}" role="radio" aria-checked="false">${m}</button>`
                )
                .join("")}
            </div>
            <span class="pitx-kbd-hint"><kbd>[</kbd><kbd>]</kbd></span>
          </div>
        </div>
      </aside>

      <!-- ZONE C: Compact Right Dock — Top-Down Car Crew Diagram & 3-Metric Footer -->
      <aside class="pitx-dock pitx-right pitx-in" style="--i:2">
        <div class="pitx-section-head">
          <span>CREW STATUS</span>
          <em data-k="crew-sub">READY</em>
        </div>

        <div class="pitx-diagram" aria-label="Top-down pit crew status diagram">
          <!-- Minimal top-down F1/race car silhouette -->
          <svg viewBox="0 0 120 190" class="pitx-car-svg" aria-hidden="true">
            <rect x="20" y="18" width="80" height="10" rx="3" class="pitx-sil-wing"/>
            <path d="M52 28 L68 28 L72 68 L84 78 L86 126 L74 148 L66 168 L54 168 L46 148 L34 126 L36 78 L48 68 Z" class="pitx-sil-body"/>
            <ellipse cx="60" cy="96" rx="10" ry="18" class="pitx-sil-cockpit"/>
            <rect x="26" y="164" width="68" height="10" rx="2" class="pitx-sil-wing"/>
            <!-- 4 static wheel outlines inside chassis silhouette -->
            <rect x="22" y="42" width="14" height="28" rx="3" class="pitx-sil-wheel"/>
            <rect x="84" y="42" width="14" height="28" rx="3" class="pitx-sil-wheel"/>
            <rect x="20" y="128" width="16" height="30" rx="3" class="pitx-sil-wheel"/>
            <rect x="84" y="128" width="16" height="30" rx="3" class="pitx-sil-wheel"/>
          </svg>

          ${PIT_OPS.map(
            (id) => `<div class="pitx-node node-${id} st-waiting" data-op="${id}">
              <span class="pitx-node-lbl">${DIAG_LABELS[id]}</span>
              <span class="pitx-node-val" data-k="nv-${id}">--</span>
              <div class="pitx-node-bar"><i data-k="nb-${id}"></i></div>
            </div>`
          ).join("")}
        </div>

        <div class="pitx-summary">
          <div>
            <small>TYRE CHANGE</small>
            <b data-k="sum-tyre">—</b>
          </div>
          <div>
            <small>TOTAL LOSS</small>
            <b data-k="sum-loss">—</b>
          </div>
          <div>
            <small>CREW RATING</small>
            <b data-k="sum-crew">—</b>
          </div>
        </div>
      </aside>
    `;

    this.root.querySelectorAll<HTMLElement>("[data-k]").forEach((n) => {
      this.el[n.dataset.k!] = n;
    });
    this.root.querySelectorAll<HTMLButtonElement>(".pitx-tyre-pill").forEach((b) => {
      const c = b.dataset.c as TireCompound;
      this.tyreBtns.set(c, b);
      b.addEventListener("click", () => this.cb.onCompound(c));
    });
    this.root.querySelectorAll<HTMLElement>(".pitx-node").forEach((node) => {
      const id = node.dataset.op as PitOpId;
      this.diagNodes.set(id, {
        node,
        val: node.querySelector(`[data-k="nv-${id}"]`)!,
        fill: node.querySelector(`[data-k="nb-${id}"]`)!,
      });
    });
    this.wingSlider = this.el.wslider as HTMLInputElement;
    this.wingSlider.addEventListener("input", () => this.cb.onWing(Number(this.wingSlider.value)));
    this.root.querySelectorAll<HTMLButtonElement>("[data-r]").forEach((b) => {
      this.repairBtns.set(b.dataset.r!, b);
      b.addEventListener("click", () => this.cb.onRepair(b.dataset.r as "Auto" | "Yes" | "No"));
    });
  }

  private onOpen(car: Car): void {
    this.root.style.setProperty("--team", "#" + car.team.primaryHex.toString(16).padStart(6, "0"));
    this.el.driver.textContent = `#${carNo(car.team)} ${car.team.driverName}`;
    this.el.team.textContent = car.team.teamName.toUpperCase();
    this.root.classList.remove("pitx-open");
    void this.root.offsetWidth;
    this.root.classList.add("pitx-open");
  }

  private updateTopPill(
    _car: Car,
    s: PitStopSession | null,
    stage: Car["pitStage"],
    lingering: boolean
  ): void {
    const t = s ? (s.finalStopTime ?? s.stopTime) : 0;
    this.el.timer.textContent = `${f2(t)}s`;

    let opText = stage === "entering" ? "APPROACHING PIT BOX" : "IN PIT BOX";
    let gantryState: "red" | "amber" | "green" = "amber";
    let gantryLabel = "STOPPING";

    if (s) {
      opText = s.currentOperation.toUpperCase();
      switch (s.phase) {
        case "penalty_hold":
          gantryState = "red";
          gantryLabel = "PENALTY";
          break;
        case "arrival":
          gantryState = "amber";
          gantryLabel = "READY";
          break;
        case "lifting":
        case "service":
          gantryState = hasWheelFault(s) ? "red" : "amber";
          gantryLabel = hasWheelFault(s) ? "FAULT" : "SERVICING";
          break;
        case "lowering":
          gantryState = "amber";
          gantryLabel = "LOWERING";
          break;
        case "release":
          gantryState = s.releaseSafe ? "green" : "red";
          gantryLabel = s.releaseSafe ? "GO — RELEASED" : "HOLD TRAFFIC";
          break;
        case "done":
          gantryState = "green";
          gantryLabel = lingering ? "GO — RELEASED" : "GO — RELEASED";
          break;
        case "aborted":
          gantryState = "red";
          gantryLabel = "ABORTED";
          break;
      }
    }

    this.el.op.textContent = opText;
    this.el.gantry.dataset.state = gantryState;
    this.el["gantry-label"].textContent = gantryLabel;
  }

  private updateStrategy(car: Car, s: PitStopSession | null, ctx: PitHudContext): void {
    const chosen = s ? s.plan.compound : car.nextTireCompound;
    const locked =
      !!s &&
      (s.compoundLocked ||
        s.phase === "penalty_hold" ||
        s.phase === "lowering" ||
        s.phase === "release" ||
        s.finished);
    const wingLocked = !!s && (s.wingLocked || s.phase === "penalty_hold" || s.finished);

    this.el["left-dock"].classList.toggle("pitx-locked", locked);
    this.el["wing-wrap"].classList.toggle("collapsed", locked);
    this.el.tyrelock.textContent = locked ? "LOCKED" : "";

    for (const c of COMPOUNDS) {
      const btn = this.tyreBtns.get(c)!;
      const sel = c === chosen;
      btn.classList.toggle("sel", sel);
      btn.setAttribute("aria-checked", String(sel));
      btn.disabled = locked;
      const isCurrentWorn = c === car.tireCompound && !(s?.finished && !s.aborted && sel);
      this.el[`cond-${c}`].textContent = isCurrentWorn ? `USED` : "NEW";
    }

    const spec = TIRE_SPECS[chosen];
    const grip =
      ctx.weather === "dry" ? spec.dryGrip : ctx.weather === "damp" ? spec.dampGrip : spec.wetGrip;
    this.el["tyre-stat"].textContent = `${spec.label.toUpperCase()} · GRIP ${grip.toFixed(2)} · WEAR ×${spec.wearRate.toFixed(2)}`;

    const cur = s ? s.wingValue : ctx.wingCurrent;
    const tar = ctx.wingTarget;
    this.el.wcur.textContent = `${cur}/10`;
    this.el.wtar.textContent = `${tar}/10`;
    this.el.wtar.classList.toggle("diff", tar !== cur);
    if (document.activeElement !== this.wingSlider) {
      this.wingSlider.value = String(tar);
    }
    this.wingSlider.disabled = wingLocked;

    const dmgPct = Math.round((s ? s.frontWingDamage : car.frontWingDamage) * 100);
    this.el.dmg.textContent = `${dmgPct}%`;

    const mode = s ? s.plan.repairWing : car.pitPlan.repairWing;
    for (const [m, b] of this.repairBtns) {
      b.classList.toggle("sel", m === mode);
      b.setAttribute("aria-checked", String(m === mode));
      b.disabled = wingLocked;
    }
  }

  private updateDiagram(s: PitStopSession | null): void {
    let completedCount = 0;
    let requiredCount = 0;
    let anyFault = false;

    for (const id of PIT_OPS) {
      const ref = this.diagNodes.get(id)!;
      const op: PitOp | null = s ? s.ops[id] : null;
      const required = op ? op.required : id !== "frontWing";
      const status = op ? op.status : "waiting";

      if (required) requiredCount += 1;
      if (status === "completed") completedCount += 1;
      if (status === "failed") anyFault = true;

      let stateClass = "st-waiting";
      let valText = "--";
      let pct = 0;

      if (!required) {
        stateClass = "st-skip";
        valText = "OFF";
      } else if (s?.phase === "penalty_hold") {
        stateClass = "st-hold";
        valText = "HOLD";
      } else if (status === "completed") {
        stateClass = "st-done";
        valText = "✓";
        pct = 100;
      } else if (status === "failed") {
        stateClass = "st-fault";
        valText = "FAULT";
        pct = Math.max(25, Math.round((op?.progress ?? 0) * 100));
      } else if (status === "working" || status === "preparing") {
        stateClass = "st-work";
        pct = Math.round((op?.progress ?? 0) * 100);
        valText = status === "preparing" ? "SET" : `${pct}%`;
      }

      ref.node.className = `pitx-node node-${id} ${stateClass}`;
      ref.val.textContent = valText;
      ref.fill.style.width = `${pct}%`;
    }

    this.el["crew-sub"].textContent = anyFault
      ? "WHEEL FAULT"
      : s?.phase === "penalty_hold"
        ? "MECHANICS LOCKED"
        : `${completedCount}/${Math.max(1, requiredCount)} DONE`;
  }

  private updateSummary(car: Car, s: PitStopSession | null, ctx: PitHudContext): void {
    const est = s ? s.estimatedTotal : car.pitDuration;
    this.el["sum-tyre"].textContent = s && s.tyreChangeTime > 0 ? `${f2(s.tyreChangeTime)}s` : "—";
    this.el["sum-loss"].textContent = `${(ctx.laneLoss + est).toFixed(1)}s`;
    this.el["sum-crew"].textContent = s ? `${s.crewPerformance}%` : "—";
  }
}
