#!/usr/bin/env python3
"""
track_builder.py — Unified 1:1 metric CLI orchestrator for the F1 / circuit track engine.
Usage:
  blender --background --python blender/track_builder.py -- --track spa_francorchamps
"""
import argparse
import json
import math
import sys
from pathlib import Path

import bpy

SCRIPT_DIR = Path(__file__).resolve().parent
BLENDER_DIR = SCRIPT_DIR.parent
if str(BLENDER_DIR) not in sys.path:
    sys.path.insert(0, str(BLENDER_DIR))
if str(SCRIPT_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPT_DIR))

from barrier_engine import build_barriers  # noqa: E402
from chunk_streaming import build_chunked_stage  # noqa: E402
from collision_engine import build_circuit_collision  # noqa: E402
from config import TRACK_DATA_DIR, blender_to_three, default_output_dir  # noqa: E402
from geometry_engine import build_ribbon, build_track_markings  # noqa: E402
from glb_exporter import export_collision_glb, export_glb  # noqa: E402
from kerb_engine import build_kerbs  # noqa: E402
from materials_track import build_track_materials  # noqa: E402
from pitlane_engine import build_pitlane  # noqa: E402
from prop_instancing import build_instances  # noqa: E402
from spline_engine import build_racing_line, compute_frames  # noqa: E402
from terrain_engine import build_runoff_and_terrain  # noqa: E402


def parse_args():
    argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    ap = argparse.ArgumentParser()
    ap.add_argument("--track", required=True)
    ap.add_argument("--out", default="")
    return ap.parse_args(argv)


def build_grid(frames: list[dict], closed: bool, slots: int = 22) -> list[dict]:
    """Build 22 staggered 2-by-2 FIA starting grid slots by exact metric distance behind Start/Finish."""
    n = len(frames)
    total_s = frames[-1]["s"] + (
        math.hypot(frames[0]["x"] - frames[-1]["x"], frames[0]["y"] - frames[-1]["y"]) if closed else 0.0
    )
    total_s = max(1.0, total_s)
    grid = []
    for slot in range(slots):
        row = slot // 2
        side = -1.0 if slot % 2 == 0 else 1.0
        if closed:
            dist_back = 10.0 + row * 8.0 + (0.0 if side < 0 else 4.0)
            target_s = (total_s - dist_back) % total_s
            f = min(frames, key=lambda fr: abs(fr["s"] - target_s))
        else:
            f = frames[min(row, n - 1)]
        lat = side * min(2.35, min(f["wl"], f["wr"]) * 0.42)
        grid.append({
            "slot": slot + 1,
            "pos": blender_to_three(f["x"] + f["nx"] * lat, f["y"] + f["ny"] * lat, f["z"]),
            "forward": blender_to_three(f["tx"], f["ty"], 0.0),
        })
    return grid


def write_metadata(frames: list[dict], data: dict, instances: list[dict], pit_meta, out_dir: Path, chunks=None) -> None:
    n = len(frames)
    closed = bool(data["closed"])
    racing_line = build_racing_line(frames, closed)
    checkpoints = [
        {
            "index": k,
            "progress": round(k / 12, 4),
            "pos": blender_to_three(
                frames[int(k / 12 * (n - 1)) % n]["x"],
                frames[int(k / 12 * (n - 1)) % n]["y"],
                frames[int(k / 12 * (n - 1)) % n]["z"],
            ),
        }
        for k in range(12)
    ]
    meta = {
        "id": data["id"],
        "name": data["name"],
        "categories": data["categories"],
        "country": data["country"],
        "lengthMeters": data["lengthMeters"],
        "rawOsmLengthMeters": data.get("rawOsmLengthMeters", data["lengthMeters"]),
        "scaleFactor": data.get("scaleFactor", 1.0),
        "direction": data["direction"],
        "closed": closed,
        "surface": data["surface"],
        "biome": data.get("biome", "ardennes_forest"),
        "nightCapable": bool(data.get("nightCapable", False)),
        "dataSource": data["dataSource"],
        "elevationMinM": data["elevationMinM"],
        "elevationMaxM": data["elevationMaxM"],
        "elevationDeltaM": data["elevationDeltaM"],
        "pitLane": pit_meta,
        "drsZones": data.get("drsZones", []),
        "sectors": data.get("sectors", [0.333, 0.666, 1.0]),
        "corners": data.get("corners", []),
        "startGantry": (
            {
                "pos": blender_to_three(frames[0]["x"], frames[0]["y"], frames[0]["z"]),
                "forward": blender_to_three(frames[0]["tx"], frames[0]["ty"], 0.0),
                "widthMeters": round(frames[0]["wl"] + frames[0]["wr"], 2),
            }
            if closed and frames
            else None
        ),
        "startGrid": build_grid(frames, closed, 22),
        "racingLine": racing_line,
        "checkpoints": checkpoints,
        "instanceCount": len(instances),
    }
    if chunks:
        meta["chunks"] = chunks
    (out_dir / f"{data['id']}_meta.json").write_text(json.dumps(meta, indent=2), encoding="utf-8")
    (out_dir / f"{data['id']}_instances.json").write_text(json.dumps(instances), encoding="utf-8")


def main():
    args = parse_args()
    data_path = TRACK_DATA_DIR / f"{args.track}.json"
    if not data_path.exists():
        raise FileNotFoundError(f"Track data not found: {data_path}")
    data = json.loads(data_path.read_text(encoding="utf-8"))
    out_dir = Path(args.out) if args.out else default_output_dir(data)
    out_dir.mkdir(parents=True, exist_ok=True)

    bpy.ops.wm.read_factory_settings(use_empty=True)
    biome = data.get("biome", "ardennes_forest")
    is_street = biome in ("street_harbour", "night_city")
    kerb_a = tuple(data.get("kerbColorA", [0.76, 0.08, 0.07]))
    kerb_b = tuple(data.get("kerbColorB", [0.88, 0.88, 0.90]))
    mats = build_track_materials(biome, kerb_color_a=kerb_a, kerb_color_b=kerb_b)
    closed = bool(data["closed"])
    frames = compute_frames(data["samples"], closed)
    runoff = float(data.get("runoffMeters", 1.8 if is_street else 12.0))
    col_runoff = max(1.1, min(2.2, runoff)) if is_street else runoff
    chunk_m = float(data.get("chunkSizeMeters", 0))
    instances = build_instances(frames, data, closed)

    if not closed and chunk_m > 0:
        chunks = build_chunked_stage(frames, runoff, chunk_m, out_dir, mats, data["id"])
        write_metadata(frames, data, instances, None, out_dir, chunks=chunks)
        print(f"[OK] Built chunked rally stage {data['id']} ({len(chunks)} chunks, {len(instances)} instances) -> {out_dir}")
        return

    visual_objs = [
        build_ribbon(frames, lambda f: f["wl"], lambda f: -f["wr"], 0.0, 0.0, closed, mats["Track_Asphalt"], "Track_Asphalt", 0.12),
        *build_track_markings(frames, data.get("drsZones", []), closed, mats),
        *build_kerbs(frames, closed, mats, is_street=is_street),
        *build_runoff_and_terrain(frames, runoff, biome, closed, mats),
        *build_barriers(frames, runoff, biome, closed, mats, pit_spec=data.get("pitLane")),
    ]
    pit_objs, pit_meta = build_pitlane(frames, data.get("pitLane"), mats)
    visual_objs.extend(pit_objs)

    export_glb(visual_objs, out_dir / f"{data['id']}.glb", try_draco=True)
    col_objs = build_circuit_collision(frames, col_runoff, closed, mats, pit_spec=data.get("pitLane"))
    export_collision_glb(col_objs, out_dir / f"{data['id']}_collision.glb")
    write_metadata(frames, data, instances, pit_meta, out_dir)
    print(f"[OK] Built 1:1 circuit {data['id']} ({len(frames)} samples, {len(instances)} instances) -> {out_dir}")


if __name__ == "__main__":
    main()
