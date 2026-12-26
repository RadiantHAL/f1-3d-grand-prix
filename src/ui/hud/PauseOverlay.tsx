import React from "react";
import { Pause, Play, RotateCcw, LogOut, Volume2, VolumeX, Radio, Eye } from "lucide-react";
import { useTelemetryStore } from "../../store/useTelemetryStore";
import { SegmentedControl } from "../components/SegmentedControl";
import type { GameUiActions } from "../gameBridge";

interface PauseOverlayProps {
  actions: GameUiActions;
}

const CAMS = ["chase", "cockpit", "tv", "nose", "rear", "cinematic"] as const;

export const PauseOverlay: React.FC<PauseOverlayProps> = ({ actions }) => {
  const p = useTelemetryStore((s) => s.pauseState);
  const gfx = useTelemetryStore((s) => s.graphicsQuality);
  const accent = useTelemetryStore((s) => s.teamAccent);
  const fps = useTelemetryStore((s) => s.fps);

  if (!p.open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/68 p-4 backdrop-blur-sm pointer-events-auto"
      role="dialog"
      aria-label="Race Paused"
    >
      <div
        className="w-full max-w-xl rounded-xl border border-white/15 bg-[#0b0e14]/95 p-5 text-slate-100 shadow-2xl"
        style={{ borderTop: `3px solid ${accent}` }}
      >
        <div className="mb-4 flex items-center justify-between border-b border-white/10 pb-3">
          <div className="flex items-center gap-2.5">
            <Pause className="h-4 w-4" style={{ color: accent }} />
            <div>
              <h2 className="m-0 text-base font-extrabold uppercase tracking-[0.09em] text-white">
                Session Paused
              </h2>
              <p className="m-0 text-[11px] text-slate-400 tabular-nums">
                Press ESC to resume · Live {fps} FPS
              </p>
            </div>
          </div>
          {p.isMultiplayer && p.roomCode && (
            <span className="rounded border border-sky-400/50 bg-sky-500/15 px-2 py-0.5 font-mono text-[10px] font-bold text-sky-200">
              ROOM {p.roomCode}
            </span>
          )}
        </div>

        <div className="flex flex-col gap-3.5">
          {/* Graphics & HUD Performance Preset */}
          <div>
            <div className="mb-1.5 flex items-center justify-between text-[10px] font-extrabold uppercase tracking-widest text-slate-400">
              <span>Graphics &amp; HUD Preset</span>
              <span className="font-mono text-slate-300">
                {gfx === "low" ? "Performance (No Blur/Shadows)" : gfx === "medium" ? "Balanced" : "Broadcast"}
              </span>
            </div>
            <SegmentedControl
              options={[
                { value: "low", label: "LOW (FAST)" },
                { value: "medium", label: "MEDIUM" },
                { value: "high", label: "HIGH (TV)" },
              ]}
              value={gfx}
              onChange={(q) => actions.setGraphicsQuality(q)}
              ariaLabel="Graphics Preset"
            />
          </div>

          {/* Camera & FOV */}
          <div>
            <div className="mb-1.5 text-[10px] font-extrabold uppercase tracking-widest text-slate-400">
              Camera View (C)
            </div>
            <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-6">
              {CAMS.map((cam) => {
                const active = p.cameraMode === cam;
                return (
                  <button
                    key={cam}
                    type="button"
                    onClick={(e) => {
                      e.currentTarget.blur();
                      actions.setCameraMode(cam);
                    }}
                    style={active ? { borderColor: accent, color: "#fff" } : undefined}
                    className={`cursor-pointer rounded border px-1.5 py-1 text-[9.5px] font-extrabold uppercase ${
                      active ? "bg-white/15 text-white" : "border-white/12 bg-[#11151e] text-slate-300 hover:text-white"
                    }`}
                  >
                    {cam}
                  </button>
                );
              })}
            </div>
            <div className="mt-2 flex items-center gap-3 text-[10px] font-bold uppercase tracking-wider text-slate-400 tabular-nums">
              <span className="w-16">FOV {p.fov}°</span>
              <input
                type="range"
                min={48}
                max={88}
                value={p.fov}
                onChange={(e) => actions.setFov(Number(e.target.value))}
                className="flex-1 cursor-pointer accent-[#e10600]"
              />
            </div>
          </div>

          {/* Audio / Line Toggles */}
          <div className="grid grid-cols-3 gap-2">
            <button
              type="button"
              onClick={(e) => {
                e.currentTarget.blur();
                actions.toggleAudioMute();
              }}
              className={`flex cursor-pointer items-center justify-center gap-1.5 rounded border py-1.5 text-[10.5px] font-bold ${
                !p.muted
                  ? "border-emerald-400/40 bg-emerald-500/12 text-emerald-200"
                  : "border-white/15 bg-[#11151e] text-slate-400"
              }`}
            >
              {p.muted ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
              {p.muted ? "Muted" : "Audio ON"}
            </button>
            <button
              type="button"
              onClick={(e) => {
                e.currentTarget.blur();
                actions.toggleRadioVoice();
              }}
              className={`flex cursor-pointer items-center justify-center gap-1.5 rounded border py-1.5 text-[10.5px] font-bold ${
                p.radioVoice
                  ? "border-sky-400/40 bg-sky-500/12 text-sky-200"
                  : "border-white/15 bg-[#11151e] text-slate-400"
              }`}
            >
              <Radio className="h-3.5 w-3.5" />
              Radio {p.radioVoice ? "ON" : "OFF"}
            </button>
            <button
              type="button"
              onClick={(e) => {
                e.currentTarget.blur();
                actions.toggleRacingLine();
              }}
              className={`flex cursor-pointer items-center justify-center gap-1.5 rounded border py-1.5 text-[10.5px] font-bold ${
                p.racingLine
                  ? "border-amber-400/40 bg-amber-500/12 text-amber-200"
                  : "border-white/15 bg-[#11151e] text-slate-400"
              }`}
            >
              <Eye className="h-3.5 w-3.5" />
              Line {p.racingLine ? "ON" : "OFF"}
            </button>
          </div>
        </div>

        {/* Action Buttons */}
        <div className="mt-5 flex flex-wrap justify-between gap-2 border-t border-white/10 pt-3.5">
          <div className="flex gap-2">
            <button
              type="button"
              onClick={(e) => {
                e.currentTarget.blur();
                actions.restartSession();
              }}
              className="flex cursor-pointer items-center gap-1.5 rounded-md border border-white/15 bg-white/8 px-3 py-2 text-xs font-extrabold uppercase tracking-wider text-slate-200 hover:bg-white/15"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Restart (R)
            </button>
            <button
              type="button"
              onClick={(e) => {
                e.currentTarget.blur();
                actions.returnToMainMenu();
              }}
              className="flex cursor-pointer items-center gap-1.5 rounded-md border border-white/15 bg-white/8 px-3 py-2 text-xs font-extrabold uppercase tracking-wider text-slate-200 hover:bg-white/15"
            >
              <LogOut className="h-3.5 w-3.5" />
              Exit (M)
            </button>
          </div>
          <button
            type="button"
            onClick={(e) => {
              e.currentTarget.blur();
              actions.resumeSession();
            }}
            style={{ backgroundColor: accent }}
            className="flex cursor-pointer items-center gap-1.5 rounded-md px-5 py-2 text-xs font-extrabold uppercase tracking-[0.09em] text-white hover:opacity-90"
          >
            <Play className="h-3.5 w-3.5" />
            Resume
          </button>
        </div>
      </div>
    </div>
  );
};
