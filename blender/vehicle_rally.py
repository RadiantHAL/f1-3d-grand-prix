"""Closed-cockpit Rally1 / Rally2 / Rally3 / Rally4 / Historic vehicle builder (1:1 meters).

Emits the exact canonical rig hierarchy under Chassis_Root:
  Body_Shell, Aero_FrontWing, Aero_RearWing, Aero_Diffuser,
  Cockpit_Interior, Glass_Canopy, DRS_Flap, Steering_Wheel,
  Brake_Lights, Headlights, Rain_Light, Exhaust_Anchor.
"""

from __future__ import annotations

import math
from typing import Dict, Tuple

import bmesh
import bpy

from vehicle_base import (
    create_empty,
    create_mesh_object,
    ensure_cylinder_between,
    generate_body_uv,
    join_objects,
)
from vehicle_config import RallyCarSpec
from vehicle_geometry import (
    add_box,
    add_extruded_airfoil,
    add_lofted_tube,
    add_plate_strip,
    rounded_rect_ring,
)


def _rally_body_profile(spec: RallyCarSpec, t: float) -> Tuple[float, float, float, float]:
    """Return (half_width, z_bottom, z_top, top_taper) for longitudinal station t in [0, 1]."""
    hw_base = spec.width * 0.5
    rh = spec.ride_height
    h = spec.height

    end_taper = 1.0 - 0.10 * max(0.0, (t - 0.90) / 0.10) ** 1.4 - 0.06 * max(0.0, (0.06 - t) / 0.06) ** 1.4
    f_flare = 0.048 * math.exp(-((t - 0.78) / 0.11) ** 2)
    r_flare = 0.052 * math.exp(-((t - 0.22) / 0.11) ** 2)
    hw = hw_base * 0.94 * end_taper + f_flare + r_flare
    z_bot = rh

    if spec.body_style == "wedge_classic":
        # Low Stratos-style rally wedge
        if t < 0.22:
            z_top = 0.74 + 0.08 * (t / 0.22)
            taper = 0.90
        elif t < 0.44:
            k = (t - 0.22) / 0.22
            z_top = 0.82 + (h - 0.82) * k
            taper = 0.84 - 0.16 * k
        elif t < 0.62:
            z_top = h
            taper = 0.68
        elif t < 0.80:
            k = (t - 0.62) / 0.18
            z_top = h - (h - 0.66) * k
            taper = 0.68 + 0.22 * k
        else:
            k = (t - 0.80) / 0.20
            z_top = 0.66 - 0.28 * k
            taper = 0.90
    elif spec.body_style == "sedan_box":
        # Classic boxy 3-box rally sedan (Impreza / Evo / Quattro / Celica)
        if t < 0.16:
            z_top = 0.92
            taper = 0.92
        elif t < 0.28:
            k = (t - 0.16) / 0.12
            z_top = 0.92 + (h - 0.92) * k
            taper = 0.90 - 0.18 * k
        elif t < 0.56:
            z_top = h
            taper = 0.72
        elif t < 0.69:
            k = (t - 0.56) / 0.13
            z_top = h - (h - 0.84) * k
            taper = 0.72 + 0.20 * k
        else:
            k = (t - 0.69) / 0.31
            z_top = 0.84 - 0.22 * k
            taper = 0.92
    else:  # hatchback_modern | crossover_rally1
        # Upright tall WRC hatchback roofline
        if t < 0.08:
            z_top = 1.02 + (h - 1.02) * (t / 0.08)
            taper = 0.86
        elif t < 0.56:
            z_top = h
            taper = 0.74
        elif t < 0.71:
            k = (t - 0.56) / 0.15
            z_top = h - (h - 0.88) * k
            taper = 0.74 + 0.18 * k
        else:
            k = (t - 0.71) / 0.29
            z_top = 0.88 - 0.24 * k
            taper = 0.92

    return hw, z_bot, max(z_bot + 0.24, z_top), taper


def build_rally_vehicle(
    spec: RallyCarSpec,
    mats: Dict[str, bpy.types.Material],
    chassis_root: bpy.types.Object,
    col: bpy.types.Collection,
) -> None:
    half_l = spec.length * 0.5
    half_w = spec.width * 0.5
    half_wb = spec.wheelbase * 0.5

    # 1. Sculpted Rally Body_Shell
    bm_body = bmesh.new()
    n_st = 32
    sections = []
    for i in range(n_st):
        t = i / (n_st - 1)
        x = -half_l + spec.length * t
        hw, zb, zt, taper = _rally_body_profile(spec, t)
        sections.append(
            rounded_rect_ring(
                x=x,
                y_center=0.0,
                z_bottom=zb,
                z_top=zt,
                half_width=hw,
                corner_pow=3.8,
                n_pts=34,
                top_taper=taper,
                bottom_taper=0.96,
            )
        )
    add_lofted_tube(bm_body, sections, closed_profile=True, cap_start=True, cap_end=True)

    # Boxed widebody side skirts & rally side mirrors
    for side in (-1, 1):
        add_box(bm_body, (0.0, side * (half_w * 0.95), spec.ride_height + 0.08), (spec.wheelbase - 0.65, 0.09, 0.14))
        add_box(bm_body, (half_l * 0.22, side * (half_w * 0.90), spec.height * 0.68), (0.14, 0.16, 0.09))

    if spec.roof_scoop:
        add_box(bm_body, (0.10, 0.0, spec.height + 0.042), (0.36, 0.20, 0.085))

    body_obj = create_mesh_object(f"{spec.id}_BodyCore", bm_body, mats["livery"], col=col, ensure_uv=False)
    generate_body_uv(body_obj.data, length=spec.length, width=spec.width)

    # Dark trim: grille, hood vents, mud flaps
    bm_trim = bmesh.new()
    add_box(bm_trim, (half_l - 0.04, 0.0, spec.ride_height + 0.22), (0.08, spec.width * 0.54, 0.20))
    add_box(bm_trim, (half_l * 0.55, 0.0, 0.84 if spec.body_style != "wedge_classic" else 0.62), (0.28, 0.42, 0.025))
    if spec.mud_flaps:
        for side in (-1, 1):
            add_box(bm_trim, (half_wb - 0.36, side * (spec.front_track * 0.5), spec.ride_height + 0.04), (0.02, 0.28, 0.22))
            add_box(bm_trim, (-half_wb - 0.36, side * (spec.rear_track * 0.5), spec.ride_height + 0.04), (0.02, 0.28, 0.22))
    trim_obj = create_mesh_object(f"{spec.id}_Trim", bm_trim, mats["carbon_matte"], col=col)
    join_objects([body_obj, trim_obj], "Body_Shell", parent=chassis_root, col=col)

    # 2. Glass_Canopy — full rally greenhouse
    bm_glass = bmesh.new()
    n_g = 12
    g_secs = []
    x_g0 = -half_l * (0.68 if spec.body_style in ("hatchback_modern", "crossover_rally1") else 0.36)
    x_g1 = half_l * 0.32
    for i in range(n_g):
        k = i / (n_g - 1)
        x = x_g0 + (x_g1 - x_g0) * k
        t = (x + half_l) / spec.length
        hw, _zb, zt, taper = _rally_body_profile(spec, t)
        g_secs.append(
            rounded_rect_ring(
                x=x,
                y_center=0.0,
                z_bottom=max(0.82, zt - 0.32),
                z_top=zt + 0.008,
                half_width=hw * taper * 1.03,
                corner_pow=4.0,
                n_pts=20,
                top_taper=0.90,
                bottom_taper=1.02,
            )
        )
    add_lofted_tube(bm_glass, g_secs, closed_profile=True, cap_start=True, cap_end=True)
    create_mesh_object("Glass_Canopy", bm_glass, mats["glass_visor"], parent=chassis_root, col=col)

    # 3. Aero_FrontWing (rally front bumper + bash lip)
    bm_fw = bmesh.new()
    add_box(bm_fw, (half_l - 0.12, 0.0, spec.ride_height + 0.06), (0.30, spec.width * 0.94, 0.08))
    create_mesh_object("Aero_FrontWing", bm_fw, mats["carbon"], parent=chassis_root, col=col)

    # 4. Aero_Diffuser (underbody skid plate + gravel guard)
    bm_diff = bmesh.new()
    add_box(bm_diff, (0.0, 0.0, spec.ride_height + 0.01), (spec.length * 0.78, spec.width * 0.76, 0.03))
    add_box(bm_diff, (-half_l + 0.14, 0.0, spec.ride_height + 0.12), (0.28, spec.width * 0.62, 0.16))
    create_mesh_object("Aero_Diffuser", bm_diff, mats["titanium"], parent=chassis_root, col=col)

    # 5. Aero_RearWing + DRS_Flap
    wing_span_h = spec.width * 0.44
    is_roof_wing = spec.body_style in ("hatchback_modern", "crossover_rally1")
    wing_z = (spec.height - 0.04) if is_roof_wing else (1.06 if spec.body_style == "sedan_box" else 0.84)
    x_rw = (-half_l + 0.10) if is_roof_wing else (-half_l + 0.18)

    bm_rw = bmesh.new()
    if spec.wing_style == "wedge_lip":
        add_box(bm_rw, (x_rw, 0.0, wing_z), (0.22, spec.width * 0.78, 0.045))
    else:
        add_extruded_airfoil(
            bm=bm_rw,
            y_stations=[-wing_span_h + 2.0 * wing_span_h * i / 14.0 for i in range(15)],
            chord_fn=lambda _y: 0.24 if spec.wing_style in ("wrc_box", "whale_tail") else 0.18,
            x_le_fn=lambda _y: x_rw + 0.12,
            z_le_fn=lambda _y: wing_z,
            aoa_deg_fn=lambda _y: -11.0,
            thickness_ratio=0.14,
            camber=0.09,
            n_side=5,
        )
        ep_out = [
            (x_rw + 0.18, wing_z - 0.14),
            (x_rw + 0.16, wing_z + 0.12),
            (x_rw - 0.16, wing_z + 0.12),
            (x_rw - 0.14, wing_z - 0.14),
        ]
        for side in (-1, 1):
            add_plate_strip(bm_rw, ep_out, y_center=side * wing_span_h, thickness=0.020)
            if spec.wing_style in ("wrc_box", "wrc_biplane"):
                ensure_cylinder_between(bm_rw, (x_rw + 0.12, side * 0.36, wing_z - 0.18), (x_rw + 0.04, side * 0.36, wing_z), 0.018, 0.016, segments=8, flatten_z=0.35)
    create_mesh_object("Aero_RearWing", bm_rw, mats["paint_primary"], parent=chassis_root, col=col)

    drs_pivot = create_empty("DRS_Flap", location=(x_rw - 0.10, 0.0, wing_z + 0.02), parent=chassis_root, col=col, display_size=0.07)
    bm_drs = bmesh.new()
    add_box(bm_drs, (0.04, 0.0, 0.02), (0.08, wing_span_h * 1.85, 0.022))
    create_mesh_object("DRS_Flap_Mesh", bm_drs, mats["drs_flap"], parent=drs_pivot, col=col)

    # 6. Cockpit_Interior (roll cage, dual seats) & Steering_Wheel
    bm_in = bmesh.new()
    for side in (-1, 1):
        add_box(bm_in, (0.04, side * 0.30, 0.62), (0.34, 0.40, 0.54))
        ensure_cylinder_between(bm_in, (-0.36, side * 0.50, 0.50), (-0.28, side * 0.48, spec.height - 0.10), 0.022, 0.022, segments=8)
    ensure_cylinder_between(bm_in, (-0.28, -0.48, spec.height - 0.10), (-0.28, 0.48, spec.height - 0.10), 0.022, 0.022, segments=8)
    create_mesh_object("Cockpit_Interior", bm_in, mats["cockpit_alcantara"], parent=chassis_root, col=col)

    steer_pivot = create_empty("Steering_Wheel", location=(0.30, -0.30, 0.80), parent=chassis_root, col=col, display_size=0.06)
    bm_sw = bmesh.new()
    ensure_cylinder_between(bm_sw, (-0.015, 0.0, 0.0), (0.015, 0.0, 0.0), 0.16, 0.16, segments=14)
    create_mesh_object("Steering_Wheel_Mesh", bm_sw, mats["carbon"], parent=steer_pivot, col=col)

    # 7. Headlights (+ optional quad auxiliary rally light pod!), Brake_Lights, Rain_Light, Exhaust_Anchor
    bm_hl = bmesh.new()
    for side in (-1, 1):
        add_box(bm_hl, (half_l - 0.06, side * (half_w * 0.66), 0.58 if spec.body_style != "wedge_classic" else 0.46), (0.12, 0.24, 0.11))
    if spec.aux_lights:
        for ay in (-0.34, -0.12, 0.12, 0.34):
            ensure_cylinder_between(
                bm_hl,
                (half_l - 0.04, ay, 0.68 if spec.body_style != "wedge_classic" else 0.54),
                (half_l + 0.05, ay, 0.68 if spec.body_style != "wedge_classic" else 0.54),
                0.075,
                0.078,
                segments=12,
            )
    create_mesh_object("Headlights", bm_hl, mats["headlight"], parent=chassis_root, col=col)

    bm_brk = bmesh.new()
    for side in (-1, 1):
        add_box(bm_brk, (-half_l + 0.02, side * (half_w * 0.68), 0.78), (0.04, 0.28, 0.12))
    create_mesh_object("Brake_Lights", bm_brk, mats["brake_light"], parent=chassis_root, col=col)

    bm_rain = bmesh.new()
    add_box(bm_rain, (-half_l + 0.02, 0.0, 0.36), (0.03, 0.10, 0.055))
    create_mesh_object("Rain_Light", bm_rain, mats["rain_light"], parent=chassis_root, col=col)

    create_empty("Exhaust_Anchor", location=(-half_l - 0.02, -0.26, 0.28), parent=chassis_root, col=col, display_size=0.07)
