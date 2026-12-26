"""Closed-cockpit GT3 / GT4 / Cup vehicle builder (1:1 real-world dimensions).

Emits the exact canonical rig hierarchy under Chassis_Root:
  Body_Shell, Aero_FrontWing, Aero_RearWing, Aero_Diffuser,
  Cockpit_Interior, Glass_Canopy, DRS_Flap, Steering_Wheel,
  Brake_Lights, Headlights, Rain_Light, Exhaust_Anchor.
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
from vehicle_config import GTCarSpec
from vehicle_gt3 import S as GT3_STYLES, build_gt3
from vehicle_geometry import (
    add_box,
    add_extruded_airfoil,
    add_lofted_tube,
    add_plate_strip,
    rounded_rect_ring,
)


def _gt_body_profile(spec: GTCarSpec, t: float) -> Tuple[float, float, float, float]:
    """Return (half_width, z_bottom, z_top, top_taper) for longitudinal station t in [0, 1].
    t=0 is rear bumper, t=1 is front nose/splitter edge.
    """
    hw_base = spec.width * 0.5
    rh = spec.ride_height
    h = spec.height

    # Subtle bumper taper at front & rear extremities
    end_taper = 1.0 - 0.14 * max(0.0, (t - 0.88) / 0.12) ** 1.5 - 0.10 * max(0.0, (0.08 - t) / 0.08) ** 1.5
    # Widebody fender flare around rear (t~0.22) and front (t~0.76) axles
    f_flare = 0.035 * math.exp(-((t - 0.76) / 0.11) ** 2)
    r_flare = 0.045 * math.exp(-((t - 0.22) / 0.12) ** 2)
    hw = hw_base * 0.96 * end_taper + f_flare + r_flare
    z_bot = rh

    if spec.layout == "prototype_lmdh":
        # Ultra-low Le Mans Hypercar / LMDh silhouette with sculpted bubble canopy
        if t < 0.16:
            z_top = 0.68 + 0.08 * (t / 0.16)
            taper = 0.90
        elif t < 0.42:
            k = (t - 0.16) / 0.26
            z_top = 0.76 + (h - 0.76) * (k ** 0.75)
            taper = 0.72 - 0.22 * k
        elif t < 0.64:
            z_top = h
            taper = 0.50
        elif t < 0.80:
            k = (t - 0.64) / 0.16
            z_top = h - (h - 0.62) * k
            taper = 0.50 + 0.36 * k
        else:
            k = (t - 0.80) / 0.20
            z_top = 0.62 - 0.32 * (k ** 1.1)
            taper = 0.92
    elif spec.layout == "mid_engine":
        # Low cab-forward wedge, long engine bay deck
        if t < 0.18:
            z_top = 0.74 + 0.10 * (t / 0.18)
            taper = 0.90
        elif t < 0.44:
            k = (t - 0.18) / 0.26
            z_top = 0.84 + (h - 0.84) * (k ** 0.8)
            taper = 0.82 - 0.14 * k
        elif t < 0.64:
            z_top = h
            taper = 0.68
        elif t < 0.80:
            k = (t - 0.64) / 0.16
            z_top = h - (h - 0.72) * k
            taper = 0.68 + 0.20 * k
        else:
            k = (t - 0.80) / 0.20
            z_top = 0.72 - 0.34 * (k ** 1.15)
            taper = 0.88
    elif spec.layout == "rear_engine":
        # Iconic sloping 911 fastback roofline
        if t < 0.12:
            z_top = 0.78 + 0.16 * (t / 0.12)
            taper = 0.90
        elif t < 0.46:
            k = (t - 0.12) / 0.34
            z_top = 0.94 + (h - 0.94) * math.sin(k * math.pi * 0.5)
            taper = 0.86 - 0.20 * k
        elif t < 0.62:
            z_top = h
            taper = 0.66
        elif t < 0.78:
            k = (t - 0.62) / 0.16
            z_top = h - (h - 0.74) * k
            taper = 0.66 + 0.22 * k
        else:
            k = (t - 0.78) / 0.22
            z_top = 0.74 - 0.34 * (k ** 1.2)
            taper = 0.88
    else:  # front_engine — long sculpted hood, rearward cockpit
        if t < 0.16:
            z_top = 0.82 + 0.08 * (t / 0.16)
            taper = 0.90
        elif t < 0.32:
            k = (t - 0.16) / 0.16
            z_top = 0.90 + (h - 0.90) * k
            taper = 0.88 - 0.18 * k
        elif t < 0.52:
            z_top = h
            taper = 0.70
        elif t < 0.66:
            k = (t - 0.52) / 0.14
            z_top = h - (h - 0.80) * k
            taper = 0.70 + 0.20 * k
        else:
            k = (t - 0.66) / 0.34
            z_top = 0.80 - 0.36 * (k ** 1.25)
            taper = 0.90

    return hw, z_bot, max(z_bot + 0.20, z_top), taper


def build_gt_vehicle(
    spec: GTCarSpec,
    mats: Dict[str, bpy.types.Material],
    chassis_root: bpy.types.Object,
    col: bpy.types.Collection,
) -> None:
    if spec.id in GT3_STYLES:
        build_gt3(spec, mats, chassis_root, col)
        return

    half_l = spec.length * 0.5
    half_w = spec.width * 0.5
    half_wb = spec.wheelbase * 0.5

    # 1. Sculpted GT Body_Shell
    bm_body = bmesh.new()
    n_st = 34
    sections = []
    for i in range(n_st):
        t = i / (n_st - 1)
        x = -half_l + spec.length * t
        hw, zb, zt, taper = _gt_body_profile(spec, t)
        sections.append(
            rounded_rect_ring(
                x=x,
                y_center=0.0,
                z_bottom=zb,
                z_top=zt,
                half_width=hw,
                corner_pow=3.2,
                n_pts=36,
                top_taper=taper,
                bottom_taper=0.95,
            )
        )
    add_lofted_tube(bm_body, sections, closed_profile=True, cap_start=True, cap_end=True)

    # Widebody wheel arch eyebrow extensions & side rocker skirts
    for side in (-1, 1):
        add_box(bm_body, (0.0, side * (half_w * 0.94), spec.ride_height + 0.055), (spec.wheelbase - 0.72, 0.09, 0.11))
        # Side mirrors
        mx = half_l * (0.26 if spec.layout == "mid_engine" else 0.16)
        mz = spec.height * 0.69
        add_box(bm_body, (mx, side * (half_w * 0.88), mz), (0.14, 0.16, 0.075))
        ensure_cylinder_between(bm_body, (mx, side * (half_w * 0.74), mz - 0.04), (mx, side * (half_w * 0.84), mz - 0.01), 0.014, 0.012, segments=8)

    # Optional GT roof scoop & mandatory LMDh/Hypercar dorsal shark fin
    if spec.roof_scoop:
        add_box(bm_body, (-0.12, 0.0, spec.height + 0.032), (0.34, 0.14, 0.075))
    if spec.layout == "prototype_lmdh":
        fin_out = [
            (-0.20, spec.height - 0.04),
            (-0.20, 0.68),
            (-half_l + 0.28, 0.68),
            (-half_l + 0.30, spec.height - 0.06),
        ]
        add_plate_strip(bm_body, fin_out, y_center=0.0, thickness=0.022)

    body_obj = create_mesh_object(f"{spec.id}_BodyCore", bm_body, mats["livery"], col=col, ensure_uv=False)
    generate_body_uv(body_obj.data, length=spec.length, width=spec.width)

    # Dark recessed front grille / hood vents / side intakes
    bm_trim = bmesh.new()
    add_box(bm_trim, (half_l - 0.04, 0.0, spec.ride_height + 0.21), (0.08, spec.width * 0.56, 0.19))
    for side in (-1, 1):
        # Side cooling intake scoops
        add_box(bm_trim, (-0.30, side * (half_w * 0.93), 0.54), (0.48, 0.06, 0.24))
        # Fender louvre vents above front arches
        add_box(bm_trim, (half_wb, side * (half_w * 0.80), spec.wheel_radius * 2.04), (0.34, 0.14, 0.02))
    trim_obj = create_mesh_object(f"{spec.id}_Trim", bm_trim, mats["carbon_matte"], col=col)
    join_objects([body_obj, trim_obj], "Body_Shell", parent=chassis_root, col=col)

    # 2. Glass_Canopy — tinted windshield, side windows, and rear deck glass
    bm_glass = bmesh.new()
    n_g = 12
    g_secs = []
    x_g0 = -half_l * (0.32 if spec.layout == "front_engine" else 0.28)
    x_g1 = half_l * (0.18 if spec.layout == "front_engine" else 0.36)
    for i in range(n_g):
        k = i / (n_g - 1)
        x = x_g0 + (x_g1 - x_g0) * k
        t = (x + half_l) / spec.length
        hw, _zb, zt, taper = _gt_body_profile(spec, t)
        g_secs.append(
            rounded_rect_ring(
                x=x,
                y_center=0.0,
                z_bottom=max(0.76, zt - 0.24),
                z_top=zt + 0.008,
                half_width=hw * taper * 1.03,
                corner_pow=3.5,
                n_pts=20,
                top_taper=0.86,
                bottom_taper=1.02,
            )
        )
    add_lofted_tube(bm_glass, g_secs, closed_profile=True, cap_start=True, cap_end=True)
    create_mesh_object("Glass_Canopy", bm_glass, mats["glass_visor"], parent=chassis_root, col=col)

    # 3. Aero_FrontWing (GT front splitter + optional diveplane canards)
    bm_fw = bmesh.new()
    add_box(bm_fw, (half_l - 0.14, 0.0, spec.ride_height + 0.015), (0.36, spec.width * 0.96, 0.026))
    for side in (-1, 1):
        # Splitter endplates
        add_box(bm_fw, (half_l - 0.16, side * (half_w * 0.97), spec.ride_height + 0.095), (0.28, 0.02, 0.14))
        for c in range(spec.canards):
            add_box(bm_fw, (half_l - 0.24 - c * 0.12, side * (half_w * 0.96), 0.28 + c * 0.11), (0.24, 0.075, 0.014))
    create_mesh_object("Aero_FrontWing", bm_fw, mats["carbon"], parent=chassis_root, col=col)

    # 4. Aero_Diffuser (flat underbody + straked rear diffuser)
    bm_diff = bmesh.new()
    add_box(bm_diff, (0.0, 0.0, spec.ride_height + 0.005), (spec.length * 0.72, spec.width * 0.80, 0.02))
    add_box(bm_diff, (-half_l + 0.16, 0.0, spec.ride_height + 0.13), (0.38, spec.width * 0.68, 0.20))
    for sy in (-0.54, -0.36, -0.18, 0.0, 0.18, 0.36, 0.54):
        out = [
            (-half_l + 0.42, spec.ride_height + 0.01),
            (-half_l + 0.02, spec.ride_height + 0.05),
            (-half_l + 0.02, spec.ride_height + 0.25),
            (-half_l + 0.42, spec.ride_height + 0.09),
        ]
        add_plate_strip(bm_diff, out, y_center=sy, thickness=0.014)
    create_mesh_object("Aero_Diffuser", bm_diff, mats["carbon_matte"], parent=chassis_root, col=col)

    # 5. Aero_RearWing + DRS_Flap
    wing_span_h = spec.width * (0.44 if spec.wing_style == "gt4_compact" else 0.47)
    wing_z = spec.height - (0.14 if spec.wing_style == "gt4_compact" else 0.04)
    x_rw = -half_l + 0.14
    bm_rw = bmesh.new()
    add_extruded_airfoil(
        bm=bm_rw,
        y_stations=[-wing_span_h + (2.0 * wing_span_h) * i / 16.0 for i in range(17)],
        chord_fn=lambda _y: 0.24 if spec.wing_style != "gt4_compact" else 0.17,
        x_le_fn=lambda _y: x_rw + 0.10,
        z_le_fn=lambda _y: wing_z,
        aoa_deg_fn=lambda _y: -10.0,
        thickness_ratio=0.13,
        camber=0.10,
        n_side=6,
    )
    ep_out = [
        (x_rw + 0.16, wing_z - 0.12),
        (x_rw + 0.14, wing_z + 0.11),
        (x_rw - 0.18, wing_z + 0.12),
        (x_rw - 0.16, wing_z - 0.11),
    ]
    for side in (-1, 1):
        add_plate_strip(bm_rw, ep_out, y_center=side * wing_span_h, thickness=0.016)
        # Swan-neck or upright wing pylons
        py = side * 0.34
        if spec.wing_style == "swan_neck":
            ensure_cylinder_between(bm_rw, (x_rw + 0.18, py, 0.78), (x_rw + 0.08, py, wing_z + 0.08), 0.018, 0.014, segments=8, flatten_z=0.35)
            ensure_cylinder_between(bm_rw, (x_rw + 0.08, py, wing_z + 0.08), (x_rw + 0.01, py, wing_z + 0.01), 0.014, 0.014, segments=8, flatten_z=0.35)
        else:
            ensure_cylinder_between(bm_rw, (x_rw + 0.06, py, 0.78), (x_rw + 0.02, py, wing_z - 0.01), 0.018, 0.016, segments=8, flatten_z=0.35)
    create_mesh_object("Aero_RearWing", bm_rw, mats["carbon"], parent=chassis_root, col=col)

    drs_pivot = create_empty("DRS_Flap", location=(x_rw - 0.12, 0.0, wing_z + 0.02), parent=chassis_root, col=col, display_size=0.07)
    bm_drs = bmesh.new()
    add_extruded_airfoil(
        bm=bm_drs,
        y_stations=[-(wing_span_h - 0.02) + 2.0 * (wing_span_h - 0.02) * i / 10.0 for i in range(11)],
        chord_fn=lambda _y: 0.075,
        x_le_fn=lambda _y: 0.06,
        z_le_fn=lambda _y: 0.02,
        aoa_deg_fn=lambda _y: -14.0,
        thickness_ratio=0.14,
        camber=0.08,
        n_side=4,
    )
    create_mesh_object("DRS_Flap_Mesh", bm_drs, mats["drs_flap"], parent=drs_pivot, col=col)

    # 6. Cockpit_Interior (roll cage, bucket seat) & rigged Steering_Wheel
    bm_in = bmesh.new()
    add_box(bm_in, (0.05, 0.30, 0.56), (0.36, 0.42, 0.52))
    add_box(bm_in, (0.45, 0.0, 0.68), (0.28, 1.32, 0.22))
    for side in (-1, 1):
        ensure_cylinder_between(bm_in, (-0.38, side * 0.54, 0.42), (-0.28, side * 0.50, spec.height - 0.10), 0.022, 0.022, segments=8)
    ensure_cylinder_between(bm_in, (-0.28, -0.50, spec.height - 0.10), (-0.28, 0.50, spec.height - 0.10), 0.022, 0.022, segments=8)
    create_mesh_object("Cockpit_Interior", bm_in, mats["cockpit_alcantara"], parent=chassis_root, col=col)

    steer_pivot = create_empty("Steering_Wheel", location=(0.34, -0.32, 0.72), parent=chassis_root, col=col, display_size=0.06)
    bm_sw = bmesh.new()
    add_box(bm_sw, (0.0, 0.0, 0.0), (0.02, 0.28, 0.15))
    create_mesh_object("Steering_Wheel_Mesh", bm_sw, mats["carbon"], parent=steer_pivot, col=col)

    # 7. Headlights, Brake_Lights, Rain_Light & Exhaust_Anchor
    bm_hl = bmesh.new()
    for side in (-1, 1):
        add_box(bm_hl, (half_l - 0.10, side * (half_w * 0.68), 0.49), (0.14, 0.24, 0.085))
    create_mesh_object("Headlights", bm_hl, mats["headlight"], parent=chassis_root, col=col)

    bm_brk = bmesh.new()
    for side in (-1, 1):
        add_box(bm_brk, (-half_l + 0.02, side * (half_w * 0.66), 0.66), (0.04, 0.34, 0.08))
    create_mesh_object("Brake_Lights", bm_brk, mats["brake_light"], parent=chassis_root, col=col)

    bm_rain = bmesh.new()
    add_box(bm_rain, (-half_l + 0.02, 0.0, 0.34), (0.03, 0.10, 0.055))
    create_mesh_object("Rain_Light", bm_rain, mats["rain_light"], parent=chassis_root, col=col)

    create_empty("Exhaust_Anchor", location=(-half_l - 0.02, 0.0, 0.28), parent=chassis_root, col=col, display_size=0.07)
