"""Deterministic shared prop placement JSON for Three.js InstancedMesh rendering."""
import math
import random
from config import blender_to_three, deterministic_seed


def _frame_at_s(frames: list[dict], total_s: float, target_s: float, closed: bool) -> dict:
    if closed:
        target_s = target_s % total_s
    else:
        target_s = max(0.0, min(total_s, target_s))
    return min(frames, key=lambda fr: abs(fr["s"] - target_s))


def build_instances(frames: list[dict], data: dict, closed: bool) -> list[dict]:
    rng = random.Random(deterministic_seed(data["id"]))
    instances = []
    n = len(frames)
    biome = data.get("biome", "ardennes_forest")
    is_street = biome in ("street_harbour", "night_city")
    runoff = float(data.get("runoffMeters", 12.0))
    pit = data.get("pitLane")
    total_s = frames[-1]["s"] + (
        math.hypot(frames[0]["x"] - frames[-1]["x"], frames[0]["y"] - frames[-1]["y"]) if closed else 0.0
    )
    total_s = max(1.0, total_s)

    # 1. Trees / foliage spaced cleanly outside runoff & pit lane
    #    (Start/Finish 5-light gantry is exported as `startGantry` in *_meta.json since track_gantry.glb lives at /models/.)
    tree_step = 4 if biome in ("ardennes_forest", "finnish_forest", "british_moor") else 7
    for i in range(0, n, tree_step):
        f = frames[i]
        prog = f["progress"]
        if is_street and i % 18 != 0:
            continue
        yaw = math.atan2(f["tx"], -f["ty"])
        for side in (-1.0, 1.0):
            if pit and (prog > pit["entryProgress"] - 0.02 or prog < pit["exitProgress"] + 0.02):
                if (pit["side"] == "right" and side < 0) or (pit["side"] == "left" and side > 0):
                    continue
            jitter = rng.uniform(7.5, 22.0)
            dist = (f["wl"] if side > 0 else f["wr"]) + runoff + jitter
            sc = round(rng.uniform(0.85, 1.38), 2)
            instances.append({
                "propId": "track_trees",
                "pos": blender_to_three(f["x"] + f["nx"] * side * dist, f["y"] + f["ny"] * side * dist, f["z"] - 0.2),
                "rotY": round(yaw + rng.uniform(0, math.tau), 3),
                "scale": [sc, sc, sc],
            })

    # 3. Metric 150m / 100m / 50m braking marker boards before corners
    for c in data.get("corners", []):
        cs = float(c["progress"]) * total_s
        for dist_back in (150.0, 100.0, 50.0):
            f = _frame_at_s(frames, total_s, cs - dist_back, closed)
            lat = f["wl"] + (1.8 if is_street else 2.6)
            instances.append({
                "propId": "braking_board",
                "pos": blender_to_three(f["x"] + f["nx"] * lat, f["y"] + f["ny"] * lat, f["z"]),
                "rotY": round(math.atan2(f["tx"], -f["ty"]), 3),
                "scale": [1.0, 1.0, 1.0],
            })

    # 4. DRS activation boards
    for dz in data.get("drsZones", []):
        f = _frame_at_s(frames, total_s, float(dz["startProgress"]) * total_s, closed)
        lat = -(f["wr"] + (1.8 if is_street else 2.6))
        instances.append({
            "propId": "drs_board",
            "pos": blender_to_three(f["x"] + f["nx"] * lat, f["y"] + f["ny"] * lat, f["z"]),
            "rotY": round(math.atan2(f["tx"], -f["ty"]), 3),
            "scale": [1.0, 1.0, 1.0],
        })

    # 5. Circuit-only grandstands, floodlights & tyre walls snapped outside variable width + runoff
    if closed:
        for s_off in (-110.0, -55.0, 0.0, 55.0, 110.0):
            f = _frame_at_s(frames, total_s, s_off, True)
            side = 1.0 if (pit and pit["side"] == "right") else -1.0
            off = (f["wl"] if side > 0 else f["wr"]) + runoff + (6.0 if is_street else 13.0)
            instances.append({
                "propId": "grandstand",
                "pos": blender_to_three(f["x"] + f["nx"] * side * off, f["y"] + f["ny"] * side * off, f["z"]),
                "rotY": round(math.atan2(f["tx"], -f["ty"]) + (math.pi if side > 0 else 0.0), 3),
                "scale": [1.0, 1.0, 1.0],
            })
        for li in range(0, n, 24):
            f = frames[li]
            lat = f["wl"] + runoff + 4.5
            instances.append({
                "propId": "floodlight_tower",
                "pos": blender_to_three(f["x"] + f["nx"] * lat, f["y"] + f["ny"] * lat, f["z"]),
                "rotY": round(math.atan2(f["tx"], -f["ty"]), 3),
                "scale": [1.0, 1.0, 1.0],
            })
        for mi in range(18, n, 42):
            f = frames[mi]
            lat = -(f["wr"] + max(0.8, runoff - 0.8))
            instances.append({
                "propId": "tyre_wall",
                "pos": blender_to_three(f["x"] + f["nx"] * lat, f["y"] + f["ny"] * lat, f["z"]),
                "rotY": round(math.atan2(f["tx"], -f["ty"]), 3),
                "scale": [1.0, 1.0, 1.0],
            })

    # 6. Pit garages + pit_wall_pod.glb (1 per team stall, never blocking fast lane or garage doors)
    if pit:
        side = -1.0 if pit["side"] == "right" else 1.0
        boxes = pit.get("boxes") or []
        slot_count = max(11 if str(data.get("disciplines", ["F1"])[0]).upper() == "F1" else 8, len(boxes))
        pitch_m = float(pit.get("boxPitchMeters", 12.5))
        half_span = (slot_count - 1) * pitch_m * 0.5
        for slot in range(slot_count):
            s_pos = -half_span + slot * pitch_m
            f = _frame_at_s(frames, total_s, s_pos, closed)
            # Garage bay behind the 14 m pit apron
            g_off = (f["wl"] if side > 0 else f["wr"]) + 19.5
            instances.append({
                "propId": "pit_garage",
                "pos": blender_to_three(f["x"] + f["nx"] * side * g_off, f["y"] + f["ny"] * side * g_off, f["z"]),
                "rotY": round(math.atan2(f["tx"], -f["ty"]) + (0.0 if side > 0 else math.pi), 3),
                "scale": [1.0, 1.0, 1.0],
            })
            # Draco pit_wall_pod.glb atop the pit wall, outside the >= 4.5 m fast lane
            p_off = (f["wl"] if side > 0 else f["wr"]) + 2.0
            instances.append({
                "propId": "pit_wall_pod",
                "pos": blender_to_three(f["x"] + f["nx"] * side * p_off, f["y"] + f["ny"] * side * p_off, f["z"] + 1.05),
                "rotY": round(math.atan2(f["tx"], -f["ty"]) + (math.pi if side > 0 else 0.0), 3),
                "scale": [1.0, 1.0, 1.0],
            })

    return instances
