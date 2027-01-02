"""18-inch F1 tyre builder with 3 puncture states per wheel: Intact, Deflated, Shredded.

Wheel origin is at axle center (0, 0, 0). Intact contact patch sits cleanly at Z = -wheel_radius.
"""

from __future__ import annotations

import math
from typing import Dict, List, Tuple

import bmesh
import bpy

from vehicle_base import create_mesh_object


def _make_tire_geom(
    radius: float,
    width: float,
    mats: Dict[str, bpy.types.Material],
    radial_segments: int = 56,
    mode: str = "intact",
) -> Tuple[bmesh.types.BMesh, bool]:
    rim_radius = radius * 0.635
    hw = width * 0.5
    shoulder_r = 0.036

    if mode == "shredded":
        # Exposed carbon rim edge with jagged ripped rubber sidewall remnants
        prof: List[Tuple[float, float]] = [
            (rim_radius, -hw * 0.90),
            (rim_radius + 0.032, -hw * 0.98),
            (rim_radius + 0.068, -hw * 0.92),
            (rim_radius + 0.045, -hw * 0.72),
            (rim_radius + 0.025, 0.0),
            (rim_radius + 0.045, hw * 0.72),
            (rim_radius + 0.068, hw * 0.92),
            (rim_radius + 0.032, hw * 0.98),
            (rim_radius, hw * 0.90),
            (rim_radius - 0.01, hw * 0.80),
            (rim_radius - 0.01, -hw * 0.80),
        ]
    else:
        prof = [
            (rim_radius, -hw * 0.90),
            (rim_radius + 0.045, -hw * 0.99),
            (radius - shoulder_r * 1.4, -hw * 1.00),
            (radius - 0.012, -hw * 0.94),
            (radius, -hw * 0.80),
            (radius, -hw * 0.35),
            (radius, 0.0),
            (radius, hw * 0.35),
            (radius, hw * 0.80),
            (radius - 0.012, hw * 0.94),
            (radius - shoulder_r * 1.4, hw * 1.00),
            (rim_radius + 0.045, hw * 0.99),
            (rim_radius, hw * 0.90),
            (rim_radius - 0.01, hw * 0.80),
            (rim_radius - 0.01, -hw * 0.80),
        ]

    bm = bmesh.new()
    rings = []
    for i in range(radial_segments):
        ang = (2.0 * math.pi * i) / radial_segments
        ca = math.cos(ang)
        sa = math.sin(ang)
        ring = []
        shred_notch = 0.0
        if mode == "shredded":
            # Deterministic jagged carcass silhouette (repeating tear profile, zero random noise)
            shred_notch = 0.030 * math.sin(ang * 9.0) * math.cos(ang * 5.0)
        for j, (r, y) in enumerate(prof):
            rr = r + (shred_notch if (mode == "shredded" and 2 <= j <= 6) else 0.0)
            yy = y
            zz = rr * sa
            xx = rr * ca
            if mode == "intact":
                if zz < -radius + 0.002:
                    zz = -radius
            elif mode == "deflated":
                # Visibly flattened bottom sidewall (~32 mm drop) + lateral carcass bulge
                flat_z = -radius + 0.032
                if zz < flat_z:
                    squash = (flat_z - zz)
                    zz = flat_z
                    yy *= 1.0 + min(0.28, squash * 5.2)
            ring.append(bm.verts.new((xx, yy, zz)))
        rings.append(ring)

    n_prof = len(prof)
    for i in range(radial_segments):
        r0 = rings[i]
        r1 = rings[(i + 1) % radial_segments]
        for j in range(n_prof):
            nj = (j + 1) % n_prof
            try:
                f = bm.faces.new((r0[j], r1[j], r1[nj], r0[nj]))
                if mode != "shredded" and j in (1, 11):
                    if radial_segments >= 48:
                        # 3 crisp Pirelli-style circumferential compound arcs with ~18° rubber gaps
                        phase_deg = (i / radial_segments) * 360.0 % 120.0
                        f.material_index = 1 if phase_deg < 102.0 else 0
                    else:
                        f.material_index = 1
                else:
                    f.material_index = 0
            except ValueError:
                pass
    return bm, mode != "shredded"


def build_f1_tire_mesh(
    suffix: str,
    radius: float,
    width: float,
    mats: Dict[str, bpy.types.Material],
    parent: bpy.types.Object,
    col: bpy.types.Collection,
    radial_segments: int = 56,
    is_left: bool = True,
    build_puncture_states: bool = False,
) -> bpy.types.Object:
    """Create intact 18-inch slick tyre (+ optional deflated & shredded F1 puncture meshes)."""
    bm_intact, has_stripe = _make_tire_geom(radius, width, mats, radial_segments, mode="intact")
    tire_obj = create_mesh_object(f"Tire_Mesh_{suffix}", bm_intact, mats["tire_rubber"], parent=parent, col=col)
    if has_stripe and len(tire_obj.data.materials) < 2:
        tire_obj.data.materials.append(mats["tire_compound"])

    if build_puncture_states:
        bm_def, has_s2 = _make_tire_geom(radius, width, mats, 40, mode="deflated")
        def_obj = create_mesh_object(f"Tire_Deflated_{suffix}", bm_def, mats["tire_rubber"], parent=parent, col=col)
        if has_s2 and len(def_obj.data.materials) < 2:
            def_obj.data.materials.append(mats["tire_compound"])
        def_obj.hide_render = True

        bm_shr, _ = _make_tire_geom(radius, width, mats, 36, mode="shredded")
        shr_obj = create_mesh_object(f"Tire_Shredded_{suffix}", bm_shr, mats["damage_carbon"], parent=parent, col=col)
        shr_obj.hide_render = True

    return tire_obj
