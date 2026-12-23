#!/usr/bin/env python3
"""Re-export only the collision meshes, leaving visual GLBs and metadata untouched.

    python3 blender/build_collision.py            # or: blender --background --python blender/build_collision.py

Reports size, triangles and how far the full-resolution surface is from the new one.
"""
import json
import subprocess
import sys
from pathlib import Path

SCRIPT_DIR = Path(__file__).resolve().parent
if str(SCRIPT_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPT_DIR))

import bpy
from mathutils import Vector
from mathutils.bvhtree import BVHTree

from build_nascar_tracks import NASCAR_OUT_ROOT, circuit_frames, circuit_runoff
from collision_engine import build_circuit_collision, simplify_frames
from config import TRACK_DATA_DIR, default_output_dir
from geometry_engine import build_ribbon
from glb_exporter import export_collision_glb
from materials_track import build_track_materials
from nascar_specs import NASCAR_CIRCUITS
from spline_engine import compute_frames


def jobs():
    """(id, output path, frames, runoff, closed, chunk length) for every shipped collision mesh."""
    for path in sorted(TRACK_DATA_DIR.glob("*.json")):
        data = json.loads(path.read_text(encoding="utf-8"))
        out = default_output_dir(data) / f"{data['id']}_collision.glb"
        if out.exists():
            closed = bool(data["closed"])
            chunk = 0 if closed else float(data.get("chunkSizeMeters", 0))
            yield data["id"], out, compute_frames(data["samples"], closed), float(data.get("runoffMeters", 12.0)), closed, chunk
    for spec in NASCAR_CIRCUITS:
        out = NASCAR_OUT_ROOT / spec.category / spec.id / f"{spec.id}_collision.glb"
        yield spec.id, out, circuit_frames(spec), circuit_runoff(spec), True, 0


def build(frames, runoff, closed, chunk, mats, tolerance):
    if not chunk:
        return build_circuit_collision(frames, runoff, closed, mats, tolerance)
    # Rally stages: one road ribbon per chunk, matching chunk_streaming.py.
    total = frames[-1]["s"]
    objs = []
    for c in range(max(1, int(-(-total // chunk)))):
        start = next((i for i, f in enumerate(frames) if f["s"] >= c * chunk), 0)
        end = next((i for i, f in enumerate(frames) if f["s"] > (c + 1) * chunk + 15.0), len(frames))
        start = max(0, start - 1)
        if end - start < 4:
            continue
        sub = frames[start:end]
        if tolerance > 0:
            sub = simplify_frames(sub, 1.5, False, tolerance)
        objs.append(build_ribbon(sub, lambda f: f["wl"] + 1.5, lambda f: -(f["wr"] + 1.5), 0.0, 0.0, False,
                                 mats["Track_Collision"], f"Track_Collision_C{len(objs):02d}", 0.1))
    return objs


def surface(objs):
    """Triangles of the built meshes, a BVH over them, and sample points on them."""
    verts, tris = [], []
    for obj in objs:
        mesh = obj.data
        mesh.calc_loop_triangles()
        base = len(verts)
        verts += [obj.matrix_world @ v.co for v in mesh.vertices]
        tris += [[base + i for i in t.vertices] for t in mesh.loop_triangles]
    samples = []
    for t in tris:
        a, b, c = (verts[i] for i in t)
        for u in range(5):
            for v in range(5 - u):
                samples.append(a + (b - a) * (u / 4) + (c - a) * (v / 4))
    return len(tris), BVHTree.FromPolygons(verts, tris), samples


def max_distance(samples: list[Vector], tree) -> float:
    return max(tree.find_nearest(p)[3] for p in samples)


def main() -> None:
    rows = []
    for track_id, out, frames, runoff, closed, chunk in jobs():
        bpy.ops.wm.read_factory_settings(use_empty=True)
        mats = build_track_materials("ardennes_forest")
        full = build(frames, runoff, closed, chunk, mats, 0)
        before_tris, full_tree, full_points = surface(full)
        for obj in full:
            bpy.data.objects.remove(obj)
        objs = build(frames, runoff, closed, chunk, mats, 0.05)
        after_tris, tree, points = surface(objs)
        error = max(max_distance(full_points, tree), max_distance(points, full_tree))
        before = out.stat().st_size if out.exists() else 0
        export_collision_glb(objs, out)
        rows.append({"id": track_id, "path": str(out.relative_to(SCRIPT_DIR.parent)), "bytesBefore": before,
                     "bytesAfter": out.stat().st_size, "trisBefore": before_tris, "trisAfter": after_tris,
                     "maxErrorM": round(error, 3)})
        print("COLLISION", json.dumps(rows[-1]), flush=True)
    report = SCRIPT_DIR / "collision_report.json"
    report.write_text(json.dumps(rows, indent=1), encoding="utf-8")
    print(f"COLLISION TOTAL {len(rows)} meshes: {sum(r['bytesBefore'] for r in rows)} -> "
          f"{sum(r['bytesAfter'] for r in rows)} bytes, max error {max(r['maxErrorM'] for r in rows)} m")


if __name__ == "__main__":
    main()
