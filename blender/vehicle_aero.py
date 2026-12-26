"""Formula 1 2025 aerodynamic assemblies: Front Wing, Venturi Floor/Diffuser, Rear Wing & DRS Flap."""

from __future__ import annotations

import math
from typing import Dict, List, Tuple

import bmesh
import bpy

from vehicle_base import (
    create_empty,
    create_mesh_object,
    ensure_cylinder_between,
    join_objects,
)
from vehicle_config import F1CarSpec
from vehicle_geometry import (
    add_box,
    add_extruded_airfoil,
    add_plate_strip,
)


def build_front_wing(
    spec: F1CarSpec,
    mats: Dict[str, bpy.types.Material],
    parent: bpy.types.Object,
    col: bpy.types.Collection,
) -> bpy.types.Object:
    """Multi-element 2025 ground-effect front wing (2.00 m full width) with curved endplates."""
    half_wb = spec.wheelbase * 0.5
    x_fw = half_wb + spec.front_overhang - 0.02
    half_span = spec.width * 0.5 - (0.05 if spec.year >= 2026 else 0.048)  # 1.80 m for 2026, ~2.00 m for 2025
    y_stations = [(-half_span + (2.0 * half_span) * i / 28.0) for i in range(29)]

    parts: List[bpy.types.Object] = []
    # Mainplane + 3 upper swept flaps (4 elements total per spec)
    n_el = max(3, min(5, spec.front_wing_elements))
    for el in range(n_el):
        bm = bmesh.new()
        frac = el / max(1, n_el - 1)
        chord_base = 0.24 - 0.08 * frac
        x_offset = -el * 0.125
        z_offset = 0.095 + el * 0.048
        aoa_base = -(4.0 + el * 6.5)

        add_extruded_airfoil(
            bm=bm,
            y_stations=y_stations,
            chord_fn=lambda y, cb=chord_base: cb * (1.0 - 0.22 * (abs(y) / half_span) ** 1.8),
            x_le_fn=lambda y, xo=x_offset: x_fw + xo - 0.16 * (abs(y) / half_span) ** 1.6,
            z_le_fn=lambda y, zo=z_offset: zo + 0.045 * (abs(y) / half_span) ** 2.2,
            aoa_deg_fn=lambda y, ab=aoa_base: ab * (1.0 - 0.35 * (abs(y) / half_span)),
            thickness_ratio=0.14,
            camber=0.09 + 0.02 * el,
            n_side=9,
        )
        mat = mats["carbon"] if el % 2 == 0 else mats["paint_primary"]
        if el == n_el - 1:
            mat = mats["paint_accent"]
        parts.append(create_mesh_object(f"{spec.id}_FW_El{el}", bm, mat, col=col))

    # Sculpted curved left & right endplates + outwash diveplanes
    bm_ep = bmesh.new()
    ep_outline = [
        (x_fw + 0.05, 0.095),
        (x_fw - 0.02, 0.34),
        (x_fw - 0.36, 0.35),
        (x_fw - 0.56, 0.22),
        (x_fw - 0.54, 0.095),
    ]
    for side in (-1, 1):
        add_plate_strip(
            bm_ep,
            ep_outline,
            y_center=side * half_span,
            thickness=0.016,
            y_curve_fn=lambda x, z, s=side: s * 0.018 * max(0.0, (z - 0.14) / 0.22),
        )
        # Outwash diveplane canard on outer face
        add_box(bm_ep, (x_fw - 0.28, side * (half_span + 0.024), 0.21), (0.28, 0.032, 0.012))
        # Twin separator vanes
        for vy in (0.34, 0.62):
            add_box(bm_ep, (x_fw - 0.22, side * vy, 0.19), (0.22, 0.010, 0.085))
    parts.append(create_mesh_object(f"{spec.id}_FW_Endplates", bm_ep, mats["paint_secondary"], col=col))

    return join_objects(parts, "Aero_FrontWing", parent=parent, col=col)


def build_floor_and_diffuser(
    spec: F1CarSpec,
    mats: Dict[str, bpy.types.Material],
    parent: bpy.types.Object,
    col: bpy.types.Collection,
) -> bpy.types.Object:
    """Build Venturi ground-effect underbody floor, floor-edge wings, fences & rear diffuser."""
    half_wb = spec.wheelbase * 0.5
    parts: List[bpy.types.Object] = []

    # Main flat-edge sculpted floor deck (1.45 m narrower 2026 FIA floor vs 1.60 m 2025)
    is_2026 = spec.year >= 2026
    bm_floor = bmesh.new()
    floor_w = 1.45 if is_2026 else 1.60
    floor_len = 2.75 if is_2026 else 2.95
    x_center = -0.10
    add_box(bm_floor, (x_center, 0.0, 0.068), (floor_len, floor_w, 0.022))

    # Tapered forward Venturi bib / T-tray splitter
    add_box(bm_floor, (1.32 if is_2026 else 1.42, 0.0, 0.068), (0.40 if is_2026 else 0.42, 0.42 if is_2026 else 0.44, 0.018))
    # Central titanium skid plank (subtle lower wear block)
    add_box(bm_floor, (-0.12, 0.0, 0.052), (2.20 if is_2026 else 2.40, 0.30, 0.010))

    # Raised curved floor-edge blades & Venturi tunnel intake fences
    edge_y = floor_w * 0.5 + 0.015
    for side in (-1, 1):
        # Floor edge aero wing strip
        add_box(bm_floor, (-0.18, side * edge_y, 0.082), (1.80 if is_2026 else 1.95, 0.065, 0.014))
        # Forward Venturi fences (3 per side)
        for fi, fy in enumerate((0.34, 0.50, 0.66) if is_2026 else (0.36, 0.54, 0.72)):
            fence_out = [
                ((1.06 if is_2026 else 1.16) - fi * 0.05, 0.072),
                (1.12 - fi * 0.05, 0.27 - fi * 0.02),
                (0.70 - fi * 0.04, 0.24 - fi * 0.02),
                (0.68 - fi * 0.04, 0.072),
            ]
            add_plate_strip(bm_floor, fence_out, y_center=side * fy, thickness=0.012)

    parts.append(create_mesh_object(f"{spec.id}_VenturiFloor", bm_floor, mats["carbon_matte"], col=col))

    # Rear diffuser ramp + vertical vortex strakes
    bm_diff = bmesh.new()
    x_diff_start = -1.30
    x_diff_end = -half_wb - 0.36
    # Angled central diffuser roof ramp (negative aoa lifts rearward trailing edge UP!)
    y_stations = [-0.52 + 1.04 * i / 12.0 for i in range(13)]
    add_extruded_airfoil(
        bm=bm_diff,
        y_stations=y_stations,
        chord_fn=lambda _y: abs(x_diff_end - x_diff_start),
        x_le_fn=lambda _y: x_diff_start,
        z_le_fn=lambda _y: 0.082,
        aoa_deg_fn=lambda _y: -15.0,
        thickness_ratio=0.04,
        camber=0.02,
        n_side=5,
    )
    # 7 vertical diffuser strake fins
    for sy in (-0.48, -0.32, -0.16, 0.0, 0.16, 0.32, 0.48):
        strake_out = [
            (x_diff_start, 0.068),
            (x_diff_end, 0.090),
            (x_diff_end, 0.285),
            (x_diff_start, 0.145),
        ]
        add_plate_strip(bm_diff, strake_out, y_center=sy, thickness=0.012)

    parts.append(create_mesh_object(f"{spec.id}_DiffuserFins", bm_diff, mats["carbon"], col=col))
    return join_objects(parts, "Aero_Diffuser", parent=parent, col=col)


def build_rear_wing_and_drs(
    spec: F1CarSpec,
    mats: Dict[str, bpy.types.Material],
    parent: bpy.types.Object,
    col: bpy.types.Collection,
) -> Tuple[bpy.types.Object, bpy.types.Object]:
    """Build Rear Wing assembly (beam wing, endplates, pylons, mainplane) + hinged DRS_Flap."""
    half_wb = spec.wheelbase * 0.5
    x_rw = -half_wb - 0.56
    half_span = 0.505  # FIA ~1.01 m rear wing width
    y_stations = [-half_span + (2.0 * half_span) * i / 24.0 for i in range(25)]

    parts: List[bpy.types.Object] = []

    # Mainplane lower curved element
    bm_mp = bmesh.new()
    spoon_drop = 0.045 if spec.rear_wing_style == "curved_spoon" else 0.012
    aoa_mp = -18.0 if spec.rear_wing_style == "high_downforce" else -12.0
    add_extruded_airfoil(
        bm=bm_mp,
        y_stations=y_stations,
        chord_fn=lambda y: 0.26 - 0.03 * (abs(y) / half_span) ** 2,
        x_le_fn=lambda y: x_rw + 0.14,
        z_le_fn=lambda y: 0.72 + spoon_drop * (abs(y) / half_span) ** 2,
        aoa_deg_fn=lambda _y: aoa_mp,
        thickness_ratio=0.14,
        camber=0.13,
        n_side=9,
    )
    parts.append(create_mesh_object(f"{spec.id}_RW_Mainplane", bm_mp, mats["carbon"], col=col))

    # Lower twin-element beam wing (omitted under 2026 FIA regulations)
    if spec.beam_wing_elements > 0:
        bm_bw = bmesh.new()
        for b_idx in range(spec.beam_wing_elements):
            add_extruded_airfoil(
                bm=bm_bw,
                y_stations=[-0.42 + 0.84 * i / 12.0 for i in range(13)],
                chord_fn=lambda _y, bi=b_idx: 0.16 - bi * 0.03,
                x_le_fn=lambda _y, bi=b_idx: x_rw + 0.24 - bi * 0.13,
                z_le_fn=lambda _y, bi=b_idx: 0.36 + bi * 0.09,
                aoa_deg_fn=lambda _y, bi=b_idx: -(10.0 + bi * 6.0),
                thickness_ratio=0.13,
                camber=0.10,
                n_side=5,
            )
        parts.append(create_mesh_object(f"{spec.id}_RW_BeamWing", bm_bw, mats["carbon_matte"], col=col))

    # Sculpted curved rear wing endplates
    bm_ep = bmesh.new()
    ep_out = [
        (x_rw + 0.22, 0.33),
        (x_rw + 0.18, 0.94),
        (x_rw - 0.19, 0.96),
        (x_rw - 0.21, 0.62),
        (x_rw - 0.12, 0.33),
    ]
    for side in (-1, 1):
        add_plate_strip(bm_ep, ep_out, y_center=side * half_span, thickness=0.018)
    parts.append(create_mesh_object(f"{spec.id}_RW_Endplates", bm_ep, mats["paint_primary"], col=col))

    # Swan-neck mounting pylon(s)
    bm_py = bmesh.new()
    if spec.rear_wing_style == "swan_twin":
        for side in (-1, 1):
            ensure_cylinder_between(bm_py, (-half_wb - 0.36, side * 0.065, 0.36), (x_rw + 0.08, side * 0.065, 0.78), 0.016, 0.014, segments=8, flatten_z=0.35)
    else:
        ensure_cylinder_between(bm_py, (-half_wb - 0.36, 0.0, 0.36), (x_rw + 0.08, 0.0, 0.78), 0.020, 0.016, segments=8, flatten_z=0.30)
    # DRS actuator pod housing
    add_box(bm_py, (x_rw - 0.04, 0.0, 0.855), (0.16, 0.042, 0.052))
    parts.append(create_mesh_object(f"{spec.id}_RW_Pylons", bm_py, mats["carbon"], col=col))

    rear_wing = join_objects(parts, "Aero_RearWing", parent=parent, col=col)

    # Hinged DRS_Flap pivoted cleanly on its upper-rear hinge axis so rotating around local Y (glTF Z) opens smoothly!
    hinge_pos = (x_rw - 0.14, 0.0, 0.905)
    drs_pivot = create_empty("DRS_Flap", location=hinge_pos, parent=parent, col=col, display_size=0.08)

    bm_drs = bmesh.new()
    add_extruded_airfoil(
        bm=bm_drs,
        y_stations=[(-half_span + 0.02) + (2.0 * (half_span - 0.02)) * i / 14.0 for i in range(15)],
        chord_fn=lambda _y: 0.19,
        x_le_fn=lambda _y: 0.17,   # relative to hinge pivot
        z_le_fn=lambda _y: -0.085,
        aoa_deg_fn=lambda _y: -26.0,
        thickness_ratio=0.12,
        camber=0.09,
        n_side=6,
    )
    create_mesh_object(f"DRS_Flap_Mesh", bm_drs, mats["drs_flap"], parent=drs_pivot, col=col)

    return rear_wing, drs_pivot
