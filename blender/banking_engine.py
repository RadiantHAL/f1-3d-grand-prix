"""Lateral road camber and corner banking offset math."""
import math


def lateral_z_offset(offset: float, bank_rad: float, camber_rad: float = 0.0) -> float:
    """Compute vertical offset at lateral distance `offset` from centerline."""
    return math.sin(bank_rad) * offset - abs(offset) * math.tan(camber_rad)
