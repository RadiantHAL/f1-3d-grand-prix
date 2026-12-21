"""Curriculum progression & self-play opponent pool management."""
from __future__ import annotations

from dataclasses import dataclass
from typing import Dict, List

from .config import CURRICULUM_STAGES, CurriculumStage


@dataclass
class EvalMetrics:
    avg_reward: float
    completion_rate: float
    avg_lap_time: float
    best_lap_time: float
    collision_rate: float
    offtrack_rate: float
    overtaking_success: float


class CurriculumManager:
    def __init__(self, start_stage: int = 1) -> None:
        self.stage_id = max(1, min(len(CURRICULUM_STAGES), start_stage))
        self.opponent_pool: List[float] = [0.45, 0.60, 0.72, 0.85, 0.94]

    @property
    def current(self) -> CurriculumStage:
        return CURRICULUM_STAGES[self.stage_id - 1]

    def can_advance(self, m: EvalMetrics) -> bool:
        s = self.current
        if self.stage_id >= len(CURRICULUM_STAGES):
            return False
        return (
            m.completion_rate >= s.target_completion_rate
            and m.avg_reward >= s.target_avg_reward
            and m.collision_rate <= s.max_collision_rate
            and m.offtrack_rate <= s.max_offtrack_rate
        )

    def try_advance(self, m: EvalMetrics) -> bool:
        if self.can_advance(m):
            self.stage_id += 1
            return True
        return False

    def sample_opponent_skills(self, count: int) -> List[float]:
        if count <= 0:
            return []
        out: List[float] = []
        for i in range(count):
            out.append(self.opponent_pool[i % len(self.opponent_pool)])
        return out

    def status_dict(self) -> Dict[str, object]:
        return {
            "stage_id": self.stage_id,
            "stage_name": self.current.name,
            "total_stages": len(CURRICULUM_STAGES),
        }
