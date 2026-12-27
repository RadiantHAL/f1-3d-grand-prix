import React, { useState } from "react";
import { Building2, Calendar, Cpu, Flag, Gauge, Settings, Shield, Trophy, Users, Wrench } from "lucide-react";
import { useCareerStore, type CareerTab } from "../../store/useCareerStore";
import { PARTS, puPenalty } from "../team";
import { StatBarPanel } from "../components/StatBarPanel";
import { SegmentedControl } from "../components/SegmentedControl";
import { TelemetryModal } from "../components/TelemetryModal";
import { getDamageMode, type DamageMode } from "../../game/DamageSystem";
import { DriversView } from "./DriversView";
import { TeamsView } from "./TeamsView";
import type { GameUiActions } from "../gameBridge";

interface CareerHubProps {
  actions: GameUiActions;
}

const RD_PARTS: Array<{
  key: string;
  label: string;
  cost: number;
  zone: "front" | "side" | "rear" | "power" | "chassis";
  focus: string;
  statKey: "aero" | "power" | "chassis" | "reliability" | "pit";
  delta: number;
}> = [
  { key: "frontWing", label: "Front Wing", cost: 2.2, zone: "front", focus: "Corner turn-in & front bite", statKey: "aero", delta: 6 },
  { key: "rearWing", label: "Rear Wing", cost: 2.2, zone: "rear", focus: "High-speed stability & DRS eff.", statKey: "aero", delta: 6 },
  { key: "floor", label: "Underfloor", cost: 2.8, zone: "side", focus: "Ground-effect downforce", statKey: "aero", delta: 8 },
  { key: "ice", label: "ICE Engine", cost: 3.0, zone: "power", focus: "Top-end power & acceleration", statKey: "power", delta: 8 },
  { key: "ersBattery", label: "ERS Battery", cost: 2.5, zone: "power", focus: "Deployment & harvest efficiency", statKey: "power", delta: 7 },
  { key: "chassis", label: "Chassis", cost: 2.6, zone: "chassis", focus: "Lighter mass & kerb compliance", statKey: "chassis", delta: 8 },
  { key: "cooling", label: "Cooling", cost: 1.8, zone: "side", focus: "Thermal margin & reliability", statKey: "reliability", delta: 8 },
  { key: "pitCrew", label: "Pit Crew", cost: 1.6, zone: "rear", focus: "Faster stops & fewer faults", statKey: "pit", delta: 10 },
];

const SUPPLIERS = [
  { id: "honda", label: "HONDA", desc: "Balanced peak power & ERS recovery" },
  { id: "ferrari", label: "MARANELLO", desc: "Strong low-end torque out of hairpins" },
  { id: "mercedes", label: "BRIXWORTH", desc: "Top reliability & straight-line efficiency" },
  { id: "renault", label: "VIRY", desc: "Lightweight package, lower cost" },
];

const TABS: Array<{ id: CareerTab; label: string; icon: React.ReactNode }> = [
  { id: "overview", label: "Overview", icon: <Gauge className="h-3.5 w-3.5" /> },
  { id: "car", label: "Car & R&D", icon: <Wrench className="h-3.5 w-3.5" /> },
  { id: "drivers", label: "Drivers", icon: <Users className="h-3.5 w-3.5" /> },
  { id: "teams", label: "Teams", icon: <Building2 className="h-3.5 w-3.5" /> },
  { id: "season", label: "Standings & Calendar", icon: <Trophy className="h-3.5 w-3.5" /> },
];

export const CareerHub: React.FC<CareerHubProps> = ({ actions }) => {
  const s = useCareerStore();
  const [hoveredPart, setHoveredPart] = useState<string | null>(null);
  const [hoverZone, setHoverZone] = useState<string | null>(null);
  const [standingsView, setStandingsView] = useState<"drivers" | "constructors">("drivers");
  const [damageModeUi, setDamageModeUi] = useState<DamageMode>(() => getDamageMode());

  if (!s.open) return null;

  const capPct = Math.min(100, (s.costCapSpent / Math.max(1, s.costCapLimit)) * 100);
  const xpPct = Math.min(100, (s.driverXp / Math.max(1, s.driverXpNext)) * 100);
  const hoveredSpec = RD_PARTS.find((p) => p.key === hoveredPart) ?? null;
  const h2hTotal = s.duo.ahead + s.duo.behind;
  const h2hPct = h2hTotal ? (s.duo.ahead / h2hTotal) * 100 : 50;
  const t = s.duo.team;

  return (
    <div
      className="fixed inset-0 z-40 flex flex-col bg-[#0b0e14]/98 text-slate-100 pointer-events-auto"
      role="dialog"
      aria-label="Career HQ"
    >
      {/* Sticky Top Header */}
      <header className="sticky top-0 z-10 border-b border-white/10 bg-[#0b0e14]/95 px-4 py-3 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span
              className="h-8 w-1.5 rounded-full"
              style={{ backgroundColor: s.teamAccent }}
            />
            <div>
              <div className="flex items-center gap-2">
                <h2 className="m-0 text-base font-extrabold uppercase tracking-[0.08em] text-white tabular-nums">
                  Round {s.round} / {s.totalRounds}
                </h2>
                {s.nextTrack?.isSprint && (
                  <span className="rounded border border-amber-400/60 bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-extrabold tracking-widest text-amber-300">
                    SPRINT
                  </span>
                )}
              </div>
              <p className="m-0 text-xs text-slate-400">
                {s.nextTrack
                  ? `${s.nextTrack.name} · ${s.nextTrack.country} · ${s.nextTrack.laps} laps`
                  : s.teamName}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 tabular-nums">
            <div className="rounded-md border border-white/12 bg-[#11151e] px-2.5 py-1">
              <div className="text-[9px] font-bold uppercase tracking-widest text-slate-400">Budget</div>
              <div className="font-mono text-sm font-extrabold text-emerald-400">
                ${s.budget.toFixed(1)}M
              </div>
            </div>

            <div className="w-36 rounded-md border border-white/12 bg-[#11151e] px-2.5 py-1">
              <div className="flex justify-between text-[9px] font-bold uppercase tracking-wider text-slate-400">
                <span>Cost Cap</span>
                <span>{Math.round(capPct)}%</span>
              </div>
              <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-white/10">
                <div
                  className="h-full rounded-full transition-all duration-300"
                  style={{
                    width: `${capPct}%`,
                    backgroundColor: capPct > 90 ? "#ef4444" : capPct > 70 ? "#f59e0b" : "#22d3ee",
                  }}
                />
              </div>
              <div className="mt-0.5 font-mono text-[9.5px] text-slate-300">
                ${s.costCapSpent.toFixed(1)}M / ${s.costCapLimit}M
              </div>
            </div>

            <div className="w-28 rounded-md border border-white/12 bg-[#11151e] px-2.5 py-1">
              <div className="flex justify-between text-[9px] font-bold uppercase tracking-wider text-slate-400">
                <span>LV {s.driverLevel}</span>
                <span>{Math.round(xpPct)}% XP</span>
              </div>
              <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-white/10">
                <div
                  className="h-full rounded-full transition-all duration-300"
                  style={{ width: `${xpPct}%`, backgroundColor: s.teamAccent }}
                />
              </div>
            </div>

            <button
              type="button"
              onClick={(e) => {
                e.currentTarget.blur();
                s.setSettingsOpen(true);
              }}
              className="flex cursor-pointer items-center gap-1.5 rounded-md border border-white/15 bg-white/5 px-3 py-2 text-xs font-bold text-slate-200 transition-colors hover:bg-white/12 hover:text-white"
            >
              <Settings className="h-3.5 w-3.5" />
              Season Settings
            </button>
          </div>
        </div>

        {/* 4 Tabs */}
        <div className="mx-auto mt-3 flex max-w-6xl gap-1.5 overflow-x-auto">
          {TABS.map((tab) => {
            const active = s.activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={(e) => {
                  e.currentTarget.blur();
                  s.setTab(tab.id);
                }}
                style={active ? { borderColor: s.teamAccent, color: "#fff" } : undefined}
                className={`flex cursor-pointer items-center gap-1.5 rounded-md border px-3 py-1.5 text-xs font-bold uppercase tracking-[0.06em] transition-colors ${
                  active
                    ? "bg-white/10"
                    : "border-white/10 bg-[#11151e] text-slate-400 hover:bg-white/5 hover:text-slate-200"
                }`}
              >
                {tab.icon}
                {tab.label}
              </button>
            );
          })}
        </div>
      </header>

      {/* Scrollable Body */}
      <main className="flex-1 overflow-y-auto px-4 py-4">
        <div className="mx-auto flex max-w-6xl flex-col gap-4">
          {s.activeTab === "overview" && (
            <>
              <div className="grid gap-3 md:grid-cols-3">
                <div className="rounded-lg border border-white/12 bg-[#11151e] p-4">
                  <div className="text-[10px] font-extrabold uppercase tracking-widest text-slate-400">
                    Lead Driver (You)
                  </div>
                  <div className="mt-1 flex items-baseline gap-2">
                    <span className="font-mono text-2xl font-extrabold" style={{ color: s.teamAccent }}>
                      #{s.carNumber}
                    </span>
                    <span className="text-lg font-extrabold text-white">{s.driverName}</span>
                  </div>
                  <div className="mt-3 flex justify-between text-xs tabular-nums">
                    <span className="text-slate-400">Points</span>
                    <strong className="font-mono text-white">{s.myPoints}</strong>
                  </div>
                  <div className="mt-1 flex justify-between text-xs tabular-nums">
                    <span className="text-slate-400">Last Race</span>
                    <strong className="font-mono text-white">{s.duo.me ? `P${s.duo.me}` : "–"}</strong>
                  </div>
                </div>

                <div className="rounded-lg border border-white/12 bg-[#11151e] p-4">
                  <div className="text-[10px] font-extrabold uppercase tracking-widest text-slate-400">
                    Teammate
                  </div>
                  <div className="mt-1 flex items-baseline gap-2">
                    <span className="font-mono text-2xl font-extrabold text-slate-400">
                      #{s.driver2Number}
                    </span>
                    <span className="text-lg font-extrabold text-white">{s.teammateName}</span>
                  </div>
                  <div className="mt-3 flex justify-between text-xs tabular-nums">
                    <span className="text-slate-400">Points</span>
                    <strong className="font-mono text-white">{s.duo.matePts}</strong>
                  </div>
                  <div className="mt-1 flex justify-between text-xs tabular-nums">
                    <span className="text-slate-400">Last Race</span>
                    <strong className="font-mono text-white">{s.duo.mate ? `P${s.duo.mate}` : "–"}</strong>
                  </div>
                </div>

                <div className="rounded-lg border border-white/12 bg-[#11151e] p-4">
                  <div className="text-[10px] font-extrabold uppercase tracking-widest text-slate-400">
                    Head-to-Head &amp; Debrief
                  </div>
                  <div className="mt-2 flex justify-between font-mono text-sm font-extrabold tabular-nums">
                    <span>YOU {s.duo.ahead}</span>
                    <span className="text-slate-400">{s.duo.behind} MATE</span>
                  </div>
                  <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-white/10">
                    <div
                      className="h-full transition-all duration-300"
                      style={{ width: `${h2hPct}%`, backgroundColor: s.teamAccent }}
                    />
                  </div>
                  <p className="mt-2.5 text-[11.5px] text-slate-300">
                    {s.duo.notes.length
                      ? `Last payouts: ${s.duo.notes.join(" · ")}`
                      : "Complete a Grand Prix to unlock sponsor payouts and race debrief."}
                  </p>
                </div>
              </div>

              {/* Weekend Mode / Weather / Laps */}
              <div className="grid gap-3 md:grid-cols-2">
                <div className="rounded-lg border border-white/12 bg-[#11151e] p-4">
                  <div className="mb-2.5 text-[10px] font-extrabold uppercase tracking-widest text-slate-400">
                    Round Weather
                  </div>
                  <SegmentedControl
                    options={[
                      { value: "random", label: "REALISTIC" },
                      { value: "chaos", label: "CHAOS" },
                      { value: "dry", label: "DRY" },
                      { value: "damp", label: "DAMP" },
                      { value: "wet", label: "WET" },
                    ]}
                    value={s.weatherMode as "random" | "chaos" | "dry" | "damp" | "wet"}
                    onChange={(w) => actions.setCareerWeather(w)}
                  />
                </div>

                <div className="rounded-lg border border-white/12 bg-[#11151e] p-4">
                  <div className="mb-2 flex items-center justify-between text-[10px] font-extrabold uppercase tracking-widest text-slate-400">
                    <span>Round Distance</span>
                    <span className="font-mono text-xs text-white tabular-nums">
                      {s.customLaps} Laps
                    </span>
                  </div>
                  <input
                    type="range"
                    min={1}
                    max={s.maxLaps}
                    value={s.customLaps}
                    onChange={(e) => actions.setCareerLaps(Number(e.target.value))}
                    className="w-full cursor-pointer accent-[#e10600]"
                  />
                </div>
              </div>

              {/* Factory Delivery Timeline */}
              <div className="rounded-lg border border-white/12 bg-[#11151e] p-4">
                <div className="mb-2 text-[10px] font-extrabold uppercase tracking-widest text-slate-400">
                  Factory Delivery Timeline
                </div>
                {s.pendingUpgrades.length === 0 ? (
                  <p className="m-0 text-xs text-slate-400">
                    No parts currently in production. Queue upgrades in <strong className="text-slate-200">Car &amp; R&amp;D</strong>.
                  </p>
                ) : (
                  <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                    {s.pendingUpgrades.map((u, idx) => (
                      <div
                        key={`${u.label}-${idx}`}
                        className="rounded-md border border-white/10 bg-[#0b0e14] p-2.5 text-xs"
                      >
                        <div className="flex items-center justify-between">
                          <strong className="text-white">{u.label}</strong>
                          <span
                            className={`rounded px-1.5 py-0.5 text-[9px] font-extrabold uppercase ${
                              u.mode === "rush"
                                ? "bg-amber-500/20 text-amber-300"
                                : "bg-sky-500/20 text-sky-300"
                            }`}
                          >
                            {u.mode}
                          </span>
                        </div>
                        <div className="mt-1 font-mono text-[11px] text-slate-400 tabular-nums">
                          Arrives Round {u.readyRound}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          )}

          {s.activeTab === "car" && (
            <>
              <div className="grid gap-3 lg:grid-cols-[1.2fr_1fr]">
                {/* Interactive Blueprint */}
                <div className="rounded-lg border border-white/12 bg-[#11151e] p-4">
                  <div className="mb-2 flex items-center justify-between">
                    <span className="text-[10px] font-extrabold uppercase tracking-widest text-slate-400">
                      Interactive Chassis Blueprint
                    </span>
                    <span className="text-[10px] text-slate-400">Hover zone to highlight parts</span>
                  </div>
                  <svg viewBox="0 0 560 170" className="w-full">
                    <rect x="0" y="0" width="560" height="170" rx="8" fill="#0b0e14" />
                    {/* Wheels */}
                    <rect x="115" y="18" width="58" height="24" rx="6" fill="#1f2937" stroke="#374151" />
                    <rect x="115" y="128" width="58" height="24" rx="6" fill="#1f2937" stroke="#374151" />
                    <rect x="380" y="16" width="66" height="28" rx="6" fill="#1f2937" stroke="#374151" />
                    <rect x="380" y="126" width="66" height="28" rx="6" fill="#1f2937" stroke="#374151" />
                    {/* Front Wing */}
                    <rect
                      x="38"
                      y="32"
                      width="46"
                      height="106"
                      rx="6"
                      className="cursor-pointer transition-opacity"
                      fill={hoverZone === "front" ? s.teamAccent : "#334155"}
                      onMouseEnter={() => setHoverZone("front")}
                      onMouseLeave={() => setHoverZone(null)}
                    />
                    {/* Nose & Chassis */}
                    <path
                      d="M84 68 L220 56 L300 56 L300 114 L220 114 L84 102 Z"
                      className="cursor-pointer transition-opacity"
                      fill={hoverZone === "chassis" ? s.teamAccent : "#475569"}
                      onMouseEnter={() => setHoverZone("chassis")}
                      onMouseLeave={() => setHoverZone(null)}
                    />
                    {/* Sidepods & Floor */}
                    <rect
                      x="200"
                      y="44"
                      width="145"
                      height="82"
                      rx="14"
                      className="cursor-pointer transition-opacity"
                      fill={hoverZone === "side" ? s.teamAccent : "#3b475a"}
                      opacity={0.9}
                      onMouseEnter={() => setHoverZone("side")}
                      onMouseLeave={() => setHoverZone(null)}
                    />
                    {/* Power Unit */}
                    <rect
                      x="280"
                      y="64"
                      width="120"
                      height="42"
                      rx="10"
                      className="cursor-pointer transition-opacity"
                      fill={hoverZone === "power" ? s.teamAccent : "#1e293b"}
                      stroke={hoverZone === "power" ? "#fff" : "#64748b"}
                      onMouseEnter={() => setHoverZone("power")}
                      onMouseLeave={() => setHoverZone(null)}
                    />
                    {/* Rear Wing */}
                    <rect
                      x="466"
                      y="36"
                      width="42"
                      height="98"
                      rx="5"
                      className="cursor-pointer transition-opacity"
                      fill={hoverZone === "rear" ? s.teamAccent : "#334155"}
                      onMouseEnter={() => setHoverZone("rear")}
                      onMouseLeave={() => setHoverZone(null)}
                    />
                    <text x="61" y="88" textAnchor="middle" fill="#fff" fontSize="9" fontWeight="700">FW</text>
                    <text x="234" y="88" textAnchor="middle" fill="#fff" fontSize="8.5" fontWeight="700">CHASSIS / FLOOR</text>
                    <text x="342" y="88" textAnchor="middle" fill="#fff" fontSize="9" fontWeight="700">PU / ERS</text>
                    <text x="487" y="88" textAnchor="middle" fill="#fff" fontSize="9" fontWeight="700">RW</text>
                  </svg>
                </div>

                {/* Live Stat Bars with hover preview */}
                <div className="flex flex-col justify-between rounded-lg border border-white/12 bg-[#11151e] p-4">
                  <div className="mb-2 text-[10px] font-extrabold uppercase tracking-widest text-slate-400">
                    Car Performance Preview
                  </div>
                  <StatBarPanel
                    items={[
                      { key: "aero", label: "Aerodynamics", value: s.carStats.aero, previewDelta: hoveredSpec?.statKey === "aero" ? hoveredSpec.delta : 0 },
                      { key: "power", label: "Power Unit", value: s.carStats.power, previewDelta: hoveredSpec?.statKey === "power" ? hoveredSpec.delta : 0 },
                      { key: "chassis", label: "Chassis", value: s.carStats.chassis, previewDelta: hoveredSpec?.statKey === "chassis" ? hoveredSpec.delta : 0 },
                      { key: "reliability", label: "Reliability", value: s.carStats.reliability, previewDelta: hoveredSpec?.statKey === "reliability" ? hoveredSpec.delta : 0 },
                      { key: "pit", label: "Pit Operations", value: s.carStats.pit, previewDelta: hoveredSpec?.statKey === "pit" ? hoveredSpec.delta : 0 },
                    ]}
                  />
                  <div className="mt-3 border-t border-white/10 pt-2 text-[11px] text-slate-400">
                    {hoveredSpec
                      ? `${hoveredSpec.label}: ${hoveredSpec.focus} (+${hoveredSpec.delta} ${hoveredSpec.statKey.toUpperCase()})`
                      : "Hover any R&D card below to preview upgrade gains."}
                  </div>
                </div>
              </div>

              {/* 4x2 R&D Grid */}
              <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
                {RD_PARTS.map((part) => {
                  const lvl = s.upgrades[part.key] ?? 0;
                  const maxed = lvl >= 4;
                  const cost = +(part.cost * (1 + lvl * 0.45)).toFixed(1);
                  const rushCost = +(cost * 1.45).toFixed(1);
                  const highlight = hoverZone === part.zone || hoveredPart === part.key;
                  return (
                    <div
                      key={part.key}
                      onMouseEnter={() => setHoveredPart(part.key)}
                      onMouseLeave={() => setHoveredPart(null)}
                      style={highlight ? { borderColor: s.teamAccent } : undefined}
                      className="flex flex-col justify-between rounded-lg border border-white/12 bg-[#11151e] p-3 transition-colors"
                    >
                      <div>
                        <div className="flex items-center justify-between gap-2">
                          <strong className="text-xs uppercase tracking-wider text-white">
                            {part.label}
                          </strong>
                          <span className="font-mono text-[10px] font-bold text-slate-300 tabular-nums">
                            LV {lvl}/4
                          </span>
                        </div>
                        <p className="mt-1 text-[11px] text-slate-400">{part.focus}</p>
                        <div className="mt-2 grid grid-cols-4 gap-1">
                          {[0, 1, 2, 3].map((i) => (
                            <div
                              key={i}
                              className="h-1.5 rounded-full"
                              style={{ backgroundColor: i < lvl ? s.teamAccent : "rgba(255,255,255,0.1)" }}
                            />
                          ))}
                        </div>
                      </div>
                      <div className="mt-3 flex gap-1.5">
                        <button
                          type="button"
                          disabled={maxed || s.budget < cost}
                          onClick={(e) => {
                            e.currentTarget.blur();
                            actions.buyUpgrade(part.key, false);
                          }}
                          className="flex-1 cursor-pointer rounded border border-white/15 bg-white/5 px-2 py-1 text-[10px] font-bold text-slate-100 hover:bg-white/12 disabled:cursor-not-allowed disabled:opacity-40"
                        >
                          {maxed ? "MAX" : `STD $${cost}M`}
                        </button>
                        <button
                          type="button"
                          disabled={maxed || s.budget < rushCost}
                          onClick={(e) => {
                            e.currentTarget.blur();
                            actions.buyUpgrade(part.key, true);
                          }}
                          className="flex-1 cursor-pointer rounded border border-amber-400/40 bg-amber-500/15 px-2 py-1 text-[10px] font-bold text-amber-200 hover:bg-amber-500/25 disabled:cursor-not-allowed disabled:opacity-40"
                        >
                          {maxed ? "—" : `RUSH $${rushCost}M`}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Power Unit Supplier */}
              <div className="rounded-lg border border-white/12 bg-[#11151e] p-4">
                <div className="mb-2 flex items-center gap-2 text-[10px] font-extrabold uppercase tracking-widest text-slate-400">
                  <Cpu className="h-3.5 w-3.5" />
                  Power Unit Supplier
                </div>
                <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
                  {SUPPLIERS.map((sup) => {
                    const active = s.engineSupplier === sup.id;
                    return (
                      <button
                        key={sup.id}
                        type="button"
                        onClick={(e) => {
                          e.currentTarget.blur();
                          actions.selectEngine(sup.id);
                        }}
                        style={active ? { borderColor: s.teamAccent } : undefined}
                        className={`cursor-pointer rounded-md border p-2.5 text-left transition-colors ${
                          active ? "bg-white/10" : "border-white/10 bg-[#0b0e14] hover:bg-white/5"
                        }`}
                      >
                        <div className="text-xs font-extrabold tracking-wider text-white">{sup.label}</div>
                        <div className="mt-0.5 text-[10.5px] text-slate-400">{sup.desc}</div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Per-Driver 6+1 Component PU & Gearbox Pool */}
              <div id="career-pu-pool" className="rounded-lg border border-white/12 bg-[#11151e] p-4">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-[10px] font-extrabold uppercase tracking-widest text-slate-400">
                      Per-Driver PU &amp; Gearbox Allocation
                    </div>
                    <div className="font-mono text-xs text-slate-300 tabular-nums">
                      Next race grid penalty: <strong className={puPenalty(t, t.car) > 0 ? "text-red-400" : "text-emerald-400"}>{puPenalty(t, t.car)}s</strong>
                    </div>
                  </div>
                  <SegmentedControl
                    className="w-56"
                    options={[
                      { value: "0", label: "CAR 1 (YOU)" },
                      { value: "1", label: "CAR 2 (MATE)" },
                    ]}
                    value={String(t.car) as "0" | "1"}
                    onChange={(v) => actions.selectPuCar(v === "1" ? 1 : 0)}
                  />
                </div>
                <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
                  {PARTS.map(([name, max, what], i) => {
                    const p = t.pu[t.car][i];
                    const wear = p.wear[p.fit] ?? 0;
                    return (
                      <div key={name} className="rounded-md border border-white/10 bg-[#0b0e14] p-2.5">
                        <div className="flex items-center justify-between">
                          <strong className="text-xs text-white">{name}</strong>
                          <span className="font-mono text-[10px] text-slate-400 tabular-nums">
                            {p.wear.length}/{max} used
                          </span>
                        </div>
                        <p className="mt-0.5 text-[10px] text-slate-400">{what}</p>
                        <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/10">
                          <div
                            className="h-full rounded-full"
                            style={{
                              width: `${100 - wear}%`,
                              backgroundColor: wear > 80 ? "#ef4444" : wear > 55 ? "#f59e0b" : "#22c55e",
                            }}
                          />
                        </div>
                        <div className="mt-2 flex flex-wrap gap-1">
                          {p.wear.map((w, n) => (
                            <button
                              key={n}
                              type="button"
                              disabled={n === p.fit}
                              onClick={(e) => {
                                e.currentTarget.blur();
                                actions.fitPuUnit(i, n);
                              }}
                              className="cursor-pointer rounded border border-white/15 bg-white/5 px-1.5 py-0.5 font-mono text-[9.5px] text-slate-200 disabled:border-emerald-400/50 disabled:bg-emerald-500/15 disabled:text-emerald-200"
                            >
                              #{n + 1}:{w}%
                            </button>
                          ))}
                          <button
                            type="button"
                            onClick={(e) => {
                              e.currentTarget.blur();
                              actions.addPuUnit(i);
                            }}
                            className="cursor-pointer rounded border border-sky-400/40 bg-sky-500/15 px-1.5 py-0.5 text-[9.5px] font-bold text-sky-200 hover:bg-sky-500/25"
                          >
                            {p.wear.length >= max ? "+10s" : "+New"}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </>
          )}

          {s.activeTab === "drivers" && <DriversView actions={actions} />}

          {s.activeTab === "teams" && <TeamsView actions={actions} />}

          {s.activeTab === "season" && (
            <>
              <div className="grid gap-3 lg:grid-cols-[1.4fr_1fr]">
                <div className="rounded-lg border border-white/12 bg-[#11151e] p-4">
                  <div className="mb-3 flex items-center justify-between gap-2">
                    <span className="text-[10px] font-extrabold uppercase tracking-widest text-slate-400">
                      Championship Standings
                    </span>
                    <SegmentedControl
                      className="w-52"
                      options={[
                        { value: "drivers", label: "DRIVERS" },
                        { value: "constructors", label: "CONSTRUCTORS" },
                      ]}
                      value={standingsView}
                      onChange={setStandingsView}
                    />
                  </div>
                  <div className="max-h-72 overflow-y-auto">
                    <table className="w-full border-collapse text-left text-xs tabular-nums">
                      <thead>
                        <tr className="border-b border-white/10 text-[10px] uppercase tracking-wider text-slate-400">
                          <th className="py-1.5 pr-2">POS</th>
                          <th className="py-1.5 pr-2">{standingsView === "drivers" ? "DRIVER" : "TEAM"}</th>
                          {standingsView === "drivers" && <th className="py-1.5 pr-2">TEAM</th>}
                          <th className="py-1.5 text-right">PTS</th>
                        </tr>
                      </thead>
                      <tbody>
                        {standingsView === "drivers"
                          ? s.driverStandings.map((r) => (
                              <tr
                                key={`${r.pos}-${r.name}`}
                                className={`border-b border-white/5 ${r.isPlayer ? "bg-white/10 font-extrabold text-white" : "text-slate-300"}`}
                              >
                                <td className="py-1.5 pr-2 font-mono">{r.pos}</td>
                                <td className="py-1.5 pr-2">
                                  <span className="mr-2 inline-block h-2.5 w-1 rounded-full" style={{ backgroundColor: r.color }} />
                                  {r.name}
                                </td>
                                <td className="py-1.5 pr-2 text-slate-400">{r.team}</td>
                                <td className="py-1.5 text-right font-mono">{r.pts}</td>
                              </tr>
                            ))
                          : s.constructorStandings.map((r) => (
                              <tr
                                key={`${r.pos}-${r.team}`}
                                className={`border-b border-white/5 ${r.isPlayer ? "bg-white/10 font-extrabold text-white" : "text-slate-300"}`}
                              >
                                <td className="py-1.5 pr-2 font-mono">{r.pos}</td>
                                <td className="py-1.5 pr-2">
                                  <span className="mr-2 inline-block h-2.5 w-1 rounded-full" style={{ backgroundColor: r.color }} />
                                  {r.team}
                                </td>
                                <td className="py-1.5 text-right font-mono">{r.pts}</td>
                              </tr>
                            ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                <div className="flex flex-col gap-3">
                  <div className="rounded-lg border border-white/12 bg-[#11151e] p-4">
                    <div className="mb-2 flex items-center gap-2 text-[10px] font-extrabold uppercase tracking-widest text-slate-400">
                      <Shield className="h-3.5 w-3.5" />
                      Board Confidence
                    </div>
                    <StatBarPanel
                      compact
                      items={[
                        {
                          key: "board",
                          label: "Approval",
                          value: s.boardConfidence,
                          unit: "%",
                          color: s.boardConfidence >= 65 ? "#22c55e" : s.boardConfidence >= 40 ? "#f59e0b" : "#ef4444",
                        },
                      ]}
                    />
                  </div>
                  <div className="rounded-lg border border-white/12 bg-[#11151e] p-4">
                    <div className="mb-1.5 flex items-center gap-2 text-[10px] font-extrabold uppercase tracking-widest text-slate-400">
                      <Flag className="h-3.5 w-3.5" />
                      Regulation Changes
                    </div>
                    <p className="m-0 text-xs leading-relaxed text-slate-300">{s.regulationNote}</p>
                  </div>
                </div>
              </div>

              <div className="rounded-lg border border-white/12 bg-[#11151e] p-4">
                <div className="mb-2 flex items-center gap-2 text-[10px] font-extrabold uppercase tracking-widest text-slate-400">
                  <Calendar className="h-3.5 w-3.5" />
                  Season Calendar
                </div>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
                  {s.calendar
                    .filter((c) => c.active)
                    .map((c) => (
                      <div
                        key={c.id}
                        style={c.status === "next" ? { borderColor: s.teamAccent } : undefined}
                        className={`rounded-md border p-2.5 text-xs ${
                          c.status === "done"
                            ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-100"
                            : c.status === "next"
                              ? "bg-white/10 text-white"
                              : "border-white/10 bg-[#0b0e14] text-slate-300"
                        }`}
                      >
                        <div className="flex items-center justify-between text-[10px] font-extrabold uppercase tracking-wider">
                          <span>R{c.roundNum}</span>
                          {c.isSprint && (
                            <span className="rounded bg-amber-500/20 px-1 text-[8.5px] text-amber-300">
                              SPRINT
                            </span>
                          )}
                        </div>
                        <div className="mt-1 font-bold leading-tight">{c.name}</div>
                        <div className="text-[10px] text-slate-400">{c.country}</div>
                      </div>
                    ))}
                </div>
              </div>
            </>
          )}
        </div>
      </main>

      {/* Sticky Bottom Action Bar */}
      <footer className="sticky bottom-0 z-10 border-t border-white/10 bg-[#0b0e14]/95 px-4 py-3 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3">
          <button
            type="button"
            onClick={(e) => {
              e.currentTarget.blur();
              actions.returnToMainMenu();
            }}
            className="cursor-pointer rounded-md border border-white/15 bg-white/5 px-4 py-2 text-xs font-extrabold uppercase tracking-[0.08em] text-slate-200 transition-colors hover:bg-white/12 hover:text-white"
          >
            Main Menu (M)
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.currentTarget.blur();
              actions.startCareerRound();
            }}
            style={{ backgroundColor: s.teamAccent }}
            className="cursor-pointer rounded-md px-5 py-2.5 text-xs font-extrabold uppercase tracking-[0.1em] text-white shadow-lg transition-opacity hover:opacity-90"
          >
            Start Round {s.round} Weekend (Enter)
          </button>
        </div>
      </footer>

      {/* Season Settings Modal */}
      <TelemetryModal
        open={s.settingsOpen}
        title="Season Settings"
        subtitle="Adjust career format, FIA rules, and active race calendar."
        onClose={() => s.setSettingsOpen(false)}
      >
        <div className="flex flex-col gap-4">
          <div>
            <div className="mb-1.5 text-[10px] font-extrabold uppercase tracking-widest text-slate-400">
              Career Format
            </div>
            <SegmentedControl
              options={[
                { value: "team_career", label: "TEAM + DRIVER" },
                { value: "driver_only", label: "PURE DRIVER" },
                { value: "mario_kart", label: "ARCADE" },
              ]}
              value={s.gameMode as "team_career" | "driver_only" | "mario_kart"}
              onChange={(m) => actions.setCareerType(m)}
            />
          </div>

          <div>
            <div className="mb-1.5 text-[10px] font-extrabold uppercase tracking-widest text-slate-400">
              Vehicle Damage Mode
            </div>
            <SegmentedControl
              options={[
                { value: "off", label: "OFF" },
                { value: "medium", label: "MEDIUM" },
                { value: "realistic", label: "REALISTIC" },
              ]}
              value={damageModeUi}
              onChange={(m: DamageMode) => {
                setDamageModeUi(m);
                actions.setDamageMode(m);
              }}
            />
          </div>

          <div>
            <div className="mb-1.5 text-[10px] font-extrabold uppercase tracking-widest text-slate-400">
              FIA Race Rules
            </div>
            <div className="flex flex-wrap gap-2">
              {(
                [
                  ["mandatoryPit", "Mandatory Pit"],
                  ["safetyCar", "Safety Car / Red Flag"],
                  ["flagsEnabled", "FIA Flags & Penalties"],
                ] as const
              ).map(([key, label]) => {
                const on = s.rules[key];
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={(e) => {
                      e.currentTarget.blur();
                      actions.toggleRule(key);
                    }}
                    className={`cursor-pointer rounded-md border px-3 py-1.5 text-xs font-bold ${
                      on
                        ? "border-emerald-400/50 bg-emerald-500/15 text-emerald-200"
                        : "border-white/15 bg-white/5 text-slate-400"
                    }`}
                  >
                    {label}: {on ? "ON" : "OFF"}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <span className="text-[10px] font-extrabold uppercase tracking-widest text-slate-400">
                Calendar Tracks ({s.calendar.filter((c) => c.active).length} / {s.calendar.length})
              </span>
              <div className="flex flex-wrap gap-1.5">
                {[4, 6, 8, 11].map((n) => (
                  <button
                    key={n}
                    type="button"
                    onClick={(e) => {
                      e.currentTarget.blur();
                      actions.setCalendarPreset(n);
                    }}
                    className="cursor-pointer rounded border border-white/15 bg-white/5 px-2.5 py-1 text-[10.5px] font-bold text-slate-200 hover:bg-white/15"
                  >
                    {n === 11 ? "All 11" : `${n} Tracks`}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={(e) => {
                    e.currentTarget.blur();
                    actions.toggleRacingSeries();
                  }}
                  className="cursor-pointer rounded border border-sky-400/40 bg-sky-500/15 px-2.5 py-1 text-[10.5px] font-bold text-sky-200"
                >
                  {s.racingSeriesEnabled ? "Series Mode: ON" : "Single Race"}
                </button>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
              {s.calendar.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={(e) => {
                    e.currentTarget.blur();
                    actions.toggleCalendarTrack(c.id);
                  }}
                  className={`cursor-pointer rounded-md border px-2.5 py-1.5 text-left text-xs ${
                    c.active
                      ? "border-emerald-400/40 bg-emerald-500/10 text-white"
                      : "border-white/10 bg-[#11151e] text-slate-500"
                  }`}
                >
                  <div className="flex justify-between text-[9.5px] font-bold">
                    <span>{c.active ? `R${c.roundNum}` : "OFF"}</span>
                    {c.active && c.isSprint && <span className="text-amber-300">SPRINT</span>}
                  </div>
                  <div className="truncate font-semibold">{c.name}</div>
                </button>
              ))}
            </div>
          </div>
        </div>
      </TelemetryModal>
    </div>
  );
};
