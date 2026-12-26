import React from "react";
import { Award, BarChart3, CheckCircle2, Shield, Zap } from "lucide-react";
import { useCareerStore } from "../../store/useCareerStore";
import { computeGridRanking, readableTeamColor, type GridRankCategory } from "../../game/CareerDynamics";
import { OFFERS } from "../sponsors";
import { SegmentedControl } from "../components/SegmentedControl";
import type { GameUiActions } from "../gameBridge";

interface TeamsViewProps {
  actions: GameUiActions;
}

const RANK_FILTERS: Array<{ value: GridRankCategory; label: string }> = [
  { value: "overall", label: "OVERALL" },
  { value: "aero", label: "AERO" },
  { value: "power", label: "POWER" },
  { value: "chassis", label: "CHASSIS" },
];

export const TeamsView: React.FC<TeamsViewProps> = ({ actions }) => {
  const s = useCareerStore();
  const dilemma = s.dynamics.activeDilemma;
  const capPct = Math.min(100, (s.costCapSpent / Math.max(1, s.costCapLimit)) * 100);
  const ranking = computeGridRanking(
    s.dynamics,
    s.teamId as never,
    s.upgrades as never,
    s.gridRankFilter
  );
  const signedOffers = OFFERS.filter((o) => s.duo.deals.includes(o.id));
  const titleTaken = signedOffers.some((o) => o.title);
  const secondaryTaken = signedOffers.filter((o) => !o.title).length;

  return (
    <div className="flex flex-col gap-2.5">
      {/* High-Contrast Paddock Dilemma Action Card (when active) */}
      {dilemma ? (
        <section
          className="rounded-xl border border-amber-400/55 bg-[#15120c] p-3 shadow-lg"
          aria-label="Paddock Dilemma"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Zap className="h-4 w-4 text-amber-400" />
              <span className="text-[10px] font-extrabold uppercase tracking-[0.12em] text-amber-300">
                Paddock Dilemma · Decision Required
              </span>
            </div>
            <span className="rounded border border-amber-400/40 bg-amber-500/15 px-2 py-0.5 text-[10px] font-bold uppercase text-amber-200">
              {dilemma.title}
            </span>
          </div>
          <p className="mt-1.5 mb-2 text-xs font-medium text-slate-100">{dilemma.prompt}</p>
          <div className="grid gap-2 sm:grid-cols-2">
            {(["a", "b"] as const).map((choice) => {
              const opt = choice === "a" ? dilemma.optionA : dilemma.optionB;
              return (
                <button
                  key={choice}
                  type="button"
                  onClick={(e) => {
                    e.currentTarget.blur();
                    actions.resolveDilemma(choice);
                  }}
                  className="flex cursor-pointer flex-col items-start gap-1.5 rounded-lg border border-white/15 bg-[#0b0e14] p-2.5 text-left transition-colors hover:border-amber-400/70 hover:bg-white/8"
                >
                  <strong className="text-xs font-extrabold text-white">{opt.label}</strong>
                  <div className="flex flex-wrap gap-1.5">
                    {opt.tags.map((tag, i) => (
                      <span
                        key={i}
                        className={`rounded border px-1.5 py-0.5 text-[10px] font-bold tabular-nums ${
                          tag.tone === "pos"
                            ? "border-emerald-400/40 bg-emerald-500/15 text-emerald-300"
                            : tag.tone === "neg"
                              ? "border-red-400/40 bg-red-500/15 text-red-300"
                              : "border-white/15 bg-white/8 text-slate-300"
                        }`}
                      >
                        {tag.text}
                      </span>
                    ))}
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      ) : s.dynamics.lastDilemmaNote ? (
        <div
          role="status"
          className="flex items-center gap-2 rounded-lg border border-emerald-400/40 bg-emerald-950/35 px-3 py-2 text-xs font-semibold text-emerald-200"
        >
          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
          <span>Decision logged: {s.dynamics.lastDilemmaNote}</span>
        </div>
      ) : null}

      {/* Team Identity & Board Bar */}
      <section className="rounded-xl border border-white/12 bg-[#11151e] p-3">
        <div className="grid gap-4 md:grid-cols-[1.2fr_1fr_1fr]">
          <div className="flex items-center gap-3">
            <span
              className="h-12 w-2.5 shrink-0 rounded-full"
              style={{ backgroundColor: s.teamAccent }}
            />
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h3 className="m-0 truncate text-base font-extrabold uppercase tracking-[0.06em] text-white">
                  {s.teamName}
                </h3>
                <span className="shrink-0 rounded border border-white/15 bg-[#0b0e14] px-2 py-0.5 font-mono text-[10.5px] font-extrabold text-slate-200 tabular-nums">
                  P{s.constructorsRank}/11
                </span>
              </div>
              <div className="mt-0.5 text-[11px] text-slate-400">
                Target: <strong className="text-slate-200">{s.seasonalTarget}</strong>
              </div>
              {s.dynamics.rdEfficiencyMult < 1 && (
                <div className="mt-1 inline-block rounded border border-amber-400/40 bg-amber-500/12 px-1.5 py-0.5 text-[9.5px] font-bold text-amber-300 tabular-nums">
                  R&amp;D Efficiency: {Math.round(s.dynamics.rdEfficiencyMult * 100)}% ({s.dynamics.rdEfficiencyRoundsLeft} rds)
                </div>
              )}
            </div>
          </div>

          <div className="flex flex-col justify-center rounded-lg border border-white/10 bg-[#0b0e14] px-3 py-2 tabular-nums">
            <div className="flex items-center justify-between text-[10px] font-extrabold uppercase tracking-wider text-slate-400">
              <span className="flex items-center gap-1">
                <Shield className="h-3 w-3" />
                Board Confidence
              </span>
              <span className="font-mono text-white">{s.boardConfidence}%</span>
            </div>
            <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-white/10">
              <div
                className="h-full rounded-full transition-all duration-300"
                style={{
                  width: `${s.boardConfidence}%`,
                  backgroundColor:
                    s.boardConfidence >= 65 ? "#22c55e" : s.boardConfidence >= 40 ? "#f59e0b" : "#ef4444",
                }}
              />
            </div>
          </div>

          <div className="flex flex-col justify-center rounded-lg border border-white/10 bg-[#0b0e14] px-3 py-2 tabular-nums">
            <div className="flex items-center justify-between text-[10px] font-extrabold uppercase tracking-wider text-slate-400">
              <span>Cost Cap</span>
              <span className="font-mono text-white">
                ${s.costCapSpent.toFixed(1)}M / ${s.costCapLimit}M
              </span>
            </div>
            <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-white/10">
              <div
                className="h-full rounded-full transition-all duration-300"
                style={{
                  width: `${capPct}%`,
                  backgroundColor: capPct > 90 ? "#ef4444" : capPct > 70 ? "#f59e0b" : "#22d3ee",
                }}
              />
            </div>
          </div>
        </div>
      </section>

      {/* Grid Performance Ranking (1st–11th) */}
      <section className="rounded-xl border border-white/12 bg-[#11151e] p-3">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <BarChart3 className="h-4 w-4 text-sky-400" />
            <div>
              <h4 className="m-0 text-xs font-extrabold uppercase tracking-[0.09em] text-white">
                Grid Performance Ranking (1st–11th)
              </h4>
              <p className="m-0 text-[10px] text-slate-400">
                Live ATR-weighted AI team development vs your car package
              </p>
            </div>
          </div>
          <SegmentedControl
            className="w-72"
            options={RANK_FILTERS}
            value={s.gridRankFilter}
            onChange={(f) => s.setGridRankFilter(f)}
            ariaLabel="Grid ranking category"
          />
        </div>

        <div className="flex flex-col gap-1 tabular-nums">
          {ranking.map((row) => {
            const barColor = row.isPlayer ? readableTeamColor(s.teamAccent) : readableTeamColor(row.color);
            const deltaText =
              row.delta > 0 ? `▲ +${row.delta}` : row.delta < 0 ? `▼ ${row.delta}` : "—";
            const deltaCls =
              row.delta > 0
                ? "text-emerald-400"
                : row.delta < 0
                  ? "text-red-400"
                  : "text-slate-500";
            return (
              <div
                key={row.teamId}
                style={
                  row.isPlayer
                    ? { borderColor: s.teamAccent, backgroundColor: "color-mix(in srgb, var(--team-accent, #e10600) 12%, #0b0e14)" }
                    : undefined
                }
                className="grid grid-cols-[26px_148px_1fr_34px_46px] items-center gap-2 rounded-md border border-white/8 bg-[#0b0e14] px-2 py-1 text-xs"
              >
                <span className="font-mono text-[10.5px] font-black text-slate-300">
                  {row.rank}
                </span>
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className="h-2.5 w-1.5 shrink-0 rounded-full"
                    style={{ backgroundColor: barColor }}
                  />
                  <span className={`truncate text-[11.5px] ${row.isPlayer ? "font-extrabold text-white" : "font-semibold text-slate-200"}`}>
                    {row.teamName}
                  </span>
                </div>
                <div className="h-2 overflow-hidden rounded-full bg-white/10">
                  <div
                    className="h-full rounded-full transition-[width] duration-300"
                    style={{
                      width: `${Math.max(8, Math.min(100, row.score))}%`,
                      backgroundColor: barColor,
                    }}
                  />
                </div>
                <span className="text-right font-mono text-[11px] font-black text-white">
                  {row.score}
                </span>
                <span className={`text-right font-mono text-[10px] font-extrabold ${deltaCls}`}>
                  {deltaText}
                </span>
              </div>
            );
          })}
        </div>
      </section>

      {/* Sponsor Strip (1 Title + 2 Secondary) */}
      <section className="rounded-xl border border-white/12 bg-[#11151e] p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Award className="h-4 w-4 text-emerald-400" />
            <span className="text-xs font-extrabold uppercase tracking-[0.09em] text-white">
              Sponsors ({signedOffers.filter((o) => o.title).length}/1 Title · {secondaryTaken}/2 Secondary)
            </span>
          </div>
          {s.dynamics.activeSponsorChallenge && (
            <span className="rounded border border-amber-400/50 bg-amber-500/15 px-2 py-0.5 text-[10px] font-extrabold text-amber-200">
              Active Bonus: {s.dynamics.activeSponsorChallenge.target} (+${s.dynamics.activeSponsorChallenge.bonus.toFixed(1)}M)
            </span>
          )}
        </div>

        <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
          {OFFERS.map((o) => {
            const signed = s.duo.deals.includes(o.id);
            const full = o.title ? titleTaken : secondaryTaken >= 2;
            const hits = s.duo.hits[o.id] ?? 0;
            const pct = o.need > 0 ? Math.min(100, (hits / o.need) * 100) : signed ? 100 : 0;
            return (
              <div
                key={o.id}
                style={signed ? { borderColor: s.teamAccent } : undefined}
                className="flex flex-col justify-between rounded-lg border border-white/10 bg-[#0b0e14] p-3"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <strong className="text-xs font-extrabold text-white">{o.name}</strong>
                    <span className="rounded bg-white/10 px-1.5 py-0.5 text-[9px] font-extrabold uppercase text-slate-300">
                      {o.title ? "Title" : "Secondary"}
                    </span>
                  </div>
                  <p className="mt-1 text-[11px] text-slate-400">{o.goal}</p>
                  {o.need > 0 && (
                    <div className="mt-2 tabular-nums">
                      <div className="flex justify-between text-[9.5px] font-bold text-slate-400">
                        <span>Progress</span>
                        <span className="font-mono text-slate-200">{Math.min(hits, o.need)}/{o.need}</span>
                      </div>
                      <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-white/10">
                        <div className="h-full rounded-full bg-emerald-400" style={{ width: `${pct}%` }} />
                      </div>
                    </div>
                  )}
                </div>

                <div className="mt-3 flex items-center justify-between gap-2 border-t border-white/8 pt-2.5 tabular-nums">
                  <div className="flex flex-wrap gap-1 text-[9.5px] font-mono font-bold text-emerald-300">
                    {o.base > 0 && <span className="rounded bg-emerald-500/12 px-1.5 py-0.5">${o.base}M/rd</span>}
                    {o.pay > 0 && <span className="rounded bg-sky-500/12 px-1.5 py-0.5 text-sky-300">+${o.pay}M</span>}
                  </div>
                  <button
                    type="button"
                    disabled={signed || full}
                    onClick={(e) => {
                      e.currentTarget.blur();
                      actions.signSponsor(o.id);
                    }}
                    className="cursor-pointer rounded border border-white/15 bg-white/10 px-2.5 py-1 text-[10px] font-extrabold uppercase tracking-wider text-white hover:bg-white/20 disabled:cursor-not-allowed disabled:opacity-45"
                  >
                    {signed ? "Signed" : "Sign"}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
};
