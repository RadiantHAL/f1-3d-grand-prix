#!/usr/bin/env python3
"""
validate_track.py — Automated 6-category QA validator (PASS / FAIL / NOT_VERIFIED).
Runs in Blender 5.3.1 (verifies actual GLB import, UVs, materials, tri counts) OR standalone Python:
  blender --background --python blender/validate_track.py -- --track spa_francorchamps
"""
import argparse
import json
import sys
from pathlib import Path

SCRIPT_DIR = Path(__file__).resolve().parent
if str(SCRIPT_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPT_DIR))

from config import (  # noqa: E402
    LENGTH_TOLERANCE_PCT,
    MAX_CHUNK_GLB_MB,
    MAX_CIRCUIT_GLB_MB,
    MAX_CIRCUIT_TRIS,
    MAX_GRADE_PCT,
    TRACK_DATA_DIR,
    default_output_dir,
)
from elevation_engine import analyze_elevation  # noqa: E402

try:
    import bpy  # type: ignore
    IN_BLENDER = True
except ImportError:
    bpy = None
    IN_BLENDER = False


def parse_args():
    argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else sys.argv[1:]
    ap = argparse.ArgumentParser()
    ap.add_argument("--track", required=True)
    ap.add_argument("--out", default="")
    return ap.parse_args(argv)


def inspect_glb_in_blender(glb_path: Path) -> dict:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(glb_path))
    tris = 0
    meshes = 0
    missing_uv = []
    missing_mat = []
    obj_names = []
    for o in bpy.data.objects:
        if o.type != "MESH":
            continue
        meshes += 1
        obj_names.append(o.name)
        tris += sum(max(0, len(p.vertices) - 2) for p in o.data.polygons)
        if not o.data.uv_layers:
            missing_uv.append(o.name)
        if not o.data.materials:
            missing_mat.append(o.name)
    return {
        "meshes": meshes,
        "tris": tris,
        "missingUv": missing_uv,
        "missingMat": missing_mat,
        "names": obj_names,
    }


def main():
    args = parse_args()
    data_path = TRACK_DATA_DIR / f"{args.track}.json"
    if not data_path.exists():
        print(json.dumps({"trackId": args.track, "status": "FAIL", "errors": [f"Missing {data_path}"]}, indent=2))
        sys.exit(1)

    data = json.loads(data_path.read_text(encoding="utf-8"))
    out_dir = Path(args.out) if args.out else default_output_dir(data)
    meta_path = out_dir / f"{args.track}_meta.json"
    inst_path = out_dir / f"{args.track}_instances.json"
    col_path = out_dir / f"{args.track}_collision.glb"
    closed = bool(data["closed"])

    errors: list[str] = []
    warnings: list[str] = []

    if not meta_path.exists():
        errors.append(f"Missing metadata file: {meta_path}")
        print(json.dumps({"trackId": args.track, "status": "FAIL", "errors": errors}, indent=2))
        sys.exit(1)

    meta = json.loads(meta_path.read_text(encoding="utf-8"))
    elev = analyze_elevation(data["samples"], closed)

    # 1. Geometry
    official = float(data["lengthMeters"])
    err_pct = abs(elev["arcLengthM"] - official) / max(1.0, official) * 100.0
    geom_ok = err_pct <= LENGTH_TOLERANCE_PCT
    if not geom_ok:
        errors.append(f"Length error {err_pct:.2f}% exceeds {LENGTH_TOLERANCE_PCT}%")

    # 2. Elevation
    elev_ok = elev["maxGradePct"] <= MAX_GRADE_PCT and elev["deltaM"] >= 0.0
    if not elev_ok:
        errors.append(f"Max grade {elev['maxGradePct']:.1f}% exceeds {MAX_GRADE_PCT}%")

    # 3. Pit Lane & Grid
    grid_ok = len(meta.get("startGrid", [])) == 22
    if closed:
        pit_boxes = (meta.get("pitLane") or {}).get("boxes", [])
        pit_ok = grid_ok and len(pit_boxes) == 22 and "crewAnchors" in (pit_boxes[0] if pit_boxes else {})
    else:
        pit_ok = grid_ok
    if not pit_ok:
        errors.append("Grid or pit-box/crew anchor verification failed")

    # 4. Materials & 5. Performance & 6. Three.js Compatibility
    inst_ok = inst_path.exists() and len(json.loads(inst_path.read_text(encoding="utf-8"))) > 0
    if not inst_ok:
        errors.append("Missing or empty _instances.json")

    if not closed and meta.get("chunks"):
        chunk_files = [out_dir / c["file"] for c in meta["chunks"]]
        sizes_mb = [p.stat().st_size / 1e6 for p in chunk_files if p.exists()]
        perf_ok = len(sizes_mb) == len(chunk_files) and all(s < MAX_CHUNK_GLB_MB for s in sizes_mb) and col_path.exists() and inst_ok
        target_glb = chunk_files[0] if chunk_files else None
    else:
        vis_glb = out_dir / f"{args.track}.glb"
        sz_mb = vis_glb.stat().st_size / 1e6 if vis_glb.exists() else 999.0
        perf_ok = vis_glb.exists() and col_path.exists() and sz_mb < MAX_CIRCUIT_GLB_MB and inst_ok
        target_glb = vis_glb

    materials_status = "NOT_VERIFIED"
    if IN_BLENDER and target_glb and target_glb.exists():
        info = inspect_glb_in_blender(target_glb)
        if info["tris"] > MAX_CIRCUIT_TRIS:
            perf_ok = False
            errors.append(f"Tri count {info['tris']} > {MAX_CIRCUIT_TRIS}")
        if info["missingMat"]:
            materials_status = "FAIL"
            errors.append(f"Missing materials on: {info['missingMat']}")
        else:
            materials_status = "PASS"
        if info["missingUv"]:
            warnings.append(f"Meshes without UVMap (non-ribbon walls/tunnels): {len(info['missingUv'])}")

    req_keys = ("id", "name", "categories", "country", "lengthMeters", "direction", "dataSource", "startGrid", "racingLine", "checkpoints")
    three_ok = all(k in meta for k in req_keys) and col_path.exists() and inst_ok
    if not three_ok:
        errors.append("Missing required metadata keys or GLB/JSON assets for Three.js")

    statuses = {
        "geometry": "PASS" if geom_ok else "FAIL",
        "elevation": "PASS" if elev_ok else "FAIL",
        "pitLane": "PASS" if pit_ok else "FAIL",
        "materials": materials_status,
        "performance": "PASS" if perf_ok else "FAIL",
        "threeJsCompatibility": "PASS" if three_ok else "FAIL",
    }
    overall = "FAIL" if "FAIL" in statuses.values() else ("PASS" if all(v == "PASS" for v in statuses.values()) else "PASS_PARTIAL")
    report = {
        "trackId": args.track,
        "status": overall,
        **statuses,
        "metrics": {
            "lengthM": round(elev["arcLengthM"], 1),
            "lengthErrorPct": round(err_pct, 2),
            "elevationDeltaM": round(elev["deltaM"], 1),
            "maxGradePct": round(elev["maxGradePct"], 1),
            "dataSource": meta.get("dataSource"),
            "instanceCount": meta.get("instanceCount", 0),
        },
        "warnings": warnings,
        "errors": errors,
    }
    (out_dir / f"{args.track}_validation.json").write_text(json.dumps(report, indent=2), encoding="utf-8")
    print(json.dumps(report, indent=2))
    sys.exit(0 if overall in ("PASS", "PASS_PARTIAL") else 1)


if __name__ == "__main__":
    main()
