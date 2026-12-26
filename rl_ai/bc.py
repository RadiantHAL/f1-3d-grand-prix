"""Behavioural cloning: initialise the policy from recorded laps."""
from __future__ import annotations

import argparse
from pathlib import Path

import numpy as np
import torch

from .config import CATEGORIES, CONT_DIM, MODE_HEADS, MODE_OBS, PREV_OBS, PPOConfig, obs_dim_for
from .demos import MIN_HUMAN_LAPS, load_laps
from .ppo import RacingActorCritic


def main() -> None:
    p = argparse.ArgumentParser(description="Behavioural-cloning pre-training.")
    p.add_argument("--category", choices=CATEGORIES, default="f1")
    p.add_argument("--laps", default="rl_ai/laps", help="folder of .jsonl lap files")
    p.add_argument("--epochs", type=int, default=30)
    p.add_argument("--out", default=None)
    p.add_argument("--seed", type=int, default=1)
    args = p.parse_args()
    torch.manual_seed(args.seed)
    rng = np.random.default_rng(args.seed)

    laps = load_laps(Path(args.laps), args.category)
    human = [l for l in laps if l["source"] == "human"]
    if human:
        if len(human) < MIN_HUMAN_LAPS:
            print(f"WARNING: {len(human)} human laps; aim for {MIN_HUMAN_LAPS}-20.")
        laps = human
    else:
        print("WARNING: no human laps found; cloning the scripted expert instead.")
    if not laps:
        raise SystemExit(f"No usable laps in {args.laps}. See rl_ai/README.md.")

    obs = np.asarray([s["o"] for l in laps for s in l["samples"]], dtype=np.float32)
    act = np.asarray([s["a"] for l in laps for s in l["samples"]], dtype=np.float32)
    # Braking and turning are rare compared with full throttle; weight them up.
    weight = np.ones((len(act), CONT_DIM), dtype=np.float32)
    weight[:, 0] += 2.0 * (np.abs(act[:, 0]) > 0.1)
    weight[:, 2] += 4.0 * (act[:, 2] > -0.8)

    order = rng.permutation(len(obs))
    split = int(0.9 * len(obs))
    x, y, w = (torch.from_numpy(a) for a in (obs, act, weight))
    model = RacingActorCritic(PPOConfig().hidden_size, obs_dim=obs_dim_for(args.category))
    opt = torch.optim.Adam(model.actor_net.parameters(), lr=1.5e-3)
    for epoch in range(args.epochs):
        for idx in torch.from_numpy(rng.permutation(order[:split])).split(512):
            inp = x[idx].clone()
            # Without this the clone just repeats its previous action and modes.
            inp[:, PREV_OBS] += 0.2 * torch.randn_like(inp[:, PREV_OBS])
            inp[:, MODE_OBS] *= (torch.rand(len(inp), 1) > 0.5).float()
            out = model.actor_net(inp)
            loss = (w[idx] * (out[:, :CONT_DIM] - y[idx][:, :CONT_DIM]) ** 2).mean()
            for a, b in MODE_HEADS:
                loss = loss + 0.1 * torch.nn.functional.cross_entropy(out[:, a:b], y[idx][:, a:b].argmax(-1))
            opt.zero_grad()
            loss.backward()
            opt.step()
        if epoch % 5 == 4 or epoch == args.epochs - 1:
            with torch.no_grad():
                val = order[split:]
                pred = model.actor_net(x[val])
                pedals = ((pred[:, 1:3] > 0) == (y[val][:, 1:3] > 0)).float().mean()
                modes = [(pred[:, a:b].argmax(-1) == y[val][:, a:b].argmax(-1)).float().mean() for a, b in MODE_HEADS]
            print(f"epoch {epoch + 1}: train={loss.item():.4f} held-out pedals={pedals.item():.3f} "
                  f"fuel mode={modes[0].item():.3f} boost mode={modes[1].item():.3f}")

    out = Path(args.out or f"rl_ai/models/{args.category}/bc.pt")
    out.parent.mkdir(parents=True, exist_ok=True)
    torch.save({"state_dict": model.state_dict(), "laps": len(laps), "human": len(human)}, out)
    print(f"Saved cloned policy from {len(laps)} laps ({len(obs)} samples) to {out}")


if __name__ == "__main__":
    main()
