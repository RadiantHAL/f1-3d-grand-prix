import React, { useCallback, useEffect, useRef, useState } from "react";
import { Pause, Maximize2, Minimize2, Camera, Sliders, Radio, Zap } from "lucide-react";
import { useTelemetryStore, type ErsDeployLevel } from "../../store/useTelemetryStore";
import { RULEBOOKS } from "../../game/RulebookConfig";
import type { GameUiActions } from "../gameBridge";

interface MobileTouchHudProps {
  actions: GameUiActions;
}

/**
 * Dedicated ergonomic Multi-Touch Racing Controls HUD using PointerEvents (pointerId tracking)
 * so steering (left thumb), Gas/Brake (right thumb), Boost/DRS, Camera, MFD, and Radio all work
 * simultaneously with zero finger conflicts.
 */
export const MobileTouchHud: React.FC<MobileTouchHudProps> = ({ actions }) => {
  const active = useTelemetryStore((s) => s.active);
  const pauseOpen = useTelemetryStore((s) => s.pauseState.open);
  const finishOpen = useTelemetryStore((s) => s.finishState.open);
  const isTouchDevice = useTelemetryStore((s) => s.isTouchDevice);
  const touchMode = useTelemetryStore((s) => s.touchControlsMode);
  const steerMode = useTelemetryStore((s) => s.touchSteerMode);
  const tiltSensitivity = useTelemetryStore((s) => s.tiltSensitivity);
  const touchMfdOpen = useTelemetryStore((s) => s.touchMfdOpen);
  const setTouchMfdOpen = useTelemetryStore((s) => s.setTouchMfdOpen);
  const setTouchSteerMode = useTelemetryStore((s) => s.setTouchSteerMode);
  const accent = useTelemetryStore((s) => s.teamAccent);
  const drsAvailable = useTelemetryStore((s) => s.drsAvailable);
  const drsActive = useTelemetryStore((s) => s.drsActive);
  const inSlipstream = useTelemetryStore((s) => s.inSlipstream);
  const fuelPct = useTelemetryStore((s) => s.fuelPct);
  const tyreWear = useTelemetryStore((s) => s.tyreWear);
  const boostLabel = useTelemetryStore((s) => s.boostLabel);
  const ersPct = useTelemetryStore((s) => s.ersPct);
  const ersLevel = useTelemetryStore((s) => s.ersLevel);
  const f1RegYear = useTelemetryStore((s) => s.f1RegYear);
  const vehicleClass = useTelemetryStore((s) => s.vehicleClass);
  const rulebookId = useTelemetryStore((s) => s.rulebookId);
  const fcyLimiterActive = useTelemetryStore((s) => s.fcyLimiterActive);
  const virtualEnergyPct = useTelemetryStore((s) => s.virtualEnergyPct);
  const paceNoteText = useTelemetryStore((s) => s.paceNoteText);
  const rbHud = RULEBOOKS[rulebookId].hud;
  const radioMenuOpen = useTelemetryStore((s) => s.radioMenuOpen);
  const pttActive = useTelemetryStore((s) => s.pttActive);

  const [leftHeld, setLeftHeld] = useState(false);
  const [rightHeld, setRightHeld] = useState(false);
  const [gasHeld, setGasHeld] = useState(false);
  const [brakeHeld, setBrakeHeld] = useState(false);
  const [ersHeld, setErsHeld] = useState(false);
  const [drsHeld, setDrsHeld] = useState(false);
  const [sliderVal, setSliderVal] = useState(0);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [keyboardUsed, setKeyboardUsed] = useState(false);

  const leftPtr = useRef<number | null>(null);
  const rightPtr = useRef<number | null>(null);
  const gasPtr = useRef<number | null>(null);
  const brakePtr = useRef<number | null>(null);
  const ersPtr = useRef<number | null>(null);
  const drsPtr = useRef<number | null>(null);
  const ersHoldTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const ersDidHold = useRef(false);
  const sliderPtr = useRef<number | null>(null);
  const sliderRef = useRef<HTMLDivElement | null>(null);
  const radioHoldTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const radioDidHold = useRef(false);

  const enabled =
    active &&
    !pauseOpen &&
    !finishOpen &&
    (touchMode === "on" || (touchMode === "auto" && isTouchDevice && !keyboardUsed));

  // Auto-hide touch overlay on tablets when a Bluetooth keyboard is used in AUTO mode; re-show on touch
  useEffect(() => {
    if (touchMode !== "auto" || !isTouchDevice) {
      setKeyboardUsed(false);
      return;
    }
    const onKey = (e: KeyboardEvent) => {
      if (["KeyW", "KeyA", "KeyS", "KeyD", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(e.code)) {
        setKeyboardUsed(true);
      }
    };
    const onPtr = (e: PointerEvent) => {
      if (e.pointerType === "touch") setKeyboardUsed(false);
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("pointerdown", onPtr);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("pointerdown", onPtr);
    };
  }, [touchMode, isTouchDevice]);

  useEffect(() => {
    const onFs = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange", onFs);
    return () => document.removeEventListener("fullscreenchange", onFs);
  }, []);

  useEffect(() => {
    document.body.classList.toggle("touch-controls-active", Boolean(enabled));
    document.body.classList.toggle("touch-mfd-open", Boolean(enabled && touchMfdOpen));
    return () => {
      document.body.classList.remove("touch-controls-active");
      document.body.classList.remove("touch-mfd-open");
    };
  }, [enabled, touchMfdOpen]);

  // Clear stuck virtual keys when disabled / paused
  useEffect(() => {
    if (!enabled) {
      actions.setVirtualInput("KeyA", false);
      actions.setVirtualInput("KeyD", false);
      actions.setVirtualInput("KeyW", false);
      actions.setVirtualInput("KeyS", false);
      actions.setVirtualInput("Space", false);
      actions.setAnalogSteer(null);
      setLeftHeld(false);
      setRightHeld(false);
      setGasHeld(false);
      setBrakeHeld(false);
      setErsHeld(false);
      setDrsHeld(false);
      if (ersHoldTimer.current) {
        clearTimeout(ersHoldTimer.current);
        ersHoldTimer.current = null;
      }
      setSliderVal(0);
    }
  }, [enabled, actions]);

  // Optional Tilt (Gyroscope) steering with graceful fallback to BUTTONS if denied/unsupported
  useEffect(() => {
    if (!enabled || steerMode !== "tilt") return;
    let mounted = true;
    const onOrient = (e: DeviceOrientationEvent) => {
      if (!mounted) return;
      // Landscape phones tilt via beta; portrait via gamma
      const landscape = window.innerWidth >= window.innerHeight;
      const rawAngle = landscape ? (e.beta ?? 0) : (e.gamma ?? 0);
      const val = Math.max(-1, Math.min(1, (rawAngle / 28) * tiltSensitivity));
      const deadzone = Math.abs(val) < 0.05 ? 0 : val;
      actions.setAnalogSteer(deadzone);
    };

    const init = async () => {
      const devO = DeviceOrientationEvent as unknown as {
        requestPermission?: () => Promise<"granted" | "denied">;
      };
      if (typeof devO !== "undefined" && typeof devO.requestPermission === "function") {
        try {
          const res = await devO.requestPermission();
          if (res !== "granted") {
            setTouchSteerMode("buttons");
            return;
          }
        } catch {
          setTouchSteerMode("buttons");
          return;
        }
      }
      window.addEventListener("deviceorientation", onOrient);
    };
    void init();
    return () => {
      mounted = false;
      window.removeEventListener("deviceorientation", onOrient);
      actions.setAnalogSteer(null);
    };
  }, [enabled, steerMode, tiltSensitivity, actions, setTouchSteerMode]);

  const bindHold = useCallback(
    (
      keyCode: string,
      ptrRef: React.MutableRefObject<number | null>,
      setFlag: (b: boolean) => void
    ) => ({
      onPointerDown: (e: React.PointerEvent<HTMLButtonElement>) => {
        e.preventDefault();
        e.stopPropagation();
        e.currentTarget.setPointerCapture?.(e.pointerId);
        ptrRef.current = e.pointerId;
        setFlag(true);
        actions.setVirtualInput(keyCode, true);
      },
      onPointerUp: (e: React.PointerEvent<HTMLButtonElement>) => {
        if (ptrRef.current !== null && e.pointerId !== ptrRef.current) return;
        ptrRef.current = null;
        setFlag(false);
        actions.setVirtualInput(keyCode, false);
      },
      onPointerCancel: (e: React.PointerEvent<HTMLButtonElement>) => {
        if (ptrRef.current !== null && e.pointerId !== ptrRef.current) return;
        ptrRef.current = null;
        setFlag(false);
        actions.setVirtualInput(keyCode, false);
      },
    }),
    [actions]
  );

  const updateSlider = (clientX: number) => {
    const el = sliderRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const norm = ((clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
    const clamped = Math.max(-1, Math.min(1, norm));
    setSliderVal(clamped);
    actions.setAnalogSteer(clamped);
  };

  const onRadioDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.preventDefault();
    e.stopPropagation();
    radioDidHold.current = false;
    e.currentTarget.setPointerCapture?.(e.pointerId);
    radioHoldTimer.current = setTimeout(() => {
      radioDidHold.current = true;
      actions.startVoiceRadio();
    }, 260);
  };

  const onRadioUp = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.preventDefault();
    e.stopPropagation();
    if (radioHoldTimer.current) {
      clearTimeout(radioHoldTimer.current);
      radioHoldTimer.current = null;
    }
    if (radioDidHold.current) {
      actions.stopVoiceRadio();
      radioDidHold.current = false;
    } else {
      const opening = !radioMenuOpen;
      actions.toggleRadioMenu();
      setTouchMfdOpen(opening);
    }
  };

  if (!enabled) return null;

  return (
    <div className="touch-hud-root pointer-events-none fixed inset-0 z-40">
      {/* ── TOP-RIGHT COMPACT UTILITY PILLS: MFD | FULLSCREEN | PAUSE (||) ── */}
      <div
        className="pointer-events-auto fixed flex items-center gap-1.5"
        style={{
          top: "max(8px, env(safe-area-inset-top))",
          right: "max(10px, env(safe-area-inset-right))",
        }}
      >
        <button
          type="button"
          aria-label="Toggle MFD"
          onPointerDown={(e) => {
            e.preventDefault();
            e.stopPropagation();
            setTouchMfdOpen(!touchMfdOpen);
          }}
          style={touchMfdOpen ? { borderColor: accent, backgroundColor: "rgba(225,6,0,0.22)" } : undefined}
          className="touch-panel flex h-11 min-w-[48px] cursor-pointer items-center justify-center gap-1 rounded-md border border-white/18 bg-[#0b0e14]/88 px-2.5 text-[10px] font-black uppercase tracking-wider text-white"
        >
          <Sliders className="h-3.5 w-3.5" />
          <span>MFD</span>
        </button>

        <button
          type="button"
          aria-label="Toggle Fullscreen"
          onPointerDown={(e) => {
            e.preventDefault();
            e.stopPropagation();
            actions.toggleFullscreen();
          }}
          className="touch-panel flex h-11 w-11 cursor-pointer items-center justify-center rounded-md border border-white/18 bg-[#0b0e14]/88 text-white"
        >
          {isFullscreen ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
        </button>

        <button
          type="button"
          aria-label="Pause"
          onPointerDown={(e) => {
            e.preventDefault();
            e.stopPropagation();
            actions.togglePause();
          }}
          className="touch-panel flex h-11 w-11 cursor-pointer items-center justify-center rounded-md border border-white/25 bg-[#0b0e14]/92 text-white"
        >
          <Pause className="h-4 w-4" />
        </button>
      </div>

      {/* ── LEFT THUMB: STEERING (BUTTONS | SLIDER | TILT) ── */}
      <div
        className="pointer-events-auto fixed flex items-end gap-2.5"
        style={{
          left: "max(12px, env(safe-area-inset-left))",
          bottom: "max(14px, env(safe-area-inset-bottom))",
        }}
      >
        {steerMode === "buttons" && (
          <>
            <button
              type="button"
              aria-label="Steer Left"
              {...bindHold("KeyA", leftPtr, setLeftHeld)}
              className={`touch-panel touch-steer-pad flex h-[74px] w-[74px] cursor-pointer items-center justify-center rounded-xl border text-2xl font-black transition-colors ${
                leftHeld
                  ? "border-white bg-white/28 text-white"
                  : "border-white/20 bg-[#0b0e14]/78 text-slate-100"
              }`}
            >
              &#9664;
            </button>
            <button
              type="button"
              aria-label="Steer Right"
              {...bindHold("KeyD", rightPtr, setRightHeld)}
              className={`touch-panel touch-steer-pad flex h-[74px] w-[74px] cursor-pointer items-center justify-center rounded-xl border text-2xl font-black transition-colors ${
                rightHeld
                  ? "border-white bg-white/28 text-white"
                  : "border-white/20 bg-[#0b0e14]/78 text-slate-100"
              }`}
            >
              &#9654;
            </button>
          </>
        )}

        {steerMode === "slider" && (
          <div
            ref={sliderRef}
            onPointerDown={(e) => {
              e.preventDefault();
              e.stopPropagation();
              e.currentTarget.setPointerCapture?.(e.pointerId);
              sliderPtr.current = e.pointerId;
              updateSlider(e.clientX);
            }}
            onPointerMove={(e) => {
              if (sliderPtr.current !== e.pointerId) return;
              updateSlider(e.clientX);
            }}
            onPointerUp={(e) => {
              if (sliderPtr.current !== e.pointerId) return;
              sliderPtr.current = null;
              setSliderVal(0);
              actions.setAnalogSteer(null);
            }}
            onPointerCancel={(e) => {
              if (sliderPtr.current !== e.pointerId) return;
              sliderPtr.current = null;
              setSliderVal(0);
              actions.setAnalogSteer(null);
            }}
            className="touch-panel relative flex h-14 w-44 cursor-pointer items-center justify-center rounded-xl border border-white/25 bg-[#0b0e14]/82"
            aria-label="Steering Slider"
          >
            <div className="h-1 w-32 rounded-full bg-white/18" />
            <div
              className="absolute h-10 w-10 rounded-full border-2 border-white bg-white/30"
              style={{ transform: `translateX(${sliderVal * 56}px)` }}
            />
          </div>
        )}

        {steerMode === "tilt" && (
          <button
            type="button"
            onPointerDown={(e) => {
              e.preventDefault();
              setTouchSteerMode("buttons");
            }}
            className="touch-panel flex h-12 cursor-pointer items-center gap-1.5 rounded-lg border border-sky-400/50 bg-[#0b0e14]/85 px-3 text-[10px] font-black uppercase tracking-wider text-sky-200"
          >
            <span>TILT ACTIVE</span>
            <span className="opacity-70">(TAP: BTNS)</span>
          </button>
        )}
      </div>

      {/* ── RIGHT THUMB: ACTION ARC (CAM | RAD | ERS | DRS) + GAS / BRAKE PEDALS ── */}
      <div
        className="touch-right-cluster pointer-events-auto fixed flex flex-col items-end gap-2"
        style={{
          right: "max(10px, env(safe-area-inset-right))",
          bottom: "max(12px, env(safe-area-inset-bottom))",
        }}
      >
        {/* Row 1: CAM + RADIO */}
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            aria-label="Cycle Camera"
            onPointerDown={(e) => {
              e.preventDefault();
              e.stopPropagation();
              actions.cycleCamera();
            }}
            className="touch-panel flex h-11 min-w-[50px] cursor-pointer items-center justify-center gap-1 rounded-lg border border-white/20 bg-[#0b0e14]/86 px-2 text-[9.5px] font-black uppercase text-white"
          >
            <Camera className="h-3.5 w-3.5" />
            <span>CAM</span>
          </button>

          <button
            type="button"
            aria-label="Team Radio"
            onPointerDown={onRadioDown}
            onPointerUp={onRadioUp}
            onPointerCancel={onRadioUp}
            style={
              pttActive
                ? { borderColor: "#ef4444", backgroundColor: "rgba(239,68,68,0.35)" }
                : radioMenuOpen
                  ? { borderColor: accent, backgroundColor: "rgba(225,6,0,0.22)" }
                  : undefined
            }
            className="touch-panel flex h-11 min-w-[54px] cursor-pointer items-center justify-center gap-1 rounded-lg border border-white/20 bg-[#0b0e14]/86 px-2 text-[9.5px] font-black uppercase text-white"
          >
            <Radio className="h-3.5 w-3.5" />
            <span>{pttActive ? "LIVE" : "RAD"}</span>
          </button>
        </div>

        {/* Row 2: Rulebook-specific controls (DRS/ERS strictly F1 only) */}
        {rulebookId === "NASCAR" ? (
          <div className="flex items-center gap-1.5">
            <div
              data-touch-nascar-draft="1"
              className={`touch-panel flex h-12 min-w-[104px] flex-col items-center justify-center rounded-lg border px-2 text-center ${
                inSlipstream
                  ? "border-cyan-300 bg-cyan-500/35 text-cyan-100"
                  : "border-white/18 bg-[#0b0e14]/88 text-slate-300"
              }`}
            >
              <span className="text-[9.5px] font-black uppercase leading-none">
                {inSlipstream ? "TOW ACTIVE" : "DRAFT / TOW"}
              </span>
              <span className="mt-0.5 font-mono text-[8.5px] font-bold leading-none text-amber-300">
                5-SPD V8
              </span>
            </div>
            <div className="touch-panel flex h-12 min-w-[74px] flex-col items-center justify-center rounded-lg border border-white/18 bg-[#0b0e14]/88 px-2 font-mono text-[9px] font-bold text-slate-200">
              <span>F {Math.round(fuelPct)}%</span>
              <span>T {Math.round(tyreWear)}%</span>
            </div>
          </div>
        ) : !rbHud.showDrs && !rbHud.showErs ? (
          <div className="flex items-center gap-1.5">
            <div
              data-touch-rulebook-pill={rulebookId}
              className={`touch-panel flex h-12 min-w-[108px] flex-col items-center justify-center rounded-lg border px-2 text-center ${
                fcyLimiterActive
                  ? "border-amber-300 bg-amber-500/35 text-amber-100"
                  : "border-white/18 bg-[#0b0e14]/88 text-slate-200"
              }`}
            >
              <span className="text-[9px] font-black uppercase leading-none">
                {rulebookId === "RALLY"
                  ? "STAGE MODE"
                  : fcyLimiterActive
                    ? "FCY 80 KM/H"
                    : rulebookId === "ENDURANCE"
                      ? `ENERGY ${Math.round(virtualEnergyPct)}%`
                      : "ABS • TC"}
              </span>
              <span className="mt-0.5 truncate max-w-[120px] font-mono text-[8px] font-bold leading-none text-sky-300">
                {rulebookId === "RALLY"
                  ? paceNoteText || "CO-DRIVER READY"
                  : `F ${Math.round(fuelPct)}% · T ${Math.round(tyreWear)}%`}
              </span>
            </div>
          </div>
        ) : (
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            data-touch-ers="1"
            aria-label="ERS Mode or Hold Boost"
            onPointerDown={(e) => {
              e.preventDefault();
              e.stopPropagation();
              e.currentTarget.setPointerCapture?.(e.pointerId);
              ersPtr.current = e.pointerId;
              ersDidHold.current = false;
              setErsHeld(true);
              ersHoldTimer.current = setTimeout(() => {
                ersDidHold.current = true;
                actions.setVirtualInput("Space", true);
              }, 220);
            }}
            onPointerUp={(e) => {
              if (ersPtr.current !== null && e.pointerId !== ersPtr.current) return;
              ersPtr.current = null;
              setErsHeld(false);
              if (ersHoldTimer.current) {
                clearTimeout(ersHoldTimer.current);
                ersHoldTimer.current = null;
              }
              if (ersDidHold.current) {
                actions.setVirtualInput("Space", false);
                ersDidHold.current = false;
              } else {
                const nextLvl = ((ersLevel % 3) + 1) as ErsDeployLevel;
                actions.setErsLevel(nextLvl);
              }
            }}
            onPointerCancel={(e) => {
              if (ersPtr.current !== null && e.pointerId !== ersPtr.current) return;
              ersPtr.current = null;
              setErsHeld(false);
              if (ersHoldTimer.current) {
                clearTimeout(ersHoldTimer.current);
                ersHoldTimer.current = null;
              }
              if (ersDidHold.current) {
                actions.setVirtualInput("Space", false);
                ersDidHold.current = false;
              }
            }}
            className={`touch-panel relative flex h-12 min-w-[78px] cursor-pointer flex-col items-center justify-center overflow-hidden rounded-lg border px-2 text-white transition-colors ${
              ersHeld
                ? "border-cyan-300 bg-cyan-500/35"
                : ersPct < 10
                  ? "animate-pulse border-amber-400/70 bg-amber-950/60"
                  : ersLevel === 3
                    ? "border-amber-300/75 bg-[#0b0e14]/88"
                    : "border-sky-400/55 bg-[#0b0e14]/88"
            }`}
          >
            {/* Live vertical battery % fill */}
            <span
              className="pointer-events-none absolute inset-x-0 bottom-0 transition-[height] duration-150"
              style={{
                height: `${Math.max(0, Math.min(100, ersPct))}%`,
                backgroundColor:
                  ersHeld
                    ? "rgba(34, 211, 238, 0.42)"
                    : ersPct < 10
                      ? "rgba(245, 158, 11, 0.35)"
                      : ersLevel === 3
                        ? "rgba(250, 204, 21, 0.28)"
                        : "rgba(56, 189, 248, 0.24)",
              }}
            />
            <span className="relative z-10 flex items-center gap-0.5 text-[10px] font-black uppercase leading-none">
              <Zap className="h-3 w-3" />
              <span>{vehicleClass === "f1" ? "ERS" : boostLabel}</span>
            </span>
            <span className="relative z-10 mt-0.5 font-mono text-[9px] font-bold leading-none tabular-nums text-slate-100">
              {Math.round(ersPct)}% · {ersLevel === 1 ? "H" : ersLevel === 2 ? "M" : "O"}
            </span>
          </button>

          <button
            type="button"
            data-touch-drs="1"
            aria-label={vehicleClass === "f1" && f1RegYear >= 2026 ? "Active Aero DRS" : "DRS"}
            {...bindHold("Space", drsPtr, setDrsHeld)}
            className={`touch-panel flex h-12 min-w-[68px] cursor-pointer flex-col items-center justify-center rounded-lg border px-2 text-center transition-colors ${
              drsActive || drsHeld
                ? "border-emerald-300 bg-emerald-500/50 text-white"
                : drsAvailable
                  ? "border-emerald-400 bg-emerald-500/25 text-emerald-200"
                  : "border-white/18 bg-[#0b0e14]/86 text-slate-400"
            }`}
          >
            <span className="text-[10px] font-black uppercase leading-none">
              {vehicleClass === "f1" && f1RegYear >= 2026 ? "AERO" : "DRS"}
            </span>
            <span className="mt-0.5 text-[8.5px] font-extrabold uppercase leading-none">
              {drsActive ? "OPEN" : drsAvailable ? "READY" : "LOCK"}
            </span>
          </button>
        </div>
        )}

        {/* Row 3: BRK + GAS Pedals */}
        <div className="flex items-end gap-2">
          <button
            type="button"
            aria-label="Brake or Reverse"
            {...bindHold("KeyS", brakePtr, setBrakeHeld)}
            className={`touch-panel flex h-[62px] w-[62px] cursor-pointer items-center justify-center rounded-xl border text-[11px] font-black uppercase tracking-wider transition-colors ${
              brakeHeld
                ? "border-red-300 bg-red-600/55 text-white"
                : "border-red-500/55 bg-red-950/68 text-red-100"
            }`}
          >
            BRK
          </button>
          <button
            type="button"
            aria-label="Gas Throttle"
            {...bindHold("KeyW", gasPtr, setGasHeld)}
            className={`touch-panel flex h-[80px] w-[72px] cursor-pointer items-center justify-center rounded-xl border text-xs font-black uppercase tracking-wider transition-colors ${
              gasHeld
                ? "border-emerald-200 bg-emerald-500/60 text-white"
                : "border-emerald-400/65 bg-emerald-950/72 text-emerald-100"
            }`}
          >
            GAS
          </button>
        </div>
      </div>
    </div>
  );
};
