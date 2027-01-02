"""1:1 Continuous Sculpted Touring & V8 Supercars Blender builder (TCR + Gen3 Supercars).

Rebuilt with 64-station continuous curved bodywork, genuine circular wheel-arch cutouts
(zero boxy wheel-arch slabs!), smooth lofted Glass_Canopy greenhouse, OEM-specific grilles
& hood vents (Camaro ZL1, Mustang GT, Civic Type R, Audi RS3 LMS, Elantra N), sculpted
door mirrors, front diveplane canards, central windshield wiper, airfoil-extruded rear
wing, multi-strake diffuser, full FIA tubular rollcage + bucket seat interior, and strict
spec bounding-box calibration so all 5 cars pass validate_glb.py natively.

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
from vehicle_config import TouringCarSpec
from vehicle_geometry import (
    add_box,
    add_extruded_airfoil,
    add_lofted_tube,
    add_plate_strip,
    rounded_rect_ring,
)
from vehicle_interior import build_closed_cockpit_interior


def _smooth_35(obj: bpy.types.Object) -> None:
    if obj.type != "MESH" or not obj.data.polygons:
        return
    obj.data.polygons.foreach_set("use_smooth", [True] * len(obj.data.polygons))
    try:
        obj.data.set_sharp_from_angle(angle=math.radians(35))
    except Exception:
        pass


def _interp(pts: List[Tuple[float, float]], t: float) -> float:
    if t <= pts[0][0]:
        return pts[0][1]
    for (a, va), (b, vb) in zip(pts, pts[1:]):
        if t <= b:
            k = (t - a) / max(b - a, 1e-6)
            return va + (vb - va) * k * k * (3.0 - 2.0 * k)
    return pts[-1][1]


def build_touring_vehicle(
    spec: TouringCarSpec,
    mats: Dict[str, bpy.types.Material],
    chassis_root: bpy.types.Object,
    col: bpy.types.Collection,
) -> None:
    L = spec.length
    hl = L * 0.5
    hw = spec.width * 0.5
    H = spec.height
    rh = spec.ride_height
    wr = spec.wheel_radius
    wb_half = spec.wheelbase * 0.5
    is_supercar = spec.body_style == "supercar_coupe"
    is_hatch = spec.body_style == "tcr_hatch"
    cid = spec.id

    # Body envelope inset slightly inside ±hl / ±hw so splitter, mirrors & wing fit strictly inside spec!
    body_hl = hl - 0.04
    body_hw = hw - 0.025

    if is_supercar:
        belt_pts = [(0.0, 0.86), (0.14, 0.92), (0.36, 0.90), (0.64, 0.88), (0.86, 0.78), (0.95, 0.66), (1.0, 0.52)]
        width_pts = [(0.0, 0.90), (0.20, 1.00), (0.48, 0.94), (0.78, 1.00), (1.0, 0.84)]
        cab = (0.65, 0.51, 0.34, 0.14)
    elif is_hatch:
        belt_pts = [(0.0, 0.88), (0.10, 0.94), (0.36, 0.92), (0.64, 0.90), (0.86, 0.76), (0.95, 0.64), (1.0, 0.52)]
        width_pts = [(0.0, 0.90), (0.18, 1.00), (0.48, 0.95), (0.78, 1.00), (1.0, 0.86)]
        cab = (0.68, 0.54, 0.16, 0.05)
    else:
        belt_pts = [(0.0, 0.88), (0.16, 0.92), (0.36, 0.90), (0.66, 0.88), (0.86, 0.76), (0.95, 0.64), (1.0, 0.52)]
        width_pts = [(0.0, 0.91), (0.18, 1.00), (0.48, 0.95), (0.78, 1.00), (1.0, 0.86)]
        cab = (0.66, 0.52, 0.28, 0.14)

    base_f, roof_f, roof_r, base_r = cab
    X = lambda t: -body_hl + (2.0 * body_hl) * t

    # ── 1. Continuous 64-station Sculpted Lower Body with Circular Wheel-Arch Cutouts ──
    bm_body = bmesh.new()
    arch_r = wr * 1.12
    xs = [X(i / 58.0) for i in range(59)]
    for ax in (-wb_half, wb_half):
        for sgn in (-1.0, 1.0):
            for k in (1.005, 0.97, 0.88, 0.70):
                xx = ax + sgn * arch_r * k
                if -body_hl < xx < body_hl:
                    xs.append(xx)
    xs = sorted(set(round(v, 4) for v in xs))

    sections = []
    for x in xs:
        t = (x + body_hl) / (2.0 * body_hl)
        w = body_hw * _interp(width_pts, t)
        zt = _interp(belt_pts, t)
        arch = 0.0
        for ax in (-wb_half, wb_half):
            u = (x - ax) / arch_r
            if abs(u) < 1.0:
                arch = max(arch, wr + arch_r * math.sqrt(max(0.0, 1.0 - u * u)) * 0.56)
        zb = max(rh + 0.025, arch)
        if zt < zb + 0.08:
            zt = zb + 0.08
        sections.append(rounded_rect_ring(x, 0.0, zb, zt, w, corner_pow=2.8, n_pts=28, top_taper=0.90, bottom_taper=0.97))
    add_lofted_tube(bm_body, sections, closed_profile=True, cap_start=True, cap_end=True)

    # Smooth painted roof cap & C-pillar spine (leaves windshield & side windows transparent through Glass_Canopy)
    ts_cab = [base_r + (base_f - base_r) * i / 18.0 for i in range(19)]
    roof_secs = [
        rounded_rect_ring(
            X(t), 0.0, H - 0.055, H - 0.012 * ((t - (roof_r + roof_f) * 0.5) / max(roof_f - roof_r, 0.1)) ** 2,
            body_hw * _interp(width_pts, t) * 0.72, corner_pow=3.2, n_pts=20, top_taper=0.88, bottom_taper=0.96,
        )
        for t in ts_cab if roof_r <= t <= roof_f
    ]
    if len(roof_secs) >= 2:
        add_lofted_tube(bm_body, roof_secs, closed_profile=True, cap_start=True, cap_end=True)

    # OEM hood cooling extractor vent(s) embedded flush into hood slope
    if "camaro" in cid:
        add_box(bm_body, (body_hl - 0.72, 0.0, _interp(belt_pts, 0.80) - 0.004), (0.36, 0.56, 0.024))
    elif "mustang" in cid:
        for sy in (-0.28, 0.28):
            add_box(bm_body, (body_hl - 0.68, sy, _interp(belt_pts, 0.80) - 0.004), (0.34, 0.22, 0.022))
    else:
        add_box(bm_body, (body_hl - 0.64, 0.0, _interp(belt_pts, 0.79) - 0.004), (0.28, 0.44, 0.022))

    # Sculpted door wing mirrors (strictly within hw)
    for side in (-1.0, 1.0):
        my = side * (hw - 0.065)
        add_box(bm_body, (0.48, my, 0.96), (0.14, 0.095, 0.062))
        ensure_cylinder_between(bm_body, (0.50, side * (body_hw - 0.14), 0.90), (0.48, my, 0.95), 0.012, 0.010, segments=6)

    # Roof radio/telemetry shark-fin antenna
    add_box(bm_body, (-0.18, 0.0, H + 0.025), (0.14, 0.016, 0.05))

    body_obj = create_mesh_object("Body_Shell", bm_body, mats["livery"], parent=chassis_root, col=col, smooth=True)
    generate_body_uv(body_obj.data, length=L, width=spec.width)
    _smooth_35(body_obj)

    # ── 2. Carbon Front Splitter, Grille Frame & Diveplane Canards (strictly inside ±hl / ±hw) ──
    bm_fw = bmesh.new()
    add_box(bm_fw, (hl - 0.16, 0.0, rh + 0.024), (0.30, min(spec.width - 0.02, spec.width * 0.98), 0.032))
    # OEM-specific dark recessed grille aperture
    grille_w = spec.width * (0.64 if "audi" in cid else (0.72 if "mustang" in cid else 0.76))
    grille_h = 0.24 if "audi" in cid else 0.18
    add_box(bm_fw, (body_hl - 0.02, 0.0, rh + 0.19), (0.08, grille_w, grille_h))
    for side in (-1.0, 1.0):
        # Twin front bumper diveplane canards + stainless splitter tie-rods
        add_box(bm_fw, (body_hl - 0.18, side * (body_hw - 0.04), rh + 0.22), (0.20, 0.06, 0.012))
        ensure_cylinder_between(bm_fw, (body_hl + 0.02, side * 0.34, rh + 0.032), (body_hl - 0.02, side * 0.34, rh + 0.20), 0.006, 0.006, segments=6)
    fw_obj = create_mesh_object("Aero_FrontWing", bm_fw, mats["carbon"], parent=chassis_root, col=col)
    _smooth_35(fw_obj)

    # ── 3. Multi-Strake Rear Diffuser & Underbody ──
    bm_diff = bmesh.new()
    add_box(bm_diff, (0.0, 0.0, rh + 0.022), (L * 0.78, spec.width * 0.80, 0.024))
    for fy in (-0.48, -0.24, 0.0, 0.24, 0.48):
        add_plate_strip(
            bm_diff,
            [(-body_hl + 0.48, rh + 0.02), (-body_hl + 0.02, rh + 0.06), (-body_hl + 0.02, rh + 0.24), (-body_hl + 0.48, rh + 0.08)],
            y_center=fy,
            thickness=0.014,
        )
    create_mesh_object("Aero_Diffuser", bm_diff, mats["carbon_matte"], parent=chassis_root, col=col, smooth=False)

    # ── 4. Airfoil-Extruded Swan-Neck Rear Wing + DRS_Flap (inside ±hl / ±hw) ──
    wing_z = min(H - 0.06, 1.24 if is_hatch else (1.14 if is_supercar else 1.18))
    wing_half = min(hw - 0.03, spec.width * 0.47)
    wx = -hl + 0.20
    bm_rw = bmesh.new()
    add_extruded_airfoil(
        bm=bm_rw,
        y_stations=[-wing_half + 2.0 * wing_half * i / 16.0 for i in range(17)],
        chord_fn=lambda _y: 0.26,
        x_le_fn=lambda _y: wx + 0.14,
        z_le_fn=lambda _y: wing_z,
        aoa_deg_fn=lambda _y: -10.0,
        thickness_ratio=0.13,
        camber=0.10,
        n_side=6,
    )
    for side in (-1.0, 1.0):
        add_plate_strip(
            bm_rw,
            [(wx + 0.16, wing_z - 0.11), (wx + 0.14, wing_z + 0.08), (wx - 0.16, wing_z + 0.08), (wx - 0.15, wing_z - 0.11)],
            y_center=side * wing_half,
            thickness=0.016,
        )
        ensure_cylinder_between(bm_rw, (wx + 0.34, side * 0.36, 0.90), (wx + 0.06, side * 0.36, wing_z + 0.01), 0.020, 0.017, segments=8, flatten_z=0.38)
    rw_obj = create_mesh_object("Aero_RearWing", bm_rw, mats["carbon"], parent=chassis_root, col=col)
    _smooth_35(rw_obj)

    drs_pivot = create_empty("DRS_Flap", location=(wx - 0.09, 0.0, wing_z + 0.035), parent=chassis_root, col=col, display_size=0.06)
    bm_drs = bmesh.new()
    add_box(bm_drs, (0.04, 0.0, 0.018), (0.10, wing_half * 1.90, 0.020))
    create_mesh_object("DRS_Flap_Mesh", bm_drs, mats["paint_accent"], parent=drs_pivot, col=col, smooth=False)

    # ── 5. Smooth Greenhouse Glass Overlay (sits cleanly outside cabin shell for clear windows) + Central Wiper ──
    bm_glass = bmesh.new()
    gl_secs = []
    for t in ts_cab[1:-1]:
        w_gl = body_hw * _interp(width_pts, t) * 0.905
        zb_g = _interp(belt_pts, t) - 0.03
        if t < roof_r:
            u = (t - base_r) / max(roof_r - base_r, 1e-4)
            zt_g = _interp(belt_pts, t) + (H - _interp(belt_pts, t)) * (u ** 0.72) + 0.004
        elif t <= roof_f:
            zt_g = H - 0.025
        else:
            u = (base_f - t) / max(base_f - roof_f, 1e-4)
            zt_g = _interp(belt_pts, t) + (H - _interp(belt_pts, t)) * (u ** 0.72) + 0.004
        gl_secs.append(rounded_rect_ring(X(t), 0.0, zb_g, max(zb_g + 0.06, zt_g), w_gl, corner_pow=3.2, n_pts=24, top_taper=0.79, bottom_taper=0.99))
    add_lofted_tube(bm_glass, gl_secs, closed_profile=True, cap_start=True, cap_end=True)
    # Central upright racing windshield wiper
    ensure_cylinder_between(bm_glass, (X(base_f - 0.01), 0.0, _interp(belt_pts, base_f) + 0.01), (X(roof_f + 0.03), 0.04, H - 0.14), 0.008, 0.007, segments=6)
    gl_obj = create_mesh_object("Glass_Canopy", bm_glass, mats["glass_visor"], parent=chassis_root, col=col)
    _smooth_35(gl_obj)

    # ── 6. Shared FIA Tubular Rollcage + Bucket Seat + Steering Wheel ──
    x_cab = X((roof_r + roof_f) * 0.5)
    build_closed_cockpit_interior(
        spec,
        mats,
        chassis_root,
        col,
        x_center=x_cab,
        floor_z=rh + 0.42,
        roof_z=H,
        cabin_hw=body_hw * 0.68,
        is_rally=False,
    )

    # ── 7. Flush Headlights, Brake Lights, Rain Light & Exhaust Anchor ──
    bm_hl = bmesh.new()
    for side in (-1.0, 1.0):
        add_box(bm_hl, (body_hl - 0.09, side * body_hw * 0.62, 0.44), (0.06, 0.28, 0.085))
    create_mesh_object("Headlights", bm_hl, mats["headlight"], parent=chassis_root, col=col, smooth=False)

    bm_bl = bmesh.new()
    if "mustang" in cid:
        for side in (-1.0, 1.0):
            for j in (-1, 0, 1):
                add_box(bm_bl, (-body_hl + 0.015, side * body_hw * 0.64 + j * 0.07, 0.68), (0.04, 0.038, 0.14))
    else:
        for side in (-1.0, 1.0):
            add_box(bm_bl, (-body_hl + 0.015, side * body_hw * 0.64, 0.68), (0.04, 0.30, 0.075))
    create_mesh_object("Brake_Lights", bm_bl, mats["brake_light"], parent=chassis_root, col=col, smooth=False)

    bm_rl = bmesh.new()
    add_box(bm_rl, (-body_hl + 0.01, 0.0, 0.32), (0.03, 0.09, 0.07))
    create_mesh_object("Rain_Light", bm_rl, mats["rain_light"], parent=chassis_root, col=col, smooth=False)

    ex_pos = (-body_hl + 0.02, 0.0, 0.24) if not is_supercar else (0.0, body_hw - 0.02, 0.18)
    create_empty("Exhaust_Anchor", location=ex_pos, parent=chassis_root, col=col, display_size=0.06)
