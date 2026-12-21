from dataclasses import dataclass, field
from typing import Dict, List, Literal

VehicleCategory = Literal["f1", "gt", "rally", "nascar"]

OBS_DIM = 42
ACTION_DIM = 4  # [steer (-1..1), throttle (0..1), brake (0..1), ers_deploy (0..1)]

VEHICLE_PROFILES: Dict[VehicleCategory, Dict[str, float]] = {
    "f1": {
        "max_speed_ms": 96.0,
        "accel_ms2": 18.5,
        "brake_ms2": 38.0,
        "grip_base": 1.65,
        "downforce": 0.95,
        "turn_rate": 1.45,
        "tyre_wear_rate": 1.15,
    },
    "gt": {
        "max_speed_ms": 79.0,
        "accel_ms2": 13.0,
        "brake_ms2": 26.0,
        "grip_base": 1.28,
        "downforce": 0.52,
        "turn_rate": 1.18,
        "tyre_wear_rate": 0.72,
    },
    "rally": {
        "max_speed_ms": 62.0,
        "accel_ms2": 12.2,
        "brake_ms2": 20.0,
        "grip_base": 0.98,
        "downforce": 0.25,
        "turn_rate": 1.38,
        "tyre_wear_rate": 0.85,
    },
    "nascar": {
        "max_speed_ms": 91.0,
        "accel_ms2": 11.5,
        "brake_ms2": 22.0,
        "grip_base": 1.18,
        "downforce": 0.42,
        "turn_rate": 0.95,
        "tyre_wear_rate": 0.90,
    },
}


@dataclass(frozen=True)
class CurriculumStage:
    stage_id: int
    name: str
    description: str
    opponents: int
    weather: str
    track_width_scale: float
    target_completion_rate: float
    target_avg_reward: float
    max_collision_rate: float
    max_offtrack_rate: float


CURRICULUM_STAGES: List[CurriculumStage] = [
    CurriculumStage(1, "Basic Vehicle Control", "Smooth steering, throttle, and braking on open straights/sweeps.", 0, "dry", 1.35, 0.70, 5.0, 0.25, 0.30),
    CurriculumStage(2, "Racing Line Following", "Minimize lateral offset along the ideal racing line.", 0, "dry", 1.18, 0.78, 12.0, 0.20, 0.22),
    CurriculumStage(3, "Braking & Acceleration", "Optimize braking points and clean corner exits.", 0, "dry", 1.10, 0.82, 18.0, 0.18, 0.18),
    CurriculumStage(4, "Cornering & Speed Optimization", "High-speed sweeps, chicanes, and hairpins at grip limit.", 0, "dry", 1.00, 0.85, 24.0, 0.15, 0.15),
    CurriculumStage(5, "Full Circuit Completion", "Complete clean consecutive laps without leaving track.", 0, "dry", 1.00, 0.90, 32.0, 0.10, 0.10),
    CurriculumStage(6, "Tyre & Fuel Management", "Balance lap pace with tyre degradation and fuel budget.", 0, "dry", 1.00, 0.90, 36.0, 0.10, 0.08),
    CurriculumStage(7, "Wet-Weather Racing", "Adapt braking and steering to damp/wet low-grip surfaces.", 0, "wet", 1.00, 0.86, 28.0, 0.12, 0.12),
    CurriculumStage(8, "Wheel-to-Wheel Racing", "Share track space safely with slower/equal AI traffic.", 4, "dry", 1.00, 0.86, 34.0, 0.12, 0.10),
    CurriculumStage(9, "Overtaking & Defending", "Attack ahead cleanly and defend inside lines.", 6, "dry", 1.00, 0.88, 40.0, 0.10, 0.08),
    CurriculumStage(10, "Complete Race Simulations", "Full grid, changing weather, tyre strategy, self-play.", 10, "mixed", 1.00, 0.92, 46.0, 0.08, 0.06),
]


@dataclass
class PPOConfig:
    category: VehicleCategory = "f1"
    obs_dim: int = OBS_DIM
    action_dim: int = ACTION_DIM
    hidden_size: int = 128
    lr: float = 3e-4
    gamma: float = 0.99
    gae_lambda: float = 0.95
    clip_eps: float = 0.2
    vf_coef: float = 0.5
    ent_coef: float = 0.01
    max_grad_norm: float = 0.5
    update_epochs: int = 6
    batch_size: int = 128
    rollout_steps: int = 1024
    num_envs: int = 4
    seed: int = 42
    max_episode_steps: int = 1200
    eval_episodes: int = 5
    save_dir: str = "rl_ai/models"
    runs_dir: str = "rl_ai/runs"
    extra: Dict[str, float] = field(default_factory=dict)
