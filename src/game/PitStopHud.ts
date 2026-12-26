import { type Car, TIRE_SPECS, type TireCompound, type TrackWeather } from "./Car";
import { PIT_OPS, type PitOp, type PitOpId, type PitOpStatus, type PitStopSession } from "./PitStopSession";

/**
 * Premium pit-stop HUD. Pure view: every number and state comes from the Car / PitStopSession,
 * and every control calls back into the game (which routes it to the real session).
 */

export interface PitHudCallbacks {
  onCompound(c: TireCompound): void;
  onWing(level: number): void;
  onRepair(mode: "Auto" | "Yes" | "No"): void;
}

export interface PitHudContext {
  weather: TrackWeather;
  /** wing level the crew will end up with: live session target, else the queued target, else current */
  wingTarget: number;
  wingCurrent: number;
  /** seconds lost driving the pit lane at the limiter vs. racing the same stretch */
  laneLoss: number;
}

const COMPOUNDS: readonly TireCompound[] = ["soft", "medium", "hard", "inter", "wet"];
const LINGER_MS = 900;

const STATUS_LABEL: Record<PitOpStatus, string> = {
  waiting: "WAITING",
  preparing: "PREPARING",
  working: "WORKING",
  completed: "COMPLETE",
  failed: "FAILED",
};

const ICONS: Record<PitOpId, string> = {
  jackFront:
    '<svg viewBox="0 0 24 24"><path d="M4 19h16M8 19v-4l4-8 4 8v4M10 11h4"/></svg>',
  jackRear:
    '<svg viewBox="0 0 24 24"><path d="M4 19h16M8 19v-4l4-8 4 8v4M10 11h4"/></svg>',
  wheelFL: wheelIcon(),
  wheelFR: wheelIcon(),
  wheelRL: wheelIcon(),
  wheelRR: wheelIcon(),
  frontWing:
    '<svg viewBox="0 0 24 24"><path d="M2 16h20M4 12l16-3M6 8l12-2"/></svg>',
};

function wheelIcon(): string {
  return '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3"/><path d="M12 4v5M12 15v5M4 12h5M15 12h5"/></svg>';
}

function tyreSvg(color: string): string {
  const lugs = [0, 72, 144, 216, 288]
    .map((a) => {
      const r = (a * Math.PI) / 180;
      return `<circle cx="${(50 + Math.cos(r) * 11).toFixed(1)}" cy="${(50 + Math.sin(r) * 11).toFixed(1)}" r="2.2" fill="#9aa3b2"/>`;
    })
    .join("");
  return `<svg viewBox="0 0 100 100" class="pitx-tyre-svg" aria-hidden="true">
    <circle cx="50" cy="50" r="46" fill="#0b0c0f"/>
    <circle cx="50" cy="50" r="46" fill="none" stroke="#1c1f26" stroke-width="2" stroke-dasharray="3 3"/>
    <circle cx="50" cy="50" r="37" fill="none" stroke="${color}" stroke-width="5" class="pitx-sidewall"/>
    <circle cx="50" cy="50" r="29" fill="#242831"/>
    <circle cx="50" cy="50" r="20" fill="#14161b" stroke="#3a404c" stroke-width="1.2"/>
    ${lugs}<circle cx="50" cy="50" r="4.4" fill="#cfd5df"/>
  </svg>`;
}

const f2 = (v: number): string => v.toFixed(2);

export class PitStopHud {
  private readonly el = {} as Record<string, HTMLElement>;
  private readonly tyreBtns = new Map<TireCompound, HTMLButtonElement>();
  private readonly opRows = new Map<PitOpId, { row: HTMLElement; status: HTMLElement; bar: HTMLElement; crew: HTMLElement }>();
  private wingSlider!: HTMLInputElement;
  private readonly repairBtns = new Map<string, HTMLButtonElement>();
  private lingerUntil = 0;
  private lastSession: PitStopSession | null = null;
  private wasOpen = false;
  private completeShown = false;

  constructor(
    private readonly root: HTMLElement,
    private readonly cb: PitHudCallbacks
  ) {
    this.build();
  }

  // ---- public ---------------------------------------------------------------------------------
  /** returns true while the HUD is on screen */
  public update(car: Car, ctx: PitHudContext): boolean {
    const now = performance.now();
    const stage = car.pitStage;
    const active = car.pitting && (stage === "entering" || stage === "servicing");
    const session = car.pitSession;

    if (active) this.lingerUntil = 0;
    else if (this.wasOpen && this.lingerUntil === 0 && session?.finished) this.lingerUntil = now + LINGER_MS;
    const leavingFast = stage === "exiting" && Math.abs(car.speed) > 7;
    const lingering = !active && !leavingFast && now < this.lingerUntil && session === this.lastSession && session !== null;
    const open = active || lingering;

    this.root.classList.toggle("hidden", !open);
    if (open !== this.wasOpen) {
      this.root.classList.toggle("pitx-open", open);
      if (open) this.onOpen(car);
      this.wasOpen = open;
    }
    if (!open) return false;
    this.lastSession = session;

    this.updateHeader(car, session, stage, lingering);
    this.updateTyres(car, session, ctx);
    this.updateOps(session);
    this.updateWing(car, session, ctx);
    this.updatePerformance(car, session, ctx);
    this.updateComplete(session);
    return true;
  }

  // ---- build ----------------------------------------------------------------------------------
  private build(): void {
    this.root.className = "pitx hidden";
    this.root.setAttribute("role", "region");
    this.root.setAttribute("aria-label", "Pit stop");
    this.root.innerHTML = `
      <header class="pitx-head pitx-in" style="--i:0">
        <div class="pitx-team"><span class="pitx-teambar"></span><div><b data-k="team">TEAM</b><small data-k="driver"></small></div></div>
        <div class="pitx-state"><i class="pitx-dot"></i><span data-k="state">PIT STOP ACTIVE</span></div>
        <div class="pitx-op"><label>CURRENT OPERATION</label><b data-k="op">—</b></div>
        <div class="pitx-clock">
          <div><label>ELAPSED</label><b data-k="elapsed">0.00</b></div>
          <div><label>EST. REMAINING</label><b data-k="remain">0.00</b></div>
        </div>
        <div class="pitx-chip" data-k="status">APPROACH</div>
      </header>

      <section class="pitx-col pitx-left">
        <div class="pitx-card pitx-in" style="--i:1">
          <h3>TYRE COMPOUND <em data-k="tyrelock"></em></h3>
          <div class="pitx-tyres" role="radiogroup" aria-label="Tyre compound">
            ${COMPOUNDS.map((c) => {
              const t = TIRE_SPECS[c];
              return `<button type="button" class="pitx-tyre" data-c="${c}" role="radio" aria-checked="false" style="--c:${t.cssColor}">
                ${tyreSvg(t.cssColor)}
                <span class="pitx-badge">${t.short}</span>
                <b>${t.label}</b>
                <small data-k="cond-${c}">NEW</small>
                <small class="pitx-sub" data-k="stat-${c}"></small>
                <span class="pitx-sel">SELECTED</span>
              </button>`;
            }).join("")}
          </div>
          <div class="pitx-keys"><kbd>T</kbd> cycle compound</div>
        </div>

        <div class="pitx-card pitx-in" style="--i:2">
          <h3>FRONT WING <em data-k="winglock"></em></h3>
          <div class="pitx-wing">
            <svg viewBox="0 0 120 60" class="pitx-wing-svg" aria-hidden="true">
              <path d="M8 48h104" stroke="#3a404c" stroke-width="2"/>
              <rect x="10" y="40" width="100" height="5" rx="2" fill="#1b1e25" stroke="#4a5160"/>
              <g class="pitx-flap" data-k="flap"><rect x="14" y="30" width="92" height="4" rx="2" fill="var(--team)"/></g>
              <g class="pitx-flap2" data-k="flap2"><rect x="18" y="22" width="84" height="3" rx="1.5" fill="#cfd5df"/></g>
            </svg>
            <div class="pitx-wingvals">
              <div><label>CURRENT</label><b data-k="wcur">5</b><small>/10</small></div>
              <div class="pitx-arrow">›</div>
              <div><label>TARGET</label><b data-k="wtar" class="pitx-target">5</b><small>/10</small></div>
            </div>
          </div>
          <input type="range" min="1" max="10" step="1" value="5" class="pitx-slider" data-k="wslider" aria-label="Front wing level" />
          <div class="pitx-wingnote" data-k="wnote"></div>
          <div class="pitx-repair"><label>WING DAMAGE <b data-k="dmg">0%</b></label>
            <div class="pitx-seg" role="radiogroup" aria-label="Repair damage">
              ${["Auto", "Yes", "No"].map((m) => `<button type="button" data-r="${m}" role="radio" aria-checked="false">${m}</button>`).join("")}
            </div>
          </div>
          <div class="pitx-keys"><kbd>[</kbd> <kbd>]</kbd> wing level · <kbd>X</kbd> abort stop</div>
        </div>
      </section>

      <section class="pitx-col pitx-right">
        <div class="pitx-card pitx-in" style="--i:3">
          <h3>CREW OPERATIONS</h3>
          <ul class="pitx-ops">
            ${PIT_OPS.map(
              (id) => `<li class="pitx-op-row st-waiting" data-op="${id}">
                <span class="pitx-ico">${ICONS[id]}</span>
                <div class="pitx-op-main"><div class="pitx-op-top"><b data-k="n-${id}"></b><span class="pitx-st" data-k="s-${id}">WAITING</span></div>
                <small data-k="c-${id}"></small>
                <div class="pitx-track"><div class="pitx-fill" data-k="b-${id}"></div></div></div>
                <svg class="pitx-check" viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>
              </li>`
            ).join("")}
          </ul>
        </div>

        <div class="pitx-card pitx-in" style="--i:4">
          <h3>PIT-STOP PERFORMANCE</h3>
          <div class="pitx-perf">
            <div><label>EST. STOP</label><b data-k="p-est">—</b></div>
            <div><label>ELAPSED</label><b data-k="p-el">0.00</b></div>
            <div><label>TYRE CHANGE</label><b data-k="p-tyre">—</b></div>
            <div><label>REPAIR</label><b data-k="p-rep">—</b></div>
            <div><label>EXPECTED TIME LOSS</label><b data-k="p-loss">—</b></div>
            <div><label>CREW</label><b data-k="p-crew">—</b></div>
          </div>
          <div class="pitx-release" data-k="release"><i></i><span data-k="rel-text">RELEASE: WAITING</span></div>
        </div>
      </section>

      <div class="pitx-complete" data-k="complete" aria-live="polite">
        <svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>
        <div><b data-k="c-title">PIT STOP COMPLETE</b><span data-k="c-time">0.00s</span></div>
        <em data-k="c-sub"></em>
      </div>`;

    this.root.querySelectorAll<HTMLElement>("[data-k]").forEach((n) => {
      this.el[n.dataset.k!] = n;
    });
    this.root.querySelectorAll<HTMLButtonElement>(".pitx-tyre").forEach((b) => {
      const c = b.dataset.c as TireCompound;
      this.tyreBtns.set(c, b);
      b.addEventListener("click", () => this.cb.onCompound(c));
    });
    this.root.querySelectorAll<HTMLElement>(".pitx-op-row").forEach((row) => {
      const id = row.dataset.op as PitOpId;
      this.opRows.set(id, {
        row,
        status: row.querySelector(`[data-k="s-${id}"]`)!,
        bar: row.querySelector(`[data-k="b-${id}"]`)!,
        crew: row.querySelector(`[data-k="c-${id}"]`)!,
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
    this.completeShown = false;
    this.el.complete.classList.remove("show", "abort");
    this.root.style.setProperty("--team", "#" + car.team.primaryHex.toString(16).padStart(6, "0"));
    this.el.team.textContent = car.team.teamName.toUpperCase();
    this.el.driver.textContent = `#${car.team.carNumber} · ${car.team.driverName}`;
    // restart the staggered entrance
    this.root.classList.remove("pitx-open");
    void this.root.offsetWidth;
    this.root.classList.add("pitx-open");
  }

  // ---- updates --------------------------------------------------------------------------------
  private updateHeader(car: Car, s: PitStopSession | null, stage: Car["pitStage"], lingering: boolean): void {
    const live = !!s && !s.finished;
    const state = this.el.state;
    state.textContent = lingering
      ? s?.aborted
        ? "PIT STOP ABORTED"
        : "PIT STOP COMPLETE"
      : stage === "entering"
        ? "APPROACHING PIT BOX"
        : "PIT STOP ACTIVE";
    this.root.classList.toggle("pitx-live", live);
    this.root.classList.toggle("pitx-finished", !!s?.finished);
    this.el.op.textContent = s ? s.currentOperation : "Entering the box — set your plan";
    const t = s ? (s.finalStopTime ?? s.stopTime) : 0;
    this.el.elapsed.textContent = f2(t);
    this.el.remain.textContent = s && !s.finished ? f2(s.estimatedRemaining) : s ? "0.00" : f2(car.pitDuration);
    const chip = this.el.status;
    let txt = "APPROACH";
    let cls = "wait";
    if (s) {
      switch (s.phase) {
        case "penalty_hold":
          txt = "PENALTY";
          cls = "fail";
          break;
        case "arrival":
          txt = "CREW READY";
          break;
        case "lifting":
          txt = "LIFTING";
          cls = "work";
          break;
        case "service":
          txt = WHEEL_FAULT(s) ? "FAULT" : "SERVICING";
          cls = WHEEL_FAULT(s) ? "fail" : "work";
          break;
        case "lowering":
          txt = "LOWERING";
          cls = "work";
          break;
        case "release":
          txt = s.releaseSafe ? "RELEASE" : "HOLD";
          cls = s.releaseSafe ? "go" : "fail";
          break;
        case "done":
          txt = "GO";
          cls = "go";
          break;
        case "aborted":
          txt = "ABORTED";
          cls = "fail";
          break;
      }
    }
    chip.textContent = txt;
    chip.className = `pitx-chip ${cls}`;
  }

  private updateTyres(car: Car, s: PitStopSession | null, ctx: PitHudContext): void {
    const chosen = s ? s.plan.compound : car.nextTireCompound;
    const locked = !!s && (s.compoundLocked || s.finished);
    const temps = car.tireTemps;
    const avgTemp = Math.round((temps.fl + temps.fr + temps.rl + temps.rr) / 4);
    for (const c of COMPOUNDS) {
      const b = this.tyreBtns.get(c)!;
      const spec = TIRE_SPECS[c];
      const sel = c === chosen;
      b.classList.toggle("sel", sel);
      b.setAttribute("aria-checked", String(sel));
      b.disabled = locked;
      const fitted = c === car.tireCompound && !(s?.finished && !s.aborted && sel);
      this.el[`cond-${c}`].textContent = fitted ? `WORN ${Math.round(car.tireWear)}% · ${avgTemp}°C` : "NEW";
      const grip =
        ctx.weather === "dry" ? spec.dryGrip : ctx.weather === "damp" ? spec.dampGrip : spec.wetGrip;
      this.el[`stat-${c}`].textContent = `GRIP ${grip.toFixed(2)} · WEAR ×${spec.wearRate.toFixed(2)}`;
    }
    this.el.tyrelock.textContent = locked ? "LOCKED — TYRES OFF" : "";
  }

  private updateOps(s: PitStopSession | null): void {
    for (const id of PIT_OPS) {
      const r = this.opRows.get(id)!;
      const op: PitOp | null = s ? s.ops[id] : null;
      const status: PitOpStatus = op ? op.status : "waiting";
      const required = op ? op.required : true;
      this.el[`n-${id}`].textContent = op ? op.label : id;
      r.crew.textContent = op ? (required ? op.crew + (op.faults ? ` · ${op.faults} fault${op.faults > 1 ? "s" : ""}` : "") : "No adjustment queued") : "";
      const label = !required && status === "waiting" ? "NOT REQUIRED" : STATUS_LABEL[status];
      r.status.textContent = label;
      const prev = r.row.className.match(/st-\w+/)?.[0];
      const next = `st-${!required && status === "waiting" ? "skip" : status}`;
      if (prev !== next) {
        if (prev) r.row.classList.remove(prev);
        r.row.classList.add(next);
      }
      const pct = !required ? 0 : Math.round((op?.progress ?? 0) * 100);
      r.bar.style.width = `${pct}%`;
    }
  }

  private updateWing(car: Car, s: PitStopSession | null, ctx: PitHudContext): void {
    const cur = s ? s.wingValue : ctx.wingCurrent;
    const tar = ctx.wingTarget;
    this.el.wcur.textContent = String(cur);
    this.el.wtar.textContent = String(tar);
    this.el.wtar.classList.toggle("diff", tar !== cur);
    const locked = !!s && (s.wingLocked || s.finished);
    if (document.activeElement !== this.wingSlider) this.wingSlider.value = String(tar);
    this.wingSlider.disabled = locked;
    // flap angle is a visual of the 1..10 level, not a separate physics value
    const ang = (v: number): number => -(4 + (v - 1) * 2.6);
    this.el.flap.style.transform = `rotate(${ang(cur)}deg)`;
    this.el.flap2.style.transform = `rotate(${ang(cur) * 1.25}deg)`;
    this.el.winglock.textContent = locked && s?.wingRequired ? (s.ops.frontWing.status === "completed" ? "APPLIED" : "CREW WORKING") : "";
    const damage = Math.round((s ? s.frontWingDamage : car.frontWingDamage) * 100);
    this.el.dmg.textContent = `${damage}%`;
    const mode = s ? s.plan.repairWing : car.pitPlan.repairWing;
    for (const [m, b] of this.repairBtns) {
      b.classList.toggle("sel", m === mode);
      b.setAttribute("aria-checked", String(m === mode));
      b.disabled = locked;
    }
    this.el.wnote.textContent = locked
      ? "Locked — wing crew has committed"
      : tar !== cur
        ? `Crew will change level ${cur} → ${tar} (${Math.abs(tar - cur)} click${Math.abs(tar - cur) > 1 ? "s" : ""})`
        : "No change queued — keeps current setup";
  }

  private updatePerformance(car: Car, s: PitStopSession | null, ctx: PitHudContext): void {
    const est = s ? s.estimatedTotal : car.pitDuration;
    this.el["p-est"].textContent = `${f2(est)}s`;
    this.el["p-el"].textContent = `${f2(s ? (s.finalStopTime ?? s.stopTime) : 0)}s`;
    this.el["p-tyre"].textContent = s && s.tyreChangeTime > 0 ? `${f2(s.tyreChangeTime)}s` : "—";
    this.el["p-rep"].textContent = s && s.repairTime > 0 ? `${f2(s.repairTime)}s` : s && !s.wingRequired ? "none" : "—";
    this.el["p-loss"].textContent = `${(ctx.laneLoss + est).toFixed(1)}s`;
    this.el["p-crew"].textContent = s ? `${s.crewPerformance}%` : "—";
    const rel = this.el.release;
    let cls = "wait";
    let txt = "RELEASE: WAITING FOR SERVICE";
    if (s) {
      if (s.phase === "release") {
        cls = s.releaseSafe ? "go" : "hold";
        txt = s.releaseSafe ? "RELEASE: SAFE — GO" : "RELEASE: HOLD — PIT EXIT NOT CLEAR";
      } else if (s.phase === "done") {
        cls = "go";
        txt = "RELEASED";
      } else if (s.phase === "aborted") {
        cls = "hold";
        txt = "STOP ABORTED";
      }
    }
    rel.className = `pitx-release ${cls}`;
    this.el["rel-text"].textContent = txt;
  }

  private updateComplete(s: PitStopSession | null): void {
    if (!s || !s.finished) return;
    if (!this.completeShown) {
      this.completeShown = true;
      const box = this.el.complete;
      box.classList.toggle("abort", s.aborted);
      this.el["c-title"].textContent = s.aborted ? "PIT STOP ABORTED" : "PIT STOP COMPLETE";
      this.el["c-time"].textContent = `${f2(s.finalStopTime ?? s.stopTime)}s`;
      this.el["c-sub"].textContent = s.aborted
        ? (s.abortedReason ?? "")
        : `Crew ${s.crewPerformance}%${s.holdTime > 0.05 ? ` · held ${f2(s.holdTime)}s` : ""} — release ${s.releaseSafe ? "clear" : "pending"}`;
      box.classList.add("show");
    }
  }
}

function WHEEL_FAULT(s: PitStopSession): boolean {
  return (["wheelFL", "wheelFR", "wheelRL", "wheelRR"] as const).some((id) => s.ops[id].status === "failed");
}
