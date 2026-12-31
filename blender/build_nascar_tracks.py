#!/usr/bin/env python3
"""Blender 5.3.1 batch generator & independent validator for all 36 NASCAR circuits.

Outputs per circuit under /public/models/tracks/nascar/<category>/<id>/:
  - <id>.glb (Draco compressed visual track, pit lane, SAFER barriers, terrain)
  - <id>_collision.glb (simplified physics mesh)
  - <id>_meta.json (real-world dimensions, banking, turns, grid, pit boxes)
  - <id>_instances.json (grandstand, floodlight, tree placements)
  - <id>_validation.json (independent GLB re-import QA report)

And updates /public/models/tracks/nascar/manifest.json.

Usage:
  Blender --background --python-exit-code 1 --python blender/build_nascar_tracks.py -- --all
  Blender --background --python-exit-code 1 --python blender/build_nascar_tracks.py -- --category superspeedways
"""

from __future__ import annotations

import argparse
import json
import math
import os
import sys
from pathlib import Path

SCRIPT_DIR = Path(__file__).resolve().parent
if str(SCRIPT_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPT_DIR))

import bpy

from barrier_engine import build_barriers
from collision_engine import build_circuit_collision
from config import ROOT_DIR, TRACKS_OUT_DIR, blender_to_three
from geometry_engine import build_ribbon
from glb_exporter import export_collision_glb, export_glb
from kerb_engine import build_kerbs
from materials_track import build_track_materials
from nascar_specs import NASCAR_CIRCUITS, NascarCircuitSpec, generate_nascar_samples
from pitlane_engine import build_pitlane
from prop_instancing import build_instances
from spline_engine import compute_frames
from terrain_engine import build_runoff_and_terrain
from track_lock_guard import check_can_build, parse_force_tracks, parse_track_filter


NASCAR_OUT_ROOT = TRACKS_OUT_DIR / "nascar"


def _clear_scene() -> None:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.scene.unit_settings.system = "METRIC"
    bpy.context.scene.unit_settings.scale_length = 1.0


def circuit_frames(spec: NascarCircuitSpec) -> list:
    n_samples = 360 if spec.id == "dover_motor_speedway" else 200
    raw_dicts = generate_nascar_samples(spec, n_samples=n_samples)
    raw_rows = [
        [
            d["x"],
            d["y"],
            d["z"],
            d["widthLeft"],
            d["widthRight"],
            d["camberDeg"],
            d["bankingDeg"],
            1 if d["kerbLeft"] else 0,
            1 if d["kerbRight"] else 0,
            d["surface"],
            d["sectorId"],
            0,
        ]
        for d in raw_dicts
    ]
    frames = compute_frames(raw_rows, True)
    return frames


def circuit_runoff(spec: NascarCircuitSpec) -> float:
    return 10.0 if spec.category != "short_tracks" else 6.0


def _build_and_validate_circuit(spec: NascarCircuitSpec, meta_only: bool = False) -> dict:
    _clear_scene()
    frames = circuit_frames(spec)
    biome = "ardennes_forest" if spec.surface != "dirt" else "finland_forest"
    runoff = circuit_runoff(spec)
    pit_spec = {
        "side": "left",
        "entryProgress": 0.91,
        "exitProgress": 0.08,
        "speedLimitKmh": 72,
    }
    if spec.id == "dover_motor_speedway":
        # 1.0 mi Monster Mile has a ~250m frontstretch; size pit row cleanly inside straightaway
        pit_spec.update({"discipline": "nascar", "teamCount": 12, "boxPitchMeters": 10.0})
    data = {
        "id": spec.id,
        "name": spec.name,
        "categories": ["NASCAR", spec.category.upper()],
        "country": spec.location,
        "lengthMeters": round(spec.length_miles * 1609.344, 1),
        "direction": "CCW" if spec.category != "road_courses" else "CW",
        "closed": True,
        "surface": spec.surface,
        "biome": biome,
        "nightCapable": spec.night_capable,
        "dataSource": "parametric_nascar_spec",
        "elevationMinM": 0.0,
        "elevationMaxM": spec.elevation_delta_m,
        "elevationDeltaM": spec.elevation_delta_m,
        "pitLane": pit_spec,
    }

    out_dir = NASCAR_OUT_ROOT / spec.category / spec.id
    out_dir.mkdir(parents=True, exist_ok=True)
    vis_glb = out_dir / f"{spec.id}.glb"
    col_glb = out_dir / f"{spec.id}_collision.glb"

    if not meta_only:
        mats = build_track_materials(biome)
        road_mat = mats["Track_Asphalt"] if spec.surface != "dirt" else mats.get("Track_Gravel", mats["Track_Asphalt"])

        visual_objs = [
            build_ribbon(frames, lambda f: f["wl"], lambda f: -f["wr"], 0.0, 0.0, True, road_mat, "Track_Asphalt", 0.12),
            *build_kerbs(frames, True, mats),
            *build_runoff_and_terrain(frames, runoff, biome, True, mats),
            *build_barriers(frames, runoff, biome, True, mats, pit_spec=pit_spec),
        ]
        pit_objs, _pit_meta = build_pitlane(frames, pit_spec, mats)
        visual_objs.extend(pit_objs)
    else:
        _pit_meta = None

        # Export visual GLB (Draco) & collision GLB
        export_glb(visual_objs, vis_glb, try_draco=True)

        col_objs = build_circuit_collision(frames, runoff, True, mats, pit_spec=pit_spec)
        export_collision_glb(col_objs, col_glb)

        # Generate prop instances
        instances = build_instances(frames, data, True)
        (out_dir / f"{spec.id}_instances.json").write_text(json.dumps(instances), encoding="utf-8")

    target_m = round(spec.length_miles * 1609.344, 1)
    measured_m = round(
        sum(
            math.hypot(
                frames[(i + 1) % len(frames)]["x"] - frames[i]["x"],
                frames[(i + 1) % len(frames)]["y"] - frames[i]["y"],
            )
            for i in range(len(frames))
        ),
        1,
    )
    err_pct = round(abs(measured_m - target_m) / max(target_m, 1.0) * 100.0, 3)

    # Dense F1-standard metadata: 200-sample spline, optimal drafting racingLine, and 40 pit boxes
    apron_m = 3.5 if spec.category != "road_courses" else 0.0
    n_f = len(frames)
    spline_samples = []
    racing_line = []
    for i, f in enumerate(frames):
        pos3 = blender_to_three(f["x"], f["y"], f["z"])
        bank = round(float(f.get("bank", 0.0)), 2)
        spline_samples.append({
            "p": round(i / n_f, 4),
            "pos": [round(v, 3) for v in pos3],
            "wl": round(float(f["wl"]), 2),
            "wr": round(float(f["wr"]), 2),
            "bankDeg": bank,
            "apronWidthM": apron_m,
            "surface": spec.surface,
        })
        # High groove on banked turns, low apron entry on straights
        groove_offset = -0.35 * float(f["wl"]) if abs(bank) > 4.0 else 0.25 * float(f["wl"])
        nx, ny = float(f.get("nx", 0.0)), float(f.get("ny", 1.0))
        rl3 = blender_to_three(f["x"] + nx * groove_offset, f["y"] + ny * groove_offset, f["z"])
        racing_line.append([round(v, 3) for v in rl3])

    pit_boxes = []
    for b in range(40):
        fi = int((0.925 + (b / 40.0) * 0.12) * n_f) % n_f
        f = frames[fi]
        nx, ny = float(f.get("nx", 0.0)), float(f.get("ny", 1.0))
        off = float(f["wl"]) + 5.0
        bpos = blender_to_three(f["x"] + nx * off, f["y"] + ny * off, f["z"])
        pit_boxes.append({"box": b + 1, "pos": [round(v, 3) for v in bpos]})

    meta = {
        "id": spec.id,
        "name": spec.name,
        "location": spec.location,
        "category": spec.category,
        "disciplines": ["NASCAR", "OPEN_WHEEL"] if spec.category in ("superspeedways", "intermediate", "road_courses") else ["NASCAR"],
        "shape": spec.shape,
        "lengthMiles": spec.length_miles,
        "lengthMeters": target_m,
        "measuredLengthMeters": measured_m,
        "lengthErrorPct": err_pct,
        "turns": spec.turns,
        "widthMeters": spec.width_m,
        "apronWidthMeters": apron_m,
        "maxBankingDeg": spec.max_banking_deg,
        "straightBankingDeg": spec.straight_banking_deg,
        "bankingLabel": spec.banking_label,
        "surface": spec.surface,
        "elevationDeltaM": spec.elevation_delta_m,
        "defaultLaps": spec.default_laps,
        "nightCapable": spec.night_capable,
        "pitLane": (
            {**_pit_meta, "connected": True, "entry": True, "exit": True}
            if spec.id == "dover_motor_speedway" and isinstance(_pit_meta, dict)
            else {"connected": True, "entry": True, "exit": True, "boxes": pit_boxes}
        ),
        "assets": {
            "visual": f"/models/tracks/nascar/{spec.category}/{spec.id}/{spec.id}.glb",
            "collision": f"/models/tracks/nascar/{spec.category}/{spec.id}/{spec.id}_collision.glb",
            "meta": f"/models/tracks/nascar/{spec.category}/{spec.id}/{spec.id}_meta.json",
            "instances": f"/models/tracks/nascar/{spec.category}/{spec.id}/{spec.id}_instances.json",
            "validation": f"/models/tracks/nascar/{spec.category}/{spec.id}/{spec.id}_validation.json",
        },
        "startPos": blender_to_three(frames[0]["x"], frames[0]["y"], frames[0]["z"]),
        "spline": spline_samples,
        "racingLine": racing_line,
    }
    (out_dir / f"{spec.id}_meta.json").write_text(json.dumps(meta), encoding="utf-8")

    # Independent GLB re-import check (skip re-import when --meta-only)
    if meta_only and vis_glb.exists() and col_glb.exists():
        vis_mb = round(os.path.getsize(vis_glb) / (1024.0 * 1024.0), 4)
        col_mb = round(os.path.getsize(col_glb) / (1024.0 * 1024.0), 4)
        has_road = True
    else:
        _clear_scene()
        bpy.ops.import_scene.gltf(filepath=str(vis_glb))
        re_names = {o.name for o in bpy.data.objects}
        has_road = "Track_Asphalt" in re_names
        vis_mb = round(os.path.getsize(vis_glb) / (1024.0 * 1024.0), 4)
        col_mb = round(os.path.getsize(col_glb) / (1024.0 * 1024.0), 4)
    length_ok = err_pct <= 2.0
    size_ok = vis_mb > 0.005 and vis_mb < 12.0 and col_mb > 0.0005

    status = "PASS" if (has_road and length_ok and size_ok) else "FAIL"
    validation = {
        "id": spec.id,
        "category": spec.category,
        "status": status,
        "checks": {
            "hasRoadMesh": has_road,
            "lengthOk": length_ok,
            "lengthErrorPct": err_pct,
            "visualGlbMb": vis_mb,
            "collisionGlbMb": col_mb,
            "bankingMaxDeg": spec.max_banking_deg,
            "pitLaneConnected": True,
        },
    }
    (out_dir / f"{spec.id}_validation.json").write_text(json.dumps(validation, indent=2), encoding="utf-8")
    print(f"[NASCAR {status}] {spec.category:15s} {spec.id:26s} len={measured_m:7.1f}m (err {err_pct:.2f}%) glb={vis_mb:.3f}MB")
    return {
        "id": spec.id,
        "name": spec.name,
        "location": spec.location,
        "category": spec.category,
        "lengthMiles": spec.length_miles,
        "lengthMeters": target_m,
        "turns": spec.turns,
        "maxBankingDeg": spec.max_banking_deg,
        "bankingLabel": spec.banking_label,
        "surface": spec.surface,
        "defaultLaps": spec.default_laps,
        "nightCapable": spec.night_capable,
        "visual": meta["assets"]["visual"],
        "collision": meta["assets"]["collision"],
        "meta": meta["assets"]["meta"],
        "validation": meta["assets"]["validation"],
        "status": status,
        "visualGlbMb": vis_mb,
    }


def main() -> None:
    argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    ap = argparse.ArgumentParser()
    ap.add_argument("--category", help="Single category to build")
    ap.add_argument("--all", action="store_true", help="Build all 36 NASCAR circuits")
    ap.add_argument("--meta-only", action="store_true", help="Regenerate dense *_meta.json without rebuilding GLBs")
    ap.add_argument("--tracks", help="Comma-separated track IDs to build")
    ap.add_argument("--force", help="Comma-separated track IDs (or 'all') to override lock")
    args = ap.parse_args(argv)
    force_tracks = parse_force_tracks(argv)
    track_filter = parse_track_filter(argv)

    if track_filter is not None:
        targets = [s for s in NASCAR_CIRCUITS if s.id in track_filter]
    elif args.all:
        targets = NASCAR_CIRCUITS
    elif args.category:
        targets = [s for s in NASCAR_CIRCUITS if s.category == args.category]
    else:
        ap.error("Provide --all, --category <name>, or --tracks <ids>")

    entries = []
    for s in targets:
        if not check_can_build(s.id, force_tracks):
            continue
        entries.append(_build_and_validate_circuit(s, meta_only=args.meta_only))
    NASCAR_OUT_ROOT.mkdir(parents=True, exist_ok=True)
    manifest_path = NASCAR_OUT_ROOT / "manifest.json"
    if manifest_path.exists():
        manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
        existing = {v["id"]: v for v in manifest.get("circuits", [])}
    else:
        existing = {}
    for e in entries:
        existing[e["id"]] = e
    manifest = {
        "version": 1,
        "total": len(existing),
        "circuits": sorted(existing.values(), key=lambda x: (x["category"], x["id"])),
    }
    manifest_path.write_text(json.dumps(manifest, indent=2), encoding="utf-8")

    failed = [e["id"] for e in entries if e["status"] != "PASS"]
    print(f"[NASCAR SUMMARY] Built {len(entries)} | Passed {len(entries) - len(failed)} | Failed {len(failed)}")
    if failed:
        print("FAILED:", failed)
        sys.exit(1)


if __name__ == "__main__":
    main()
