"""Lateral road camber and corner banking offset math with helical transitions."""
import math


def lateral_z_offset(offset: float, bank_rad: float, camber_rad: float = 0.0) -> float:
    """Compute vertical offset at lateral distance `offset` from centerline."""
    return math.sin(bank_rad) * offset - abs(offset) * math.tan(camber_rad)


def _helical_weight(s: float, s_start: float, s_end: float, total_len: float, trans_m: float = 45.0) -> float:
    """Smooth C1/C2 S-curve transition (30–60 m helical ramp) into and out of a banked zone."""
    # Wrap arc-length distances cleanly around total_len
    if s_end >= s_start:
        in_zone = s_start <= s <= s_end
        dist_in = s - s_start
        dist_out = s_end - s
    else:
        in_zone = s >= s_start or s <= s_end
        dist_in = (s - s_start) if s >= s_start else (total_len - s_start + s)
        dist_out = (s_end - s) if s <= s_end else (total_len - s + s_end)
    if not in_zone:
        return 0.0
    span = dist_in + dist_out
    eff_t = min(trans_m, max(12.0, span * 0.35))
    edge = min(dist_in, dist_out)
    if edge >= eff_t:
        return 1.0
    t = max(0.0, min(1.0, edge / eff_t))
    return t * t * t * (t * (t * 6.0 - 15.0) + 10.0)  # smootherstep (C2)


def apply_banking_and_camber(
    frames: list[dict],
    banking_zones: list[list[float]] | None = None,
    default_camber_deg: float = 2.0,
    closed: bool = True,
    transition_m: float = 45.0,
) -> None:
    """Assign per-frame drainage camber and smooth helical corner banking (`bank_rad`, `camber_rad`)."""
    n = len(frames)
    if n == 0:
        return
    total_len = frames[-1]["s"] if not closed else (
        frames[-1]["s"]
        + math.hypot(frames[0]["x"] - frames[-1]["x"], frames[0]["y"] - frames[-1]["y"])
    )
    total_len = max(total_len, 1.0)
    zones = banking_zones or []

    for f in frames:
        s = f["s"]
        bank_deg = 0.0
        for z in zones:
            p0, p1, deg = float(z[0]), float(z[1]), float(z[2])
            w = _helical_weight(s, p0 * total_len, p1 * total_len, total_len, transition_m)
            if w > 0.0:
                if abs(deg * w) > abs(bank_deg):
                    bank_deg = deg * w
        # Subtle crown drainage camber on straights; fade camber cleanly inside heavily banked corners
        camber_fade = max(0.0, 1.0 - abs(bank_deg) / 6.0)
        f["bank_rad"] = math.radians(bank_deg)
        f["camber_rad"] = math.radians(default_camber_deg * camber_fade)
