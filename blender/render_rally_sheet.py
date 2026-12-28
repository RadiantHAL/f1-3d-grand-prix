"""Render front-3/4 and rear-3/4 contact sheets for all 38 Rally vehicles.

Two-step so Pillow is never required inside Blender's Python:
  1. Render tiles:
     /Applications/Blender.app/Contents/MacOS/Blender --background --python blender/render_rally_sheet.py -- tiles
  2. Composite contact sheets with system python3 + Pillow:
     python3 blender/render_rally_sheet.py composite
"""

from __future__ import annotations

import json
import os
import sys

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
PROJECT_ROOT = os.path.dirname(SCRIPT_DIR)
SPEC_PATH = os.path.join(SCRIPT_DIR, "specs", "rally.json")
RALLY_DIR = os.path.join(PROJECT_ROOT, "public", "models", "vehicles", "rally")
TILE_DIR = os.path.join(SCRIPT_DIR, "output_models", "_rally_tiles")
OUT_FRONT = os.path.join(SCRIPT_DIR, "output_models", "rally_sheet_front.png")
OUT_REAR = os.path.join(SCRIPT_DIR, "output_models", "rally_sheet_rear.png")


def render_tiles():
    import bpy
    import mathutils

    os.makedirs(TILE_DIR, exist_ok=True)
    vehicles = json.load(open(SPEC_PATH, encoding="utf-8"))["vehicles"]
    for v in vehicles:
        cid = v["id"]
        glb = os.path.join(RALLY_DIR, f"{cid}_lod0.glb")
        if not os.path.exists(glb):
            continue
        for view, cam_loc in (("front", (6.2, -5.0, 2.3)), ("rear", (-6.2, 5.0, 2.3))):
            out_tile = os.path.join(TILE_DIR, f"{cid}_{view}.png")
            if os.path.exists(out_tile):
                continue
            bpy.ops.wm.read_factory_settings(use_empty=True)
            bpy.ops.import_scene.gltf(filepath=glb)
            sc = bpy.context.scene
            sc.render.engine = "CYCLES"
            sc.cycles.samples = 12
            sc.cycles.use_denoising = False
            sc.render.film_transparent = True
            sc.render.resolution_x = 640
            sc.render.resolution_y = 380

            cam = bpy.data.objects.new("Cam", bpy.data.cameras.new("Cam"))
            sc.collection.objects.link(cam)
            sc.camera = cam
            cam.data.lens = 58
            cam.location = cam_loc
            cam.rotation_euler = (mathutils.Vector((0.0, 0.0, 0.55)) - cam.location).to_track_quat("-Z", "Y").to_euler()

            sun = bpy.data.objects.new("Sun", bpy.data.lights.new("Sun", "SUN"))
            sun.data.energy = 3.2
            sun.rotation_euler = (0.58, 0.25, 0.35 if view == "front" else 3.5)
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
    print(f"[RALLY TILES DONE] {TILE_DIR}")


def composite_sheets():
    from PIL import Image, ImageDraw, ImageFont

    vehicles = json.load(open(SPEC_PATH, encoding="utf-8"))["vehicles"]
    COLS, TW, TH, LABEL = 6, 640, 380, 66
    rows = (len(vehicles) + COLS - 1) // COLS
    try:
        f_title = ImageFont.truetype("/System/Library/Fonts/Supplemental/Arial Bold.ttf", 22)
        f_sub = ImageFont.truetype("/System/Library/Fonts/Supplemental/Arial.ttf", 16)
    except OSError:
        f_title = ImageFont.load_default(size=22)
        f_sub = ImageFont.load_default(size=16)

    for view, out_path in (("front", OUT_FRONT), ("rear", OUT_REAR)):
        sheet = Image.new("RGB", (COLS * TW, rows * (TH + LABEL) + 70), (28, 32, 40))
        draw = ImageDraw.Draw(sheet)
        draw.text((COLS * TW // 2, 34), f"RALLY 1:1 COLLECTION — {view.upper()} 3/4 VIEW ({len(vehicles)} CARS)", font=f_title, fill=(242, 244, 248), anchor="mm")
        for idx, v in enumerate(vehicles):
            tile_p = os.path.join(TILE_DIR, f"{v['id']}_{view}.png")
            if not os.path.exists(tile_p):
                continue
            tile = Image.open(tile_p).convert("RGBA")
            x = (idx % COLS) * TW
            y = 70 + (idx // COLS) * (TH + LABEL)
            draw.rectangle([x + 6, y + 6, x + TW - 6, y + TH + LABEL - 6], fill=(42, 46, 56))
            sheet.paste(tile, (x, y), tile)
            draw.text((x + TW // 2, y + TH + 18), f"#{v['number']} {v['display_name']}", font=f_title, fill=(245, 247, 250), anchor="mm")
            draw.text((x + TW // 2, y + TH + 44), f"{v['spec_class']} • {v['team_label']}", font=f_sub, fill=(182, 189, 204), anchor="mm")
        sheet.save(out_path, "PNG")
        print(f"[RALLY SHEET] Saved {out_path}")


if __name__ == "__main__":
    mode = sys.argv[sys.argv.index("--") + 1] if "--" in sys.argv else (sys.argv[1] if len(sys.argv) > 1 else "composite")
    if mode == "tiles":
        render_tiles()
    else:
        composite_sheets()
