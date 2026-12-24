import { Engine3D } from "./engine3d";
import { F1Game } from "./game/F1Game";

const canvas = document.getElementById("game-canvas") as HTMLCanvasElement;
const engine = new Engine3D(canvas);
engine.run(new F1Game());
import "./ui/careerHub";
