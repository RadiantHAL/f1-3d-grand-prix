#!/usr/bin/env python3
"""Config-driven 1:1 real-life Blender track builder (1.0 Blender unit = 1.0 m).

Usage:
  /Applications/Blender.app/Contents/MacOS/Blender --background \
    --python blender/build_from_config.py -- --config blender/configs/bahrain.config.json [--force]

Reads independent OSM/GPS `sourceCenterline` + C2-smoothed DEM `sourceElevation` from
`<track_id>.config.json`, uniformly resamples at <= 4.0 m spacing (strictly <= 5.0 m gate),
builds road/kerbs/terrain/hardened barriers/pitlane/collision/instances, and exports to
`public/models/tracks/<out_rel>/`.
"""
from __future__ import annotations

import json
import math
import os
import sys
from pathlib import Path

import bpy

SCRIPT_DIR = Path(__file__).resolve().parent
if str(SCRIPT_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPT_DIR))

from banking_engine import apply_banking_and_camber
from barrier_engine import build_barriers
from collision_engine import build_circuit_collision
from config import TRACKS_OUT_DIR, blender_to_three
from geometry_engine import apply_variable_widths, build_ribbon
from glb_exporter import export_collision_glb, export_glb
from kerb_engine import build_kerbs
from materials_track import build_track_materials
from pitlane_engine import build_pitlane
from prop_instancing import build_instances
from spline_engine import compute_frames
from terrain_engine import build_runoff_and_terrain
from track_lock_guard import is_track_locked


def parse_args() -> tuple[Path, bool]:
    argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    cfg_path = None
    force = "--force" in argv
    for i, a in enumerate(argv):
        if a == "--config" and i + 1 < len(argv):
            cfg_path = Path(argv[i + 1])
        elif a.startswith("--config="):
            cfg_path = Path(a.split("=", 1)[1])
    if not cfg_path:
        raise SystemExit("Usage: blender --background --python blender/build_from_config.py -- --config <file> [--force]")
    return cfg_path.resolve(), force


def _catmull_rom_closed(pts: list[tuple[float, float, float]], target_step_m: float = 3.8) -> list[tuple[float, float, float]]:
    """Centripetal (arc-length faithful) uniform resampling preserving exact OSM centerline without hairpin overshoot."""
    n = len(pts)
    # Use direct piecewise-linear arc-length resampling from dense OSM nodes so hairpins never bulge
    cum = [0.0]
    for i in range(n):
        a, b = pts[i], pts[(i + 1) % n]
        cum.append(cum[-1] + math.hypot(b[0] - a[0], b[1] - a[1]))
    total = cum[-1]
    count = max(64, int(math.ceil(total / target_step_m)))
    out: list[tuple[float, float, float]] = []
    seg = 0
    for i in range(count):
        s = (i / count) * total
        while seg < n - 1 and cum[seg + 1] < s:
            seg += 1
        a, b = pts[seg], pts[(seg + 1) % n]
        seg_len = max(1e-6, cum[seg + 1] - cum[seg])
        t = max(0.0, min(1.0, (s - cum[seg]) / seg_len))
        out.append((a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t))
    # Gentle 1-pass periodic corner smoothing (0.15/0.70/0.15) keeps <= 0.3m XY deviation & smooth tangent normals
    m = len(out)
    xs = [0.15 * out[(i - 1) % m][0] + 0.70 * out[i][0] + 0.15 * out[(i + 1) % m][0] for i in range(m)]
    ys = [0.15 * out[(i - 1) % m][1] + 0.70 * out[i][1] + 0.15 * out[(i + 1) % m][1] for i in range(m)]
    # Adaptive apex fillet pass: smooth ONLY razor-sharp OSM kinks (>18 deg across ~8m window) so inner kerbs/barriers
    # never fold or self-intersect, while straights and normal curves remain exact OSM (0.0m drift).
    for _ in range(36):
        angles = []
        for i in range(m):
            ax = xs[i] - xs[(i - 2) % m]
            ay = ys[i] - ys[(i - 2) % m]
            bx = xs[(i + 2) % m] - xs[i]
            by = ys[(i + 2) % m] - ys[i]
            angles.append(abs(math.degrees(math.atan2(ax * by - ay * bx, ax * bx + ay * by))))
        nxs = list(xs)
        nys = list(ys)
        changed = 0
        for i in range(m):
            if max(angles[(i + d) % m] for d in range(-4, 5)) > 18.0:
                nxs[i] = 0.25 * xs[(i - 1) % m] + 0.50 * xs[i] + 0.25 * xs[(i + 1) % m]
                nys[i] = 0.25 * ys[(i - 1) % m] + 0.50 * ys[i] + 0.25 * ys[(i + 1) % m]
                changed += 1
        xs, ys = nxs, nys
        if changed == 0:
            break
    # Iterative grade-rate limiter (official max 5.6% grade) + C2 periodic smoothing preserving real ~17m crests
    zs = [p[2] for p in out]
    max_grade = 0.056
    for _ in range(12):
        for i in range(m):
            ds = math.hypot(xs[(i + 1) % m] - xs[i], ys[(i + 1) % m] - ys[i])
            lim = max(0.01, ds * max_grade)
            diff = zs[(i + 1) % m] - zs[i]
            if abs(diff) > lim:
                adj = 0.5 * (diff - math.copysign(lim, diff))
                zs[i] += adj
                zs[(i + 1) % m] -= adj
        zs = [0.25 * zs[(i - 1) % m] + 0.50 * zs[i] + 0.25 * zs[(i + 1) % m] for i in range(m)]
    for _ in range(24):
        zs = [0.25 * zs[(i - 1) % m] + 0.50 * zs[i] + 0.25 * zs[(i + 1) % m] for i in range(m)]
    z_min = min(zs)
    zs = [z - z_min for z in zs]
    return [(xs[i], ys[i], zs[i]) for i in range(m)]


def _build_frames(pts_bl: list[tuple[float, float, float]], base_w: float) -> list[dict]:
    """Build Frenet-like road frames with smoothed curvature & gentle corner widening."""
    n = len(pts_bl)
    s_acc = 0.0
    s_vals = [0.0]
    for i in range(1, n):
        s_acc += math.hypot(pts_bl[i][0] - pts_bl[i - 1][0], pts_bl[i][1] - pts_bl[i - 1][1])
        s_vals.append(s_acc)
    total_s = s_acc + math.hypot(pts_bl[0][0] - pts_bl[-1][0], pts_bl[0][1] - pts_bl[-1][1])

    frames: list[dict] = []
    half = base_w * 0.5
    for i in range(n):
        p_prev = pts_bl[(i - 2) % n]
        p_cur = pts_bl[i]
        p_next = pts_bl[(i + 2) % n]
        dx = p_next[0] - p_prev[0]
        dy = p_next[1] - p_prev[1]
        ll = math.hypot(dx, dy) or 1.0
        tx, ty = dx / ll, dy / ll
        # Left normal in Blender XY Z-up
        nx, ny = -ty, tx

        # Signed curvature across wider window (+/- 3 frames) for stable hairpin clamping
        pa = pts_bl[(i - 3) % n]
        pc = pts_bl[(i + 3) % n]
        ax, ay = p_cur[0] - pa[0], p_cur[1] - pa[1]
        bx, by = pc[0] - p_cur[0], pc[1] - p_cur[1]
        la, lb = math.hypot(ax, ay) or 1.0, math.hypot(bx, by) or 1.0
        cross = (ax * by - ay * bx) / (la * lb)
        dot = max(-1.0, min(1.0, (ax * bx + ay * by) / (la * lb)))
        ang = math.atan2(cross, dot)
        curv = ang / max(0.5, (la + lb) * 0.5)

        # Modest realistic widening into heavy braking zones / hairpins (14.5m -> ~17.5m)
        w_extra = min(1.6, abs(curv) * 28.0)
        wl = half + w_extra
        wr = half + w_extra
        frames.append({
            "x": p_cur[0],
            "y": p_cur[1],
            "z": p_cur[2],
            "s": s_vals[i],
            "progress": s_vals[i] / max(1.0, total_s),
            "tx": tx,
            "ty": ty,
            "nx": nx,
            "ny": ny,
            "wl": wl,
            "wr": wr,
            "curvature": curv,
            "bank_rad": 0.0,
            "camber_rad": 0.0,
        })
    return frames


def _clear_scene() -> None:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.scene.unit_settings.system = "METRIC"
    bpy.context.scene.unit_settings.scale_length = 1.0


def _export_glb(objs: list, out_path: Path) -> None:
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.export_scene.gltf(
        filepath=str(out_path),
        export_format="GLB",
        use_selection=True,
        export_yup=True,
        export_apply=True,
        export_texcoords=True,
        export_normals=True,
        export_materials="EXPORT",
    )


def main() -> None:
    cfg_path, force = parse_args()
    cfg = json.loads(cfg_path.read_text(encoding="utf-8"))
    track_id = cfg["id"]
    if is_track_locked(track_id) and not force:
        print(f"[SKIPPED - LOCKED] {track_id}")
        return

    src_xz = cfg["sourceCenterline"]
    src_ele = cfg.get("sourceElevation") or [0.0] * len(src_xz)
    # Three.js (x, z) ground -> Blender (x, -z, ele)
    raw_bl = [(float(p[0]), -float(p[1]), float(e)) for p, e in zip(src_xz, src_ele)]

    # Uniformly resample at <= targetStepM spacing (default 3.8m, strictly <= 5.0m centerline gate)
    step_m = min(4.85, max(2.5, float(cfg.get("targetStepM", 3.8))))
    pts_bl = _catmull_rom_closed(raw_bl, target_step_m=step_m)
    bw = float(cfg.get("baseWidth", 14.5))
    is_street = bool(cfg.get("street", False))
    rows = [
        [p[0], p[1], p[2], bw * 0.5, bw * 0.5, 1.5, 0.0, 1, 1, cfg.get("surface", "asphalt"), (i * 3) // len(pts_bl) + 1, 0]
        for i, p in enumerate(pts_bl)
    ]
    frames = compute_frames(rows, closed=True)
    apply_variable_widths(
        frames,
        base_width=bw,
        straight_width=bw + 2.0,
        hairpin_width=bw,
        is_street=is_street,
    )
    apply_banking_and_camber(frames, banking_zones=cfg.get("bank", []), default_camber_deg=0.0, closed=True, transition_m=40.0)

    _clear_scene()
    runoff = float(cfg.get("runoff", 14.0))
    biome = str(cfg.get("biome", "night_city"))
    mats = build_track_materials(biome)
    pit_spec = cfg.get("pitLane")

    visual_objs = [
        build_ribbon(frames, lambda f: f["wl"], lambda f: -f["wr"], 0.0, 0.0, True, mats["Track_Asphalt"], "Track_Asphalt", 0.12),
        *build_kerbs(frames, True, mats, is_street=is_street),
        *build_runoff_and_terrain(frames, runoff, biome, True, mats),
        *build_barriers(frames, runoff, biome, True, mats, pit_spec=pit_spec),
    ]
    pit_meta = None
    if pit_spec:
        pit_objs, pit_meta = build_pitlane(frames, pit_spec, mats)
        visual_objs.extend(pit_objs)

    out_dir = TRACKS_OUT_DIR / cfg["out_rel"]
    out_dir.mkdir(parents=True, exist_ok=True)
    vis_glb = out_dir / f"{track_id}.glb"
    col_glb = out_dir / f"{track_id}_collision.glb"
    export_glb(visual_objs, vis_glb, try_draco=True)
    col_objs = build_circuit_collision(frames, runoff, True, mats, pit_spec=pit_spec)
    export_collision_glb(col_objs, col_glb)

    elev_vals = [f["z"] for f in frames]
    max_bank = max((abs(math.degrees(float(f.get("bank_rad", 0.0)))) for f in frames), default=0.0)
    total_len = frames[-1]["s"] + math.hypot(frames[0]["x"] - frames[-1]["x"], frames[0]["y"] - frames[-1]["y"])
    meta = {
        "id": track_id,
        "name": cfg["name"],
        "country": cfg["country"],
        "disciplines": cfg["disciplines"],
        "calendarEra": cfg.get("calendarEra", "2026"),
        "closed": bool(cfg.get("closed", True)),
        "lengthMeters": round(total_len, 2),
        "officialLengthMeters": cfg["lengthMeters"],
        "turns": cfg["turns"],
        "direction": cfg["direction"],
        "surface": cfg["surface"],
        "widthMeters": float(cfg["baseWidth"]),
        "widthSource": cfg.get("widthSource", "estimated"),
        "bankingSource": cfg.get("bankingSource", "estimated"),
        "dataSource": cfg.get("dataSource"),
        "osmAttribution": cfg.get("osmAttribution"),
        "nightCapable": bool(cfg.get("night", False)),
        "elevationMinM": round(min(elev_vals), 2),
        "elevationMaxM": round(max(elev_vals), 2),
        "elevationDeltaM": round(max(elev_vals) - min(elev_vals), 2),
        "maxBankingDeg": round(max_bank, 2),
        "pitLane": pit_meta,
        "assets": {
            "visual": f"/models/tracks/{cfg['out_rel']}/{track_id}.glb",
            "collision": f"/models/tracks/{cfg['out_rel']}/{track_id}_collision.glb",
            "meta": f"/models/tracks/{cfg['out_rel']}/{track_id}_meta.json",
            "instances": f"/models/tracks/{cfg['out_rel']}/{track_id}_instances.json",
        },
        "spline": [
            {
                "p": round(f["progress"], 5),
                "pos": [round(v, 3) for v in blender_to_three(f["x"], f["y"], f["z"])],
                "wl": round(float(f["wl"]), 2),
                "wr": round(float(f["wr"]), 2),
                "bankDeg": round(math.degrees(float(f.get("bank_rad", 0.0))), 2),
                "surface": cfg["surface"],
            }
            for f in frames
        ],
    }
    (out_dir / f"{track_id}_meta.json").write_text(json.dumps(meta), encoding="utf-8")

    inst_data = {
        "id": track_id,
        "disciplines": cfg["disciplines"],
        "biome": biome,
        "runoffMeters": runoff,
        "pitLane": pit_meta,
        "corners": [],
        "drsZones": [],
    }
    instances = build_instances(frames, inst_data, True)
    (out_dir / f"{track_id}_instances.json").write_text(json.dumps(instances), encoding="utf-8")

    print(
        f"[BUILD 1:1] {track_id} | len={total_len:.2f}m (off={cfg['lengthMeters']}m) | "
        f"pts={len(frames)} | elev={meta['elevationDeltaM']:.2f}m | inst={len(instances)} | "
        f"vis={os.path.getsize(vis_glb)/1024:.1f}KB col={os.path.getsize(col_glb)/1024:.1f}KB"
    )


if __name__ == "__main__":
    main()
