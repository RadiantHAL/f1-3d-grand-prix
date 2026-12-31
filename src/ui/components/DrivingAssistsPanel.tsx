import React from "react";
import {
  resolveAssistConfig,
  type AbsLevel,
  type BrakingAssistLevel,
  type PitAeroAssistLevel,
  type RacingLineMode,
  type SteeringAssistLevel,
  type TractionControlLevel,
} from "../../ai/drivingAssists";
import type { F1DifficultyTier } from "../../ai/f1AiController";
import { useRaceSetupStore } from "../../store/useRaceSetupStore";
import { SegmentedControl } from "./SegmentedControl";

interface DrivingAssistsPanelProps {
  compact?: boolean;
  disabled?: boolean;
}

function mapDifficultyToTier(id: string): F1DifficultyTier {
  const up = id.toUpperCase();
  if (up === "EASY" || up === "MEDIUM" || up === "HARD" || up === "EXPERT" || up === "LEGEND") return up;
  return "MEDIUM";
}

export const DrivingAssistsPanel: React.FC<DrivingAssistsPanelProps> = ({ compact = false, disabled = false }) => {
  const aiDifficulty = useRaceSetupStore((s) => s.aiDifficulty);
  const assistOverrides = useRaceSetupStore((s) => s.assistOverrides);
  const setAssistOverride = useRaceSetupStore((s) => s.setAssistOverride);
  const clearAssistOverrides = useRaceSetupStore((s) => s.clearAssistOverrides);

  const tier = mapDifficultyToTier(aiDifficulty);
  const cfg = resolveAssistConfig(tier, assistOverrides);
  const hasOverride = Object.keys(assistOverrides).length > 0;

  return (
    <div
      data-panel="driving-assists"
      className={`flex flex-col gap-2 rounded-lg border border-white/8 bg-[#0b0e14] ${compact ? "p-2" : "p-2.5"} text-slate-100`}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-[10px] font-extrabold uppercase tracking-[0.1em] text-slate-300">
          Brake &amp; Driving Assists
        </span>
        {hasOverride && (
          <button
            type="button"
            disabled={disabled}
            onClick={clearAssistOverrides}
            className="cursor-pointer rounded border border-white/15 bg-white/5 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider text-slate-300 hover:bg-white/10"
          >
            Reset ({tier})
          </button>
        )}
      </div>

      <div className={`grid gap-1.5 ${compact ? "grid-cols-1" : "grid-cols-2"}`}>
        <label className="flex flex-col gap-1">
          <span className="text-[9px] font-bold uppercase tracking-wider text-slate-400">Braking Assist</span>
          <SegmentedControl<BrakingAssistLevel>
            options={[
              { value: "OFF", label: "OFF" },
              { value: "LOW", label: "LOW" },
              { value: "MEDIUM", label: "MED" },
              { value: "HIGH", label: "HIGH" },
            ]}
            value={cfg.brakingAssist}
            disabled={disabled}
            ariaLabel="Braking Assist"
            onChange={(v) => setAssistOverride("brakingAssist", v)}
          />
        </label>

        <label className="flex flex-col gap-1">
          <span className="text-[9px] font-bold uppercase tracking-wider text-slate-400">Traction Control</span>
          <SegmentedControl<TractionControlLevel>
            options={[
              { value: "OFF", label: "OFF" },
              { value: "MEDIUM", label: "MED" },
              { value: "FULL", label: "FULL" },
            ]}
            value={cfg.tractionControl}
            disabled={disabled}
            ariaLabel="Traction Control"
            onChange={(v) => setAssistOverride("tractionControl", v)}
          />
        </label>

        <label className="flex flex-col gap-1">
          <span className="text-[9px] font-bold uppercase tracking-wider text-slate-400">Steering Assist</span>
          <SegmentedControl<SteeringAssistLevel>
            options={[
              { value: "OFF", label: "OFF" },
              { value: "LOW", label: "LOW" },
              { value: "HIGH", label: "HIGH" },
            ]}
            value={cfg.steeringAssist}
            disabled={disabled}
            ariaLabel="Steering Assist"
            onChange={(v) => setAssistOverride("steeringAssist", v)}
          />
        </label>

        <label className="flex flex-col gap-1">
          <span className="text-[9px] font-bold uppercase tracking-wider text-slate-400">Racing Line</span>
          <SegmentedControl<RacingLineMode>
            options={[
              { value: "OFF", label: "OFF" },
              { value: "CORNERS_ONLY", label: "CRNR" },
              { value: "FULL", label: "FULL" },
            ]}
            value={cfg.racingLineIndicator}
            disabled={disabled}
            ariaLabel="Racing Line Indicator"
            onChange={(v) => setAssistOverride("racingLineIndicator", v)}
          />
        </label>

        <label className="flex flex-col gap-1">
          <span className="text-[9px] font-bold uppercase tracking-wider text-slate-400">ABS</span>
          <SegmentedControl<AbsLevel>
            options={[
              { value: "OFF", label: "OFF" },
              { value: "ON", label: "ON" },
            ]}
            value={cfg.abs}
            disabled={disabled}
            ariaLabel="ABS"
            onChange={(v) => setAssistOverride("abs", v)}
          />
        </label>

        <label className="flex flex-col gap-1">
          <span className="text-[9px] font-bold uppercase tracking-wider text-slate-400">Pit &amp; DRS/Aero</span>
          <SegmentedControl<PitAeroAssistLevel>
            options={[
              { value: "OFF", label: "OFF" },
              { value: "ON", label: "ON" },
            ]}
            value={cfg.pitAndAeroAssist}
            disabled={disabled}
            ariaLabel="Pit and DRS Aero Assist"
            onChange={(v) => setAssistOverride("pitAndAeroAssist", v)}
          />
        </label>
      </div>
    </div>
  );
};
