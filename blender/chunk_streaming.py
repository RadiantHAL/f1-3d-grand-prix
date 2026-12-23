"""Spatial 1 km chunk segmentation and GLB export for long endurance and rally stages."""
import math
from pathlib import Path
from collision_engine import simplify_frames
from config import blender_to_three
from geometry_engine import build_ribbon
from glb_exporter import export_collision_glb, export_glb


def build_chunked_stage(frames: list[dict], runoff: float, chunk_m: float, out_dir: Path, mats: dict, track_id: str) -> list[dict]:
    chunks = []
    col_objs = []
    total_len = frames[-1]["s"]
    num_chunks = max(1, int(math.ceil(total_len / chunk_m)))
    out_idx = 0

    for c_idx in range(num_chunks):
        s0 = c_idx * chunk_m
        s1 = (c_idx + 1) * chunk_m + 15.0  # overlap eliminates hairline seams
        i_start = next((i for i, f in enumerate(frames) if f["s"] >= s0), 0)
        i_end = next((i for i, f in enumerate(frames) if f["s"] > s1), len(frames))
        if i_start > 0:
            i_start -= 1
        if i_end - i_start < 4:
            continue

        c_objs = [
            build_ribbon(frames, lambda f: f["wl"], lambda f: -f["wr"], 0.0, 0.0, False, mats["Track_Gravel"], f"Track_Gravel_C{out_idx:02d}", 0.15, i_start, i_end),
            build_ribbon(frames, lambda f: f["wl"] + runoff, lambda f: f["wl"], -0.4, 0.0, False, mats["Track_Dirt"], f"Track_Dirt_L_C{out_idx:02d}", 0.08, i_start, i_end),
            build_ribbon(frames, lambda f: -f["wr"], lambda f: -(f["wr"] + runoff), 0.0, -0.4, False, mats["Track_Dirt"], f"Track_Dirt_R_C{out_idx:02d}", 0.08, i_start, i_end),
            build_ribbon(frames, lambda f: f["wl"] + runoff + 38.0, lambda f: f["wl"] + runoff, 3.5, -0.4, False, mats["Terrain_Base"], f"Terrain_L_C{out_idx:02d}", 0.02, i_start, i_end),
            build_ribbon(frames, lambda f: -(f["wr"] + runoff), lambda f: -(f["wr"] + runoff + 38.0), -0.4, 3.5, False, mats["Terrain_Base"], f"Terrain_R_C{out_idx:02d}", 0.02, i_start, i_end),
        ]
        fname = f"chunk_{out_idx:02d}.glb"
        export_glb(c_objs, out_dir / fname, try_draco=True)
        col_frames = simplify_frames(frames[i_start:i_end], 1.5, False)
        col_objs.append(
            build_ribbon(col_frames, lambda f: f["wl"] + 1.5, lambda f: -(f["wr"] + 1.5), 0.0, 0.0, False, mats["Track_Collision"], f"Track_Collision_C{out_idx:02d}", 0.1)
        )

        mid = frames[(i_start + i_end) // 2]
        chunks.append({
            "index": out_idx,
            "file": fname,
            "startM": round(s0, 1),
            "endM": round(min(total_len, s1), 1),
            "center": blender_to_three(mid["x"], mid["y"], mid["z"]),
        })
        out_idx += 1

    export_collision_glb(col_objs, out_dir / f"{track_id}_collision.glb")
    return chunks
