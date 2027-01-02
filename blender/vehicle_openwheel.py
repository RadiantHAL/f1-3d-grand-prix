"""1:1 Sculpted Open-Wheel Ladder Blender builder (F2, F3, IndyCar DW12, Formula E Gen3 Evo).

Rebuilt with smooth 44-station lofted bodywork, airfoil-extruded multi-element wings,
curved titanium Halo / IndyCar polycarbonate Aeroscreen, Formula E delta wheel-wake
fairings & canted twin dorsal rear winglets, Venturi diffuser strakes, dual-stalk aero
mirrors, butterfly steering wheel + LCD, and strict spec bounding-box calibration.

Preserves all 12 required Chassis_Root child nodes for verify_rig_hierarchy().
Coordinate convention (Blender Z-up, before export_yup=True):
  +X = forward, -X = rear, +Z = up, -Y = left, +Y = right, Z = 0.000 ground.
"""

from __future__ import annotations

import math
from typing import Dict, List, Tuple

import bmesh
import bpy

from vehicle_base import (
    create_empty,
    create_mesh_object,
    ensure_cylinder_between,
    generate_body_uv,
    join_objects,
)
from vehicle_config import OpenWheelCarSpec
from vehicle_geometry import (
    add_box,
    add_extruded_airfoil,
    add_lofted_tube,
    add_plate_strip,
    rounded_rect_ring,
)


def _smooth_35(obj: bpy.types.Object) -> None:
    if obj.type != "MESH" or not obj.data.polygons:
        return
    obj.data.polygons.foreach_set("use_smooth", [True] * len(obj.data.polygons))
    try:
        obj.data.set_sharp_from_angle(angle=math.radians(35))
    except Exception:
        pass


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
    h_max = spec.height
    is_fe = spec.fendered_open_wheel
    is_indy = spec.aeroscreen
    wb_half = spec.wheelbase * 0.5

    # Strict height ceiling keeps every vertex cleanly inside validate_glb.py bounds
    airbox_z = min(h_max, 0.96 if is_fe else 1.00)
    wing_top_cap = h_max + 0.02

    # ── 1. Smooth 44-station lofted monocoque + nose + engine cover ──
    bm_mono = bmesh.new()
    n_st = 44
    sections = []
    for i in range(n_st):
        t = i / (n_st - 1)  # 0 = rear gearbox, 1 = nose tip
        x = (-hl + 0.22) + (L - 0.26) * t
        if is_fe:
            # Formula E Gen3 Evo sleek fighter-jet delta wedge
            if t < 0.36:
                k = t / 0.36
                zb = rh + 0.14 * (1.0 - k) + 0.03 * k
                zt = 0.50 + (airbox_z - 0.50) * (k ** 0.72)
                w = 0.16 + 0.26 * (k ** 0.85)
                cp, tt = 2.1, 0.62
            elif t < 0.68:
                k = (t - 0.36) / 0.32
                zb = rh + 0.03
                zt = airbox_z - 0.34 * (k ** 1.15)
                w = 0.42 - 0.12 * k
                cp, tt = 2.3, 0.68
            else:
                k = (t - 0.68) / 0.32
                zb = rh + 0.03 + 0.08 * (k ** 1.4)
                zt = (airbox_z - 0.34) - 0.36 * (k ** 0.88)
                w = 0.30 * (1.0 - 0.62 * k)
                cp, tt = 2.0, 0.78
        else:
            # Dallara F2 / F3 / IndyCar DW12 sleek tapered nose + survival cell + airbox
            if t < 0.38:
                k = t / 0.38
                zb = rh + 0.18 * (1.0 - k) ** 1.3 + 0.03
                zt = 0.42 + (airbox_z - 0.42) * (k ** 0.78)
                w = 0.12 + 0.19 * (k ** 0.90)
                cp, tt = 2.2, 0.58
            elif t < 0.56:
                k = (t - 0.38) / 0.18
                zb = rh + 0.03
                zt = airbox_z - 0.36 * (k ** 0.9)
                w = 0.31 - 0.03 * k
                cp, tt = 2.8, 0.80
            else:
                k = (t - 0.56) / 0.44
                zb = rh + 0.03 + 0.075 * (k ** 1.35)
                zt = (airbox_z - 0.36) - 0.34 * (k ** 0.88)
                w = 0.28 * (1.0 - 0.60 * (k ** 1.05))
                cp, tt = 2.8, 0.82
        zt = max(zt, zb + 0.065)
        sections.append(rounded_rect_ring(x, 0.0, zb, zt, max(0.075, w), cp, n_pts=28, top_taper=tt, bottom_taper=0.88))
    add_lofted_tube(bm_mono, sections, closed_profile=True, cap_start=True, cap_end=True)

    # Dorsal shark fin spine (kept cleanly <= h_max + 0.01)
    fin_z_top = min(airbox_z + 0.01, h_max)
    fin_outline = [
        (-0.22, airbox_z - 0.04),
        (-0.78, fin_z_top - 0.04),
        (-hl + 0.44, 0.68 if not is_fe else 0.58),
        (-hl + 0.42, 0.44),
        (-0.22, 0.50),
    ]
    add_plate_strip(bm_mono, fin_outline, y_center=0.0, thickness=0.016)

    parts: List[bpy.types.Object] = [create_mesh_object(f"{spec.id}_Mono", bm_mono, mats["livery"], col=col, ensure_uv=False)]

    # Sculpted downwash sidepods OR Formula E Gen3 Evo aero wheel-wake delta fairings
    if is_fe:
        bm_fair = bmesh.new()
        for side in (-1.0, 1.0):
            # Enclosed front wheel fairing pod tucked strictly inside hw
            pod_w = 0.145
            pod_y = side * min(hw - pod_w - 0.01, hw - 0.16)
            f_secs = [
                rounded_rect_ring(wb_half + 0.40, pod_y, rh + 0.08, spec.wheel_radius + 0.16, pod_w * 0.62, 2.2, n_pts=20, top_taper=0.78, bottom_taper=0.82),
                rounded_rect_ring(wb_half + 0.02, pod_y, rh + 0.04, spec.wheel_radius + 0.24, pod_w, 2.2, n_pts=20, top_taper=0.82, bottom_taper=0.84),
                rounded_rect_ring(wb_half - 0.54, pod_y * 0.90, rh + 0.04, spec.wheel_radius + 0.14, pod_w * 0.72, 2.2, n_pts=20, top_taper=0.76, bottom_taper=0.82),
            ]
            add_lofted_tube(bm_fair, f_secs, closed_profile=True, cap_start=True, cap_end=True)
            # Rear wheel-wake shroud pod
            r_secs = [
                rounded_rect_ring(-wb_half + 0.50, pod_y * 0.88, rh + 0.04, spec.wheel_radius + 0.16, pod_w * 0.76, 2.2, n_pts=20, top_taper=0.76, bottom_taper=0.82),
                rounded_rect_ring(-wb_half - 0.04, pod_y, rh + 0.05, spec.wheel_radius + 0.22, pod_w, 2.2, n_pts=20, top_taper=0.82, bottom_taper=0.84),
                rounded_rect_ring(-wb_half - 0.42, pod_y * 0.92, rh + 0.10, spec.wheel_radius + 0.12, pod_w * 0.60, 2.2, n_pts=20, top_taper=0.72, bottom_taper=0.80),
            ]
            add_lofted_tube(bm_fair, r_secs, closed_profile=True, cap_start=True, cap_end=True)
        parts.append(create_mesh_object(f"{spec.id}_FEFairings", bm_fair, mats["livery"], col=col, ensure_uv=False))
    else:
        for side, tag in ((-1.0, "L"), (1.0, "R")):
            bm_sp = bmesh.new()
            sp_secs = []
            max_sp = min(hw - 0.28, 0.56 if is_indy else 0.58)
            for si in range(20):
                u = si / 19.0
                sx = 0.68 - 1.88 * u
                bulge = math.sin(min(1.0, u * 1.15) * math.pi * 0.85)
                w_out = max_sp * (0.76 + 0.24 * bulge) * (1.0 - 0.60 * (u ** 1.5))
                w_in = 0.15 * (1.0 - 0.55 * u)
                shw = max(0.05, (w_out - w_in) * 0.5)
                sy = side * (w_in + shw)
                zb = rh + 0.045 + 0.085 * (1.0 - 0.5 * u)
                if u < 0.14:
                    zb += 0.055 * (1.0 - u / 0.14)
                zt = (0.58 if is_indy else 0.62) * (1.0 - 0.42 * (u ** 1.25))
                zt = max(zt, zb + 0.07)
                sp_secs.append(rounded_rect_ring(sx, sy, zb, zt, shw, 2.3, n_pts=22, top_taper=0.84, bottom_taper=0.72))
            add_lofted_tube(bm_sp, sp_secs, closed_profile=True, cap_start=True, cap_end=True)
            parts.append(create_mesh_object(f"{spec.id}_SP_{tag}", bm_sp, mats["livery"], col=col, ensure_uv=False))

            bm_in = bmesh.new()
            add_box(bm_in, (0.64, side * 0.36, 0.44), (0.07, 0.24, 0.11))
            parts.append(create_mesh_object(f"{spec.id}_Inlet_{tag}", bm_in, mats["carbon_matte"], col=col))

        # IndyCar DW12 rear wheel-guard pods behind rear axle
        if is_indy:
            bm_guard = bmesh.new()
            for side in (-1.0, 1.0):
                add_box(bm_guard, (-wb_half - 0.36, side * (hw - 0.18), spec.wheel_radius + 0.04), (0.36, 0.22, 0.28))
            parts.append(create_mesh_object(f"{spec.id}_RearGuards", bm_guard, mats["carbon"], col=col))

    # Sculpted twin-stalk aero mirrors anchored deeply inside monocoque wall
    bm_mir = bmesh.new()
    for side in (-1.0, 1.0):
        my = side * min(hw - 0.42, 0.44)
        add_box(bm_mir, (0.54, my, 0.56), (0.12, 0.11, 0.038))
        ensure_cylinder_between(bm_mir, (0.54, side * 0.10, 0.52), (0.54, my, 0.55), 0.011, 0.009, segments=6)
    parts.append(create_mesh_object(f"{spec.id}_Mirrors", bm_mir, mats["paint_secondary"], col=col))

    for p in parts:
        if "Inlet" not in p.name and "Guards" not in p.name and "Mirrors" not in p.name:
            generate_body_uv(p.data, length=L, width=spec.width)

    body_shell = join_objects(parts, "Body_Shell", parent=chassis_root, col=col)
    _smooth_35(body_shell)

    # ── 2. Airfoil-Extruded Multi-Element Front Wing (strictly within ±hl / ±hw) ──
    bm_fw = bmesh.new()
    fw_half = min(hw - 0.02, spec.width * 0.47)
    x_fw = hl - 0.06
    add_extruded_airfoil(
        bm=bm_fw,
        y_stations=[-fw_half + 2.0 * fw_half * i / 20.0 for i in range(21)],
        chord_fn=lambda y: 0.24 * (1.0 - 0.18 * (abs(y) / fw_half) ** 1.7),
        x_le_fn=lambda y: x_fw - 0.14 * (abs(y) / fw_half) ** 1.6,
        z_le_fn=lambda y: rh + 0.055 + 0.036 * (abs(y) / fw_half) ** 2.0,
        aoa_deg_fn=lambda y: -6.0 * (1.0 - 0.30 * (abs(y) / fw_half)),
        thickness_ratio=0.13,
        camber=0.09,
        n_side=8,
    )
    add_extruded_airfoil(
        bm=bm_fw,
        y_stations=[-fw_half + 0.04 + 2.0 * (fw_half - 0.04) * i / 16.0 for i in range(17)],
        chord_fn=lambda _y: 0.15,
        x_le_fn=lambda y: x_fw - 0.18 - 0.12 * (abs(y) / fw_half) ** 1.6,
        z_le_fn=lambda y: rh + 0.115 + 0.032 * (abs(y) / fw_half) ** 2.0,
        aoa_deg_fn=lambda _y: -14.0,
        thickness_ratio=0.12,
        camber=0.10,
        n_side=6,
    )
    for side in (-1.0, 1.0):
        ep_out = [
            (x_fw + 0.02, rh + 0.04),
            (x_fw - 0.04, rh + 0.28),
            (x_fw - 0.34, rh + 0.28),
            (x_fw - 0.42, rh + 0.14),
            (x_fw - 0.40, rh + 0.04),
        ]
        add_plate_strip(bm_fw, ep_out, y_center=side * fw_half, thickness=0.016)
        add_box(bm_fw, (x_fw - 0.16, side * 0.07, rh + 0.10), (0.18, 0.016, 0.08))
    fw_obj = create_mesh_object("Aero_FrontWing", bm_fw, mats["carbon"], parent=chassis_root, col=col)
    _smooth_35(fw_obj)

    # ── 3. Venturi Floor & Rear Diffuser Strakes ──
    bm_diff = bmesh.new()
    floor_w = min(spec.width * 0.78, 1.48)
    add_box(bm_diff, (-0.28, 0.0, rh + 0.028), (L * 0.56, floor_w, 0.026))
    for sy in (-0.36, -0.18, 0.0, 0.18, 0.36):
        add_plate_strip(
            bm_diff,
            [(-1.18, rh + 0.025), (-hl + 0.18, rh + 0.075), (-hl + 0.18, rh + 0.22), (-1.18, rh + 0.11)],
            y_center=sy,
            thickness=0.012,
        )
    diff_obj = create_mesh_object("Aero_Diffuser", bm_diff, mats["carbon_matte"], parent=chassis_root, col=col)
    _smooth_35(diff_obj)

    # ── 4. Rear Wing Assembly + DRS_Flap (kept strictly inside ±hl and <= wing_top_cap) ──
    rw_half = min(hw - 0.06, spec.width * (0.42 if is_fe else 0.27))
    rw_z = min(wing_top_cap - 0.14, 0.72 if is_indy else 0.80)
    x_rw = -hl + 0.28
    bm_rw = bmesh.new()
    if is_fe:
        # Formula E Gen3 Evo twin canted dorsal rear winglets
        for side in (-1.0, 1.0):
            fin_rw = [
                (x_rw + 0.22, 0.44),
                (x_rw + 0.14, min(wing_top_cap, 0.86)),
                (-hl + 0.08, min(wing_top_cap, 0.82)),
                (-hl + 0.06, 0.38),
            ]
            add_plate_strip(
                bm_rw,
                fin_rw,
                y_center=side * (rw_half * 0.76),
                thickness=0.022,
                y_curve_fn=lambda _x, z, s=side: s * 0.08 * max(0.0, (z - 0.44) / 0.42),
            )
        add_box(bm_rw, (x_rw - 0.04, 0.0, 0.44), (0.20, rw_half * 1.48, 0.026))
    else:
        add_extruded_airfoil(
            bm=bm_rw,
            y_stations=[-rw_half + 2.0 * rw_half * i / 14.0 for i in range(15)],
            chord_fn=lambda _y: 0.24,
            x_le_fn=lambda _y: x_rw + 0.12,
            z_le_fn=lambda _y: rw_z,
            aoa_deg_fn=lambda _y: -12.0,
            thickness_ratio=0.13,
            camber=0.11,
            n_side=7,
        )
        ep_out = [
            (x_rw + 0.16, 0.56),
            (x_rw + 0.12, min(wing_top_cap, rw_z + 0.14)),
            (-hl + 0.04, min(wing_top_cap, rw_z + 0.14)),
            (-hl + 0.04, 0.54),
        ]
        for side in (-1.0, 1.0):
            add_plate_strip(bm_rw, ep_out, y_center=side * rw_half, thickness=0.018)
            ensure_cylinder_between(bm_rw, (x_rw + 0.36, side * 0.07, 0.44), (x_rw + 0.08, side * 0.07, rw_z + 0.02), 0.020, 0.016, segments=8, flatten_z=0.35)
    rw_obj = create_mesh_object("Aero_RearWing", bm_rw, mats["carbon"], parent=chassis_root, col=col)
    _smooth_35(rw_obj)

    drs_z = min(wing_top_cap - 0.04, 0.48 if is_fe else rw_z + 0.08)
    drs_pivot = create_empty("DRS_Flap", location=(x_rw - 0.08, 0.0, drs_z), parent=chassis_root, col=col, display_size=0.06)
    bm_drs = bmesh.new()
    add_box(bm_drs, (0.04, 0.0, 0.018), (0.14, rw_half * (1.35 if is_fe else 1.85), 0.022))
    create_mesh_object("DRS_Flap_Mesh", bm_drs, mats["paint_accent"], parent=drs_pivot, col=col, smooth=False)

    # ── 5. Curved IndyCar Aeroscreen OR Open-Wheel Visor Canopy (<= h_max) ──
    bm_glass = bmesh.new()
    if is_indy:
        scr_secs = [
            rounded_rect_ring(0.76, 0.0, 0.54, 0.68, 0.20, 2.2, n_pts=18, top_taper=0.78, bottom_taper=0.92),
            rounded_rect_ring(0.48, 0.0, 0.54, min(h_max - 0.14, 0.84), 0.26, 2.2, n_pts=18, top_taper=0.80, bottom_taper=0.96),
            rounded_rect_ring(0.18, 0.0, 0.54, min(h_max - 0.16, 0.82), 0.27, 2.2, n_pts=18, top_taper=0.82, bottom_taper=0.96),
        ]
        add_lofted_tube(bm_glass, scr_secs, closed_profile=True, cap_start=False, cap_end=False)
    else:
        add_box(bm_glass, (0.34, 0.0, 0.64), (0.18, 0.30, 0.065))
    create_mesh_object("Glass_Canopy", bm_glass, mats["glass_visor"], parent=chassis_root, col=col, smooth=True)

    # ── 6. Cockpit Interior + Titanium Halo + Helmet + Steering Wheel ──
    bm_int = bmesh.new()
    add_box(bm_int, (0.12, 0.0, 0.42), (0.94, 0.40, 0.28))
    halo_top_z = min(h_max - 0.14, 0.80)
    ensure_cylinder_between(bm_int, (0.64, 0.0, 0.56), (0.48, 0.0, halo_top_z), 0.022, 0.022, segments=10, flatten_z=0.72)
    n_arc = 18
    h_pts = []
    for ai in range(n_arc + 1):
        ang = -math.pi * 0.58 + (math.pi * 1.16) * (ai / n_arc)
        h_pts.append((0.16 + 0.34 * math.cos(ang), 0.26 * math.sin(ang), halo_top_z - 0.03 + 0.03 * math.cos(ang)))
    for a, b in zip(h_pts, h_pts[1:]):
        ensure_cylinder_between(bm_int, a, b, 0.024, 0.024, segments=10, flatten_z=0.78)
    cockpit_obj = create_mesh_object("Cockpit_Interior", bm_int, mats["cockpit_alcantara"], parent=chassis_root, col=col, smooth=True)

    bm_helm = bmesh.new()
    bmesh.ops.create_uvsphere(bm_helm, u_segments=16, v_segments=10, radius=0.115)
    for v in bm_helm.verts:
        v.co.x = v.co.x * 1.10 + 0.04
        v.co.y = v.co.y * 0.94
        v.co.z = v.co.z * 0.96 + min(h_max - 0.22, 0.64)
    create_mesh_object("Driver_Helmet", bm_helm, mats["helmet"], parent=cockpit_obj, col=col, smooth=True)

    sw_pivot = create_empty("Steering_Wheel", location=(0.44, 0.0, 0.54), parent=chassis_root, col=col, display_size=0.05)
    bm_sw = bmesh.new()
    add_box(bm_sw, (0.0, 0.0, 0.0), (0.024, 0.24, 0.12))
    create_mesh_object("Steering_Wheel_Mesh", bm_sw, mats["carbon_matte"], parent=sw_pivot, col=col, smooth=False)
    bm_lcd = bmesh.new()
    add_box(bm_lcd, (-0.013, 0.0, 0.016), (0.004, 0.08, 0.04))
    create_mesh_object("Steering_Wheel_LCD", bm_lcd, mats["lcd_screen"], parent=sw_pivot, col=col, smooth=False)

    # ── 7. Lights & Exhaust Anchor ──
    bm_hl = bmesh.new()
    for side in (-1.0, 1.0):
        add_box(bm_hl, (hl - 0.28, side * 0.10, 0.34), (0.05, 0.04, 0.018))
    create_mesh_object("Headlights", bm_hl, mats["headlight"], parent=chassis_root, col=col, smooth=False)

    bm_bl = bmesh.new()
    for side in (-1.0, 1.0):
        add_box(bm_bl, (-hl + 0.04, side * rw_half * (0.76 if is_fe else 0.96), 0.60), (0.022, 0.022, 0.18))
    create_mesh_object("Brake_Lights", bm_bl, mats["brake_light"], parent=chassis_root, col=col, smooth=False)

    bm_rl = bmesh.new()
    add_box(bm_rl, (-hl + 0.06, 0.0, 0.30), (0.032, 0.06, 0.12))
    create_mesh_object("Rain_Light", bm_rl, mats["rain_light"], parent=chassis_root, col=col, smooth=False)

    create_empty("Exhaust_Anchor", location=(-hl + 0.10, 0.0, 0.36), parent=chassis_root, col=col, display_size=0.06)
