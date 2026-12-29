"""1:1 NASCAR Next Gen Cup Series & Craftsman Truck Series Blender builder.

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
from vehicle_config import NascarCarSpec
from vehicle_geometry import add_box, add_lofted_tube, rounded_rect_ring


def build_nascar_vehicle(
    spec: NascarCarSpec,
    mats: Dict[str, bpy.types.Material],
    chassis_root: bpy.types.Object,
    col: bpy.types.Collection,
) -> None:
    L = spec.length
    hl = L * 0.5
    hw = spec.width * 0.5
    rh = spec.ride_height
    is_truck = spec.body_style == "truck"

    # 1. Sculpted Stock Car or Craftsman Truck Body Shell
    bm_body = bmesh.new()
    if is_truck:
        stations = [
            (-hl, rh + 0.08, 0.90, hw * 0.90, 3.2, 0.92, 0.98),
            (-hl * 0.85, rh + 0.05, 0.96, hw * 0.98, 3.2, 0.95, 1.00),
            (-hl * 0.22, rh + 0.02, 0.98, hw * 1.00, 3.0, 0.96, 1.00),
            (-hl * 0.14, rh + 0.02, 1.48, hw * 0.99, 2.8, 0.84, 1.00),
            (hl * 0.18, rh + 0.02, 1.50, hw * 0.99, 2.8, 0.83, 1.00),
            (hl * 0.36, rh + 0.02, 1.08, hw * 1.00, 2.8, 0.92, 1.00),
            (hl * 0.72, rh + 0.03, 0.96, hw * 0.98, 2.8, 0.92, 0.99),
            (hl * 0.94, rh + 0.04, 0.82, hw * 0.92, 2.8, 0.90, 0.96),
            (hl, rh + 0.06, 0.72, hw * 0.82, 2.8, 0.88, 0.94),
        ]
    else:
        stations = [
            (-hl, rh + 0.08, 0.88, hw * 0.90, 3.0, 0.90, 0.97),
            (-hl * 0.86, rh + 0.03, 0.96, hw * 0.97, 3.0, 0.92, 1.00),
            (-hl * 0.56, rh + 0.01, 1.04, hw * 1.00, 2.8, 0.88, 1.00),
            (-hl * 0.24, rh + 0.01, 1.29, hw * 0.99, 2.6, 0.76, 1.00),
            (hl * 0.08, rh + 0.01, 1.30, hw * 0.99, 2.6, 0.75, 1.00),
            (hl * 0.34, rh + 0.01, 0.90, hw * 1.00, 2.8, 0.90, 1.00),
            (hl * 0.68, rh + 0.02, 0.82, hw * 0.98, 2.8, 0.92, 0.99),
            (hl * 0.92, rh + 0.03, 0.70, hw * 0.92, 2.6, 0.90, 0.96),
            (hl, rh + 0.05, 0.60, hw * 0.82, 2.4, 0.86, 0.94),
        ]
    rings = [rounded_rect_ring(x, 0.0, zb, zt, hwx, cp, n_pts=24, top_taper=tt, bottom_taper=bt) for x, zb, zt, hwx, cp, tt, bt in stations]
    add_lofted_tube(bm_body, rings, closed_profile=True, cap_start=True, cap_end=True)

    # Flared muscular fender blisters over all four wheels
    wb_half = spec.wheelbase * 0.5
    for ax in (-wb_half, wb_half):
        for side in (-1.0, 1.0):
            add_box(bm_body, (ax, side * (hw - 0.05), spec.wheel_radius + 0.04), (spec.wheel_radius * 2.15, 0.14, 0.38))

    body_obj = create_mesh_object("Body_Shell", bm_body, mats["livery"], parent=chassis_root, col=col, smooth=True)
    generate_body_uv(body_obj.data, length=L, width=spec.width)

    # 2. Front Splitter / Air Dam
    bm_fw = bmesh.new()
    add_box(bm_fw, (hl - 0.05, 0.0, rh + 0.02), (0.28, spec.width * 0.98, 0.04))
    add_box(bm_fw, (hl - 0.02, 0.0, rh + 0.07), (0.12, spec.width * 0.88, 0.09))
    create_mesh_object("Aero_FrontWing", bm_fw, mats["carbon"], parent=chassis_root, col=col, smooth=False)

    # 3. Underbody Rear Diffuser
    bm_diff = bmesh.new()
    add_box(bm_diff, (-hl + 0.22, 0.0, rh + 0.08), (0.48, spec.width * 0.78, 0.14))
    for fy in (-0.52, -0.26, 0.0, 0.26, 0.52):
        add_box(bm_diff, (-hl + 0.14, fy, rh + 0.09), (0.34, 0.02, 0.15))
    create_mesh_object("Aero_Diffuser", bm_diff, mats["carbon_matte"], parent=chassis_root, col=col, smooth=False)

    # 4. Rear Decklid Spoiler + Active / DRS Flap Pivot
    spoiler_z = 0.99 if is_truck else 0.93
    spoiler_h = 0.20 if is_truck else 0.16
    bm_rw = bmesh.new()
    add_box(bm_rw, (-hl + 0.08, 0.0, spoiler_z), (0.04, spec.width * 0.92, spoiler_h * 0.55))
    for side in (-1.0, 1.0):
        add_box(bm_rw, (-hl + 0.10, side * hw * 0.91, spoiler_z + 0.02), (0.18, 0.02, spoiler_h))
    create_mesh_object("Aero_RearWing", bm_rw, mats["carbon"], parent=chassis_root, col=col, smooth=False)

    drs_pivot = create_empty("DRS_Flap", location=(-hl + 0.07, 0.0, spoiler_z + spoiler_h * 0.30), parent=chassis_root, col=col, display_size=0.06)
    bm_drs = bmesh.new()
    add_box(bm_drs, (0.0, 0.0, 0.03), (0.025, spec.width * 0.88, spoiler_h * 0.48))
    create_mesh_object("DRS_Flap_Mesh", bm_drs, mats["glass_visor"], parent=drs_pivot, col=col, smooth=False)

    # 5. Greenhouse Glass Canopy & Side Window Nets
    bm_glass = bmesh.new()
    if is_truck:
        add_box(bm_glass, (hl * 0.24, 0.0, 1.28), (0.10, spec.width * 0.78, 0.36))
        add_box(bm_glass, (-hl * 0.15, 0.0, 1.28), (0.08, spec.width * 0.76, 0.32))
        for side in (-1.0, 1.0):
            add_box(bm_glass, (hl * 0.04, side * hw * 0.87, 1.26), (0.64, 0.03, 0.30))
    else:
        add_box(bm_glass, (hl * 0.22, 0.0, 1.09), (0.48, spec.width * 0.76, 0.30))
        add_box(bm_glass, (-hl * 0.38, 0.0, 1.12), (0.44, spec.width * 0.74, 0.24))
        for side in (-1.0, 1.0):
            add_box(bm_glass, (-hl * 0.06, side * hw * 0.86, 1.10), (1.02, 0.03, 0.26))
    create_mesh_object("Glass_Canopy", bm_glass, mats["glass_visor"], parent=chassis_root, col=col, smooth=True)

    # 6. Cockpit Interior & Roll Cage Hint + Steering Wheel Pivot
    bm_int = bmesh.new()
    add_box(bm_int, (-0.05, 0.0, 0.70), (1.15, 1.26, 0.42))
    add_box(bm_int, (0.28, -0.34, 0.82), (0.12, 0.36, 0.22))
    ensure_cylinder_between(bm_int, (-0.30, -0.58, 0.62), (-0.18, -0.52, 1.20), 0.022, 0.022, segments=8)
    ensure_cylinder_between(bm_int, (-0.30, 0.58, 0.62), (-0.18, 0.52, 1.20), 0.022, 0.022, segments=8)
    create_mesh_object("Cockpit_Interior", bm_int, mats["cockpit_alcantara"], parent=chassis_root, col=col, smooth=True)

    sw_pivot = create_empty("Steering_Wheel", location=(0.24, -0.34, 0.86), parent=chassis_root, col=col, display_size=0.05)
    bm_sw = bmesh.new()
    add_box(bm_sw, (0.0, 0.0, 0.0), (0.04, 0.28, 0.22))
    create_mesh_object("Steering_Wheel_Mesh", bm_sw, mats["carbon_matte"], parent=sw_pivot, col=col, smooth=False)

    # 7. Headlights, Brake Lights, Rain Light & Dual Side Exhaust Anchor
    bm_hl = bmesh.new()
    for side in (-1.0, 1.0):
        add_box(bm_hl, (hl - 0.04, side * hw * 0.66, 0.56 if not is_truck else 0.66), (0.08, 0.30, 0.11))
    create_mesh_object("Headlights", bm_hl, mats["headlight"], parent=chassis_root, col=col, smooth=False)

    bm_bl = bmesh.new()
    for side in (-1.0, 1.0):
        add_box(bm_bl, (-hl + 0.02, side * hw * 0.62, 0.66 if not is_truck else 0.72), (0.05, 0.34, 0.10))
    create_mesh_object("Brake_Lights", bm_bl, mats["brake_light"], parent=chassis_root, col=col, smooth=False)

    bm_rl = bmesh.new()
    add_box(bm_rl, (-hl + 0.01, 0.0, 0.34), (0.05, 0.10, 0.10))
    create_mesh_object("Rain_Light", bm_rl, mats["rain_light"], parent=chassis_root, col=col, smooth=False)

    create_empty("Exhaust_Anchor", location=(0.05, hw * 0.96, rh + 0.10), parent=chassis_root, col=col, display_size=0.06)
