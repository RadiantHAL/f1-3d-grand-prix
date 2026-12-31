"""Trackside barrier walls, concrete street walls, Tecpro safety walls, and catch fencing.

Safely clamps inner-curve barrier offsets against turning radius (1/|curvature|) so
barriers NEVER fold across tight chicanes or hairpins, snaps bases to local surface
elevation, and leaves clean flared openings strictly at pit-lane entry/exit.
"""
from __future__ import annotations

from geometry_engine import make_mesh_object
from banking_engine import lateral_z_offset


def safe_barrier_offset(f: dict, raw_off: float) -> float:
    """Clamp inward barrier offset on tight corners so offset curves never self-intersect."""
    min_clear = float(f["wl"]) + 1.1 if raw_off >= 0 else float(f["wr"]) + 1.1
    curv = float(f.get("curvature", 0.0))
    # Only clamp the INSIDE edge of the turn (same sign as signed curvature -> inside center)
    is_inside = (curv > 1e-4 and raw_off > 0) or (curv < -1e-4 and raw_off < 0)
    if not is_inside:
        return raw_off
    turn_radius = 1.0 / max(abs(curv), 1e-5)
    # Keep barrier comfortably outside the center of curvature (<= 0.62 * R)
    max_safe = max(min_clear, turn_radius * 0.62)
    mag = min(abs(raw_off), max_safe)
    return mag if raw_off >= 0 else -mag


def is_in_pit_opening(progress: float, pit_spec: dict | None) -> bool:
    """Return True if spline progress lies inside the valid pit-lane opening."""
    if not pit_spec:
        return False
    ep = float(pit_spec.get("entryProgress", 0.94)) % 1.0
    xp = float(pit_spec.get("exitProgress", 0.05)) % 1.0
    p = progress % 1.0
    if ep <= xp:
        return ep <= p <= xp
    return p >= ep or p <= xp


def _contiguous_spans(frames: list[dict], pit_spec: dict | None, on_pit_side: bool, closed: bool) -> list[tuple[int, int]]:
    """Return index spans [i_start, i_end) excluding the pit-lane opening on pit side."""
    n = len(frames)
    if not on_pit_side or not pit_spec or n < 4:
        return [(0, n)]
    keep = [not is_in_pit_opening(float(f.get("progress", i / n)), pit_spec) for i, f in enumerate(frames)]
    if all(keep):
        return [(0, n)]
    if not any(keep):
        return []
    spans: list[tuple[int, int]] = []
    start = None
    for i, k in enumerate(keep):
        if k and start is None:
            start = i
        elif not k and start is not None:
            if i - start >= 2:
                spans.append((start, i))
            start = None
    if start is not None and n - start >= 2:
        spans.append((start, n))
    return spans


def build_extruded_wall(
    frames: list[dict],
    offset_fn,
    height: float,
    thickness: float,
    closed: bool,
    material,
    name: str,
    i_start: int = 0,
    i_end: int | None = None,
    flare_ends: bool = False,
):
    if i_end is None:
        i_end = len(frames)
    sub = frames[i_start:i_end]
    if len(sub) < 2:
        return None
    local_closed = closed and i_start == 0 and i_end == len(frames)
    verts = []
    uvs = []
    faces = []
    m = len(sub)
    raw_offs = [safe_barrier_offset(f, float(offset_fn(f))) for f in sub]
    # Multi-pass wide smoothing eliminates abrupt hairpin barrier folds & diagonal normal skew
    smooth_offs = list(raw_offs)
    for _ in range(4):
        next_offs: list[float] = []
        for idx in range(m):
            if local_closed:
                vals = [smooth_offs[(idx + d) % m] for d in range(-4, 5)]
            else:
                lo = max(0, idx - 4)
                hi = min(m, idx + 5)
                vals = smooth_offs[lo:hi]
            f = sub[idx]
            min_clear = float(f["wl"]) + 1.1 if raw_offs[idx] >= 0 else float(f["wr"]) + 1.1
            sign_i = 1.0 if raw_offs[idx] >= 0 else -1.0
            # Never smooth inward inside road edge + 1.1m clearance OR past hairpin inner radius cap (0.62 * R)
            cand = sign_i * max(min_clear, abs(sum(vals) / len(vals)))
            next_offs.append(safe_barrier_offset(f, cand))
        smooth_offs = next_offs
    # Build initial 2D inner wall polyline, then smooth (x, y) to eliminate hairpin folds while clamping >= min_clear
    pts_in: list[tuple[float, float]] = []
    signs: list[float] = []
    min_clears: list[float] = []
    for idx, f in enumerate(sub):
        off = smooth_offs[idx]
        sign = 1.0 if off >= 0 else -1.0
        # Flare pit-opening end posts smoothly outward by +1.2m so no sharp edge faces traffic
        if flare_ends and not local_closed:
            if idx == 0 or idx == m - 1:
                off += sign * 1.2
            elif idx == 1 or idx == m - 2:
                off += sign * 0.45
        pts_in.append((f["x"] + f["nx"] * off, f["y"] + f["ny"] * off))
        signs.append(sign)
        min_clears.append(float(f["wl"]) + 1.0 if sign > 0 else float(f["wr"]) + 1.0)

    # 10 passes of 2D polyline smoothing with outward normal projection keeping clearance >= road_edge + 1.0m
    for _ in range(10):
        new_pts: list[tuple[float, float]] = []
        for idx in range(m):
            if not local_closed and (idx == 0 or idx == m - 1):
                new_pts.append(pts_in[idx])
                continue
            p_prev = pts_in[(idx - 1) % m]
            p_cur = pts_in[idx]
            p_next = pts_in[(idx + 1) % m]
            sx = 0.25 * p_prev[0] + 0.50 * p_cur[0] + 0.25 * p_next[0]
            sy = 0.25 * p_prev[1] + 0.50 * p_cur[1] + 0.25 * p_next[1]
            f = sub[idx]
            proj = (sx - f["x"]) * f["nx"] + (sy - f["y"]) * f["ny"]
            sgn = signs[idx]
            if sgn * proj < min_clears[idx]:
                fix = sgn * min_clears[idx] - proj
                sx += f["nx"] * fix
                sy += f["ny"] * fix
            new_pts.append((sx, sy))
        pts_in = new_pts

    for idx, f in enumerate(sub):
        ox_in, oy_in = pts_in[idx]
        sign = signs[idx]
        p_prev = pts_in[(idx - 1) % m] if (local_closed or idx > 0) else pts_in[idx]
        p_next = pts_in[(idx + 1) % m] if (local_closed or idx < m - 1) else pts_in[idx]
        tx_w = p_next[0] - p_prev[0]
        ty_w = p_next[1] - p_prev[1]
        tl_w = (tx_w * tx_w + ty_w * ty_w) ** 0.5 or 1.0
        # Outward normal from smoothed wall polyline itself so wall thickness never pinches or flips
        wnx, wny = -ty_w / tl_w, tx_w / tl_w
        ox_out = ox_in + wnx * (sign * thickness)
        oy_out = oy_in + wny * (sign * thickness)
        proj_off = (ox_in - f["x"]) * f["nx"] + (oy_in - f["y"]) * f["ny"]
        z_base = f["z"] + lateral_z_offset(proj_off, f["bank_rad"], f["camber_rad"])
        # Always ground into embankment down to min(centerline, banked edge) so raycasts at f["z"]+0.7m never pass beneath banked walls
        z_bot = min(f["z"] - 0.55, z_base - 0.55)
        z_top = max(f["z"] + height, z_base + height)
        s = f["s"] * 0.25
        verts.extend([
            (ox_in, oy_in, z_bot),
            (ox_in, oy_in, z_top),
            (ox_out, oy_out, z_top),
            (ox_out, oy_out, z_bot),
        ])
        uvs.extend([(s, 0.0), (s, 1.0), (s, 1.0), (s, 0.0)])
    segs = m if local_closed else m - 1
    for i in range(segs):
        a = i * 4
        b = ((i + 1) % m) * 4
        faces.append((a, b, b + 1, a + 1))
        faces.append((a + 1, b + 1, b + 2, a + 2))
        faces.append((a + 2, b + 2, b + 3, a + 3))
    return make_mesh_object(name, verts, faces, material, uvs)


def build_barriers(
    frames: list[dict],
    runoff: float,
    biome: str,
    closed: bool,
    mats: dict,
    pit_spec: dict | None = None,
) -> list:
    objs = []
    is_street = biome in ("street_harbour", "night_city")
    pit_side = (pit_spec or {}).get("side", "right")
    if is_street:
        wall_off = max(1.1, min(2.2, runoff))
        left_fn = lambda f: f["wl"] + wall_off
        right_fn = lambda f: -(f["wr"] + wall_off)
        fence_l_fn = lambda f: f["wl"] + wall_off + 0.30
        fence_r_fn = lambda f: -(f["wr"] + wall_off + 0.30)
        wall_h, wall_t, fence_h = 1.35, 0.55, 3.4
        left_name, right_name = "Barrier_Concrete_L", "Barrier_Concrete_R"
    else:
        left_fn = lambda f: f["wl"] + runoff
        right_fn = lambda f: -(f["wr"] + runoff)
        fence_l_fn = lambda f: f["wl"] + runoff + 0.32
        fence_r_fn = lambda f: -(f["wr"] + runoff + 0.32)
        wall_h, wall_t, fence_h = 1.20, 0.50, 3.2
        left_name, right_name = "Barrier_Wall_L", "Barrier_Wall_R"

    for side_label, on_pit, w_fn, f_fn, w_name, f_name in (
        ("L", pit_side == "left", left_fn, fence_l_fn, left_name, "Catch_Fence_L"),
        ("R", pit_side == "right", right_fn, fence_r_fn, right_name, "Catch_Fence_R"),
    ):
        spans = _contiguous_spans(frames, pit_spec, on_pit, closed)
        for s_idx, (i0, i1) in enumerate(spans):
            suffix = "" if len(spans) == 1 else f"_{s_idx + 1}"
            objs.append(
                build_extruded_wall(
                    frames, w_fn, wall_h, wall_t, closed, mats["Barrier_Wall"], f"{w_name}{suffix}", i0, i1, flare_ends=on_pit
                )
            )
            objs.append(
                build_extruded_wall(
                    frames, f_fn, fence_h, 0.14, closed, mats["Catch_Fence"], f"{f_name}{suffix}", i0, i1, flare_ends=on_pit
                )
            )
    return [o for o in objs if o is not None]
