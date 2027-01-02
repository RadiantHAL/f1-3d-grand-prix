"""Main CLI orchestrator for the 1:1 Scale Motorsport Vehicle Collection.

Usage:
  Blender --background --python blender/build_vehicles.py -- --car mclaren_mcl39
  Blender --background --python blender/build_vehicles.py -- --phase 1
  Blender --background --python blender/build_vehicles.py -- --all-f1
"""

from __future__ import annotations

import argparse
import json
import os
import sys
import time

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
if SCRIPT_DIR not in sys.path:
    sys.path.insert(0, SCRIPT_DIR)

import bpy

from vehicle_hyper import H as HYPER, build_hyper
from vehicle_aero import build_floor_and_diffuser, build_front_wing, build_rear_wing_and_drs
from vehicle_base import (
    clear_scene,
    count_hierarchy_tris,
    create_empty,
    ensure_collection,
)
from vehicle_body import build_f1_body
from vehicle_config import (
    all_phase1_ids,
    all_phase2_ids,
    all_phase3_ids,
    all_phase4_ids,
    all_phase5_ids,
    all_vehicle_ids,
    get_spec_by_id,
)
from vehicle_damage import tag_damage_zones
from vehicle_export import (
    export_collision_glb,
    export_lod_hierarchy,
    update_manifest,
    write_vehicle_metadata,
)
from vehicle_gt import build_gt_vehicle
from vehicle_interior import build_cockpit_and_driver
from vehicle_lighting import build_vehicle_lighting
from vehicle_livery import generate_livery_texture
from vehicle_lod import apply_lod_decimation, build_collision_mesh, duplicate_hierarchy
from vehicle_materials import create_vehicle_materials
from vehicle_nascar import build_nascar_vehicle
from vehicle_openwheel import build_openwheel_vehicle
from vehicle_rally import build_rally_vehicle
from vehicle_touring import build_touring_vehicle
from vehicle_rigging import (
    bake_mesh_scales,
    build_corner_rigs,
    calibrate_ground_contact,
    verify_rig_hierarchy,
)


PROJECT_ROOT = os.path.dirname(SCRIPT_DIR)
DEFAULT_OUT_ROOT = os.path.join(PROJECT_ROOT, "public", "models", "vehicles")
CACHE_TEX_DIR = os.path.join(SCRIPT_DIR, "output_models", "_vehicle_textures")


def build_single_vehicle(car_id: str, out_root: str = DEFAULT_OUT_ROOT, skip_lods: bool = False) -> dict:
    t0 = time.time()
    spec = get_spec_by_id(car_id)
    clear_scene()

    col_lod0 = ensure_collection(f"{spec.id}_LOD0")
    livery_img = generate_livery_texture(spec, CACHE_TEX_DIR)
    mats = create_vehicle_materials(spec, livery_image=livery_img)

    chassis_root = create_empty("Chassis_Root", location=(0.0, 0.0, 0.0), col=col_lod0, display_size=0.20)
    chassis_root["vehicle_id"] = spec.id
    chassis_root["category"] = spec.category

    if spec.id in HYPER:
        build_hyper(spec, mats, chassis_root, col_lod0)
    elif spec.category in ("gt", "endurance"):
        build_gt_vehicle(spec, mats, chassis_root, col_lod0)
    elif spec.category == "rally":
        build_rally_vehicle(spec, mats, chassis_root, col_lod0)
    elif spec.category == "nascar":
        build_nascar_vehicle(spec, mats, chassis_root, col_lod0)
    elif spec.category == "open_wheel":
        build_openwheel_vehicle(spec, mats, chassis_root, col_lod0)
    elif spec.category == "touring":
        build_touring_vehicle(spec, mats, chassis_root, col_lod0)
    else:
        build_f1_body(spec, mats, chassis_root, col_lod0)
        build_front_wing(spec, mats, chassis_root, col_lod0)
        build_floor_and_diffuser(spec, mats, chassis_root, col_lod0)
        build_rear_wing_and_drs(spec, mats, chassis_root, col_lod0)
        build_cockpit_and_driver(spec, mats, chassis_root, col_lod0)
        build_vehicle_lighting(spec, mats, chassis_root, col_lod0)
    build_corner_rigs(spec, mats, chassis_root, col_lod0)

    tag_damage_zones(chassis_root)
    bake_mesh_scales(chassis_root)
    z_shift = calibrate_ground_contact(chassis_root)

    rig_ok, rig_issues = verify_rig_hierarchy(chassis_root)
    if not rig_ok:
        raise RuntimeError(f"Rig verification failed for {spec.id}: {rig_issues}")

    out_dir = os.path.join(out_root, spec.category)
    os.makedirs(out_dir, exist_ok=True)

    # Export LOD0
    lod0_path = os.path.join(out_dir, f"{spec.id}_lod0.glb")
    lod0_tris = count_hierarchy_tris(chassis_root)
    lod_stats = {"lod0": export_lod_hierarchy(chassis_root, lod0_path)}

    # Export LOD1 & LOD2 (keeping all rig pivot node names intact!)
    if not skip_lods:
        lod1_root = duplicate_hierarchy(chassis_root, f"{spec.id}_LOD1", "LOD1")
        apply_lod_decimation(lod1_root, target_tris=14500)
        lod_stats["lod1"] = export_lod_hierarchy(lod1_root, os.path.join(out_dir, f"{spec.id}_lod1.glb"))

        lod2_root = duplicate_hierarchy(chassis_root, f"{spec.id}_LOD2", "LOD2")
        apply_lod_decimation(lod2_root, target_tris=4600)
        lod_stats["lod2"] = export_lod_hierarchy(lod2_root, os.path.join(out_dir, f"{spec.id}_lod2.glb"))
    else:
        lod_stats["lod1"] = {"path": "", "tris": 0, "size_mb": 0.0}
        lod_stats["lod2"] = {"path": "", "tris": 0, "size_mb": 0.0}

    # Export Collision GLB
    col_mesh = build_collision_mesh(spec, chassis_root, f"{spec.id}_Collision")
    col_stats = export_collision_glb(col_mesh, os.path.join(out_dir, f"{spec.id}_collision.glb"))

    # Write metadata JSON & update manifest
    meta_path = write_vehicle_metadata(spec, out_dir, chassis_root, lod_stats, col_stats)
    manifest_path = os.path.join(out_root, "manifest.json")
    update_manifest(
        manifest_path,
        {
            "id": spec.id,
            "displayName": spec.display_name,
            "teamLabel": spec.team_label,
            "number": spec.number,
            "category": spec.category,
            "specClass": getattr(spec, "spec_class", "F1"),
            "year": spec.year,
            "primaryColor": "#{:02x}{:02x}{:02x}".format(
                int(spec.primary_color[0] * 255),
                int(spec.primary_color[1] * 255),
                int(spec.primary_color[2] * 255),
            ),
            "lod0": f"/models/vehicles/{spec.category}/{spec.id}_lod0.glb",
            "lod1": f"/models/vehicles/{spec.category}/{spec.id}_lod1.glb",
            "lod2": f"/models/vehicles/{spec.category}/{spec.id}_lod2.glb",
            "collision": f"/models/vehicles/{spec.category}/{spec.id}_collision.glb",
            "meta": f"/models/vehicles/{spec.category}/{spec.id}_meta.json",
            "validation": f"/models/vehicles/{spec.category}/{spec.id}_validation.json",
            "tris": {
                "lod0": lod_stats["lod0"]["tris"],
                "lod1": lod_stats["lod1"]["tris"],
                "lod2": lod_stats["lod2"]["tris"],
                "collision": col_stats["tris"],
            },
            "sizeMb": {
                "lod0": lod_stats["lod0"]["size_mb"],
                "lod1": lod_stats["lod1"]["size_mb"],
                "lod2": lod_stats["lod2"]["size_mb"],
            },
        },
    )

    elapsed = round(time.time() - t0, 2)
    summary = {
        "id": spec.id,
        "elapsed_s": elapsed,
        "ground_shift_m": round(z_shift, 5),
        "lod0_tris": lod0_tris,
        "lod0_mb": lod_stats["lod0"]["size_mb"],
        "lod1_tris": lod_stats["lod1"]["tris"],
        "lod1_mb": lod_stats["lod1"]["size_mb"],
        "lod2_tris": lod_stats["lod2"]["tris"],
        "lod2_mb": lod_stats["lod2"]["size_mb"],
        "collision_tris": col_stats["tris"],
        "meta_path": meta_path,
    }
    print(f"[VEHICLE BUILT] {json.dumps(summary)}")
    return summary


def main() -> None:
    argv = sys.argv
    if "--" in argv:
        argv = argv[argv.index("--") + 1 :]
    else:
        argv = []

    parser = argparse.ArgumentParser(description="Build 1:1 motorsport vehicles in Blender.")
    parser.add_argument("--car", help="Single vehicle id (e.g. mclaren_mcl39)")
    parser.add_argument("--category", help="Build a single category (f1, gt, endurance, rally, nascar, open_wheel, touring)")
    parser.add_argument("--phase", type=int, help="Build entire phase (1=F1, 2=GT, 3=Rally)")
    parser.add_argument("--all-f1", action="store_true", help="Build all 10 Phase 1 F1 cars")
    parser.add_argument("--all", action="store_true", help="Build all 60 vehicles (F1 + GT + Rally)")
    parser.add_argument("--skip-lods", action="store_true", help="Only export LOD0 + collision")
    parser.add_argument("--output-dir", default=DEFAULT_OUT_ROOT, help="Output root directory")
    args = parser.parse_args(argv)

    targets = []
    if args.car:
        targets = [args.car]
    elif args.category:
        targets = [cid for cid in all_vehicle_ids() if get_spec_by_id(cid).category == args.category]
        if not targets:
            parser.error(f"No vehicles found for category {args.category!r}")
    elif args.all:
        targets = all_vehicle_ids()
    elif args.phase == 1 or args.all_f1:
        targets = all_phase1_ids()
    elif args.phase == 2:
        targets = all_phase2_ids()
    elif args.phase == 3:
        targets = all_phase3_ids()
    elif args.phase == 4:
        targets = all_phase4_ids()
    elif args.phase == 5:
        targets = all_phase5_ids()
    else:
        parser.error("Provide --car <id>, --phase 1|2|3|4|5, --all-f1, or --all")

    results = []
    for cid in targets:
        results.append(build_single_vehicle(cid, out_root=args.output_dir, skip_lods=args.skip_lods))
    print(f"[BATCH COMPLETE] Built {len(results)} vehicle(s).")


if __name__ == "__main__":
    main()
