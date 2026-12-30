import React, { useEffect, useRef, useState } from "react";
import {
  ChevronDown,
  ChevronUp,
  Flag,
  Mic,
  Radio,
  ShieldAlert,
  Zap,
} from "lucide-react";
import { useTelemetryStore, type MfdTab } from "../../store/useTelemetryStore";
import { RULEBOOKS } from "../../game/RulebookConfig";
import { readableTeamColor } from "../../game/CareerDynamics";
import { TrackRadar } from "./TrackRadar";
import type { GameUiActions } from "../gameBridge";

interface RacingHudProps {
  actions: GameUiActions;
}

const COMPOUND_COLOR: Record<string, string> = {
  soft: "#ef4444",
  medium: "#facc15",
  hard: "#f1f5f9",
  inter: "#22c55e",
  wet: "#3b82f6",
};

const COMPOUND_LETTER: Record<string, string> = {
  soft: "S",
  medium: "M",
  hard: "H",
  inter: "I",
  wet: "W",
};

function fmtLap(sec: number | null): string {
  if (sec === null || !Number.isFinite(sec) || sec <= 0) return "--:--.---";
  const m = Math.floor(sec / 60);
  const s = sec - m * 60;
  return `${m}:${s < 10 ? "0" : ""}${s.toFixed(3)}`;
}

function wearColor(wear: number): string {
  if (wear >= 65) return "#22c55e";
  if (wear >= 38) return "#facc15";
  return "#ef4444";
}

function tempColor(temp: number): string {
  if (temp < 70) return "#38bdf8";
  if (temp <= 105) return "#22c55e";
  if (temp <= 120) return "#f59e0b";
  return "#ef4444";
}

function dmgColor(pct: number): string {
  if (pct <= 8) return "#22c55e";
  if (pct <= 35) return "#facc15";
  if (pct <= 65) return "#f97316";
  return "#ef4444";
}

const MFD_TABS: Array<{ id: MfdTab; label: string }> = [
  { id: "tyres", label: "TYR" },
  { id: "weather", label: "WTH" },
  { id: "pit", label: "PIT" },
  { id: "car", label: "CAR" },
  { id: "radio", label: "RAD" },
];

export const RacingHud: React.FC<RacingHudProps> = ({ actions }) => {
  const s = useTelemetryStore();
  const [towerCollapsed, setTowerCollapsed] = useState(false);
  const [shiftHeld, setShiftHeld] = useState(false);
  const [mfdDimmed, setMfdDimmed] = useState(false);
  const [showTypeInput, setShowTypeInput] = useState(false);
  const [typedMsg, setTypedMsg] = useState("");
  const mfdIdleRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const wakeMfd = () => {
    setMfdDimmed(false);
    if (mfdIdleRef.current) clearTimeout(mfdIdleRef.current);
    mfdIdleRef.current = setTimeout(() => setMfdDimmed(true), 7000);
  };

  useEffect(() => {
    if (!s.active) return;
    wakeMfd();
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Shift") {
        setShiftHeld(true);
        wakeMfd();
      } else if (e.key === "Tab" || e.key.toLowerCase() === "e" || e.key.toLowerCase() === "b" || e.key.toLowerCase() === "t") {
        wakeMfd();
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key === "Shift") setShiftHeld(false);
    };
    const onBlur = () => setShiftHeld(false);
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", onBlur);
    return () => {
      if (mfdIdleRef.current) clearTimeout(mfdIdleRef.current);
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", onBlur);
    };
  }, [s.active]);

  useEffect(() => {
    if (s.active) wakeMfd();
  }, [s.mfdTab, s.pitRequested, s.pttActive]);

  if (!s.active) return null;

  const leds = 15;
  const activeLeds = Math.round(Math.max(0, Math.min(1, s.rpmRatio)) * leds);
  const optimalShift = s.rpmRatio >= 0.92;
  const compColor = COMPOUND_COLOR[s.tyreCompound] ?? "#f1f5f9";
  const compLetter = COMPOUND_LETTER[s.tyreCompound] ?? "S";
  const showTower = s.hudMode !== "immersive";

  return (
    <div className="hud-safe-frame fixed inset-0 z-25 pointer-events-none select-none font-sans text-slate-100">
      {/* ─── Optional Lightweight FPS & Telemetry Overlay (Settings toggle) ─── */}
      {s.showPerfOverlay && (
        <div
          className="hud-perf-overlay pointer-events-none fixed left-1/2 top-1.5 z-50 flex -translate-x-1/2 items-center gap-2 rounded border border-white/15 bg-[#0b0e14]/88 px-2.5 py-0.5 font-mono text-[9.5px] font-bold tabular-nums text-slate-200"
          aria-label="Performance Telemetry"
        >
          <span className={s.perfStats.avgFps >= s.perfStats.targetFps * 0.9 ? "text-emerald-400" : "text-amber-400"}>
            {s.perfStats.fps} FPS
          </span>
          <span className="text-slate-400">AVG {s.perfStats.avgFps}</span>
          <span className="text-slate-400">{s.perfStats.frameTimeMs}ms</span>
          <span className="text-sky-300">DC {s.perfStats.drawCalls}</span>
          <span className="text-slate-300">DPR {s.perfStats.dpr}</span>
          <span className="text-slate-500">{s.graphicsQuality.toUpperCase()}·{s.perfStats.targetFps}Hz</span>
        </div>
      )}
      {/* ─── TOP-CENTER: Dynamic Flag, Stewards, Radio Ticker & Low-FPS Prompt ─── */}
      <div className="hud-top-banners pointer-events-none fixed left-1/2 top-2.5 flex w-full max-w-xl -translate-x-1/2 flex-col items-center gap-1.5 px-3">
        {s.flagBanner.kind !== "none" && (
          <div
            className={`flex items-center gap-2.5 rounded-md border px-4 py-1 text-[11px] font-extrabold uppercase tracking-[0.12em] tabular-nums ${
              s.flagBanner.kind === "red"
                ? "border-red-400 bg-red-600/95 text-white"
                : s.flagBanner.kind === "vsc"
                  ? "border-amber-300 bg-amber-500/95 text-black"
                  : s.flagBanner.kind === "sc"
                    ? "border-amber-200 bg-amber-400/95 text-black"
                    : "border-yellow-300 bg-yellow-400/92 text-black"
            }`}
          >
            <Flag className="h-3.5 w-3.5 shrink-0" />
            <span>{s.flagBanner.label}</span>
            {s.flagBanner.kind === "vsc" &&
            s.flagBanner.vscDeltaSecs !== undefined &&
            s.flagBanner.vscDeltaSecs !== null ? (
              <span
                className={`rounded px-2 py-0.5 font-mono text-[10px] font-black ${
                  s.flagBanner.vscGraceActive || s.flagBanner.vscDeltaSecs >= 0
                    ? "bg-emerald-600 text-white"
                    : "bg-red-600 text-white"
                }`}
              >
                {s.flagBanner.vscDeltaSecs >= 0 ? "+" : ""}
                {s.flagBanner.vscDeltaSecs.toFixed(2)}s
                {!s.flagBanner.vscGraceActive &&
                s.flagBanner.vscDeltaSecs < 0 &&
                s.flagBanner.vscRecoveryTimer !== undefined &&
                s.flagBanner.vscRecoveryTimer !== null
                  ? ` · RECOVER ${s.flagBanner.vscRecoveryTimer.toFixed(1)}s`
                  : ""}
              </span>
            ) : (
              s.flagBanner.deltaText && (
                <span className="rounded bg-black/25 px-1.5 py-0.5 font-mono text-[10px]">
                  {s.flagBanner.deltaText}
                </span>
              )
            )}
          </div>
        )}

        {s.activePenalties.length > 0 && (
          <div className="flex flex-wrap items-center justify-center gap-1">
            {s.activePenalties.map((pen) => (
              <span
                key={pen.id}
                className={`rounded border px-2.5 py-0.5 font-mono text-[9.5px] font-extrabold uppercase tracking-[0.08em] tabular-nums ${
                  pen.kind === "STOP_AND_GO_10S" || pen.kind === "DRIVE_THROUGH"
                    ? "border-red-400 bg-red-600/90 text-white"
                    : "border-amber-300 bg-amber-500/90 text-black"
                }`}
              >
                {pen.label}
              </span>
            ))}
          </div>
        )}

        {s.mkPlus.active && s.mkPlus.chaosBanner && (
          <div
            className="flex max-w-[54vw] items-center gap-1.5 rounded-[4px] border px-2.5 py-0.5 text-[9.5px] font-extrabold uppercase tracking-[0.08em] text-white sm:max-w-none sm:gap-2 sm:px-3.5 sm:py-1 sm:text-[10.5px] sm:tracking-[0.1em]"
            style={{
              borderColor: s.mkPlus.chaosBanner.color,
              backgroundColor: "rgba(11, 14, 20, 0.90)",
            }}
          >
            <Zap className="h-3 w-3 shrink-0 sm:h-3.5 sm:w-3.5" style={{ color: s.mkPlus.chaosBanner.color }} />
            <span className="truncate whitespace-nowrap" style={{ color: s.mkPlus.chaosBanner.color }}>
              {s.mkPlus.chaosBanner.title}
            </span>
            <span className="hidden truncate font-medium tracking-normal text-slate-200 sm:inline">
              {s.mkPlus.chaosBanner.subtitle}
            </span>
            <span className="shrink-0 rounded bg-white/10 px-1.5 py-0.5 font-mono text-[9px] text-white sm:text-[9.5px]">
              {Math.ceil(s.mkPlus.chaosBanner.remaining)}s
            </span>
          </div>
        )}

        {s.mkPlus.active && s.mkPlus.bountyToast && (
          <div className="rounded-[4px] border border-amber-400/80 bg-amber-950/92 px-3 py-0.5 font-mono text-[10px] font-black uppercase tracking-[0.12em] text-amber-200">
            {s.mkPlus.bountyToast}
          </div>
        )}

        {s.stewardBanner && (
          <div className="flex items-center gap-2 rounded border border-white/80 bg-black/88 px-3 py-0.5 text-[10px] font-extrabold uppercase tracking-[0.09em] text-white tabular-nums">
            <span className="h-2.5 w-2.5 rounded-sm bg-white" />
            <span>{s.stewardBanner.text}</span>
            {s.stewardBanner.penaltySecs > 0 ? (
              <span className="rounded bg-red-600 px-1.5 py-0.5 font-mono text-[9.5px]">
                +{s.stewardBanner.penaltySecs}s
              </span>
            ) : (
              <span className="font-mono text-amber-300">
                WARN {s.stewardBanner.warnings}
              </span>
            )}
          </div>
        )}

        {(s.radioTicker || s.pttActive || s.radioStatus === "thinking") && (
          <div
            className={`hud-glass flex max-w-full items-center gap-2 rounded-[4px] border px-3.5 py-1.5 text-[11px] ${
              s.graphicsQuality === "low" ? "" : "backdrop-blur-md"
            } ${
              s.radioTicker?.urgency === "critical"
                ? "border-red-500/75 bg-red-950/92 text-red-100"
                : s.radioTicker?.urgency === "warn"
                  ? "border-amber-400/75 bg-amber-950/92 text-amber-100"
                  : "border-white/18 bg-[#0b0e14]/88 text-slate-100"
            }`}
            style={{ borderLeft: `3px solid ${s.pttActive ? "#ef4444" : s.teamAccent}` }}
          >
            {s.pttActive ? (
              <Mic className="h-3.5 w-3.5 shrink-0 text-red-400" />
            ) : (
              <Radio className="h-3.5 w-3.5 shrink-0" style={{ color: s.teamAccent }} />
            )}
            <div className="flex h-3 items-end gap-0.5" aria-hidden="true">
              {[0.5, 0.9, 0.65, 1, 0.45].map((h, i) => (
                <span
                  key={i}
                  className={`w-0.5 rounded-full ${s.pttActive || s.radioStatus === "thinking" ? "mfd-wave-live" : ""}`}
                  style={{
                    height: `${h * 100}%`,
                    backgroundColor: s.pttActive ? "#f87171" : s.teamAccent,
                  }}
                />
              ))}
            </div>
            <span className="shrink-0 font-extrabold uppercase tracking-wider text-slate-300">
              {s.pttActive
                ? "TRANSMITTING:"
                : s.radioStatus === "thinking"
                  ? `${s.engineerRole}:`
                  : `${s.radioTicker?.speaker || s.engineerRole}:`}
            </span>
            <span className="truncate font-medium">
              {s.pttActive
                ? "Listening for voice command..."
                : s.radioStatus === "thinking"
                  ? "Thinking..."
                  : s.radioTicker?.text}
            </span>
          </div>
        )}

        {s.lowFpsPrompt && (
          <div className="pointer-events-auto flex items-center gap-2 rounded-md border border-sky-400/50 bg-[#0b0e14]/94 px-3 py-1 text-[10.5px] text-sky-100">
            <Zap className="h-3.5 w-3.5 shrink-0 text-sky-400" />
            <span>Low FPS detected ({s.fps}) — switch to Performance Mode?</span>
            <button
              type="button"
              onClick={(e) => {
                e.currentTarget.blur();
                actions.setGraphicsQuality("low");
              }}
              className="cursor-pointer rounded bg-sky-500 px-2 py-0.5 text-[10px] font-extrabold text-black"
            >
              LOW
            </button>
            <button
              type="button"
              onClick={(e) => {
                e.currentTarget.blur();
                s.dismissLowFps();
              }}
              className="cursor-pointer rounded border border-white/20 bg-black/45 px-1.5 py-0.5 text-[10px] font-bold text-slate-300 hover:bg-white/10"
            >
              Dismiss
            </button>
          </div>
        )}
      </div>

      {/* ─── TOP-LEFT: Lap Header + Live Timing Tower ─── */}
      {showTower && (
        <aside className="hud-glass hud-tower pointer-events-auto fixed left-3 top-3 w-48 overflow-hidden rounded-lg border border-white/15 bg-[#0b0e14]/78 backdrop-blur-md">
          <div
            className="flex items-center justify-between border-b border-white/10 bg-[#11151e]/92 px-2.5 py-1.5 tabular-nums"
            style={{ borderTop: `2px solid ${s.teamAccent}` }}
          >
            <div>
              <div className="text-[9px] font-extrabold uppercase tracking-[0.12em] text-slate-400">
                {s.sessionLabel} · {s.weather}
              </div>
              <div className="font-mono text-sm font-black leading-tight text-white">
                L{s.lap}
                {s.totalLaps < 100 ? ` / ${s.totalLaps}` : ""}
              </div>
            </div>
            <div className="shrink-0 text-right font-mono">
              <div className="whitespace-nowrap text-[11px] font-extrabold text-white">{fmtLap(s.lapTime)}</div>
              <div className="whitespace-nowrap text-[9px] font-bold text-fuchsia-300">
                {s.bestLap ? `PB ${fmtLap(s.bestLap)}` : `P${s.position}/${s.gridCount}`}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={(e) => {
              e.currentTarget.blur();
              setTowerCollapsed((v) => !v);
            }}
            className="flex w-full cursor-pointer items-center justify-between border-b border-white/10 bg-black/25 px-2.5 py-1 text-[9px] font-extrabold uppercase tracking-[0.1em] text-slate-300"
          >
            <span>LIVE TIMING · P{s.position}</span>
            {towerCollapsed ? <ChevronDown className="h-3 w-3" /> : <ChevronUp className="h-3 w-3" />}
          </button>

          {!towerCollapsed && (
            <div className="max-h-[58vh] overflow-y-auto py-0.5 tabular-nums">
              {s.timingTower.map((row) => (
                <div
                  key={`${row.pos}-${row.code}`}
                  style={
                    row.isPlayer
                      ? { borderLeftColor: s.teamAccent }
                      : row.isTeammate
                        ? { borderLeftColor: "rgba(255,255,255,0.5)" }
                        : undefined
                  }
                  className={`flex items-center justify-between border-l-2 px-2 py-[1px] font-mono text-[9.5px] leading-[15px] ${
                    row.isPlayer
                      ? "bg-white/16 font-extrabold text-white"
                      : row.isTeammate
                        ? "bg-white/6 font-bold text-slate-100"
                        : row.retired
                          ? "border-transparent text-slate-500 line-through"
                          : "border-transparent text-slate-200"
                  }`}
                >
                  <div className="flex items-center gap-1.5">
                    <span className="w-4 text-right text-slate-400">{row.pos}</span>
                    <span
                      className="h-2.5 w-1 rounded-full"
                      style={{ backgroundColor: readableTeamColor(row.teamColor) }}
                    />
                    <span>{row.code}</span>
                    {row.hasFastestLap && (
                      <span
                        className="h-1.5 w-1.5 rounded-full bg-fuchsia-400"
                        title="Fastest Lap"
                      />
                    )}
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span
                      className="inline-flex h-3.5 w-3.5 items-center justify-center rounded-full border text-[7.5px] font-black"
                      style={{
                        borderColor: COMPOUND_COLOR[row.compound] ?? "#f1f5f9",
                        color: COMPOUND_COLOR[row.compound] ?? "#f1f5f9",
                      }}
                    >
                      {COMPOUND_LETTER[row.compound] ?? "S"}
                    </span>
                    <span
                      className={`w-10 text-right text-[9.5px] ${
                        row.pitting ? "font-extrabold text-amber-300" : "text-slate-300"
                      }`}
                    >
                      {row.retired ? "OUT" : row.pitting ? "PIT" : row.gap}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </aside>
      )}

      {/* ─── BOTTOM-LEFT: Minimal Vector Track Radar ─── */}
      <TrackRadar
        points={s.radarPoints}
        drsPoints={s.radarDrs}
        cars={s.radarCars}
        teamAccent={s.teamAccent}
      />

      {/* ─── MANUAL PIT TURN-IN TIMING MINI-GAME (when Auto Entry Assist is OFF) ─── */}
      {s.pitTurnIn.active && (
        <div
          className="pointer-events-auto fixed bottom-36 left-1/2 flex w-72 -translate-x-1/2 flex-col gap-1.5 rounded-lg border border-amber-400/60 bg-[#0b0e14]/92 px-3.5 py-2.5 text-center shadow-xl"
          style={{ borderTop: "2px solid #facc15" }}
        >
          <div className="flex items-center justify-between text-[9.5px] font-black uppercase tracking-[0.14em]">
            <span className="text-amber-300">MANUAL PIT TURN-IN</span>
            <span
              className={`font-mono ${
                s.pitTurnIn.result === "perfect"
                  ? "text-emerald-400"
                  : s.pitTurnIn.result
                    ? "text-red-400"
                    : "text-slate-300"
              }`}
            >
              {s.pitTurnIn.result ? s.pitTurnIn.result.toUpperCase() : "HIT GREEN ZONE"}
            </span>
          </div>
          <div className="relative h-3.5 w-full overflow-hidden rounded-full border border-white/15 bg-black/60">
            <div className="absolute inset-y-0 left-[42%] w-[30%] bg-emerald-500/45" />
            <div
              className="absolute inset-y-0 w-1.5 -translate-x-1/2 rounded-full bg-white shadow"
              style={{ left: `${Math.round(s.pitTurnIn.progress * 100)}%` }}
            />
          </div>
          <button
            type="button"
            onPointerDown={(e) => {
              e.preventDefault();
              e.stopPropagation();
              actions.triggerVirtualPress("Space");
            }}
            className="mt-0.5 flex h-9 w-full cursor-pointer items-center justify-center rounded bg-amber-500 text-[11px] font-black uppercase tracking-widest text-black active:bg-emerald-400"
          >
            TURN IN (SPACE)
          </button>
        </div>
      )}

      {/* ─── BOTTOM-CENTER: Symmetrical Broadcast Telemetry & Dash Pod ─── */}
      {!s.pitWallTakeover.active && (
        <div
          className="hud-glass hud-dash-pod pointer-events-auto fixed bottom-3 left-1/2 -translate-x-1/2 rounded-xl border border-white/15 bg-[#0b0e14]/82 px-3.5 py-2 backdrop-blur-md"
          style={{ borderBottom: `2px solid ${s.mkPlus.feverActive ? "#a855f7" : s.teamAccent}` }}
        >
          {/* Mario Kart PLUS: 3-Life Icons + Interactive 2-Slot Power-Up Pod + FUSE + Apex Fever */}
          {s.mkPlus.active && (
            <div className="mb-1.5 flex items-center justify-between gap-2 border-b border-white/10 pb-1.5">
              {/* 3-Life Icons & Last Stand badge */}
              <div className="flex items-center gap-1" title={`Lives: ${s.mkPlus.lives}/${s.mkPlus.maxLives}`}>
                {Array.from({ length: s.mkPlus.maxLives }, (_, i) => {
                  const alive = i < s.mkPlus.lives;
                  return (
                    <span
                      key={i}
                      className={`inline-flex h-4 w-4 items-center justify-center rounded-sm border text-[8.5px] font-black ${
                        alive
                          ? s.mkPlus.lastStand
                            ? "border-amber-400 bg-amber-500/25 text-amber-200"
                            : "border-emerald-400/70 bg-emerald-500/20 text-emerald-200"
                          : "border-white/12 bg-black/50 text-slate-600"
                      }`}
                    >
                      {alive ? "◆" : "◇"}
                    </span>
                  );
                })}
                {s.mkPlus.lastStand && (
                  <span className="ml-0.5 rounded bg-amber-500/25 px-1 py-[1px] font-mono text-[7.5px] font-black tracking-wider text-amber-200">
                    LAST STAND
                  </span>
                )}
              </div>

              {/* Interactive 2-Slot Power-Up Pod (Tap Slot 1=Fire, Slot 2=Swap, FUSE=Mega Combo) */}
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={(e) => {
                    e.currentTarget.blur();
                    actions.useMkItem();
                  }}
                  style={
                    s.mkPlus.slot1
                      ? { borderColor: s.mkPlus.slot1.color, backgroundColor: "rgba(11,14,20,0.92)" }
                      : undefined
                  }
                  className="flex min-h-[26px] min-w-[68px] cursor-pointer items-center justify-center gap-1 rounded border border-white/18 bg-black/55 px-1.5 text-[8.5px] font-black text-white"
                  title="Slot 1: Click/Tap or press Q to fire"
                >
                  {s.mkPlus.slot1 ? (
                    <>
                      <span>{s.mkPlus.slot1.icon}</span>
                      <span className="max-w-[54px] truncate">{s.mkPlus.slot1.short}</span>
                    </>
                  ) : (
                    <span className="text-slate-500">SLOT 1</span>
                  )}
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    e.currentTarget.blur();
                    actions.swapMkSlots();
                  }}
                  style={
                    s.mkPlus.slot2
                      ? { borderColor: s.mkPlus.slot2.color, backgroundColor: "rgba(11,14,20,0.88)" }
                      : undefined
                  }
                  className="flex min-h-[26px] min-w-[52px] cursor-pointer items-center justify-center gap-0.5 rounded border border-white/15 bg-black/45 px-1 text-[8px] font-bold text-slate-200"
                  title="Slot 2: Click/Tap or press X to swap"
                >
                  {s.mkPlus.slot2 ? (
                    <>
                      <span>{s.mkPlus.slot2.icon}</span>
                      <span className="max-w-[38px] truncate">{s.mkPlus.slot2.short.split(" ")[0]}</span>
                    </>
                  ) : (
                    <span className="text-slate-500">S2</span>
                  )}
                </button>
                {s.mkPlus.canFuse && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.currentTarget.blur();
                      actions.fuseMkSlots();
                    }}
                    className="flex min-h-[26px] cursor-pointer items-center gap-0.5 rounded border border-fuchsia-300 bg-fuchsia-600/80 px-2 font-mono text-[8.5px] font-black uppercase tracking-wider text-white"
                    title="Fuse both slots (F)"
                  >
                    ⚡FUSE
                  </button>
                )}
              </div>

              {/* Apex Fever Gauge */}
              <div className="flex w-16 flex-col gap-0.5">
                <div className="flex items-center justify-between font-mono text-[7px] font-black uppercase text-purple-300">
                  <span>{s.mkPlus.feverActive ? "FEVER!" : "FEVER"}</span>
                  <span>{Math.round(s.mkPlus.feverPct)}%</span>
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/12">
                  <div
                    className="h-full transition-transform duration-150"
                    style={{
                      width: "100%",
                      transformOrigin: "left",
                      transform: `scaleX(${Math.max(0, Math.min(1, s.mkPlus.feverPct / 100))})`,
                      background: s.mkPlus.feverActive
                        ? "linear-gradient(90deg, #e879f9, #22d3ee)"
                        : "linear-gradient(90deg, #7c3aed, #d946ef)",
                    }}
                  />
                </div>
              </div>
            </div>
          )}

          {/* Shift-Light LED Bar (GPU-composited opacity) */}
          <div className={`mb-1.5 flex justify-center gap-1 ${optimalShift ? "shift-flash" : ""}`}>
            {Array.from({ length: leds }, (_, i) => {
              const lit = i < activeLeds;
              const col = i < 5 ? "#22c55e" : i < 10 ? "#ef4444" : "#a855f7";
              return (
                <span
                  key={i}
                  className="h-1.5 w-3 rounded-full"
                  style={{
                    backgroundColor: lit ? col : "rgba(255,255,255,0.12)",
                    opacity: lit ? 1 : 0.45,
                  }}
                />
              );
            })}
          </div>

          <div className="flex items-center gap-3 tabular-nums">
            {/* Throttle / Brake Bars (GPU transform scaleY) */}
            <div className="flex h-11 items-end gap-1">
              <div className="relative h-full w-2 overflow-hidden rounded-full bg-white/10">
                <div
                  className="h-full w-full origin-bottom bg-emerald-400"
                  style={{ transform: `scaleY(${Math.max(0, Math.min(1, s.throttlePct / 100))})` }}
                />
              </div>
              <div className="relative h-full w-2 overflow-hidden rounded-full bg-white/10">
                <div
                  className="h-full w-full origin-bottom bg-red-500"
                  style={{ transform: `scaleY(${Math.max(0, Math.min(1, s.brakePct / 100))})` }}
                />
              </div>
            </div>

            {/* Central Gear + Speed */}
            <div className="flex items-center gap-2.5">
              <div
                className="flex h-11 w-11 items-center justify-center rounded-lg border border-white/20 bg-[#11151e] font-mono text-3xl font-black leading-none"
                style={{ color: s.teamAccent }}
              >
                {s.gear < 0 ? "R" : s.gear === 0 ? "N" : s.gear}
              </div>
              <div className="min-w-[66px] text-left">
                <div className="font-mono text-3xl font-black leading-none text-white">
                  {s.speedKmh}
                </div>
                <div className="mt-0.5 text-[8.5px] font-extrabold uppercase tracking-[0.14em] text-slate-400">
                  KM/H
                </div>
              </div>
            </div>

            {/* Rulebook-specific telemetry pod (DRS & ERS strictly F1 only) */}
            {s.overtimeLabel && (
              <div
                data-hud-overtime="1"
                className="flex flex-col items-center justify-center rounded border border-amber-400/90 bg-amber-500/25 px-2 py-0.5 font-mono text-[9px] font-black uppercase tracking-wider text-amber-100"
              >
                {s.overtimeLabel}
              </div>
            )}
            {s.rulebookId === "NASCAR" ? (
              <>
                <div className="flex flex-col items-center gap-1 border-l border-white/10 pl-3">
                  <span
                    className={`rounded border px-2 py-0.5 text-[9px] font-extrabold tracking-[0.12em] ${
                      s.inSlipstream
                        ? "border-cyan-300 bg-cyan-500/30 text-cyan-100"
                        : "border-white/15 bg-white/5 text-slate-400"
                    }`}
                  >
                    {s.inSlipstream ? "TOW ACTIVE" : "DRAFT / TOW"}
                  </span>
                  <span
                    className="rounded-full border px-2 py-0.5 font-mono text-[9.5px] font-extrabold"
                    style={{ borderColor: compColor, color: compColor }}
                  >
                    {s.spotterCall || `TYRES ${Math.round(s.tyreWear)}%`}
                  </span>
                </div>
                <div className="flex flex-col gap-1 border-l border-white/10 pl-3">
                  <span className="rounded bg-amber-400/15 px-1.5 py-0.5 font-mono text-[8.5px] font-extrabold tracking-wider text-amber-300">
                    {s.nascarPkgLabel || "5-SPD V8"}
                  </span>
                  <div className="flex items-center gap-1.5 font-mono text-[9px] font-extrabold text-slate-200">
                    <span>FUEL {Math.round(s.fuelPct)}%</span>
                    <span className="text-slate-500">•</span>
                    <span className="text-amber-300">5-SPD</span>
                  </div>
                </div>
              </>
            ) : !RULEBOOKS[s.rulebookId].hud.showDrs ? (
              <>
                <div className="flex flex-col items-center gap-1 border-l border-white/10 pl-3">
                  {s.rulebookId === "RALLY" ? (
                    <span
                      data-hud-pace-notes="1"
                      className="max-w-[165px] truncate rounded border border-sky-400/70 bg-sky-500/20 px-2 py-0.5 text-[9px] font-extrabold uppercase tracking-[0.08em] text-sky-100"
                    >
                      {s.paceNoteText || "CO-DRIVER READY"}
                    </span>
                  ) : (
                    <span
                      data-hud-fcy="1"
                      className={`rounded border px-2 py-0.5 text-[9px] font-extrabold tracking-[0.1em] ${
                        s.fcyLimiterActive
                          ? "border-amber-300 bg-amber-500/35 text-amber-100"
                          : s.slowZoneSector !== null
                            ? "border-yellow-300 bg-yellow-500/30 text-yellow-100"
                            : "border-white/15 bg-white/5 text-slate-300"
                      }`}
                    >
                      {s.fcyLimiterActive
                        ? "FCY 80 LIMITER"
                        : s.slowZoneSector !== null
                          ? `SLOW ZONE S${s.slowZoneSector + 1}`
                          : s.rulebookId === "GT"
                            ? "ABS • TC"
                            : "MULTI-CLASS"}
                    </span>
                  )}
                  <span
                    className="rounded-full border px-2 py-0.5 font-mono text-[9.5px] font-extrabold"
                    style={{ borderColor: compColor, color: compColor }}
                  >
                    {s.rulebookId === "RALLY"
                      ? `STAGE ${Math.round(s.tyreWear)}%`
                      : `${compLetter} ${Math.round(s.tyreWear)}%`}
                  </span>
                </div>
                <div className="flex flex-col gap-1 border-l border-white/10 pl-3 font-mono text-[9px] font-extrabold text-slate-200">
                  {s.rulebookId === "ENDURANCE" ? (
                    <>
                      <span data-hud-virtual-energy="1" className="text-sky-300">
                        ENERGY {Math.round(s.virtualEnergyPct)}%
                      </span>
                      <span>FUEL {Math.round(s.fuelPct)}%</span>
                    </>
                  ) : s.rulebookId === "GT" ? (
                    <>
                      <span className="text-amber-300">FUEL {Math.round(s.fuelPct)}%</span>
                      <span className="text-slate-400">NO DRS / ERS</span>
                    </>
                  ) : (
                    <>
                      <span className="text-emerald-300">SERVICE PARK</span>
                      <span className="text-slate-400">NO SC / PITS</span>
                    </>
                  )}
                </div>
              </>
            ) : (
              <>
                <div className="flex flex-col items-center gap-1 border-l border-white/10 pl-3">
                  <span
                    className={`rounded border px-2 py-0.5 text-[9px] font-extrabold tracking-[0.12em] ${
                      s.drsActive
                        ? "border-emerald-300 bg-emerald-500/30 text-emerald-200"
                        : s.drsAvailable
                          ? "border-amber-400/80 bg-amber-500/20 text-amber-200"
                          : "border-white/15 bg-white/5 text-slate-500"
                    }`}
                  >
                    DRS
                  </span>
                  <span
                    className="rounded-full border px-2 py-0.5 font-mono text-[9.5px] font-extrabold"
                    style={{ borderColor: compColor, color: compColor }}
                  >
                    {compLetter} {Math.round(s.tyreWear)}%
                  </span>
                </div>

                {/* 3-Mode Fuel & ERS */}
                <div className="flex flex-col gap-1 border-l border-white/10 pl-3">
                  <div className="flex items-center gap-1">
                    <span className="w-9 text-[8px] font-extrabold uppercase tracking-wider text-slate-400">
                      F {Math.round(s.fuelPct)}%
                    </span>
                    {(
                      [
                        ["lean", "0"],
                        ["standard", "1"],
                        ["rich", "2"],
                      ] as const
                    ).map(([m, code]) => (
                      <button
                        key={m}
                        type="button"
                        title={`Fuel ${m.toUpperCase()}`}
                        onClick={(e) => {
                          e.currentTarget.blur();
                          actions.setFuelMix(m);
                        }}
                        className={`cursor-pointer rounded px-1.5 py-0.5 font-mono text-[9px] font-extrabold ${
                          s.fuelMix === m
                            ? "bg-amber-400 text-black"
                            : "bg-white/10 text-slate-300 hover:bg-white/20"
                        }`}
                      >
                        {code}
                      </button>
                    ))}
                  </div>
                  <div className="flex items-center gap-1">
                    <div className="w-9">
                      <div className="text-[7.5px] font-extrabold uppercase tracking-wider text-sky-300">
                        {s.boostLabel}
                      </div>
                      <div className="h-1 w-full overflow-hidden rounded-full bg-white/10">
                        <div
                          className="h-full origin-left bg-sky-400"
                          style={{ transform: `scaleX(${Math.max(0, Math.min(1, s.ersPct / 100))})` }}
                        />
                      </div>
                    </div>
                    {([1, 2, 3] as const).map((lvl) => (
                      <button
                        key={lvl}
                        type="button"
                        title={lvl === 1 ? "Harvest" : lvl === 2 ? "Medium" : "Overtake"}
                        onClick={(e) => {
                          e.currentTarget.blur();
                          actions.setErsLevel(lvl);
                        }}
                        className={`cursor-pointer rounded px-1.5 py-0.5 font-mono text-[9px] font-extrabold ${
                          s.ersLevel === lvl
                            ? "bg-sky-400 text-black"
                            : "bg-white/10 text-slate-300 hover:bg-white/20"
                        }`}
                      >
                        {lvl - 1}
                      </button>
                    ))}
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* ─── BOTTOM-RIGHT: Authentic F1 24/25 Broadcast MFD (Auto-Fade + Shift Quick Orders) ─── */}
      {!s.pitWallTakeover.active && (
        <div
          className="hud-mfd-dock pointer-events-auto fixed bottom-3 right-3 flex w-[272px] flex-col gap-1.5 max-[960px]:hidden"
          data-quick-radio-open={s.radioMenuOpen ? "1" : "0"}
          style={{
            opacity:
              mfdDimmed && !shiftHeld && !s.pttActive && !s.radioMenuOpen && !showTypeInput ? 0.42 : 1,
            transition: "opacity 280ms ease",
          }}
          onMouseEnter={wakeMfd}
          onClick={wakeMfd}
        >
          {s.pitPenaltyCountdown ? (
            <div className="rounded border border-red-400 bg-red-600/95 px-2.5 py-1 text-center font-mono text-[10px] font-black uppercase tracking-widest text-white tabular-nums">
              {s.pitPenaltyCountdown}
            </div>
          ) : (
            s.pitCountdown?.active && (
              <div className="mfd-box-pulse rounded border border-amber-400/80 bg-amber-500/20 px-2.5 py-1 text-center font-mono text-[10px] font-extrabold uppercase tracking-widest text-amber-200">
                {s.pitCountdown.text}
              </div>
            )
          )}

          {/* Mode 1 — Pre-Defined Instant Radio Command List (Tap E) */}
          {s.radioMenuOpen && (
            <div
              className="mfd-shell flex flex-col gap-1 rounded-[4px] border border-white/12 p-1.5 text-[9.5px]"
              style={{ borderLeft: `2px solid ${s.teamAccent}` }}
            >
              <div className="mb-0.5 flex items-center justify-between border-b border-white/8 px-1 pb-1 text-[8px] font-black uppercase tracking-[0.14em] text-slate-400">
                <span>QUICK RADIO COMMANDS</span>
                <span className="font-mono text-amber-300">1–6</span>
              </div>
              {(
                [
                  [1, s.pitRequested ? "Cancel Box Call" : "Box This Lap"],
                  [2, "Weather & Track Report"],
                  [3, "Tyre & Car Status"],
                  [4, "Gaps & Pace Delta"],
                  [5, "Fuel & ERS Strategy"],
                  [6, "Teammate Orders →"],
                ] as const
              ).map(([num, label]) => {
                const isBoxArmed = num === 1 && s.pitRequested;
                return (
                  <button
                    key={num}
                    type="button"
                    onClick={(e) => {
                      e.currentTarget.blur();
                      wakeMfd();
                      if (num === 6) {
                        actions.setMfdTab("radio");
                        useTelemetryStore.getState().syncTelemetry({ radioMenuOpen: false });
                      } else {
                        actions.executeRadioCommand(num);
                      }
                    }}
                    className={`flex cursor-pointer items-center gap-2 rounded-[2px] border px-2 py-1 text-left text-[9.5px] font-semibold leading-tight transition-colors ${
                      isBoxArmed
                        ? "border-amber-400/50 bg-amber-500/15 text-amber-200 hover:bg-amber-500/25"
                        : "border-white/10 bg-black/50 text-slate-200 hover:border-white/25 hover:bg-white/12 hover:text-white"
                    }`}
                  >
                    <kbd className="rounded-[2px] border border-white/20 bg-black/60 px-1 py-[1px] font-mono text-[8px] font-black leading-none text-amber-300">
                      {num}
                    </kbd>
                    <span>{label}</span>
                  </button>
                );
              })}
            </div>
          )}

          {/* On-demand Team Orders popup ONLY while holding Shift outside RAD tab */}
          {shiftHeld && s.mfdTab !== "radio" && (
            <div className="grid grid-cols-4 gap-1 rounded border border-white/12 bg-[#0b0e14]/94 p-1">
              {(
                [
                  [1, "PUSH"],
                  [2, "MGMT"],
                  [3, "BOX"],
                  [4, "SWAP"],
                ] as const
              ).map(([slot, label]) => {
                const active = s.activeTeamOrder === slot;
                return (
                  <button
                    key={slot}
                    type="button"
                    onClick={(e) => {
                      e.currentTarget.blur();
                      actions.sendTeamOrder(slot);
                    }}
                    style={
                      active
                        ? {
                            borderColor: s.teamAccent,
                            backgroundColor: "color-mix(in srgb, var(--team-accent, #e10600) 24%, #0b0e14)",
                          }
                        : undefined
                    }
                    className="flex cursor-pointer items-center justify-center gap-0.5 rounded-sm border border-white/12 bg-black/40 py-1 text-[8.5px] font-extrabold tracking-wider text-slate-200"
                  >
                    <span className="font-mono text-amber-300">⇧{slot}</span>
                    <span>{label}</span>
                  </button>
                );
              })}
            </div>
          )}

          <div
            className={`hud-mfd-card mfd-shell overflow-hidden rounded-[4px] border border-white/10 ${
              s.graphicsQuality === "low" ? "" : "backdrop-blur-md"
            }`}
            style={{
              borderTop: `2px solid ${s.teamAccent}`,
              borderLeft: `2px solid ${s.teamAccent}`,
            }}
          >
            {/* Compact MFD Header with TAB badge + sharp tabs */}
            <div className="flex items-center justify-between border-b border-white/10 bg-[#10141d]/95 px-2 py-1">
              <div className="flex items-center gap-1.5">
                <span className="text-[8.5px] font-black uppercase tracking-[0.16em] text-slate-300">
                  MFD
                </span>
                <span className="text-[8.5px] font-bold uppercase tracking-wider" style={{ color: s.teamAccent }}>
                  {MFD_TABS.find((t) => t.id === s.mfdTab)?.label}
                </span>
              </div>
              <kbd className="hud-key-hint rounded-[2px] border border-white/18 bg-black/50 px-1.5 py-[1px] font-mono text-[8px] font-bold uppercase tracking-wider text-slate-300">
                TAB
              </kbd>
            </div>

            <div className="grid grid-cols-5 border-b border-white/10 bg-[#0d1118]">
              {MFD_TABS.map((t) => {
                const active = s.mfdTab === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={(e) => {
                      e.currentTarget.blur();
                      wakeMfd();
                      actions.setMfdTab(t.id);
                    }}
                    style={active ? { backgroundColor: s.teamAccent, color: "#fff" } : undefined}
                    className={`cursor-pointer border-r border-white/6 py-1 font-mono text-[9px] font-black tracking-wider last:border-r-0 transition-colors ${
                      active
                        ? "text-white"
                        : "bg-transparent text-slate-400 hover:bg-white/6 hover:text-white"
                    }`}
                  >
                    {t.label}
                  </button>
                );
              })}
            </div>

            <div className="p-2 text-[10px] tabular-nums">
              {/* ── TAB 1: TYR (Top-Down F1 Silhouette + 4 Vertical Thermal Blocks) ── */}
              {s.mfdTab === "tyres" && (
                <div className="flex flex-col gap-1.5">
                  <div className="flex items-center justify-between border-b border-white/8 pb-1">
                    <div className="flex items-center gap-1.5">
                      <span
                        className="inline-flex h-4 w-4 items-center justify-center rounded-full border-2 font-mono text-[8.5px] font-black text-white"
                        style={{ borderColor: compColor, backgroundColor: "rgba(0,0,0,0.6)" }}
                      >
                        {compLetter}
                      </span>
                      <span className="text-[9px] font-extrabold uppercase tracking-wider text-slate-200">
                        {s.tyreCompound}
                      </span>
                    </div>
                    <span className="font-mono text-[9px] font-bold text-slate-400">
                      AGE <strong className="text-white">L{s.tyreAgeLaps}</strong>
                    </span>
                  </div>

                  <div className="grid grid-cols-[1fr_48px_1fr] items-center gap-1.5 py-0.5">
                    {/* Left Tyres (FL / RL) */}
                    <div className="flex flex-col gap-2">
                      {([0, 2] as const).map((i) => {
                        const label = i === 0 ? "FL" : "RL";
                        const isPunc = s.tyrePunctures[i] !== "intact";
                        const w = isPunc ? 0 : Math.max(0, Math.min(100, s.tyreCornerWear[i] ?? s.tyreWear));
                        const temp = Math.round(s.tyreTemps[i] ?? 85);
                        const tc = isPunc ? "#ef4444" : tempColor(temp);
                        const cliff = !isPunc && w < 30;
                        return (
                          <div
                            key={label}
                            className={`rounded-[3px] border px-1.5 py-1 ${
                              isPunc
                                ? "animate-pulse border-red-500 bg-red-600/35"
                                : cliff
                                  ? "mfd-cliff-pulse border-amber-400/80"
                                  : "border-white/10"
                            }`}
                            style={
                              isPunc
                                ? undefined
                                : { background: `linear-gradient(180deg, ${tc}24 0%, rgba(0,0,0,0.45) 100%)` }
                            }
                          >
                            <div className="flex items-center justify-between">
                              <span className={`text-[8px] font-extrabold ${isPunc ? "text-red-200" : "text-slate-400"}`}>{label}</span>
                              <span className="font-mono text-[9.5px] font-black" style={{ color: tc }}>
                                {isPunc ? "0%" : `${temp}°C`}
                              </span>
                            </div>
                            <div className="mt-1 h-1.5 w-full overflow-hidden rounded-[1px] bg-white/10">
                              <div
                                className="h-full transition-all duration-150"
                                style={{ width: isPunc ? "100%" : `${w}%`, backgroundColor: isPunc ? "#ef4444" : wearColor(w) }}
                              />
                            </div>
                            <div className={`mt-0.5 text-right font-mono text-[8.5px] font-black ${isPunc ? "text-red-200" : "text-white"}`}>
                              {isPunc ? "PUNCTURE" : `${w}%`}
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    {/* Top-Down F1 Car Silhouette (Canonical: FL top-left, FR top-right, RL bottom-left, RR bottom-right) */}
                    <svg viewBox="0 0 60 116" className="mx-auto h-[98px] w-[46px]" aria-hidden="true">
                      <rect x="6" y="4" width="48" height="8" rx="1.5" fill="#1e293b" stroke="rgba(255,255,255,0.22)" strokeWidth="1" />
                      <path d="M26 12 L34 12 L38 40 L44 50 L44 82 L36 96 L24 96 L16 82 L16 50 L22 40 Z" fill="#161b26" stroke="rgba(255,255,255,0.22)" strokeWidth="1" />
                      <ellipse cx="30" cy="50" rx="5.5" ry="11" fill="#090c12" stroke={s.teamAccent} strokeWidth="1.2" />
                      <rect x="12" y="100" width="36" height="10" rx="1.5" fill="#1e293b" stroke="rgba(255,255,255,0.22)" strokeWidth="1" />
                      <rect x="6" y="18" width="9" height="18" rx="2" fill={s.tyrePunctures[0] !== "intact" ? "#ef4444" : tempColor(Math.round(s.tyreTemps[0] ?? 85))} className={s.tyrePunctures[0] !== "intact" ? "animate-pulse" : undefined} />
                      <rect x="45" y="18" width="9" height="18" rx="2" fill={s.tyrePunctures[1] !== "intact" ? "#ef4444" : tempColor(Math.round(s.tyreTemps[1] ?? 85))} className={s.tyrePunctures[1] !== "intact" ? "animate-pulse" : undefined} />
                      <rect x="5" y="76" width="10" height="20" rx="2" fill={s.tyrePunctures[2] !== "intact" ? "#ef4444" : tempColor(Math.round(s.tyreTemps[2] ?? 85))} className={s.tyrePunctures[2] !== "intact" ? "animate-pulse" : undefined} />
                      <rect x="45" y="76" width="10" height="20" rx="2" fill={s.tyrePunctures[3] !== "intact" ? "#ef4444" : tempColor(Math.round(s.tyreTemps[3] ?? 85))} className={s.tyrePunctures[3] !== "intact" ? "animate-pulse" : undefined} />
                    </svg>

                    {/* Right Tyres (FR / RR) */}
                    <div className="flex flex-col gap-2">
                      {([1, 3] as const).map((i) => {
                        const label = i === 1 ? "FR" : "RR";
                        const isPunc = s.tyrePunctures[i] !== "intact";
                        const w = isPunc ? 0 : Math.max(0, Math.min(100, s.tyreCornerWear[i] ?? s.tyreWear));
                        const temp = Math.round(s.tyreTemps[i] ?? 85);
                        const tc = isPunc ? "#ef4444" : tempColor(temp);
                        const cliff = !isPunc && w < 30;
                        return (
                          <div
                            key={label}
                            className={`rounded-[3px] border px-1.5 py-1 ${
                              isPunc
                                ? "animate-pulse border-red-500 bg-red-600/35"
                                : cliff
                                  ? "mfd-cliff-pulse border-amber-400/80"
                                  : "border-white/10"
                            }`}
                            style={
                              isPunc
                                ? undefined
                                : { background: `linear-gradient(180deg, ${tc}24 0%, rgba(0,0,0,0.45) 100%)` }
                            }
                          >
                            <div className="flex items-center justify-between">
                              <span className={`text-[8px] font-extrabold ${isPunc ? "text-red-200" : "text-slate-400"}`}>{label}</span>
                              <span className="font-mono text-[9.5px] font-black" style={{ color: tc }}>
                                {isPunc ? "0%" : `${temp}°C`}
                              </span>
                            </div>
                            <div className="mt-1 h-1.5 w-full overflow-hidden rounded-[1px] bg-white/10">
                              <div
                                className="h-full transition-all duration-150"
                                style={{ width: isPunc ? "100%" : `${w}%`, backgroundColor: isPunc ? "#ef4444" : wearColor(w) }}
                              />
                            </div>
                            <div className={`mt-0.5 text-right font-mono text-[8.5px] font-black ${isPunc ? "text-red-200" : "text-white"}`}>
                              {isPunc ? "PUNCTURE" : `${w}%`}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>
              )}

              {/* ── TAB 2: WTH (Surface Badge + Wetness + 3-Step Forecast Timeline) ── */}
              {s.mfdTab === "weather" && (
                <div className="flex flex-col gap-1.5">
                  <div className="flex items-center justify-between">
                    <span
                      className={`rounded-[2px] border px-1.5 py-0.5 font-mono text-[9px] font-black uppercase tracking-wider ${
                        s.weatherSurface === "WET"
                          ? "border-sky-400/60 bg-sky-500/20 text-sky-200"
                          : s.weatherSurface === "DAMP" || s.weatherSurface === "DRYING"
                            ? "border-emerald-400/60 bg-emerald-500/20 text-emerald-200"
                            : "border-white/20 bg-white/10 text-white"
                      }`}
                    >
                      {s.weatherSurface}
                    </span>
                    <span className="font-mono text-[9px] font-bold text-slate-300">
                      WET <strong className="text-sky-300">{s.weatherDetail.wetnessPct}%</strong>
                    </span>
                    <span
                      className="rounded-[2px] border border-white/15 bg-black/40 px-1.5 py-0.5 font-mono text-[8.5px] font-black uppercase"
                      style={{
                        color:
                          s.optimalTyreTag === "WET"
                            ? "#38bdf8"
                            : s.optimalTyreTag === "INTER"
                              ? "#4ade80"
                              : "#f8fafc",
                      }}
                    >
                      {s.optimalTyreTag}
                    </span>
                  </div>

                  <div className="grid grid-cols-3 gap-1">
                    {s.weatherForecast.map((w) => (
                      <div
                        key={w.label}
                        className="flex flex-col items-center rounded-[3px] border border-white/10 bg-black/35 py-1.5"
                      >
                        <span className="font-mono text-[8px] font-extrabold text-slate-400">
                          {w.label}
                        </span>
                        <span className="my-0.5 text-sm leading-none">{w.icon}</span>
                        <span className="font-mono text-[9px] font-bold text-white">{w.rainPct}%</span>
                      </div>
                    ))}
                  </div>

                  <div className="flex items-center justify-between border-t border-white/8 pt-1 font-mono text-[9px] text-slate-300">
                    <span>TRK <strong className="text-white">{s.weatherDetail.trackC}°C</strong></span>
                    <span>AIR <strong className="text-white">{s.weatherDetail.airC}°C</strong></span>
                  </div>
                </div>
              )}

              {/* ── TAB 3: PIT (Pirelli Rings + Wing Stepper + Auto-Repair + BOX Toggle) ── */}
              {s.mfdTab === "pit" && (
                <div className="flex flex-col gap-1.5">
                  <div className="grid grid-cols-5 gap-1">
                    {(["soft", "medium", "hard", "inter", "wet"] as const).map((c) => {
                      const active = s.nextPitTire === c;
                      const sets = s.tyreSetsRemaining[c] ?? 0;
                      return (
                        <button
                          key={c}
                          type="button"
                          onClick={(e) => {
                            e.currentTarget.blur();
                            wakeMfd();
                            actions.setNextPitTire(c);
                          }}
                          className={`flex cursor-pointer flex-col items-center rounded-[3px] border py-1 ${
                            active ? "border-white/35 bg-white/10" : "border-white/8 bg-black/30 opacity-80 hover:opacity-100"
                          }`}
                        >
                          <span
                            className="inline-flex h-5 w-5 items-center justify-center rounded-full border-2 font-mono text-[9px] font-black text-white"
                            style={{
                              borderColor: COMPOUND_COLOR[c],
                              boxShadow: active ? `0 0 8px ${COMPOUND_COLOR[c]}88` : undefined,
                            }}
                          >
                            {COMPOUND_LETTER[c]}
                          </span>
                          <span className="mt-0.5 font-mono text-[7.5px] font-bold text-slate-400">
                            ×{sets}
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  <div className="grid grid-cols-[1.22fr_0.78fr] gap-2">
                    <div className="flex items-center justify-between rounded-[3px] border border-white/10 bg-black/35 px-1.5 py-1">
                      <span className="text-[8.5px] font-bold text-slate-400">WING</span>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.currentTarget.blur();
                            actions.adjustFrontWing(-1);
                          }}
                          className="h-4 w-4 cursor-pointer rounded-[2px] bg-white/10 font-mono text-[10px] font-black leading-none text-white hover:bg-white/20"
                        >
                          -
                        </button>
                        <span className="font-mono text-[9px] font-black text-white">
                          {s.frontWingSetting}/10
                        </span>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.currentTarget.blur();
                            actions.adjustFrontWing(1);
                          }}
                          className="h-4 w-4 cursor-pointer rounded-[2px] bg-white/10 font-mono text-[10px] font-black leading-none text-white hover:bg-white/20"
                        >
                          +
                        </button>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={(e) => {
                        e.currentTarget.blur();
                        actions.toggleAutoRepairWing();
                      }}
                      className={`flex cursor-pointer items-center justify-between rounded-[3px] border px-1.5 py-1 text-[8.5px] font-bold ${
                        s.autoRepairWing
                          ? "border-emerald-400/50 bg-emerald-500/15 text-emerald-200"
                          : "border-white/10 bg-black/35 text-slate-400"
                      }`}
                    >
                      <span>REPAIR</span>
                      <strong className="font-mono">{s.autoRepairWing ? "ON" : "OFF"}</strong>
                    </button>
                  </div>

                  <div className="flex items-center justify-between text-[8.5px] text-slate-400">
                    <span>EST. PIT LOSS</span>
                    <strong className="font-mono text-white">~{s.estPitLossSec.toFixed(1)}s</strong>
                  </div>

                  <button
                    type="button"
                    onClick={(e) => {
                      e.currentTarget.blur();
                      wakeMfd();
                      actions.requestBox();
                    }}
                    className={`w-full cursor-pointer rounded-[3px] border py-1.5 text-[10px] font-black uppercase tracking-[0.12em] transition-colors ${
                      s.pitRequested
                        ? "mfd-box-pulse border-emerald-400 bg-emerald-500/25 text-emerald-200"
                        : "border-white/25 bg-white/10 text-white hover:bg-white/18"
                    }`}
                  >
                    {s.pitRequested ? "BOX CONFIRMED" : "BOX THIS LAP"}
                  </button>
                </div>
              )}

              {/* ── TAB 4: CAR (2-Col Damage Schematic + ENG/BRK/FUEL + BB/ERS) ── */}
              {s.mfdTab === "car" && (
                <div className="grid grid-cols-[62px_1fr] items-center gap-2">
                  {/* Top-Down F1 Damage Schematic (Canonical FL top-left, FR top-right, RL bottom-left, RR bottom-right) */}
                  <svg viewBox="0 0 64 118" className="mx-auto h-[106px] w-[58px]" aria-label="Car Damage Schematic">
                    {/* Front Wing L/R */}
                    <rect x="6" y="4" width="25" height="9" rx="1" fill={dmgColor(s.damageParts.frontLeft)} stroke="rgba(0,0,0,0.45)" strokeWidth="1" />
                    <rect x="33" y="4" width="25" height="9" rx="1" fill={dmgColor(s.damageParts.frontRight)} stroke="rgba(0,0,0,0.45)" strokeWidth="1" />
                    {/* Wheels FL / FR / RL / RR */}
                    <rect x="2" y="18" width="10" height="19" rx="2" fill={s.tyrePunctures[0] !== "intact" ? "#ef4444" : wearColor(s.tyreCornerWear[0] ?? 100)} className={s.tyrePunctures[0] !== "intact" ? "animate-pulse" : undefined} stroke="rgba(0,0,0,0.5)" strokeWidth="1" />
                    <rect x="52" y="18" width="10" height="19" rx="2" fill={s.tyrePunctures[1] !== "intact" ? "#ef4444" : wearColor(s.tyreCornerWear[1] ?? 100)} className={s.tyrePunctures[1] !== "intact" ? "animate-pulse" : undefined} stroke="rgba(0,0,0,0.5)" strokeWidth="1" />
                    <rect x="1" y="75" width="11" height="20" rx="2" fill={s.tyrePunctures[2] !== "intact" ? "#ef4444" : wearColor(s.tyreCornerWear[2] ?? 100)} className={s.tyrePunctures[2] !== "intact" ? "animate-pulse" : undefined} stroke="rgba(0,0,0,0.5)" strokeWidth="1" />
                    <rect x="52" y="75" width="11" height="20" rx="2" fill={s.tyrePunctures[3] !== "intact" ? "#ef4444" : wearColor(s.tyreCornerWear[3] ?? 100)} className={s.tyrePunctures[3] !== "intact" ? "animate-pulse" : undefined} stroke="rgba(0,0,0,0.5)" strokeWidth="1" />
                    {/* Nose & Monocoque */}
                    <path d="M27 14 L37 14 L40 46 L24 46 Z" fill="#1e293b" stroke="rgba(255,255,255,0.22)" strokeWidth="1" />
                    {/* Sidepods & Floor */}
                    <path d="M14 48 L50 48 L46 88 L18 88 Z" fill={dmgColor(s.damageParts.floor)} stroke="rgba(0,0,0,0.45)" strokeWidth="1" />
                    <ellipse cx="32" cy="54" rx="5.5" ry="10" fill="#090c12" />
                    {/* Rear Wing */}
                    <rect x="10" y="96" width="44" height="12" rx="1.5" fill={dmgColor(s.damageParts.rearWing)} stroke="rgba(0,0,0,0.45)" strokeWidth="1" />
                  </svg>

                  {/* Separate Telemetry & Live Adjustments */}
                  <div className="flex flex-col gap-1">
                    {s.tyrePunctures.some((st) => st !== "intact") && (
                      <div className="animate-pulse rounded-[2px] border border-red-500 bg-red-600/35 px-1.5 py-0.5 text-center font-mono text-[8.5px] font-black uppercase tracking-wider text-red-100">
                        PUNCTURE:{" "}
                        {(["FL", "FR", "RL", "RR"] as const)
                          .filter((_, idx) => s.tyrePunctures[idx] !== "intact")
                          .join(", ")}
                      </div>
                    )}
                    <div className="flex items-center justify-between border-b border-white/6 pb-0.5">
                      <span className="text-[8.5px] font-bold text-slate-400">ENG</span>
                      <strong className="font-mono text-[10px]" style={{ color: tempColor(s.engineTempC) }}>
                        {s.engineTempC}°C
                      </strong>
                    </div>
                    <div className="flex items-center justify-between border-b border-white/6 pb-0.5">
                      <span className="text-[8.5px] font-bold text-slate-400">BRK</span>
                      <strong className="font-mono text-[10px] text-white">{s.brakeTempC}°C</strong>
                    </div>
                    <div className="flex items-center justify-between border-b border-white/6 pb-0.5">
                      <span className="text-[8.5px] font-bold text-slate-400">FUEL</span>
                      <strong
                        className={`font-mono text-[9.5px] ${
                          s.fuelDeltaLaps >= 0 ? "text-emerald-300" : "text-amber-300"
                        }`}
                      >
                        {Math.round(s.fuelPct)}% · {s.fuelDeltaLaps >= 0 ? "+" : ""}
                        {s.fuelDeltaLaps.toFixed(1)}L · {s.fuelMix === "standard" ? "STD" : s.fuelMix.toUpperCase()}
                      </strong>
                    </div>

                    <div className="flex items-center justify-between pt-0.5">
                      <span className="text-[8.5px] font-bold text-slate-400">BIAS</span>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.currentTarget.blur();
                            actions.adjustBrakeBias(-1);
                          }}
                          className="h-4 w-4 cursor-pointer rounded-[2px] bg-white/10 font-mono text-[10px] font-black leading-none text-white hover:bg-white/20"
                        >
                          -
                        </button>
                        <span className="font-mono text-[9.5px] font-black text-white">{s.brakeBiasPct}%</span>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.currentTarget.blur();
                            actions.adjustBrakeBias(1);
                          }}
                          className="h-4 w-4 cursor-pointer rounded-[2px] bg-white/10 font-mono text-[10px] font-black leading-none text-white hover:bg-white/20"
                        >
                          +
                        </button>
                      </div>
                    </div>

                    <div className="flex items-center justify-between">
                      <span className="text-[8.5px] font-bold text-slate-400">ERS</span>
                      <div className="flex gap-1">
                        {([1, 2, 3] as const).map((lvl) => (
                          <button
                            key={lvl}
                            type="button"
                            onClick={(e) => {
                              e.currentTarget.blur();
                              actions.setErsLevel(lvl);
                            }}
                            className={`cursor-pointer rounded-[2px] px-1.5 py-[1px] font-mono text-[8.5px] font-black ${
                              s.ersLevel === lvl ? "bg-sky-400 text-black" : "bg-white/10 text-slate-300 hover:bg-white/20"
                            }`}
                          >
                            {lvl}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* ── TAB 5: RAD (Dual-Mode Radio: Tap E Menu + Hold E PTT + [Type] + ⇧1–4 Orders) ── */}
              {s.mfdTab === "radio" && (
                <div className="flex flex-col gap-1.5">
                  <div className="flex items-center justify-between border-b border-white/8 pb-1">
                    <div className="flex items-center gap-1.5">
                      <span
                        className={`h-2 w-2 rounded-full ${
                          s.radioStatus === "listening" || s.pttActive
                            ? "mfd-box-pulse bg-red-500"
                            : s.radioStatus === "thinking"
                              ? "mfd-box-pulse bg-amber-400"
                              : s.radioStatus === "mic_blocked"
                                ? "bg-amber-500"
                                : "bg-emerald-400"
                        }`}
                      />
                      <span className="text-[8.5px] font-black uppercase tracking-[0.12em] text-slate-200">
                        RACE ENGINEER
                      </span>
                    </div>
                    <span className="font-mono text-[7.5px] font-bold uppercase text-slate-400">
                      {s.radioStatus === "listening" || s.pttActive
                        ? "TRANSMITTING..."
                        : s.radioStatus === "thinking"
                          ? "THINKING..."
                          : s.radioStatus === "mic_blocked"
                            ? "MIC BLOCKED"
                            : "STANDBY"}
                    </span>
                  </div>

                  {/* Waveform + Last Callout / Status */}
                  <div className="flex items-center gap-2 rounded-[3px] border border-white/8 bg-black/35 px-2 py-1.5">
                    <div className="flex h-4 shrink-0 items-end gap-[2px]" aria-hidden="true">
                      {[0.4, 0.9, 0.55, 1, 0.7, 0.35].map((h, i) => (
                        <span
                          key={i}
                          className={`w-[2px] rounded-full ${
                            s.pttActive || s.radioStatus === "thinking" ? "mfd-wave-live" : ""
                          }`}
                          style={{
                            height: `${h * 100}%`,
                            backgroundColor:
                              s.pttActive || s.radioStatus === "listening"
                                ? "#ef4444"
                                : s.radioStatus === "thinking"
                                  ? "#f59e0b"
                                  : s.teamAccent,
                            opacity: s.pttActive || s.radioTicker || s.lastEngineerMsg ? 1 : 0.35,
                          }}
                        />
                      ))}
                    </div>
                    <span className="line-clamp-2 text-[9px] leading-tight text-slate-200">
                      {s.radioStatusText ||
                        s.lastEngineerMsg ||
                        s.radioTicker?.text ||
                        "Tap E for commands, Hold E to talk"}
                    </span>
                  </div>

                  {/* Interactive Radio Controls: [E] TALK (tap=menu, hold=PTT) + [Type] */}
                  <div className="flex items-center justify-between gap-1 text-[8px]">
                    <span className="truncate font-bold uppercase tracking-wider text-slate-400">
                      TM: <strong className="text-slate-200">{s.teammateOrderStatus}</strong>
                    </span>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.currentTarget.blur();
                          wakeMfd();
                          setShowTypeInput((v) => !v);
                        }}
                        className="cursor-pointer rounded-[2px] border border-white/18 bg-black/45 px-1.5 py-[2px] font-mono text-[8px] font-bold text-slate-200 hover:bg-white/12"
                      >
                        [Type]
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.currentTarget.blur();
                          wakeMfd();
                          actions.toggleRadioMenu();
                        }}
                        style={
                          s.radioMenuOpen || s.pttActive
                            ? { borderColor: s.teamAccent, color: "#fff" }
                            : undefined
                        }
                        className="cursor-pointer rounded-[2px] border border-white/22 bg-white/10 px-1.5 py-[2px] font-mono text-[8px] font-black text-white hover:bg-white/20"
                      >
                        [E] TALK
                      </button>
                    </div>
                  </div>

                  {/* Inline Type-to-AI-Engineer Fallback Input */}
                  {showTypeInput && (
                    <form
                      className="flex gap-1"
                      onSubmit={(e) => {
                        e.preventDefault();
                        const text = typedMsg.trim();
                        if (!text) return;
                        actions.sendTypedRadioMessage(text);
                        setTypedMsg("");
                        setShowTypeInput(false);
                      }}
                    >
                      <input
                        type="text"
                        value={typedMsg}
                        onChange={(e) => setTypedMsg(e.target.value)}
                        onKeyDown={(e) => {
                          e.stopPropagation();
                          if (e.key === "Escape") {
                            setShowTypeInput(false);
                            e.currentTarget.blur();
                          }
                        }}
                        placeholder="Ask Race Engineer..."
                        className="min-w-0 flex-1 rounded-[2px] border border-white/20 bg-black/65 px-1.5 py-1 text-[9.5px] text-white outline-none focus:border-white/45"
                        autoFocus
                      />
                      <button
                        type="submit"
                        className="cursor-pointer rounded-[2px] px-2 py-1 text-[8.5px] font-black uppercase text-white"
                        style={{ backgroundColor: s.teamAccent }}
                      >
                        GO
                      </button>
                    </form>
                  )}

                  {/* Integrated Team Orders ⇧1–4 (ONLY inside RAD tab!) */}
                  <div className="grid grid-cols-4 gap-1 border-t border-white/8 pt-1.5">
                    {(
                      [
                        [1, "PUSH"],
                        [2, "MGMT"],
                        [3, "BOX"],
                        [4, "SWAP"],
                      ] as const
                    ).map(([slot, label]) => {
                      const active = s.activeTeamOrder === slot;
                      return (
                        <button
                          key={slot}
                          type="button"
                          onClick={(e) => {
                            e.currentTarget.blur();
                            actions.sendTeamOrder(slot);
                          }}
                          style={
                            active
                              ? {
                                  borderColor: s.teamAccent,
                                  backgroundColor:
                                    "color-mix(in srgb, var(--team-accent, #e10600) 24%, #0b0e14)",
                                }
                              : undefined
                          }
                          className="flex cursor-pointer flex-col items-center justify-center rounded-[2px] border border-white/12 bg-black/40 py-1 text-[8px] font-extrabold tracking-wider text-slate-200 hover:bg-white/10"
                        >
                          <span className="font-mono text-[7.5px] text-amber-300">⇧{slot}</span>
                          <span>{label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ─── 75/25 SPLIT PIT WALL TAKEOVER (ON PLAYER DNF) ─── */}
      {s.pitWallTakeover.active && (
        <aside className="hud-glass pointer-events-auto fixed bottom-0 right-0 top-0 flex w-1/4 min-w-[270px] flex-col justify-between border-l border-white/15 bg-[#0b0e14]/92 p-4 backdrop-blur-md">
          <div>
            <div className="flex items-center gap-2 border-b border-red-500/40 pb-2.5 text-red-400">
              <ShieldAlert className="h-5 w-5" />
              <div>
                <div className="text-[11px] font-extrabold uppercase tracking-[0.1em]">
                  Pit Wall Takeover
                </div>
                <div className="text-[10px] text-slate-400">
                  {s.pitWallTakeover.reason || "Car retired — commanding teammate"}
                </div>
              </div>
            </div>

            <div className="mt-3 rounded-lg border border-white/12 bg-[#11151e] p-3 tabular-nums">
              <div className="flex items-baseline justify-between">
                <strong className="text-base text-white">{s.pitWallTakeover.teammateName}</strong>
                <span className="font-mono text-lg font-black" style={{ color: s.teamAccent }}>
                  P{s.pitWallTakeover.teammatePos}
                </span>
              </div>
              <div className="mt-2 grid grid-cols-3 gap-1.5 text-[10px]">
                <div className="rounded bg-[#0b0e14] p-1.5">
                  <div className="text-[8px] text-slate-400">TYRE</div>
                  <div className="font-mono font-bold uppercase text-white">
                    {s.pitWallTakeover.teammateTire.slice(0, 1)} {Math.round(s.pitWallTakeover.teammateWear)}%
                  </div>
                </div>
                <div className="rounded bg-[#0b0e14] p-1.5">
                  <div className="text-[8px] text-slate-400">GAP</div>
                  <div className="font-mono font-bold text-white">{s.pitWallTakeover.teammateGap}</div>
                </div>
                <div className="rounded bg-[#0b0e14] p-1.5">
                  <div className="text-[8px] text-slate-400">MORALE</div>
                  <div className="font-mono font-bold text-emerald-300">{s.pitWallTakeover.teammateMorale}</div>
                </div>
              </div>
            </div>

            <div className="mt-3">
              <div className="mb-1 text-[9.5px] font-extrabold uppercase tracking-widest text-slate-400">
                Teammate Fuel &amp; ERS
              </div>
              <div className="grid grid-cols-3 gap-1 mb-1.5">
                {(["lean", "standard", "rich"] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={(e) => {
                      e.currentTarget.blur();
                      actions.setTeammateFuelMix(m);
                    }}
                    className={`cursor-pointer rounded border py-1 text-[9.5px] font-extrabold uppercase ${
                      s.pitWallTakeover.teammateFuelMix === m
                        ? "border-amber-400 bg-amber-400/20 text-amber-200"
                        : "border-white/15 bg-black/30 text-slate-300"
                    }`}
                  >
                    {m === "standard" ? "STD" : m}
                  </button>
                ))}
              </div>
              <div className="grid grid-cols-3 gap-1">
                {([1, 2, 3] as const).map((lvl) => (
                  <button
                    key={lvl}
                    type="button"
                    onClick={(e) => {
                      e.currentTarget.blur();
                      actions.setTeammateErsLevel(lvl);
                    }}
                    className={`cursor-pointer rounded border py-1 text-[9.5px] font-extrabold uppercase ${
                      s.pitWallTakeover.teammateErsLevel === lvl
                        ? "border-sky-400 bg-sky-400/20 text-sky-200"
                        : "border-white/15 bg-black/30 text-slate-300"
                    }`}
                  >
                    {lvl === 1 ? "HARV" : lvl === 2 ? "MED" : "OVTK"}
                  </button>
                ))}
              </div>
            </div>

            <div className="mt-3">
              <div className="mb-1 text-[9.5px] font-extrabold uppercase tracking-widest text-slate-400">
                Team Orders
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={(e) => {
                    e.currentTarget.blur();
                    actions.sendTeamOrder(1);
                  }}
                  className="cursor-pointer rounded border border-red-400/40 bg-red-500/15 py-1.5 text-[10.5px] font-extrabold text-red-200"
                >
                  1 · PUSH
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    e.currentTarget.blur();
                    actions.sendTeamOrder(2);
                  }}
                  className="cursor-pointer rounded border border-sky-400/40 bg-sky-500/15 py-1.5 text-[10.5px] font-extrabold text-sky-200"
                >
                  2 · MANAGE
                </button>
              </div>
            </div>

            <div className="mt-3">
              <div className="mb-1 text-[9.5px] font-extrabold uppercase tracking-widest text-slate-400">
                Box This Lap
              </div>
              <div className="grid grid-cols-5 gap-1">
                {(["soft", "medium", "hard", "inter", "wet"] as const).map((comp) => (
                  <button
                    key={comp}
                    type="button"
                    onClick={(e) => {
                      e.currentTarget.blur();
                      actions.commandTeammatePit(comp);
                    }}
                    style={{ borderColor: COMPOUND_COLOR[comp], color: COMPOUND_COLOR[comp] }}
                    className="cursor-pointer rounded border bg-[#11151e] py-1.5 font-mono text-[10px] font-extrabold uppercase hover:bg-white/10"
                  >
                    {COMPOUND_LETTER[comp]}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={(e) => {
              e.currentTarget.blur();
              actions.finishFromPitWall();
            }}
            style={{ backgroundColor: s.teamAccent }}
            className="w-full cursor-pointer rounded-md py-2.5 text-xs font-extrabold uppercase tracking-[0.08em] text-white hover:opacity-90"
          >
            Finish Session
          </button>
        </aside>
      )}
    </div>
  );
};
