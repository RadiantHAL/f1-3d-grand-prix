import "./ui/tailwind.css";
import { createRoot } from "react-dom/client";
import { Engine3D } from "./engine3d";
import { F1Game } from "./game/F1Game";
import { App } from "./ui/App";

const canvas = document.getElementById("game-canvas") as HTMLCanvasElement;
const engine = new Engine3D(canvas);
const game = new F1Game();
engine.run(game);

const uiRoot = document.getElementById("ui-root");
if (uiRoot) {
  createRoot(uiRoot).render(<App actions={game.uiActions} />);
}
