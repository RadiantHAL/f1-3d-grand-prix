# Racing AI training (behaviour cloning, then PPO)

Trains the drivers against the game's own physics (`src/game/Car.ts` and `Track.ts`, run headless in Node)
and exports them to `public/models/ai/<f1|gt|rally|nascar>/`.

## Run it

```bash
npm ci && pip install -r rl_ai/requirements.txt

# 1. Laps to clone. Either record your own (open the game with ?record, drive 15-20 clean laps,
#    download the file into rl_ai/laps/) or generate stand-in laps from the scripted driver:
python3 -m rl_ai.demos --category f1

# 2. Behaviour cloning, then PPO (qualifying solo, then traffic). About 8 minutes per category on 2 CPUs.
python3 -m rl_ai.bc    --category f1
python3 -m rl_ai.train --category f1

# 3. Export policy.onnx + policy_weights.bin and check them through the game's own AI code.
python3 -m rl_ai.export_onnx --category f1
```

Human laps, when present, replace the scripted ones for cloning and become the lap-time benchmark.

## Interface (schema 3)

- Input `observation` `[batch, 58]`: see `src/game/autonomousAI/ObservationBuilder.ts`.
- Output `action` `[batch, 9]`: steer (+ right), throttle and brake in -1..1, three fuel-mode logits,
  three boost-mode logits.
- Decisions every 0.05 s. `decodeAction.ts` smooths the outputs (new value weighted 0.5 for steering,
  0.3 for pedals), holds each mode for at least 0.4 s, and applies a safety layer: stay off the edge,
  keep a following distance, leave room alongside, and save fuel when a race tank is short.
- Fuel modes: lean, standard, rich. Boost modes: off, deploy (ERS level 2), overtake (ERS level 3).

The game reads `policy_weights.bin` + `policy_meta.json`; `policy.onnx` is the same network for other tools.

## When the game uses a model

Hard difficulty and above, dry weather, on the road, not pitting, no safety car, and only on tracks in the
file's `approvedTracks`. Otherwise the built-in AI drives. A track is approved when the model is quicker than
the built-in AI, crashes on at most 5% of solo laps, and in a six-car field has no more contacts, red-flag
hits or time off the road than the built-in AI (one contact of slack).

## Outputs in `rl_ai/runs/<category>/`

`lap_time.png`, `crash_rate.png`, `entropy.png`, `telemetry_<track>.png`, `game_eval.json` (per-track
result of the check above) and `failures.jsonl` (track, progress % and x/z of each failed evaluation run).
`best.pt` in `rl_ai/models/<category>/` is the fastest checkpoint with evaluation DNF of 5% or less.

## Limits

- The game has no NASCAR circuit, so that model trains and is tested on a synthetic oval
  (`rl_ai/sim/world.ts`).
- Training and checks are dry only.
