"""Actor-critic network and PPO update."""
from __future__ import annotations

from typing import Dict, Optional

import numpy as np
import torch
import torch.nn as nn
from torch.distributions import Categorical, Normal

from .config import ACTION_DIM, CONT_DIM, MODE_HEADS, OBS_DIM, PPOConfig


class TanhHead(nn.Module):
    """Squashes the driving outputs and leaves the mode logits alone."""

    def forward(self, x: torch.Tensor) -> torch.Tensor:
        return torch.cat([torch.tanh(x[..., :CONT_DIM]), x[..., CONT_DIM:]], dim=-1)


def _mlp(obs_dim: int, out: int, hidden: int, head: Optional[nn.Module]) -> nn.Sequential:
    layers = [
        nn.Linear(obs_dim, hidden), nn.Tanh(),
        nn.Linear(hidden, hidden), nn.Tanh(),
        nn.Linear(hidden, out),
    ]
    if head is not None:
        layers.append(head)
    return nn.Sequential(*layers)


class RacingActorCritic(nn.Module):
    """Gaussian steering and pedals plus two categorical mode switches."""

    def __init__(self, hidden_size: int = 128, obs_dim: int = OBS_DIM) -> None:
        super().__init__()
        self.obs_dim = obs_dim
        self.actor_net = _mlp(obs_dim, ACTION_DIM, hidden_size, TanhHead())
        self.critic_net = _mlp(obs_dim, 1, hidden_size, None)
        self.log_std = nn.Parameter(torch.full((CONT_DIM,), -1.2))
        self.log_std_max = -0.8  # lowered during training so exploration converges

    def dists(self, obs: torch.Tensor):
        out = self.actor_net(obs)
        std = torch.exp(torch.clamp(self.log_std, -2.5, self.log_std_max))
        return Normal(out[..., :CONT_DIM], std), [Categorical(logits=out[..., a:b]) for a, b in MODE_HEADS]

    def act(self, obs: torch.Tensor, explore: bool = True):
        """Returns the stored action [3 continuous, fuel, boost], its log-probability
        and the 9-value form the simulator takes."""
        normal, cats = self.dists(obs)
        cont = normal.sample() if explore else normal.mean
        modes = [c.sample() if explore else c.logits.argmax(-1) for c in cats]
        logp = normal.log_prob(cont).sum(-1) + sum(c.log_prob(m) for c, m in zip(cats, modes))
        stored = torch.cat([cont] + [m[..., None].float() for m in modes], dim=-1)
        env = torch.cat([cont] + [nn.functional.one_hot(m, 3).float() for m in modes], dim=-1)
        return stored, logp, env

    def evaluate(self, obs: torch.Tensor, act: torch.Tensor):
        normal, cats = self.dists(obs)
        logp = normal.log_prob(act[..., :CONT_DIM]).sum(-1)
        entropy = normal.entropy().sum(-1)
        for i, c in enumerate(cats):
            logp = logp + c.log_prob(act[..., CONT_DIM + i].long())
            entropy = entropy + c.entropy()
        return logp, entropy

    def value(self, obs: torch.Tensor) -> torch.Tensor:
        return self.critic_net(obs).squeeze(-1)


def gae(rewards, values, dones, last_value, cfg: PPOConfig):
    """rewards/values/dones are [horizon, envs]."""
    adv = np.zeros_like(rewards)
    running = np.zeros(rewards.shape[1], dtype=np.float32)
    for t in reversed(range(rewards.shape[0])):
        nxt = last_value if t == rewards.shape[0] - 1 else values[t + 1]
        mask = 1.0 - dones[t]
        delta = rewards[t] + cfg.gamma * nxt * mask - values[t]
        running = delta + cfg.gamma * cfg.gae_lambda * mask * running
        adv[t] = running
    return adv, adv + values


def update(
    model: RacingActorCritic,
    optimizer: torch.optim.Optimizer,
    batch: Dict[str, np.ndarray],
    cfg: PPOConfig,
    *,
    train_actor: bool,
    anchor: Optional[nn.Module],
    anchor_coef: float,
    ent_coef: float,
) -> Dict[str, float]:
    t = {k: torch.as_tensor(v, dtype=torch.float32) for k, v in batch.items()}
    adv = (t["adv"] - t["adv"].mean()) / (t["adv"].std() + 1e-8)
    n = t["obs"].shape[0]
    stats = {"pi_loss": [], "vf_loss": [], "entropy": []}
    for _ in range(cfg.update_epochs):
        for idx in torch.randperm(n).split(cfg.minibatch_size):
            obs = t["obs"][idx]
            vf_loss = nn.functional.mse_loss(model.value(obs), t["ret"][idx])
            logp, entropy = model.evaluate(obs, t["act"][idx])
            entropy = entropy.mean()
            loss = cfg.vf_coef * vf_loss
            pi_loss = torch.zeros(())
            if train_actor:
                ratio = torch.exp(torch.clamp(logp - t["logp"][idx], -10, 10))
                clipped = torch.clamp(ratio, 1 - cfg.clip_eps, 1 + cfg.clip_eps)
                pi_loss = -torch.min(ratio * adv[idx], clipped * adv[idx]).mean()
                loss = loss + pi_loss - ent_coef * entropy
                if anchor is not None and anchor_coef > 0:
                    with torch.no_grad():
                        target = anchor(obs)
                    out = model.actor_net(obs)
                    keep = nn.functional.mse_loss(out[:, :CONT_DIM], target[:, :CONT_DIM])
                    for a, b in MODE_HEADS:
                        keep = keep + 0.1 * -(target[:, a:b].softmax(-1) * out[:, a:b].log_softmax(-1)).sum(-1).mean()
                    loss = loss + anchor_coef * keep
            if not torch.isfinite(loss):
                continue
            optimizer.zero_grad()
            loss.backward()
            nn.utils.clip_grad_norm_(model.parameters(), cfg.max_grad_norm)
            optimizer.step()
            stats["pi_loss"].append(pi_loss.item())
            stats["vf_loss"].append(vf_loss.item())
            stats["entropy"].append(entropy.item())
    return {k: float(np.mean(v)) if v else 0.0 for k, v in stats.items()}
