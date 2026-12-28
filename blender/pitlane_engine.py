"""Real-world single pit-lane geometry (13 m FIA Fast+Working lane), 22 pit boxes & crew anchors."""
import math
from config import blender_to_three
from geometry_engine import build_ribbon


def _select_pit_frames(frames: list[dict], back_m: float = 140.0, fwd_m: float = 180.0) -> list[dict]:
    """Select pit-lane frames by real metric arc length (adaptive-sampling safe)."""
    n = len(frames)
    if n < 4:
        return frames
    total_s = frames[-1]["s"] + max(0.1, math.hypot(frames[0]["x"] - frames[-1]["x"], frames[0]["y"] - frames[-1]["y"]))
    tail = [f for f in frames if (total_s - f["s"]) <= back_m]
    head = [f for f in frames if f["s"] <= fwd_m]
    combined = tail + head
    return combined if len(combined) >= 4 else frames[-16:] + frames[:16]


def build_pitlane(frames: list[dict], pit_cfg: dict | None, mats: dict) -> tuple[list, dict | None]:
    """Build ONE real-world 13 m FIA pit lane on pit_cfg['side'] with 22 spaced boxes."""
    if not pit_cfg:
        return [], None

    side = -1.0 if pit_cfg["side"] == "right" else 1.0
    n = len(frames)
    pit_frames = _select_pit_frames(frames, back_m=150.0, fwd_m=185.0)
    box_frames = _select_pit_frames(frames, back_m=70.0, fwd_m=110.0)

    # 13 m FIA pit lane (Fast Lane + Working Lane), offset cleanly outside main track edge
    inner_gap = 2.6
    lane_w = 13.0
    lane = build_ribbon(
        pit_frames,
        lambda f: (f["wl"] + inner_gap + lane_w) if side > 0 else -(f["wr"] + inner_gap),
        lambda f: (f["wl"] + inner_gap) if side > 0 else -(f["wr"] + inner_gap + lane_w),
        0.015,
        0.015,
        False,
        mats["Track_PitLane"],
        "Track_PitLane",
        v_scale=0.16,
    )
    boxes_mesh = build_ribbon(
        box_frames,
        lambda f: (f["wl"] + inner_gap + lane_w + 3.2) if side > 0 else -(f["wr"] + inner_gap + lane_w - 4.0),
        lambda f: (f["wl"] + inner_gap + lane_w - 4.0) if side > 0 else -(f["wr"] + inner_gap + lane_w + 3.2),
        0.025,
        0.025,
        False,
        mats["Track_PitBoxes"],
        "Track_PitBoxes",
        v_scale=0.25,
    )

    # Space 22 pit boxes evenly (~8 m apart) along box_frames arc length
    nb = len(box_frames)
    boxes_meta = []
    for slot in range(22):
        idx = int(round((slot / 21.0) * (nb - 1))) % nb
        f = box_frames[idx]
        lat = (f["wl"] + inner_gap + lane_w - 2.4) if side > 0 else -(f["wr"] + inner_gap + lane_w - 2.4)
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
        "widthMeters": lane_w,
        "boxes": boxes_meta,
    }
    return [o for o in (lane, boxes_mesh) if o is not None], pit_meta
