"""1:1 Formula 1 bodywork builder (2025 Ground-Effect vs 2026 Nimble Active-Aero).

Rebuilt sculpted geometry:
- Wide, low-slung flat-sculpted nosecone tapering into front wing mainplane (zero round tube),
  with driver-cooling nose tip inlet and survival-cell bulkhead + pitot tube.
- Sculpted downwash sidepods (tighter on 2026), recessed sharp cooling inlets, deep lower
  undercuts, upper cooling louvres, and tight coke-bottle rear taper.
- Thick titanium-profile Halo with central fairing, sculpted dual-stalk aero mirrors,
  separate `t_cam` object (Black Driver 1 / Fluo-Yellow Driver 2).
- Thin modular damage overlay child nodes: `sidepod_damage_L/R` & `floor_damage_L/R`.
- Smooth shading with weighted/auto-smooth normals at 35 deg.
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


def _apply_smooth_35(obj: bpy.types.Object) -> None:
    if obj.type != "MESH" or not obj.data.polygons:
        return
    obj.data.polygons.foreach_set("use_smooth", [True] * len(obj.data.polygons))
    try:
        obj.data.set_sharp_from_angle(angle=math.radians(35))
    except Exception:
        pass


def _unified_chassis_and_engine_cover(spec: F1CarSpec, x_nose_tip: float, x_cockpit: float, x_rear: float):
    """Single continuous sculpted F1 hull: nosecone -> bulkhead -> survival cell -> coke-bottle rear.

    Built as one uninterrupted lofted tube (zero gap/cut or internal cap at x_cockpit).
    """
    is_2026 = spec.year >= 2026
    bm = bmesh.new()
    sections = []

    mono_hw_0 = 0.275 if is_2026 else 0.300
    mono_z_bot_0 = 0.070
    mono_z_top_0 = 0.565
    mono_top_taper_0 = 0.88
    mono_cp_0 = 2.9

    # 1. Forward nosecone section (x_nose_tip -> x_cockpit), smoothly blending into bulkhead
    n_nose = 32
    for i in range(n_nose):
        t = i / (n_nose - 1)  # 0 = nose tip, 1 = cockpit bulkhead
        x = x_nose_tip + (x_cockpit - x_nose_tip) * t

        base_half = (0.145 if is_2026 else 0.165) + (0.130 if is_2026 else 0.135) * (t ** 0.72)
        if spec.nose_style == "flat_wide":
            hw = base_half * 1.08
            cp = 3.6
        elif spec.nose_style == "sleek_narrow":
            hw = base_half * (0.86 + 0.16 * t)
            cp = 2.6
        elif spec.nose_style == "chisel":
            hw = base_half * 1.02
            cp = 3.8
        else:
            hw = base_half
            cp = 3.0

        z_bot = (0.118 if is_2026 else 0.112) * (1.0 - 0.39 * (t ** 0.85))
        if is_2026 and t < 0.22:
            # Sleek spoon-tip drooping nose matching the 2026 CAD reference
            droop = 0.018 * ((1.0 - t / 0.22) ** 1.6)
            z_bot -= droop
            hw *= 0.90 + 0.10 * (t / 0.22)
        elif not is_2026 and t < 0.28:
            # Sleek pointed 2025 spoon nosecone resting cleanly on front wing mainplane/2nd element
            droop = 0.022 * ((1.0 - t / 0.28) ** 1.5)
            z_bot -= droop
            hw *= 0.64 + 0.36 * (t / 0.28)
        z_top = z_bot + 0.056 + 0.439 * (t ** 0.82)
        if is_2026 and t < 0.22:
            z_top -= 0.012 * ((1.0 - t / 0.22) ** 1.4)
        elif not is_2026 and t < 0.28:
            z_top -= 0.016 * ((1.0 - t / 0.28) ** 1.4)
        top_taper = 0.80

        # Smoothly blend into exact cockpit bulkhead cross-section over last 35% of nose
        if t > 0.65:
            k = (t - 0.65) / 0.35
            s = k * k * (3.0 - 2.0 * k)
            hw = hw * (1.0 - s) + mono_hw_0 * s
            z_bot = z_bot * (1.0 - s) + mono_z_bot_0 * s
            z_top = z_top * (1.0 - s) + mono_z_top_0 * s
            top_taper = top_taper * (1.0 - s) + mono_top_taper_0 * s
            cp = cp * (1.0 - s) + mono_cp_0 * s

        ring = rounded_rect_ring(
            x=x,
            y_center=0.0,
            z_bottom=z_bot,
            z_top=z_top,
            half_width=max(0.075, hw),
            corner_pow=cp,
            n_pts=40,
            top_taper=top_taper,
            bottom_taper=0.92,
        )
        sections.append(ring)

    # 2. Central survival cell tub, roll-hoop airbox intake, and tight coke-bottle rear taper
    #    Start at i = 1 to avoid duplicating the shared cockpit bulkhead ring at x_cockpit.
    n_mono = 38
    for i in range(1, n_mono):
        t = i / (n_mono - 1)  # 0 = cockpit front, 1 = rear gearbox exit
        x = x_cockpit + (x_rear - x_cockpit) * t

        if t < 0.28:
            hw = mono_hw_0 - 0.015 * (t / 0.28)
            z_bot = mono_z_bot_0 + 0.012 * t
            z_top = mono_z_top_0 + 0.032 * (t / 0.28)
            top_taper = mono_top_taper_0
            cp = mono_cp_0
        elif t < 0.42:
            k = (t - 0.28) / 0.14
            s = k * k * (3.0 - 2.0 * k)
            hw = (0.260 if is_2026 else 0.285) - 0.025 * s
            z_bot = 0.076
            z_top = 0.597 + (spec.height - 0.597) * s
            top_taper = 0.62 if spec.airbox_shape == "triangular" else (0.76 if spec.airbox_shape == "oval_tall" else 0.70)
            cp = 2.1 if spec.airbox_shape in ("oval_tall", "rounded_arch") else 3.2
        else:
            # Tight coke-bottle rear taper toward gearbox/diffuser
            k = (t - 0.42) / 0.58
            hw = (0.235 if is_2026 else 0.260) * (1.0 - 0.64 * (k ** 1.18))
            if spec.engine_cover_style == "cannon_roll":
                z_top = spec.height - 0.44 * (k ** 1.32)
                hw += 0.038 * math.sin((1.0 - k) * math.pi)
            elif spec.engine_cover_style == "wide_shelf":
                z_top = spec.height - 0.41 * (k ** 1.40)
                hw += 0.052 * math.sin((1.0 - k) * math.pi)
            elif spec.engine_cover_style == "sleek_blade":
                z_top = spec.height - 0.49 * (k ** 1.10)
            else:
                z_top = spec.height - 0.46 * (k ** 1.24)
            z_bot = 0.076 + 0.175 * (k ** 1.48)
            top_taper = 0.46 + 0.14 * k
            cp = 2.2

        z_top = max(z_top, z_bot + 0.085)
        ring = rounded_rect_ring(
            x=x,
            y_center=0.0,
            z_bottom=z_bot,
            z_top=z_top,
            half_width=max(0.075, hw),
            corner_pow=cp,
            n_pts=40,
            top_taper=top_taper,
            bottom_taper=0.90,
        )
        sections.append(ring)

    add_lofted_tube(bm, sections, closed_profile=True, cap_start=True, cap_end=True)

    # Dorsal shark fin spine along engine cover (sweeps cleanly rearward from airbox peak)
    x_fin_start = x_cockpit + (x_rear - x_cockpit) * 0.44
    x_fin_end = x_cockpit + (x_rear - x_cockpit) * 0.89
    if is_2026:
        # Trapezoidal 2026 CAD dorsal shark fin with clean rear step
        fin_outline = [
            (x_fin_start, spec.height - 0.024),
            (x_fin_start - 0.42, spec.height - 0.016),
            (x_fin_end + 0.06, spec.height - 0.215 + spec.shark_fin_height * 0.35),
            (x_fin_end, spec.height - 0.285 + spec.shark_fin_height * 0.32),
            (x_fin_end, 0.48),
            (x_fin_start, 0.56),
        ]
    else:
        fin_outline = [
            (x_fin_start, spec.height - 0.028),
            (x_fin_start - 0.30, spec.height - 0.045),
            (x_fin_end, spec.height - 0.38 + spec.shark_fin_height * 0.34),
            (x_fin_end, 0.48),
            (x_fin_start, 0.58),
        ]
    add_plate_strip(bm, fin_outline, y_center=0.0, thickness=0.014)
    return bm


def _sidepod_half(spec: F1CarSpec, side: int):
    """Sculpted downwash sidepod with deep lower undercut, recessed intake & cooling gills."""
    is_2026 = spec.year >= 2026
    bm = bmesh.new()
    x_inlet = 0.64 if is_2026 else 0.72
    x_tail = -1.28 if is_2026 else -1.40
    n_stations = 34
    sections = []

    max_sp_w = min(spec.sidepod_width, 0.58) if is_2026 else max(spec.sidepod_width, 0.66)
    undercut = spec.undercut_depth * (0.85 if is_2026 else 1.12)

    for i in range(n_stations):
        t = i / (n_stations - 1)
        x = x_inlet + (x_tail - x_inlet) * t

        # Wide shoulders tapering cleanly into coke-bottle rear; inner edge always embedded in monocoque
        bulge = math.sin(min(1.0, t * 1.18) * math.pi * 0.84)
        w_outer = max_sp_w * (0.72 + 0.34 * bulge) * (1.0 - 0.68 * (t ** 1.55))
        w_inner = (0.14 if is_2026 else 0.16) * (1.0 - 0.65 * t)
        hw = max(0.052, (w_outer - w_inner) * 0.5)
        y_center = side * (w_inner + hw)

        z_bot = 0.092 + undercut * (1.06 - 0.52 * t)
        z_top = spec.sidepod_shoulder_z * (1.0 - 0.44 * (t ** 1.28))
        # Concave upper waterslide downwash valley along mid-sidepod
        if 0.14 < t < 0.84:
            valley_k = math.sin(((t - 0.14) / 0.70) * math.pi)
            z_top -= (0.042 if is_2026 else 0.050) * valley_k
        if spec.sidepod_style == "waterside":
            z_top -= spec.waterside_depth * math.sin(t * math.pi)
        elif spec.sidepod_style == "high_shoulder":
            z_top *= 1.03

        # Sharper overbite intake hood lip at leading edge
        if t < 0.13:
            z_bot += (0.078 if is_2026 else 0.084) * ((1.0 - t / 0.13) ** 1.2)

        z_top = max(z_top, z_bot + 0.072)
        ring = rounded_rect_ring(
            x=x,
            y_center=y_center,
            z_bottom=z_bot,
            z_top=z_top,
            half_width=hw,
            corner_pow=2.4,
            n_pts=36,
            top_taper=0.86,
            bottom_taper=0.68,
        )
        sections.append(ring)

    add_lofted_tube(bm, sections, closed_profile=True, cap_start=True, cap_end=True)

    # Upper cooling louvre gills (crisp angled slats)
    n_gills = max(7, spec.cooling_gills)
    for g in range(n_gills):
        gx = 0.18 - g * 0.076
        gz = spec.sidepod_shoulder_z * (0.90 - g * 0.015)
        gy = side * (max_sp_w * 0.60)
        add_box(bm, (gx, gy, gz), (0.038, 0.125, 0.011))

    # Recessed dark front cooling inlet frame backed solidly by sidepod core
    bm_inlet = bmesh.new()
    in_w = max_sp_w * 0.30
    in_z = spec.sidepod_shoulder_z - 0.105
    in_y = side * (0.42 if max_sp_w > 0.62 else 0.38)
    add_box(bm_inlet, (x_inlet - 0.03, in_y, in_z + 0.03), (0.085, in_w, 0.095))
    return bm, bm_inlet


def _halo_and_mirrors(spec: F1CarSpec):
    """Thick titanium-profile FIA Halo with central fairing + dual-stalk sculpted aero mirrors."""
    bm_halo = bmesh.new()
    n_arc = 28
    pts: List[Tuple[float, float, float]] = []
    for i in range(n_arc + 1):
        ang = -math.pi * 0.62 + (math.pi * 1.24) * (i / n_arc)
        px = 0.18 + 0.58 * math.cos(ang)
        py = 0.295 * math.sin(ang)
        pz = 0.670 + 0.044 * math.cos(ang)
        pts.append((px, py, pz))
    for i in range(len(pts) - 1):
        ensure_cylinder_between(bm_halo, pts[i], pts[i + 1], 0.028, 0.028, segments=12, flatten_z=0.78)
    # Central forward airfoil fairing pylon embedded deeply into unified monocoque crown
    ensure_cylinder_between(bm_halo, (0.76, 0.0, 0.714), (1.05, 0.0, 0.45), 0.026, 0.038, segments=12, flatten_z=0.52)
    # Rear tub structural mounting legs embedded solidly into cockpit shoulders
    for side in (-1, 1):
        ensure_cylinder_between(bm_halo, (0.01, side * 0.27, 0.655), (-0.08, side * 0.21, 0.48), 0.025, 0.029, segments=10)

    # Dual-stalk sculpted aero mirror pods anchored inside cockpit wall & sidepod shoulder
    bm_mirrors = bmesh.new()
    for side in (-1, 1):
        my = side * (0.50 if spec.year >= 2026 else 0.54)
        mz = 0.575
        pod_sections = [
            rounded_rect_ring(0.64, my, mz - 0.014, mz + 0.016, 0.040, 2.4, n_pts=14, top_taper=0.82, bottom_taper=0.78),
            rounded_rect_ring(0.57, my, mz - 0.022, mz + 0.025, 0.076, 2.6, n_pts=14, top_taper=0.88, bottom_taper=0.82),
            rounded_rect_ring(0.49, my, mz - 0.020, mz + 0.022, 0.070, 2.8, n_pts=14, top_taper=0.90, bottom_taper=0.86),
        ]
        add_lofted_tube(bm_mirrors, pod_sections, closed_profile=True, cap_start=True, cap_end=True)
        # Outer vertical mirror endplate vane
        add_box(bm_mirrors, (0.54, my + side * 0.074, mz + 0.002), (0.14, 0.009, 0.056))
        # Upper horizontal & lower diagonal aero stays
        ensure_cylinder_between(bm_mirrors, (0.56, side * 0.20, 0.55), (0.56, side * (abs(my) - 0.05), mz - 0.01), 0.011, 0.009, segments=8, flatten_z=0.40)
        ensure_cylinder_between(bm_mirrors, (0.56, side * (abs(my) - 0.06), 0.44), (0.56, my, mz - 0.02), 0.011, 0.009, segments=8, flatten_z=0.40)

    # Cockpit-shoulder vertical vortex vanes flanking the rear Halo legs (matches 2026 CAD reference)
    for side in (-1, 1):
        vane_out = [
            (0.08, 0.54),
            (0.05, 0.67),
            (-0.18, 0.64),
            (-0.22, 0.53),
        ]
        add_plate_strip(bm_halo, vane_out, y_center=side * (0.335 if spec.year >= 2026 else 0.365), thickness=0.010)

    return bm_halo, bm_mirrors


def _build_damage_overlays(spec: F1CarSpec, mats: Dict[str, bpy.types.Material], parent: bpy.types.Object, col: bpy.types.Collection) -> None:
    """Create thin carbon crack/scuff/shattered-edge overlays snug to sidepod flanks & floor edges."""
    is_2026 = spec.year >= 2026
    max_sp_w = min(spec.sidepod_width, 0.58) if is_2026 else max(spec.sidepod_width, 0.66)
    floor_edge_y = 0.715 if is_2026 else 0.795

    for side, tag in ((-1, "L"), (1, "R")):
        # Sidepod carbon crack & scuff strip nestled cleanly on the outer flank curve
        bm_sp = bmesh.new()
        add_box(bm_sp, (0.05, side * (max_sp_w * 0.94), 0.35), (0.62, 0.020, 0.12))
        add_box(bm_sp, (-0.34, side * (max_sp_w * 0.80), 0.28), (0.36, 0.018, 0.07))
        sp_obj = create_mesh_object(f"sidepod_damage_{tag}", bm_sp, mats["damage_scuff"], parent=parent, col=col)
        sp_obj.hide_render = True

        # Shattered floor-edge jagged carbon overlay sitting directly on the floor edge wing
        bm_fl = bmesh.new()
        fy = side * floor_edge_y
        for idx, fx in enumerate((-0.82, -0.50, -0.18, 0.14)):
            add_box(bm_fl, (fx, fy, 0.088 + (idx % 2) * 0.010), (0.24, 0.052, 0.018))
            add_box(bm_fl, (fx + 0.06, fy + side * 0.014, 0.096), (0.08, 0.032, 0.022))
        fl_obj = create_mesh_object(f"floor_damage_{tag}", bm_fl, mats["damage_carbon"], parent=parent, col=col)
        fl_obj.hide_render = True


def build_f1_body(
    spec: F1CarSpec,
    mats: Dict[str, bpy.types.Material],
    parent: bpy.types.Object,
    col: bpy.types.Collection,
) -> bpy.types.Object:
    """Assemble sculpted Body_Shell + separate `t_cam` + body damage overlay nodes."""
    half_wb = spec.wheelbase * 0.5
    x_nose_tip = half_wb + spec.front_overhang - 0.03
    x_cockpit = 0.78
    x_rear = -half_wb - 0.24

    parts: List[bpy.types.Object] = []

    bm_mono = _unified_chassis_and_engine_cover(spec, x_nose_tip, x_cockpit, x_rear)
    parts.append(create_mesh_object(f"{spec.id}_Monocoque", bm_mono, mats["livery"], col=col, ensure_uv=False))

    for side, tag in ((-1, "L"), (1, "R")):
        bm_sp, bm_in = _sidepod_half(spec, side)
        parts.append(create_mesh_object(f"{spec.id}_Sidepod_{tag}", bm_sp, mats["livery"], col=col, ensure_uv=False))
        parts.append(create_mesh_object(f"{spec.id}_Inlet_{tag}", bm_in, mats["carbon_matte"], col=col))

    # Normalized UVs on all painted panels before joining (ALWAYS layer name "UVMap" for clean join!)
    for p in parts:
        if "Inlet" not in p.name:
            mesh = p.data
            bm_uv = bmesh.new()
            bm_uv.from_mesh(mesh)
            uv_layer = bm_uv.loops.layers.uv.get("UVMap") or bm_uv.loops.layers.uv.new("UVMap")
            bm_uv.normal_update()
            half_l = spec.length * 0.5
            half_w = spec.width * 0.5
            is_sidepod = "Sidepod" in p.name
            use_flank = is_sidepod or "Monocoque" in p.name
            for f in bm_uv.faces:
                fc = f.calc_center_median()
                is_flank = (
                    use_flank
                    and (is_sidepod or fc.x < x_cockpit + 0.05)
                    and abs(f.normal.y) > 0.58
                    and abs(f.normal.z) < 0.65
                )
                is_left = fc.y < 0.0
                for loop in f.loops:
                    co = loop.vert.co
                    u_val = max(0.0, min(1.0, (co.x + half_l) / spec.length))
                    if is_flank:
                        # Map Z [0.05..1.00] upright into flank bands (near/right: V 0.65..0.84, far/left: V 0.16..0.35)
                        z_norm = max(0.0, min(1.0, (co.z - 0.05) / 0.95))
                        if is_left:
                            loop[uv_layer].uv = (u_val, 0.65 + z_norm * 0.19)
                        else:
                            loop[uv_layer].uv = (1.0 - u_val, 0.16 + z_norm * 0.19)
                    else:
                        v_val = max(0.0, min(1.0, 0.5 + (co.y / max(0.001, half_w)) * 0.44))
                        loop[uv_layer].uv = (u_val, v_val)
            bm_uv.to_mesh(mesh)
            bm_uv.free()

    # Driver-cooling nose tip inlet, roll-hoop airbox intake recess & internal vertical splitter vane
    bm_vents = bmesh.new()
    add_box(bm_vents, (x_nose_tip + 0.008, 0.0, 0.135), (0.04, 0.075, 0.028))
    x_airbox = x_cockpit + (x_rear - x_cockpit) * 0.405
    add_box(bm_vents, (x_airbox, 0.0, spec.height - 0.085), (0.065, 0.13, 0.09))
    add_box(bm_vents, (x_airbox + 0.022, 0.0, spec.height - 0.085), (0.042, 0.012, 0.086))
    if spec.year < 2026:
        # 2025 twin lateral nose-mounted FOM camera winglet pods + roll-hoop airbox cooling ears
        x_cam = x_cockpit + (x_nose_tip - x_cockpit) * 0.54
        z_cam = 0.255
        for side in (-1, 1):
            pod_secs = [
                rounded_rect_ring(x_cam + 0.055, side * 0.195, z_cam - 0.012, z_cam + 0.013, 0.062, 2.6, n_pts=12, top_taper=0.86, bottom_taper=0.86),
                rounded_rect_ring(x_cam, side * 0.195, z_cam - 0.015, z_cam + 0.016, 0.072, 2.8, n_pts=12, top_taper=0.90, bottom_taper=0.90),
                rounded_rect_ring(x_cam - 0.055, side * 0.190, z_cam - 0.011, z_cam + 0.012, 0.065, 2.4, n_pts=12, top_taper=0.84, bottom_taper=0.84),
            ]
            add_lofted_tube(bm_vents, pod_secs, closed_profile=True, cap_start=True, cap_end=True)
            # Forward camera lens barrel at outer tip
            ensure_cylinder_between(
                bm_vents,
                (x_cam + 0.062, side * 0.245, z_cam),
                (x_cam - 0.020, side * 0.245, z_cam),
                0.011,
                0.011,
                segments=10,
            )
            # Roll-hoop airbox auxiliary cooling "ears" / side horns tucked flush against intake flank
            add_box(bm_vents, (x_airbox - 0.04, side * 0.095, spec.height - 0.095), (0.12, 0.036, 0.048))
    parts.append(create_mesh_object(f"{spec.id}_AirIntakes", bm_vents, mats["carbon_matte"], col=col))

    # Halo & sculpted aero mirrors
    bm_halo, bm_mirrors = _halo_and_mirrors(spec)
    parts.append(create_mesh_object(f"{spec.id}_Halo", bm_halo, mats["carbon"], col=col))
    parts.append(create_mesh_object(f"{spec.id}_Mirrors", bm_mirrors, mats["paint_secondary"], col=col))

    # Rear crash structure, central exhaust tailpipe & twin auxiliary wastegate pipes
    bm_crash = bmesh.new()
    add_box(bm_crash, (-half_wb - 0.38, 0.0, 0.27), (0.48, 0.14, 0.155))
    ensure_cylinder_between(bm_crash, (-half_wb - 0.14, 0.0, 0.37), (-half_wb - 0.56, 0.0, 0.38), 0.056, 0.052, segments=16)
    for side in (-1, 1):
        ensure_cylinder_between(bm_crash, (-half_wb - 0.22, side * 0.068, 0.34), (-half_wb - 0.54, side * 0.072, 0.35), 0.020, 0.018, segments=10)
    parts.append(create_mesh_object(f"{spec.id}_RearCrash", bm_crash, mats["exhaust"], col=col))

    # Aero-rake pitot mast ahead of cockpit with horizontal cross-probe
    bm_pitot = bmesh.new()
    ensure_cylinder_between(bm_pitot, (1.18, 0.0, 0.49), (1.18, 0.0, 0.635), 0.005, 0.004, segments=8)
    ensure_cylinder_between(bm_pitot, (1.18, 0.0, 0.635), (1.33, 0.0, 0.635), 0.004, 0.003, segments=8)
    ensure_cylinder_between(bm_pitot, (1.22, -0.048, 0.618), (1.22, 0.048, 0.618), 0.0035, 0.0035, segments=6)
    parts.append(create_mesh_object(f"{spec.id}_Pitot", bm_pitot, mats["titanium"], col=col))

    body_shell = join_objects(parts, "Body_Shell", parent=parent, col=col)
    _apply_smooth_35(body_shell)

    # Separate T-cam pod object (`t_cam`) anchored directly on airbox peak (embedded 3 cm inside)
    bm_tcam = bmesh.new()
    x_tcam = x_cockpit + (x_rear - x_cockpit) * 0.435
    add_box(bm_tcam, (x_tcam, 0.0, spec.height + 0.022), (0.14, 0.056, 0.105))
    add_box(bm_tcam, (x_tcam - 0.01, 0.0, spec.height + 0.075), (0.065, 0.255, 0.024))
    tcam_obj = create_mesh_object("t_cam", bm_tcam, mats["t_cam"], parent=parent, col=col)
    _apply_smooth_35(tcam_obj)

    # Toggleable sidepod & floor damage overlays
    _build_damage_overlays(spec, mats, parent, col)
    return body_shell
