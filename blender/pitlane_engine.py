"""Real-world single pit-lane geometry, 22 pit boxes, and crew mechanic animation anchors."""
from config import blender_to_three
from geometry_engine import build_ribbon


def build_pitlane(frames: list[dict], pit_cfg: dict | None, mats: dict) -> tuple[list, dict | None]:
    """Build ONE real-world pit lane on pit_cfg['side'] (never invents a second parallel lane)."""
    if not pit_cfg:
        return [], None

    side = -1.0 if pit_cfg["side"] == "right" else 1.0
    n = len(frames)
    pit_frames = frames[-16:] + frames[:16]

    lane = build_ribbon(
        pit_frames,
        lambda f: (f["wl"] + 14.5) if side > 0 else -(f["wr"] + 8.5),
        lambda f: (f["wl"] + 8.5) if side > 0 else -(f["wr"] + 14.5),
        0.015,
        0.015,
        False,
        mats["Track_PitLane"],
        "Track_PitLane",
        v_scale=0.16,
    )
    boxes_mesh = build_ribbon(
        frames[:22],
        lambda f: (f["wl"] + 17.0) if side > 0 else -(f["wr"] + 14.5),
        lambda f: (f["wl"] + 14.5) if side > 0 else -(f["wr"] + 17.0),
        0.025,
        0.025,
        False,
        mats["Track_PitBoxes"],
        "Track_PitBoxes",
        v_scale=0.25,
    )

    boxes_meta = []
    for slot in range(22):
        f = frames[slot % n]
        lat = (f["wl"] + 12.0) if side > 0 else -(f["wr"] + 12.0)
        bx = f["x"] + f["nx"] * lat
        by = f["y"] + f["ny"] * lat
        bz = f["z"]
        tx, ty, nx, ny = f["tx"], f["ty"], f["nx"], f["ny"]

        def anchor(fwd: float, right: float) -> list[float]:
            return blender_to_three(bx + tx * fwd - nx * right, by + ty * fwd - ny * right, bz)

        boxes_meta.append({
            "box": slot + 1,
            "pos": blender_to_three(bx, by, bz),
            "forward": blender_to_three(tx, ty, 0.0),
            "crewAnchors": {
                "FL": anchor(1.65, -1.9),
                "FR": anchor(1.65, 1.9),
                "RL": anchor(-1.45, -1.9),
                "RR": anchor(-1.45, 1.9),
                "frontJack": anchor(3.6, 0.0),
                "rearJack": anchor(-3.3, 0.0),
                "release": anchor(4.3, 0.9),
            },
        })

    pit_meta = {
        "side": pit_cfg["side"],
        "entryProgress": pit_cfg["entryProgress"],
        "exitProgress": pit_cfg["exitProgress"],
        "speedLimitKmh": pit_cfg["speedLimitKmh"],
        "boxes": boxes_meta,
    }
    return [o for o in (lane, boxes_mesh) if o is not None], pit_meta
