import React, { Suspense, lazy, useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { RotateCw } from "lucide-react";
import { useTelemetryStore } from "../store/useTelemetryStore";
import { F1AiDifficultyCard } from "./menus/F1AiDifficultyCard";
import { F1BlueprintMap } from "../components/F1BlueprintMap";
import { AiDevHud } from "./hud/AiDevHud";
import type { GameUiActions } from "./gameBridge";

// Lazy-load non-menu UI panels so initial Main Menu load stays lean (< 10 MB total)
const CareerHub = lazy(() => import("./career/CareerHub").then((m) => ({ default: m.CareerHub })));
const DebriefOverlay = lazy(() => import("./hud/DebriefOverlay").then((m) => ({ default: m.DebriefOverlay })));
const MobileTouchHud = lazy(() => import("./hud/MobileTouchHud").then((m) => ({ default: m.MobileTouchHud })));
const PauseOverlay = lazy(() => import("./hud/PauseOverlay").then((m) => ({ default: m.PauseOverlay })));
const RacingHud = lazy(() => import("./hud/RacingHud").then((m) => ({ default: m.RacingHud })));

interface AppProps {
  actions: GameUiActions;
}

export const App: React.FC<AppProps> = ({ actions }) => {
  const [portals, setPortals] = useState<{
    menu: HTMLElement | null;
    ws: HTMLElement | null;
    mp: HTMLElement | null;
    trackDetail: HTMLElement | null;
  }>({ menu: null, ws: null, mp: null, trackDetail: null });
  const selectedTrackId = useTelemetryStore((s) => s.selectedTrackId);
  const activeDiscipline = useTelemetryStore((s) => s.activeDiscipline);
  const [isPortrait, setIsPortrait] = useState(
    () => typeof window !== "undefined" && window.innerHeight > window.innerWidth && window.innerWidth < 680
  );
  const isTouch = useTelemetryStore((s) => s.isTouchDevice);
  const portraitDismissed = useTelemetryStore((s) => s.portraitDismissed);
  const dismissPortrait = useTelemetryStore((s) => s.dismissPortrait);

  const showRotateOverlay = isTouch && isPortrait && !portraitDismissed;

  useEffect(() => {
    document.body.classList.toggle("portrait-rotate-lock", showRotateOverlay);
    return () => {
      document.body.classList.remove("portrait-rotate-lock");
    };
  }, [showRotateOverlay]);

  useEffect(() => {
    setPortals({
      menu: document.getElementById("react-ai-card-menu"),
      ws: document.getElementById("react-ai-card-ws"),
      mp: document.getElementById("react-ai-card-mp"),
      trackDetail: document.getElementById("react-f1-track-detail"),
    });
    const onResize = () => {
      setIsPortrait(window.innerHeight > window.innerWidth && window.innerWidth < 680);
    };
    window.addEventListener("resize", onResize);
    window.addEventListener("orientationchange", onResize);
    return () => {
      window.removeEventListener("resize", onResize);
      window.removeEventListener("orientationchange", onResize);
    };
  }, []);

  return (
    <>
      <Suspense fallback={null}>
        <CareerHub actions={actions} />
        <RacingHud actions={actions} />
        <MobileTouchHud actions={actions} />
        <PauseOverlay actions={actions} />
        <DebriefOverlay actions={actions} />
      </Suspense>
      <AiDevHud />
      {showRotateOverlay &&
        createPortal(
          <div
            className="pointer-events-auto fixed inset-0 z-[9999] flex flex-col items-center justify-center gap-4 bg-[#0b0e14] p-6 text-center text-white"
            role="dialog"
            aria-modal="true"
            aria-label="Rotate Device"
          >
            <RotateCw className="h-12 w-12 text-[#e10600]" />
            <h2 className="m-0 text-lg font-extrabold uppercase tracking-wider">
              Rotate to Landscape for Best Racing
            </h2>
            <p className="m-0 max-w-xs text-xs text-slate-300">
              Side-by-side steering and pedal touch controls fit best in landscape mode.
            </p>
            <button
              type="button"
              onClick={dismissPortrait}
              className="min-h-[44px] cursor-pointer rounded-md border border-white/25 bg-white/10 px-5 text-xs font-extrabold uppercase tracking-wider text-white"
            >
              Continue Anyway
            </button>
          </div>,
          document.body
        )}
      {portals.menu &&
        createPortal(<F1AiDifficultyCard onSelect={actions.setF1Difficulty} />, portals.menu)}
      {portals.ws &&
        createPortal(<F1AiDifficultyCard onSelect={actions.setF1Difficulty} />, portals.ws)}
      {portals.mp &&
        createPortal(
          <F1AiDifficultyCard multiplayer onSelect={actions.setF1Difficulty} />,
          portals.mp
        )}
      {portals.trackDetail && activeDiscipline === "f1" &&
        createPortal(
          <F1BlueprintMap mode="detail" trackId={selectedTrackId} />,
          portals.trackDetail
        )}
    </>
  );
};
