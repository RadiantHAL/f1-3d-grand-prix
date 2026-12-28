"""Render studio transparent tiles for both F1 verification sheets (composited with Pillow).

Usage:
  Blender --background --python blender/render_f1_sheets.py -- spec
  Blender --background --python blender/render_f1_sheets.py -- grid
"""

from __future__ import annotations

import json
import math
import os
import sys
import bpy
import mathutils

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
PROJECT_ROOT = os.path.dirname(SCRIPT_DIR)
F1_DIR = os.path.join(PROJECT_ROOT, "public", "models", "vehicles", "f1")
TILE_DIR = os.path.join(SCRIPT_DIR, "output_models", "_f1_tiles")
os.makedirs(TILE_DIR, exist_ok=True)


def _setup_studio(sc, res_x, res_y):
    sc.render.engine = "CYCLES"
    sc.cycles.samples = 20
    sc.cycles.use_denoising = False
    sc.render.film_transparent = True
    sc.render.resolution_x = res_x
    sc.render.resolution_y = res_y

    sun = bpy.data.objects.new("Sun", bpy.data.lights.new("Sun", "SUN"))
    sun.data.energy = 3.2
    sun.rotation_euler = (0.58, 0.25, 0.35)
    sc.collection.objects.link(sun)

    for pos, power, size in (((-2, 5, 6), 85, 4.0), ((6, -4, 3), 75, 4.0), ((2, 4, 2.5), 45, 3.0)):
        area = bpy.data.objects.new("Area", bpy.data.lights.new("Area", "AREA"))
        area.data.energy = power
        area.data.size = size
        area.location = pos
        area.rotation_euler = (-mathutils.Vector(pos)).to_track_quat("-Z", "Y").to_euler()
        sc.collection.objects.link(area)

    sc.world = bpy.data.worlds.new("Studio")
    sc.world.use_nodes = True
    nt = sc.world.node_tree
    bg = nt.nodes.get("Background")
    if bg:
        bg.inputs[0].default_value = (0.58, 0.60, 0.63, 1.0)
        bg.inputs[1].default_value = 0.85


def _import_f1(car_id: str):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=os.path.join(F1_DIR, f"{car_id}_lod0.glb"))
    # Hide damage & puncture nodes by default (glTF exports all meshes visible)
    hide_prefixes = (
        "Tire_Deflated_",
        "Tire_Shredded_",
        "front_wing_fracture_",
        "sidepod_damage_",
        "floor_damage_",
    )
    for o in bpy.data.objects:
        if o.name.startswith(hide_prefixes):
            o.hide_render = True
            o.hide_viewport = True


def _render_cam(out_name: str, loc, target, lens=55, ortho=False, ortho_scale=6.4, res_x=1100, res_y=640):
    sc = bpy.context.scene
    _setup_studio(sc, res_x, res_y)
    cam = bpy.data.objects.new("Cam", bpy.data.cameras.new("Cam"))
    sc.collection.objects.link(cam)
    sc.camera = cam
    cam.location = loc
    if ortho:
        cam.data.type = "ORTHO"
        cam.data.ortho_scale = ortho_scale
    else:
        cam.data.lens = lens
    cam.rotation_euler = (mathutils.Vector(target) - cam.location).to_track_quat("-Z", "Y").to_euler()
    sc.render.filepath = os.path.join(TILE_DIR, out_name)
    bpy.ops.render.render(write_still=True)


def _apply_damage_preview():
    # Stage 3 broken front wing + deflated FL + shredded RL + sidepod/floor damage overlays
    hide_names = {
        "front_wing_endplate_L",
        "front_wing_endplate_R",
        "front_wing_flap_L",
        "front_wing_flap_R",
        "front_wing_main",
        "Tire_Mesh_FL",
        "Tire_Mesh_RL",
    }
    show_names = {
        "front_wing_fracture_L",
        "front_wing_fracture_R",
        "Tire_Deflated_FL",
        "Tire_Shredded_RL",
        "sidepod_damage_L",
        "floor_damage_L",
    }
    for o in bpy.data.objects:
        if o.name in hide_names:
            o.hide_render = True
        if o.name in show_names:
            o.hide_render = False
        if o.name == "Susp_FL":
            o.location.z -= 0.030
        if o.name == "Susp_RL":
            o.location.z -= 0.035


def render_spec_tiles():
    for car_id, tag in (("ferrari_sf25", "2025"), ("mclaren_mcl40", "2026")):
        _import_f1(car_id)
        _render_cam(f"{tag}_34.png", (6.9, -5.6, 2.55), (0.0, 0.0, 0.34), lens=54, res_x=1100, res_y=620)
        _render_cam(f"{tag}_side.png", (0.0, -7.8, 0.52), (0.0, 0.0, 0.44), ortho=True, ortho_scale=6.15, res_x=1100, res_y=460)
        _render_cam(f"{tag}_top.png", (0.0, 0.0, 8.2), (0.0, 0.0, 0.0), ortho=True, ortho_scale=6.15, res_x=1100, res_y=500)

    # Damage preview on 2025 Ferrari SF-25
    _import_f1("ferrari_sf25")
    _apply_damage_preview()
    _render_cam("damage_2025.png", (6.8, -5.4, 2.35), (0.1, 0.0, 0.30), lens=54, res_x=1100, res_y=620)

    # Active aero preview on 2026 McLaren MCL40 (active aero open)
    _import_f1("mclaren_mcl40")
    for o in bpy.data.objects:
        if o.name == "DRS_Flap":
            o.rotation_euler.y = 0.55
        if o.name.startswith("Active_FrontFlap_"):
            o.rotation_euler.y = 0.28
    _render_cam("active_2026.png", (6.8, -5.4, 2.35), (0.1, 0.0, 0.30), lens=54, res_x=1100, res_y=620)


def render_grid_tiles():
    spec_path = os.path.join(SCRIPT_DIR, "specs", "f1.json")
    vehicles = json.load(open(spec_path))["vehicles"]
    for v in vehicles:
        car_id = v["id"]
        out_p = os.path.join(TILE_DIR, f"grid_{car_id}.png")
        if os.path.exists(out_p):
            continue
        _import_f1(car_id)
        _render_cam(f"grid_{car_id}.png", (6.8, -5.4, 2.45), (0.0, 0.0, 0.35), lens=54, res_x=640, res_y=360)


def main():
    argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else ["spec"]
    mode = argv[0] if argv else "spec"
    if mode == "spec":
        render_spec_tiles()
    elif mode == "grid":
        render_grid_tiles()
    print(f"[RENDER DONE] mode={mode} dir={TILE_DIR}")


if __name__ == "__main__":
    main()
