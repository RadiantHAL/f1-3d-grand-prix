"""Vehicle rigging verification, pivot alignment, and ground-contact calibration."""

from __future__ import annotations

from typing import Dict, List, Tuple

import bpy

from vehicle_base import (
    b_wheel_centers,
    compute_world_bounds,
    create_empty,
)
from vehicle_config import F1CarSpec
from vehicle_suspension import build_suspension_arms
from vehicle_tires import build_f1_tire_mesh
from vehicle_wheels import build_wheel_and_brakes


REQUIRED_RIG_NODES: List[str] = [
    "Chassis_Root",
    "Body_Shell",
    "Aero_FrontWing",
    "Aero_RearWing",
    "Aero_Diffuser",
    "Cockpit_Interior",
    "Glass_Canopy",
    "DRS_Flap",
    "Steering_Wheel",
    "Brake_Lights",
    "Headlights",
    "Rain_Light",
    "Exhaust_Anchor",
    "Susp_FL",
    "Susp_FR",
    "Susp_RL",
    "Susp_RR",
    "Steer_FL",
    "Steer_FR",
    "Wheel_FL",
    "Wheel_FR",
    "Wheel_RL",
    "Wheel_RR",
    "Brake_Caliper_FL",
    "Brake_Caliper_FR",
    "Brake_Caliper_RL",
    "Brake_Caliper_RR",
]


def build_corner_rigs(
    spec: F1CarSpec,
    mats: Dict[str, bpy.types.Material],
    chassis_root: bpy.types.Object,
    col: bpy.types.Collection,
) -> None:
    """Build exact hierarchical corner assemblies under Chassis_Root.

    Front corners: Susp_F* -> Steer_F* -> Wheel_F* (+ Brake_Caliper_F* on Steer_F*)
    Rear corners:  Susp_R* -> Wheel_R* (+ Brake_Caliper_R* on Susp_R*)
    """
    centers = b_wheel_centers(spec.wheelbase, spec.front_track, spec.rear_track, spec.wheel_radius)
    for corner, pos in centers.items():
        is_front = corner.startswith("F")
        is_left = corner.endswith("L")
        width = spec.front_tire_width if is_front else spec.rear_tire_width

        susp_pivot = create_empty(f"Susp_{corner}", location=pos, parent=chassis_root, col=col, display_size=0.09)
        build_suspension_arms(spec, corner, pos, mats, parent=susp_pivot, col=col)

        if is_front:
            steer_pivot = create_empty(f"Steer_{corner}", location=(0.0, 0.0, 0.0), parent=susp_pivot, col=col, display_size=0.08)
            wheel_parent = steer_pivot
            caliper_parent = steer_pivot
        else:
            wheel_parent = susp_pivot
            caliper_parent = susp_pivot

        wheel_pivot = create_empty(f"Wheel_{corner}", location=(0.0, 0.0, 0.0), parent=wheel_parent, col=col, display_size=0.07)
        build_f1_tire_mesh(
            corner,
            spec.wheel_radius,
            width,
            mats,
            parent=wheel_pivot,
            col=col,
            is_left=is_left,
            build_puncture_states=(spec.category == "f1"),
        )
        build_wheel_and_brakes(spec, corner, spec.wheel_radius, width, is_left, mats, wheel_pivot, caliper_parent, col)


def calibrate_ground_contact(chassis_root: bpy.types.Object) -> float:
    """Ensure the 4 tyres sit flush at Z = 0.000 and verify no body/aero dips below ground."""
    bpy.context.view_layer.update()
    tires = [o for o in chassis_root.children_recursive if o.type == "MESH" and o.name.startswith("Tire_Mesh_")]
    if not tires:
        tires = [o for o in chassis_root.children_recursive if o.type == "MESH"]
    vmin, _vmax = compute_world_bounds(tires)
    z_shift = -vmin.z
    if abs(z_shift) > 1e-5:
        chassis_root.location.z += z_shift
        bpy.context.view_layer.update()

    # Safety check: warn/fail if any non-wheel mesh dips below ground
    all_meshes = [o for o in chassis_root.children_recursive if o.type == "MESH"]
    all_min, _ = compute_world_bounds(all_meshes)
    if all_min.z < -0.005:
        raise RuntimeError(f"Underbody/aero clearance violation: lowest mesh Z={all_min.z:.4f} m below ground!")
    return z_shift


def bake_mesh_scales(chassis_root: bpy.types.Object) -> None:
    """Ensure every object in the rig has positive unit scale (1, 1, 1)."""
    for obj in [chassis_root] + list(chassis_root.children_recursive):
        obj.scale = (1.0, 1.0, 1.0)
    bpy.context.view_layer.update()


def verify_rig_hierarchy(chassis_root: bpy.types.Object) -> Tuple[bool, List[str]]:
    present = {chassis_root.name} | {o.name for o in chassis_root.children_recursive}
    missing = [n for n in REQUIRED_RIG_NODES if n not in present]
    # Ensure calipers are NOT parented under rotating Wheel_* nodes
    caliper_errors = []
    for corner in ("FL", "FR", "RL", "RR"):
        cal = bpy.data.objects.get(f"Brake_Caliper_{corner}")
        if cal is not None and cal.parent is not None and cal.parent.name.startswith("Wheel_"):
            caliper_errors.append(f"Brake_Caliper_{corner} wrongly parented to {cal.parent.name}")
    issues = [f"missing:{m}" for m in missing] + caliper_errors
    return (len(issues) == 0, issues)
