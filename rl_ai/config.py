from dataclasses import dataclass

CATEGORIES = ("f1", "gt", "rally", "nascar")

# Must match src/game/autonomousAI/types.ts.
SCHEMA_VERSION = 3
OBS_DIM = 58
F1_OBS_DIM = 59  # appends normalized difficulty_level (0.0..1.0)
F1_DIFFICULTY_LEVELS = (0.0, 0.25, 0.5, 0.75, 1.0)
ACTION_DIM = 9  # steer, throttle, brake (-1..1), 3 fuel-mode logits, 3 boost-mode logits
CONT_DIM = 3
MODE_HEADS = ((3, 6), (6, 9))  # fuel, boost
DECISION_SECS = 0.05
# Observation indices that describe the previous action and modes.
MODE_OBS = slice(47, 53)
PREV_OBS = slice(53, 58)


def obs_dim_for(category: str) -> int:
    return F1_OBS_DIM if category == "f1" else OBS_DIM

# Stages of the curriculum
QUALIFYING = 1  # solo, session_mode = 1
RACE = 2  # traffic, session_mode = 0


@dataclass
class PPOConfig:
    hidden_size: int = 128
    lr: float = 3e-4
    lr_final: float = 1e-5  # cosine schedule
    gamma: float = 0.995
    gae_lambda: float = 0.95
    clip_eps: float = 0.2
    vf_coef: float = 0.5
    ent_coef: float = 0.004
    ent_decay_start: int = 175_000  # decisions; then ent_coef falls to 0
    ent_decay_share: float = 0.75  # share of the run by which it reaches 0
    max_grad_norm: float = 0.5
    update_epochs: int = 6
    minibatch_size: int = 512
    num_envs: int = 96
    horizon: int = 64
    reward_scale: float = 0.2
    critic_warmup: int = 4  # iterations with the cloned actor frozen
    bc_coef: float = 0.5  # pull towards the cloned policy, fades to 0
    traffic_opponents: int = 3
    solo_share: float = 0.25  # race-stage envs that stay solo to protect pace
    max_dnf: float = 0.05  # best.pt must not exceed this in evaluation
