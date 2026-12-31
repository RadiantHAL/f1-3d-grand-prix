import React, { useState } from "react";
import { Pause, Play, RotateCcw, LogOut, Volume2, VolumeX, Radio, Eye, Keyboard, X } from "lucide-react";
import { useTelemetryStore } from "../../store/useTelemetryStore";
import { SegmentedControl } from "../components/SegmentedControl";
import { DrivingAssistsPanel } from "../components/DrivingAssistsPanel";
import type { GameUiActions } from "../gameBridge";

interface PauseOverlayProps {
  actions: GameUiActions;
}

const CAMS = ["chase", "cockpit", "tv", "nose", "rear", "cinematic"] as const;

const KEYBIND_GROUPS: Array<{
  title: string;
  items: Array<{ label: string; keys: string[] }>;
}> = [
  {
    title: "Driving",
    items: [
      { label: "Steer Left / Right", keys: ["A / D", "← / →"] },
      { label: "Throttle / Brake", keys: ["W / S", "↑ / ↓"] },
      { label: "DRS / Boost / Overtake", keys: ["Space"] },
      { label: "Fuel Mix / ERS Mode", keys: ["MFD CAR"] },
      { label: "Brake Bias Adjust", keys: ["MFD CAR"] },
      { label: "Front Wing Adjust", keys: ["[ / ]"] },
    ],
  },
  {
    title: "MFD & Strategy",
    items: [
      { label: "Cycle MFD Tabs", keys: ["Tab"] },
      { label: "Request / Cancel Pit", keys: ["B"] },
      { label: "Select Next Tyre", keys: ["T"] },
      { label: "Pre-Defined Radio Menu (1–6)", keys: ["Tap E"] },
      { label: "Push-to-Talk AI Engineer", keys: ["Hold E"] },
      { label: "Quick Orders: PUSH / MGMT", keys: ["Shift+1", "Shift+2"] },
      { label: "Quick Orders: BOX / SWAP", keys: ["Shift+3", "Shift+4"] },
    ],
  },
  {
    title: "Camera & Session",
    items: [
      { label: "Cycle Camera", keys: ["C"] },
      { label: "Toggle Racing Line", keys: ["L"] },
      { label: "Mute / Unmute Audio", keys: ["V"] },
      { label: "Pause / Resume", keys: ["Esc"] },
      { label: "Confirm / Exit Menu", keys: ["Enter", "M"] },
    ],
  },
  {
    title: "Mario Kart PLUS",
    items: [
      { label: "Fire Slot 1 Power-Up", keys: ["Q", "Tap Slot 1"] },
      { label: "Swap Slots 1 ↔ 2", keys: ["X", "Tap Slot 2"] },
      { label: "Fuse 2-Slot Mega Combo", keys: ["F", "FUSE Btn"] },
    ],
  },
];

const TOUCH_GUIDE_GROUPS: Array<{
  title: string;
  items: Array<{ label: string; keys: string[] }>;
}> = [
  {
    title: "Left Thumb",
    items: [
      { label: "Steer Left / Right", keys: ["◀ / ▶ Pads"] },
      { label: "Slider / Tilt Options", keys: ["Pause → Steer"] },
    ],
  },
  {
    title: "Right Thumb",
    items: [
      { label: "Throttle / Brake", keys: ["GAS / BRK"] },
      { label: "ERS Mode / Boost", keys: ["Tap: H/M/O", "Hold: Boost"] },
      { label: "DRS / 2026 Aero", keys: ["DRS / AERO"] },
    ],
  },
  {
    title: "Quick Actions",
    items: [
      { label: "Cycle Camera", keys: ["CAM"] },
      { label: "Quick Radio / PTT", keys: ["Tap / Hold RAD"] },
      { label: "Strategy Drawer", keys: ["MFD"] },
    ],
  },
  {
    title: "Mario Kart PLUS",
    items: [
      { label: "Fire Slot 1", keys: ["Tap Slot 1"] },
      { label: "Swap Slots", keys: ["Tap Slot 2"] },
      { label: "Fuse Mega Combo", keys: ["FUSE Btn"] },
    ],
  },
];

export const PauseOverlay: React.FC<PauseOverlayProps> = ({ actions }) => {
  const p = useTelemetryStore((s) => s.pauseState);
  const gfx = useTelemetryStore((s) => s.graphicsQuality);
  const frameCapMode = useTelemetryStore((s) => s.frameCapMode);
  const showPerfOverlay = useTelemetryStore((s) => s.showPerfOverlay);
  const setShowPerfOverlay = useTelemetryStore((s) => s.setShowPerfOverlay);
  const isTouchDevice = useTelemetryStore((s) => s.isTouchDevice);
  const accent = useTelemetryStore((s) => s.teamAccent);
  const fps = useTelemetryStore((s) => s.fps);
  const touchMode = useTelemetryStore((s) => s.touchControlsMode);
  const setTouchMode = useTelemetryStore((s) => s.setTouchControlsMode);
  const steerMode = useTelemetryStore((s) => s.touchSteerMode);
  const setSteerMode = useTelemetryStore((s) => s.setTouchSteerMode);
  const tiltSens = useTelemetryStore((s) => s.tiltSensitivity);
  const setTiltSens = useTelemetryStore((s) => s.setTiltSensitivity);
  const pitEntryAssist = useTelemetryStore((s) => s.pitEntryAssist);
  const setPitEntryAssist = useTelemetryStore((s) => s.setPitEntryAssist);
  const pitReleaseAssist = useTelemetryStore((s) => s.pitReleaseAssist);
  const setPitReleaseAssist = useTelemetryStore((s) => s.setPitReleaseAssist);
  const cinematicPitCam = useTelemetryStore((s) => s.cinematicPitCam);
  const setCinematicPitCam = useTelemetryStore((s) => s.setCinematicPitCam);
  const [showKeys, setShowKeys] = useState(false);

  if (!p.open) return null;

  return (
    <div
      className={`fixed inset-0 z-50 flex items-center justify-center bg-black/72 p-4 pointer-events-auto ${
        gfx === "low" ? "" : "backdrop-blur-sm"
      }`}
      role="dialog"
      aria-label="Race Paused"
    >
      <div
        className="max-h-[94dvh] w-full max-w-2xl overflow-y-auto rounded-lg border border-white/12 bg-[#0b0e14]/96 p-4 text-slate-100 shadow-2xl sm:p-5"
        style={{ borderTop: `2px solid ${accent}` }}
      >
        <div className="mb-4 flex items-center justify-between border-b border-white/10 pb-3">
          <div className="flex items-center gap-2.5">
            {showKeys ? (
              <Keyboard className="h-4 w-4" style={{ color: accent }} />
            ) : (
              <Pause className="h-4 w-4" style={{ color: accent }} />
            )}
            <div>
              <h2 className="m-0 text-base font-extrabold uppercase tracking-[0.09em] text-white">
                {showKeys ? "Controls & Keybindings" : "Session Paused"}
              </h2>
              <p className="m-0 text-[11px] text-slate-400 tabular-nums">
                {showKeys
                  ? "Categorized driving, strategy, MFD, and camera controls"
                  : `Audio paused · Press ESC to resume · Live ${fps} FPS`}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {p.isMultiplayer && p.roomCode && (
              <span className="rounded border border-sky-400/50 bg-sky-500/15 px-2 py-0.5 font-mono text-[10px] font-bold text-sky-200">
                ROOM {p.roomCode}
              </span>
            )}
            {showKeys && (
              <button
                type="button"
                onClick={(e) => {
                  e.currentTarget.blur();
                  setShowKeys(false);
                }}
                className="flex cursor-pointer items-center gap-1 rounded border border-white/15 bg-white/8 px-2.5 py-1 text-[10px] font-extrabold uppercase tracking-wider text-slate-200 hover:bg-white/15"
              >
                <X className="h-3.5 w-3.5" />
                Back
              </button>
            )}
          </div>
        </div>

        {showKeys ? (
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4 max-h-[56vh] overflow-y-auto pr-1 touch-scroll-y">
            {(isTouchDevice && typeof window !== "undefined" && window.innerWidth < 768
              ? TOUCH_GUIDE_GROUPS
              : KEYBIND_GROUPS
            ).map((grp) => (
              <div
                key={grp.title}
                className="rounded-md border border-white/10 bg-[#11151e]/90 p-3"
              >
                <div
                  className="mb-2 border-b border-white/8 pb-1 text-[10px] font-extrabold uppercase tracking-[0.14em]"
                  style={{ color: accent }}
                >
                  {grp.title}
                </div>
                <div className="flex flex-col gap-2">
                  {grp.items.map((item) => (
                    <div key={item.label} className="flex flex-col gap-0.5">
                      <span className="text-[10.5px] font-semibold text-slate-300">{item.label}</span>
                      <div className="flex flex-wrap gap-1">
                        {item.keys.map((k) => (
                          <kbd
                            key={k}
                            className="rounded border border-white/20 bg-black/50 px-1.5 py-0.5 font-mono text-[9.5px] font-bold text-white"
                          >
                            {k}
                          </kbd>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="flex flex-col gap-3.5">
            {/* Vehicle Models (All Classes) */}
            <div>
              <div className="mb-1.5 flex items-center justify-between text-[10px] font-extrabold uppercase tracking-widest text-slate-400">
                <span>Vehicle Models (All Classes)</span>
                <span className="font-mono text-slate-300">
                  {p.vehicleQuality === "blender" ? "3D GLB" : "Procedural"}
                </span>
              </div>
              <SegmentedControl
                options={[
                  { value: "normal", label: "NON-BLENDER" },
                  { value: "blender", label: "BLENDER" },
                ]}
                value={p.vehicleQuality}
                onChange={(m) => actions.setVehicleQuality(m)}
                ariaLabel="Vehicle Models (All Classes)"
              />
            </div>

            {/* Graphics, Frame Cap, Perf Overlay & F1 Engine Sound */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <div className="mb-1.5 flex items-center justify-between text-[10px] font-extrabold uppercase tracking-widest text-slate-400">
                  <span>Graphics Preset</span>
                  <span className="font-mono text-slate-300">
                    {gfx === "low" ? "Fast" : gfx === "medium" ? "Default" : "TV"}
                  </span>
                </div>
                <SegmentedControl
                  options={[
                    { value: "low", label: "LOW" },
                    { value: "medium", label: "MED" },
                    { value: "high", label: "HIGH" },
                  ]}
                  value={gfx}
                  onChange={(q) => actions.setGraphicsQuality(q)}
                  ariaLabel="Graphics Preset"
                />
              </div>

              <div>
                <div className="mb-1.5 flex items-center justify-between text-[10px] font-extrabold uppercase tracking-widest text-slate-400">
                  <span>F1 Engine Sound</span>
                  <span className="font-mono text-slate-300">
                    {p.f1EngineSound === "v8" ? "18k RPM" : "13k Turbo"}
                  </span>
                </div>
                <SegmentedControl
                  options={[
                    { value: "v6_hybrid", label: "V6 HYBRID" },
                    { value: "v8", label: "CLASSIC V8" },
                  ]}
                  value={p.f1EngineSound}
                  onChange={(m) => actions.setF1EngineSound(m)}
                  ariaLabel="F1 Engine Sound"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <div className="mb-1.5 flex items-center justify-between text-[10px] font-extrabold uppercase tracking-widest text-slate-400">
                  <span>Frame Cap</span>
                  <span className="font-mono text-slate-300">{frameCapMode.toUpperCase()}</span>
                </div>
                <SegmentedControl
                  options={[
                    { value: "auto", label: "AUTO" },
                    { value: "60", label: "60 FPS" },
                    { value: "120", label: "120 FPS" },
                  ]}
                  value={frameCapMode}
                  onChange={(m) => actions.setFrameCapMode(m)}
                  ariaLabel="Frame Cap"
                />
              </div>
              <div>
                <div className="mb-1.5 flex items-center justify-between text-[10px] font-extrabold uppercase tracking-widest text-slate-400">
                  <span>FPS &amp; Telemetry Overlay</span>
                  <span className="font-mono text-slate-300">{showPerfOverlay ? "ON" : "OFF"}</span>
                </div>
                <SegmentedControl
                  options={[
                    { value: "off", label: "OFF" },
                    { value: "on", label: "ON" },
                  ]}
                  value={showPerfOverlay ? "on" : "off"}
                  onChange={(v) => setShowPerfOverlay(v === "on")}
                  ariaLabel="FPS Overlay"
                />
              </div>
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
                        active
                          ? "bg-white/15 text-white"
                          : "border-white/12 bg-[#11151e] text-slate-300 hover:text-white"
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

            {/* Audio / Line / Key Hints Toggles */}
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              <button
                type="button"
                onClick={(e) => {
                  e.currentTarget.blur();
                  actions.toggleAudioMute();
                }}
                className={`flex cursor-pointer items-center justify-center gap-1.5 rounded border py-1.5 text-[10px] font-bold ${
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
                className={`flex cursor-pointer items-center justify-center gap-1.5 rounded border py-1.5 text-[10px] font-bold ${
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
                className={`flex cursor-pointer items-center justify-center gap-1.5 rounded border py-1.5 text-[10px] font-bold ${
                  p.racingLine
                    ? "border-amber-400/40 bg-amber-500/12 text-amber-200"
                    : "border-white/15 bg-[#11151e] text-slate-400"
                }`}
              >
                <Eye className="h-3.5 w-3.5" />
                Line {p.racingLine ? "ON" : "OFF"}
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.currentTarget.blur();
                  actions.toggleKeyHints();
                }}
                className={`flex cursor-pointer items-center justify-center gap-1.5 rounded border py-1.5 text-[10px] font-bold ${
                  p.showKeyHints
                    ? "border-white/35 bg-white/12 text-white"
                    : "border-white/15 bg-[#11151e] text-slate-400"
                }`}
              >
                <Keyboard className="h-3.5 w-3.5" />
                Key Hints {p.showKeyHints ? "ON" : "OFF"}
              </button>
            </div>

            {/* F1 25 Pit Assists (persisted in localStorage) */}
            <div className="grid grid-cols-3 gap-2 rounded-md border border-white/10 bg-[#11151e]/75 p-2.5">
              <button
                type="button"
                onClick={(e) => {
                  e.currentTarget.blur();
                  setPitEntryAssist(!pitEntryAssist);
                }}
                className={`flex cursor-pointer items-center justify-center rounded border py-1.5 text-[9.5px] font-extrabold uppercase tracking-wider ${
                  pitEntryAssist
                    ? "border-emerald-400/50 bg-emerald-500/15 text-emerald-200"
                    : "border-white/15 bg-black/40 text-slate-400"
                }`}
              >
                Auto Entry {pitEntryAssist ? "ON" : "OFF"}
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.currentTarget.blur();
                  setPitReleaseAssist(!pitReleaseAssist);
                }}
                className={`flex cursor-pointer items-center justify-center rounded border py-1.5 text-[9.5px] font-extrabold uppercase tracking-wider ${
                  pitReleaseAssist
                    ? "border-emerald-400/50 bg-emerald-500/15 text-emerald-200"
                    : "border-white/15 bg-black/40 text-slate-400"
                }`}
              >
                Auto Exit {pitReleaseAssist ? "ON" : "OFF"}
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.currentTarget.blur();
                  setCinematicPitCam(!cinematicPitCam);
                }}
                className={`flex cursor-pointer items-center justify-center rounded border py-1.5 text-[9.5px] font-extrabold uppercase tracking-wider ${
                  cinematicPitCam
                    ? "border-sky-400/50 bg-sky-500/15 text-sky-200"
                    : "border-white/15 bg-black/40 text-slate-400"
                }`}
              >
                Pit Cam {cinematicPitCam ? "ON" : "OFF"}
              </button>
            </div>

            {/* Mobile Touch Controls Settings (usable on desktop too for testing) */}
            <div className="grid grid-cols-1 gap-3 rounded-md border border-white/10 bg-[#11151e]/75 p-2.5 sm:grid-cols-2">
              <div>
                <div className="mb-1 flex items-center justify-between text-[9.5px] font-extrabold uppercase tracking-widest text-slate-400">
                  <span>Touch Controls</span>
                  <span className="font-mono text-slate-300">{touchMode.toUpperCase()}</span>
                </div>
                <SegmentedControl
                  options={[
                    { value: "auto", label: "AUTO" },
                    { value: "on", label: "ALWAYS ON" },
                    { value: "off", label: "OFF" },
                  ]}
                  value={touchMode}
                  onChange={setTouchMode}
                  ariaLabel="Touch Controls"
                />
              </div>
              <div>
                <div className="mb-1 flex items-center justify-between text-[9.5px] font-extrabold uppercase tracking-widest text-slate-400">
                  <span>Steer Mode</span>
                  <span className="font-mono text-slate-300">{steerMode.toUpperCase()}</span>
                </div>
                <SegmentedControl
                  options={[
                    { value: "buttons", label: "BUTTONS" },
                    { value: "slider", label: "SLIDER" },
                    { value: "tilt", label: "TILT" },
                  ]}
                  value={steerMode}
                  onChange={setSteerMode}
                  ariaLabel="Touch Steer Mode"
                />
                {steerMode === "tilt" && (
                  <div className="mt-1.5 flex items-center gap-2 text-[9px] font-bold uppercase text-slate-400 tabular-nums">
                    <span>Sens {tiltSens.toFixed(1)}×</span>
                    <input
                      type="range"
                      min={0.5}
                      max={2.0}
                      step={0.1}
                      value={tiltSens}
                      onChange={(e) => setTiltSens(Number(e.target.value))}
                      className="flex-1 cursor-pointer accent-[#e10600]"
                    />
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Driving & Brake Assists */}
        <div className="mt-4">
          <DrivingAssistsPanel />
        </div>

        {/* Action Buttons */}
        <div className="mt-5 flex flex-wrap justify-between gap-2 border-t border-white/10 pt-3.5">
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={(e) => {
                e.currentTarget.blur();
                setShowKeys((v) => !v);
              }}
              className="flex cursor-pointer items-center gap-1.5 rounded-md border border-white/20 bg-white/10 px-3 py-2 text-xs font-extrabold uppercase tracking-wider text-white hover:bg-white/18"
            >
              <Keyboard className="h-3.5 w-3.5" />
              {showKeys ? "Hide Keys" : "Controls / Show Keys"}
            </button>
            <button
              type="button"
              onClick={(e) => {
                e.currentTarget.blur();
                actions.restartSession();
              }}
              className="flex cursor-pointer items-center gap-1.5 rounded-md border border-white/15 bg-white/8 px-3 py-2 text-xs font-extrabold uppercase tracking-wider text-slate-200 hover:bg-white/15"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Restart Session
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
              setShowKeys(false);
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
