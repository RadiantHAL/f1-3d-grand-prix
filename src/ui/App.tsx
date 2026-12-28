import React, { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { RotateCw } from "lucide-react";
import { useTelemetryStore } from "../store/useTelemetryStore";
import { CareerHub } from "./career/CareerHub";
import { DebriefOverlay } from "./hud/DebriefOverlay";
import { MobileTouchHud } from "./hud/MobileTouchHud";
import { PauseOverlay } from "./hud/PauseOverlay";
import { RacingHud } from "./hud/RacingHud";
import { F1AiDifficultyCard } from "./menus/F1AiDifficultyCard";
import type { GameUiActions } from "./gameBridge";

interface AppProps {
  actions: GameUiActions;
}

export const App: React.FC<AppProps> = ({ actions }) => {
  const [portals, setPortals] = useState<{
    menu: HTMLElement | null;
    ws: HTMLElement | null;
    mp: HTMLElement | null;
  }>({ menu: null, ws: null, mp: null });
  const [isPortrait, setIsPortrait] = useState(
    () => typeof window !== "undefined" && window.innerHeight > window.innerWidth && window.innerWidth < 680
  );
  const isTouch = useTelemetryStore((s) => s.isTouchDevice);
  const portraitDismissed = useTelemetryStore((s) => s.portraitDismissed);
  const dismissPortrait = useTelemetryStore((s) => s.dismissPortrait);

  useEffect(() => {
    setPortals({
      menu: document.getElementById("react-ai-card-menu"),
      ws: document.getElementById("react-ai-card-ws"),
      mp: document.getElementById("react-ai-card-mp"),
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
      <CareerHub actions={actions} />
      <RacingHud actions={actions} />
      <MobileTouchHud actions={actions} />
      <PauseOverlay actions={actions} />
      <DebriefOverlay actions={actions} />
      {isTouch && isPortrait && !portraitDismissed && (
        <div
          className="pointer-events-auto fixed inset-0 z-[90] flex flex-col items-center justify-center gap-4 bg-[#0b0e14]/96 p-6 text-center text-white"
          role="dialog"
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
        </div>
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
    </>
  );
};
