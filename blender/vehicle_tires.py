"""High-detail 18-inch Formula 1 slick tyre geometry builder.

Wheel origin is at axle center (0, 0, 0). Bottom contact patch sits cleanly
at local Z = -wheel_radius so when mounted at Z = +wheel_radius, ground contact
is exactly Z = 0.000 in Blender -> Y = 0.000 in glTF.
"""

from __future__ import annotations

import math
from typing import Dict, List, Tuple

import bmesh
import bpy

from vehicle_base import create_mesh_object


def build_f1_tire_mesh(
    suffix: str,
    radius: float,
    width: float,
    mats: Dict[str, bpy.types.Material],
    parent: bpy.types.Object,
    col: bpy.types.Collection,
    radial_segments: int = 64,
    is_left: bool = True,
) -> bpy.types.Object:
    """Create rounded-shoulder 18-inch slick tyre + colored sidewall compound stripe."""
    rim_radius = radius * 0.635  # ~18-inch wheel on 720 mm OD F1 tyre
    hw = width * 0.5
    shoulder_r = 0.036

    # Closed cross-section profile in (r, y) going around tyre carcass
    prof: List[Tuple[float, float]] = [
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
        for r, y in prof:
            z = r * sa
            x = r * ca
            # Tiny realistic contact-patch flattening only at exact bottom
            if z < -radius + 0.002:
                z = -radius
            ring.append(bm.verts.new((x, y, z)))
        rings.append(ring)

    n_prof = len(prof)
    for i in range(radial_segments):
        r0 = rings[i]
        r1 = rings[(i + 1) % radial_segments]
        for j in range(n_prof):
            nj = (j + 1) % n_prof
            try:
                f = bm.faces.new((r0[j], r1[j], r1[nj], r0[nj]))
                # Material index 1 on sidewall stripe band
                if j in (1, 11):
                    f.material_index = 1
                else:
                    f.material_index = 0
            except ValueError:
                pass

    tire_obj = create_mesh_object(f"Tire_Mesh_{suffix}", bm, mats["tire_rubber"], parent=parent, col=col)
    if len(tire_obj.data.materials) < 2:
        tire_obj.data.materials.append(mats["tire_compound"])
    return tire_obj
