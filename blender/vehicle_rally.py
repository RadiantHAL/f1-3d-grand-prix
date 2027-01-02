"""1:1 Rally1 / Rally2 / Rally3 / Rally4 / Group A / Group B vehicle builder (meters).

Continuous Catmull-Rom lofted bodywork with smooth wheel-arch cutouts, boxed widebody
flares, authentic 3-box sedans, boxy hot-hatches, low-slung Group B wedges, roof air
scoop, flexible rubber mudflaps, front skid/sump guard, detachable 4-lamp rally light
pod, shared FIA rollcage + driver/co-driver interior, and crisp 2048x2048 UV liveries.
"""

from __future__ import annotations

import math
import os
from typing import Dict, List, Tuple

import bmesh
import bpy
from mathutils import Vector
from mathutils.bvhtree import BVHTree

from vehicle_base import (
    create_empty,
    create_mesh_object,
    ensure_cylinder_between,
)
from vehicle_config import RallyCarSpec
from vehicle_geometry import add_box, add_extruded_airfoil, add_plate_strip
from vehicle_interior import build_closed_cockpit_interior
from vehicle_lighting import build_closed_cockpit_lighting


def _interp(pts: List[Tuple[float, float]], t: float) -> float:
    if t <= pts[0][0]:
        return pts[0][1]
    for (a, va), (b, vb) in zip(pts, pts[1:]):
        if t <= b:
            k = (t - a) / (b - a)
            return va + (vb - va) * k * k * (3.0 - 2.0 * k)
    return pts[-1][1]


def _rally_shape(spec: RallyCarSpec):
    """Return (belt_pts, cab_tuple, width_pts, tail_style, hl_style, flare_amt, nose_bow, scoop_size)."""
    style = spec.body_style
    cid = spec.id
    h = spec.height
    if style == "wedge_classic":
        if "stratos" in cid:
            return (
                [(0.0, 0.72), (0.18, 0.80), (0.40, 0.78), (0.72, 0.62), (0.90, 0.44), (1.0, 0.28)],
                (0.70, 0.54, 0.36, 0.16),
                [(0.0, 0.90), (0.22, 1.01), (0.48, 0.92), (0.76, 0.98), (1.0, 0.76)],
                "ring",
                "round_rally",
                0.055,
                0.24,
                (0.32, 0.22, 0.08),
            )
        if "037" in cid:
            return (
                [(0.0, 0.76), (0.18, 0.84), (0.44, 0.78), (0.74, 0.64), (0.92, 0.48), (1.0, 0.30)],
                (0.68, 0.52, 0.34, 0.18),
                [(0.0, 0.96), (0.22, 1.02), (0.48, 0.92), (0.76, 1.00), (1.0, 0.86)],
                "rect_classic" if False else "slim",
                "round_rally",
                0.068,
                0.12,
                (0.30, 0.18, 0.07),
            )
        # RS200 Group B
        return (
            [(0.0, 0.80), (0.20, 0.86), (0.46, 0.82), (0.76, 0.68), (0.93, 0.52), (1.0, 0.34)],
            (0.71, 0.55, 0.37, 0.19),
            [(0.0, 0.94), (0.22, 1.02), (0.48, 0.90), (0.76, 1.00), (1.0, 0.84)],
            "bar",
            "round_rally",
            0.065,
            0.16,
            (0.34, 0.20, 0.08),
        )
    if style == "sedan_box":
        # Authentic 3-box WRC / Group A sedans (Impreza, Evo VI/IX, Quattro S1, Celica GT-Four)
        if "quattro" in cid:
            return (
                [(0.0, 0.86), (0.16, 0.90), (0.34, 0.86), (0.64, 0.84), (0.92, 0.72), (1.0, 0.54)],
                (0.64, 0.50, 0.28, 0.14),
                [(0.0, 0.96), (0.22, 1.03), (0.48, 0.93), (0.76, 1.03), (1.0, 0.92)],
                "bar",
                "rect_classic",
                0.090,
                0.08,
                (0.32, 0.20, 0.07),
            )
        if "celica" in cid:
            return (
                [(0.0, 0.82), (0.16, 0.86), (0.34, 0.82), (0.66, 0.76), (0.90, 0.60), (1.0, 0.42)],
                (0.66, 0.51, 0.31, 0.15),
                [(0.0, 0.93), (0.22, 1.01), (0.48, 0.91), (0.76, 1.00), (1.0, 0.84)],
                "slim",
                "round_rally",
                0.052,
                0.18,
                (0.32, 0.20, 0.07),
            )
        return (
            [(0.0, 0.88), (0.15, 0.92), (0.32, 0.88), (0.66, 0.84), (0.92, 0.70), (1.0, 0.52)],
            (0.66, 0.52, 0.28, 0.14),
            [(0.0, 0.94), (0.22, 1.02), (0.48, 0.92), (0.76, 1.02), (1.0, 0.88)],
            "slim",
            "rect_classic",
            0.068,
            0.12,
            (0.36, 0.22, 0.08),
        )
    if style == "crossover_rally1":
        # Puma Rally1 / MINI JCW WRC tall muscular crossover stance
        return (
            [(0.0, 0.92), (0.10, 0.98), (0.32, 0.95), (0.66, 0.90), (0.91, 0.74), (1.0, 0.54)],
            (0.68, 0.52, 0.12, 0.04),
            [(0.0, 0.95), (0.22, 1.03), (0.48, 0.94), (0.76, 1.03), (1.0, 0.88)],
            "vertical_rally",
            "blade",
            0.088,
            0.14,
            (0.40, 0.24, 0.095),
        )
    # Modern Rally1 / Rally2 / Rally3 / Rally4 & Group B hot-hatches
    is_r1 = spec.spec_class == "Rally1"
    is_grp_b = any(k in cid for k in ("delta_s4", "205_t16", "metro_6r4", "5_turbo", "delta_integrale"))
    flare = 0.092 if (is_r1 or is_grp_b) else (0.068 if spec.spec_class == "Rally2" else 0.048)
    hl_s = "rect_classic" if is_grp_b else ("blade" if spec.year >= 2018 else "rect_classic")
    return (
        [(0.0, 0.88), (0.10, 0.94), (0.34, 0.92), (0.66, 0.86), (0.92, 0.70), (1.0, 0.50)],
        (0.68, 0.53, 0.10, 0.03),
        [(0.0, 0.94), (0.22, 1.03), (0.48, 0.92), (0.76, 1.03), (1.0, 0.88)],
        "hatch_wing",
        hl_s,
        flare,
        0.13,
        (0.38, 0.22, 0.085),
    )


def build_rally_vehicle(
    spec: RallyCarSpec,
    mats: Dict[str, bpy.types.Material],
    chassis_root: bpy.types.Object,
    col: bpy.types.Collection,
) -> None:
    L, W, H, rh, wr = spec.length, spec.width, spec.height, spec.ride_height, spec.wheel_radius
    hl, hw = L * 0.5, W * 0.5
    half_wb = spec.wheelbase * 0.5
    axles = (-half_wb, half_wb)
    X = lambda t: -hl + L * t
    T = lambda x: (x + hl) / L

    belt_pts, cab, w_pts, tail_style, hl_style, flare_amt, bow_amt, scoop_sz = _rally_shape(spec)
    base_f, roof_f, roof_r, base_r = cab
    belt = lambda t: _interp(belt_pts, t)
    half = lambda t: hw * min(0.99, _interp(w_pts, t))

    def nose_k(x: float) -> float:
        return max(0.0, min(1.0, (x - (hl - 0.50)) / 0.50))

    def bow(x: float, y: float) -> float:
        return x - bow_amt * min(1.0, abs(y) / hw) ** 2.0 * nose_k(x)

    def smooth_pt(pts, f):
        f *= len(pts) - 1
        n = min(int(f), len(pts) - 2)
        p0, p1, p2, p3 = (Vector(pts[min(len(pts) - 1, max(0, n + o))]) for o in (-1, 0, 1, 2))
        q = f - n
        return 0.5 * (
            2.0 * p1
            + (p2 - p0) * q
            + (2.0 * p0 - 5.0 * p1 + 4.0 * p2 - p3) * q * q
            + (3.0 * p1 - p0 - 3.0 * p2 + p3) * q * q * q
        )

    # ── 1. Continuous Catmull-Rom Rally Body_Shell with boxed widebody wheel arches ──
    bm_body = bmesh.new()
    R_arch = wr * 1.18
    xs = [X(i / 120) for i in range(121)]
    xs += [a + e * R_arch * k for a in axles for e in (-1, 1) for k in (1.002, 0.995, 0.96)]
    xs = sorted(x for x in xs if -hl <= x <= hl)

    rows = []
    for x in xs:
        t = T(x)
        b_z = belt(t)
        w = half(t)
        arch = 0.0
        flare = 0.0
        for a in axles:
            u = (x - a) / R_arch
            if abs(u) < 1.0:
                arch = max(arch, wr + R_arch * 0.94 * math.sqrt(1.0 - u * u))
            flare = max(flare, math.exp(-((x - a) / (wr * 1.35)) ** 4))
        zb = max(rh + 0.02, arch)
        ww = min(hw - 0.004, w + flare_amt * flare * 0.55)
        shoulder = max(zb + 0.05, b_z - 0.04)
        # Boxed WRC rally flank profile
        ctrl = [
            (ww * 0.94, zb),
            (ww * 1.00, zb + (shoulder - zb) * 0.40),
            (ww * 0.99, shoulder),
            (ww * 0.88, b_z),
            (w * 0.65, b_z + 0.025),
            (w * 0.32, b_z + 0.042),
            (0.0, b_z + 0.048),
        ]
        pts = [smooth_pt(ctrl, k / 18) for k in range(19)]
        ring = [(p.x, max(p.y, rh + 0.02)) for p in pts]
        ring += [(-y, z) for y, z in reversed(ring[:-1])]
        rows.append([bm_body.verts.new((bow(x, y), y, z)) for y, z in ring])

    flank_faces = set()
    cols = len(rows[0])
    for a, b in zip(rows, rows[1:]):
        for k in range(cols - 1):
            f = bm_body.faces.new((a[k], a[k + 1], b[k + 1], b[k]))
            f.smooth = True
            if k < 8 or k >= cols - 9:
                flank_faces.add(f)
        # Close flat underbody strip between left & right sills so bumpers form solid closed rings
        bm_body.faces.new((a[-1], a[0], b[0], b[-1])).smooth = False

    # Solid flat closed front & rear bumper caps (radial shrink into closed loop, zero V-cutout)
    for row, is_front in ((rows[-1], True), (rows[0], False)):
        base = [v.co.copy() for v in row]
        zm = (min(p.z for p in base) + max(p.z for p in base)) * 0.5
        prev = row
        n_r = len(row)
        for j in range(1, 7):
            k = 1.0 - j / 7.0
            cur = []
            for p in base:
                y, z = p.y * k, zm + (p.z - zm) * k
                x = (bow(hl, y) + 0.012 * (1 - k * k)) if is_front else (-hl - 0.010 * (1 - k * k))
                cur.append(bm_body.verts.new((x, y, z)))
            for i in range(n_r):
                ni = (i + 1) % n_r
                bm_body.faces.new((prev[i], prev[ni], cur[ni], cur[i])).smooth = True
            prev = cur
        bm_body.faces.new(prev)

    # Greenhouse roof shell joined cleanly into Body_Shell
    def cab_z(t: float) -> float:
        return _interp([(base_r, belt(base_r)), (roof_r, H), (roof_f, H - 0.012), (base_f, belt(base_f))], t)

    def cab_w(t: float) -> float:
        return half(t) * _interp([(base_r, 0.78), (roof_r, 0.74), (roof_f, 0.74), (base_f, 0.84)], t)

    roof_ts = [roof_r + (roof_f - roof_r) * i / 8 for i in range(9)]
    r_rows = []
    for t in roof_ts:
        cw = cab_w(t)
        cz = cab_z(t)
        r_ring = [
            bm_body.verts.new((X(t), cw * (1.0 - 2.0 * j / 10.0), cz - 0.035 + 0.035 * math.sin(math.pi * j / 10.0)))
            for j in range(11)
        ]
        r_rows.append(r_ring)
    for a, b in zip(r_rows, r_rows[1:]):
        for i in range(10):
            bm_body.faces.new((a[i], a[i + 1], b[i + 1], b[i])).smooth = True

    if spec.roof_scoop:
        sx = X((roof_r + roof_f) * 0.52)
        add_box(bm_body, (sx, 0.0, H + scoop_sz[2] * 0.42), scoop_sz)

    # Rally wing mirrors
    for s in (-1, 1):
        mx = X(base_f - 0.05)
        my = s * min(hw - 0.055, half(base_f) * 0.90)
        mz = belt(base_f) + 0.14
        add_box(bm_body, (mx, my, mz), (0.14, 0.12, 0.08))
        ensure_cylinder_between(bm_body, (mx, s * half(base_f) * 0.78, belt(base_f) + 0.03), (mx, my, mz - 0.02), 0.014, 0.012, segments=6)

    # Explicit "UVMap" matching 2048x2048 Rally livery atlas
    bmesh.ops.recalc_face_normals(bm_body, faces=bm_body.faces[:])
    uv = bm_body.loops.layers.uv.get("UVMap") or bm_body.loops.layers.uv.new("UVMap")
    for f in bm_body.faces:
        side = f in flank_faces
        right = f.calc_center_median().y < 0.0
        for loop in f.loops:
            x, y, z = loop.vert.co
            if side:
                u = 0.5 + (1.0 if right else -1.0) * (x / L)
                v = (0.25 if right else 0.0) + min(0.995, max(0.005, z / 1.60)) * 0.25
            else:
                u = 0.5 + (x / L)
                v = 0.5 + (min(1.0, max(-1.0, y / hw)) * 0.5 + 0.5) * 0.5
            loop[uv].uv = (min(0.998, max(0.002, u)), min(0.998, max(0.002, v)))

    bvh = BVHTree.FromBMesh(bm_body)
    body_obj = create_mesh_object("Body_Shell", bm_body, mats["livery"], parent=chassis_root, col=col, ensure_uv=False)
    body_obj.data.polygons.foreach_set("use_smooth", [True] * len(body_obj.data.polygons))
    body_obj.data.set_sharp_from_angle(angle=math.radians(38))

    # ── 2. Dark matte rally trim: front grille, hood louvers, window pillars, tow hooks ──
    bm_trim = bmesh.new()
    # Recessed grille & bumper intakes
    add_box(bm_trim, (hl - 0.025, 0.0, rh + 0.26), (0.06, W * 0.56, 0.22))
    for s in (-1, 1):
        add_box(bm_trim, (hl - 0.04, s * W * 0.34, rh + 0.16), (0.08, 0.26, 0.14))
        # Side skirt rocker protection
        add_box(bm_trim, (0.0, s * (hw * 0.96), rh + 0.04), (spec.wheelbase - wr * 2.1, 0.07, 0.09))
    # Hood extraction vent
    add_box(bm_trim, (X(base_f + 0.12), 0.0, belt(base_f + 0.12) + 0.03), (0.28, 0.44, 0.022))
    # Classic Subaru/Evo hood scoop bulge
    if any(k in spec.id for k in ("impreza", "lancer_evo", "celica", "205_t16")):
        add_box(bm_trim, (X(base_f + 0.14), 0.0, belt(base_f + 0.14) + 0.06), (0.34, 0.46, 0.075))
    create_mesh_object("Body_Trim", bm_trim, mats["carbon_matte"], parent=chassis_root, col=col)

    # Red tow hooks (front & rear)
    bm_tow = bmesh.new()
    add_box(bm_tow, (hl + 0.012, 0.34, rh + 0.16), (0.045, 0.045, 0.014))
    add_box(bm_tow, (-hl - 0.012, -0.34, rh + 0.18), (0.045, 0.045, 0.014))
    create_mesh_object("Tow_Hooks", bm_tow, mats["brake_caliper"], parent=chassis_root, col=col)

    # ── 3. Glass_Canopy — full tinted rally greenhouse ──
    bm_glass = bmesh.new()
    g_ts = [base_r + (base_f - base_r) * i / 18 for i in range(19)]
    g_rows = []
    for t in g_ts:
        cz = cab_z(t)
        cw = cab_w(t) * 1.02
        zb = max(rh + 0.30, belt(t) - 0.04)
        g_rows.append(
            [
                bm_glass.verts.new(
                    (
                        X(t),
                        cw * math.copysign(abs(math.cos(q)) ** 0.72, math.cos(q)),
                        zb + (cz - zb - 0.008) * abs(math.sin(q)) ** 0.55,
                    )
                )
                for q in [math.pi * i / 20 for i in range(21)]
            ]
        )
    for a, b in zip(g_rows, g_rows[1:]):
        for i in range(20):
            bm_glass.faces.new((a[i], a[i + 1], b[i + 1], b[i])).smooth = True
    create_mesh_object("Glass_Canopy", bm_glass, mats["glass_visor"], parent=chassis_root, col=col)

    # ── 4. Flexible rubber mudflaps (Body_Mudflaps) behind all 4 wheels (flush inside spec.width) ──
    if spec.mud_flaps:
        bm_flap = bmesh.new()
        flap_w = 0.24
        fy_f = min(hw - flap_w * 0.5 - 0.015, spec.front_track * 0.50)
        fy_r = min(hw - flap_w * 0.5 - 0.015, spec.rear_track * 0.50)
        for s in (-1, 1):
            add_box(bm_flap, (half_wb - wr - 0.08, s * fy_f, rh + 0.08), (0.022, flap_w, 0.26))
            add_box(bm_flap, (-half_wb - wr - 0.08, s * fy_r, rh + 0.08), (0.022, flap_w, 0.26))
        create_mesh_object("Body_Mudflaps", bm_flap, mats["tire_rubber"], parent=chassis_root, col=col)

    # ── 5. Detachable Aero_FrontWing (rally bumper lip/bash bar) & Aero_Diffuser (skid/sump guard) ──
    bm_fw = bmesh.new()
    add_box(bm_fw, (hl - 0.14, 0.0, rh + 0.04), (0.34, W * 0.94, 0.075))
    create_mesh_object("Aero_FrontWing", bm_fw, mats["carbon"], parent=chassis_root, col=col)

    bm_diff = bmesh.new()
    # Heavy aluminum/titanium front sump guard & flat gravel underbody
    add_box(bm_diff, (0.0, 0.0, rh + 0.008), (L * 0.80, W * 0.78, 0.028))
    add_box(bm_diff, (hl - 0.26, 0.0, rh + 0.05), (0.48, W * 0.54, 0.032))
    add_box(bm_diff, (-hl + 0.14, 0.0, rh + 0.11), (0.28, W * 0.62, 0.14))
    create_mesh_object("Aero_Diffuser", bm_diff, mats["titanium"], parent=chassis_root, col=col)

    # ── 5b. Authentic Rally Hardware (aero paddle mirrors, twin roof antennas, wipers, bonnet pins, intercooler slats) ──
    bm_rhw = bmesh.new()
    x_mir = X(roof_f + 0.08)
    z_mir = belt(roof_f + 0.08) + 0.09
    for s in (-1, 1):
        my = s * min(hw - 0.045, hw * 0.94)
        # Wide carbon Rally1 paddle mirrors or classic Group B/A pod mirrors
        mw_dim = 0.105 if spec.spec_class == "Rally1" else 0.082
        add_box(bm_rhw, (x_mir, my, z_mir), (0.125, mw_dim, 0.056))
        ensure_cylinder_between(bm_rhw, (x_mir + 0.01, s * (hw * 0.78), z_mir - 0.05), (x_mir, my, z_mir - 0.01), 0.011, 0.009, segments=6)
        # Twin roof telemetry/GPS whip antennas (kept within height budget)
        ensure_cylinder_between(bm_rhw, (X(roof_r) + 0.22, s * 0.12, H - 0.01), (X(roof_r) + 0.19, s * 0.12, H + 0.08), 0.005, 0.003, segments=6)
        # Twin parked windshield wipers
        ensure_cylinder_between(bm_rhw, (X(base_f - 0.02), s * 0.22, belt(base_f) + 0.02), (X(base_f - 0.09), s * 0.22 - 0.18, belt(base_f) + 0.14), 0.007, 0.006, segments=6)
        # Hood bonnet latch pins
        add_box(bm_rhw, (hl - 0.42, s * 0.44, belt(0.90) + 0.012), (0.045, 0.032, 0.014))
    # Front bumper intercooler grille slats
    for gz in (rh + 0.14, rh + 0.20, rh + 0.26):
        add_box(bm_rhw, (hl - 0.02, 0.0, gz), (0.04, W * 0.50, 0.012))
    create_mesh_object("Rally_Hardware", bm_rhw, mats["carbon_matte"], parent=chassis_root, col=col)

    # ── 6. Authentic Rear Rally Wing (Aero_RearWing + DRS_Flap) ──
    wing_span_h = W * 0.44
    is_roof = spec.body_style in ("hatchback_modern", "crossover_rally1")
    wing_z = (H - 0.07) if is_roof else (min(H - 0.12, belt(0.08) + 0.22) if spec.body_style == "sedan_box" else min(H - 0.10, belt(0.06) + 0.12))
    x_rw = -hl + (0.12 if is_roof else 0.18)

    bm_rw = bmesh.new()
    if spec.wing_style == "wedge_lip":
        add_box(bm_rw, (x_rw, 0.0, wing_z), (0.24, W * 0.82, 0.048))
    else:
        chord = 0.28 if spec.wing_style in ("wrc_box", "whale_tail") else 0.20
        add_extruded_airfoil(
            bm=bm_rw,
            y_stations=[-wing_span_h + 2.0 * wing_span_h * i / 14.0 for i in range(15)],
            chord_fn=lambda _y: chord,
            x_le_fn=lambda _y: x_rw + chord * 0.52,
            z_le_fn=lambda _y: wing_z,
            aoa_deg_fn=lambda _y: -12.0,
            thickness_ratio=0.14,
            camber=0.09,
            n_side=5,
        )
        # Multi-plane Rally1 box biplane lower element
        if spec.wing_style in ("wrc_box", "wrc_biplane"):
            add_extruded_airfoil(
                bm=bm_rw,
                y_stations=[-wing_span_h + 2.0 * wing_span_h * i / 10.0 for i in range(11)],
                chord_fn=lambda _y: 0.16,
                x_le_fn=lambda _y: x_rw + 0.14,
                z_le_fn=lambda _y: wing_z - 0.13,
                aoa_deg_fn=lambda _y: -8.0,
                thickness_ratio=0.12,
                camber=0.08,
                n_side=4,
            )
        ep_top = min(H + 0.055, wing_z + 0.10)
        ep_out = [
            (x_rw + 0.20, wing_z - 0.17),
            (x_rw + 0.18, ep_top),
            (x_rw - 0.18, ep_top),
            (x_rw - 0.16, wing_z - 0.17),
        ]
        for s in (-1, 1):
            add_plate_strip(bm_rw, ep_out, y_center=s * wing_span_h, thickness=0.020)
            ensure_cylinder_between(bm_rw, (x_rw + 0.12, s * 0.34, wing_z - 0.22), (x_rw + 0.04, s * 0.34, wing_z), 0.020, 0.016, segments=6)
    create_mesh_object("Aero_RearWing", bm_rw, mats["carbon" if spec.spec_class == "Rally1" else "paint_primary"], parent=chassis_root, col=col)

    drs_pivot = create_empty("DRS_Flap", location=(x_rw - 0.10, 0.0, wing_z + 0.02), parent=chassis_root, col=col, display_size=0.07)
    bm_drs = bmesh.new()
    add_box(bm_drs, (0.04, 0.0, 0.02), (0.085, wing_span_h * 1.88, 0.022))
    create_mesh_object("DRS_Flap_Mesh", bm_drs, mats["drs_flap"], parent=drs_pivot, col=col)

    # ── 7. Shared FIA Rollcage + Driver & Co-Driver Interior ──
    x_cab = X((roof_r + roof_f) * 0.5)
    build_closed_cockpit_interior(
        spec,
        mats,
        chassis_root,
        col,
        x_center=x_cab,
        floor_z=max(rh + 0.28, belt(0.5) - 0.16),
        roof_z=H,
        cabin_hw=cab_w(0.5),
        is_rally=True,
    )

    # ── 8. Shared Model-Specific Lighting + Optional Detachable 4-Lamp Hood Light Pod ──
    hl_z = belt(0.95) - 0.08
    pod_hit = bvh.ray_cast(Vector((hl - 0.32, 0.0, 2.5)), Vector((0.0, 0.0, -1.0)))[0]
    pod_z = (pod_hit.z + 0.085) if pod_hit else (belt(0.86) + 0.09)
    build_closed_cockpit_lighting(
        spec,
        mats,
        chassis_root,
        col,
        front_x=hl - 0.015,
        rear_x=-hl - 0.008,
        half_w=hw,
        hl_z=max(rh + 0.28, hl_z),
        tail_z=max(rh + 0.42, belt(0.05) - 0.08),
        tail_style=tail_style,
        aux_pod=spec.aux_lights,
        pod_x=hl - 0.26,
        pod_z=pod_z,
        headlight_style=hl_style,
        exhaust_pos=(-hl - 0.02, -0.26, rh + 0.14),
        rain_z=rh + 0.18,
    )

    # Load crisp 2048x2048 Rally PNG livery directly into mats["livery"]
    livery_png = os.path.join(os.path.dirname(os.path.abspath(__file__)), "liveries", "rally", f"{spec.id}.png")
    if os.path.exists(livery_png):
        tree = mats["livery"].node_tree
        pb = tree.nodes["Principled BSDF"]
        for link in list(tree.links):
            if link.to_socket.name == "Base Color":
                tree.links.remove(link)
        img = bpy.data.images.load(livery_png)
        img.name = f"Tex_{spec.id}_Livery"
        img.pack()
        tex = tree.nodes.new("ShaderNodeTexImage")
        tex.image = img
        tree.links.new(tex.outputs["Color"], pb.inputs["Base Color"])
        pb.inputs["Roughness"].default_value = spec.paint_roughness
        pb.inputs["Metallic"].default_value = spec.metallic_paint
        if "Coat Weight" in pb.inputs:
            pb.inputs["Coat Weight"].default_value = 0.85
            pb.inputs["Coat Roughness"].default_value = 0.06
