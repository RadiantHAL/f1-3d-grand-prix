import React, { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { CareerHub } from "./career/CareerHub";
import { DebriefOverlay } from "./hud/DebriefOverlay";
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

  useEffect(() => {
    setPortals({
      menu: document.getElementById("react-ai-card-menu"),
      ws: document.getElementById("react-ai-card-ws"),
      mp: document.getElementById("react-ai-card-mp"),
    });
  }, []);

  return (
    <>
      <CareerHub actions={actions} />
      <RacingHud actions={actions} />
      <PauseOverlay actions={actions} />
      <DebriefOverlay actions={actions} />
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
