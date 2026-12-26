import React from "react";
import { Award, Trophy } from "lucide-react";
import { useTelemetryStore } from "../../store/useTelemetryStore";
import { readableTeamColor } from "../../game/CareerDynamics";
import type { GameUiActions } from "../gameBridge";

interface DebriefOverlayProps {
  actions: GameUiActions;
}

export const DebriefOverlay: React.FC<DebriefOverlayProps> = ({ actions }) => {
  const f = useTelemetryStore((s) => s.finishState);
  const accent = useTelemetryStore((s) => s.teamAccent);

  if (!f.open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/78 p-4 backdrop-blur-sm pointer-events-auto"
      role="dialog"
      aria-label="Session Classification"
    >
      <div
        className="flex max-h-[94vh] w-full max-w-4xl flex-col overflow-hidden rounded-xl border border-white/15 bg-[#0b0e14]/96 text-slate-100 shadow-2xl"
        style={{ borderTop: `3px solid ${accent}` }}
      >
        {/* Header */}
        <div className="border-b border-white/10 bg-[#11151e] px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <Trophy className="h-5 w-5 text-amber-400" />
            <div>
              <h2 className="m-0 text-lg font-extrabold uppercase tracking-[0.08em] text-white">
                {f.title}
              </h2>
              {f.subtitle && <p className="m-0 text-xs text-slate-400">{f.subtitle}</p>}
            </div>
          </div>
        </div>

        {/* Classification Table */}
        <div className="flex-1 overflow-y-auto px-5 py-3">
          <table className="w-full border-collapse text-left text-xs tabular-nums">
            <thead>
              <tr className="border-b border-white/12 text-[10px] font-extrabold uppercase tracking-wider text-slate-400">
                <th className="py-1.5 pr-2">POS</th>
                <th className="py-1.5 pr-2">DRIVER</th>
                <th className="py-1.5 pr-2">TEAM</th>
                <th className="py-1.5 pr-2 text-right">TIME / GAP</th>
                <th className="py-1.5 pr-2 text-right">BEST LAP</th>
                <th className="py-1.5 pr-2 text-center">STOPS</th>
                <th className="py-1.5 text-right">PTS</th>
              </tr>
            </thead>
            <tbody>
              {f.rows.map((r) => (
                <tr
                  key={`${r.pos}-${r.driver}`}
                  style={r.isPlayer ? { borderLeft: `3px solid ${accent}` } : undefined}
                  className={`border-b border-white/5 ${
                    r.isPlayer ? "bg-white/12 font-extrabold text-white" : "text-slate-200"
                  }`}
                >
                  <td className="py-1 pl-2 pr-2 font-mono">P{r.pos}</td>
                  <td className="py-1 pr-2">{r.driver}</td>
                  <td className="py-1 pr-2 text-slate-400">
                    <span
                      className="mr-2 inline-block h-2.5 w-1 rounded-full align-middle"
                      style={{ backgroundColor: readableTeamColor(r.teamColor) }}
                    />
                    {r.team}
                  </td>
                  <td className="py-1 pr-2 text-right font-mono">{r.timeStr}</td>
                  <td className="py-1 pr-2 text-right font-mono text-slate-300">{r.bestLap}</td>
                  <td className="py-1 pr-2 text-center font-mono text-slate-400">{r.stops}</td>
                  <td className="py-1 text-right font-mono font-bold text-emerald-300">{r.pts}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Summary Bar + Single Continue CTA */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/10 bg-[#11151e] px-5 py-3 tabular-nums">
          <div className="flex flex-wrap items-center gap-3 text-xs">
            <span className="flex items-center gap-1 text-slate-300">
              <Award className="h-3.5 w-3.5 text-amber-400" />
              XP <strong className="font-mono text-white">{f.xpEarned}</strong>
            </span>
            <span className="text-slate-300">
              REP <strong className="font-mono text-sky-300">{f.repEarned}</strong>
            </span>
            {f.prizeEarned > 0 && (
              <span className="text-slate-300">
                PRIZE <strong className="font-mono text-emerald-400">+${f.prizeEarned.toFixed(1)}M</strong>
              </span>
            )}
            {f.sponsorNotes.length > 0 && (
              <span className="max-w-xs truncate text-[11px] text-amber-200">
                {f.sponsorNotes[0]}
              </span>
            )}
          </div>

          <button
            type="button"
            disabled={f.isMpGuest}
            onClick={(e) => {
              e.currentTarget.blur();
              actions.proceedNextSession();
            }}
            style={{ backgroundColor: accent }}
            className="cursor-pointer rounded-md px-5 py-2 text-xs font-extrabold uppercase tracking-[0.1em] text-white hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-45"
          >
            {f.nextLabel}
          </button>
        </div>
      </div>
    </div>
  );
};
