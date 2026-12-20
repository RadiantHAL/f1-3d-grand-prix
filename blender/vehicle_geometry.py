"""Lofting, airfoil extrusion, and curved surface geometry helpers.

Provides clean quad topology for smooth F1 bodywork, sculpted sidepods,
multi-element wings, and curved aerodynamic endplates.
"""

from __future__ import annotations

import math
from typing import Callable, List, Sequence, Tuple

import bmesh


Point3 = Tuple[float, float, float]


def add_lofted_tube(
    bm: bmesh.types.BMesh,
    sections: Sequence[Sequence[Point3]],
    closed_profile: bool = True,
    cap_start: bool = True,
    cap_end: bool = True,
) -> List[bmesh.types.BMFace]:
    """Loft a smooth quad mesh through a list of cross-section rings."""
    if len(sections) < 2:
        return []
    n_pts = len(sections[0])
    rings = [[bm.verts.new(p) for p in sec] for sec in sections]
    faces: List[bmesh.types.BMFace] = []

    limit = n_pts if closed_profile else n_pts - 1
    for s in range(len(rings) - 1):
        r0 = rings[s]
        r1 = rings[s + 1]
        for i in range(limit):
            ni = (i + 1) % n_pts
            try:
                f = bm.faces.new((r0[i], r1[i], r1[ni], r0[ni]))
                faces.append(f)
            except ValueError:
                pass

    if closed_profile and cap_start:
        try:
            faces.append(bm.faces.new(list(reversed(rings[0]))))
        except ValueError:
            pass
    if closed_profile and cap_end:
        try:
            faces.append(bm.faces.new(rings[-1]))
        except ValueError:
            pass
    return faces


def rounded_rect_ring(
    x: float,
    y_center: float,
    z_bottom: float,
    z_top: float,
    half_width: float,
    corner_pow: float = 2.6,
    n_pts: int = 24,
    top_taper: float = 0.85,
    bottom_taper: float = 0.92,
) -> List[Point3]:
    """Superellipse cross-section ring in the YZ plane at station X."""
    z_mid = 0.5 * (z_bottom + z_top)
    hz = max(0.005, 0.5 * (z_top - z_bottom))
    pts: List[Point3] = []
    for i in range(n_pts):
        ang = (2.0 * math.pi * i) / n_pts
        ca = math.cos(ang)
        sa = math.sin(ang)
        sy = math.copysign(abs(ca) ** (2.0 / corner_pow), ca)
        sz = math.copysign(abs(sa) ** (2.0 / corner_pow), sa)
        taper = 1.0
        if sz > 0:
            taper = 1.0 + (top_taper - 1.0) * sz
        else:
            taper = 1.0 + (bottom_taper - 1.0) * (-sz)
        y = y_center + sy * half_width * taper
        z = z_mid + sz * hz
        pts.append((x, y, z))
    return pts


def airfoil_points_2d(
    chord: float,
    thickness: float,
    camber: float = 0.08,
    n_side: int = 10,
) -> List[Tuple[float, float]]:
    """Generate a closed cambered racing airfoil profile in (x_local, z_local).

    Leading edge at x=0, trailing edge at x=-chord.
    """
    pts: List[Tuple[float, float]] = []
    # Upper surface: LE -> TE
    for i in range(n_side + 1):
        t = 0.5 * (1.0 - math.cos(math.pi * i / n_side))  # cosine clustering
        yt = 5.0 * thickness * (
            0.2969 * math.sqrt(max(t, 0.0))
            - 0.1260 * t
            - 0.3516 * t * t
            + 0.2843 * t ** 3
            - 0.1036 * t ** 4
        )
        yc = camber * chord * 4.0 * t * (1.0 - t)
        pts.append((-t * chord, yc + yt))
    # Lower surface: TE -> LE
    for i in range(n_side - 1, 0, -1):
        t = 0.5 * (1.0 - math.cos(math.pi * i / n_side))
        yt = 5.0 * thickness * (
            0.2969 * math.sqrt(max(t, 0.0))
            - 0.1260 * t
            - 0.3516 * t * t
            + 0.2843 * t ** 3
            - 0.1036 * t ** 4
        )
        yc = camber * chord * 4.0 * t * (1.0 - t)
        pts.append((-t * chord, yc - yt))
    return pts


def add_extruded_airfoil(
    bm: bmesh.types.BMesh,
    y_stations: Sequence[float],
    chord_fn: Callable[[float], float],
    x_le_fn: Callable[[float], float],
    z_le_fn: Callable[[float], float],
    aoa_deg_fn: Callable[[float], float],
    thickness_ratio: float = 0.14,
    camber: float = 0.11,
    n_side: int = 8,
) -> List[bmesh.types.BMFace]:
    """Build a multi-station swept/twisted wing element along the span (Y)."""
    sections: List[List[Point3]] = []
    for y in y_stations:
        c = chord_fn(y)
        x0 = x_le_fn(y)
        z0 = z_le_fn(y)
        aoa = math.radians(aoa_deg_fn(y))
        ca, sa = math.cos(aoa), math.sin(aoa)
        prof = airfoil_points_2d(c, c * thickness_ratio, camber=camber, n_side=n_side)
        ring: List[Point3] = []
        for lx, lz in prof:
            # Negative aoa lifts trailing edge (downforce orientation)
            rx = lx * ca - lz * sa
            rz = lx * sa + lz * ca
            ring.append((x0 + rx, y, z0 + rz))
        sections.append(ring)
    return add_lofted_tube(bm, sections, closed_profile=True, cap_start=True, cap_end=True)


def add_plate_strip(
    bm: bmesh.types.BMesh,
    outline_xz: Sequence[Tuple[float, float]],
    y_center: float,
    thickness: float,
    y_curve_fn: Callable[[float, float], float] | None = None,
) -> List[bmesh.types.BMFace]:
    """Build a clean beveled/thickened aerodynamic endplate in XZ extruded along Y."""
    ht = thickness * 0.5
    inner: List[bmesh.types.BMVert] = []
    outer: List[bmesh.types.BMVert] = []
    for x, z in outline_xz:
        dy = y_curve_fn(x, z) if y_curve_fn is not None else 0.0
        inner.append(bm.verts.new((x, y_center - ht + dy, z)))
        outer.append(bm.verts.new((x, y_center + ht + dy, z)))

    faces: List[bmesh.types.BMFace] = []
    n = len(outline_xz)
    for i in range(n):
        ni = (i + 1) % n
        try:
            faces.append(bm.faces.new((inner[i], inner[ni], outer[ni], outer[i])))
        except ValueError:
            pass
    try:
        faces.append(bm.faces.new(list(reversed(inner))))
        faces.append(bm.faces.new(outer))
    except ValueError:
        pass
    return faces


def add_box(
    bm: bmesh.types.BMesh,
    center: Point3,
    size: Point3,
) -> None:
    cx, cy, cz = center
    hx, hy, hz = size[0] * 0.5, size[1] * 0.5, size[2] * 0.5
    vs = [
        bm.verts.new((cx - hx, cy - hy, cz - hz)),
        bm.verts.new((cx + hx, cy - hy, cz - hz)),
        bm.verts.new((cx + hx, cy + hy, cz - hz)),
        bm.verts.new((cx - hx, cy + hy, cz - hz)),
        bm.verts.new((cx - hx, cy - hy, cz + hz)),
        bm.verts.new((cx + hx, cy - hy, cz + hz)),
        bm.verts.new((cx + hx, cy + hy, cz + hz)),
        bm.verts.new((cx - hx, cy + hy, cz + hz)),
    ]
    quads = [
        (0, 3, 2, 1),
        (4, 5, 6, 7),
        (0, 1, 5, 4),
        (2, 3, 7, 6),
        (0, 4, 7, 3),
        (1, 2, 6, 5),
    ]
    for q in quads:
        try:
            bm.faces.new([vs[i] for i in q])
        except ValueError:
            pass
