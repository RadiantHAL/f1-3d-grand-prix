#!/usr/bin/env python3
"""Blender 5.3.1 exporter for missing multi-discipline 1:1 tracks:
  - Rally Tarmac:  public/models/tracks/rally/france/col_de_turini/
  - Rally Snow:    public/models/tracks/rally/sweden/varmland/
  - Endurance LM:  public/models/tracks/endurance/le_mans/
"""

from __future__ import annotations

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
from config import TRACKS_OUT_DIR, blender_to_three
from geometry_engine import build_ribbon
from glb_exporter import export_collision_glb, export_glb
from kerb_engine import build_kerbs
from materials_track import build_track_materials
from pitlane_engine import build_pitlane
from spline_engine import compute_frames
from terrain_engine import build_runoff_and_terrain
from track_lock_guard import check_can_build, parse_force_tracks, parse_track_filter


def _clear_scene() -> None:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.scene.unit_settings.system = "METRIC"
    bpy.context.scene.unit_settings.scale_length = 1.0


def _sample_loop(pts: list[tuple[float, float]], n: int, width_half: float, elev_amp: float, surface: str) -> list:
    # Catmull-Rom closed loop sampling
    m = len(pts)
    rows = []
    for i in range(n):
        u = (i / n) * m
        idx = int(u) % m
        t = u - math.floor(u)
        p0 = pts[(idx - 1) % m]
        p1 = pts[idx]
        p2 = pts[(idx + 1) % m]
        p3 = pts[(idx + 2) % m]
        t2, t3 = t * t, t * t * t
        x = 0.5 * ((2 * p1[0]) + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3)
        y = 0.5 * ((2 * p1[1]) + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3)
        # Smooth multi-harmonic crests & elevation (pinned near 0 at start/finish)
        p = i / n
        env = math.sin(p * math.pi)
        z = elev_amp * env * (0.65 * math.sin(p * math.pi * 4) + 0.35 * math.sin(p * math.pi * 8))
        rows.append([x, y, z, width_half, width_half, 1.0, 0.0, 1 if surface == "asphalt" else 0, 1 if surface == "asphalt" else 0, surface, (i * 3) // n + 1, 0])
    return rows


SPECS = [
    {
        "out_rel": "rally/france/col_de_turini",
        "id": "col_de_turini",
        "name": "Col de Turini Tarmac Stage",
        "country": "France",
        "disciplines": ["RALLY"],
        "surface": "tarmac",
        "biome": "ardennes_forest",
        "width_half": 2.5,
        "runoff": 3.5,
        "elev_amp": 28.0,
        "night": False,
        "has_pit": False,
        "pts": [(0, -40), (140, -180), (340, -160), (420, -40), (300, 90), (260, 220), (80, 250), (-120, 190), (-220, 40), (-130, -80)],
    },
    {
        "out_rel": "rally/sweden/varmland",
        "id": "varmland",
        "name": "Värmland Snow Stage",
        "country": "Sweden",
        "disciplines": ["RALLY"],
        "surface": "snow",
        "biome": "finland_forest",
        "width_half": 2.7,
        "runoff": 4.0,
        "elev_amp": 14.0,
        "night": False,
        "has_pit": False,
        "pts": [(0, -30), (180, -150), (390, -110), (460, 60), (340, 210), (120, 260), (-90, 200), (-210, 60), (-160, -120)],
    },
    {
        "out_rel": "endurance/le_mans",
        "id": "le_mans",
        "name": "Circuit de la Sarthe (Le Mans)",
        "country": "France",
        "disciplines": ["ENDURANCE", "GT"],
        "surface": "asphalt",
        "biome": "ardennes_forest",
        "width_half": 7.0,
        "runoff": 12.0,
        "elev_amp": 12.0,
        "night": True,
        "has_pit": True,
        "pts": [(0, -300), (0, 260), (160, 340), (760, 320), (1320, 260), (1440, 80), (1180, -160), (820, -240), (460, -220), (200, -340)],
    },
    {
        "out_rel": "f1/yas_marina",
        "id": "yas_marina",
        "name": "Yas Marina Circuit",
        "country": "Abu Dhabi, UAE",
        "disciplines": ["F1", "GT", "OPEN_WHEEL"],
        "surface": "asphalt",
        "biome": "ardennes_forest",
        "width_half": 7.2,
        "runoff": 14.0,
        "elev_amp": 6.0,
        "night": True,
        "has_pit": True,
        "pts": [(0, -120), (0, 180), (110, 210), (230, 140), (420, 155), (560, 165), (540, 40), (260, -80), (40, -190), (-140, -140), (-260, 40), (-180, 160), (-110, 60), (-60, -80)],
    },
    {
        "out_rel": "f1/bahrain",
        "id": "bahrain",
        "name": "Bahrain International Circuit",
        "country": "Bahrain",
        "disciplines": ["F1", "ENDURANCE", "GT", "OPEN_WHEEL"],
        "surface": "asphalt",
        "biome": "ardennes_forest",
        "width_half": 7.5,
        "runoff": 15.0,
        "elev_amp": 8.0,
        "night": True,
        "has_pit": True,
        "pts": [(0, -180), (0, 220), (130, 260), (280, 140), (340, -20), (220, -140), (140, -80), (120, -210), (-60, -260), (-220, -140), (-180, 80), (-110, 190)],
    },
    {
        "out_rel": "f1/madring",
        "id": "madring",
        "name": "MADRING Madrid Street Circuit",
        "country": "Spain",
        "disciplines": ["F1"],
        "surface": "asphalt",
        "biome": "ardennes_forest",
        "width_half": 6.8,
        "runoff": 10.0,
        "elev_amp": 10.0,
        "night": False,
        "has_pit": True,
        "pts": [(0, -160), (0, 210), (140, 250), (310, 170), (380, 10), (290, -150), (170, -230), (-30, -210), (-160, -120), (-210, 40), (-120, 180)],
    },
    {
        "out_rel": "gt/bathurst",
        "id": "bathurst",
        "name": "Mount Panorama (Bathurst)",
        "country": "Australia",
        "disciplines": ["GT", "TOURING"],
        "surface": "asphalt",
        "biome": "ardennes_forest",
        "width_half": 6.4,
        "runoff": 6.0,
        "elev_amp": 42.0,
        "night": False,
        "has_pit": True,
        "pts": [(0, -200), (0, 240), (180, 320), (420, 280), (540, 120), (460, -60), (340, -140), (220, -280), (40, -300)],
    },
    {
        "out_rel": "gt/laguna_seca",
        "id": "laguna_seca",
        "name": "WeatherTech Raceway Laguna Seca",
        "country": "USA",
        "disciplines": ["GT", "OPEN_WHEEL"],
        "surface": "asphalt",
        "biome": "ardennes_forest",
        "width_half": 6.5,
        "runoff": 10.0,
        "elev_amp": 26.0,
        "night": False,
        "has_pit": True,
        "pts": [(0, -140), (0, 160), (110, 210), (240, 140), (290, -20), (210, -170), (60, -220), (-110, -160), (-160, -10), (-110, 110)],
    },
    {
        "out_rel": "endurance/fuji",
        "id": "fuji",
        "name": "Fuji Speedway",
        "country": "Japan",
        "disciplines": ["ENDURANCE", "GT"],
        "surface": "asphalt",
        "biome": "ardennes_forest",
        "width_half": 7.5,
        "runoff": 14.0,
        "elev_amp": 14.0,
        "night": False,
        "has_pit": True,
        "pts": [(0, -260), (0, 290), (180, 310), (310, 160), (260, -10), (340, -160), (220, -270), (90, -220), (-40, -280)],
    },
    {
        "out_rel": "rally/portugal/fafe",
        "id": "fafe",
        "name": "Fafe Gravel Stage",
        "country": "Portugal",
        "disciplines": ["RALLY"],
        "surface": "gravel",
        "biome": "finland_forest",
        "width_half": 2.6,
        "runoff": 3.5,
        "elev_amp": 22.0,
        "night": False,
        "has_pit": False,
        "pts": [(0, -40), (150, -140), (320, -90), (410, 60), (300, 190), (140, 220), (-40, 180), (-180, 80), (-140, -60)],
    },
]


def build_one(spec: dict) -> None:
    _clear_scene()
    rows = _sample_loop(spec["pts"], 220, spec["width_half"], spec["elev_amp"], spec["surface"])
    frames = compute_frames(rows, True)
    mats = build_track_materials(spec["biome"])
    road_mat = mats["Track_Asphalt"]
    if spec["surface"] == "snow":
        mat_snow = bpy.data.materials.new("Track_Snow")
        mat_snow.use_nodes = True
        bsdf = mat_snow.node_tree.nodes["Principled BSDF"]
        bsdf.inputs["Base Color"].default_value = (0.76, 0.84, 0.94, 1.0)
        bsdf.inputs["Roughness"].default_value = 0.72
        road_mat = mat_snow

    visual_objs = [
        build_ribbon(frames, lambda f: f["wl"], lambda f: -f["wr"], 0.0, 0.0, True, road_mat, "Track_Asphalt", 0.12),
        *build_kerbs(frames, True, mats),
        *build_runoff_and_terrain(frames, spec["runoff"], spec["biome"], True, mats),
        *build_barriers(frames, spec["runoff"], spec["biome"], True, mats),
    ]
    if spec["has_pit"]:
        pit_objs, _ = build_pitlane(frames, {"side": "right", "entryProgress": 0.93, "exitProgress": 0.06, "speedLimitKmh": 60}, mats)
        visual_objs.extend(pit_objs)

    out_dir = TRACKS_OUT_DIR / spec["out_rel"]
    out_dir.mkdir(parents=True, exist_ok=True)
    vis_glb = out_dir / f"{spec['id']}.glb"
    col_glb = out_dir / f"{spec['id']}_collision.glb"
    export_glb(visual_objs, vis_glb, try_draco=True)
    col_objs = build_circuit_collision(frames, spec["runoff"], True, mats)
    export_collision_glb(col_objs, col_glb)

    measured_m = round(
        sum(
            math.hypot(frames[(i + 1) % len(frames)]["x"] - frames[i]["x"], frames[(i + 1) % len(frames)]["y"] - frames[i]["y"])
            for i in range(len(frames))
        ),
        1,
    )
    meta = {
        "id": spec["id"],
        "name": spec["name"],
        "country": spec["country"],
        "disciplines": spec["disciplines"],
        "surface": spec["surface"],
        "widthMeters": round(spec["width_half"] * 2.0, 2),
        "lengthMeters": measured_m,
        "nightCapable": spec["night"],
        "assets": {
            "visual": f"/models/tracks/{spec['out_rel']}/{spec['id']}.glb",
            "collision": f"/models/tracks/{spec['out_rel']}/{spec['id']}_collision.glb",
            "meta": f"/models/tracks/{spec['out_rel']}/{spec['id']}_meta.json",
        },
        "spline": [
            {
                "p": round(i / len(frames), 4),
                "pos": [round(v, 3) for v in blender_to_three(f["x"], f["y"], f["z"])],
                "wl": round(float(f["wl"]), 2),
                "wr": round(float(f["wr"]), 2),
                "surface": spec["surface"],
            }
            for i, f in enumerate(frames)
        ],
    }
    (out_dir / f"{spec['id']}_meta.json").write_text(json.dumps(meta), encoding="utf-8")
    print(f"[DISCIPLINE TRACK BUILT] {spec['id']} len={measured_m}m vis={os.path.getsize(vis_glb)/1024:.1f}KB col={os.path.getsize(col_glb)/1024:.1f}KB")


def main() -> None:
    force_tracks = parse_force_tracks()
    track_filter = parse_track_filter()
    for s in SPECS:
        if track_filter is not None and s["id"] not in track_filter:
            continue
        if not check_can_build(s["id"], force_tracks):
            continue
        build_one(s)


if __name__ == "__main__":
    main()
