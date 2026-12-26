import React, { useEffect } from "react";
import { X } from "lucide-react";

interface TelemetryModalProps {
  open: boolean;
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: React.ReactNode;
  maxWidthClass?: string;
}

export const TelemetryModal: React.FC<TelemetryModalProps> = ({
  open,
  title,
  subtitle,
  onClose,
  children,
  maxWidthClass = "max-w-3xl",
}) => {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm pointer-events-auto"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={`w-full ${maxWidthClass} max-h-[85vh] overflow-y-auto rounded-xl border border-white/15 bg-[#0b0e14] p-5 text-slate-100 shadow-2xl`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-start justify-between gap-3 border-b border-white/10 pb-3">
          <div>
            <h3 className="text-base font-extrabold uppercase tracking-[0.08em] text-white">
              {title}
            </h3>
            {subtitle && <p className="mt-0.5 text-xs text-slate-400">{subtitle}</p>}
          </div>
          <button
            type="button"
            aria-label="Close modal"
            onClick={(e) => {
              e.currentTarget.blur();
              onClose();
            }}
            className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-md border border-white/20 bg-white/10 p-0 text-white transition-colors hover:bg-white/20"
          >
            <X className="h-4 w-4 shrink-0 text-white" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
};
