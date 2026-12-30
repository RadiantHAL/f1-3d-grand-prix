"""Render front-3/4 and rear-3/4 Cycles studio contact sheets for all 10 NASCAR vehicles.

Two-step (uses system python3 + Pillow for crisp sheet compositing):
  1. Render tiles:
     /Applications/Blender.app/Contents/MacOS/Blender --background --python blender/render_nascar_sheet.py -- tiles
  2. Composite sheets:
     python3 blender/render_nascar_sheet.py composite
"""

from __future__ import annotations

import json
import os
import sys

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
PROJECT_ROOT = os.path.dirname(SCRIPT_DIR)
SPEC_PATH = os.path.join(SCRIPT_DIR, "specs", "nascar.json")
NASCAR_DIR = os.path.join(PROJECT_ROOT, "public", "models", "vehicles", "nascar")
TILE_DIR = os.path.join(SCRIPT_DIR, "output_models", "_nascar_tiles")
OUT_FRONT = os.path.join(SCRIPT_DIR, "output_models", "nascar_sheet_front.png")
OUT_REAR = os.path.join(SCRIPT_DIR, "output_models", "nascar_sheet_rear.png")


def render_tiles():
    import bpy
    import mathutils

    os.makedirs(TILE_DIR, exist_ok=True)
    vehicles = json.load(open(SPEC_PATH, encoding="utf-8"))["vehicles"]
    for v in vehicles:
        cid = v["id"]
        glb = os.path.join(NASCAR_DIR, f"{cid}_lod0.glb")
        if not os.path.exists(glb):
            continue
        for view, cam_loc in (("front", (6.5, -5.2, 2.2)), ("rear", (-6.5, 5.2, 2.2))):
            out_tile = os.path.join(TILE_DIR, f"{cid}_{view}.png")
            bpy.ops.wm.read_factory_settings(use_empty=True)
            bpy.ops.import_scene.gltf(filepath=glb)
            sc = bpy.context.scene
            sc.render.engine = "CYCLES"
            sc.cycles.samples = 14
            sc.cycles.use_denoising = False
            sc.render.film_transparent = True
            sc.render.resolution_x = 640
            sc.render.resolution_y = 380

            cam = bpy.data.objects.new("Cam", bpy.data.cameras.new("Cam"))
            sc.collection.objects.link(cam)
            sc.camera = cam
            cam.data.lens = 58
            cam.location = cam_loc
            cam.rotation_euler = (mathutils.Vector((0.0, 0.0, 0.56)) - cam.location).to_track_quat("-Z", "Y").to_euler()

            sun = bpy.data.objects.new("Sun", bpy.data.lights.new("Sun", "SUN"))
            sun.data.energy = 3.4
            sun.rotation_euler = (0.55, 0.22, 0.35 if view == "front" else 3.5)
            sc.collection.objects.link(sun)
            for pos, power in (((-2, 5, 6), 75), ((5, -4, 3), 65)):
                area = bpy.data.objects.new("Area", bpy.data.lights.new("Area", "AREA"))
                area.data.energy, area.data.size, area.location = power, 3.8, pos
                area.rotation_euler = (-mathutils.Vector(pos)).to_track_quat("-Z", "Y").to_euler()
                sc.collection.objects.link(area)

            sc.world = bpy.data.worlds.new("Studio")
            sc.world.use_nodes = True
            bg = sc.world.node_tree.nodes.get("Background")
            if bg:
                bg.inputs[0].default_value = (0.52, 0.54, 0.58, 1.0)
                bg.inputs[1].default_value = 0.85

            sc.render.filepath = out_tile
            bpy.ops.render.render(write_still=True)
    print(f"[NASCAR TILES DONE] {TILE_DIR}")


def composite_sheets():
    from PIL import Image, ImageDraw, ImageFont

    vehicles = json.load(open(SPEC_PATH, encoding="utf-8"))["vehicles"]
    COLS, TW, TH, LABEL = 5, 640, 380, 72
    rows = (len(vehicles) + COLS - 1) // COLS
    try:
        f_title = ImageFont.truetype("/System/Library/Fonts/Supplemental/Arial Black.ttf", 22)
        f_sub = ImageFont.truetype("/System/Library/Fonts/Supplemental/Arial Bold.ttf", 16)
    except OSError:
        f_title = ImageFont.load_default(size=22)
        f_sub = ImageFont.load_default(size=16)

    for view, out_path in (("front", OUT_FRONT), ("rear", OUT_REAR)):
        sheet = Image.new("RGB", (COLS * TW, rows * (TH + LABEL) + 74), (24, 28, 36))
        draw = ImageDraw.Draw(sheet)
        draw.text((COLS * TW // 2, 36), f"2026 NASCAR NEXT GEN 1:1 — {view.upper()} 3/4 STUDIO VIEW ({len(vehicles)} CARS)", font=f_title, fill=(244, 246, 250), anchor="mm")
        for idx, v in enumerate(vehicles):
            tile_p = os.path.join(TILE_DIR, f"{v['id']}_{view}.png")
            if not os.path.exists(tile_p):
                continue
            tile = Image.open(tile_p).convert("RGBA")
            x = (idx % COLS) * TW
            y = 74 + (idx // COLS) * (TH + LABEL)
            draw.rectangle([x + 6, y + 6, x + TW - 6, y + TH + LABEL - 6], fill=(40, 45, 55))
            sheet.paste(tile, (x, y), tile)
            draw.text((x + TW // 2, y + TH + 20), f"#{v['number']} {v['display_name']}", font=f_title, fill=(246, 248, 252), anchor="mm")
            draw.text((x + TW // 2, y + TH + 48), f"{v.get('oem','').upper()} • {v.get('spoiler_preset','').upper()} SPOILER", font=f_sub, fill=(178, 188, 206), anchor="mm")
        sheet.save(out_path, "PNG")
        print(f"[NASCAR SHEET] Saved {out_path}")


if __name__ == "__main__":
    mode = sys.argv[sys.argv.index("--") + 1] if "--" in sys.argv else (sys.argv[1] if len(sys.argv) > 1 else "composite")
    if mode == "tiles":
        render_tiles()
    else:
        composite_sheets()
