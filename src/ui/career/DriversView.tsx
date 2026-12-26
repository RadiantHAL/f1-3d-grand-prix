import React, { useState } from "react";
import { ArrowRight, Crosshair, Search, ShieldCheck, AlertTriangle, CheckCircle2, Wrench } from "lucide-react";
import { useCareerStore } from "../../store/useCareerStore";
import { driverRatingsFor, readableTeamColor } from "../../game/CareerDynamics";
import { AGENTS } from "../team";
import { StatBarPanel } from "../components/StatBarPanel";
import { TelemetryModal } from "../components/TelemetryModal";
import type { GameUiActions } from "../gameBridge";

interface DriversViewProps {
  actions: GameUiActions;
}

function complianceMeta(morale: number): {
  label: "Team Player" | "Professional" | "Mutiny Risk";
  cls: string;
  icon: React.ReactNode;
} {
  if (morale >= 65) {
    return {
      label: "Team Player",
      cls: "border-emerald-400/50 bg-emerald-500/15 text-emerald-300",
      icon: <CheckCircle2 className="h-3.5 w-3.5" />,
    };
  }
  if (morale >= 35) {
    return {
      label: "Professional",
      cls: "border-amber-400/50 bg-amber-500/15 text-amber-300",
      icon: <ShieldCheck className="h-3.5 w-3.5" />,
    };
  }
  return {
    label: "Mutiny Risk",
    cls: "border-red-500/60 bg-red-500/18 text-red-300",
    icon: <AlertTriangle className="h-3.5 w-3.5" />,
  };
}

export const DriversView: React.FC<DriversViewProps> = ({ actions }) => {
  const s = useCareerStore();
  const [marketOpen, setMarketOpen] = useState(false);
  const [selectedAgent, setSelectedAgent] = useState<string | null>(null);

  const t = s.duo.team;
  const h2h = s.dynamics.teammateH2H;
  const compliance = complianceMeta(t.morale);
  const rv = s.dynamics.rivalry;
  const rvColor = rv ? readableTeamColor(rv.rivalColor) : "#38bdf8";
  const rvTotal = rv ? Math.max(1, rv.playerPts + rv.rivalPts) : 1;
  const rvShare = rv ? (rv.playerPts + rv.rivalPts === 0 ? 50 : (rv.playerPts / rvTotal) * 100) : 50;

  const jumpToPu = (carIdx: 0 | 1) => {
    actions.jumpToPuPool(carIdx);
    requestAnimationFrame(() => {
      document.getElementById("career-pu-pool")?.scrollIntoView({ behavior: "smooth", block: "center" });
    });
  };

  const freeAgents = AGENTS.filter((a) => !Object.values(s.duo.roster).includes(a[0]));
  const scoutName = selectedAgent ?? freeAgents[0]?.[0] ?? null;
  const scoutAgent = freeAgents.find((a) => a[0] === scoutName) ?? null;
  const scoutStats = scoutAgent
    ? driverRatingsFor(scoutAgent[1], scoutAgent[0].length * 7)
    : null;

  return (
    <div className="flex flex-col gap-3">
      {/* Zero-Scroll Side-by-Side Dual Driver Hero Cards */}
      <div className="grid gap-3 md:grid-cols-2">
        {/* PLAYER CARD */}
        <section
          className="flex flex-col justify-between rounded-xl border border-white/12 bg-[#11151e] p-4"
          style={{ borderTop: `3px solid ${s.teamAccent}` }}
        >
          <div>
            <div className="flex items-start justify-between gap-2 border-b border-white/10 pb-3">
              <div className="flex items-center gap-3 min-w-0">
                <div
                  className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-white/20 bg-[#0b0e14] font-mono text-lg font-black tabular-nums"
                  style={{ color: s.teamAccent }}
                >
                  {s.carNumber}
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <h3 className="m-0 truncate text-base font-extrabold uppercase tracking-[0.06em] text-white">
                      {s.driverName}
                    </h3>
                    <span className="shrink-0 rounded bg-white/10 px-1.5 py-0.5 text-[9px] font-extrabold uppercase tracking-wider text-slate-200">
                      YOU
                    </span>
                  </div>
                  <div className="mt-0.5 text-[11px] text-slate-400">
                    {s.teamName} · Lead Seat
                  </div>
                </div>
              </div>

              <div className="flex flex-col items-end gap-1.5 shrink-0">
                <span className="rounded border border-white/15 bg-[#0b0e14] px-2 py-0.5 font-mono text-[10px] font-extrabold text-slate-200 tabular-nums">
                  Q {h2h.qualiAhead}–{h2h.qualiBehind} | R {h2h.raceAhead}–{h2h.raceBehind}
                </span>
                <button
                  type="button"
                  onClick={(e) => {
                    e.currentTarget.blur();
                    jumpToPu(0);
                  }}
                  className="flex cursor-pointer items-center gap-1 rounded border border-white/15 bg-white/5 px-2 py-0.5 text-[10px] font-bold text-slate-200 transition-colors hover:bg-white/15"
                >
                  <Wrench className="h-3 w-3" />
                  PU Pool #1
                </button>
              </div>
            </div>

            <div className="mt-3">
              <StatBarPanel
                items={[
                  { key: "pace", label: "Pace", value: s.playerRatings.pace },
                  { key: "consist", label: "Consist.", value: s.playerRatings.consist },
                  { key: "tyreMgmt", label: "Tyre Mgmt", value: s.playerRatings.tyreMgmt },
                  { key: "wetSkill", label: "Wet Skill", value: s.playerRatings.wetSkill },
                ]}
              />
            </div>
          </div>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-3 text-xs tabular-nums">
            <div className="flex items-center gap-3">
              <span className="text-slate-400">
                PTS <strong className="ml-1 font-mono text-white">{s.myPoints}</strong>
              </span>
              <span className="text-slate-400">
                LV <strong className="ml-1 font-mono text-white">{s.driverLevel}</strong>
              </span>
              <span className="text-slate-400">
                LAST <strong className="ml-1 font-mono text-white">{s.duo.me ? `P${s.duo.me}` : "–"}</strong>
              </span>
            </div>
            <span className="inline-flex items-center gap-1 rounded border border-sky-400/40 bg-sky-500/12 px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-sky-200">
              {s.dynamics.playerGripBonus > 0
                ? `+${(s.dynamics.playerGripBonus * 100).toFixed(1)}% Grip Bonus`
                : "Factory Spec"}
            </span>
          </div>
        </section>

        {/* AI TEAMMATE CARD */}
        <section
          className="flex flex-col justify-between rounded-xl border border-white/12 bg-[#11151e] p-4"
          style={{ borderTop: "3px solid rgba(148,163,184,0.65)" }}
        >
          <div>
            <div className="flex items-start justify-between gap-2 border-b border-white/10 pb-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-white/15 bg-[#0b0e14] font-mono text-lg font-black text-slate-300 tabular-nums">
                  {s.driver2Number}
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <h3 className="m-0 truncate text-base font-extrabold uppercase tracking-[0.06em] text-white">
                      {s.teammateName}
                    </h3>
                    <span className="shrink-0 rounded bg-white/8 px-1.5 py-0.5 text-[9px] font-extrabold uppercase tracking-wider text-slate-300">
                      AI MATE
                    </span>
                  </div>
                  <div className="mt-0.5 text-[11px] text-slate-400 tabular-nums">
                    {t.left ? `${t.left} races left` : "Expired — 2× salary"} · ${s.teammateSalary.toFixed(2)}M/race
                  </div>
                </div>
              </div>

              <div className="flex flex-col items-end gap-1.5 shrink-0">
                <span className="rounded border border-white/15 bg-[#0b0e14] px-2 py-0.5 font-mono text-[10px] font-extrabold text-slate-200 tabular-nums">
                  Q {h2h.qualiBehind}–{h2h.qualiAhead} | R {h2h.raceBehind}–{h2h.raceAhead}
                </span>
                <button
                  type="button"
                  onClick={(e) => {
                    e.currentTarget.blur();
                    jumpToPu(1);
                  }}
                  className="flex cursor-pointer items-center gap-1 rounded border border-white/15 bg-white/5 px-2 py-0.5 text-[10px] font-bold text-slate-200 transition-colors hover:bg-white/15"
                >
                  <Wrench className="h-3 w-3" />
                  PU Pool #2
                </button>
              </div>
            </div>

            <div className="mt-3">
              <StatBarPanel
                items={[
                  { key: "pace", label: "Pace", value: s.teammateRatings.pace },
                  { key: "consist", label: "Consist.", value: s.teammateRatings.consist },
                  { key: "tyreMgmt", label: "Tyre Mgmt", value: s.teammateRatings.tyreMgmt },
                  { key: "wetSkill", label: "Wet Skill", value: s.teammateRatings.wetSkill },
                  {
                    key: "morale",
                    label: "Morale",
                    value: t.morale,
                    color: t.morale >= 65 ? "#22c55e" : t.morale >= 35 ? "#f59e0b" : "#ef4444",
                  },
                ]}
              />
            </div>
          </div>

          <div className="mt-3 flex flex-col gap-2 border-t border-white/10 pt-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className={`inline-flex items-center gap-1.5 rounded border px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wider ${compliance.cls}`}>
                {compliance.icon}
                {compliance.label}
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={t.left > 2 || s.budget < 0.5}
                  onClick={(e) => {
                    e.currentTarget.blur();
                    actions.renewTeammate();
                  }}
                  className="cursor-pointer rounded border border-emerald-400/45 bg-emerald-500/15 px-2.5 py-1 text-[10px] font-extrabold uppercase tracking-wider text-emerald-200 hover:bg-emerald-500/25 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  Renew $0.5M
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    e.currentTarget.blur();
                    setMarketOpen(true);
                  }}
                  className="flex cursor-pointer items-center gap-1 rounded border border-white/20 bg-white/8 px-2.5 py-1 text-[10px] font-extrabold uppercase tracking-wider text-white hover:bg-white/15"
                >
                  <Search className="h-3 w-3" />
                  Market
                </button>
              </div>
            </div>
            <div className="truncate text-[11px] text-slate-400">
              {h2h.lastMoraleReason}
            </div>
          </div>
        </section>
      </div>

      {/* Active Grid Rivalry Banner */}
      <section className="rounded-xl border border-white/12 bg-[#11151e] px-4 py-3">
        {rv ? (
          <div className="flex flex-col gap-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Crosshair className="h-4 w-4 text-amber-400" />
                <span className="text-[11px] font-extrabold uppercase tracking-[0.09em] text-amber-300">
                  Active Grid Rivalry
                </span>
                <span className="text-xs font-bold text-white">
                  {s.driverName} vs{" "}
                  <span style={{ color: rvColor }}>{rv.rivalDriver}</span>{" "}
                  <span className="text-slate-400">({rv.rivalTeamName})</span>
                </span>
              </div>
              <div className="flex items-center gap-2 text-[10.5px] font-mono font-bold tabular-nums">
                <span className="rounded border border-white/15 bg-[#0b0e14] px-2 py-0.5 text-slate-200">
                  {rv.roundsLeft}/{rv.totalRounds} Rds Left
                </span>
                <span className="rounded border border-emerald-400/40 bg-emerald-500/12 px-2 py-0.5 text-emerald-300">
                  Win: +18 REP · +120 XP · +8 Board
                </span>
              </div>
            </div>
            <div className="grid grid-cols-[auto_1fr_auto] items-center gap-3 tabular-nums">
              <span className="font-mono text-sm font-black text-white">{rv.playerPts} PTS</span>
              <div className="relative h-2.5 overflow-hidden rounded-full bg-white/10">
                <div
                  className="h-full transition-all duration-300"
                  style={{ width: `${rvShare}%`, backgroundColor: s.teamAccent }}
                />
                <div
                  className="absolute right-0 top-0 h-full transition-all duration-300"
                  style={{ width: `${100 - rvShare}%`, backgroundColor: rvColor }}
                />
              </div>
              <span className="font-mono text-sm font-black text-white">{rv.rivalPts} PTS</span>
            </div>
            <div className="flex items-center justify-between text-[11px] text-slate-400">
              <span>Scoring: +1 Quali · +2 Race Finish · +1 Fastest Lap</span>
              {rv.lastSummary && <span className="font-mono text-slate-300">{rv.lastSummary}</span>}
            </div>
          </div>
        ) : (
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>No active rival yet — complete the next round to lock in a 3-race rivalry arc.</span>
            {s.dynamics.rivalryHistory[0] && (
              <span className="font-mono text-[11px] text-slate-300">{s.dynamics.rivalryHistory[0]}</span>
            )}
          </div>
        )}
      </section>

      {/* Driver Market / Scouting Modal */}
      <TelemetryModal
        open={marketOpen}
        title="Driver Market & Scouting"
        subtitle="Compare free agents side-by-side against your current teammate. Sister-team pipeline: Apex RB → Faenza VCARB (~82% promotion / ~18% outside)."
        onClose={() => setMarketOpen(false)}
        maxWidthClass="max-w-4xl"
      >
        <div className="grid gap-4 md:grid-cols-[240px_1fr]">
          <div className="flex flex-col gap-2">
            {freeAgents.map((a) => {
              const active = a[0] === scoutName;
              const rs = driverRatingsFor(a[1], a[0].length * 7);
              const ovr = Math.round((rs.pace + rs.consist + rs.tyreMgmt + rs.wetSkill) / 4);
              return (
                <button
                  key={a[0]}
                  type="button"
                  onClick={(e) => {
                    e.currentTarget.blur();
                    setSelectedAgent(a[0]);
                  }}
                  style={active ? { borderColor: s.teamAccent } : undefined}
                  className={`cursor-pointer rounded-lg border p-3 text-left transition-colors ${
                    active ? "bg-white/10" : "border-white/10 bg-[#11151e] hover:bg-white/5"
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <strong className="text-sm font-extrabold text-white">{a[0]}</strong>
                    <span className="font-mono text-[11px] font-bold text-slate-300 tabular-nums">
                      {ovr} OVR
                    </span>
                  </div>
                  <div className="mt-1 text-[11px] text-slate-400 tabular-nums">
                    Salary: ${a[2].toFixed(2)}M / race
                  </div>
                </button>
              );
            })}
            {freeAgents.length === 0 && (
              <p className="text-xs text-slate-400">All scouted drivers are currently signed.</p>
            )}
          </div>

          {scoutAgent && scoutStats ? (
            <div className="flex flex-col justify-between rounded-xl border border-white/12 bg-[#11151e] p-4">
              <div>
                <div className="flex items-start justify-between gap-2 border-b border-white/10 pb-3">
                  <div>
                    <div className="text-[10px] font-extrabold uppercase tracking-widest text-slate-400">
                      Side-by-Side vs {s.teammateName}
                    </div>
                    <h4 className="m-0 mt-0.5 text-lg font-extrabold text-white">{scoutAgent[0]}</h4>
                  </div>
                  <span className="rounded border border-white/15 bg-[#0b0e14] px-2.5 py-1 font-mono text-xs font-bold text-emerald-300 tabular-nums">
                    ${scoutAgent[2].toFixed(2)}M / race
                  </span>
                </div>

                <div className="mt-4">
                  <StatBarPanel
                    items={[
                      {
                        key: "pace",
                        label: "Pace",
                        value: s.teammateRatings.pace,
                        previewDelta: scoutStats.pace - s.teammateRatings.pace,
                      },
                      {
                        key: "consist",
                        label: "Consist.",
                        value: s.teammateRatings.consist,
                        previewDelta: scoutStats.consist - s.teammateRatings.consist,
                      },
                      {
                        key: "tyreMgmt",
                        label: "Tyre Mgmt",
                        value: s.teammateRatings.tyreMgmt,
                        previewDelta: scoutStats.tyreMgmt - s.teammateRatings.tyreMgmt,
                      },
                      {
                        key: "wetSkill",
                        label: "Wet Skill",
                        value: s.teammateRatings.wetSkill,
                        previewDelta: scoutStats.wetSkill - s.teammateRatings.wetSkill,
                      },
                    ]}
                  />
                </div>
                <p className="mt-3 text-[11px] text-slate-400">
                  Signing replaces {s.teammateName}, resets teammate morale to 60, and grants an 8-race contract.
                </p>
              </div>

              <div className="mt-4 flex justify-end gap-2 border-t border-white/10 pt-3">
                <button
                  type="button"
                  onClick={(e) => {
                    e.currentTarget.blur();
                    setMarketOpen(false);
                  }}
                  className="cursor-pointer rounded-md border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-bold text-slate-200 hover:bg-white/12"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={s.budget < 1.5}
                  onClick={(e) => {
                    e.currentTarget.blur();
                    actions.signAgent(scoutAgent[0]);
                    setMarketOpen(false);
                  }}
                  style={{ backgroundColor: s.teamAccent }}
                  className="flex cursor-pointer items-center gap-1.5 rounded-md px-4 py-1.5 text-xs font-extrabold uppercase tracking-wider text-white hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  Sign {scoutAgent[0]} ($1.5M)
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          ) : null}
        </div>
      </TelemetryModal>
    </div>
  );
};
