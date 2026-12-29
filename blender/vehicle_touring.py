"""1:1 Touring & Supercars Blender builder (TCR hatch/sedan + Gen3 V8 Supercars).

Produces all 12 required Chassis_Root child nodes for verify_rig_hierarchy().
Coordinate convention (Blender Z-up, before export_yup=True):
  +X = forward, -X = rear, +Z = up, -Y = left, +Y = right, Z = 0.000 ground.
"""

from __future__ import annotations

from typing import Dict

import bmesh
import bpy

from vehicle_base import (
    create_empty,
    create_mesh_object,
    ensure_cylinder_between,
    generate_body_uv,
)
from vehicle_config import TouringCarSpec
from vehicle_geometry import add_box, add_lofted_tube, rounded_rect_ring


def build_touring_vehicle(
    spec: TouringCarSpec,
    mats: Dict[str, bpy.types.Material],
    chassis_root: bpy.types.Object,
    col: bpy.types.Collection,
) -> None:
    L = spec.length
    hl = L * 0.5
    hw = spec.width * 0.5
    rh = spec.ride_height
    is_supercar = spec.body_style == "supercar_coupe"
    is_hatch = spec.body_style == "tcr_hatch"

    # 1. Sculpted TCR Hatchback/Sedan or Gen3 V8 Supercar Fastback Coupe
    bm_body = bmesh.new()
    if is_supercar:
        stations = [
            (-hl, rh + 0.06, 0.90, hw * 0.90, 2.8, 0.90, 0.97),
            (-hl * 0.80, rh + 0.02, 0.98, hw * 0.98, 2.8, 0.90, 1.00),
            (-hl * 0.42, rh + 0.01, 1.24, hw * 1.00, 2.6, 0.80, 1.00),
            (hl * 0.06, rh + 0.01, 1.35, hw * 0.99, 2.6, 0.76, 1.00),
            (hl * 0.34, rh + 0.01, 0.90, hw * 1.00, 2.8, 0.90, 1.00),
            (hl * 0.72, rh + 0.02, 0.82, hw * 0.98, 2.8, 0.92, 0.99),
            (hl * 0.93, rh + 0.03, 0.68, hw * 0.92, 2.6, 0.90, 0.96),
            (hl, rh + 0.05, 0.58, hw * 0.82, 2.4, 0.86, 0.94),
        ]
    elif is_hatch:
        stations = [
            (-hl, rh + 0.08, 0.92, hw * 0.90, 3.0, 0.90, 0.97),
            (-hl * 0.88, rh + 0.04, 1.36, hw * 0.96, 2.8, 0.80, 1.00),
            (-hl * 0.40, rh + 0.02, 1.38, hw * 1.00, 2.8, 0.78, 1.00),
            (hl * 0.14, rh + 0.02, 1.38, hw * 0.99, 2.8, 0.78, 1.00),
            (hl * 0.42, rh + 0.02, 0.92, hw * 1.00, 2.8, 0.92, 1.00),
            (hl * 0.78, rh + 0.03, 0.80, hw * 0.97, 2.8, 0.92, 0.98),
            (hl, rh + 0.05, 0.62, hw * 0.84, 2.6, 0.86, 0.95),
        ]
    else:
        stations = [
            (-hl, rh + 0.08, 0.92, hw * 0.90, 3.0, 0.90, 0.97),
            (-hl * 0.74, rh + 0.03, 1.00, hw * 0.98, 2.8, 0.90, 1.00),
            (-hl * 0.36, rh + 0.02, 1.38, hw * 1.00, 2.8, 0.78, 1.00),
            (hl * 0.12, rh + 0.02, 1.39, hw * 0.99, 2.8, 0.78, 1.00),
            (hl * 0.40, rh + 0.02, 0.92, hw * 1.00, 2.8, 0.92, 1.00),
            (hl * 0.78, rh + 0.03, 0.80, hw * 0.97, 2.8, 0.92, 0.98),
            (hl, rh + 0.05, 0.62, hw * 0.84, 2.6, 0.86, 0.95),
        ]
    rings = [rounded_rect_ring(x, 0.0, zb, zt, hwx, cp, n_pts=24, top_taper=tt, bottom_taper=bt) for x, zb, zt, hwx, cp, tt, bt in stations]
    add_lofted_tube(bm_body, rings, closed_profile=True, cap_start=True, cap_end=True)

    # Widebody TCR / Supercar wheel arch flares
    wb_half = spec.wheelbase * 0.5
    for ax in (-wb_half, wb_half):
        for side in (-1.0, 1.0):
            add_box(bm_body, (ax, side * (hw - 0.045), spec.wheel_radius + 0.04), (spec.wheel_radius * 2.15, 0.13, 0.36))

    body_obj = create_mesh_object("Body_Shell", bm_body, mats["livery"], parent=chassis_root, col=col, smooth=True)
    generate_body_uv(body_obj.data, length=L, width=spec.width)

    # 2. Front Splitter / Air Dam
    bm_fw = bmesh.new()
    add_box(bm_fw, (hl - 0.04, 0.0, rh + 0.025), (0.30, spec.width * 0.98, 0.04))
    add_box(bm_fw, (hl - 0.02, 0.0, rh + 0.08), (0.14, spec.width * 0.86, 0.10))
    create_mesh_object("Aero_FrontWing", bm_fw, mats["carbon"], parent=chassis_root, col=col, smooth=False)

    # 3. Rear Diffuser
    bm_diff = bmesh.new()
    add_box(bm_diff, (-hl + 0.22, 0.0, rh + 0.08), (0.46, spec.width * 0.78, 0.14))
    for fy in (-0.48, -0.24, 0.0, 0.24, 0.48):
        add_box(bm_diff, (-hl + 0.12, fy, rh + 0.09), (0.34, 0.02, 0.14))
    create_mesh_object("Aero_Diffuser", bm_diff, mats["carbon_matte"], parent=chassis_root, col=col, smooth=False)

    # 4. Pedestal / Swan-Neck Rear Wing + Active Flap Pivot
    wing_z = 1.28 if is_hatch else (1.18 if not is_supercar else 1.14)
    wing_w = spec.width * 0.96
    bm_rw = bmesh.new()
    add_box(bm_rw, (-hl + 0.06, 0.0, wing_z), (0.32, wing_w, 0.035))
    for side in (-1.0, 1.0):
        add_box(bm_rw, (-hl + 0.06, side * wing_w * 0.50, wing_z), (0.40, 0.025, 0.22))
        ensure_cylinder_between(bm_rw, (-hl + 0.22, side * 0.42, 0.92), (-hl + 0.08, side * 0.42, wing_z), 0.022, 0.022, segments=8)
    create_mesh_object("Aero_RearWing", bm_rw, mats["carbon"], parent=chassis_root, col=col, smooth=False)

    drs_pivot = create_empty("DRS_Flap", location=(-hl + 0.02, 0.0, wing_z + 0.045), parent=chassis_root, col=col, display_size=0.06)
    bm_drs = bmesh.new()
    add_box(bm_drs, (0.0, 0.0, 0.02), (0.14, wing_w * 0.94, 0.025))
    create_mesh_object("DRS_Flap_Mesh", bm_drs, mats["paint_accent"], parent=drs_pivot, col=col, smooth=False)

    # 5. Greenhouse Glass Canopy
    bm_glass = bmesh.new()
    add_box(bm_glass, (hl * 0.26, 0.0, 1.14), (0.44, spec.width * 0.76, 0.30))
    add_box(bm_glass, (-hl * 0.58 if is_hatch else -hl * 0.42, 0.0, 1.16), (0.38, spec.width * 0.74, 0.28))
    for side in (-1.0, 1.0):
        add_box(bm_glass, (-0.12, side * hw * 0.85, 1.15), (1.28, 0.03, 0.28))
    create_mesh_object("Glass_Canopy", bm_glass, mats["glass_visor"], parent=chassis_root, col=col, smooth=True)

    # 6. Cockpit Interior + Steering Wheel Pivot
    bm_int = bmesh.new()
    add_box(bm_int, (-0.08, 0.0, 0.72), (1.18, 1.24, 0.42))
    add_box(bm_int, (0.28, -0.34, 0.84), (0.12, 0.34, 0.22))
    create_mesh_object("Cockpit_Interior", bm_int, mats["cockpit_alcantara"], parent=chassis_root, col=col, smooth=True)

    sw_pivot = create_empty("Steering_Wheel", location=(0.24, -0.34, 0.88), parent=chassis_root, col=col, display_size=0.05)
    bm_sw = bmesh.new()
    add_box(bm_sw, (0.0, 0.0, 0.0), (0.04, 0.28, 0.22))
    create_mesh_object("Steering_Wheel_Mesh", bm_sw, mats["carbon_matte"], parent=sw_pivot, col=col, smooth=False)

    # 7. Headlights, Brake Lights, Rain Light & Exhaust Anchor
    bm_hl = bmesh.new()
    for side in (-1.0, 1.0):
        add_box(bm_hl, (hl - 0.04, side * hw * 0.66, 0.62), (0.08, 0.30, 0.11))
    create_mesh_object("Headlights", bm_hl, mats["headlight"], parent=chassis_root, col=col, smooth=False)

    bm_bl = bmesh.new()
    for side in (-1.0, 1.0):
        add_box(bm_bl, (-hl + 0.02, side * hw * 0.62, 0.72), (0.05, 0.34, 0.11))
    create_mesh_object("Brake_Lights", bm_bl, mats["brake_light"], parent=chassis_root, col=col, smooth=False)

    bm_rl = bmesh.new()
    add_box(bm_rl, (-hl + 0.01, 0.0, 0.36), (0.05, 0.10, 0.10))
    create_mesh_object("Rain_Light", bm_rl, mats["rain_light"], parent=chassis_root, col=col, smooth=False)

    create_empty("Exhaust_Anchor", location=(-hl + 0.04, 0.0, 0.26) if not is_supercar else (0.0, hw * 0.94, 0.18), parent=chassis_root, col=col, display_size=0.06)
