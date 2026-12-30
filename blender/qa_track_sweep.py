#!/usr/bin/env python3
"""Headless Blender Virtual Car-Sweep & Auto-Review QA Script.

Usage:
  /Applications/Blender.app/Contents/MacOS/Blender --background \
    --python blender/qa_track_sweep.py -- --track <track_id>

Sweeps a 1:1 virtual car (4-wheel downward raycasts + chassis bounding-box
clearance check) every 2.0 m along the track centerline and pit lane, checks
Z-fighting coplanar overlaps and start/pit heading alignment, renders 5
lightweight PNG snapshots to `qa_reports/<track_id>/` (plus a 6th worst-anomaly
shot on FAIL), and writes `qa_reports/<track_id>/blender_sweep.json`.
"""
from __future__ import annotations

import json
import math
import sys
from datetime import datetime, timezone
from pathlib import Path

import bmesh
import bpy
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree

SCRIPT_DIR = Path(__file__).resolve().parent
ROOT_DIR = SCRIPT_DIR.parent
TRACKS_ROOT = ROOT_DIR / "public" / "models" / "tracks"
QA_REPORTS_ROOT = ROOT_DIR / "qa_reports"

TRACK_ALIASES = {
    "monza_park": "monza",
    "monte_azur": "monaco",
    "sakura_alps": "suzuka",
    "silver_moor": "silverstone",
    "inter_hills": "interlagos",
    "cota_austin": "cota",
    "zandvoort_dunes": "zandvoort",
    "marina_night": "marina_bay",
    "yas_twilight": "yas_marina",
    "styria_ring": "red_bull_ring",
    "ardennes_spa": "spa_francorchamps",
    "spa": "spa_francorchamps",
    "le_mans_sarthe": "le_mans",
    "bathurst_panorama": "bathurst",
    "laguna_corkscrew": "laguna_seca",
    "fuji_speedway": "fuji",
    "bahrain_desert": "bahrain",
    "col_de_turini_tarmac": "col_de_turini",
    "varmland_snow": "varmland",
    "fafe_gravel": "fafe",
}

# 1:1 virtual car geometry (meters)
WHEELBASE = 3.4
TRACK_WIDTH = 1.8
CHASSIS_WIDTH = 1.9
CHASSIS_HEIGHT = 1.0
CHASSIS_CLEARANCE = 0.25
SAMPLE_STEP_M = 2.0


def three_to_blender(p) -> Vector:
    """Three.js/glTF Y-up (x, y, z) -> Blender Z-up (x, -z, y)."""
    return Vector((float(p[0]), -float(p[2]), float(p[1])))


def blender_to_three_dict(v: Vector) -> dict:
    """Blender Z-up (x, y, z) -> Three.js Y-up {x, y, z}."""
    return {
        "x": round(float(v.x), 3),
        "y": round(float(v.z), 3),
        "z": round(float(-v.y), 3),
    }


def parse_args() -> str:
    argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    for i, a in enumerate(argv):
        if a == "--track" and i + 1 < len(argv):
            return argv[i + 1].strip()
        if a.startswith("--track="):
            return a.split("=", 1)[1].strip()
    raise SystemExit("Usage: blender --background --python blender/qa_track_sweep.py -- --track <track_id>")


def resolve_track_dir(raw_id: str) -> tuple[str, Path]:
    tid = TRACK_ALIASES.get(raw_id.lower(), raw_id.lower())
    for meta_path in sorted(TRACKS_ROOT.rglob(f"{tid}_meta.json")):
        track_dir = meta_path.parent
        vis = track_dir / f"{tid}.glb"
        col = track_dir / f"{tid}_collision.glb"
        if vis.exists() and col.exists():
            return tid, track_dir
    raise SystemExit(f"[QA SWEEP ERROR] Could not find ({tid}.glb, {tid}_collision.glb, {tid}_meta.json) under {TRACKS_ROOT}")


def clear_scene() -> None:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.scene.unit_settings.system = "METRIC"
    bpy.context.scene.unit_settings.scale_length = 1.0


def build_combined_bvh(objects: list[bpy.types.Object]) -> tuple[BVHTree | None, list[tuple[Vector, Vector, float, str]]]:
    """Build world-space BVHTree across mesh objects plus face summary for Z-fighting."""
    verts: list[Vector] = []
    polys: list[tuple[int, int, int]] = []
    face_records: list[tuple[Vector, Vector, float, str]] = []
    depsgraph = bpy.context.evaluated_depsgraph_get()

    for obj in objects:
        if obj.type != "MESH":
            continue
        eval_obj = obj.evaluated_get(depsgraph)
        mesh = eval_obj.to_mesh()
        if not mesh or len(mesh.vertices) == 0:
            eval_obj.to_mesh_clear()
            continue
        mw = obj.matrix_world
        bm = bmesh.new()
        bm.from_mesh(mesh)
        bmesh.ops.transform(bm, matrix=mw, verts=bm.verts)
        bmesh.ops.triangulate(bm, faces=bm.faces)
        base_idx = len(verts)
        verts.extend([v.co.copy() for v in bm.verts])
        for f in bm.faces:
            if len(f.verts) == 3:
                polys.append((base_idx + f.verts[0].index, base_idx + f.verts[1].index, base_idx + f.verts[2].index))
                center = (f.verts[0].co + f.verts[1].co + f.verts[2].co) / 3.0
                face_records.append((center, f.normal.normalized(), f.calc_area(), obj.name))
        bm.free()
        eval_obj.to_mesh_clear()

    if not verts or not polys:
        return None, face_records
    return BVHTree.FromPolygons(verts, polys, all_triangles=True), face_records


def is_barrier_or_prop(name: str) -> bool:
    low = name.lower()
    return any(k in low for k in ("barrier", "wall", "fence", "guardrail", "safer", "tyre_wall", "gantry", "building", "garage", "post", "stand"))


def is_drivable_name(name: str) -> bool:
    low = name.lower()
    return any(k in low for k in ("asphalt", "road", "track", "pit", "kerb", "curb", "surface", "runoff", "gravel", "snow", "grass", "terrain", "apron"))


def extract_centerline_points(meta: dict) -> list[Vector]:
    """Extract ordered closed centerline points in Blender Z-up space from _meta.json."""
    pts: list[Vector] = []
    if isinstance(meta.get("spline"), list) and len(meta["spline"]) >= 8:
        for item in meta["spline"]:
            pos = item["pos"] if isinstance(item, dict) else item
            pts.append(three_to_blender(pos))
    elif isinstance(meta.get("racingLine"), list) and len(meta["racingLine"]) >= 8:
        for item in meta["racingLine"]:
            pos = item["pos"] if isinstance(item, dict) else item
            pts.append(three_to_blender(pos))
    elif isinstance(meta.get("checkpoints"), list) and len(meta["checkpoints"]) >= 4:
        for item in meta["checkpoints"]:
            pos = item["pos"] if isinstance(item, dict) else item
            pts.append(three_to_blender(pos))
    return pts


def resample_closed_polyline(pts: list[Vector], step_m: float) -> list[tuple[float, Vector, Vector, Vector]]:
    """Return list of (s, pos, tangent, right) spaced ~step_m apart along closed polyline."""
    if len(pts) < 3:
        return []
    cum = [0.0]
    for i in range(len(pts)):
        a = pts[i]
        b = pts[(i + 1) % len(pts)]
        cum.append(cum[-1] + (b - a).length)
    total = cum[-1]
    if total < step_m * 2:
        return []

    def eval_at(s: float) -> Vector:
        s = s % total
        lo, hi = 0, len(pts)
        while lo + 1 < hi:
            mid = (lo + hi) // 2
            if cum[mid] <= s:
                lo = mid
            else:
                hi = mid
        seg_len = max(cum[lo + 1] - cum[lo], 1e-6)
        t = (s - cum[lo]) / seg_len
        a = pts[lo % len(pts)]
        b = pts[(lo + 1) % len(pts)]
        return a.lerp(b, t)

    out: list[tuple[float, Vector, Vector, Vector]] = []
    count = max(12, int(total / step_m))
    ds = total / count
    up = Vector((0.0, 0.0, 1.0))
    for i in range(count):
        s = i * ds
        p = eval_at(s)
        p_prev = eval_at(s - 1.5)
        p_next = eval_at(s + 1.5)
        tang = p_next - p_prev
        if tang.length < 1e-6:
            tang = Vector((1.0, 0.0, 0.0))
        else:
            tang.normalize()
        tang_xy = Vector((tang.x, tang.y, 0.0))
        if tang_xy.length < 1e-6:
            tang_xy = Vector((1.0, 0.0, 0.0))
        else:
            tang_xy.normalize()
        right = tang_xy.cross(up).normalized()
        out.append((s, p, tang, right))
    return out


def resample_open_polyline(pts: list[Vector], step_m: float) -> list[tuple[float, Vector, Vector, Vector]]:
    if len(pts) < 2:
        return []
    cum = [0.0]
    for i in range(len(pts) - 1):
        cum.append(cum[-1] + (pts[i + 1] - pts[i]).length)
    total = cum[-1]
    if total < step_m:
        return []

    def eval_at(s: float) -> Vector:
        s = max(0.0, min(total, s))
        for i in range(len(pts) - 1):
            if cum[i + 1] >= s:
                seg_len = max(cum[i + 1] - cum[i], 1e-6)
                t = (s - cum[i]) / seg_len
                return pts[i].lerp(pts[i + 1], t)
        return pts[-1]

    out: list[tuple[float, Vector, Vector, Vector]] = []
    count = max(2, int(total / step_m))
    up = Vector((0.0, 0.0, 1.0))
    for i in range(count + 1):
        s = min(total, i * step_m)
        p = eval_at(s)
        p_prev = eval_at(max(0.0, s - 1.5))
        p_next = eval_at(min(total, s + 1.5))
        tang = p_next - p_prev
        tang = tang.normalized() if tang.length > 1e-6 else Vector((1.0, 0.0, 0.0))
        tang_xy = Vector((tang.x, tang.y, 0.0))
        tang_xy = tang_xy.normalized() if tang_xy.length > 1e-6 else Vector((1.0, 0.0, 0.0))
        right = tang_xy.cross(up).normalized()
        out.append((s, p, tang, right))
    return out


def setup_camera_and_lighting(scene: bpy.types.Scene) -> bpy.types.Object:
    # Prefer Workbench or Cycles CPU (headless-safe on macOS Blender 5.3.1)
    available_engines = {item.identifier for item in bpy.types.RenderSettings.bl_rna.properties["engine"].enum_items}
    if "BLENDER_WORKBENCH" in available_engines:
        scene.render.engine = "BLENDER_WORKBENCH"
        scene.display.shading.light = "STUDIO"
        scene.display.shading.color_type = "MATERIAL"
        scene.display.shading.show_backface_culling = False
    else:
        scene.render.engine = "CYCLES"
        scene.cycles.device = "CPU"
        scene.cycles.samples = 8
        scene.cycles.use_denoising = False

    scene.render.resolution_x = 640
    scene.render.resolution_y = 380
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = "PNG"

    # Light & world (harmless for Workbench, essential for Cycles)
    world = bpy.data.worlds.new("QA_World")
    scene.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs["Color"].default_value = (0.28, 0.36, 0.48, 1.0)
        bg.inputs["Strength"].default_value = 1.1

    sun_data = bpy.data.lights.new("QA_Sun", type="SUN")
    sun_data.energy = 3.0
    sun_obj = bpy.data.objects.new("QA_Sun", sun_data)
    scene.collection.objects.link(sun_obj)
    sun_obj.rotation_euler = (math.radians(48), math.radians(15), math.radians(-35))

    cam_data = bpy.data.cameras.new("QA_Cam")
    cam_data.lens = 28.0
    cam_data.clip_start = 0.2
    cam_data.clip_end = 5000.0
    cam_obj = bpy.data.objects.new("QA_Cam", cam_data)
    scene.collection.objects.link(cam_obj)
    scene.camera = cam_obj
    return cam_obj


def point_camera(cam: bpy.types.Object, location: Vector, target: Vector, ortho_scale: float | None = None) -> None:
    cam.location = location
    direction = target - location
    if direction.length < 1e-4:
        direction = Vector((0.0, 1.0, -0.2))
    cam.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
    if ortho_scale is not None:
        cam.data.type = "ORTHO"
        cam.data.ortho_scale = ortho_scale
    else:
        cam.data.type = "PERSP"
        cam.data.lens = 26.0


def render_to(out_path: Path) -> None:
    bpy.context.scene.render.filepath = str(out_path)
    bpy.ops.render.render(write_still=True)


def check_z_fighting(vis_objs: list[bpy.types.Object]) -> list[dict]:
    """Detect coplanar overlapping visual road/kerb faces separated by < 2 mm."""
    road_objs = [o for o in vis_objs if o.type == "MESH" and any(k in o.name.lower() for k in ("asphalt", "kerb", "curb", "marking", "line"))]
    if len(road_objs) < 2:
        return []
    # Spatial hash by 4m XY cells, storing (z, normal_z, center, obj_name)
    cells: dict[tuple[int, int], list[tuple[float, Vector, Vector, str]]] = {}
    depsgraph = bpy.context.evaluated_depsgraph_get()
    for obj in road_objs:
        eval_obj = obj.evaluated_get(depsgraph)
        mesh = eval_obj.to_mesh()
        if not mesh:
            eval_obj.to_mesh_clear()
            continue
        mw = obj.matrix_world
        n_rot = mw.to_3x3()
        step = max(1, len(mesh.polygons) // 800)
        for idx in range(0, len(mesh.polygons), step):
            poly = mesh.polygons[idx]
            c = mw @ poly.center
            n = (n_rot @ poly.normal).normalized()
            if n.z < 0.85:
                continue
            key = (int(math.floor(c.x / 3.0)), int(math.floor(c.y / 3.0)))
            cells.setdefault(key, []).append((c.z, n, c, obj.name))
        eval_obj.to_mesh_clear()

    issues = []
    seen_buckets = set()
    for key, entries in cells.items():
        if len(entries) < 2:
            continue
        for i in range(len(entries)):
            zi, ni, ci, name_i = entries[i]
            for j in range(i + 1, len(entries)):
                zj, nj, cj, name_j = entries[j]
                if name_i == name_j:
                    continue
                if abs(zi - zj) < 0.002 and (ci - cj).xy.length < 1.2 and ni.dot(nj) > 0.98:
                    bkey = (tuple(sorted((name_i, name_j))), key[0] // 4, key[1] // 4)
                    if bkey in seen_buckets:
                        continue
                    seen_buckets.add(bkey)
                    issues.append({
                        "type": "Z_FIGHTING",
                        "severity": "WARN",
                        "s": -1.0,
                        "position": blender_to_three_dict((ci + cj) * 0.5),
                        "detail": f"Coplanar overlap (<2mm, Δz={abs(zi-zj)*1000:.2f}mm) between {name_i} and {name_j}",
                    })
                    if len(issues) >= 12:
                        return issues
    return issues


def angle_deg_xy(a: Vector, b: Vector) -> float:
    ax, ay = a.x, a.y
    bx, by = b.x, b.y
    la = math.hypot(ax, ay)
    lb = math.hypot(bx, by)
    if la < 1e-6 or lb < 1e-6:
        return 0.0
    dot = max(-1.0, min(1.0, (ax * bx + ay * by) / (la * lb)))
    return math.degrees(math.acos(dot))


def _resample_closed_2d(pts: list[tuple[float, float]], n: int = 64) -> list[tuple[float, float]]:
    if len(pts) < 3:
        return pts[:n]
    cum = [0.0]
    total = 0.0
    for i in range(1, len(pts) + 1):
        ax, ay = pts[i - 1]
        bx, by = pts[i % len(pts)]
        total += math.hypot(bx - ax, by - ay)
        cum.append(total)
    if total < 1e-4:
        return pts[:n]
    out = []
    seg = 0
    for k in range(n):
        d = (k / n) * total
        while seg < len(pts) - 1 and cum[seg + 1] < d:
            seg += 1
        ax, ay = pts[seg]
        bx, by = pts[(seg + 1) % len(pts)]
        seg_len = max(1e-6, cum[seg + 1] - cum[seg])
        t = max(0.0, min(1.0, (d - cum[seg]) / seg_len))
        out.append((ax + (bx - ax) * t, ay + (by - ay) * t))
    return out


def _normalize_principal_shape(pts: list[tuple[float, float]]) -> list[tuple[float, float]]:
    n = max(1, len(pts))
    cx = sum(x for x, _ in pts) / n
    cy = sum(y for _, y in pts) / n
    centered = [(x - cx, y - cy) for x, y in pts]
    sxx = sum(x * x for x, _ in centered)
    syy = sum(y * y for _, y in centered)
    sxy = sum(x * y for x, y in centered)
    rms = math.sqrt((sxx + syy) / n) or 1.0
    theta = 0.5 * math.atan2(2.0 * sxy, sxx - syy)
    ct, st = math.cos(-theta), math.sin(-theta)
    return [(round((x * ct - y * st) / rms, 4), round((x * st + y * ct) / rms, 4)) for x, y in centered]


def _sym_hausdorff(a: list[tuple[float, float]], b: list[tuple[float, float]]) -> float:
    max_ab = max(min((ax - bx) ** 2 + (ay - by) ** 2 for bx, by in b) for ax, ay in a)
    max_ba = max(min((ax - bx) ** 2 + (ay - by) ** 2 for ax, ay in a) for bx, by in b)
    return math.sqrt(max(max_ab, max_ba))


def _compute_fingerprint(meta: dict, fallback_id: str) -> dict | None:
    pts = extract_centerline_points(meta)
    if len(pts) < 8:
        return None
    arc = sum((pts[(i + 1) % len(pts)] - pts[i]).length for i in range(len(pts)))
    total_len = float(meta.get("lengthMeters") or meta.get("measuredLengthMeters") or arc)

    n_sig = 64
    res = _resample_closed_2d([(p.x, p.y) for p in pts], n_sig)
    norm_shape = _normalize_principal_shape(res)

    sig = []
    for i in range(n_sig):
        p0 = res[(i - 2) % n_sig]
        p1 = res[i]
        p2 = res[(i + 2) % n_sig]
        ax, ay = p1[0] - p0[0], p1[1] - p0[1]
        bx, by = p2[0] - p1[0], p2[1] - p1[1]
        la, lb = math.hypot(ax, ay), math.hypot(bx, by)
        if la < 1e-4 or lb < 1e-4:
            sig.append(0.0)
            continue
        cross = (ax * by - ay * bx) / (la * lb)
        dot = max(-1.0, min(1.0, (ax * bx + ay * by) / (la * lb)))
        sig.append(math.atan2(cross, dot))
    norm = math.sqrt(sum(v * v for v in sig)) or 1.0
    return {
        "trackId": str(meta.get("id") or fallback_id),
        "totalLengthMeters": round(total_len, 1),
        "maxBankingDeg": float(meta.get("maxBankingDeg") if meta.get("maxBankingDeg") is not None else 0.0),
        "surface": str(meta.get("surface") or "asphalt"),
        "curvatureSignature": [round(v / norm, 4) for v in sig],
        "normShape": norm_shape,
    }


def _is_nascar_oval(rel_path: str) -> bool:
    r = rel_path.replace("\\", "/")
    return (
        r.startswith("nascar/superspeedways/")
        or r.startswith("nascar/intermediate/")
        or r.startswith("nascar/short_tracks/")
        or r.startswith("nascar/dirt_ovals/")
    )


def _fingerprint_similarity(a: dict, b: dict) -> tuple[float, float]:
    len_sim = min(a["totalLengthMeters"], b["totalLengthMeters"]) / max(a["totalLengthMeters"], b["totalLengthMeters"], 1.0)
    sa, sb = a["curvatureSignature"], b["curvatureSignature"]
    n = len(sa)
    best_cos = max(0.0, max(sum(sa[i] * sb[(i + shift) % n] for i in range(n)) for shift in range(n)))
    best_cos = min(1.0, best_cos)
    sa_pts, sb_pts = a["normShape"], b["normShape"]
    best_h = min(_sym_hausdorff(sa_pts, [(x * sx, y * sy) for x, y in sb_pts]) for sx, sy in [(1, 1), (1, -1), (-1, 1), (-1, -1)])
    haus_sim = max(0.0, 1.0 - best_h / 1.4)
    return 0.40 * best_cos + 0.45 * haus_sim + 0.15 * len_sim, haus_sim


def main() -> None:
    raw_id = parse_args()
    track_id, track_dir = resolve_track_dir(raw_id)
    vis_glb = track_dir / f"{track_id}.glb"
    col_glb = track_dir / f"{track_id}_collision.glb"
    meta_path = track_dir / f"{track_id}_meta.json"
    meta = json.loads(meta_path.read_text(encoding="utf-8"))

    report_dir = QA_REPORTS_ROOT / track_id
    report_dir.mkdir(parents=True, exist_ok=True)

    # 1. Import collision GLB first and build collision BVH
    clear_scene()
    bpy.ops.import_scene.gltf(filepath=str(col_glb))
    col_objs = [o for o in bpy.data.objects if o.type == "MESH"]
    col_bvh, _ = build_combined_bvh(col_objs)
    if col_bvh is None:
        raise SystemExit(f"[QA SWEEP ERROR] Collision mesh empty for {track_id}")
    # Hide collision meshes before importing visual GLB for rendering
    for o in col_objs:
        o.hide_render = True
        o.hide_viewport = True

    # 2. Import visual GLB for BVH intrusion checks + renders
    before_names = set(bpy.data.objects.keys())
    bpy.ops.import_scene.gltf(filepath=str(vis_glb))
    vis_objs = [o for o in bpy.data.objects if o.type == "MESH" and o.name not in before_names]
    barrier_objs = [o for o in vis_objs if is_barrier_or_prop(o.name) and not is_drivable_name(o.name)]
    barrier_bvh, _ = build_combined_bvh(barrier_objs)
    col_barrier_objs = [o for o in col_objs if "barrier" in o.name.lower()]
    col_barrier_bvh, _ = build_combined_bvh(col_barrier_objs)

    # Fallback: if collision BVH didn't cover pit lane, build drivable visual BVH too
    vis_drivable_objs = [o for o in vis_objs if is_drivable_name(o.name) and not is_barrier_or_prop(o.name)]
    vis_bvh, _ = build_combined_bvh(vis_drivable_objs)

    # 3. Extract centerline spline & compute 2.0m samples
    center_pts = extract_centerline_points(meta)
    if len(center_pts) < 8:
        raise SystemExit(f"[QA SWEEP ERROR] Insufficient centerline points in {meta_path}")
    samples = resample_closed_polyline(center_pts, SAMPLE_STEP_M)

    issues: list[dict] = []
    ray_down = Vector((0.0, 0.0, -1.0))
    wheel_offsets = [
        ("FL", WHEELBASE * 0.5, -TRACK_WIDTH * 0.5),
        ("FR", WHEELBASE * 0.5, TRACK_WIDTH * 0.5),
        ("RL", -WHEELBASE * 0.5, -TRACK_WIDTH * 0.5),
        ("RR", -WHEELBASE * 0.5, TRACK_WIDTH * 0.5),
    ]

    # Sweep centerline every 2.0 m
    prev_z: float | None = None
    prev_dz: float | None = None
    min_hit_z = float("inf")
    max_hit_z = float("-inf")
    bbox_min = Vector((1e9, 1e9, 1e9))
    bbox_max = Vector((-1e9, -1e9, -1e9))
    tightest_idx = 0
    tightest_curv = -1.0

    # Collect raw raycast hits first so we can distinguish uniform camber-chord offsets
    # from real localized collision holes (> 0.15m relative drop or missing road).
    raw_wheel_drops: list[float] = []
    sample_records: list[dict] = []

    for idx, (s, p, tang, right) in enumerate(samples):
        bbox_min.x = min(bbox_min.x, p.x)
        bbox_min.y = min(bbox_min.y, p.y)
        bbox_min.z = min(bbox_min.z, p.z)
        bbox_max.x = max(bbox_max.x, p.x)
        bbox_max.y = max(bbox_max.y, p.y)
        bbox_max.z = max(bbox_max.z, p.z)

        # Estimate curvature for tightest corner camera
        prev_t = samples[(idx - 2) % len(samples)][2]
        next_t = samples[(idx + 2) % len(samples)][2]
        curv = (next_t - prev_t).length
        if curv > tightest_curv:
            tightest_curv = curv
            tightest_idx = idx

        tang_xy = Vector((tang.x, tang.y, 0.0))
        tang_xy = tang_xy.normalized() if tang_xy.length > 1e-6 else Vector((1.0, 0.0, 0.0))

        # 4-wheel raycasts downward from p.z + 2.5m
        center_hits = []
        missing_wheels = []
        wheel_drops = []
        for wname, fwd_off, lat_off in wheel_offsets:
            wpos = p + tang_xy * fwd_off + right * lat_off
            origin = Vector((wpos.x, wpos.y, wpos.z + 2.5))
            hit, norm, fidx, dist = col_bvh.ray_cast(origin, ray_down, 10.0)
            if hit is None and vis_bvh is not None:
                hit, norm, fidx, dist = vis_bvh.ray_cast(origin, ray_down, 10.0)
            if hit is None:
                missing_wheels.append(wname)
            else:
                dz_drop = p.z - hit.z
                wheel_drops.append((wname, dz_drop))
                raw_wheel_drops.append(dz_drop)
                center_hits.append(hit.z)
                min_hit_z = min(min_hit_z, hit.z)
                max_hit_z = max(max_hit_z, hit.z)

        sample_records.append({
            "s": s,
            "p": p,
            "right": right,
            "missing_wheels": missing_wheels,
            "wheel_drops": wheel_drops,
            "center_hits": center_hits,
        })

    # Compute median vertical offset (p.z - hit.z) across all valid wheel raycasts
    if raw_wheel_drops:
        sorted_drops = sorted(raw_wheel_drops)
        baseline_offset = sorted_drops[len(sorted_drops) // 2]
    else:
        baseline_offset = 0.0

    if abs(baseline_offset) > 0.15:
        issues.append({
            "type": "COLLISION_SURFACE_OFFSET",
            "severity": "WARN",
            "s": 0.0,
            "position": blender_to_three_dict(samples[0][1]),
            "detail": (
                f"Uniform collision surface offset detected: median (splineY - collisionY) = "
                f"{baseline_offset:+.3f}m across {len(raw_wheel_drops)} wheel probes "
                f"(camber-chord bias; localized holes checked relative to baseline)"
            ),
        })

    for rec_idx, rec in enumerate(sample_records):
        s = rec["s"]
        p = rec["p"]
        right = rec["right"]
        missing_wheels = rec["missing_wheels"]
        wheel_drops = rec["wheel_drops"]
        center_hits = rec["center_hits"]

        if missing_wheels:
            issues.append({
                "type": "MISSING_ROAD",
                "severity": "FAIL",
                "s": round(s, 1),
                "position": blender_to_three_dict(p),
                "detail": f"Collision raycast missed on wheels {','.join(missing_wheels)} at s={s:.1f}m",
            })
        elif wheel_drops:
            rel_drops = [(wname, d - baseline_offset) for wname, d in wheel_drops]
            worst_w, worst_rel = max(rel_drops, key=lambda x: x[1])
            avg_rel = sum(d for _, d in rel_drops) / len(rel_drops)
            planar_twist = (
                abs((center_hits[0] + center_hits[3]) - (center_hits[1] + center_hits[2])) * 0.5
                if len(center_hits) == 4
                else (max(center_hits) - min(center_hits))
            )
            if avg_rel > 0.15 or planar_twist > 0.15:
                issues.append({
                    "type": "COLLISION_HOLE",
                    "severity": "FAIL",
                    "s": round(s, 1),
                    "position": blender_to_three_dict(p),
                    "detail": (
                        f"Wheel {worst_w} dropped {worst_rel:.3f}m (avg={avg_rel:.3f}m, "
                        f"twist={planar_twist:.3f}m, limit 0.15m) at s={s:.1f}m"
                    ),
                })

        # Elevation spike / step bump (check sudden 2nd derivative / step > 0.12m over 2m)
        if center_hits:
            avg_z = sum(center_hits) / len(center_hits)
            if prev_z is not None:
                dz = avg_z - prev_z
                if prev_dz is not None:
                    step_jump = abs(dz - prev_dz)
                    if step_jump > 0.12:
                        issues.append({
                            "type": "ELEVATION_SPIKE",
                            "severity": "FAIL",
                            "s": round(s, 1),
                            "position": blender_to_three_dict(Vector((p.x, p.y, avg_z))),
                            "detail": f"Sharp elevation step {step_jump:.3f}m over {SAMPLE_STEP_M:.1f}m (Δz={dz:.3f}m vs prev {prev_dz:.3f}m)",
                        })
                prev_dz = dz
            prev_z = avg_z

        # Barrier / prop chassis intrusion raycast laterally & forward across 1.9m width at +0.6m height
        if barrier_bvh is not None:
            for side in (-1.0, 1.0):
                probe_origin = p + Vector((0.0, 0.0, CHASSIS_CLEARANCE + CHASSIS_HEIGHT * 0.4))
                hit, norm, fidx, dist = barrier_bvh.ray_cast(probe_origin, right * side, CHASSIS_WIDTH * 0.5)
                if hit is not None and dist < CHASSIS_WIDTH * 0.5:
                    issues.append({
                        "type": "BARRIER_INTRUSION",
                        "severity": "FAIL",
                        "s": round(s, 1),
                        "position": blender_to_three_dict(hit),
                        "detail": f"Non-drivable barrier/prop intrudes within {dist:.2f}m of centerline (min {CHASSIS_WIDTH*0.5:.2f}m)",
                    })
                    break

        # Mirror dedicated barrier checks every 4.0m: BARRIER_GAP & BARRIER_COLLISION_MISMATCH
        if rec_idx % 2 == 0 and barrier_bvh is not None:
            prog = s / max(samples[-1][0] + SAMPLE_STEP_M, 1.0)
            pit_meta = meta.get("pitLane") or {}
            has_pit_open = bool(pit_meta) and pit_meta.get("entryProgress") is not None
            pe = float(pit_meta.get("entryProgress", 0.94))
            px = float(pit_meta.get("exitProgress", 0.05))
            pad_p = 0.008
            pe_p = (pe - pad_p) % 1.0
            px_p = (px + pad_p) % 1.0
            in_pit_open = has_pit_open and ((pe_p <= prog <= px_p) if pe_p <= px_p else (prog >= pe_p or prog <= px_p))
            pit_side = pit_meta.get("side", "right")
            probe_origin = p + Vector((0.0, 0.0, 0.7))
            for side_sign, side_name in ((1.0, "right"), (-1.0, "left")):
                if in_pit_open and side_name == pit_side:
                    continue
                v_hit, v_norm, _, v_dist = barrier_bvh.ray_cast(probe_origin, right * side_sign, 45.0)
                c_hit, _, _, c_dist = (
                    col_barrier_bvh.ray_cast(probe_origin, right * side_sign, 45.0)
                    if col_barrier_bvh is not None
                    else (None, None, None, None)
                )
                if v_hit is None:
                    issues.append({
                        "type": "BARRIER_GAP",
                        "severity": "FAIL",
                        "s": round(s, 1),
                        "position": blender_to_three_dict(p + right * side_sign * 10.0),
                        "detail": f"No visual barrier detected on {side_name} edge within 45m outside pit opening",
                    })
                elif c_hit is None or abs(v_dist - c_dist) > 2.0:
                    issues.append({
                        "type": "BARRIER_COLLISION_MISMATCH",
                        "severity": "WARN",
                        "s": round(s, 1),
                        "position": blender_to_three_dict(v_hit),
                        "detail": (
                            f"Visual vs collision barrier mismatch on {side_name} edge "
                            f"(vis={v_dist:.2f}m, col={'MISSING' if c_hit is None else f'{c_dist:.2f}m'})"
                        ),
                    })
                elif v_norm is not None:
                    # Check barrier alignment vs expected inward normal (within ~15°..30° of track normal)
                    dot_n = abs(Vector((v_norm.x, v_norm.y, 0.0)).normalized().dot(right))
                    if dot_n < 0.7:
                        issues.append({
                            "type": "BARRIER_MISALIGNED_OR_PROTRUDING",
                            "severity": "FAIL",
                            "s": round(s, 1),
                            "position": blender_to_three_dict(v_hit),
                            "detail": f"Barrier face skewed on {side_name} edge (normal alignment {dot_n:.2f})",
                        })

    # Sweep every single pit box (Pit #1..#N) and pit-lane fast lane every 2.0m
    pit_boxes = (meta.get("pitLane") or {}).get("boxes", [])
    pit_pts: list[Vector] = []
    pit_place_rows: list[dict] = []
    pit_fail_count = 0
    if isinstance(pit_boxes, list) and len(pit_boxes) >= 2:
        pit_pts = [three_to_blender(b["pos"]) for b in pit_boxes if isinstance(b, dict) and "pos" in b]
        pit_samples = resample_open_polyline(pit_pts, SAMPLE_STEP_M)
        for s, p, tang, right in pit_samples:
            hit, norm, fidx, dist = col_bvh.ray_cast(p + Vector((0.0, 0.0, 2.5)), ray_down, 10.0)
            if hit is None and vis_bvh is not None:
                hit, norm, fidx, dist = vis_bvh.ray_cast(p + Vector((0.0, 0.0, 2.5)), ray_down, 10.0)
            if hit is None:
                issues.append({
                    "type": "MISSING_PIT_SURFACE",
                    "severity": "FAIL",
                    "s": round(s, 1),
                    "position": blender_to_three_dict(p),
                    "detail": f"No pit-lane surface under pit box path at pit s={s:.1f}m",
                })

        # Per-pit-box 4-wheel raycast, spacing, heading (> 3°), and fast-lane clearance checks
        for b_idx, b in enumerate(pit_boxes):
            if not isinstance(b, dict) or "pos" not in b:
                continue
            bp = three_to_blender(b["pos"])
            bf = three_to_blender(b["forward"]) if "forward" in b else (
                (pit_pts[min(b_idx + 1, len(pit_pts) - 1)] - pit_pts[max(0, b_idx - 1)]).normalized()
            )
            bf_xy = Vector((bf.x, bf.y, 0.0)).normalized() if bf.xy.length > 1e-4 else Vector((1.0, 0.0, 0.0))
            br_xy = bf_xy.cross(Vector((0.0, 0.0, 1.0))).normalized()
            box_issues = []

            # 4-wheel surface check directly on this pit box
            hit_count = 0
            for _, fwd_off, lat_off in wheel_offsets:
                wp = bp + bf_xy * fwd_off + br_xy * lat_off
                h, _, _, _ = col_bvh.ray_cast(wp + Vector((0.0, 0.0, 2.5)), ray_down, 10.0)
                if h is None and vis_bvh is not None:
                    h, _, _, _ = vis_bvh.ray_cast(wp + Vector((0.0, 0.0, 2.5)), ray_down, 10.0)
                if h is not None:
                    hit_count += 1
            if hit_count < 4:
                msg = f"PIT #{b_idx + 1}: only {hit_count}/4 wheel raycasts hit surface"
                box_issues.append(msg)
                issues.append({
                    "type": "MISSING_PIT_SURFACE",
                    "severity": "FAIL",
                    "s": round(b_idx * 8.0, 1),
                    "position": blender_to_three_dict(bp),
                    "detail": msg,
                })

            # Heading check vs adjacent pit-line direction
            if b_idx < len(pit_pts) - 1:
                p_dir = pit_pts[b_idx + 1] - pit_pts[b_idx]
            else:
                p_dir = pit_pts[b_idx] - pit_pts[b_idx - 1]
            h_err = angle_deg_xy(bf_xy, p_dir)
            if h_err > 3.0:
                msg = f"PIT #{b_idx + 1}: heading error {h_err:.2f}° (limit 3.0°)"
                box_issues.append(msg)
                issues.append({
                    "type": "PIT_HEADING_MISALIGNED",
                    "severity": "FAIL",
                    "s": round(b_idx * 8.0, 1),
                    "position": blender_to_three_dict(bp),
                    "detail": msg,
                })

            spacing = round((pit_pts[b_idx + 1] - pit_pts[b_idx]).length, 2) if b_idx < len(pit_pts) - 1 else None
            if spacing is not None and spacing < 6.0:
                msg = f"PIT #{b_idx + 1}: overlapping spacing {spacing:.2f}m (< 6.0m)"
                box_issues.append(msg)
                issues.append({
                    "type": "PIT_BOX_OVERLAP",
                    "severity": "FAIL",
                    "s": round(b_idx * 8.0, 1),
                    "position": blender_to_three_dict(bp),
                    "detail": msg,
                })

            if box_issues:
                pit_fail_count += 1
            pit_place_rows.append({
                "pitIndex": b_idx,
                "box": b_idx + 1,
                "position": blender_to_three_dict(bp),
                "headingErrorDeg": round(h_err, 2),
                "spacingToNextM": spacing,
                "wheelHits": hit_count,
                "status": "FAIL" if box_issues else "PASS",
                "issues": box_issues,
            })

    # Check start grid heading alignment vs local spline tangent (> 5°)
    start_grid = meta.get("startGrid", [])
    if isinstance(start_grid, list) and len(start_grid) > 0 and samples:
        g0 = start_grid[0]
        if isinstance(g0, dict) and "pos" in g0 and "forward" in g0:
            gp = three_to_blender(g0["pos"])
            gf = three_to_blender(g0["forward"])
            nearest = min(samples, key=lambda sm: (sm[1].xy - gp.xy).length)
            err_deg = angle_deg_xy(gf, nearest[2])
            if err_deg > 5.0:
                issues.append({
                    "type": "START_HEADING_MISALIGNED",
                    "severity": "FAIL",
                    "s": round(nearest[0], 1),
                    "position": blender_to_three_dict(gp),
                    "detail": f"Start grid P1 heading differs from centerline tangent by {err_deg:.2f}° (max 5.0°)",
                })

    # Check pit box 1 heading alignment vs pit-line tangent (> 5°)
    if len(pit_boxes) >= 2 and isinstance(pit_boxes[0], dict) and "forward" in pit_boxes[0]:
        pf = three_to_blender(pit_boxes[0]["forward"])
        p_dir = (pit_pts[min(2, len(pit_pts) - 1)] - pit_pts[0])
        err_deg = angle_deg_xy(pf, p_dir)
        if err_deg > 5.0:
            issues.append({
                "type": "PIT_HEADING_MISALIGNED",
                "severity": "WARN",
                "s": 0.0,
                "position": blender_to_three_dict(pit_pts[0]),
                "detail": f"Pit box 1 heading differs from pit-line tangent by {err_deg:.2f}° (max 5.0°)",
            })

    # Check Z-fighting overlaps on visual meshes
    issues.extend(check_z_fighting(vis_objs))

    # Anti-Clone Uniqueness Check against ALL other exported tracks (signed curvature + Hausdorff > 85% = FAIL)
    this_fp = _compute_fingerprint(meta, track_id)
    this_rel = str(track_dir.relative_to(TRACKS_ROOT)).replace("\\", "/")
    closest_match: dict | None = None
    if this_fp is not None:
        best_sim = -1.0
        for other_meta_path in sorted(TRACKS_ROOT.rglob("*_meta.json")):
            other_id = other_meta_path.name.replace("_meta.json", "")
            if other_id == track_id:
                continue
            try:
                other_meta = json.loads(other_meta_path.read_text(encoding="utf-8"))
                other_fp = _compute_fingerprint(other_meta, other_id)
                if not other_fp or other_fp["trackId"] == this_fp["trackId"]:
                    continue
                other_rel = str(other_meta_path.parent.relative_to(TRACKS_ROOT)).replace("\\", "/")
                sim, haus_sim = _fingerprint_similarity(this_fp, other_fp)
                if sim > best_sim:
                    best_sim = sim
                    closest_match = {
                        "trackId": other_fp["trackId"],
                        "similarity": round(sim, 4),
                        "hausdorffSim": round(haus_sim, 4),
                        "bothOvals": _is_nascar_oval(this_rel) and _is_nascar_oval(other_rel),
                    }
            except Exception:
                continue
        if (
            closest_match
            and closest_match["similarity"] > 0.85
            and closest_match["hausdorffSim"] > 0.85
            and not closest_match["bothOvals"]
        ):
            issues.append({
                "type": "CLONED_TRACK_DETECTED",
                "severity": "FAIL",
                "s": 0.0,
                "position": blender_to_three_dict(samples[0][1]),
                "detail": (
                    f"Track '{track_id}' is {closest_match['similarity']*100:.1f}% similar to "
                    f"'{closest_match['trackId']}' (hausdorff={closest_match['hausdorffSim']*100:.1f}%, > 85% anti-clone limit)"
                ),
            })

    # Deduplicate tightly clustered FAIL issues of the same type (> 12m apart)
    deduped: list[dict] = []
    for iss in issues:
        p_new = iss["position"]
        if any(
            d["type"] == iss["type"]
            and math.hypot(d["position"]["x"] - p_new["x"], d["position"]["z"] - p_new["z"]) < 12.0
            for d in deduped
        ):
            continue
        deduped.append(iss)

    fail_issues = [i for i in deduped if i["severity"] == "FAIL"]
    status = "PASS" if len(fail_issues) == 0 else "FAIL"

    # 4. Render 5 lightweight snapshots (+ worst anomaly if FAIL)
    cam = setup_camera_and_lighting(bpy.context.scene)
    renders: list[str] = []

    def save_shot(name: str, loc: Vector, target: Vector, ortho_scale: float | None = None) -> None:
        out = report_dir / name
        point_camera(cam, loc, target, ortho_scale=ortho_scale)
        render_to(out)
        renders.append(str(out.relative_to(ROOT_DIR)))

    # 01_start_grid.png
    _, s0_p, s0_t, s0_r = samples[0]
    save_shot("01_start_grid.png", s0_p - s0_t * 18.0 + Vector((0, 0, 6.5)) + s0_r * 3.0, s0_p + s0_t * 25.0 + Vector((0, 0, 1.0)))

    # 02_pit_entry.png
    pit_entry_p = float((meta.get("pitLane") or {}).get("entryProgress", 0.94))
    pe_idx = int(pit_entry_p * len(samples)) % len(samples)
    _, pe_p, pe_t, pe_r = samples[pe_idx]
    save_shot("02_pit_entry.png", pe_p - pe_t * 24.0 + Vector((0, 0, 12.0)) + pe_r * 10.0, pe_p + pe_t * 20.0)

    # 03_pit_exit.png
    pit_exit_p = float((meta.get("pitLane") or {}).get("exitProgress", 0.05))
    px_idx = int(pit_exit_p * len(samples)) % len(samples)
    _, px_p, px_t, px_r = samples[px_idx]
    save_shot("03_pit_exit.png", px_p - px_t * 22.0 + Vector((0, 0, 12.0)) + px_r * 10.0, px_p + px_t * 22.0)

    # 04_tightest_corner.png
    _, tc_p, tc_t, tc_r = samples[tightest_idx]
    save_shot("04_tightest_corner.png", tc_p - tc_t * 22.0 + Vector((0, 0, 18.0)) + tc_r * 14.0, tc_p + Vector((0, 0, 0.5)))

    # 05_topdown_overview.png (account for 640x380 landscape aspect ratio so tall circuits never clip)
    center_xy = (bbox_min + bbox_max) * 0.5
    span = max(bbox_max.x - bbox_min.x, (bbox_max.y - bbox_min.y) * (640.0 / 380.0), 120.0) * 1.15
    save_shot("05_topdown_overview.png", Vector((center_xy.x, center_xy.y, bbox_max.z + span * 0.9)), Vector((center_xy.x, center_xy.y, center_xy.z)), ortho_scale=span)

    # 06_pit_lane_overview.png showing the full row of pit boxes, garages, and pit wall
    if len(pit_pts) >= 2:
        pit_mid = pit_pts[len(pit_pts) // 2]
        pit_dir = (pit_pts[-1] - pit_pts[0]).normalized()
        pit_right = pit_dir.cross(Vector((0.0, 0.0, 1.0))).normalized()
        save_shot(
            "06_pit_lane_overview.png",
            pit_mid - pit_dir * 42.0 + pit_right * 26.0 + Vector((0, 0, 28.0)),
            pit_mid + pit_dir * 18.0,
        )
    else:
        save_shot("06_pit_lane_overview.png", s0_p - s0_t * 36.0 + s0_r * 22.0 + Vector((0, 0, 24.0)), s0_p + s0_t * 20.0)

    # 07_worst_anomaly.png if FAIL
    if fail_issues:
        worst = fail_issues[0]
        wp = three_to_blender([worst["position"]["x"], worst["position"]["y"], worst["position"]["z"]])
        save_shot("07_worst_anomaly.png", wp + Vector((14.0, -14.0, 10.0)), wp)

    report = {
        "trackId": track_id,
        "status": status,
        "timestamp": datetime.now(timezone.utc).isoformat(),
        "stats": {
            "samplesChecked": len(samples),
            "pitSamplesChecked": len(pit_pts),
            "visualMeshes": len(vis_objs),
            "collisionMeshes": len(col_objs),
            "failCount": len(fail_issues),
            "warnCount": len(deduped) - len(fail_issues),
            "elevationMinM": round(min_hit_z, 2) if min_hit_z < 1e8 else 0.0,
            "elevationMaxM": round(max_hit_z, 2) if max_hit_z > -1e8 else 0.0,
            "collisionBaselineOffsetM": round(baseline_offset, 3),
            "renderEngine": bpy.context.scene.render.engine,
        },
        "fingerprint": {k: v for k, v in (this_fp or {}).items() if k != "curvatureSignature"},
        "closestMatch": closest_match,
        "pitPlaceSummary": {
            "total": len(pit_place_rows),
            "passed": len(pit_place_rows) - pit_fail_count,
            "failed": pit_fail_count,
            "results": pit_place_rows,
        },
        "issues": deduped[:100],
        "renders": renders,
    }
    out_json = report_dir / "blender_sweep.json"
    out_json.write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")

    print(
        f"[BLENDER SWEEP {status}] {track_id} | samples={len(samples)} | "
        f"fails={len(fail_issues)} | warns={len(deduped) - len(fail_issues)} | "
        f"renders={len(renders)} -> {out_json.relative_to(ROOT_DIR)}",
        flush=True,
    )
    if status != "PASS":
        for iss in fail_issues[:10]:
            pos = iss["position"]
            print(f"  [FAIL] {iss['type']} @ ({pos['x']}, {pos['y']}, {pos['z']}) s={iss['s']}m: {iss['detail']}", flush=True)
        sys.exit(1)


if __name__ == "__main__":
    main()
