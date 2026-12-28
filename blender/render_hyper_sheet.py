"""Render side-by-side contact sheet for all 11 Endurance Hypercars.

Two-step (no Pillow needed inside Blender):
  1. /Applications/Blender.app/Contents/MacOS/Blender --background --python blender/render_hyper_sheet.py -- tiles
  2. python3 blender/render_hyper_sheet.py composite
"""

from __future__ import annotations

import json
import os
import sys

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
PROJECT_ROOT = os.path.dirname(SCRIPT_DIR)
SPEC_PATH = os.path.join(SCRIPT_DIR, "specs", "endurance.json")
HYPER_DIR = os.path.join(PROJECT_ROOT, "public", "models", "vehicles", "endurance")
TILE_DIR = os.path.join(SCRIPT_DIR, "output_models", "_hyper_tiles")
OUT_SHEET = os.path.join(SCRIPT_DIR, "output_models", "hyper_sheet.png")


def render_tiles():
    import bpy
    import mathutils

    os.makedirs(TILE_DIR, exist_ok=True)
    vehicles = json.load(open(SPEC_PATH, encoding="utf-8"))["vehicles"]
    for v in vehicles:
        cid = v["id"]
        glb = os.path.join(HYPER_DIR, f"{cid}_lod0.glb")
        if not os.path.exists(glb):
            continue
        out_tile = os.path.join(TILE_DIR, f"{cid}.png")
        if os.path.exists(out_tile):
            continue
        bpy.ops.wm.read_factory_settings(use_empty=True)
        bpy.ops.import_scene.gltf(filepath=glb)
        sc = bpy.context.scene
        sc.render.engine = "CYCLES"
        sc.cycles.samples = 16
        sc.cycles.use_denoising = False
        sc.render.film_transparent = True
        sc.render.resolution_x = 900
        sc.render.resolution_y = 540

        cam = bpy.data.objects.new("Cam", bpy.data.cameras.new("Cam"))
        sc.collection.objects.link(cam)
        sc.camera = cam
        cam.data.lens = 64
        cam.location = (7.4, -5.8, 2.7)
        cam.rotation_euler = (mathutils.Vector((0.0, 0.0, 0.42)) - cam.location).to_track_quat("-Z", "Y").to_euler()

        sun = bpy.data.objects.new("Sun", bpy.data.lights.new("Sun", "SUN"))
        sun.data.energy = 3.2
        sun.rotation_euler = (0.58, 0.25, 0.35)
        sc.collection.objects.link(sun)
        for pos, power in (((-2, 5, 6), 80), ((6, 3, 2.5), 55)):
            area = bpy.data.objects.new("Area", bpy.data.lights.new("Area", "AREA"))
            area.data.energy, area.data.size, area.location = power, 3.8, pos
            area.rotation_euler = (-mathutils.Vector(pos)).to_track_quat("-Z", "Y").to_euler()
            sc.collection.objects.link(area)

        sc.world = bpy.data.worlds.new("Studio")
        sc.world.use_nodes = True
        bg = sc.world.node_tree.nodes.get("Background")
        if bg:
            bg.inputs[0].default_value = (0.48, 0.50, 0.54, 1.0)
            bg.inputs[1].default_value = 0.85

        sc.render.filepath = out_tile
        bpy.ops.render.render(write_still=True)
    print(f"[HYPER TILES DONE] {TILE_DIR}")


def composite_sheet():
    from PIL import Image, ImageDraw, ImageFont

    vehicles = json.load(open(SPEC_PATH, encoding="utf-8"))["vehicles"]
    COLS, TW, TH, LABEL = 4, 900, 540, 84
    rows = (len(vehicles) + COLS - 1) // COLS
    try:
        f_title = ImageFont.truetype("/System/Library/Fonts/Supplemental/Arial Bold.ttf", 30)
        f_sub = ImageFont.truetype("/System/Library/Fonts/Supplemental/Arial.ttf", 22)
    except OSError:
        f_title = ImageFont.load_default(size=30)
        f_sub = ImageFont.load_default(size=22)

    sheet = Image.new("RGB", (COLS * TW, rows * (TH + LABEL) + 90), (24, 28, 36))
    draw = ImageDraw.Draw(sheet)
    draw.text((COLS * TW // 2, 44), f"ENDURANCE HYPERCAR 1:1 COLLECTION — ALL {len(vehicles)} LMH / LMDh", font=f_title, fill=(244, 246, 250), anchor="mm")
    for idx, v in enumerate(vehicles):
        tile_p = os.path.join(TILE_DIR, f"{v['id']}.png")
        if not os.path.exists(tile_p):
            continue
        tile = Image.open(tile_p).convert("RGBA")
        x = (idx % COLS) * TW
        y = 90 + (idx // COLS) * (TH + LABEL)
        draw.rectangle([x + 8, y + 8, x + TW - 8, y + TH + LABEL - 8], fill=(38, 42, 52))
        sheet.paste(tile, (x, y), tile)
        draw.text((x + TW // 2, y + TH + 24), f"#{v['number']} {v['display_name']}", font=f_title, fill=(248, 250, 252), anchor="mm")
        draw.text((x + TW // 2, y + TH + 56), v["team_label"], font=f_sub, fill=(182, 189, 204), anchor="mm")
    sheet.save(OUT_SHEET, "PNG")
    print(f"[HYPER SHEET] Saved {OUT_SHEET}")


if __name__ == "__main__":
    mode = sys.argv[sys.argv.index("--") + 1] if "--" in sys.argv else (sys.argv[1] if len(sys.argv) > 1 else "composite")
    if mode == "tiles":
        render_tiles()
    else:
        composite_sheet()
