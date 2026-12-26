/** JSON-lines bridge: the Python trainer drives many RacingEnvs through stdin/stdout. */
import "./dom-stub";
import { createInterface } from "node:readline";
import { RacingEnv, type EnvOptions } from "./env";
import { trackIds } from "./world";
import { benchmark, gameEvaluate, recordExpertLaps } from "./evaluate";

let envs: RacingEnv[] = [];
const send = (msg: unknown): void => void process.stdout.write(JSON.stringify(msg) + "\n");
console.log = console.error; // keep the protocol channel clean

createInterface({ input: process.stdin }).on("line", (text) => {
  try {
    const msg = JSON.parse(text);
    switch (msg.cmd) {
      case "make": {
        const tracks: string[] = msg.tracks?.length ? msg.tracks : trackIds(msg.category);
        const options: EnvOptions = {
          sessionMode: msg.sessionMode,
          opponents: msg.opponents,
          evaluate: msg.evaluate,
          trace: msg.trace,
          difficultyLevel: typeof msg.difficultyLevel === "number" ? msg.difficultyLevel : undefined,
        };
        // A share of race-stage episodes stays solo so baseline pace is not forgotten.
        envs = Array.from({ length: msg.envs }, (_, i) => {
          const solo = !msg.evaluate && msg.soloShare && i < msg.envs * msg.soloShare;
          return new RacingEnv(msg.category, tracks, solo ? { ...options, opponents: 0 } : options, i, msg.seed);
        });
        send({ obs: envs.map((e) => e.observe()), tracks });
        break;
      }
      case "step": {
        const out = envs.map((e, i) => e.step(msg.actions[i]));
        send({
          obs: out.map((o) => o.obs),
          rewards: out.map((o) => o.reward),
          dones: out.map((o) => (o.done ? 1 : 0)),
          ends: out.map((o) => o.end),
        });
        break;
      }
      case "expert":
        send({ actions: envs.map((e) => e.expertAction()) });
        break;
      case "benchmark_tracks":
        send({ tracks: trackIds(msg.category) });
        break;
      case "benchmark":
        send(benchmark(msg.category));
        break;
      case "record":
        send(recordExpertLaps(msg.category, msg.laps));
        break;
      case "gameEvaluate":
        send(gameEvaluate(msg.category, msg.weights, msg.tracks));
        break;
      default:
        send({ error: `unknown command ${msg.cmd}` });
    }
  } catch (err) {
    send({ error: err instanceof Error ? (err.stack ?? err.message) : String(err) });
  }
});
