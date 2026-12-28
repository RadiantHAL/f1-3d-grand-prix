"""Spline frame computation, metric adaptive resampling, and racing-line dataset generation."""
import math
from config import blender_to_three


def _catmull_xy(p0, p1, p2, p3, t: float) -> tuple[float, float]:
    t2 = t * t
    t3 = t2 * t
    x = 0.5 * (
        (2.0 * p1[0])
        + (-p0[0] + p2[0]) * t
        + (2.0 * p0[0] - 5.0 * p1[0] + 4.0 * p2[0] - p3[0]) * t2
        + (-p0[0] + 3.0 * p1[0] - 3.0 * p2[0] + p3[0]) * t3
    )
    y = 0.5 * (
        (2.0 * p1[1])
        + (-p0[1] + p2[1]) * t
        + (2.0 * p0[1] - 5.0 * p1[1] + 4.0 * p2[1] - p3[1]) * t2
        + (-p0[1] + 3.0 * p1[1] - 3.0 * p2[1] + p3[1]) * t3
    )
    return x, y


def adaptive_resample_and_scale(
    raw_xyz: list[list[float]],
    official_length_m: float,
    closed: bool = True,
    corner_step_m: float = 2.6,
    straight_step_m: float = 7.0,
) -> tuple[list[list[float]], float, float]:
    """Scale XY strictly to metric FIA length (1 unit = 1 m) and adaptively resample along arc length.

    Returns (resampled_xyz, raw_length_m, scale_factor).
    """
    n_raw = len(raw_xyz)
    if n_raw < 4:
        return [list(p) for p in raw_xyz], 0.0, 1.0

    # 1. Deduplicate near-coincident raw points (< 0.5 m) then oversample Catmull-Rom (~1 m)
    clean_raw: list[list[float]] = []
    for p in raw_xyz:
        if not clean_raw or math.hypot(p[0] - clean_raw[-1][0], p[1] - clean_raw[-1][1]) >= 0.5:
            clean_raw.append(p)
    if closed and len(clean_raw) > 2 and math.hypot(clean_raw[0][0] - clean_raw[-1][0], clean_raw[0][1] - clean_raw[-1][1]) < 0.5:
        clean_raw.pop()
    raw_xyz = clean_raw
    n_raw = len(raw_xyz)

    dense_pts: list[list[float]] = []
    segs = n_raw if closed else n_raw - 1
    for i in range(segs):
        p0 = raw_xyz[(i - 1) % n_raw] if closed else raw_xyz[max(0, i - 1)]
        p1 = raw_xyz[i]
        p2 = raw_xyz[(i + 1) % n_raw]
        p3 = raw_xyz[(i + 2) % n_raw] if closed else raw_xyz[min(n_raw - 1, i + 2)]
        seg_len = math.hypot(p2[0] - p1[0], p2[1] - p1[1])
        sub = max(2, min(24, int(math.ceil(seg_len / 2.0))))
        for k in range(sub):
            x, y = _catmull_xy(p0, p1, p2, p3, k / sub)
            z = p1[2] + (p2[2] - p1[2]) * (k / sub)
            if not dense_pts or math.hypot(x - dense_pts[-1][0], y - dense_pts[-1][1]) >= 0.25:
                dense_pts.append([x, y, z])

    # 2. Measure raw metric length and scale uniformly to match official FIA length
    nd = len(dense_pts)
    cum = [0.0]
    for i in range(1, nd + (1 if closed else 0)):
        a = dense_pts[(i - 1) % nd]
        b = dense_pts[i % nd]
        cum.append(cum[-1] + math.hypot(b[0] - a[0], b[1] - a[1]))
    raw_len = cum[-1] or 1.0
    scale = official_length_m / raw_len

    scaled = [[p[0] * scale, p[1] * scale, p[2]] for p in dense_pts]
    scaled_cum = [c * scale for c in cum]
    total_len = scaled_cum[-1]

    # 3. Compute local curvature magnitude on scaled dense points
    curv = [0.0] * nd
    win = 4
    for i in range(nd):
        a = scaled[(i - win) % nd]
        b = scaled[i]
        c = scaled[(i + win) % nd]
        v1x, v1y = b[0] - a[0], b[1] - a[1]
        v2x, v2y = c[0] - b[0], c[1] - b[1]
        l1 = math.hypot(v1x, v1y) or 1e-6
        l2 = math.hypot(v2x, v2y) or 1e-6
        cross = (v1x * v2y - v1y * v2x) / (l1 * l2)
        dot = max(-1.0, min(1.0, (v1x * v2x + v1y * v2y) / (l1 * l2)))
        curv[i] = abs(math.atan2(cross, dot)) / ((l1 + l2) * 0.5)

    # 4. Adaptive arc-length walk: 2.6 m in hairpins/chicanes, 7.0 m on straights (no sliver closing segment)
    out: list[list[float]] = []
    s = 0.0
    idx = 0
    while s < total_len - 1e-3:
        while idx + 1 < nd and scaled_cum[idx + 1] < s:
            idx += 1
        s0 = scaled_cum[idx]
        s1 = scaled_cum[idx + 1] if idx + 1 < len(scaled_cum) else total_len
        t = (s - s0) / max(1e-6, s1 - s0)
        a = scaled[idx]
        b = scaled[(idx + 1) % nd]
        k = curv[idx]
        ck = max(0.0, min(1.0, (k - 0.002) / 0.020))
        step = straight_step_m * (1.0 - ck) + corner_step_m * ck
        if closed and out and (total_len - s) < step * 0.65:
            break
        pt = [
            a[0] + (b[0] - a[0]) * t,
            a[1] + (b[1] - a[1]) * t,
            a[2] + (b[2] - a[2]) * t,
        ]
        if not out or math.hypot(pt[0] - out[-1][0], pt[1] - out[-1][1]) >= max(1.4, step * 0.55):
            out.append(pt)
        s += step

    if closed and len(out) > 2 and math.hypot(out[0][0] - out[-1][0], out[0][1] - out[-1][1]) < 1.5:
        out.pop()
    return out, raw_len, scale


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


def build_racing_line(frames: list[dict], closed: bool, max_samples: int = 220) -> list[dict]:
    """Generate dense racing-line dataset: position, tangent, curvature, recommended speed, braking/accel refs."""
    n = len(frames)
    step = max(1, n // max_samples)
    out = []
    for i in range(0, n, step):
        f = frames[i]
        nxt = frames[(i + 4) % n] if closed else frames[min(n - 1, i + 4)]
        k_abs = abs(f["curvature"])
        k_ahead = abs(nxt["curvature"])
        is_gravel = f["surface"] == "gravel"
        a_lat = 11.0 if is_gravel else 30.0
        v_max_kmh = 175.0 if is_gravel else 335.0
        v_rec = math.sqrt(a_lat / max(k_abs, 1e-4)) * 3.6
        rec_kmh = round(min(v_max_kmh, max(65.0, v_rec)), 1)
        braking = k_ahead > k_abs * 1.35 and k_ahead > 0.008
        accel = k_abs < 0.005 and not braking
        # Shift racing line mildly toward the inside apex of corners
        apex_shift = max(-1.0, min(1.0, f["curvature"] * 65.0)) * min(f["wl"], f["wr"]) * 0.45
        out.append({
            "p": round(f["progress"], 4),
            "pos": blender_to_three(f["x"] + f["nx"] * apex_shift, f["y"] + f["ny"] * apex_shift, f["z"]),
            "tangent": blender_to_three(f["tx"], f["ty"], 0.0),
            "curvature": round(f["curvature"], 5),
            "recommendedSpeedKmh": rec_kmh,
            "brakingRef": bool(braking),
            "accelRef": bool(accel),
            "sectorId": f["sector"],
        })
    return out
