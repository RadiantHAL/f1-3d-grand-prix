"""Detailed F1 wheel rim, aero wheel cover, spokes, hub nut, brake disc & caliper."""

from __future__ import annotations

import math
from typing import Dict

import bmesh
import bpy
from vehicle_gt3 import S as GT3_STYLES
import bpy

from vehicle_base import create_mesh_object, ensure_cylinder_between
from vehicle_config import F1CarSpec
from vehicle_geometry import add_box, add_lofted_tube, rounded_rect_ring


def build_wheel_and_brakes(
    spec: F1CarSpec,
    suffix: str,
    radius: float,
    width: float,
    is_left: bool,
    mats: Dict[str, bpy.types.Material],
    wheel_pivot: bpy.types.Object,
    caliper_parent: bpy.types.Object,
    col: bpy.types.Collection,
):
    """Attach rotating Rim/Disc/Hub to wheel_pivot and static Caliper to caliper_parent."""
    outer_sign = -1.0 if is_left else 1.0  # Left = -Y in Blender (+Z in glTF)
    rim_r = radius * 0.635
    hw = width * 0.5

    # 1. Rim barrel + multi-spoke inner lattice + aero wheel cover disc
    bm_rim = bmesh.new()
    segs = 28
    # Hollow rim barrel ring
    outer_y = outer_sign * (hw * 0.86)
    inner_y = -outer_sign * (hw * 0.82)
    r_out = rim_r - 0.005
    r_in = rim_r - 0.028

    ring_oo, ring_io, ring_oi, ring_ii = [], [], [], []
    for i in range(segs):
        ang = (2.0 * math.pi * i) / segs
        ca, sa = math.cos(ang), math.sin(ang)
        ring_oo.append(bm_rim.verts.new((r_out * ca, outer_y, r_out * sa)))
        ring_io.append(bm_rim.verts.new((r_in * ca, outer_y, r_in * sa)))
        ring_oi.append(bm_rim.verts.new((r_out * ca, inner_y, r_out * sa)))
        ring_ii.append(bm_rim.verts.new((r_in * ca, inner_y, r_in * sa)))
    for i in range(segs):
        ni = (i + 1) % segs
        try:
            bm_rim.faces.new((ring_oo[i], ring_oo[ni], ring_oi[ni], ring_oi[i]))
            bm_rim.faces.new((ring_io[i], ring_ii[i], ring_ii[ni], ring_io[ni]))
            bm_rim.faces.new((ring_oo[i], ring_io[i], ring_io[ni], ring_oo[ni]))
            bm_rim.faces.new((ring_oi[i], ring_oi[ni], ring_ii[ni], ring_ii[i]))
        except ValueError:
            pass

    gt3 = spec.category in ("gt", "endurance")
    is_rally = spec.category == "rally"
    is_nascar = spec.category == "nascar"
    # Spokes (team-specific count)
    spoke_y = outer_sign * (hw * 0.30)
    for s in range(spec.rim_spokes):
        ang = (2.0 * math.pi * s) / spec.rim_spokes
        p_in = (0.068 * math.cos(ang), spoke_y, 0.068 * math.sin(ang))
        p_out = ((r_in - 0.004) * math.cos(ang), spoke_y * 1.15, (r_in - 0.004) * math.sin(ang))
        if gt3 or is_nascar:  # concave twin Y-spokes: BBS forged aluminum center-lock style
            for d in (-.09, .09):
                ensure_cylinder_between(bm_rim, (p_in[0], outer_sign * hw * .16, p_in[2]),
                                        ((r_in - .004) * math.cos(ang + d), outer_sign * hw * .82, (r_in - .004) * math.sin(ang + d)),
                                        0.017 if is_nascar else 0.016, 0.010 if is_nascar else 0.009, segments=6)
        elif is_rally:  # rugged open multi-spoke / turbine rally rim
            ensure_cylinder_between(
                bm_rim,
                (0.062 * math.cos(ang), outer_sign * (hw * 0.34), 0.062 * math.sin(ang)),
                ((r_in - 0.004) * math.cos(ang + 0.05), outer_sign * (hw * 0.78), (r_in - 0.004) * math.sin(ang + 0.05)),
                0.018,
                0.014,
                segments=6,
            )
        else:
            ensure_cylinder_between(bm_rim, p_in, p_out, 0.011, 0.008, segments=6)

    # Close the rim center with an opaque carbon wheel drum so far-side compound rings never show through
    drum_y = inner_y * 0.85
    ensure_cylinder_between(
        bm_rim,
        (0.0, drum_y - outer_sign * 0.018, 0.0),
        (0.0, drum_y + outer_sign * 0.018, 0.0),
        r_in - 0.002,
        r_in - 0.002,
        segments=24,
    )

    if spec.category == "f1":
        cover_y = outer_sign * (hw * 0.70)
        if spec.year >= 2026:
            # 2026 outer F1 aero wheel cover disc + stepped concentric aero rings
            ensure_cylinder_between(
                bm_rim,
                (0.0, cover_y - outer_sign * 0.016, 0.0),
                (0.0, cover_y, 0.0),
                r_in - 0.006,
                r_in - 0.012,
                segments=28,
            )
            for ring_frac, ring_depth in ((0.82, 0.010), (0.60, 0.016), (0.38, 0.020)):
                ensure_cylinder_between(
                    bm_rim,
                    (0.0, cover_y, 0.0),
                    (0.0, cover_y + outer_sign * ring_depth, 0.0),
                    (r_in - 0.010) * ring_frac,
                    (r_in - 0.014) * ring_frac,
                    segments=24,
                )
        else:
            # 2025 smooth flush slightly-convex carbon aero dish cover with recessed outer perimeter groove
            ensure_cylinder_between(
                bm_rim,
                (0.0, cover_y - outer_sign * 0.016, 0.0),
                (0.0, cover_y - outer_sign * 0.002, 0.0),
                r_in - 0.004,
                r_in - 0.012,
                segments=28,
            )
            ensure_cylinder_between(
                bm_rim,
                (0.0, cover_y - outer_sign * 0.008, 0.0),
                (0.0, cover_y + outer_sign * 0.006, 0.0),
                r_in - 0.020,
                r_in - 0.036,
                segments=28,
            )
            ensure_cylinder_between(
                bm_rim,
                (0.0, cover_y + outer_sign * 0.006, 0.0),
                (0.0, cover_y + outer_sign * 0.015, 0.0),
                r_in - 0.036,
                0.065,
                segments=28,
            )
    else:
        add_sidewall_lettering(spec, suffix, outer_sign * (hw + .004), (rim_r + radius) / 2, wheel_pivot, col)
    create_mesh_object(f"Rim_Mesh_{suffix}", bm_rim, mats["rim_metal"], parent=wheel_pivot, col=col)

    # 2. Central anodized wheel nut & hub carrier (prominent single center-lock on NASCAR!)
    bm_hub = bmesh.new()
    nut_r_out = 0.048 if spec.category == "nascar" else 0.036
    ensure_cylinder_between(
        bm_hub,
        (0.0, -outer_sign * 0.08, 0.0),
        (0.0, outer_sign * (hw * (0.86 if spec.category == "nascar" else 0.78)), 0.0),
        0.056 if spec.category == "nascar" else 0.048,
        nut_r_out,
        segments=12,
    )
    create_mesh_object(f"Wheel_Hub_{suffix}", bm_hub, mats["wheel_nut"], parent=wheel_pivot, col=col)

    # 3. Ventilated carbon/steel brake disc (15" front / 14" rear on NASCAR Next Gen)
    bm_disc = bmesh.new()
    if spec.category == "nascar":
        disc_r = 0.190 if suffix.startswith("F") else 0.178
    else:
        disc_r = radius * 0.44
    disc_y = -outer_sign * (hw * 0.25)
    ensure_cylinder_between(
        bm_disc,
        (0.0, disc_y - 0.016, 0.0),
        (0.0, disc_y + 0.016, 0.0),
        disc_r,
        disc_r,
        segments=24,
    )
    # Central machined rotor bell hat
    ensure_cylinder_between(
        bm_disc,
        (0.0, disc_y - 0.024, 0.0),
        (0.0, disc_y + 0.024, 0.0),
        disc_r * 0.56,
        disc_r * 0.54,
        segments=16,
    )
    create_mesh_object(f"Brake_Disc_{suffix}", bm_disc, mats["brake_disc"], parent=wheel_pivot, col=col)

    # 4. Knuckle-mounted 6-piston brake caliper with twin bridge ribs (never rotating with Wheel_*)
    bm_cal = bmesh.new()
    cal_x = -disc_r * 0.78
    add_box(bm_cal, (cal_x, disc_y, 0.025), (0.075, 0.068, 0.165))
    for rz in (-0.032, 0.078):
        add_box(bm_cal, (cal_x + 0.016, disc_y, rz), (0.052, 0.074, 0.014))
    create_mesh_object(f"Brake_Caliper_{suffix}", bm_cal, mats["brake_caliper"], parent=caliper_parent, col=col)

    # 5. Carbon brake duct scoop (F1 cars)
    if spec.category == "f1":
        bm_duct = bmesh.new()
        add_box(bm_duct, (0.08, disc_y - outer_sign * 0.04, 0.02), (0.14, 0.045, 0.18))
        create_mesh_object(f"Brake_Duct_{suffix}", bm_duct, mats["carbon"], parent=caliper_parent, col=col)

        # 6. 2025-only wide sculpted curved over-wheel deflector hoods on Steer_FL / Steer_FR (omitted on 2026!)
        if spec.year < 2026 and suffix.startswith("F"):
            bm_eyebrow = bmesh.new()
            hood_specs = [
                (-0.18, -outer_sign * (hw + 0.032), 0.110, 0.126, 0.028),
                (-0.26, -outer_sign * (hw + 0.018), 0.220, 0.236, 0.044),
                (-0.21, -outer_sign * (hw * 0.64), radius + 0.008, radius + 0.022, 0.062),
                (-0.10, -outer_sign * (hw * 0.44), radius + 0.020, radius + 0.034, 0.072),
                (0.02, -outer_sign * (hw * 0.40), radius + 0.022, radius + 0.036, 0.072),
                (0.14, -outer_sign * (hw * 0.46), radius + 0.012, radius + 0.026, 0.064),
                (0.24, -outer_sign * (hw * 0.56), radius - 0.008, radius + 0.006, 0.046),
            ]
            hood_rings = [
                rounded_rect_ring(
                    x=hx,
                    y_center=hy,
                    z_bottom=hz_b,
                    z_top=hz_t,
                    half_width=hhw,
                    corner_pow=2.8,
                    n_pts=14,
                    top_taper=0.92,
                    bottom_taper=0.94,
                )
                for (hx, hy, hz_b, hz_t, hhw) in hood_specs
            ]
            add_lofted_tube(bm_eyebrow, hood_rings, closed_profile=True, cap_start=True, cap_end=True)
            # Swept solid inboard root anchoring deflector directly into the brake duct face
            root_secs = [
                rounded_rect_ring(-0.18, -outer_sign * (hw + 0.032), 0.108, 0.126, 0.028, 2.4, n_pts=10),
                rounded_rect_ring(-0.08, -outer_sign * (hw + 0.022), 0.042, 0.076, 0.024, 2.4, n_pts=10),
                rounded_rect_ring(0.02, disc_y - outer_sign * 0.04, 0.010, 0.046, 0.022, 2.4, n_pts=10),
            ]
            add_lofted_tube(bm_eyebrow, root_secs, closed_profile=True, cap_start=True, cap_end=True)
            ew_obj = create_mesh_object(f"OverWheel_Winglet_{suffix}", bm_eyebrow, mats["carbon"], parent=caliper_parent, col=col)
            if ew_obj.data.polygons:
                ew_obj.data.polygons.foreach_set("use_smooth", [True] * len(ew_obj.data.polygons))
                try:
                    ew_obj.data.set_sharp_from_angle(angle=math.radians(40))
                except Exception:
                    pass


def add_sidewall_lettering(spec, suffix, y, r, parent, col):
    curve = bpy.data.curves.new("txt", "FONT")
    if spec.category == "endurance":
        label = "SLICK LMH"
        color = (.75, .55, .03, 1)
    elif spec.category == "rally":
        label = "HANKOOK WRC" if getattr(spec, "spec_class", "") == "Rally1" else "GRAVEL RALLY"
        color = (.94, .94, .96, 1)
    elif spec.category == "nascar":
        label = "GOODYEAR EAGLE"
        color = (.98, .82, .06, 1)
    else:
        label = f"SLICK {getattr(spec, 'spec_class', 'GT3')}"
        color = (.75, .55, .03, 1)
    curve.body, curve.size, curve.align_x, curve.align_y = label, .038, "CENTER", "CENTER"
    curve.resolution_u = 2
    tmp = bpy.data.objects.new("txt", curve)
    bpy.context.scene.collection.objects.link(tmp)
    mesh = bpy.data.meshes.new_from_object(tmp.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    bpy.data.objects.remove(tmp)
    out = 1 if y > 0 else -1
    bm = bmesh.new()
    for turn in (0, math.pi):
        verts = []
        for v in mesh.vertices:
            a = math.pi / 2 + turn - v.co.x / r * (1 if out < 0 else -1)
            rr = r + v.co.y
            verts.append(bm.verts.new((rr * math.cos(a), y, rr * math.sin(a))))
        for p in mesh.polygons:
            bm.faces.new([verts[i] for i in p.vertices])
    mat = bpy.data.materials.new(f"Mat_{spec.id}_GtLettering_{suffix}")
    mat.use_nodes = True
    mat.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = color
    create_mesh_object(f"Sidewall_Text_{suffix}", bm, mat, parent=parent, col=col)
