"""Procedural 3D kerb geometry following road curvature and banking."""
from geometry_engine import build_ribbon


def build_kerbs(frames: list[dict], closed: bool, mats: dict) -> list:
    kerb_l = build_ribbon(
        frames,
        lambda f: f["wl"] + 0.95,
        lambda f: f["wl"],
        0.045,
        0.0,
        closed,
        mats["Track_Kerb_L"],
        "Track_Kerb_L",
        v_scale=0.55,
    )
    kerb_r = build_ribbon(
        frames,
        lambda f: -f["wr"],
        lambda f: -(f["wr"] + 0.95),
        0.0,
        0.045,
        closed,
        mats["Track_Kerb_R"],
        "Track_Kerb_R",
        v_scale=0.55,
    )
    return [k for k in (kerb_l, kerb_r) if k is not None]
