"""Simplified physics-only collision meshes exported separately from visual GLBs."""
from barrier_engine import build_extruded_wall
from geometry_engine import build_ribbon


def build_circuit_collision(frames: list[dict], runoff: float, closed: bool, mats: dict) -> list:
    objs = [
        build_ribbon(frames, lambda f: f["wl"] + runoff, lambda f: -(f["wr"] + runoff), 0.0, 0.0, closed, mats["Track_Collision"], "Track_Collision", 0.1),
        build_extruded_wall(frames, lambda f: f["wl"] + runoff, 1.5, 0.5, closed, mats["Track_Collision"], "Barrier_Collision_L"),
        build_extruded_wall(frames, lambda f: -(f["wr"] + runoff), 1.5, 0.5, closed, mats["Track_Collision"], "Barrier_Collision_R"),
    ]
    return [o for o in objs if o is not None]
