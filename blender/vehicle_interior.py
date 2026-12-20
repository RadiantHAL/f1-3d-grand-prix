"""Open-wheel F1 cockpit interior, rigged Steering_Wheel, driver helmet & Glass_Canopy visor."""

from __future__ import annotations

import math
from typing import Dict, Tuple

import bmesh
import bpy

from vehicle_base import create_empty, create_mesh_object, ensure_cylinder_between
from vehicle_config import F1CarSpec
from vehicle_geometry import add_box


def build_cockpit_and_driver(
    spec: F1CarSpec,
    mats: Dict[str, bpy.types.Material],
    parent: bpy.types.Object,
    col: bpy.types.Collection,
) -> Tuple[bpy.types.Object, bpy.types.Object, bpy.types.Object]:
    """Build Cockpit_Interior, Glass_Canopy (helmet visor), and rigged Steering_Wheel."""
    # 1. Cockpit interior (recessed tub headrest, racing seat, harness, dashboard cowling, driver helmet/shoulders)
    bm_in = bmesh.new()
    # Carbon headrest surround
    add_box(bm_in, (-0.10, 0.0, 0.625), (0.34, 0.34, 0.14))
    # Molded seat back + bucket base
    add_box(bm_in, (-0.02, 0.0, 0.42), (0.28, 0.30, 0.28))
    add_box(bm_in, (0.24, 0.0, 0.26), (0.48, 0.28, 0.08))
    # 6-point harness straps
    for side in (-1, 1):
        add_box(bm_in, (0.14, side * 0.075, 0.47), (0.22, 0.045, 0.016))
    # Cockpit shoulders silhouette
    add_box(bm_in, (0.04, 0.0, 0.50), (0.20, 0.32, 0.12))
    # Dashboard cowling lip
    add_box(bm_in, (0.58, 0.0, 0.53), (0.14, 0.28, 0.09))
    # Steering column shaft
    ensure_cylinder_between(bm_in, (0.58, 0.0, 0.49), (0.44, 0.0, 0.505), 0.016, 0.016, segments=8)
    cockpit_obj = create_mesh_object("Cockpit_Interior", bm_in, mats["cockpit_alcantara"], parent=parent, col=col)

    # Driver helmet dome (rounded sphere-like shell added inside Cockpit_Interior's area)
    bm_helm = bmesh.new()
    bmesh.ops.create_uvsphere(bm_helm, u_segments=20, v_segments=14, radius=0.125)
    for v in bm_helm.verts:
        v.co.x = v.co.x * 1.12 + 0.03
        v.co.y = v.co.y * 0.94
        v.co.z = v.co.z * 0.98 + 0.655
    helmet_obj = create_mesh_object(f"{spec.id}_Helmet", bm_helm, mats["helmet"], parent=cockpit_obj, col=col)
    helmet_obj.name = "Driver_Helmet"

    # 2. Glass_Canopy — curved tinted helmet visor + tiny front aeroscreen deflector
    bm_glass = bmesh.new()
    bmesh.ops.create_uvsphere(bm_glass, u_segments=16, v_segments=10, radius=0.129)
    del_verts = [v for v in bm_glass.verts if v.co.x < 0.02 or v.co.z < -0.02 or v.co.z > 0.065]
    bmesh.ops.delete(bm_glass, geom=del_verts, context="VERTS")
    for v in bm_glass.verts:
        v.co.x = v.co.x * 1.10 + 0.032
        v.co.y = v.co.y * 0.96
        v.co.z = v.co.z * 0.96 + 0.658
    glass_obj = create_mesh_object("Glass_Canopy", bm_glass, mats["glass_visor"], parent=parent, col=col)

    # 3. Rigged Steering_Wheel pivot (rotates around forward X axis in Three.js)
    steer_pivot = create_empty("Steering_Wheel", location=(0.435, 0.0, 0.505), parent=parent, col=col, display_size=0.06)
    bm_sw = bmesh.new()
    # Butterfly plate body
    add_box(bm_sw, (0.0, 0.0, 0.0), (0.018, 0.24, 0.125))
    # Left & right ergonomic grips
    for side in (-1, 1):
        ensure_cylinder_between(bm_sw, (0.0, side * 0.125, -0.055), (0.0, side * 0.125, 0.055), 0.017, 0.017, segments=8)
    # 5 rotary dial knobs on face
    for dy, dz in ((-0.05, -0.025), (0.05, -0.025), (0.0, -0.038), (-0.075, 0.02), (0.075, 0.02)):
        ensure_cylinder_between(bm_sw, (-0.016, dy, dz), (-0.008, dy, dz), 0.011, 0.011, segments=8)
    create_mesh_object("Steering_Wheel_Mesh", bm_sw, mats["carbon"], parent=steer_pivot, col=col)

    # Glowing shift/telemetry LCD screen
    bm_lcd = bmesh.new()
    add_box(bm_lcd, (-0.011, 0.0, 0.018), (0.004, 0.085, 0.044))
    create_mesh_object("Steering_Wheel_LCD", bm_lcd, mats["lcd_screen"], parent=steer_pivot, col=col)

    return cockpit_obj, glass_obj, steer_pivot
