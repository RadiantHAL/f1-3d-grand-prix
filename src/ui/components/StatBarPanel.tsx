import React from "react";

export interface StatBarItem {
  key: string;
  label: string;
  value: number;
  max?: number;
  color?: string;
  previewDelta?: number;
  unit?: string;
}

interface StatBarPanelProps {
  items: StatBarItem[];
  className?: string;
  compact?: boolean;
}

function defaultColor(pct: number): string {
  if (pct >= 85) return "#22d3ee";
  if (pct >= 68) return "#22c55e";
  if (pct >= 48) return "#facc15";
  if (pct >= 28) return "#fb923c";
  return "#ef4444";
}

/**
 * Horizontal color-coded telemetry stat bars with optional hover preview deltas.
 * Matches the dark motorsport aesthetic (#0B0E14 carbon surface, crisp 1px borders, tabular numerals).
 */
export const StatBarPanel: React.FC<StatBarPanelProps> = ({
  items,
  className = "",
  compact = false,
}) => {
  return (
    <div className={`flex flex-col ${compact ? "gap-1.5" : "gap-2"} ${className}`}>
      {items.map((item) => {
        const max = item.max ?? 100;
        const baseVal = Math.max(0, Math.min(max, item.value));
        const delta = item.previewDelta ?? 0;
        const basePct = (baseVal / max) * 100;
        const nextVal = Math.max(0, Math.min(max, baseVal + delta));
        const nextPct = (nextVal / max) * 100;
        const color = item.color ?? defaultColor(basePct);
        const showGain = delta > 0 && nextPct > basePct;
        const showLoss = delta < 0 && nextPct < basePct;

        return (
          <div
            key={item.key}
            className={`grid items-center gap-2 ${
              compact ? "grid-cols-[104px_1fr_36px]" : "grid-cols-[118px_1fr_48px]"
            }`}
          >
            <span className="text-[10px] font-extrabold uppercase tracking-[0.08em] text-slate-400">
              {item.label}
            </span>
            <div className="relative h-2 overflow-hidden rounded-full bg-white/10">
              <div
                className="h-full rounded-full transition-[width,background-color] duration-200 ease-out"
                style={{
                  width: `${showLoss ? nextPct : basePct}%`,
                  backgroundColor: color,
                }}
              />
              {showGain && (
                <div
                  className="absolute top-0 h-full animate-pulse bg-emerald-400/80 transition-[width,left] duration-200"
                  style={{ left: `${basePct}%`, width: `${nextPct - basePct}%` }}
                />
              )}
              {showLoss && (
                <div
                  className="absolute top-0 h-full bg-red-500/75 transition-[width,left] duration-200"
                  style={{ left: `${nextPct}%`, width: `${basePct - nextPct}%` }}
                />
              )}
            </div>
            <span className="text-right font-mono text-[11px] font-extrabold text-slate-100 tabular-nums">
              {Math.round(nextVal)}
              {item.unit ?? ""}
              {delta !== 0 && (
                <span className={`ml-1 text-[9px] ${delta > 0 ? "text-emerald-400" : "text-red-400"}`}>
                  {delta > 0 ? `+${delta}` : delta}
                </span>
              )}
            </span>
          </div>
        );
      })}
    </div>
  );
};
