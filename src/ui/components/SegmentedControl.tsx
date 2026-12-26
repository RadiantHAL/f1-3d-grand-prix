import React from "react";

export interface SegmentedOption<T extends string> {
  value: T;
  label: string;
}

interface SegmentedControlProps<T extends string> {
  options: readonly SegmentedOption<T>[];
  value: T;
  previewValue?: T | null;
  disabled?: boolean;
  accentColor?: string;
  ariaLabel?: string;
  onChange: (value: T) => void;
  onHover?: (value: T | null) => void;
  className?: string;
}

export function SegmentedControl<T extends string>({
  options,
  value,
  previewValue = null,
  disabled = false,
  accentColor,
  ariaLabel,
  onChange,
  onHover,
  className = "",
}: SegmentedControlProps<T>): React.ReactElement {
  const accent = accentColor ?? "var(--team-accent, #e10600)";

  return (
    <div
      role="group"
      aria-label={ariaLabel}
      className={`grid overflow-hidden rounded-md border border-white/15 bg-[#07090d] ${className}`}
      style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}
      onMouseLeave={() => onHover?.(null)}
    >
      {options.map((opt, idx) => {
        const active = opt.value === value;
        const previewing = !active && previewValue === opt.value;
        return (
          <button
            key={opt.value}
            type="button"
            disabled={disabled}
            aria-pressed={active}
            onMouseEnter={() => {
              if (!disabled) onHover?.(opt.value);
            }}
            onClick={(e) => {
              e.currentTarget.blur(); // Prevent Enter/Space focus traps during gameplay
              if (!disabled) onChange(opt.value);
            }}
            style={
              active
                ? { backgroundColor: accent, color: "#ffffff" }
                : previewing
                  ? { backgroundColor: "color-mix(in srgb, var(--team-accent, #e10600) 26%, transparent)", color: "#ffffff" }
                  : undefined
            }
            className={`cursor-pointer whitespace-nowrap px-2.5 py-2 text-[11px] font-extrabold uppercase tracking-[0.06em] transition-colors duration-150 disabled:cursor-not-allowed disabled:opacity-50 ${
              idx < options.length - 1 ? "border-r border-white/10" : ""
            } ${
              active
                ? "text-white"
                : previewing
                  ? "text-white"
                  : "bg-transparent text-slate-300/75 hover:bg-white/10 hover:text-white"
            }`}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}
