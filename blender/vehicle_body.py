"""Individual per-chassis 2025 Formula 1 bodywork builder.

Every vehicle gets distinct nose cone geometry, sidepod cross-section and
cooling inlet profile, engine cover spine/cannons, airbox shape, cooling gills,
and aero mirror stays based on its F1CarSpec.
"""

from __future__ import annotations

import math
from typing import Dict, List, Tuple

import bmesh
import bpy

from vehicle_base import (
    create_mesh_object,
    ensure_cylinder_between,
    generate_body_uv,
    join_objects,
)
from vehicle_config import F1CarSpec
from vehicle_geometry import (
    add_box,
    add_lofted_tube,
    add_plate_strip,
    rounded_rect_ring,
)


def _nose_profile(spec: F1CarSpec, x_front: float, x_cockpit: float):
    """Build smooth multi-station nose cone & survival cell forward monocoque."""
    bm = bmesh.new()
    n_stations = 32
    sections = []
    for i in range(n_stations):
        t = i / (n_stations - 1)  # 0 = nose tip, 1 = cockpit bulkhead
        x = x_front + (x_cockpit - x_front) * t
        # Style-specific nose width and droop curve
        if spec.nose_style == "flat_wide":
            hw = spec.nose_width * 0.5 * (0.48 + 0.62 * (t ** 0.72))
            z_bot = spec.nose_tip_z * (1.0 - 0.56 * (t ** 0.85))
            z_top = z_bot + 0.048 + 0.425 * (t ** 0.90)
            cp = 3.2
        elif spec.nose_style == "sleek_narrow":
            hw = spec.nose_width * 0.5 * (0.36 + 0.76 * (t ** 0.92))
            z_bot = spec.nose_tip_z * (1.0 - 0.52 * t)
            z_top = z_bot + 0.052 + 0.43 * (t ** 0.82)
            cp = 2.4
        elif spec.nose_style == "chisel":
            hw = spec.nose_width * 0.5 * (0.42 + 0.68 * (t ** 0.84))
            z_bot = spec.nose_tip_z * (1.0 - 0.58 * (t ** 0.78))
            z_top = z_bot + 0.044 + 0.44 * (t ** 0.88)
            cp = 3.5
        elif spec.nose_style == "droopy_rounded":
            hw = spec.nose_width * 0.5 * (0.44 + 0.66 * (t ** 0.80))
            z_bot = spec.nose_tip_z * (1.0 - 0.55 * (t ** 0.95)) - 0.015 * math.sin(t * math.pi)
            z_top = z_bot + 0.055 + 0.425 * (t ** 0.84)
            cp = 2.1
        else:  # tapered_spoon
            hw = spec.nose_width * 0.5 * (0.38 + 0.72 * (t ** 0.86))
            z_bot = spec.nose_tip_z * (1.0 - 0.56 * (t ** 0.88))
            z_top = z_bot + 0.046 + 0.435 * (t ** 0.85)
            cp = 2.6

        # Expand cleanly into survival cell approaching cockpit
        if t > 0.62:
            k = (t - 0.62) / 0.38
            hw += 0.145 * (k * k * (3.0 - 2.0 * k))
            z_top += 0.05 * (k * k)

        ring = rounded_rect_ring(
            x=x,
            y_center=0.0,
            z_bottom=z_bot,
            z_top=z_top,
            half_width=hw,
            corner_pow=cp,
            n_pts=40,
            top_taper=0.78,
            bottom_taper=0.94,
        )
        sections.append(ring)

    add_lofted_tube(bm, sections, closed_profile=True, cap_start=True, cap_end=True)
    return bm


def _center_monocoque_and_engine_cover(spec: F1CarSpec, x_cockpit: float, x_rear: float):
    """Build central tub walls around cockpit, roll hoop airbox, and tapered engine cover."""
    bm = bmesh.new()
    n_stations = 36
    sections = []
    for i in range(n_stations):
        t = i / (n_stations - 1)  # 0 = cockpit front, 1 = rear crash structure
        x = x_cockpit + (x_rear - x_cockpit) * t

        # Smooth height curve peaking at roll-hoop airbox (t ~ 0.32)
        if t < 0.28:
            hw = 0.295 - 0.015 * (t / 0.28)
            z_bot = 0.072 + 0.015 * t
            z_top = 0.565 + 0.03 * (t / 0.28)
            top_taper = 0.88
            cp = 2.8
        elif t < 0.42:
            # Rapid rise to FIA roll-hoop airbox
            k = (t - 0.28) / 0.14
            s = k * k * (3.0 - 2.0 * k)
            hw = 0.280 - 0.025 * s
            z_bot = 0.078
            z_top = 0.595 + (spec.height - 0.595) * s
            top_taper = 0.62 if spec.airbox_shape == "triangular" else (0.76 if spec.airbox_shape == "oval_tall" else 0.70)
            cp = 2.1 if spec.airbox_shape in ("oval_tall", "rounded_arch") else 3.2
        else:
            # Engine cover taper to rear coke-bottle exit
            k = (t - 0.42) / 0.58
            hw = 0.255 * (1.0 - 0.58 * (k ** 1.15))
            if spec.engine_cover_style == "cannon_roll":
                z_top = spec.height - 0.42 * (k ** 1.35)
                hw += 0.045 * math.sin((1.0 - k) * math.pi)
            elif spec.engine_cover_style == "wide_shelf":
                z_top = spec.height - 0.39 * (k ** 1.45)
                hw += 0.065 * math.sin((1.0 - k) * math.pi)
            elif spec.engine_cover_style == "sleek_blade":
                z_top = spec.height - 0.48 * (k ** 1.10)
            elif spec.engine_cover_style == "stepped_spine":
                z_top = spec.height - 0.44 * (k ** 1.25) - 0.025 * math.sin(k * math.pi * 2.0)
            else:  # tapered_gull
                z_top = spec.height - 0.45 * (k ** 1.20)
            z_bot = 0.078 + 0.16 * (k ** 1.5)
            top_taper = 0.48 + 0.15 * k
            cp = 2.2

        # Keep lower floor clearance consistent with ground effect tub
        z_top = max(z_top, z_bot + 0.085)
        ring = rounded_rect_ring(
            x=x,
            y_center=0.0,
            z_bottom=z_bot,
            z_top=z_top,
            half_width=max(0.085, hw),
            corner_pow=cp,
            n_pts=40,
            top_taper=top_taper,
            bottom_taper=0.92,
        )
        sections.append(ring)

    add_lofted_tube(bm, sections, closed_profile=True, cap_start=True, cap_end=True)

    # Shark fin vertical spine on engine cover
    x_fin_start = x_cockpit + (x_rear - x_cockpit) * 0.39
    x_fin_end = x_cockpit + (x_rear - x_cockpit) * 0.88
    fin_outline = [
        (x_fin_start, spec.height - 0.03),
        (x_fin_start + 0.35, spec.height - 0.015),
        (x_fin_end, spec.height - 0.34 + spec.shark_fin_height * 0.45),
        (x_fin_end + 0.12, 0.56),
        (x_fin_start, 0.62),
    ]
    add_plate_strip(bm, fin_outline, y_center=0.0, thickness=0.014)

    # T-cam roll-hoop pod on top of airbox
    x_tcam = x_cockpit + (x_rear - x_cockpit) * 0.37
    add_box(bm, (x_tcam, 0.0, spec.height + 0.045), (0.14, 0.055, 0.085))
    add_box(bm, (x_tcam - 0.01, 0.0, spec.height + 0.082), (0.06, 0.24, 0.022))

    return bm


def _sidepod_half(spec: F1CarSpec, side: int):
    """Build one sculpted sidepod (side = -1 left, +1 right) with unique undercut & waterside."""
    bm = bmesh.new()
    x_inlet = 0.68
    x_tail = -1.35
    n_stations = 32
    sections = []

    for i in range(n_stations):
        t = i / (n_stations - 1)  # 0 = cooling inlet front, 1 = coke-bottle rear
        x = x_inlet + (x_tail - x_inlet) * t

        # Outer sidepod width evolution
        bulge = math.sin(min(1.0, t * 1.15) * math.pi * 0.85)
        w_outer = spec.sidepod_width * (0.68 + 0.36 * bulge) * (1.0 - 0.64 * (t ** 1.65))
        w_inner = 0.21 * (1.0 - 0.35 * t)
        hw = max(0.055, (w_outer - w_inner) * 0.5)
        y_center = side * (w_inner + hw)

        # Vertical profile (inlet -> shoulder -> downwash ramp)
        if spec.sidepod_style == "deep_undercut":
            z_bot = 0.095 + spec.undercut_depth * (0.85 - 0.45 * t)
            z_top = spec.sidepod_shoulder_z * (1.0 - 0.44 * (t ** 1.35))
        elif spec.sidepod_style == "waterside":
            z_bot = 0.095 + spec.undercut_depth * (0.65 - 0.30 * t)
            z_top = spec.sidepod_shoulder_z * (1.0 - 0.38 * (t ** 1.25)) - spec.waterside_depth * math.sin(t * math.pi)
        elif spec.sidepod_style == "high_shoulder":
            z_bot = 0.11 + spec.undercut_depth * (0.95 - 0.50 * t)
            z_top = spec.sidepod_shoulder_z * (1.02 - 0.40 * (t ** 1.40))
        elif spec.sidepod_style == "compact_taper":
            z_bot = 0.095 + spec.undercut_depth * (0.78 - 0.40 * t)
            z_top = spec.sidepod_shoulder_z * (0.96 - 0.46 * (t ** 1.20))
        elif spec.sidepod_style == "boxy_ramp":
            z_bot = 0.090 + spec.undercut_depth * (0.70 - 0.35 * t)
            z_top = spec.sidepod_shoulder_z * (0.99 - 0.36 * (t ** 1.50))
        else:  # wide_downwash / sculpted_inwash
            z_bot = 0.095 + spec.undercut_depth * (0.72 - 0.35 * t)
            z_top = spec.sidepod_shoulder_z * (0.98 - 0.42 * (t ** 1.30))

        # Slight upward intake overhang at front lip (t < 0.08)
        if spec.sidepod_inlet_style == "overbite" and t < 0.10:
            z_bot += 0.055 * (1.0 - t / 0.10)
        elif spec.sidepod_inlet_style == "shark_mouth" and t < 0.12:
            z_bot += 0.065 * (1.0 - t / 0.12)
        elif spec.sidepod_inlet_style == "vertical_p" and t < 0.10:
            hw *= 0.85

        z_top = max(z_top, z_bot + 0.075)
        ring = rounded_rect_ring(
            x=x,
            y_center=y_center,
            z_bottom=z_bot,
            z_top=z_top,
            half_width=hw,
            corner_pow=3.0 if spec.sidepod_style == "boxy_ramp" else 2.3,
            n_pts=36,
            top_taper=0.88,
            bottom_taper=0.72,
        )
        sections.append(ring)

    add_lofted_tube(bm, sections, closed_profile=True, cap_start=True, cap_end=True)

    # Cooling gill louvre fins along upper sidepod shoulder
    for g in range(spec.cooling_gills):
        gx = 0.12 - g * 0.085
        gz = spec.sidepod_shoulder_z * (0.90 - g * 0.015)
        gy = side * (spec.sidepod_width * 0.62)
        add_box(bm, (gx, gy, gz), (0.045, 0.11, 0.012))

    # Sidepod cooling inlet recessed dark lip frame
    bm_inlet = bmesh.new()
    in_w = spec.sidepod_width * 0.30
    in_z = spec.sidepod_shoulder_z - 0.11
    in_y = side * (0.43 if spec.sidepod_width > 0.65 else 0.40)
    if spec.sidepod_inlet_style == "horizontal_slot":
        add_box(bm_inlet, (x_inlet - 0.01, in_y, in_z + 0.04), (0.07, in_w * 1.18, 0.075))
    elif spec.sidepod_inlet_style == "vertical_p":
        add_box(bm_inlet, (x_inlet - 0.01, in_y - side * 0.03, in_z + 0.02), (0.08, in_w * 0.72, 0.145))
    else:
        add_box(bm_inlet, (x_inlet - 0.01, in_y, in_z + 0.03), (0.08, in_w, 0.105))

    return bm, bm_inlet


def _halo_and_mirrors(spec: F1CarSpec):
    """Build FIA titanium Halo safety structure & twin-stay aero wing mirrors."""
    bm_halo = bmesh.new()
    # Curved horseshoe halo ring around cockpit opening
    n_arc = 24
    pts: List[Tuple[float, float, float]] = []
    for i in range(n_arc + 1):
        ang = -math.pi * 0.60 + (math.pi * 1.20) * (i / n_arc)
        px = 0.20 + 0.56 * math.cos(ang)
        py = 0.285 * math.sin(ang)
        pz = 0.665 + 0.042 * math.cos(ang)
        pts.append((px, py, pz))
    for i in range(len(pts) - 1):
        ensure_cylinder_between(bm_halo, pts[i], pts[i + 1], 0.024, 0.024, segments=10, flatten_z=0.82)
    # Central forward pylon
    ensure_cylinder_between(bm_halo, (0.76, 0.0, 0.707), (1.02, 0.0, 0.515), 0.022, 0.032, segments=10, flatten_z=0.55)
    # Rear tub mounting legs
    for side in (-1, 1):
        ensure_cylinder_between(bm_halo, (0.02, side * 0.265, 0.65), (-0.06, side * 0.25, 0.57), 0.022, 0.026, segments=10)

    # Aero wing mirrors with twin stays
    bm_mirrors = bmesh.new()
    for side in (-1, 1):
        my = side * 0.54
        mz = 0.575
        add_box(bm_mirrors, (0.58, my, mz), (0.14, 0.145, 0.048))
        ensure_cylinder_between(bm_mirrors, (0.58, side * 0.30, 0.55), (0.58, side * 0.48, mz - 0.01), 0.010, 0.009, segments=8, flatten_z=0.45)
        ensure_cylinder_between(bm_mirrors, (0.58, side * 0.48, 0.49), (0.58, side * 0.54, mz - 0.02), 0.010, 0.009, segments=8, flatten_z=0.45)

    return bm_halo, bm_mirrors


def build_f1_body(
    spec: F1CarSpec,
    mats: Dict[str, bpy.types.Material],
    parent: bpy.types.Object,
    col: bpy.types.Collection,
) -> bpy.types.Object:
    """Assemble the complete sculpted Body_Shell for one F1 2025 chassis."""
    half_wb = spec.wheelbase * 0.5
    x_nose_tip = half_wb + spec.front_overhang - 0.08
    x_cockpit = 0.78
    x_rear = -half_wb - 0.22

    parts: List[bpy.types.Object] = []

    bm_nose = _nose_profile(spec, x_nose_tip, x_cockpit + 0.08)
    parts.append(create_mesh_object(f"{spec.id}_Nose", bm_nose, mats["livery"], col=col, ensure_uv=False))

    bm_mono = _center_monocoque_and_engine_cover(spec, x_cockpit, x_rear)
    parts.append(create_mesh_object(f"{spec.id}_Monocoque", bm_mono, mats["livery"], col=col, ensure_uv=False))

    for side, tag in ((-1, "L"), (1, "R")):
        bm_sp, bm_in = _sidepod_half(spec, side)
        parts.append(create_mesh_object(f"{spec.id}_Sidepod_{tag}", bm_sp, mats["livery"], col=col, ensure_uv=False))
        parts.append(create_mesh_object(f"{spec.id}_Inlet_{tag}", bm_in, mats["carbon_matte"], col=col))

    # Apply normalized livery UVs to painted body parts before joining
    for p in parts:
        if "Inlet" not in p.name:
            generate_body_uv(p.data, length=spec.length, width=spec.width)

    # Halo & aero mirrors
    bm_halo, bm_mirrors = _halo_and_mirrors(spec)
    halo_obj = create_mesh_object(f"{spec.id}_Halo", bm_halo, mats["carbon"], col=col)
    mirror_obj = create_mesh_object(f"{spec.id}_Mirrors", bm_mirrors, mats["paint_secondary"], col=col)
    parts.extend([halo_obj, mirror_obj])

    # Rear crash impact structure & exhaust tailpipe shroud
    bm_crash = bmesh.new()
    add_box(bm_crash, (-half_wb - 0.44, 0.0, 0.28), (0.36, 0.14, 0.16))
    ensure_cylinder_between(bm_crash, (-half_wb - 0.18, 0.0, 0.37), (-half_wb - 0.56, 0.0, 0.38), 0.056, 0.052, segments=16)
    parts.append(create_mesh_object(f"{spec.id}_RearCrash", bm_crash, mats["exhaust"], col=col))

    # Pitot tube sensor boom ahead of cockpit
    bm_pitot = bmesh.new()
    ensure_cylinder_between(bm_pitot, (1.18, 0.0, 0.48), (1.18, 0.0, 0.62), 0.005, 0.004, segments=8)
    ensure_cylinder_between(bm_pitot, (1.18, 0.0, 0.62), (1.30, 0.0, 0.62), 0.004, 0.003, segments=8)
    parts.append(create_mesh_object(f"{spec.id}_Pitot", bm_pitot, mats["titanium"], col=col))

    body_shell = join_objects(parts, "Body_Shell", parent=parent, col=col)
    return body_shell
