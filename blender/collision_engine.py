"""1:1 variable-width, elevated, cambered physics-only collision meshes exported separately.

Tightened tolerance (3 cm, 20 m max segment) eliminates floating wheels, sinking tyres,
and seam-bouncing across steep hills like Eau Rouge/Raidillon and Beau Rivage.
"""
import math

from banking_engine import lateral_z_offset
from barrier_engine import _contiguous_spans, build_extruded_wall, safe_barrier_offset
from geometry_engine import build_ribbon

TOLERANCE_M = 0.03
MAX_SEGMENT_M = 20.0
WALL_HEIGHT_M = 1.5
WALL_THICKNESS_M = 0.5


def _profile(f: dict, runoff: float) -> list[tuple]:
    """The points this station contributes: across the variable-width road, then both walls."""
    def at(off: float, dz: float) -> tuple:
        return (f["x"] + f["nx"] * off, f["y"] + f["ny"] * off, f["z"] + dz)

    left, right = f["wl"] + runoff, -(f["wr"] + runoff)
    a = at(left, lateral_z_offset(left, f["bank_rad"], f["camber_rad"]))
    b = at(right, lateral_z_offset(right, f["bank_rad"], f["camber_rad"]))
    road = [tuple(a[k] + (b[k] - a[k]) * t for k in range(3)) for t in (0.0, 0.25, 0.5, 0.75, 1.0)]
    walls = []
    for edge, sign in ((left, 1.0), (right, -1.0)):
        walls += [at(edge, -0.55), at(edge, WALL_HEIGHT_M), at(edge + sign * WALL_THICKNESS_M, WALL_HEIGHT_M)]
    return road + walls


def _distance(p: tuple, a: tuple, b: tuple) -> float:
    ab = [b[k] - a[k] for k in range(3)]
    ap = [p[k] - a[k] for k in range(3)]
    length2 = sum(v * v for v in ab)
    t = max(0.0, min(1.0, sum(ap[k] * ab[k] for k in range(3)) / length2)) if length2 else 0.0
    return math.sqrt(sum((ap[k] - ab[k] * t) ** 2 for k in range(3)))


def simplify_frames(frames: list[dict], runoff: float, closed: bool, tolerance: float = TOLERANCE_M) -> list[dict]:
    """Greedy station reduction preserving elevation, banking & variable width within `tolerance`."""
    if len(frames) < 3:
        return frames
    path = frames + [frames[0]] if closed else frames
    profiles = [_profile(f, runoff) for f in path]

    def fits(i: int, j: int) -> bool:
        if math.dist(profiles[i][2], profiles[j][2]) > MAX_SEGMENT_M:
            return False
        twist = (profiles[i][0][2] - profiles[i][4][2]) - (profiles[j][0][2] - profiles[j][4][2])
        if j > i + 1 and abs(twist) / 2 > tolerance:
            return False
        return all(
            _distance(p, a, b) <= tolerance
            for m in range(i + 1, j)
            for p, a, b in zip(profiles[m], profiles[i], profiles[j])
        )

    keep, i = [0], 0
    while i < len(path) - 1:
        j = i + 1
        while j + 1 < len(path) and fits(i, j + 1):
            j += 1
        keep.append(j)
        i = j
    if closed:
        keep = keep[:-1]
    return [path[k] for k in keep]


def build_circuit_collision(
    frames: list[dict],
    runoff: float,
    closed: bool,
    mats: dict,
    tolerance: float = TOLERANCE_M,
    pit_spec: dict | None = None,
) -> list:
    if tolerance > 0:
        frames = simplify_frames(frames, runoff, closed, tolerance)
    material = mats["Track_Collision"]
    pit_side = (pit_spec or {}).get("side", "right")

    objs = [
        build_ribbon(frames, lambda f: f["wl"] + runoff, lambda f: -(f["wr"] + runoff), 0.0, 0.0, closed, material, "Track_Collision", 0.1),
    ]
    for on_pit, offset_fn, name in (
        (pit_side == "left", lambda f: safe_barrier_offset(f, f["wl"] + runoff), "Barrier_Collision_L"),
        (pit_side == "right", lambda f: safe_barrier_offset(f, -(f["wr"] + runoff)), "Barrier_Collision_R"),
    ):
        spans = _contiguous_spans(frames, pit_spec, on_pit, closed)
        for s_idx, (i0, i1) in enumerate(spans):
            suffix = "" if len(spans) == 1 else f"_{s_idx + 1}"
            objs.append(
                build_extruded_wall(frames, offset_fn, WALL_HEIGHT_M, WALL_THICKNESS_M, closed, material, f"{name}{suffix}", i0, i1, flare_ends=on_pit)
            )
    return [o for o in objs if o is not None]
