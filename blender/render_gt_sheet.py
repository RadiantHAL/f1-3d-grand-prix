"""Render contact sheet covering ALL 37 GT / GT3 / GT4 / GT2 / GTE / CUP vehicles.

Two-step (no Pillow needed inside Blender):
  1. /Applications/Blender.app/Contents/MacOS/Blender --background --python blender/render_gt_sheet.py -- tiles
  2. python3 blender/render_gt_sheet.py composite
"""

from __future__ import annotations

import json
import os
import sys

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
PROJECT_ROOT = os.path.dirname(SCRIPT_DIR)
SPEC_PATH = os.path.join(SCRIPT_DIR, "specs", "gt.json")
GT_DIR = os.path.join(PROJECT_ROOT, "public", "models", "vehicles", "gt")
TILE_DIR = os.path.join(SCRIPT_DIR, "output_models", "_gt_tiles")
OUT_SHEET = os.path.join(SCRIPT_DIR, "output_models", "gt_sheet.png")


def render_tiles():
    import bpy
    import mathutils

    os.makedirs(TILE_DIR, exist_ok=True)
    vehicles = json.load(open(SPEC_PATH, encoding="utf-8"))["vehicles"]
    for v in vehicles:
        cid = v["id"]
        glb = os.path.join(GT_DIR, f"{cid}_lod0.glb")
        if not os.path.exists(glb):
            continue
        out_tile = os.path.join(TILE_DIR, f"{cid}.png")
        if os.path.exists(out_tile):
            continue
        bpy.ops.wm.read_factory_settings(use_empty=True)
        bpy.ops.import_scene.gltf(filepath=glb)
        sc = bpy.context.scene
        sc.render.engine = "CYCLES"
        sc.cycles.samples = 12
        sc.cycles.use_denoising = False
        sc.render.film_transparent = True
        sc.render.resolution_x = 680
        sc.render.resolution_y = 400

        cam = bpy.data.objects.new("Cam", bpy.data.cameras.new("Cam"))
        sc.collection.objects.link(cam)
        sc.camera = cam
        cam.data.lens = 64
        cam.location = (7.2, -5.6, 2.5)
        cam.rotation_euler = (mathutils.Vector((0.0, 0.0, 0.48)) - cam.location).to_track_quat("-Z", "Y").to_euler()

        sun = bpy.data.objects.new("Sun", bpy.data.lights.new("Sun", "SUN"))
        sun.data.energy = 3.2
        sun.rotation_euler = (0.58, 0.25, 0.35)
        sc.collection.objects.link(sun)
        for pos, power in (((-2, 5, 6), 65), ((5, -4, 3), 55)):
            area = bpy.data.objects.new("Area", bpy.data.lights.new("Area", "AREA"))
            area.data.energy, area.data.size, area.location = power, 3.5, pos
            area.rotation_euler = (-mathutils.Vector(pos)).to_track_quat("-Z", "Y").to_euler()
            sc.collection.objects.link(area)

        sc.world = bpy.data.worlds.new("Studio")
        sc.world.use_nodes = True
        bg = sc.world.node_tree.nodes.get("Background")
        if bg:
            bg.inputs[0].default_value = (0.52, 0.54, 0.58, 1.0)
            bg.inputs[1].default_value = 0.8

        sc.render.filepath = out_tile
        bpy.ops.render.render(write_still=True)
    print(f"[GT TILES DONE] {TILE_DIR}")


def composite_sheet():
    from PIL import Image, ImageDraw, ImageFont

    vehicles = json.load(open(SPEC_PATH, encoding="utf-8"))["vehicles"]
    COLS, TW, TH, LABEL = 6, 680, 400, 68
    rows = (len(vehicles) + COLS - 1) // COLS
    try:
        f_title = ImageFont.truetype("/System/Library/Fonts/Supplemental/Arial Bold.ttf", 22)
        f_sub = ImageFont.truetype("/System/Library/Fonts/Supplemental/Arial.ttf", 16)
    except OSError:
        f_title = ImageFont.load_default(size=22)
        f_sub = ImageFont.load_default(size=16)

    sheet = Image.new("RGB", (COLS * TW, rows * (TH + LABEL) + 74), (24, 28, 36))
    draw = ImageDraw.Draw(sheet)
    draw.text((COLS * TW // 2, 36), f"GT / GT3 / GT4 / GT2 / GTE / CUP 1:1 COLLECTION — ALL {len(vehicles)} CARS", font=f_title, fill=(244, 246, 250), anchor="mm")
    for idx, v in enumerate(vehicles):
        tile_p = os.path.join(TILE_DIR, f"{v['id']}.png")
        if not os.path.exists(tile_p):
            continue
        tile = Image.open(tile_p).convert("RGBA")
        x = (idx % COLS) * TW
        y = 74 + (idx // COLS) * (TH + LABEL)
        draw.rectangle([x + 6, y + 6, x + TW - 6, y + TH + LABEL - 6], fill=(38, 42, 52))
        sheet.paste(tile, (x, y), tile)
        draw.text((x + TW // 2, y + TH + 18), f"#{v['number']} {v['display_name']}", font=f_title, fill=(246, 248, 252), anchor="mm")
        draw.text((x + TW // 2, y + TH + 45), f"{v['spec_class']} • {v['team_label']}", font=f_sub, fill=(182, 189, 204), anchor="mm")
    sheet.save(OUT_SHEET, "PNG")
    print(f"[GT SHEET] Saved {OUT_SHEET}")


if __name__ == "__main__":
    mode = sys.argv[sys.argv.index("--") + 1] if "--" in sys.argv else (sys.argv[1] if len(sys.argv) > 1 else "composite")
    if mode == "tiles":
        render_tiles()
    else:
        composite_sheet()
