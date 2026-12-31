import React, { useState } from "react";
import {
  F1_AI_DIFFICULTY,
  F1_AI_DIFFICULTY_ORDER,
  type F1AiDifficultyId,
} from "../../game/F1AiDifficulty";
import { useRaceSetupStore } from "../../store/useRaceSetupStore";
import { SegmentedControl } from "../components/SegmentedControl";
import { StatBarPanel } from "../components/StatBarPanel";
import { DrivingAssistsPanel } from "../components/DrivingAssistsPanel";

interface F1AiDifficultyCardProps {
  multiplayer?: boolean;
  onSelect: (id: F1AiDifficultyId) => void;
}

const OPTIONS = F1_AI_DIFFICULTY_ORDER.map((id) => ({
  value: id,
  label: F1_AI_DIFFICULTY[id].label,
}));

export const F1AiDifficultyCard: React.FC<F1AiDifficultyCardProps> = ({
  multiplayer = false,
  onSelect,
}) => {
  const aiDifficulty = useRaceSetupStore((s) => s.aiDifficulty);
  const inMpRoom = useRaceSetupStore((s) => s.inMpRoom);
  const isMpHost = useRaceSetupStore((s) => s.isMpHost);
  const [hoverTier, setHoverTier] = useState<F1AiDifficultyId | null>(null);

  const disabled = multiplayer && inMpRoom && !isMpHost;
  const shown = F1_AI_DIFFICULTY[hoverTier ?? aiDifficulty] ?? F1_AI_DIFFICULTY.medium;

  return (
    <div
      data-react-portal="f1-ai-card"
      className="flex flex-col gap-2 rounded-lg border border-white/8 bg-[#0b0e14] p-2.5 text-slate-100 tabular-nums"
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] font-extrabold uppercase tracking-[0.1em] text-slate-300">
          F1 AI Difficulty
        </span>
        <span
          className={`rounded border px-2 py-0.5 text-[10px] font-extrabold tracking-[0.08em] tabular-nums ${
            shown.aggroTow
              ? "border-[color:var(--team-accent,#e10600)]/60 bg-[color:var(--team-accent,#e10600)]/15 text-white"
              : "border-white/12 bg-white/5 text-slate-200"
          }`}
        >
          {shown.label} • {shown.level.toFixed(2)}
        </span>
      </div>

      <SegmentedControl
        options={OPTIONS}
        value={aiDifficulty}
        previewValue={hoverTier}
        disabled={disabled}
        ariaLabel="F1 AI Difficulty"
        onChange={onSelect}
        onHover={setHoverTier}
      />

      <p className="m-0 text-[11px] leading-snug text-slate-300/85">{shown.summary}</p>

      <div className="border-t border-white/8 pt-2">
        <StatBarPanel
          compact
          items={[
            { key: "pace", label: "Pace", value: shown.stats.pace },
            { key: "aggression", label: "Aggression", value: shown.stats.aggression },
            { key: "tow", label: "Tow / Drafting", value: shown.stats.tow },
          ]}
        />
      </div>

      <DrivingAssistsPanel compact disabled={disabled} />
    </div>
  );
};
