"""PPO fine-tuning in the headless game: qualifying first, then traffic."""
from __future__ import annotations

import argparse
import copy
import json
import math
import time
from pathlib import Path
from typing import Dict, List

import numpy as np
import torch

from .config import CATEGORIES, QUALIFYING, RACE, PPOConfig, obs_dim_for
from .demos import best_lap_times, load_laps
from .metrics import Logger, telemetry_overlay
from .ppo import RacingActorCritic, gae, update
from .sim_env import Sim, build_sim

CRASHES = {"wall", "offtrack", "spin", "stall", "contact"}


def evaluate(sim: Sim, model: RacingActorCritic, category: str, *, stage: int, cfg: PPOConfig, per_track: int = 6) -> Dict:
    """Deterministic episodes: one flying lap per env, from staggered starts."""
    tracks = list(sim.call("benchmark_tracks", category=category)["tracks"])
    n = max(len(tracks) * per_track, 30)  # single-track categories need enough episodes
    obs, _ = sim.make(
        category, n, session_mode=1 if stage == QUALIFYING else 0,
        opponents=0 if stage == QUALIFYING else cfg.traffic_opponents, evaluate=True,
    )
    result: List[Dict | None] = [None] * n
    while any(r is None for r in result):
        with torch.no_grad():
            act = model.act(torch.from_numpy(obs), explore=False)[2].numpy()
        obs, _, _, ends = sim.step(act)
        for i, end in enumerate(ends):
            if end and result[i] is None:
                result[i] = end
    done = [r for r in result if r]
    laps: Dict[str, List[float]] = {}
    for r in done:
        if r["reason"] == "lap":
            laps.setdefault(r["trackId"], []).append(r["lapTime"])
    return {
        "dnf": sum(r["reason"] != "lap" for r in done) / len(done),
        "laps": {t: float(np.mean(v)) for t, v in laps.items()},
        "tracks": tracks,
        "red_flags": sum(r["redFlagHits"] for r in done),
        "reasons": {k: sum(r["reason"] == k for r in done) for k in sorted({r["reason"] for r in done})},
        "overtakes": float(np.mean([r["overtakes"] for r in done])),
        "failures": [{k: r[k] for k in ("trackId", "sessionMode", "reason", "progressPct", "x", "z", "speed")}
                     for r in done if r["reason"] != "lap"],
    }


def lap_summary(laps: Dict[str, float], bench: Dict[str, float]) -> tuple:
    shared = [t for t in laps if t in bench]
    if not shared:
        return None, None
    return float(np.mean([laps[t] for t in shared])), float(np.mean([bench[t] for t in shared]))


def train(args: argparse.Namespace) -> None:
    cfg = PPOConfig()
    torch.manual_seed(args.seed)
    torch.set_num_threads(1)
    cat = args.category
    model_dir = Path("rl_ai/models") / cat
    model_dir.mkdir(parents=True, exist_ok=True)
    logger = Logger(Path("rl_ai/runs") / cat)

    build_sim()
    sim, eval_sim = Sim(), Sim()
    scripted = eval_sim.call("benchmark", category=cat)["tracks"]
    human = best_lap_times(load_laps(Path(args.laps), cat))
    bench = {t: human.get(t, v["expert"]) for t, v in scripted.items() if human.get(t) or v["expert"]}
    bench_label = "human best laps" if human else "scripted expert (no human laps yet)"

    model = RacingActorCritic(cfg.hidden_size, obs_dim=obs_dim_for(cat))
    optimizer = torch.optim.Adam(model.parameters(), lr=cfg.lr, eps=1e-5)
    anchor = None
    steps, stage, good_evals, best_key, fallback_key = 0, args.stage, 0, None, None
    failure_log = logger.folder / "failures.jsonl"
    bc = Path(args.bc or model_dir / "bc.pt")
    if bc.exists():
        model.load_state_dict(torch.load(bc, map_location="cpu")["state_dict"])
        anchor = copy.deepcopy(model.actor_net).eval()
        print(f"Loaded cloned weights from {bc}")
    else:
        print(f"No {bc}; starting from random weights (run python -m rl_ai.bc first).")
    failure_log.unlink(missing_ok=True)
    for name in ("best.pt", "fallback.pt"):
        (model_dir / name).unlink(missing_ok=True)

    def start_stage(s: int):
        if s == QUALIFYING:
            return sim.make(cat, cfg.num_envs, session_mode=1, seed=args.seed)[0]
        return sim.make(cat, cfg.num_envs, session_mode=0, opponents=cfg.traffic_opponents,
                        solo_share=cfg.solo_share, seed=args.seed + 7)[0]

    obs = start_stage(stage)
    T, N = cfg.horizon, cfg.num_envs
    started = time.time()
    iteration = 0
    while steps < args.steps:
        iteration += 1
        frac = steps / args.steps
        decay = min(1.0, max(0.0, steps - cfg.ent_decay_start)
                    / max(1.0, args.steps * cfg.ent_decay_share - cfg.ent_decay_start))
        model.log_std_max = -0.8 - 1.0 * decay
        learning = anchor is None or iteration > cfg.critic_warmup
        buf = {k: [] for k in ("obs", "act", "logp", "val", "rew", "done")}
        ends_seen: List[Dict] = []
        for _ in range(T):
            x = torch.from_numpy(obs)
            with torch.no_grad():
                act, logp, env_act = model.act(x, explore=learning)
                val = model.value(x)
            nobs, rew, done, ends = sim.step(env_act.numpy())
            rew = rew * cfg.reward_scale
            for i, end in enumerate(ends):
                if not end:
                    continue
                ends_seen.append(end)
                if end.get("terminalObs"):  # time limit, not a failure: bootstrap
                    with torch.no_grad():
                        rew[i] += cfg.gamma * model.value(torch.tensor([end["terminalObs"]], dtype=torch.float32)).item()
            for key, value in zip(buf, (obs, act.numpy(), logp.numpy(), val.numpy(), rew, done)):
                buf[key].append(np.asarray(value, dtype=np.float32))
            obs = nobs
        steps += T * N

        arr = {k: np.stack(v) for k, v in buf.items()}
        with torch.no_grad():
            last = model.value(torch.from_numpy(obs)).numpy()
        adv, ret = gae(arr["rew"], arr["val"], arr["done"], last, cfg)
        for g in optimizer.param_groups:
            g["lr"] = cfg.lr_final + 0.5 * (cfg.lr - cfg.lr_final) * (1.0 + math.cos(math.pi * min(1.0, frac)))
        stats = update(
            model, optimizer,
            {"obs": arr["obs"].reshape(T * N, -1), "act": arr["act"].reshape(T * N, -1),
             "logp": arr["logp"].reshape(-1), "adv": adv.reshape(-1), "ret": ret.reshape(-1)},
            cfg, train_actor=learning,
            anchor=anchor, anchor_coef=cfg.bc_coef * max(0.0, 1.0 - frac / 0.3),
            ent_coef=cfg.ent_coef * (1.0 - decay),
        )

        row: Dict = {
            "steps": steps, "stage": stage,
            "train_crash_pct": 100.0 * sum(e["reason"] in CRASHES for e in ends_seen) / max(1, len(ends_seen)),
            "reward_per_step": float(arr["rew"].mean() / cfg.reward_scale),
            **stats,
        }
        if iteration % args.eval_every == 0 or steps >= args.steps:
            solo = evaluate(eval_sim, model, cat, stage=QUALIFYING, cfg=cfg)
            race = evaluate(eval_sim, model, cat, stage=RACE, cfg=cfg)
            lap, ref = lap_summary(solo["laps"], bench)
            race_lap, _ = lap_summary(race["laps"], bench)
            dnf = max(solo["dnf"], race["dnf"])
            row.update(eval_dnf_pct=100.0 * dnf, quali_dnf_pct=100.0 * solo["dnf"], lap_time=lap,
                       race_lap_time=race_lap, benchmark_lap=ref, tracks_completed=len(solo["laps"]),
                       race_dnf_pct=100.0 * race["dnf"], race_red_flag_hits=race["red_flags"],
                       overtakes=race["overtakes"], race_reasons=race["reasons"])
            with failure_log.open("a", encoding="utf-8") as fh:
                for f in solo["failures"] + race["failures"]:
                    fh.write(json.dumps({"steps": steps, **f}) + "\n")
            ratio = None
            if lap is not None:
                ratio = lap / ref
                # Every track must be finished before lap time counts.
                key = (len(solo["laps"]), -ratio)
                state = {"state_dict": model.state_dict(), "steps": steps, "stage": stage, "lap_ratio": ratio,
                         "quali_dnf": solo["dnf"], "race_dnf": race["dnf"]}
                if dnf <= cfg.max_dnf and (best_key is None or key > best_key):
                    best_key = key
                    torch.save(state, model_dir / "best.pt")
                safest = (len(solo["laps"]), -dnf, -ratio)
                if fallback_key is None or safest > fallback_key:
                    fallback_key = safest
                    torch.save(state, model_dir / "fallback.pt")
            print(f"[{cat} {steps / 1e6:5.2f}M stage {stage}] lap={lap and round(lap, 2)} vs {ref and round(ref, 2)} "
                  f"tracks={len(solo['laps'])}/{len(solo['tracks'])} dnf quali={100 * solo['dnf']:.1f}% "
                  f"race={100 * race['dnf']:.1f}% {race['reasons']} passes={race['overtakes']:.1f} "
                  f"entropy={stats['entropy']:.2f} ({(time.time() - started) / 60:.1f} min)", flush=True)
            if stage == QUALIFYING:
                ready = ratio is not None and ratio <= 1.0 and solo["dnf"] <= cfg.max_dnf \
                    and len(solo["laps"]) == len(solo["tracks"])
                good_evals = good_evals + 1 if ready else 0
                out_of_time = steps >= args.steps * args.quali_share
                if good_evals >= 2 or out_of_time:
                    if out_of_time and good_evals < 2:
                        print("WARNING: moving to traffic before the qualifying target was met.")
                    stage = RACE
                    obs = start_stage(stage)
        logger.log(row)
        torch.save({"state_dict": model.state_dict(), "steps": steps, "stage": stage}, model_dir / "latest.pt")

    if not (model_dir / "best.pt").exists():
        print(f"WARNING: no checkpoint met eval DNF <= {100 * cfg.max_dnf:.0f}%; see fallback.pt and failures.jsonl.")
    logger.plot_curves(bench_label)
    write_overlay(eval_sim, model_dir, logger, cat, args, cfg)
    sim.close()
    eval_sim.close()


def write_overlay(sim: Sim, model_dir: Path, logger: Logger, cat: str, args, cfg: PPOConfig) -> None:
    """Overlay one reference lap with the best model's lap on the same track."""
    model = RacingActorCritic(cfg.hidden_size, obs_dim=obs_dim_for(cat))
    best = model_dir / "best.pt"
    if not best.exists():
        best = model_dir / "fallback.pt"
    if not best.exists():
        return
    model.load_state_dict(torch.load(best, map_location="cpu")["state_dict"])
    laps = load_laps(Path(args.laps), cat)
    laps = [l for l in laps if l["source"] == "human"] or laps
    if not laps:
        return
    ref = min((l for l in laps if l["trackId"] == laps[0]["trackId"]), key=lambda l: l["lapTime"])
    track = ref["trackId"]
    obs, _ = sim.make(cat, 1, session_mode=1, evaluate=True, trace=True, tracks=[track])
    end = None
    while end is None:
        with torch.no_grad():
            obs, _, _, ends = sim.step(model.act(torch.from_numpy(obs), explore=False)[2].numpy())
        end = ends[0]
    # The evaluation episode starts before the line; keep only the timed lap.
    trace = end["trace"]
    if end["lapTime"]:
        trace = trace[-int(round(end["lapTime"] / 0.05)):]
    telemetry_overlay(logger.folder, track, [s["t"] for s in ref["samples"]],
                      [[r[6], r[1], r[2], r[3], r[4], r[5]] for r in trace],
                      "Human lap" if ref["source"] == "human" else "Scripted expert lap")


def main() -> None:
    p = argparse.ArgumentParser(description="PPO fine-tuning against the real game physics.")
    p.add_argument("--category", choices=CATEGORIES, default="f1")
    p.add_argument("--steps", type=int, default=600_000, help="environment decisions to train for")
    p.add_argument("--stage", type=int, choices=(QUALIFYING, RACE), default=QUALIFYING)
    p.add_argument("--quali-share", type=float, default=0.5, help="latest point to start traffic")
    p.add_argument("--eval-every", type=int, default=10)
    p.add_argument("--laps", default="rl_ai/laps")
    p.add_argument("--bc", default=None)
    p.add_argument("--seed", type=int, default=1)
    train(p.parse_args())


if __name__ == "__main__":
    main()
