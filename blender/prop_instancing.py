"""Deterministic shared prop placement JSON for Three.js InstancedMesh rendering."""
import math
import random
from config import blender_to_three, deterministic_seed


def build_instances(frames: list[dict], data: dict, closed: bool) -> list[dict]:
    rng = random.Random(deterministic_seed(data["id"]))
    instances = []
    n = len(frames)
    biome = data.get("biome", "ardennes_forest")
    runoff = float(data.get("runoffMeters", 12.0))
    pit = data.get("pitLane")

    # Trees / foliage
    tree_step = 4 if biome in ("ardennes_forest", "finnish_forest") else 7
    for i in range(0, n, tree_step):
        f = frames[i]
        prog = f["progress"]
        if biome == "street_harbour" and i % 18 != 0:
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

    # Braking marker boards before corners
    for c in data.get("corners", []):
        idx = int(c["progress"] * (n - 1)) % n
        for back in (12, 6):
            bi = (idx - back) % n if closed else max(0, idx - back)
            f = frames[bi]
            instances.append({
                "propId": "braking_board",
                "pos": blender_to_three(f["x"] + f["nx"] * (f["wl"] + 2.2), f["y"] + f["ny"] * (f["wl"] + 2.2), f["z"]),
                "rotY": round(math.atan2(f["tx"], -f["ty"]), 3),
                "scale": [1.0, 1.0, 1.0],
            })

    # DRS activation boards
    for dz in data.get("drsZones", []):
        bi = int(dz["startProgress"] * (n - 1)) % n
        f = frames[bi]
        instances.append({
            "propId": "drs_board",
            "pos": blender_to_three(f["x"] - f["nx"] * (f["wr"] + 2.6), f["y"] - f["ny"] * (f["wr"] + 2.6), f["z"]),
            "rotY": round(math.atan2(f["tx"], -f["ty"]), 3),
            "scale": [1.0, 1.0, 1.0],
        })

    # Circuit-only grandstands, floodlights, marshal posts & pit garages
    if closed:
        for gi in (0, 6, 12, n - 12, n - 6):
            f = frames[gi % n]
            side = 1.0 if (pit and pit["side"] == "right") else -1.0
            off = (f["wl"] if side > 0 else f["wr"]) + runoff + 12.0
            instances.append({
                "propId": "grandstand",
                "pos": blender_to_three(f["x"] + f["nx"] * side * off, f["y"] + f["ny"] * side * off, f["z"]),
                "rotY": round(math.atan2(f["tx"], -f["ty"]) + (math.pi if side > 0 else 0.0), 3),
                "scale": [1.0, 1.0, 1.0],
            })
        for li in range(0, n, 24):
            f = frames[li]
            instances.append({
                "propId": "floodlight_tower",
                "pos": blender_to_three(f["x"] + f["nx"] * (f["wl"] + runoff + 4.5), f["y"] + f["ny"] * (f["wl"] + runoff + 4.5), f["z"]),
                "rotY": round(math.atan2(f["tx"], -f["ty"]), 3),
                "scale": [1.0, 1.0, 1.0],
            })
        for mi in range(18, n, 42):
            f = frames[mi]
            instances.append({
                "propId": "tyre_wall",
                "pos": blender_to_three(f["x"] - f["nx"] * (f["wr"] + runoff - 0.8), f["y"] - f["ny"] * (f["wr"] + runoff - 0.8), f["z"]),
                "rotY": round(math.atan2(f["tx"], -f["ty"]), 3),
                "scale": [1.0, 1.0, 1.0],
            })

    if pit:
        side = -1.0 if pit["side"] == "right" else 1.0
        for slot in range(11):
            f = frames[(slot * 2) % n]
            off = (f["wl"] if side > 0 else f["wr"]) + 19.0
            instances.append({
                "propId": "pit_garage",
                "pos": blender_to_three(f["x"] + f["nx"] * side * off, f["y"] + f["ny"] * side * off, f["z"]),
                "rotY": round(math.atan2(f["tx"], -f["ty"]) + (0.0 if side > 0 else math.pi), 3),
                "scale": [1.0, 1.0, 1.0],
            })

    return instances
