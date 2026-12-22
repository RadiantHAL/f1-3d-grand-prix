"""Driver personality reward profiles for Autonomous Racing AI (PPO)."""
from __future__ import annotations

from dataclasses import dataclass
from typing import Dict


@dataclass(frozen=True)
class PersonalityWeights:
    id: str
    label: str
    progress_mult: float
    line_mult: float
    smooth_penalty_mult: float
    slip_penalty_mult: float
    overtake_mult: float
    collision_penalty_mult: float
    offtrack_penalty_mult: float
    wet_bonus_mult: float


PERSONALITIES: Dict[str, PersonalityWeights] = {
    "aggressive": PersonalityWeights("aggressive", "Aggressive Driver", 1.25, 0.85, 0.65, 0.70, 1.80, 0.90, 0.95, 1.00),
    "defensive": PersonalityWeights("defensive", "Defensive Driver", 1.00, 1.10, 1.10, 1.05, 0.85, 1.60, 1.20, 1.00),
    "balanced": PersonalityWeights("balanced", "Balanced Driver", 1.00, 1.00, 1.00, 1.00, 1.00, 1.00, 1.00, 1.00),
    "smooth": PersonalityWeights("smooth", "Smooth Driver", 0.98, 1.25, 2.00, 1.70, 0.90, 1.20, 1.25, 1.05),
    "qualifying": PersonalityWeights("qualifying", "Qualifying Specialist", 1.35, 1.15, 0.90, 0.80, 0.60, 1.00, 1.30, 1.00),
    "wet_specialist": PersonalityWeights("wet_specialist", "Wet Weather Specialist", 1.05, 1.20, 1.35, 1.50, 1.00, 1.25, 1.35, 1.60),
    "tyre_manager": PersonalityWeights("tyre_manager", "Tyre Management Specialist", 0.95, 1.15, 1.60, 2.20, 0.85, 1.20, 1.15, 1.00),
    "champion": PersonalityWeights("champion", "Experienced Champion", 1.20, 1.25, 1.25, 1.30, 1.45, 1.50, 1.40, 1.25),
}


def get_personality(name: str = "balanced") -> PersonalityWeights:
    return PERSONALITIES.get(name, PERSONALITIES["balanced"])
