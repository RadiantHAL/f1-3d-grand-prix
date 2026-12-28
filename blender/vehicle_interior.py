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


def build_closed_cockpit_interior(
    spec,
    mats: Dict[str, bpy.types.Material],
    parent: bpy.types.Object,
    col: bpy.types.Collection,
    *,
    x_center: float,
    floor_z: float,
    roof_z: float,
    cabin_hw: float,
    is_rally: bool = False,
):
    """Build low-poly tubular rollcage, bucket seat(s) (+ co-driver for Rally), dashboard, helmet & steering wheel."""
    bm_in = bmesh.new()
    seat_y = -0.32 if is_rally else 0.28
    # Dashboard + center console + instrument binnacle
    dash_x = x_center + 0.38
    dash_z = floor_z + 0.22
    add_box(bm_in, (dash_x, 0.0, dash_z), (0.26, cabin_hw * 1.48, 0.16))
    add_box(bm_in, (x_center + 0.08, 0.0, floor_z + 0.08), (0.68, 0.18, 0.14))

    # Driver bucket seat (high-back racing shell + side bolsters)
    seat_ys = (-0.32, 0.32) if is_rally else (seat_y,)
    for sy in seat_ys:
        add_box(bm_in, (x_center - 0.18, sy, floor_z + 0.24), (0.12, 0.40, 0.46))
        add_box(bm_in, (x_center - 0.02, sy, floor_z + 0.05), (0.42, 0.38, 0.09))
        for side in (-1, 1):
            add_box(bm_in, (x_center - 0.10, sy + side * 0.20, floor_z + 0.20), (0.22, 0.05, 0.32))

    # Steering column shaft
    col_x0, col_x1 = dash_x - 0.06, x_center + 0.20
    col_z = min(roof_z - 0.26, dash_z + 0.04)
    ensure_cylinder_between(bm_in, (col_x0, seat_y, col_z - 0.02), (col_x1, seat_y, col_z), 0.016, 0.016, segments=8)
    cockpit_obj = create_mesh_object("Cockpit_Interior", bm_in, mats["cockpit_alcantara"], parent=parent, col=col)

    # Driver helmet (plus co-driver helmet in Rally)
    bm_helm = bmesh.new()
    hz = min(roof_z - 0.17, floor_z + 0.48)
    for sy in seat_ys:
        ensure_cylinder_between(bm_helm, (x_center - 0.08, sy, hz - 0.10), (x_center - 0.08, sy, hz + 0.06), 0.105, 0.098, segments=12)
    create_mesh_object("Driver_Helmet", bm_helm, mats["helmet"], parent=cockpit_obj, col=col)

    # Clean low-poly tubular FIA roll cage
    bm_cage = bmesh.new()
    top_z = roof_z - 0.09
    w_low = cabin_hw * 0.88
    w_top = cabin_hw * 0.72
    x_rear, x_front = x_center - 0.38, x_center + 0.34
    for s in (-1, 1):
        # Main hoop & A-pillar legs
        ensure_cylinder_between(bm_cage, (x_rear, s * w_low, floor_z - 0.04), (x_rear, s * w_top, top_z), 0.019, 0.019, segments=6)
        ensure_cylinder_between(bm_cage, (x_front + 0.10, s * w_low, floor_z - 0.02), (x_front - 0.06, s * w_top, top_z), 0.018, 0.018, segments=6)
        # Roof cant rail
        ensure_cylinder_between(bm_cage, (x_rear, s * w_top, top_z), (x_front - 0.06, s * w_top, top_z), 0.017, 0.017, segments=6)
        # Rear diagonal stay
        ensure_cylinder_between(bm_cage, (x_rear, s * w_top, top_z), (x_rear - 0.38, s * (w_low * 0.78), floor_z + 0.08), 0.016, 0.016, segments=6)
    # Crossbars & X-brace behind seats
    ensure_cylinder_between(bm_cage, (x_rear, -w_top, top_z), (x_rear, w_top, top_z), 0.018, 0.018, segments=6)
    ensure_cylinder_between(bm_cage, (x_front - 0.06, -w_top, top_z), (x_front - 0.06, w_top, top_z), 0.017, 0.017, segments=6)
    ensure_cylinder_between(bm_cage, (x_rear, -w_low, floor_z + 0.04), (x_rear, w_top, top_z - 0.04), 0.016, 0.016, segments=6)
    ensure_cylinder_between(bm_cage, (x_rear, w_low, floor_z + 0.04), (x_rear, -w_top, top_z - 0.04), 0.016, 0.016, segments=6)
    create_mesh_object("Roll_Cage", bm_cage, mats["carbon_matte"], parent=cockpit_obj, col=col)

    # Rigged Steering_Wheel pivot
    steer_pivot = create_empty("Steering_Wheel", location=(col_x1, seat_y, col_z), parent=parent, col=col, display_size=0.06)
    bm_sw = bmesh.new()
    if is_rally:
        # Round deep-dish rally steering wheel
        n = 14
        r = 0.145
        for i in range(n):
            a0 = math.tau * i / n
            a1 = math.tau * (i + 1) / n
            ensure_cylinder_between(
                bm_sw,
                (0.0, r * math.cos(a0), r * math.sin(a0)),
                (0.0, r * math.cos(a1), r * math.sin(a1)),
                0.015,
                0.015,
                segments=6,
            )
        add_box(bm_sw, (0.0, 0.0, 0.0), (0.016, r * 1.9, 0.032))
    else:
        # Modern GT butterfly yoke
        for y, z, dy, dz in ((0.0, 0.06, 0.26, 0.028), (0.0, -0.06, 0.22, 0.028), (-0.13, 0.0, 0.032, 0.145), (0.13, 0.0, 0.032, 0.145)):
            add_box(bm_sw, (0.0, y, z), (0.022, dy, dz))
    create_mesh_object("Steering_Wheel_Mesh", bm_sw, mats["carbon"], parent=steer_pivot, col=col)

    return cockpit_obj, steer_pivot
