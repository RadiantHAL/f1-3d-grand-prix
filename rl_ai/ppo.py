"""PyTorch PPO Actor-Critic with GAE, clipped objective, and reward normalization."""
from __future__ import annotations

from typing import Dict, List, Tuple

import numpy as np
import torch
import torch.nn as nn
from torch.distributions import Normal

from .config import PPOConfig


class RunningMeanStd:
    def __init__(self, shape: Tuple[int, ...] = ()) -> None:
        self.mean = np.zeros(shape, dtype=np.float64)
        self.var = np.ones(shape, dtype=np.float64)
        self.count = 1e-4

    def update(self, x: np.ndarray) -> None:
        batch_mean = np.mean(x, axis=0)
        batch_var = np.var(x, axis=0)
        batch_count = x.shape[0]
        delta = batch_mean - self.mean
        tot = self.count + batch_count
        new_mean = self.mean + delta * batch_count / tot
        m_a = self.var * self.count
        m_b = batch_var * batch_count
        m2 = m_a + m_b + np.square(delta) * self.count * batch_count / tot
        self.mean = new_mean
        self.var = np.maximum(m2 / tot, 1e-6)
        self.count = tot


class RacingActorCritic(nn.Module):
    def __init__(self, obs_dim: int, action_dim: int, hidden_size: int = 128) -> None:
        super().__init__()
        self.actor_net = nn.Sequential(
            nn.Linear(obs_dim, hidden_size),
            nn.Tanh(),
            nn.Linear(hidden_size, hidden_size),
            nn.Tanh(),
            nn.Linear(hidden_size, action_dim),
            nn.Tanh(),
        )
        self.critic_net = nn.Sequential(
            nn.Linear(obs_dim, hidden_size),
            nn.Tanh(),
            nn.Linear(hidden_size, hidden_size),
            nn.Tanh(),
            nn.Linear(hidden_size, 1),
        )
        self.log_std = nn.Parameter(torch.full((action_dim,), -0.85))

    def forward(self, obs: torch.Tensor) -> Tuple[torch.Tensor, torch.Tensor]:
        mean = self.actor_net(obs)
        value = self.critic_net(obs).squeeze(-1)
        return mean, value

    def get_action(
        self, obs: torch.Tensor, deterministic: bool = False
    ) -> Tuple[torch.Tensor, torch.Tensor, torch.Tensor]:
        mean, value = self.forward(obs)
        if deterministic:
            raw = mean
            log_prob = torch.zeros(obs.shape[0], device=obs.device)
        else:
            std = torch.exp(torch.clamp(self.log_std, -3.0, 0.5))
            dist = Normal(mean, std)
            raw = dist.sample()
            log_prob = dist.log_prob(raw).sum(dim=-1)
        return raw, log_prob, value

    @staticmethod
    def map_action(raw: np.ndarray) -> np.ndarray:
        """Map actor outputs in [-1, 1] to safe driving controls."""
        out = np.zeros(4, dtype=np.float32)
        out[0] = float(np.clip(raw[0], -1.0, 1.0))  # steer
        out[1] = float(np.clip((raw[1] + 1.0) * 0.5, 0.0, 1.0))  # throttle
        out[2] = float(np.clip((raw[2] + 1.0) * 0.5, 0.0, 1.0))  # brake
        out[3] = float(np.clip((raw[3] + 1.0) * 0.5, 0.0, 1.0))  # ers
        return out


class PPOTrainer:
    def __init__(self, cfg: PPOConfig, device: str = "cpu") -> None:
        self.cfg = cfg
        self.device = torch.device(device)
        self.policy = RacingActorCritic(cfg.obs_dim, cfg.action_dim, cfg.hidden_size).to(self.device)
        self.optimizer = torch.optim.Adam(self.policy.parameters(), lr=cfg.lr, eps=1e-5)
        self.ret_rms = RunningMeanStd()

    def compute_gae(
        self,
        rewards: np.ndarray,
        values: np.ndarray,
        dones: np.ndarray,
        last_value: float,
    ) -> Tuple[np.ndarray, np.ndarray]:
        n = len(rewards)
        advantages = np.zeros(n, dtype=np.float32)
        gae = 0.0
        for t in reversed(range(n)):
            next_val = last_value if t == n - 1 else values[t + 1]
            mask = 1.0 - dones[t]
            delta = rewards[t] + self.cfg.gamma * next_val * mask - values[t]
            gae = delta + self.cfg.gamma * self.cfg.gae_lambda * mask * gae
            advantages[t] = gae
        returns = advantages + values
        return advantages, returns

    def update(
        self,
        obs: np.ndarray,
        actions: np.ndarray,
        old_log_probs: np.ndarray,
        advantages: np.ndarray,
        returns: np.ndarray,
    ) -> Dict[str, float]:
        adv = (advantages - advantages.mean()) / (advantages.std() + 1e-8)

        obs_t = torch.as_tensor(obs, dtype=torch.float32, device=self.device)
        act_t = torch.as_tensor(actions, dtype=torch.float32, device=self.device)
        old_lp_t = torch.as_tensor(old_log_probs, dtype=torch.float32, device=self.device)
        adv_t = torch.as_tensor(adv, dtype=torch.float32, device=self.device)
        ret_t = torch.as_tensor(returns, dtype=torch.float32, device=self.device)

        n = obs_t.shape[0]
        pi_losses: List[float] = []
        vf_losses: List[float] = []
        entropies: List[float] = []

        for _ in range(self.cfg.update_epochs):
            perm = torch.randperm(n, device=self.device)
            for start in range(0, n, self.cfg.batch_size):
                idx = perm[start : start + self.cfg.batch_size]
                mean, values = self.policy.forward(obs_t[idx])
                std = torch.exp(torch.clamp(self.policy.log_std, -3.0, 0.5))
                dist = Normal(mean, std)
                new_lp = dist.log_prob(act_t[idx]).sum(dim=-1)
                entropy = dist.entropy().sum(dim=-1).mean()

                ratio = torch.exp(torch.clamp(new_lp - old_lp_t[idx], -10.0, 10.0))
                s1 = ratio * adv_t[idx]
                s2 = torch.clamp(ratio, 1.0 - self.cfg.clip_eps, 1.0 + self.cfg.clip_eps) * adv_t[idx]
                pi_loss = -torch.min(s1, s2).mean()
                vf_loss = nn.functional.mse_loss(values, ret_t[idx])
                loss = pi_loss + self.cfg.vf_coef * vf_loss - self.cfg.ent_coef * entropy

                if not torch.isfinite(loss):
                    continue
                self.optimizer.zero_grad()
                loss.backward()
                nn.utils.clip_grad_norm_(self.policy.parameters(), self.cfg.max_grad_norm)
                self.optimizer.step()

                pi_losses.append(float(pi_loss.item()))
                vf_losses.append(float(vf_loss.item()))
                entropies.append(float(entropy.item()))

        return {
            "pi_loss": float(np.mean(pi_losses)) if pi_losses else 0.0,
            "vf_loss": float(np.mean(vf_losses)) if vf_losses else 0.0,
            "entropy": float(np.mean(entropies)) if entropies else 0.0,
        }
