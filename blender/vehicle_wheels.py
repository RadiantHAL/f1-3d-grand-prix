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
from vehicle_geometry import add_box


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

    gt3 = spec.id in GT3_STYLES
    # Spokes (team-specific count)
    spoke_y = outer_sign * (hw * 0.30)
    for s in range(spec.rim_spokes):
        ang = (2.0 * math.pi * s) / spec.rim_spokes
        p_in = (0.068 * math.cos(ang), spoke_y, 0.068 * math.sin(ang))
        p_out = ((r_in - 0.004) * math.cos(ang), spoke_y * 1.15, (r_in - 0.004) * math.sin(ang))
        if gt3:  # concave twin spokes: deep at the hub, flush at the lip
            for d in (-.09, .09):
                ensure_cylinder_between(bm_rim, (p_in[0], outer_sign * hw * .12, p_in[2]),
                                        ((r_in - .004) * math.cos(ang + d), outer_sign * hw * .8, (r_in - .004) * math.sin(ang + d)),
                                        0.016, 0.009, segments=6)
        else:
            ensure_cylinder_between(bm_rim, p_in, p_out, 0.011, 0.008, segments=6)

    if not gt3:
        # Outer F1 aero wheel cover disc (slightly recessed inside outer rim lip)
        cover_y = outer_sign * (hw * 0.68)
        ensure_cylinder_between(
            bm_rim,
            (0.0, cover_y - outer_sign * 0.012, 0.0),
            (0.0, cover_y, 0.0),
            r_in - 0.008,
            r_in - 0.016,
            segments=24,
        )
    else:
        add_sidewall_lettering(spec, suffix, outer_sign * (hw + .004), (rim_r + radius) / 2, wheel_pivot, col)
    create_mesh_object(f"Rim_Mesh_{suffix}", bm_rim, mats["rim_metal"], parent=wheel_pivot, col=col)

    # 2. Central anodized wheel nut & hub carrier
    bm_hub = bmesh.new()
    ensure_cylinder_between(
        bm_hub,
        (0.0, -outer_sign * 0.08, 0.0),
        (0.0, outer_sign * (hw * 0.78), 0.0),
        0.048,
        0.036,
        segments=12,
    )
    create_mesh_object(f"Wheel_Hub_{suffix}", bm_hub, mats["wheel_nut"], parent=wheel_pivot, col=col)

    # 3. Ventilated carbon brake disc (rotates with wheel)
    bm_disc = bmesh.new()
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
    create_mesh_object(f"Brake_Disc_{suffix}", bm_disc, mats["brake_disc"], parent=wheel_pivot, col=col)

    # 4. Knuckle-mounted 6-piston brake caliper (parented to Steer_* or Susp_*, NEVER rotating with Wheel_*!)
    bm_cal = bmesh.new()
    cal_x = -disc_r * 0.78
    add_box(bm_cal, (cal_x, disc_y, 0.025), (0.075, 0.068, 0.165))
    create_mesh_object(f"Brake_Caliper_{suffix}", bm_cal, mats["brake_caliper"], parent=caliper_parent, col=col)


def add_sidewall_lettering(spec, suffix, y, r, parent, col):
    curve = bpy.data.curves.new("txt", "FONT")
    curve.body, curve.size, curve.align_x, curve.align_y = "SLICK GT3", .042, "CENTER", "CENTER"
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
    mat.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (.75, .55, .03, 1)
    create_mesh_object(f"Sidewall_Text_{suffix}", bm, mat, parent=parent, col=col)
