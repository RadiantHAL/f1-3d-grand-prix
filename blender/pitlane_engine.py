"""Real-world single pit-lane geometry (14 m FIA Fast+Working lane), dynamically spaced boxes & flush crew anchors."""
import math
from banking_engine import lateral_z_offset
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
    """Build ONE real-world 14 m FIA pit lane (>= 4.5 m fast lane) with evenly spaced, ground-snapped boxes."""
    if not pit_cfg:
        return [], None

    side = -1.0 if pit_cfg["side"] == "right" else 1.0
    discipline = str(pit_cfg.get("discipline", "f1")).lower()
    min_teams = 11 if discipline == "f1" else 8
    team_count = max(min_teams, int(pit_cfg.get("teamCount", 22 if discipline == "f1" else 16)))
    min_pitch_m = 12.0 if discipline in ("f1", "endurance") else 9.0
    box_pitch_m = max(min_pitch_m, float(pit_cfg.get("boxPitchMeters", 12.5 if discipline in ("f1", "endurance") else 9.5)))
    total_box_span = max(120.0, (team_count - 1) * box_pitch_m)
    back_box = total_box_span * 0.45
    fwd_box = total_box_span * 0.55

    pit_frames = _select_pit_frames(frames, back_m=back_box + 80.0, fwd_m=fwd_box + 80.0)
    box_frames = _select_pit_frames(frames, back_m=back_box, fwd_m=fwd_box)

    # 14 m FIA pit lane (4.8 m Fast Lane >= 4.5 m + 9.2 m Working Lane / apron), offset cleanly outside track edge
    inner_gap = 2.6
    fast_lane_w = max(4.5, 4.8)
    lane_w = 14.0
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
        lambda f: (f["wl"] + inner_gap + lane_w + 3.2) if side > 0 else -(f["wr"] + inner_gap + lane_w - 4.4),
        lambda f: (f["wl"] + inner_gap + lane_w - 4.4) if side > 0 else -(f["wr"] + inner_gap + lane_w + 3.2),
        0.025,
        0.025,
        False,
        mats["Track_PitBoxes"],
        "Track_PitBoxes",
        v_scale=0.25,
    )

    # Space all pit boxes evenly along box_frames arc length with flush lateral_z_offset height
    nb = len(box_frames)
    denom = max(1, team_count - 1)
    boxes_meta = []
    for slot in range(team_count):
        idx = int(round((slot / denom) * (nb - 1))) % nb
        f = box_frames[idx]
        lat = (f["wl"] + inner_gap + lane_w - 2.6) if side > 0 else -(f["wr"] + inner_gap + lane_w - 2.6)
        bx = f["x"] + f["nx"] * lat
        by = f["y"] + f["ny"] * lat
        bz = f["z"] + lateral_z_offset(lat, float(f.get("bank_rad", 0.0)), float(f.get("camber_rad", 0.0)))
        tx, ty, nx, ny = f["tx"], f["ty"], f["nx"], f["ny"]

        def anchor(fwd: float, right: float) -> list[float]:
            ax = bx + tx * fwd - nx * right
            ay = by + ty * fwd - ny * right
            return blender_to_three(ax, ay, bz)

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
        "fastLaneWidthMeters": fast_lane_w,
        "boxPitchMeters": box_pitch_m,
        "boxes": boxes_meta,
    }
    return [o for o in (lane, boxes_mesh) if o is not None], pit_meta
