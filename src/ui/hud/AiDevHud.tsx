import React, { useEffect, useState } from "react";
import type { F1CarAiState, F1DifficultyTier } from "../../ai/f1AiController";
import type { AssistActiveFlags } from "../../ai/drivingAssists";

export interface AiDevHudSnapshot {
  backend: "ONNX-WASM" | "FALLBACK";
  difficulty: F1DifficultyTier;
  inferMs: number;
  stride: number;
  states: F1CarAiState[];
  assistFlags?: AssistActiveFlags[];
}

const STATE_COLOR: Record<F1CarAiState, string> = {
  PUSH: "#22c55e",
  SAVE: "#38bdf8",
  TOW: "#a78bfa",
  DEFEND: "#f59e0b",
  BOX: "#ef4444",
  LIMP: "#f97316",
};

/**
 * Toggleable F1 22-car AI Dev Telemetry HUD (`F8` key).
 * Zero overhead when hidden — reads `window.__F1_AI_DEV_STATE__` only while open.
 */
export const AiDevHud: React.FC = () => {
  const [open, setOpen] = useState(false);
  const [snap, setSnap] = useState<AiDevHudSnapshot | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "F8" && !e.repeat) {
        setOpen((v) => !v);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    if (!open) return;
    const id = window.setInterval(() => {
      const live = (window as unknown as Record<string, unknown>).__F1_AI_DEV_STATE__ as AiDevHudSnapshot | undefined;
      if (live) setSnap(live);
    }, 200);
    return () => window.clearInterval(id);
  }, [open]);

  if (!open) return null;

  const states = snap?.states ?? [];

  return (
    <aside
      aria-label="F1 22-Car AI Dev HUD"
      style={{
        position: "fixed",
        top: 62,
        right: 14,
        zIndex: 9500,
        width: 264,
        background: "rgba(11, 14, 20, 0.88)",
        border: "1px solid rgba(255,255,255,0.14)",
        borderRadius: 8,
        padding: "10px 12px",
        color: "#f8fafc",
        fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
        fontSize: 10,
        pointerEvents: "auto",
      }}
    >
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
        <strong style={{ letterSpacing: 1, fontSize: 10 }}>AI 22-CAR DEV [F8]</strong>
        <button
          type="button"
          onClick={() => setOpen(false)}
          style={{
            background: "transparent",
            border: "1px solid rgba(255,255,255,0.2)",
            color: "#cbd5e1",
            borderRadius: 4,
            fontSize: 9,
            padding: "1px 5px",
            cursor: "pointer",
          }}
        >
          X
        </button>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 4, marginBottom: 8, color: "#94a3b8", fontVariantNumeric: "tabular-nums" }}>
        <span>BACKEND: <b style={{ color: snap?.backend === "ONNX-WASM" ? "#22c55e" : "#f59e0b" }}>{snap?.backend ?? "IDLE"}</b></span>
        <span>DIFF: <b style={{ color: "#e2e8f0" }}>{snap?.difficulty ?? "HARD"}</b></span>
        <span>INFER: <b style={{ color: "#e2e8f0" }}>{(snap?.inferMs ?? 0).toFixed(2)}ms</b></span>
        <span>STRIDE: <b style={{ color: "#e2e8f0" }}>1/{snap?.stride ?? 1}</b></span>
      </div>
      {states.length === 0 ? (
        <div style={{ color: "#64748b", fontSize: 10 }}>Waiting for active 22-car AI telemetry…</div>
      ) : (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(2, 1fr)", gap: 3 }}>
          {states.slice(0, 22).map((st, idx) => {
            const af = snap?.assistFlags?.[idx];
            return (
              <div
                key={idx}
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  background: "rgba(255,255,255,0.04)",
                  padding: "2px 5px",
                  borderRadius: 3,
                  borderLeft: `2px solid ${STATE_COLOR[st]}`,
                  gap: 3,
                }}
              >
                <span style={{ color: "#cbd5e1" }}>#{String(idx + 1).padStart(2, "0")}</span>
                <span style={{ display: "flex", gap: 2, fontSize: 7.5 }}>
                  {af?.brk && <b style={{ color: "#ef4444" }}>BRK</b>}
                  {af?.abs && <b style={{ color: "#f59e0b" }}>ABS</b>}
                  {af?.tc && <b style={{ color: "#38bdf8" }}>TC</b>}
                  {af?.str && <b style={{ color: "#a78bfa" }}>STR</b>}
                </span>
                <span style={{ color: STATE_COLOR[st], fontWeight: 700 }}>{st}</span>
              </div>
            );
          })}
        </div>
      )}
    </aside>
  );
};
