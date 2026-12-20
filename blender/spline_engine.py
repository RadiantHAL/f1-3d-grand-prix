"""Spline frame computation, arc-length tracking, and racing-line dataset generation."""
import math
from config import blender_to_three


def compute_frames(samples: list, closed: bool) -> list[dict]:
    """Build tangent/normal/banking/distance frames from track_data sample rows."""
    n = len(samples)
    frames = []
    cum_s = 0.0
    for i in range(n):
        p = samples[i]
        p_prev = samples[(i - 1) % n] if closed else samples[max(0, i - 1)]
        p_next = samples[(i + 1) % n] if closed else samples[min(n - 1, i + 1)]
        dx = float(p_next[0]) - float(p_prev[0])
        dy = float(p_next[1]) - float(p_prev[1])
        ll = math.hypot(dx, dy) or 1e-6
        tx, ty = dx / ll, dy / ll
        nx, ny = -ty, tx  # left normal in Blender XY

        # Signed local curvature
        v1x, v1y = float(p[0]) - float(p_prev[0]), float(p[1]) - float(p_prev[1])
        v2x, v2y = float(p_next[0]) - float(p[0]), float(p_next[1]) - float(p[1])
        l1 = math.hypot(v1x, v1y) or 1e-6
        l2 = math.hypot(v2x, v2y) or 1e-6
        cross = (v1x * v2y - v1y * v2x) / (l1 * l2)
        dot = max(-1.0, min(1.0, (v1x * v2x + v1y * v2y) / (l1 * l2)))
        curvature = math.atan2(cross, dot) / ((l1 + l2) * 0.5)

        if i > 0:
            pp = samples[i - 1]
            cum_s += math.sqrt(
                (float(p[0]) - float(pp[0])) ** 2
                + (float(p[1]) - float(pp[1])) ** 2
                + (float(p[2]) - float(pp[2])) ** 2
            )

        frames.append({
            "x": float(p[0]),
            "y": float(p[1]),
            "z": float(p[2]),
            "tx": tx,
            "ty": ty,
            "nx": nx,
            "ny": ny,
            "wl": float(p[3]),
            "wr": float(p[4]),
            "camber_rad": math.radians(float(p[5])),
            "bank_rad": math.radians(float(p[6])),
            "kerb_l": int(p[7]),
            "kerb_r": int(p[8]),
            "surface": str(p[9]),
            "sector": int(p[10]),
            "drs": int(p[11]),
            "curvature": curvature,
            "s": cum_s,
            "progress": (i / n) if closed else (i / max(1, n - 1)),
        })
    return frames


def build_racing_line(frames: list[dict], closed: bool, max_samples: int = 160) -> list[dict]:
    """Generate racing-line dataset: position, tangent, curvature, recommended speed, braking/accel refs."""
    n = len(frames)
    step = max(1, n // max_samples)
    out = []
    for i in range(0, n, step):
        f = frames[i]
        nxt = frames[(i + 3) % n] if closed else frames[min(n - 1, i + 3)]
        k_abs = abs(f["curvature"])
        k_ahead = abs(nxt["curvature"])
        # Estimate recommended speed from lateral grip budget (a_lat ~ 32 m/s^2 for F1, capped 335 km/h)
        is_gravel = f["surface"] == "gravel"
        a_lat = 11.0 if is_gravel else 30.0
        v_max_kmh = 175.0 if is_gravel else 335.0
        v_rec = math.sqrt(a_lat / max(k_abs, 1e-4)) * 3.6
        rec_kmh = round(min(v_max_kmh, max(65.0, v_rec)), 1)
        braking = k_ahead > k_abs * 1.35 and k_ahead > 0.008
        accel = k_abs < 0.005 and not braking
        out.append({
            "p": round(f["progress"], 4),
            "pos": blender_to_three(f["x"], f["y"], f["z"]),
            "tangent": blender_to_three(f["tx"], f["ty"], 0.0),
            "curvature": round(f["curvature"], 5),
            "recommendedSpeedKmh": rec_kmh,
            "brakingRef": bool(braking),
            "accelRef": bool(accel),
            "sectorId": f["sector"],
        })
    return out
