"""CLI training loop for Autonomous Self-Learning Racing AI (PPO + Curriculum + Self-Play)."""
from __future__ import annotations

import argparse
import json
import time
from pathlib import Path
from typing import Dict, List

import numpy as np
import torch

from .config import PPOConfig, VehicleCategory
from .curriculum import CurriculumManager, EvalMetrics
from .env import RacingSimEnv
from .export_onnx import export_policy_to_json
from .ppo import PPOTrainer


def evaluate_policy(trainer: PPOTrainer, category: VehicleCategory, stage_id: int, episodes: int = 5) -> EvalMetrics:
    env = RacingSimEnv(category=category, stage_id=stage_id, seed=10_000 + stage_id)
    rewards: List[float] = []
    completions: List[float] = []
    best_laps: List[float] = []
    collisions: List[float] = []
    offtracks: List[float] = []
    overtakes: List[float] = []

    trainer.policy.eval()
    with torch.no_grad():
        for _ in range(episodes):
            obs = env.reset()
            ep_r = 0.0
            done = False
            info: Dict[str, float] = {}
            while not done:
                obs_t = torch.as_tensor(obs, dtype=torch.float32, device=trainer.device).unsqueeze(0)
                raw, _, _ = trainer.policy.get_action(obs_t, deterministic=True)
                action = trainer.policy.map_action(raw.squeeze(0).cpu().numpy())
                obs, r, done, info = env.step(action)
                ep_r += r
            rewards.append(ep_r)
            completions.append(info.get("completed", 0.0))
            if info.get("best_lap", 0.0) > 0:
                best_laps.append(info["best_lap"])
            collisions.append(1.0 if info.get("collisions", 0.0) > 0 else 0.0)
            offtracks.append(info.get("offtrack_rate", 0.0))
            overtakes.append(info.get("overtakes", 0.0))
    trainer.policy.train()

    return EvalMetrics(
        avg_reward=float(np.mean(rewards)),
        completion_rate=float(np.mean(completions)),
        avg_lap_time=float(np.mean(best_laps)) if best_laps else 0.0,
        best_lap_time=float(np.min(best_laps)) if best_laps else 0.0,
        collision_rate=float(np.mean(collisions)),
        offtrack_rate=float(np.mean(offtracks)),
        overtaking_success=float(np.mean(overtakes)),
    )


def train(args: argparse.Namespace) -> None:
    cfg = PPOConfig(
        category=args.category,
        rollout_steps=args.rollout_steps,
        seed=args.seed,
    )
    torch.manual_seed(cfg.seed)
    np.random.seed(cfg.seed)
    device = "mps" if torch.backends.mps.is_available() else "cuda" if torch.cuda.is_available() else "cpu"

    trainer = PPOTrainer(cfg, device=device)
    curriculum = CurriculumManager(start_stage=args.start_stage)

    model_dir = Path(cfg.save_dir) / cfg.category
    runs_dir = Path(cfg.runs_dir) / cfg.category
    model_dir.mkdir(parents=True, exist_ok=True)
    runs_dir.mkdir(parents=True, exist_ok=True)

    best_score = -1e9
    total_steps = 0
    total_episodes = 0
    history: List[Dict[str, object]] = []

    ckpt_latest = model_dir / "latest.pt"
    if args.resume and ckpt_latest.exists():
        data = torch.load(ckpt_latest, map_location=device)
        trainer.policy.load_state_dict(data["policy_state_dict"])
        trainer.optimizer.load_state_dict(data["optimizer_state_dict"])
        curriculum.stage_id = int(data.get("stage_id", curriculum.stage_id))
        best_score = float(data.get("best_score", best_score))
        total_steps = int(data.get("total_steps", 0))
        total_episodes = int(data.get("total_episodes", 0))
        print(f"Resumed {cfg.category} from step {total_steps}, stage {curriculum.stage_id}")

    env = RacingSimEnv(category=cfg.category, stage_id=curriculum.stage_id, seed=cfg.seed)
    obs = env.reset(curriculum.sample_opponent_skills(env.stage.opponents))

    for iteration in range(1, args.iterations + 1):
        obs_buf: List[np.ndarray] = []
        act_buf: List[np.ndarray] = []
        lp_buf: List[float] = []
        rew_buf: List[float] = []
        val_buf: List[float] = []
        done_buf: List[float] = []

        for _ in range(cfg.rollout_steps):
            obs_t = torch.as_tensor(obs, dtype=torch.float32, device=trainer.device).unsqueeze(0)
            with torch.no_grad():
                raw, lp, val = trainer.policy.get_action(obs_t, deterministic=False)
            raw_np = raw.squeeze(0).cpu().numpy()
            action = trainer.policy.map_action(raw_np)
            next_obs, rew, done, _ = env.step(action)

            obs_buf.append(obs)
            act_buf.append(raw_np)
            lp_buf.append(float(lp.item()))
            rew_buf.append(rew)
            val_buf.append(float(val.item()))
            done_buf.append(1.0 if done else 0.0)

            obs = next_obs
            total_steps += 1
            if done:
                total_episodes += 1
                obs = env.reset(curriculum.sample_opponent_skills(env.stage.opponents))

        with torch.no_grad():
            last_t = torch.as_tensor(obs, dtype=torch.float32, device=trainer.device).unsqueeze(0)
            _, last_val = trainer.policy.forward(last_t)

        adv, ret = trainer.compute_gae(
            np.asarray(rew_buf, dtype=np.float32),
            np.asarray(val_buf, dtype=np.float32),
            np.asarray(done_buf, dtype=np.float32),
            float(last_val.item()),
        )
        losses = trainer.update(
            np.asarray(obs_buf, dtype=np.float32),
            np.asarray(act_buf, dtype=np.float32),
            np.asarray(lp_buf, dtype=np.float32),
            adv,
            ret,
        )

        metrics = evaluate_policy(trainer, cfg.category, curriculum.stage_id, episodes=args.eval_episodes)
        advanced = curriculum.try_advance(metrics)
        if advanced:
            env.set_stage(curriculum.stage_id)
            obs = env.reset(curriculum.sample_opponent_skills(env.stage.opponents))

        record: Dict[str, object] = {
            "iteration": iteration,
            "timestamp": time.time(),
            "episodes": total_episodes,
            "steps": total_steps,
            "stage": curriculum.stage_id,
            "stage_name": curriculum.current.name,
            "avg_reward": round(metrics.avg_reward, 3),
            "completion_rate": round(metrics.completion_rate, 3),
            "best_lap_time": round(metrics.best_lap_time, 2),
            "avg_lap_time": round(metrics.avg_lap_time, 2),
            "collision_rate": round(metrics.collision_rate, 3),
            "offtrack_rate": round(metrics.offtrack_rate, 3),
            "overtaking_success": round(metrics.overtaking_success, 3),
            "pi_loss": round(losses["pi_loss"], 4),
            "vf_loss": round(losses["vf_loss"], 4),
            "entropy": round(losses["entropy"], 4),
        }
        history.append(record)
        (runs_dir / "dashboard_metrics.json").write_text(json.dumps(history, indent=2), encoding="utf-8")

        ckpt_payload = {
            "category": cfg.category,
            "hidden_size": cfg.hidden_size,
            "stage_id": curriculum.stage_id,
            "total_steps": total_steps,
            "total_episodes": total_episodes,
            "best_score": max(best_score, metrics.avg_reward),
            "policy_state_dict": trainer.policy.state_dict(),
            "optimizer_state_dict": trainer.optimizer.state_dict(),
        }
        torch.save(ckpt_payload, ckpt_latest)

        # Best-model gating: never overwrite best model unless evaluation improves
        if metrics.avg_reward > best_score:
            best_score = metrics.avg_reward
            torch.save(ckpt_payload, model_dir / "best_model.pt")
            export_policy_to_json(
                trainer.policy,
                cfg.category,
                f"v{iteration}",
                Path("public/models/ai") / cfg.category / "policy_weights.json",
            )

        print(
            f"[iter {iteration}/{args.iterations}] stage={curriculum.stage_id} "
            f"reward={metrics.avg_reward:.2f} comp={metrics.completion_rate:.2f} "
            f"offtrack={metrics.offtrack_rate:.2f} coll={metrics.collision_rate:.2f}"
        )


def main() -> None:
    parser = argparse.ArgumentParser(description="Train Autonomous Self-Learning Racing AI (PPO).")
    parser.add_argument("--category", choices=["f1", "gt", "rally", "nascar"], default="f1")
    parser.add_argument("--iterations", type=int, default=20)
    parser.add_argument("--rollout-steps", type=int, default=1024)
    parser.add_argument("--eval-episodes", type=int, default=5)
    parser.add_argument("--start-stage", type=int, default=1)
    parser.add_argument("--seed", type=int, default=42)
    parser.add_argument("--resume", action="store_true")
    args = parser.parse_args()
    train(args)


if __name__ == "__main__":
    main()
