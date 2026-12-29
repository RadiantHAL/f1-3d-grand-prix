"""1:1 Open-Wheel Ladder Blender builder (F2, F3, IndyCar DW12 Aeroscreen, Formula E Gen3 Evo).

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
from vehicle_config import OpenWheelCarSpec
from vehicle_geometry import add_box, add_lofted_tube, rounded_rect_ring


def build_openwheel_vehicle(
    spec: OpenWheelCarSpec,
    mats: Dict[str, bpy.types.Material],
    chassis_root: bpy.types.Object,
    col: bpy.types.Collection,
) -> None:
    L = spec.length
    hl = L * 0.5
    hw = spec.width * 0.5
    rh = spec.ride_height
    is_fe = spec.fendered_open_wheel
    is_indy = spec.aeroscreen

    # 1. Monocoque + Nose + Sidepods + Engine Cover
    bm_body = bmesh.new()
    if is_fe:
        # Formula E Gen3 Evo jet-fighter triangular wedge body
        stations = [
            (-hl, rh + 0.12, 0.58, 0.24, 2.2, 0.72, 0.85),
            (-hl * 0.62, rh + 0.06, 0.84, 0.42, 2.2, 0.68, 0.92),
            (-hl * 0.25, rh + 0.03, 0.88, 0.62, 2.4, 0.72, 0.96),
            (hl * 0.14, rh + 0.03, 0.66, 0.52, 2.4, 0.78, 0.96),
            (hl * 0.58, rh + 0.04, 0.46, 0.28, 2.2, 0.80, 0.92),
            (hl, rh + 0.10, 0.28, 0.12, 2.0, 0.78, 0.90),
        ]
    else:
        stations = [
            (-hl, rh + 0.14, 0.52, 0.18, 2.4, 0.68, 0.85),
            (-hl * 0.62, rh + 0.08, 0.88, 0.30, 2.4, 0.64, 0.90),
            (-hl * 0.28, rh + 0.04, 0.94, 0.54, 2.6, 0.72, 0.96),
            (hl * 0.10, rh + 0.03, 0.64, 0.50, 2.6, 0.80, 0.96),
            (hl * 0.48, rh + 0.04, 0.50, 0.24, 2.4, 0.82, 0.94),
            (hl * 0.82, rh + 0.08, 0.34, 0.15, 2.2, 0.80, 0.92),
            (hl, rh + 0.12, 0.24, 0.10, 2.0, 0.82, 0.92),
        ]
    rings = [rounded_rect_ring(x, 0.0, zb, zt, hwx, cp, n_pts=20, top_taper=tt, bottom_taper=bt) for x, zb, zt, hwx, cp, tt, bt in stations]
    add_lofted_tube(bm_body, rings, closed_profile=True, cap_start=True, cap_end=True)

    # Shark fin / dorsal spine behind airbox
    add_box(bm_body, (-hl * 0.52, 0.0, 0.88), (hl * 0.44, 0.03, 0.22 if not is_fe else 0.14))

    # Formula E enclosed front wheel wake fairings & sculpted side triangles
    wb_half = spec.wheelbase * 0.5
    if is_fe:
        for side in (-1.0, 1.0):
            add_box(bm_body, (wb_half + 0.04, side * (hw - 0.10), spec.wheel_radius + 0.12), (0.64, 0.28, 0.34))
            add_box(bm_body, (-wb_half, side * (hw - 0.10), spec.wheel_radius + 0.08), (0.68, 0.30, 0.32))
    else:
        for side in (-1.0, 1.0):
            add_box(bm_body, (-0.18, side * 0.48, rh + 0.28), (1.36, 0.36, 0.36))

    body_obj = create_mesh_object("Body_Shell", bm_body, mats["livery"], parent=chassis_root, col=col, smooth=True)
    generate_body_uv(body_obj.data, length=L, width=spec.width)

    # 2. Front Wing Assembly
    bm_fw = bmesh.new()
    fw_w = spec.width * (0.94 if not is_fe else 0.96)
    add_box(bm_fw, (hl - 0.14, 0.0, rh + 0.08), (0.38, fw_w, 0.035))
    add_box(bm_fw, (hl - 0.26, 0.0, rh + 0.14), (0.20, fw_w * 0.94, 0.025))
    for side in (-1.0, 1.0):
        add_box(bm_fw, (hl - 0.18, side * fw_w * 0.50, rh + 0.19), (0.42, 0.025, 0.24))
    create_mesh_object("Aero_FrontWing", bm_fw, mats["carbon"], parent=chassis_root, col=col, smooth=False)

    # 3. Venturi Floor & Rear Diffuser
    bm_diff = bmesh.new()
    floor_w = spec.width * (0.82 if not is_fe else 0.92)
    add_box(bm_diff, (-0.30, 0.0, rh + 0.03), (L * 0.58, floor_w, 0.035))
    add_box(bm_diff, (-hl + 0.32, 0.0, rh + 0.14), (0.64, floor_w * 0.72, 0.18))
    create_mesh_object("Aero_Diffuser", bm_diff, mats["carbon_matte"], parent=chassis_root, col=col, smooth=False)

    # 4. Rear Wing Assembly + DRS Flap Pivot
    rw_w = spec.width * (0.52 if not is_fe else 0.88)
    rw_z = 0.86 if not is_indy else 0.78
    bm_rw = bmesh.new()
    if is_fe:
        # Formula E Gen3 Evo twin vertical rear wing fins
        for side in (-1.0, 1.0):
            add_box(bm_rw, (-hl + 0.24, side * rw_w * 0.42, 0.68), (0.44, 0.04, 0.46))
        add_box(bm_rw, (-hl + 0.18, 0.0, 0.62), (0.28, rw_w * 0.86, 0.03))
    else:
        add_box(bm_rw, (-hl + 0.16, 0.0, rw_z), (0.30, rw_w, 0.035))
        for side in (-1.0, 1.0):
            add_box(bm_rw, (-hl + 0.16, side * rw_w * 0.50, rw_z - 0.10), (0.48, 0.025, 0.46))
            ensure_cylinder_between(bm_rw, (-hl + 0.40, side * 0.08, 0.46), (-hl + 0.22, side * 0.08, rw_z), 0.018, 0.018, segments=8)
    create_mesh_object("Aero_RearWing", bm_rw, mats["carbon"], parent=chassis_root, col=col, smooth=False)

    drs_pivot = create_empty("DRS_Flap", location=(-hl + 0.12, 0.0, rw_z + 0.10 if not is_fe else 0.72), parent=chassis_root, col=col, display_size=0.06)
    bm_drs = bmesh.new()
    add_box(bm_drs, (0.0, 0.0, 0.02), (0.16, rw_w * 0.96, 0.025))
    create_mesh_object("DRS_Flap_Mesh", bm_drs, mats["paint_accent"], parent=drs_pivot, col=col, smooth=False)

    # 5. Halo or IndyCar Aeroscreen Canopy
    bm_glass = bmesh.new()
    if is_indy:
        # Full curved polycarbonate Aeroscreen around cockpit
        add_box(bm_glass, (0.52, 0.0, 0.78), (0.52, 0.54, 0.28))
        for side in (-1.0, 1.0):
            add_box(bm_glass, (0.26, side * 0.30, 0.76), (0.58, 0.04, 0.24))
    else:
        # Visor strip inside cockpit opening
        add_box(bm_glass, (0.36, 0.0, 0.68), (0.20, 0.36, 0.08))
    create_mesh_object("Glass_Canopy", bm_glass, mats["glass_visor"], parent=chassis_root, col=col, smooth=True)

    # 6. Cockpit Interior + Halo Frame + Driver Helmet + Steering Wheel
    bm_int = bmesh.new()
    add_box(bm_int, (0.12, 0.0, 0.44), (1.00, 0.46, 0.32))
    # Halo titanium safety arch
    ensure_cylinder_between(bm_int, (0.64, 0.0, 0.62), (0.48, 0.0, 0.86), 0.022, 0.022, segments=8)
    ensure_cylinder_between(bm_int, (0.48, 0.0, 0.86), (-0.08, -0.26, 0.78), 0.024, 0.024, segments=8)
    ensure_cylinder_between(bm_int, (0.48, 0.0, 0.86), (-0.08, 0.26, 0.78), 0.024, 0.024, segments=8)
    # Driver helmet
    bmesh.ops.create_uvsphere(bm_int, u_segments=12, v_segments=8, radius=0.135)
    for v in bm_int.verts[-98:]:
        v.co.x += 0.06
        v.co.z += 0.72
    create_mesh_object("Cockpit_Interior", bm_int, mats["cockpit_alcantara"], parent=chassis_root, col=col, smooth=True)

    sw_pivot = create_empty("Steering_Wheel", location=(0.48, 0.0, 0.60), parent=chassis_root, col=col, display_size=0.05)
    bm_sw = bmesh.new()
    add_box(bm_sw, (0.0, 0.0, 0.0), (0.03, 0.26, 0.14))
    create_mesh_object("Steering_Wheel_Mesh", bm_sw, mats["carbon_matte"], parent=sw_pivot, col=col, smooth=False)

    # 7. Lights & Exhaust Anchor
    bm_hl = bmesh.new()
    add_box(bm_hl, (hl - 0.10, 0.0, rh + 0.22), (0.06, 0.12, 0.03))
    create_mesh_object("Headlights", bm_hl, mats["headlight"], parent=chassis_root, col=col, smooth=False)

    bm_bl = bmesh.new()
    for side in (-1.0, 1.0):
        add_box(bm_bl, (-hl + 0.06, side * rw_w * 0.48, 0.56), (0.04, 0.03, 0.18))
    create_mesh_object("Brake_Lights", bm_bl, mats["brake_light"], parent=chassis_root, col=col, smooth=False)

    bm_rl = bmesh.new()
    add_box(bm_rl, (-hl + 0.02, 0.0, 0.34), (0.05, 0.08, 0.14))
    create_mesh_object("Rain_Light", bm_rl, mats["rain_light"], parent=chassis_root, col=col, smooth=False)

    create_empty("Exhaust_Anchor", location=(-hl + 0.10, 0.0, 0.38), parent=chassis_root, col=col, display_size=0.06)
