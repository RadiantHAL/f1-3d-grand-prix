"""LOD0 / LOD1 / LOD2 decimation & simplified collision hull generator.

Applies DECIMATE modifiers ONLY to child geometry meshes — NEVER to pivot
empties — so every required rig node survives intact across all LODs.
"""

from __future__ import annotations

from typing import List, Set

import bmesh
import bpy

from vehicle_base import (
    compute_world_bounds,
    count_hierarchy_tris,
    count_mesh_tris,
    create_mesh_object,
    ensure_collection,
)
from vehicle_config import F1CarSpec
from vehicle_geometry import add_box


PRESERVE_HIGH_RATIO: Set[str] = {
    "DRS_Flap_Mesh",
    "Brake_Lights",
    "Rain_Light",
    "Headlights",
    "Steering_Wheel_Mesh",
    "Steering_Wheel_LCD",
    "Glass_Canopy",
    "t_cam",
    "front_wing_endplate_L",
    "front_wing_endplate_R",
    "front_wing_fracture_L",
    "front_wing_fracture_R",
    "rear_wing_endplate_L",
    "rear_wing_endplate_R",
    "sidepod_damage_L",
    "sidepod_damage_R",
    "floor_damage_L",
    "floor_damage_R",
    "Tire_Deflated_FL",
    "Tire_Deflated_FR",
    "Tire_Deflated_RL",
    "Tire_Deflated_RR",
    "Tire_Shredded_FL",
    "Tire_Shredded_FR",
    "Tire_Shredded_RL",
    "Tire_Shredded_RR",
    "suspension_arm_FL",
    "suspension_arm_FR",
    "suspension_arm_RL",
    "suspension_arm_RR",
    "front_wing_main",
    "rear_wing_assembly",
    "WakeBoard_L",
    "WakeBoard_R",
    "OverWheel_Winglet_FL",
    "OverWheel_Winglet_FR",
}


def duplicate_hierarchy(root: bpy.types.Object, col_name: str, suffix: str) -> bpy.types.Object:
    """Deep-clone the entire rig hierarchy into a separate collection for LOD processing."""
    col = ensure_collection(col_name)
    obj_map = {}

    all_objs = [root] + list(root.children_recursive)
    for src in all_objs:
        dup = src.copy()
        if src.data is not None:
            dup.data = src.data.copy()
        dup.name = f"{src.name}__{suffix}"
        dup["export_name"] = src.name
        col.objects.link(dup)
        obj_map[src] = dup

    for src, dup in obj_map.items():
        if src.parent in obj_map:
            dup.parent = obj_map[src.parent]
            dup.matrix_parent_inverse = src.matrix_parent_inverse.copy()

    return obj_map[root]


def apply_lod_decimation(root: bpy.types.Object, target_tris: int) -> int:
    """Decimate child meshes proportionally to hit target_tris while preserving rig names."""
    current = count_hierarchy_tris(root)
    if current <= target_tris or current == 0:
        return current

    ratio = max(0.08, min(0.95, float(target_tris) / float(current)))
    bpy.ops.object.select_all(action="DESELECT")

    meshes: List[bpy.types.Object] = [o for o in root.children_recursive if o.type == "MESH"]
    for obj in meshes:
        base_name = obj.get("export_name", obj.name)
        tris = count_mesh_tris(obj)
        if tris < 32:
            continue
        mesh_ratio = max(ratio, 0.45 if target_tris > 10000 else 0.25) if base_name in PRESERVE_HIGH_RATIO else ratio
        if base_name == "Body_Shell" and root.get("category") == "endurance":
            mesh_ratio = max(mesh_ratio, 0.34 if target_tris > 10000 else 0.09)  # smooth arches inside LOD budgets
        elif base_name == "Body_Shell" and root.get("category") == "f1":
            mesh_ratio = max(mesh_ratio, 0.38 if target_tris > 10000 else 0.09)  # keep unified monocoque smooth in LOD1, within 9k LOD2 cap
        mod = obj.modifiers.new(name="LOD_Decimate", type="DECIMATE")
        mod.decimate_type = "COLLAPSE"
        mod.ratio = mesh_ratio
        bpy.context.view_layer.objects.active = obj
        obj.select_set(True)
        bpy.ops.object.modifier_apply(modifier=mod.name)
        obj.select_set(False)

    return count_hierarchy_tris(root)


def build_collision_mesh(spec, source_root: bpy.types.Object, col_name: str) -> bpy.types.Object:
    """Create a clean, ultra-lightweight physics collision envelope (< 100 tris)."""
    col = ensure_collection(col_name)
    bpy.context.view_layer.update()
    meshes = [o for o in source_root.children_recursive if o.type == "MESH"]
    vmin, vmax = compute_world_bounds(meshes)

    bm = bmesh.new()
    if getattr(spec, "category", "f1") in ("gt", "rally", "endurance"):
        # Accurate closed-cockpit hull envelope matching real car dimensions
        body_h = spec.height - 0.10
        add_box(bm, (0.0, 0.0, 0.12 + body_h * 0.5), (spec.length * 0.96, spec.width * 0.96, body_h))
        add_box(bm, (0.0, 0.0, spec.height * 0.72), (spec.length * 0.54, spec.width * 0.78, spec.height * 0.42))
    else:
        # 1. Main survival-cell + engine-cover envelope
        add_box(bm, (-0.15, 0.0, 0.50), (3.85, 1.38, 0.88))
        # 2. Front wing / nose bumper box
        add_box(bm, (vmax.x - 0.52, 0.0, 0.24), (1.02, spec.width * 0.99, 0.34))
        # 3. Rear wing + diffuser tail box
        add_box(bm, (vmin.x + 0.42, 0.0, 0.56), (0.82, 1.04, 0.84))
        # 4. Left & right wheel guards slightly inset above ground
        for side in (-1, 1):
            add_box(bm, (spec.wheelbase * 0.5, side * spec.front_track * 0.5, spec.wheel_radius + 0.02), (0.72, spec.front_tire_width, 0.68))
            add_box(bm, (-spec.wheelbase * 0.5, side * spec.rear_track * 0.5, spec.wheel_radius + 0.02), (0.72, spec.rear_tire_width, 0.68))

    col_obj = create_mesh_object("Collision_Hull", bm, col=col, smooth=False)
    col_obj.location = (0.0, 0.0, 0.0)
    return col_obj
