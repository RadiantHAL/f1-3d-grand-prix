"""Real pull-rod / push-rod double-wishbone Formula 1 suspension builder."""

from __future__ import annotations

from typing import Dict, Tuple

import bmesh
import bpy

from vehicle_base import create_mesh_object, ensure_cylinder_between
from vehicle_config import F1CarSpec


def build_suspension_arms(
    spec: F1CarSpec,
    corner: str,
    wheel_pos: Tuple[float, float, float],
    mats: Dict[str, bpy.types.Material],
    parent: bpy.types.Object,
    col: bpy.types.Collection,
) -> bpy.types.Object:
    """Create aerodynamic wishbone arms, push/pull-rod strut, track rod, and hub upright."""
    wx, wy, wz = wheel_pos
    is_front = corner.startswith("F")
    side = -1.0 if corner.endswith("L") else 1.0
    layout = spec.front_suspension if is_front else spec.rear_suspension

    # Anchor coordinates expressed relative to corner's Susp_* pivot at wheel_pos!
    # Deeply embedded inside monocoque (front) and narrow coke-bottle gearbox (rear).
    inboard_y = -wy + side * (0.09 if is_front else 0.05)
    bm = bmesh.new()

    # Hub upright housing
    ensure_cylinder_between(bm, (0.0, -side * 0.05, -0.14), (0.0, -side * 0.05, 0.14), 0.036, 0.030, segments=10)

    # Upper double wishbone (flattened aero carbon arms)
    u_out = (0.0, -side * 0.07, 0.11)
    ensure_cylinder_between(bm, (0.28, inboard_y, 0.12), u_out, 0.019, 0.015, segments=8, flatten_z=0.38)
    ensure_cylinder_between(bm, (-0.28, inboard_y, 0.11), u_out, 0.019, 0.015, segments=8, flatten_z=0.38)

    # Lower double wishbone
    l_out = (0.0, -side * 0.08, -0.12)
    ensure_cylinder_between(bm, (0.26, inboard_y, -0.14), l_out, 0.021, 0.017, segments=8, flatten_z=0.36)
    ensure_cylinder_between(bm, (-0.28, inboard_y, -0.15), l_out, 0.021, 0.017, segments=8, flatten_z=0.36)

    # Pull-rod vs Push-rod diagonal actuation strut
    if layout == "pullrod":
        ensure_cylinder_between(bm, (-0.06, -side * 0.08, 0.10), (-0.08, inboard_y, -0.16), 0.016, 0.016, segments=8)
    else:
        ensure_cylinder_between(bm, (-0.06, -side * 0.08, -0.11), (-0.08, inboard_y, 0.16), 0.016, 0.016, segments=8)

    # Steering track rod (front) or driveshaft + rear toe-link arm (rear)
    if is_front:
        ensure_cylinder_between(bm, (-0.11, -side * 0.09, -0.02), (-0.10, inboard_y, -0.03), 0.011, 0.011, segments=8)
    else:
        ensure_cylinder_between(bm, (0.0, -side * 0.04, 0.0), (0.0, inboard_y, 0.0), 0.022, 0.020, segments=10)
        ensure_cylinder_between(bm, (0.14, -side * 0.075, -0.06), (0.12, inboard_y, -0.07), 0.012, 0.012, segments=8)
    # Compact outboard upright clevis fairing
    ensure_cylinder_between(bm, (0.0, -side * 0.06, 0.08), (0.0, -side * 0.06, 0.14), 0.028, 0.024, segments=8)

    obj = create_mesh_object(f"suspension_arm_{corner}", bm, mats["carbon"], parent=parent, col=col)
    return obj
