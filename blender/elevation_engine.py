"""Elevation analysis and continuity metrics for DEM/SRTM-backed centerlines."""
import math


def analyze_elevation(samples: list, closed: bool) -> dict:
    n = len(samples)
    segs = n if closed else n - 1
    zs = [float(s[2]) for s in samples]
    max_step = 0.0
    max_grade = 0.0
    arc_len = 0.0
    for i in range(segs):
        a = samples[i]
        b = samples[(i + 1) % n]
        dx = float(b[0]) - float(a[0])
        dy = float(b[1]) - float(a[1])
        dz = float(b[2]) - float(a[2])
        hd = math.hypot(dx, dy) or 1e-6
        arc_len += math.sqrt(dx * dx + dy * dy + dz * dz)
        max_step = max(max_step, abs(dz))
        max_grade = max(max_grade, abs(dz) / hd * 100.0)

    return {
        "arcLengthM": arc_len,
        "minZ": min(zs),
        "maxZ": max(zs),
        "deltaM": max(zs) - min(zs),
        "maxSampleStepM": max_step,
        "maxGradePct": max_grade,
    }
