"""Distinct 2025 Ground-Effect vs 2026 Nimble Active-Aero assemblies + modular damage nodes.

2025 Spec (`year < 2026`):
- Full-width 4-element swept front wing (`~1.96 m` span) + over-wheel eyebrow winglets
- Deep Venturi ground-effect floor (`1.60 m` wide) + 3 fences per side + floor-edge wings
- 2-element rear wing (mainplane + hinged `DRS_Flap`) + twin lower beam wing

2026 Spec (`year >= 2026`):
- 100 mm narrower 2-element active front wing (`~1.80 m` span) with movable `Active_FrontFlap_L/R`
- NO over-wheel winglets; inward-swept `WakeBoard_L/R` behind the front wheels
- Partially flat narrower floor (`1.44 m` wide) + smaller diffuser
- 3-element active aero rear wing (mainplane + dual-element `DRS_Flap` X/Z mode), NO beam wing

Modular breakable front & rear wing children:
- `front_wing_main`, `front_wing_flap_L/R`, `front_wing_endplate_L/R`, `front_wing_fracture_L/R`
- `rear_wing_assembly`, `rear_wing_endplate_L/R`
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
)
from vehicle_config import F1CarSpec
from vehicle_geometry import (
    add_box,
    add_extruded_airfoil,
    add_plate_strip,
)


def _smooth_35(obj: bpy.types.Object) -> None:
    if obj.type != "MESH" or not obj.data.polygons:
        return
    obj.data.polygons.foreach_set("use_smooth", [True] * len(obj.data.polygons))
    try:
        obj.data.set_sharp_from_angle(angle=math.radians(35))
    except Exception:
        pass


def build_front_wing(
    spec: F1CarSpec,
    mats: Dict[str, bpy.types.Material],
    parent: bpy.types.Object,
    col: bpy.types.Collection,
) -> bpy.types.Object:
    """Modular front wing group with distinct 2025 (4-el) vs 2026 (2-el active) aero."""
    is_2026 = spec.year >= 2026
    half_wb = spec.wheelbase * 0.5
    x_fw = half_wb + spec.front_overhang - 0.02
    # 2025 ~1.96 m full width vs 2026 1.80 m (-160 mm total, visibly narrower!)
    half_span = 0.90 if is_2026 else 0.98

    fw_root = create_empty("Aero_FrontWing", location=(0.0, 0.0, 0.0), parent=parent, col=col, display_size=0.10)

    # 1. Mainplane + central nose pylons + slot-gap separator brackets (`front_wing_main`)
    bm_main = bmesh.new()
    y_full = [(-half_span + (2.0 * half_span) * i / 28.0) for i in range(29)]
    add_extruded_airfoil(
        bm=bm_main,
        y_stations=y_full,
        chord_fn=lambda y: (0.23 if is_2026 else 0.25) * (1.0 - 0.20 * (abs(y) / half_span) ** 1.8),
        x_le_fn=lambda y: x_fw - (0.15 if is_2026 else 0.19) * (abs(y) / half_span) ** (1.6 if is_2026 else 1.65),
        z_le_fn=lambda y: (
            0.095
            - ((0.014 if is_2026 else 0.018) * (1.0 - (abs(y) / half_span) ** 2))
            + 0.042 * (abs(y) / half_span) ** 2.2
        ),
        aoa_deg_fn=lambda y: -4.5 * (1.0 - 0.30 * (abs(y) / half_span)),
        thickness_ratio=0.13,
        camber=0.09,
        n_side=9,
    )
    # Central nose mounting pylons anchored solidly under nosecone (zero top poke-through)
    for side in (-1, 1):
        add_box(bm_main, (x_fw - 0.18, side * 0.075, 0.132), (0.24, 0.018, 0.072))
        # 3 inter-element slot-gap separator brackets per side
        for sy in (0.28, 0.52, 0.74):
            y_pos = side * sy * (half_span / 0.90)
            if is_2026:
                add_box(bm_main, (x_fw - 0.22, y_pos, 0.145), (0.085, 0.008, 0.072))
            else:
                # 2025 horseshoe/chord-spanning slot-gap separator clips bridging all 4 elements
                sweep_dx = -0.19 * (abs(y_pos) / half_span) ** 1.65
                add_box(bm_main, (x_fw - 0.20 + sweep_dx, y_pos, 0.148), (0.115, 0.010, 0.074))
                add_box(bm_main, (x_fw - 0.34 + sweep_dx, y_pos, 0.188), (0.115, 0.010, 0.076))
                ensure_cylinder_between(
                    bm_main,
                    (x_fw - 0.14 + sweep_dx, y_pos, 0.138),
                    (x_fw - 0.40 + sweep_dx, y_pos, 0.220),
                    0.011,
                    0.010,
                    segments=6,
                    flatten_z=0.55,
                )
    fw_main = create_mesh_object("front_wing_main", bm_main, mats["carbon"], parent=fw_root, col=col)
    _smooth_35(fw_main)

    # 2. Left & Right upper swept flap stacks (`front_wing_flap_L`, `front_wing_flap_R`)
    #    On 2026, only 1 upper movable active flap (2-element total); on 2025, 3 upper swept flaps (4-element total).
    n_upper = 1 if is_2026 else 3
    for side, tag in ((-1, "L"), (1, "R")):
        flap_parent = fw_root
        if is_2026:
            # Movable active aero flap hinge pivot (X-Mode / Z-Mode)
            flap_parent = create_empty(
                f"Active_FrontFlap_{tag}",
                location=(x_fw - 0.18, side * 0.48, 0.155),
                parent=fw_root,
                col=col,
                display_size=0.05,
            )
            px, py, pz = x_fw - 0.18, side * 0.48, 0.155
        else:
            px, py, pz = 0.0, 0.0, 0.0

        bm_flap = bmesh.new()
        y_vals = [0.06 + (half_span - 0.08) * i / 12.0 for i in range(13)]
        y_half = sorted([side * y for y in y_vals])
        for el in range(1, n_upper + 1):
            frac = el / max(1, n_upper)
            chord_base = (0.18 if is_2026 else 0.21 - 0.06 * frac)
            x_offset = -el * (0.145 if is_2026 else 0.115)
            z_offset = 0.098 + el * (0.052 if is_2026 else 0.044)
            aoa_base = -(8.0 + el * 6.0)
            add_extruded_airfoil(
                bm=bm_flap,
                y_stations=[y - py for y in y_half],
                chord_fn=lambda yl, cb=chord_base, p_y=py: cb * (1.0 - 0.24 * (abs(yl + p_y) / half_span) ** 1.7),
                x_le_fn=lambda yl, xo=x_offset, p_x=px, p_y=py: (
                    x_fw
                    + xo
                    - (0.15 if is_2026 else 0.19) * (abs(yl + p_y) / half_span) ** (1.6 if is_2026 else 1.65)
                ) - p_x,
                z_le_fn=lambda yl, zo=z_offset, p_z=pz, p_y=py: (zo + 0.040 * (abs(yl + p_y) / half_span) ** 2.2) - p_z,
                aoa_deg_fn=lambda yl, ab=aoa_base, p_y=py: ab * (1.0 - 0.32 * (abs(yl + p_y) / half_span)),
                thickness_ratio=0.13,
                camber=0.09 + 0.018 * el,
                n_side=8,
            )
        flap_mat = mats["paint_accent"] if is_2026 else mats["paint_primary"]
        flap_obj = create_mesh_object(f"front_wing_flap_{tag}", bm_flap, flap_mat, parent=flap_parent, col=col)
        _smooth_35(flap_obj)

    # 3. Sculpted curved endplates + outwash diveplanes (`front_wing_endplate_L/R`)
    if is_2026:
        ep_outline = [
            (x_fw + 0.04, 0.095),
            (x_fw - 0.02, 0.32),
            (x_fw - 0.34, 0.33),
            (x_fw - 0.52, 0.21),
            (x_fw - 0.50, 0.095),
        ]
    else:
        # 2025 swept crescent endplate curving smoothly up from mainplane tip
        ep_outline = [
            (x_fw + 0.02, 0.095),
            (x_fw - 0.10, 0.24),
            (x_fw - 0.22, 0.365),
            (x_fw - 0.44, 0.355),
            (x_fw - 0.54, 0.19),
            (x_fw - 0.50, 0.095),
        ]
    for side, tag in ((-1, "L"), (1, "R")):
        bm_ep = bmesh.new()
        add_plate_strip(
            bm_ep,
            ep_outline,
            y_center=side * half_span,
            thickness=0.016,
            y_curve_fn=lambda x, z, s=side: s * (0.018 if is_2026 else 0.022) * max(0.0, (z - 0.14) / 0.22),
        )
        # Outwash diveplane canard + curved bottom footplate lip (kept inside half_span + 0.025)
        if is_2026:
            add_box(bm_ep, (x_fw - 0.26, side * (half_span + 0.022), 0.205), (0.26, 0.030, 0.012))
        else:
            # Angled S-curved 2025 outer diveplane flick (stays within |y| <= 1.018 m)
            ensure_cylinder_between(
                bm_ep,
                (x_fw - 0.14, side * (half_span + 0.012), 0.172),
                (x_fw - 0.42, side * (half_span + 0.020), 0.232),
                0.016,
                0.014,
                segments=8,
                flatten_z=0.32,
            )
        add_box(bm_ep, (x_fw - 0.24, side * (half_span + 0.016), 0.102), (0.48, 0.034, 0.014))
        ep_obj = create_mesh_object(f"front_wing_endplate_{tag}", bm_ep, mats["paint_secondary"], parent=fw_root, col=col)
        _smooth_35(ep_obj)

        # Jagged exposed-carbon fracture stubs attached directly to nose mounting pylons (zero floating pieces)
        bm_frac = bmesh.new()
        add_box(bm_frac, (x_fw - 0.14, side * 0.08, 0.145), (0.24, 0.028, 0.075))
        add_box(bm_frac, (x_fw - 0.16, side * 0.19, 0.115), (0.20, 0.18, 0.018))
        add_box(bm_frac, (x_fw - 0.24, side * 0.30, 0.125), (0.14, 0.10, 0.016))
        frac_obj = create_mesh_object(f"front_wing_fracture_{tag}", bm_frac, mats["damage_carbon"], parent=fw_root, col=col)
        frac_obj.hide_render = True

    # 4. 2026-only multi-slat inwash front wheel-wake control boards (`WakeBoard_L/R`)
    if is_2026:
        for side, tag in ((-1, "L"), (1, "R")):
            bm_wb = bmesh.new()
            wb_out = [
                (half_wb - 0.36, 0.10),
                (half_wb - 0.42, 0.46),
                (half_wb - 0.72, 0.44),
                (half_wb - 0.76, 0.10),
            ]
            add_plate_strip(
                bm_wb,
                wb_out,
                y_center=side * 0.65,
                thickness=0.014,
                y_curve_fn=lambda x, _z, s=side: -s * 0.12 * max(0.0, (half_wb - 0.36 - x) / 0.40),
            )
            # 4 stacked horizontal aerodynamic louvre slats curving inward to floor leading edge
            for si in range(4):
                sz = 0.15 + si * 0.068
                ensure_cylinder_between(
                    bm_wb,
                    (half_wb - 0.44, side * 0.64, sz),
                    (half_wb - 0.80, side * 0.44, sz + 0.018),
                    0.024,
                    0.020,
                    segments=6,
                    flatten_z=0.22,
                )
            # Diagonal structural mounting strut anchoring into chassis flank
            ensure_cylinder_between(
                bm_wb,
                (half_wb - 0.56, side * 0.57, 0.34),
                (half_wb - 0.66, side * 0.25, 0.26),
                0.012,
                0.012,
                segments=6,
            )
            wb_obj = create_mesh_object(f"WakeBoard_{tag}", bm_wb, mats["carbon"], parent=parent, col=col)
            _smooth_35(wb_obj)

    return fw_root


def build_floor_and_diffuser(
    spec: F1CarSpec,
    mats: Dict[str, bpy.types.Material],
    parent: bpy.types.Object,
    col: bpy.types.Collection,
) -> bpy.types.Object:
    """2025 deep Venturi floor (1.60 m) vs 2026 partially flat narrower floor (1.44 m)."""
    is_2026 = spec.year >= 2026
    half_wb = spec.wheelbase * 0.5
    diff_root = create_empty("Aero_Diffuser", location=(0.0, 0.0, 0.0), parent=parent, col=col, display_size=0.08)

    bm_floor = bmesh.new()
    floor_w = 1.44 if is_2026 else 1.60
    floor_len = 2.70 if is_2026 else 2.98
    add_box(bm_floor, (-0.10, 0.0, 0.068), (floor_len, floor_w, 0.022))
    # Forward T-tray splitter & central titanium skid plank
    add_box(bm_floor, (1.28 if is_2026 else 1.42, 0.0, 0.068), (0.38 if is_2026 else 0.44, 0.42, 0.018))
    add_box(bm_floor, (-0.12, 0.0, 0.052), (2.15 if is_2026 else 2.40, 0.30, 0.010))

    edge_y = floor_w * 0.5 + 0.014
    for side in (-1, 1):
        # 2025 has sculpted floor-edge wings; 2026 has scroll wing + slotted tyre-squirt gills
        if is_2026:
            add_box(bm_floor, (-0.18, side * edge_y, 0.076), (1.72, 0.042, 0.012))
            # Longitudinal floor-edge scroll wing ahead of rear tyres
            add_box(bm_floor, (-0.62, side * (edge_y + 0.012), 0.092), (0.68, 0.036, 0.018))
            # 4 angled carbon tyre-squirt gill strake bars (matches ref_2026_top.png)
            for gi in range(4):
                gx = -0.78 - gi * 0.095
                ensure_cylinder_between(
                    bm_floor,
                    (gx, side * (edge_y - 0.08), 0.080),
                    (gx - 0.05, side * (edge_y + 0.025), 0.084),
                    0.012,
                    0.010,
                    segments=6,
                    flatten_z=0.35,
                )
            fence_ys = (0.34, 0.54)
        else:
            # 2025 sculpted floor-edge wing + upward-curled mid-floor scroll lip + 4 tyre-squirt gills
            add_box(bm_floor, (-0.18, side * edge_y, 0.084), (2.02, 0.075, 0.015))
            scroll_out = [
                (0.46, 0.082),
                (0.32, 0.138),
                (-0.08, 0.122),
                (-0.56, 0.102),
                (-0.72, 0.095),
                (-0.72, 0.078),
                (0.46, 0.078),
            ]
            add_plate_strip(
                bm_floor,
                scroll_out,
                y_center=side * (edge_y + 0.010),
                thickness=0.016,
                y_curve_fn=lambda _x, z, s=side: s * 0.020 * max(0.0, (z - 0.08) / 0.06),
            )
            for gi in range(4):
                gx = -0.74 - gi * 0.10
                ensure_cylinder_between(
                    bm_floor,
                    (gx, side * (edge_y - 0.09), 0.082),
                    (gx - 0.05, side * (edge_y + 0.028), 0.086),
                    0.012,
                    0.010,
                    segments=6,
                    flatten_z=0.35,
                )
            # Tall outward-flared 2025 outer Venturi tunnel entrance scythe fence
            scythe_out = [
                (1.24, 0.072),
                (1.16, 0.325),
                (0.84, 0.285),
                (0.58, 0.115),
                (0.56, 0.072),
            ]
            add_plate_strip(
                bm_floor,
                scythe_out,
                y_center=side * 0.74,
                thickness=0.014,
                y_curve_fn=lambda x, z, s=side: s * (
                    0.065 * max(0.0, (z - 0.07) / 0.25)
                    + 0.035 * max(0.0, (1.20 - x) / 0.65)
                ),
            )
            fence_ys = (0.36, 0.54, 0.72)
        for fi, fy in enumerate(fence_ys):
            fence_out = [
                ((1.02 if is_2026 else 1.18) - fi * 0.05, 0.072),
                ((1.06 if is_2026 else 1.14) - fi * 0.05, (0.21 if is_2026 else 0.28) - fi * 0.02),
                (0.68 - fi * 0.04, (0.18 if is_2026 else 0.24) - fi * 0.02),
                (0.66 - fi * 0.04, 0.072),
            ]
            add_plate_strip(bm_floor, fence_out, y_center=side * fy, thickness=0.012)
    create_mesh_object(f"{spec.id}_VenturiFloor", bm_floor, mats["carbon_matte"], parent=diff_root, col=col)

    # Rear diffuser ramp (smaller on 2026)
    bm_diff = bmesh.new()
    x_diff_start = -1.26 if is_2026 else -1.32
    x_diff_end = -half_wb - (0.32 if is_2026 else 0.38)
    dw = 0.44 if is_2026 else 0.54
    y_stations = [-dw + (2.0 * dw) * i / 12.0 for i in range(13)]
    add_extruded_airfoil(
        bm=bm_diff,
        y_stations=y_stations,
        chord_fn=lambda _y: abs(x_diff_end - x_diff_start),
        x_le_fn=lambda _y: x_diff_start,
        z_le_fn=lambda _y: 0.082,
        aoa_deg_fn=lambda _y: -12.0 if is_2026 else -16.0,
        thickness_ratio=0.04,
        camber=0.02,
        n_side=5,
    )
    strakes = (-0.36, -0.18, 0.0, 0.18, 0.36) if is_2026 else (-0.48, -0.32, -0.16, 0.0, 0.16, 0.32, 0.48)
    for sy in strakes:
        strake_out = [
            (x_diff_start, 0.068),
            (x_diff_end, 0.088),
            (x_diff_end, 0.245 if is_2026 else 0.295),
            (x_diff_start, 0.145),
        ]
        add_plate_strip(bm_diff, strake_out, y_center=sy, thickness=0.012)
    diff_obj = create_mesh_object(f"{spec.id}_DiffuserFins", bm_diff, mats["carbon"], parent=diff_root, col=col)
    _smooth_35(diff_obj)
    return diff_root


def build_rear_wing_and_drs(
    spec: F1CarSpec,
    mats: Dict[str, bpy.types.Material],
    parent: bpy.types.Object,
    col: bpy.types.Collection,
) -> Tuple[bpy.types.Object, bpy.types.Object]:
    """2025: 2-el RW + beam wing + DRS. 2026: 3-el active RW (X/Z mode), NO beam wing."""
    is_2026 = spec.year >= 2026
    half_wb = spec.wheelbase * 0.5
    x_rw = -half_wb - 0.56
    half_span = 0.485 if is_2026 else 0.51
    mp_span = half_span - 0.014  # inset mainplane end-cap cleanly inside endplate inner face
    y_stations = [-mp_span + (2.0 * mp_span) * i / 24.0 for i in range(25)]

    rw_root = create_empty("Aero_RearWing", location=(0.0, 0.0, 0.0), parent=parent, col=col, display_size=0.08)

    # 1. Rear wing assembly (mainplane + pylons + actuator + 2025 twin beam wing)
    bm_asm = bmesh.new()
    if is_2026:
        spoon_drop = 0.045 if spec.rear_wing_style == "curved_spoon" else 0.012
    else:
        spoon_drop = 0.052 if spec.rear_wing_style == "curved_spoon" else 0.036
    aoa_mp = -18.0 if spec.rear_wing_style == "high_downforce" else -12.0
    add_extruded_airfoil(
        bm=bm_asm,
        y_stations=y_stations,
        chord_fn=lambda y: 0.25 - 0.03 * (abs(y) / half_span) ** 2,
        x_le_fn=lambda y: x_rw + 0.14,
        z_le_fn=lambda y: (0.74 if is_2026 else 0.71) + spoon_drop * (abs(y) / half_span) ** 2,
        aoa_deg_fn=lambda _y: aoa_mp,
        thickness_ratio=0.14,
        camber=0.12,
        n_side=9,
    )

    # Lower twin beam wing ONLY on 2025 Ground-Effect spec (removed on 2026!)
    if not is_2026 and spec.beam_wing_elements > 0:
        for b_idx in range(spec.beam_wing_elements):
            add_extruded_airfoil(
                bm=bm_asm,
                y_stations=[-0.42 + 0.84 * i / 12.0 for i in range(13)],
                chord_fn=lambda _y, bi=b_idx: 0.16 - bi * 0.03,
                x_le_fn=lambda _y, bi=b_idx: x_rw + 0.24 - bi * 0.13,
                z_le_fn=lambda _y, bi=b_idx: 0.36 + bi * 0.09,
                aoa_deg_fn=lambda _y, bi=b_idx: -(10.0 + bi * 6.0),
                thickness_ratio=0.13,
                camber=0.10,
                n_side=5,
            )

    # Over-arching curved swan-neck mounting pylon(s) + teardrop DRS/Active-Aero actuator pod
    def _add_swan_pylon(py_y: float) -> None:
        p0, p1, p2, p3 = (
            (-half_wb - 0.30, 0.30),
            (x_rw + 0.24, 0.80),
            (x_rw + 0.16, 0.96),
            (x_rw + 0.06, 0.79),
        )
        pts = []
        for k_i in range(9):
            t_b = k_i / 8.0
            mt = 1.0 - t_b
            px = mt**3 * p0[0] + 3 * mt**2 * t_b * p1[0] + 3 * mt * t_b**2 * p2[0] + t_b**3 * p3[0]
            pz = mt**3 * p0[1] + 3 * mt**2 * t_b * p1[1] + 3 * mt * t_b**2 * p2[1] + t_b**3 * p3[1]
            pts.append((px, py_y, pz))
        for a, b in zip(pts, pts[1:]):
            ensure_cylinder_between(bm_asm, a, b, 0.022, 0.018, segments=8, flatten_z=0.36)

    if spec.rear_wing_style == "swan_twin" or is_2026:
        for side in (-1, 1):
            _add_swan_pylon(side * 0.072)
    else:
        _add_swan_pylon(0.0)
    # Streamlined teardrop DRS/Active-Aero actuator pod on centerline
    add_box(bm_asm, (x_rw - 0.03, 0.0, 0.865), (0.18, 0.044, 0.048))
    add_box(bm_asm, (x_rw + 0.08, 0.0, 0.865), (0.07, 0.032, 0.034))
    asm_obj = create_mesh_object("rear_wing_assembly", bm_asm, mats["carbon"], parent=rw_root, col=col)
    _smooth_35(asm_obj)

    # 2. Detachable left & right rear wing endplates (inward-pinched lower waist)
    if is_2026:
        ep_out = [
            (x_rw + 0.22, 0.62),
            (x_rw + 0.18, 0.96),
            (x_rw - 0.20, 0.98),
            (x_rw - 0.21, 0.62),
            (x_rw - 0.12, 0.62),
        ]
    else:
        ep_out = [
            (x_rw + 0.22, 0.35),
            (x_rw + 0.18, 0.945),
            (x_rw - 0.20, 0.965),
            (x_rw - 0.21, 0.68),
            (x_rw - 0.06, 0.56),
            (x_rw - 0.04, 0.35),
        ]
    for side, tag in ((-1, "L"), (1, "R")):
        bm_ep = bmesh.new()
        add_plate_strip(
            bm_ep,
            ep_out,
            y_center=side * half_span,
            thickness=0.018,
            y_curve_fn=(
                (lambda _x, z, s=side: -s * 0.038 * max(0.0, (0.72 - z) / 0.12))
                if is_2026
                else (lambda _x, z, s=side: -s * 0.078 * max(0.0, (0.70 - z) / 0.37))
            ),
        )
        ep_obj = create_mesh_object(f"rear_wing_endplate_{tag}", bm_ep, mats["paint_primary"], parent=rw_root, col=col)
        _smooth_35(ep_obj)

    # 3. Hinged upper flap (`DRS_Flap`) — 2025 single spoon DRS flap vs 2026 dual-element Active Aero upper wing
    hinge_pos = (x_rw - 0.14, 0.0, 0.905)
    drs_pivot = create_empty("DRS_Flap", location=hinge_pos, parent=parent, col=col, display_size=0.08)
    bm_drs = bmesh.new()
    if is_2026:
        # 2 elements carried on the active upper pivot (total 3 elements with mainplane!)
        for idx in range(2):
            add_extruded_airfoil(
                bm=bm_drs,
                y_stations=[(-half_span + 0.02) + (2.0 * (half_span - 0.02)) * i / 14.0 for i in range(15)],
                chord_fn=lambda _y, k=idx: 0.14 - k * 0.025,
                x_le_fn=lambda _y, k=idx: 0.18 - k * 0.11,
                z_le_fn=lambda _y, k=idx: -0.09 + k * 0.068,
                aoa_deg_fn=lambda _y, k=idx: -(18.0 + k * 10.0),
                thickness_ratio=0.11,
                camber=0.085,
                n_side=6,
            )
    else:
        add_extruded_airfoil(
            bm=bm_drs,
            y_stations=[(-half_span + 0.02) + (2.0 * (half_span - 0.02)) * i / 14.0 for i in range(15)],
            chord_fn=lambda y: 0.195 * (1.0 - 0.22 * (abs(y) / half_span) ** 4),
            x_le_fn=lambda _y: 0.17,
            z_le_fn=lambda y: -0.092 + (spoon_drop * 0.82) * (abs(y) / half_span) ** 2,
            aoa_deg_fn=lambda _y: -26.0,
            thickness_ratio=0.12,
            camber=0.09,
            n_side=6,
        )
    drs_mesh = create_mesh_object("DRS_Flap_Mesh", bm_drs, mats["drs_flap"], parent=drs_pivot, col=col)
    _smooth_35(drs_mesh)
    return rw_root, drs_pivot
