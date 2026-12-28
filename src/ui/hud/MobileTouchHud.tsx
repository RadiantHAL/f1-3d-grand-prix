import React, { useCallback, useEffect, useRef, useState } from "react";
import { Pause, Maximize2, Minimize2, Camera, Sliders, Radio, Zap } from "lucide-react";
import { useTelemetryStore } from "../../store/useTelemetryStore";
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
  const boostLabel = useTelemetryStore((s) => s.boostLabel);
  const radioMenuOpen = useTelemetryStore((s) => s.radioMenuOpen);
  const pttActive = useTelemetryStore((s) => s.pttActive);

  const [leftHeld, setLeftHeld] = useState(false);
  const [rightHeld, setRightHeld] = useState(false);
  const [gasHeld, setGasHeld] = useState(false);
  const [brakeHeld, setBrakeHeld] = useState(false);
  const [boostHeld, setBoostHeld] = useState(false);
  const [sliderVal, setSliderVal] = useState(0);
  const [isFullscreen, setIsFullscreen] = useState(false);

  const leftPtr = useRef<number | null>(null);
  const rightPtr = useRef<number | null>(null);
  const gasPtr = useRef<number | null>(null);
  const brakePtr = useRef<number | null>(null);
  const boostPtr = useRef<number | null>(null);
  const sliderPtr = useRef<number | null>(null);
  const sliderRef = useRef<HTMLDivElement | null>(null);
  const radioHoldTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const radioDidHold = useRef(false);

  const enabled = active && !pauseOpen && !finishOpen && (touchMode === "on" || (touchMode === "auto" && isTouchDevice));

  useEffect(() => {
    const onFs = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange", onFs);
    return () => document.removeEventListener("fullscreenchange", onFs);
  }, []);

  useEffect(() => {
    document.body.classList.toggle("touch-mfd-open", Boolean(enabled && touchMfdOpen));
    return () => {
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
      setBoostHeld(false);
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
              className={`touch-panel flex h-[74px] w-[74px] cursor-pointer items-center justify-center rounded-xl border text-2xl font-black transition-colors ${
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
              className={`touch-panel flex h-[74px] w-[74px] cursor-pointer items-center justify-center rounded-xl border text-2xl font-black transition-colors ${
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

      {/* ── RIGHT THUMB: ACTION ARC (CAM | RADIO | DRS/BOOST) + GAS / BRAKE PEDALS ── */}
      <div
        className="pointer-events-auto fixed flex flex-col items-end gap-2"
        style={{
          right: "max(12px, env(safe-area-inset-right))",
          bottom: "max(14px, env(safe-area-inset-bottom))",
        }}
      >
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            aria-label="Cycle Camera"
            onPointerDown={(e) => {
              e.preventDefault();
              e.stopPropagation();
              actions.cycleCamera();
            }}
            className="touch-panel flex h-11 min-w-[50px] cursor-pointer items-center justify-center gap-1 rounded-lg border border-white/20 bg-[#0b0e14]/82 px-2 text-[9.5px] font-black uppercase text-white"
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
            className="touch-panel flex h-11 min-w-[56px] cursor-pointer items-center justify-center gap-1 rounded-lg border border-white/20 bg-[#0b0e14]/82 px-2 text-[9.5px] font-black uppercase text-white"
          >
            <Radio className="h-3.5 w-3.5" />
            <span>{pttActive ? "LIVE" : "RAD"}</span>
          </button>

          <button
            type="button"
            aria-label="DRS or Boost"
            {...bindHold("Space", boostPtr, setBoostHeld)}
            style={
              boostHeld || drsActive
                ? { borderColor: "#22c55e", backgroundColor: "rgba(34,197,94,0.36)" }
                : drsAvailable
                  ? { borderColor: "#f59e0b", backgroundColor: "rgba(245,158,11,0.22)" }
                  : undefined
            }
            className="touch-panel flex h-11 min-w-[66px] cursor-pointer items-center justify-center gap-1 rounded-lg border border-white/22 bg-[#0b0e14]/82 px-2.5 text-[10px] font-black uppercase text-white"
          >
            <Zap className="h-3.5 w-3.5" />
            <span>{drsAvailable ? "DRS" : boostLabel}</span>
          </button>
        </div>

        <div className="flex items-end gap-2">
          <button
            type="button"
            aria-label="Brake or Reverse"
            {...bindHold("KeyS", brakePtr, setBrakeHeld)}
            className={`touch-panel flex h-[64px] w-[64px] cursor-pointer items-center justify-center rounded-xl border text-[11px] font-black uppercase tracking-wider transition-colors ${
              brakeHeld
                ? "border-red-300 bg-red-600/55 text-white"
                : "border-red-500/55 bg-red-950/65 text-red-100"
            }`}
          >
            BRK
          </button>
          <button
            type="button"
            aria-label="Gas Throttle"
            {...bindHold("KeyW", gasPtr, setGasHeld)}
            className={`touch-panel flex h-[84px] w-[74px] cursor-pointer items-center justify-center rounded-xl border text-xs font-black uppercase tracking-wider transition-colors ${
              gasHeld
                ? "border-emerald-200 bg-emerald-500/60 text-white"
                : "border-emerald-400/65 bg-emerald-950/70 text-emerald-100"
            }`}
          >
            GAS
          </button>
        </div>
      </div>
    </div>
  );
};
