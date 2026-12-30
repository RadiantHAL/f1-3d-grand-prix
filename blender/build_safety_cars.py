#!/usr/bin/env python3
"""Headless Blender 5.3.1 builder for real-life, discipline-specific Safety Cars / Pace Cars.

Reuses existing real-life chassis GLBs under `public/models/vehicles/{gt,rally,nascar}/`,
applies official series livery tints (preserving textured NASCAR OEM liveries), mounts
lightweight emissive roof lightbars (+ rear deck strobes / Rally Zero-Car `0` plates,
NO dynamic point lights), and exports `<id>_lod0.glb` + `<id>_lod1.glb` into
`public/models/safety_cars/`.
"""
from __future__ import annotations

import math
import os
import sys
from pathlib import Path

import bmesh
import bpy
from mathutils import Vector

SCRIPT_DIR = Path(__file__).resolve().parent
ROOT_DIR = SCRIPT_DIR.parent
VEHICLES_DIR = ROOT_DIR / "public" / "models" / "vehicles"
OUT_DIR = ROOT_DIR / "public" / "models" / "safety_cars"


SAFETY_CAR_SPECS = [
    {
        "id": "f1_aston_martin_vantage_sc",
        "source": "gt/aston_martin_vantage_gt3_lod0.glb",
        "primary": (0.000, 0.349, 0.310, 1.0),  # British Racing Green #00594F
        "accent": (0.773, 0.910, 0.424, 1.0),   # Lime #C5E86C
        "tint": True,
        "rear_strobes": False,
        "zero_plates": False,
        "style": "fia",
    },
    {
        "id": "f1_mercedes_amg_gt_sc",
        "source": "gt/mercedes_amg_gt3_lod0.glb",
        "primary": (0.851, 0.016, 0.161, 1.0),  # FIA Red #D90429
        "accent": (0.067, 0.075, 0.094, 1.0),   # Carbon #111318
        "tint": True,
        "rear_strobes": False,
        "zero_plates": False,
        "style": "fia",
    },
    {
        "id": "gt_audi_r8_v10_sc",
        "source": "gt/audi_r8_lms_gt3_lod0.glb",
        "primary": (0.886, 0.910, 0.941, 1.0),  # Silver #E2E8F0
        "accent": (0.863, 0.149, 0.149, 1.0),   # Red #DC2626
        "tint": True,
        "rear_strobes": False,
        "zero_plates": False,
        "style": "fia",
    },
    {
        "id": "gt_bmw_m4_sc",
        "source": "gt/bmw_m4_gt3_lod0.glb",
        "primary": (0.973, 0.980, 0.988, 1.0),  # White #F8FAFC
        "accent": (0.145, 0.388, 0.922, 1.0),   # M Blue #2563EB
        "tint": True,
        "rear_strobes": False,
        "zero_plates": False,
        "style": "fia",
    },
    {
        "id": "endurance_porsche_911_wec_sc",
        "source": "gt/porsche_911_gt3r_lod0.glb",
        "primary": (0.973, 0.980, 0.988, 1.0),  # WEC White #F8FAFC
        "accent": (0.882, 0.024, 0.000, 1.0),   # WEC Red #E10600
        "tint": True,
        "rear_strobes": True,
        "zero_plates": False,
        "style": "wec",
    },
    {
        "id": "rally_gr_yaris_zero_car",
        "source": "rally/toyota_gr_yaris_rally1_lod0.glb",
        "primary": (0.973, 0.980, 0.988, 1.0),  # WRC White #F8FAFC
        "accent": (0.961, 0.620, 0.043, 1.0),   # Amber #F59E0B
        "tint": True,
        "rear_strobes": False,
        "zero_plates": True,
        "style": "rally_zero",
    },
    {
        "id": "nascar_mustang_dark_horse_pace",
        "source": "nascar/ford_mustang_dark_horse_nascar_lod0.glb",
        "primary": (0.973, 0.980, 0.988, 1.0),
        "accent": (0.114, 0.306, 0.847, 1.0),
        "tint": False,
        "rear_strobes": True,
        "zero_plates": False,
        "style": "nascar_pace",
    },
    {
        "id": "nascar_chevy_zl1_pace",
        "source": "nascar/chevy_camaro_zl1_nascar_lod0.glb",
        "primary": (0.863, 0.149, 0.149, 1.0),
        "accent": (0.973, 0.980, 0.988, 1.0),
        "tint": False,
        "rear_strobes": True,
        "zero_plates": False,
        "style": "nascar_pace",
    },
    {
        "id": "nascar_toyota_camry_pace",
        "source": "nascar/toyota_camry_xse_nascar_lod0.glb",
        "primary": (0.973, 0.980, 0.988, 1.0),
        "accent": (0.863, 0.149, 0.149, 1.0),
        "tint": False,
        "rear_strobes": True,
        "zero_plates": False,
        "style": "nascar_pace",
    },
]


def clear_scene() -> None:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.scene.unit_settings.system = "METRIC"
    bpy.context.scene.unit_settings.scale_length = 1.0


def make_emissive_mat(name: str, color: tuple, strength: float = 2.5) -> bpy.types.Material:
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    if bsdf:
        bsdf.inputs["Base Color"].default_value = color
        bsdf.inputs["Roughness"].default_value = 0.2
        if "Emission Color" in bsdf.inputs:
            bsdf.inputs["Emission Color"].default_value = color
            bsdf.inputs["Emission Strength"].default_value = strength
    return mat


def make_std_mat(name: str, color: tuple, metallic: float = 0.4, roughness: float = 0.35) -> bpy.types.Material:
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    if bsdf:
        bsdf.inputs["Base Color"].default_value = color
        bsdf.inputs["Metallic"].default_value = metallic
        bsdf.inputs["Roughness"].default_value = roughness
    return mat


def add_box(name: str, center: tuple, size: tuple, mat: bpy.types.Material) -> bpy.types.Object:
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    for v in bm.verts:
        v.co.x = v.co.x * size[0] + center[0]
        v.co.y = v.co.y * size[1] + center[1]
        v.co.z = v.co.z * size[2] + center[2]
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    obj.data.materials.append(mat)
    bpy.context.scene.collection.objects.link(obj)
    return obj


def compute_body_bounds(objs: list[bpy.types.Object]) -> tuple[float, float, float, float, float]:
    """Return (roof_z, rear_x, front_x, half_width_y, roof_center_x)."""
    roof_z = 1.24
    min_x = 1e9
    max_x = -1e9
    max_y = 0.9
    roof_xs = []
    depsgraph = bpy.context.evaluated_depsgraph_get()
    for obj in objs:
        if obj.type != "MESH":
            continue
        if "wheel" in obj.name.lower() or "wing" in obj.name.lower():
            continue
        eval_obj = obj.evaluated_get(depsgraph)
        mw = obj.matrix_world
        for v in eval_obj.data.vertices:
            co = mw @ v.co
            min_x = min(min_x, co.x)
            max_x = max(max_x, co.x)
            if abs(co.y) < 1.2:
                max_y = max(max_y, abs(co.y))
            if abs(co.y) < 0.65 and -1.0 < co.x < 0.9 and 0.95 < co.z < 1.65:
                if co.z > roof_z - 0.05:
                    if co.z > roof_z:
                        roof_z = co.z
                    roof_xs.append(co.x)
    roof_cx = sum(roof_xs) / len(roof_xs) if roof_xs else -0.05
    if min_x > max_x:
        min_x, max_x = -2.35, 2.35
    return roof_z, min_x, max_x, min(1.08, max(0.86, max_y)), max(-0.45, min(0.35, roof_cx))


def apply_livery_tint(spec: dict) -> None:
    if not spec["tint"]:
        return
    pri = spec["primary"]
    acc = spec["accent"]
    for mat in bpy.data.materials:
        low = mat.name.lower()
        if not mat.use_nodes or not mat.node_tree:
            continue
        bsdf = mat.node_tree.nodes.get("Principled BSDF")
        if not bsdf:
            continue
        if any(k in low for k in ("livery", "primary", "body", "paint", "chassis")):
            # Clear base texture link so crisp FIA / GT / WEC / WRC solid livery renders cleanly
            base_in = bsdf.inputs.get("Base Color")
            if base_in:
                for lnk in list(base_in.links):
                    mat.node_tree.links.remove(lnk)
                base_in.default_value = pri
            bsdf.inputs["Metallic"].default_value = 0.52
            bsdf.inputs["Roughness"].default_value = 0.24
        elif any(k in low for k in ("accent", "gtsecondary", "gtaccent", "drsflap", "stripe")):
            base_in = bsdf.inputs.get("Base Color")
            if base_in:
                for lnk in list(base_in.links):
                    mat.node_tree.links.remove(lnk)
                base_in.default_value = acc
            bsdf.inputs["Metallic"].default_value = 0.42
            bsdf.inputs["Roughness"].default_value = 0.28


def export_glb(filepath: Path) -> None:
    bpy.ops.export_scene.gltf(
        filepath=str(filepath),
        export_format="GLB",
        use_selection=False,
        export_apply=True,
        export_yup=True,
        export_materials="EXPORT",
        export_normals=True,
        export_texcoords=True,
        export_draco_mesh_compression_enable=False,
    )


def build_one(spec: dict) -> None:
    src = VEHICLES_DIR / spec["source"]
    if not src.exists():
        raise FileNotFoundError(f"Missing source vehicle GLB: {src}")

    clear_scene()
    bpy.ops.import_scene.gltf(filepath=str(src))
    imported = [o for o in bpy.data.objects if o.type == "MESH"]
    apply_livery_tint(spec)

    roof_z, rear_x, front_x, half_w, roof_cx = compute_body_bounds(imported)

    # Mount sleek aerodynamic roof lightbar right above roof surface (+X forward, Z up)
    bar_z = roof_z + 0.04
    base_mat = make_std_mat("SC_Lightbar_Base", (0.08, 0.09, 0.12, 1.0), metallic=0.45, roughness=0.45)
    left_color = (1.0, 0.62, 0.05, 1.0)
    right_color = (0.23, 0.51, 0.96, 1.0) if spec["style"] == "rally_zero" else (1.0, 0.62, 0.05, 1.0)
    l_mat = make_emissive_mat("SC_Lightbar_L", left_color, 3.0)
    c_mat = make_emissive_mat("SC_Lightbar_C", (0.98, 0.98, 1.0, 1.0), 2.5)
    r_mat = make_emissive_mat("SC_Lightbar_R", right_color, 3.0)

    add_box("Lightbar_Base", (roof_cx, 0.0, bar_z), (0.26, 1.18, 0.075), base_mat)
    add_box("Lightbar_L", (roof_cx, 0.34, bar_z + 0.055), (0.21, 0.42, 0.095), l_mat)
    add_box("Lightbar_C", (roof_cx, 0.0, bar_z + 0.055), (0.21, 0.24, 0.095), c_mat)
    add_box("Lightbar_R", (roof_cx, -0.34, bar_z + 0.055), (0.21, 0.42, 0.095), r_mat)

    # High-visibility night LEDs / rear deck strobes (Endurance WEC & NASCAR Pace Cars)
    if spec["rear_strobes"]:
        rl_mat = make_emissive_mat("SC_RearStrobe_L", (1.0, 0.62, 0.05, 1.0), 3.0)
        rr_mat = make_emissive_mat("SC_RearStrobe_R", (0.94, 0.24, 0.24, 1.0) if spec["style"] == "nascar_pace" else (1.0, 0.62, 0.05, 1.0), 3.0)
        sx = rear_x + 0.14
        add_box("RearStrobe_L", (sx, 0.56, 0.90), (0.08, 0.34, 0.08), rl_mat)
        add_box("RearStrobe_R", (sx, -0.56, 0.90), (0.08, 0.34, 0.08), rr_mat)

    # Official WRC Zero-Car (`0`) amber door plates (Rally only)
    if spec["zero_plates"]:
        plate_mat = make_std_mat("ZeroCar_Plate", (0.98, 0.65, 0.04, 1.0), metallic=0.1, roughness=0.35)
        add_box("ZeroCar_Plate_L", (0.08, half_w - 0.01, 0.68), (0.58, 0.025, 0.38), plate_mat)
        add_box("ZeroCar_Plate_R", (0.08, -(half_w - 0.01), 0.68), (0.58, 0.025, 0.38), plate_mat)

    OUT_DIR.mkdir(parents=True, exist_ok=True)
    lod0_path = OUT_DIR / f"{spec['id']}_lod0.glb"
    lod1_path = OUT_DIR / f"{spec['id']}_lod1.glb"
    export_glb(lod0_path)

    # Build lightweight LOD1 (~55% decimated body meshes, keeping lightbar intact)
    for obj in imported:
        if obj.type != "MESH" or len(obj.data.polygons) < 400:
            continue
        mod = obj.modifiers.new("SC_Decimate", "DECIMATE")
        mod.ratio = 0.55
        bpy.context.view_layer.objects.active = obj
        bpy.ops.object.modifier_apply(modifier=mod.name)
    export_glb(lod1_path)

    print(
        f"[SAFETY CAR BUILT] {spec['id']:32s} roof_z={roof_z:.2f}m "
        f"lod0={os.path.getsize(lod0_path)/1024:.1f}KB lod1={os.path.getsize(lod1_path)/1024:.1f}KB",
        flush=True,
    )


def main() -> None:
    for spec in SAFETY_CAR_SPECS:
        build_one(spec)
    print(f"[DONE] Exported {len(SAFETY_CAR_SPECS)} real-life Safety Cars (LOD0 + LOD1) -> {OUT_DIR}")


if __name__ == "__main__":
    main()
