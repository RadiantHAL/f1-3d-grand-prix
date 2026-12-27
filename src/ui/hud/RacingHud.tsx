import React, { useState } from "react";
import {
  ChevronDown,
  ChevronUp,
  Flag,
  Mic,
  Radio,
  ShieldAlert,
  Wrench,
  Zap,
} from "lucide-react";
import { useTelemetryStore, type MfdTab } from "../../store/useTelemetryStore";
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
  if (temp <= 122) return "#facc15";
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

  if (!s.active) return null;

  const leds = 15;
  const activeLeds = Math.round(Math.max(0, Math.min(1, s.rpmRatio)) * leds);
  const optimalShift = s.rpmRatio >= 0.92;
  const compColor = COMPOUND_COLOR[s.tyreCompound] ?? "#f1f5f9";
  const compLetter = COMPOUND_LETTER[s.tyreCompound] ?? "S";
  const showTower = s.hudMode !== "immersive";

  return (
    <div className="fixed inset-0 z-25 pointer-events-none select-none font-sans text-slate-100">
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

        {(s.radioTicker || s.pttActive) && (
          <div
            className={`hud-glass flex max-w-full items-center gap-2 rounded-full border px-3.5 py-1 text-[11px] backdrop-blur-md ${
              s.radioTicker?.urgency === "critical"
                ? "border-red-500/75 bg-red-950/90 text-red-100"
                : s.radioTicker?.urgency === "warn"
                  ? "border-amber-400/75 bg-amber-950/90 text-amber-100"
                  : "border-white/20 bg-[#0b0e14]/82 text-slate-100"
            }`}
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
                  className="w-0.5 rounded-full"
                  style={{
                    height: `${h * 100}%`,
                    backgroundColor: s.pttActive ? "#f87171" : s.teamAccent,
                  }}
                />
              ))}
            </div>
            <span className="shrink-0 font-extrabold uppercase tracking-wider text-slate-300">
              {s.pttActive ? "PTT LIVE:" : `${s.radioTicker?.speaker}:`}
            </span>
            <span className="truncate font-medium">
              {s.pttActive ? "Listening for driver command..." : s.radioTicker?.text}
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
              className="cursor-pointer rounded border border-white/20 px-1.5 py-0.5 text-[10px] font-bold text-slate-300"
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
            <div className="text-right font-mono">
              <div className="text-[11px] font-extrabold text-white">{fmtLap(s.lapTime)}</div>
              <div className="text-[9px] font-bold text-fuchsia-300">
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

      {/* ─── BOTTOM-CENTER: Symmetrical Broadcast Telemetry & Dash Pod ─── */}
      {!s.pitWallTakeover.active && (
        <div
          className="hud-glass hud-dash-pod pointer-events-auto fixed bottom-3 left-1/2 -translate-x-1/2 rounded-xl border border-white/15 bg-[#0b0e14]/82 px-3.5 py-2 backdrop-blur-md"
          style={{ borderBottom: `2px solid ${s.teamAccent}` }}
        >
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

            {/* DRS + Compound Badge */}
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
          </div>
        </div>
      )}

      {/* ─── BOTTOM-RIGHT: Compact MFD (4-Tyre Thermal Diagram) + Quick Team Orders ─── */}
      {!s.pitWallTakeover.active && (
        <div className="hud-mfd-dock pointer-events-auto fixed bottom-3 right-3 flex w-[238px] flex-col gap-1.5 max-[960px]:hidden">
          {s.pitPenaltyCountdown ? (
            <div className="rounded-md border border-red-400 bg-red-600/95 px-2.5 py-1 text-center font-mono text-[10.5px] font-black uppercase tracking-widest text-white tabular-nums">
              {s.pitPenaltyCountdown}
            </div>
          ) : (
            s.pitCountdown?.active && (
              <div className="rounded-md border border-amber-400/70 bg-amber-500/20 px-2.5 py-1 text-center font-mono text-[10px] font-extrabold uppercase tracking-widest text-amber-200">
                {s.pitCountdown.text}
              </div>
            )
          )}

          <div className="hud-glass overflow-hidden rounded-lg border border-white/15 bg-[#0b0e14]/78 backdrop-blur-md">
            <div className="grid grid-cols-5 border-b border-white/10 bg-[#11151e]/90">
              {MFD_TABS.map((t) => {
                const active = s.mfdTab === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={(e) => {
                      e.currentTarget.blur();
                      actions.setMfdTab(t.id);
                    }}
                    style={active ? { borderBottomColor: s.teamAccent, color: "#fff" } : undefined}
                    className={`cursor-pointer border-b-2 py-1 text-[9px] font-extrabold tracking-wider transition-colors ${
                      active
                        ? "bg-white/15 text-white"
                        : "border-transparent bg-transparent text-slate-300 hover:bg-white/8 hover:text-white"
                    }`}
                  >
                    {t.label}
                  </button>
                );
              })}
            </div>

            <div className="p-2 text-[10.5px] tabular-nums">
              {s.mfdTab === "tyres" && (
                <div className="grid grid-cols-2 gap-1.5">
                  {(["FL", "FR", "RL", "RR"] as const).map((corner, i) => {
                    const w = s.tyreCornerWear[i] ?? s.tyreWear;
                    const temp = Math.round(s.tyreTemps[i] ?? 85);
                    return (
                      <div
                        key={corner}
                        className="flex items-center justify-between rounded border border-white/10 bg-black/35 px-2 py-1"
                        style={{ borderLeft: `3px solid ${wearColor(w)}` }}
                      >
                        <div>
                          <div className="text-[8.5px] font-bold text-slate-400">{corner}</div>
                          <div className="font-mono text-[11px] font-black text-white">{w}%</div>
                        </div>
                        <span className="font-mono text-[9.5px] font-bold" style={{ color: tempColor(temp) }}>
                          {temp}°
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}

              {s.mfdTab === "weather" && (
                <div className="flex flex-col gap-1">
                  <div className="flex justify-between">
                    <span className="text-slate-400">Track / Air</span>
                    <strong className="font-mono text-white">
                      {s.weatherDetail.trackC}° / {s.weatherDetail.airC}°C
                    </strong>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400">Wetness</span>
                    <strong className="font-mono text-sky-300">{s.weatherDetail.wetnessPct}%</strong>
                  </div>
                  <div className="truncate text-[9.5px] text-slate-300">{s.weatherDetail.forecast}</div>
                </div>
              )}

              {s.mfdTab === "pit" && (
                <div className="flex flex-col gap-1.5">
                  <div className="grid grid-cols-5 gap-1">
                    {(["soft", "medium", "hard", "inter", "wet"] as const).map((c) => (
                      <button
                        key={c}
                        type="button"
                        onClick={(e) => {
                          e.currentTarget.blur();
                          actions.setNextPitTire(c);
                        }}
                        style={{
                          borderColor: s.nextPitTire === c ? COMPOUND_COLOR[c] : "rgba(255,255,255,0.14)",
                          color: COMPOUND_COLOR[c],
                        }}
                        className={`cursor-pointer rounded border py-1 font-mono text-[10px] font-black ${
                          s.nextPitTire === c ? "bg-white/15" : "bg-black/30"
                        }`}
                      >
                        {COMPOUND_LETTER[c]}
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.currentTarget.blur();
                      actions.requestBox();
                    }}
                    className={`cursor-pointer rounded border py-1 text-[10px] font-extrabold uppercase tracking-wider ${
                      s.pitRequested
                        ? "border-amber-400 bg-amber-500/25 text-amber-200"
                        : "border-white/20 bg-white/10 text-white hover:bg-white/20"
                    }`}
                  >
                    {s.pitRequested ? "Cancel Box Call" : "Request Pit (Box)"}
                  </button>
                </div>
              )}

              {s.mfdTab === "car" && (
                <div className="flex flex-col gap-1">
                  <div className="flex justify-between">
                    <span className="text-slate-400">Damage</span>
                    <strong className={`font-mono ${s.damagePct >= 30 ? "text-red-400" : "text-emerald-300"}`}>
                      {s.damagePct}%
                    </strong>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400">Engine / Brake</span>
                    <strong className="font-mono text-white">
                      {s.engineTempC}° / {s.brakeTempC}°C
                    </strong>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400">Fuel</span>
                    <strong className="font-mono text-amber-300">{Math.round(s.fuelPct)}%</strong>
                  </div>
                </div>
              )}

              {s.mfdTab === "radio" && (
                <div className="flex flex-col gap-1">
                  <div className="flex items-center gap-1.5 text-[9.5px] font-bold text-slate-300">
                    <Wrench className="h-3 w-3 text-slate-400" />
                    <span>Hold E or press ⇧1–4 for orders</span>
                  </div>
                  <div className="truncate text-[10px] text-slate-200">
                    {s.radioTicker ? s.radioTicker.text : "Channel clear."}
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Quick Team Orders 1–4 */}
          <div className="grid grid-cols-4 gap-1">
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
                  style={active ? { borderColor: s.teamAccent, backgroundColor: "color-mix(in srgb, var(--team-accent, #e10600) 24%, #0b0e14)" } : undefined}
                  className="hud-glass flex cursor-pointer items-center justify-center gap-1 rounded border border-white/15 bg-[#0b0e14]/82 py-1 text-[9px] font-extrabold tracking-wider text-slate-200 backdrop-blur-md hover:bg-white/12"
                >
                  <span className="font-mono text-amber-300">⇧{slot}</span>
                  <span>{label}</span>
                </button>
              );
            })}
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
