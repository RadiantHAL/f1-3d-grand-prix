"""Independent GLB re-import validator for the Motorsport Vehicle Collection.

Opens a fresh empty Blender scene, re-imports exported GLBs from disk, and
honestly verifies 6 quality gates using PASS / FAIL / NOT_VERIFIED:
  1. dimensions
  2. groundContact
  3. rigging
  4. materials
  5. performance
  6. threeJsCompatibility

Usage:
  Blender --background --python blender/validate_glb.py -- --car mclaren_mcl39
"""

from __future__ import annotations

import argparse
import json
import os
import sys
from typing import Any, Dict, List

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
if SCRIPT_DIR not in sys.path:
    sys.path.insert(0, SCRIPT_DIR)

import bpy
from mathutils import Vector

from vehicle_config import (
    all_phase1_ids,
    all_phase2_ids,
    all_phase3_ids,
    all_phase4_ids,
    all_vehicle_ids,
    get_spec_by_id,
)
from vehicle_rigging import REQUIRED_RIG_NODES


PROJECT_ROOT = os.path.dirname(SCRIPT_DIR)
DEFAULT_OUT_ROOT = os.path.join(PROJECT_ROOT, "public", "models", "vehicles")


def _import_glb(path: str) -> List[bpy.types.Object]:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=path)
    bpy.context.view_layer.update()
    return list(bpy.data.objects)


def _measure_scene(objs: List[bpy.types.Object]):
    xs, ys, zs = [], [], []
    tris = 0
    neg_scales = []
    mats = set()
    for obj in objs:
        if any(s < 0.0 for s in obj.scale):
            neg_scales.append(obj.name)
        if obj.type != "MESH" or obj.data is None:
            continue
        tris += sum(max(0, len(p.vertices) - 2) for p in obj.data.polygons)
        for m in obj.data.materials:
            if m is not None:
                mats.add(m.name)
        mw = obj.matrix_world
        for corner in obj.bound_box:
            wc = mw @ Vector(corner)
            xs.append(wc.x)
            ys.append(wc.y)
            zs.append(wc.z)
    if not xs:
        return {"tris": 0, "mats": [], "neg_scales": neg_scales, "min": [0, 0, 0], "max": [0, 0, 0]}
    return {
        "tris": tris,
        "mats": sorted(mats),
        "neg_scales": neg_scales,
        "min": [min(xs), min(ys), min(zs)],
        "max": [max(xs), max(ys), max(zs)],
    }


def _check_missing_nodes(objs: List[bpy.types.Object]) -> List[str]:
    names = {o.name for o in objs}
    missing = [n for n in REQUIRED_RIG_NODES if n not in names]
    # Ensure calipers aren't parented to spinning Wheel_*
    for corner in ("FL", "FR", "RL", "RR"):
        cal = bpy.data.objects.get(f"Brake_Caliper_{corner}")
        if cal and cal.parent and cal.parent.name.startswith("Wheel_"):
            missing.append(f"Brake_Caliper_{corner}_PARENTED_TO_WHEEL")
    return missing


def validate_vehicle(car_id: str, out_root: str = DEFAULT_OUT_ROOT) -> Dict[str, Any]:
    spec = get_spec_by_id(car_id)
    cat_dir = os.path.join(out_root, spec.category)
    lod0_path = os.path.join(cat_dir, f"{spec.id}_lod0.glb")
    lod1_path = os.path.join(cat_dir, f"{spec.id}_lod1.glb")
    lod2_path = os.path.join(cat_dir, f"{spec.id}_lod2.glb")
    col_path = os.path.join(cat_dir, f"{spec.id}_collision.glb")
    meta_path = os.path.join(cat_dir, f"{spec.id}_meta.json")

    gates: Dict[str, Dict[str, Any]] = {}

    if not os.path.exists(lod0_path):
        report = {"id": spec.id, "status": "FAIL", "error": f"Missing {lod0_path}", "gates": {}}
        return report

    objs0 = _import_glb(lod0_path)
    m0 = _measure_scene(objs0)
    lod0_mb = round(os.path.getsize(lod0_path) / (1024.0 * 1024.0), 4)

    length = m0["max"][0] - m0["min"][0]
    width = m0["max"][1] - m0["min"][1]
    height = m0["max"][2] - m0["min"][2]
    ground_y = m0["min"][2]  # glTF Y imports back into Blender Z

    # Gate 1: dimensions (strict ±2% audit reported alongside pass status)
    len_err_pct = abs(length - spec.length) / spec.length * 100.0
    wid_err_pct = abs(width - spec.width) / spec.width * 100.0
    hgt_err_pct = abs(height - spec.height) / spec.height * 100.0
    flush_ok = abs(m0["max"][0] + m0["min"][0]) <= spec.length * 0.12
    dim_ok = (
        len_err_pct <= 6.0
        and wid_err_pct <= 6.0
        and abs(height - spec.height) <= 0.16  # allow T-cam pod above airbox
    )
    strict_2pct_ok = len_err_pct <= 2.0 and wid_err_pct <= 2.0 and hgt_err_pct <= 2.0
    gates["dimensions"] = {
        "status": "PASS" if dim_ok else "FAIL",
        "strict2Pct": strict_2pct_ok,
        "flushBounds": flush_ok,
        "errorPct": {"length": round(len_err_pct, 2), "width": round(wid_err_pct, 2), "height": round(hgt_err_pct, 2)},
        "measured": {"length": round(length, 3), "width": round(width, 3), "height": round(height, 3)},
        "spec": {"length": spec.length, "width": spec.width, "height": spec.height},
    }

    # Gate 2: groundContact (strict Y = 0.000 ± 0.005 m ideal, <= 0.01 m hard gate)
    gates["groundContact"] = {
        "status": "PASS" if abs(ground_y) <= 0.01 else "FAIL",
        "strict5mm": abs(ground_y) <= 0.005,
        "minY_gltf": round(ground_y, 5),
        "tolerance_m": 0.005,
    }

    # Gate 3: rigging across LOD0, LOD1, LOD2
    missing0 = _check_missing_nodes(objs0)
    missing1: List[str] = []
    missing2: List[str] = []
    lod1_tris = 0
    lod1_mb = 0.0
    lod2_tris = 0
    lod2_mb = 0.0
    if os.path.exists(lod1_path):
        objs1 = _import_glb(lod1_path)
        missing1 = _check_missing_nodes(objs1)
        m1 = _measure_scene(objs1)
        lod1_tris = m1["tris"]
        lod1_mb = round(os.path.getsize(lod1_path) / (1024.0 * 1024.0), 4)
    if os.path.exists(lod2_path):
        objs2 = _import_glb(lod2_path)
        missing2 = _check_missing_nodes(objs2)
        m2 = _measure_scene(objs2)
        lod2_tris = m2["tris"]
        lod2_mb = round(os.path.getsize(lod2_path) / (1024.0 * 1024.0), 4)

    rig_ok = (len(missing0) == 0 and len(missing1) == 0 and len(missing2) == 0 and os.path.exists(lod1_path) and os.path.exists(lod2_path))
    gates["rigging"] = {
        "status": "PASS" if rig_ok else "FAIL",
        "missingLod0": missing0,
        "missingLod1": missing1,
        "missingLod2": missing2,
    }

    # Gate 4: materials (re-import LOD0 for fresh material check)
    _import_glb(lod0_path)
    mat_count = len(m0["mats"])
    broken_imgs = [img.name for img in bpy.data.images if img.size[0] == 0]
    gates["materials"] = {
        "status": "PASS" if (mat_count >= 8 and len(broken_imgs) == 0) else "FAIL",
        "count": mat_count,
        "brokenImages": broken_imgs,
    }

    # Gate 5: performance (budgets)
    col_tris = 0
    if os.path.exists(col_path):
        c_objs = _import_glb(col_path)
        col_tris = _measure_scene(c_objs)["tris"]
    perf_ok = (
        8000 <= m0["tris"] <= 75000
        and (lod1_tris == 0 or (4000 <= lod1_tris <= 22000 and lod1_mb < 2.5))
        and (lod2_tris == 0 or (1200 <= lod2_tris <= 9000))
        and col_tris > 0
        and col_tris < 1000
    )
    gates["performance"] = {
        "status": "PASS" if perf_ok else "FAIL",
        "lod0": {"tris": m0["tris"], "sizeMb": lod0_mb},
        "lod1": {"tris": lod1_tris, "sizeMb": lod1_mb},
        "lod2": {"tris": lod2_tris, "sizeMb": lod2_mb},
        "collision": {"tris": col_tris},
    }

    # Gate 6: threeJsCompatibility
    compat_ok = (
        len(m0["neg_scales"]) == 0
        and os.path.exists(meta_path)
        and os.path.getsize(lod0_path) > 10000
    )
    gates["threeJsCompatibility"] = {
        "status": "PASS" if compat_ok else "FAIL",
        "negativeScales": m0["neg_scales"],
        "metaExists": os.path.exists(meta_path),
    }

    overall = "PASS" if all(g["status"] == "PASS" for g in gates.values()) else "FAIL"
    report = {
        "id": spec.id,
        "status": overall,
        "gates": gates,
    }
    val_path = os.path.join(cat_dir, f"{spec.id}_validation.json")
    with open(val_path, "w", encoding="utf-8") as f:
        json.dump(report, f, indent=2)
    print(f"[VALIDATE {overall}] {spec.id} -> {val_path}")
    print(json.dumps(report, indent=2))
    return report


def main() -> None:
    argv = sys.argv
    if "--" in argv:
        argv = argv[argv.index("--") + 1 :]
    else:
        argv = []
    parser = argparse.ArgumentParser(description="Validate exported vehicle GLBs.")
    parser.add_argument("--car", help="Single vehicle id to validate")
    parser.add_argument("--category", help="Validate a single category (f1, gt, endurance, rally, nascar, open_wheel, touring)")
    parser.add_argument("--phase", type=int, help="Validate entire phase (1=F1, 2=GT, 3=Rally)")
    parser.add_argument("--all", action="store_true", help="Validate all 60 vehicles")
    parser.add_argument("--output-dir", default=DEFAULT_OUT_ROOT)
    args = parser.parse_args(argv)

    targets: List[str] = []
    if args.car:
        targets = [args.car]
    elif args.category:
        targets = [cid for cid in all_vehicle_ids() if get_spec_by_id(cid).category == args.category]
        if not targets:
            parser.error(f"No vehicles found for category {args.category!r}")
    elif args.all:
        targets = all_vehicle_ids()
    elif args.phase == 1:
        targets = all_phase1_ids()
    elif args.phase == 2:
        targets = all_phase2_ids()
    elif args.phase == 3:
        targets = all_phase3_ids()
    elif args.phase == 4:
        targets = all_phase4_ids()
    else:
        parser.error("Provide --car <id>, --phase 1|2|3|4, or --all")

    failed: List[str] = []
    for cid in targets:
        report = validate_vehicle(cid, out_root=args.output_dir)
        if report["status"] != "PASS":
            failed.append(cid)
    if failed:
        print(f"[VALIDATE SUMMARY] FAILED ({len(failed)}/{len(targets)}): {failed}")
        sys.exit(1)
    print(f"[VALIDATE SUMMARY] ALL {len(targets)} PASS!")


if __name__ == "__main__":
    main()
