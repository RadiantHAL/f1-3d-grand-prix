"""Continuous Catmull-Rom sculpted 1:1 2026 NASCAR Cup Series Next Gen builder.

Uses the same continuous curved skin architecture as vehicle_gt3.py (genuine
circular wheel-arch cutouts, flared muscular haunches, smooth curved greenhouse,
painted crowned roof, body-hugging nose bow & tail rake) — zero boxy slabs!

Metric real-world dimensions (1.0 unit = 1.0 m):
  Next Gen Cup: Length 4.912 m | Width 1.996 m | Height 1.280 m | Wheelbase 2.794 m.
Three distinct 2026 OEM silhouettes:
  - chevy:  2026 Chevrolet ZL1 Carbon Performance Package (swept nose, hood power dome)
  - ford:   2026 Ford Mustang Dark Horse (chiseled upright nose, twin nostrils, kicked deck)
  - toyota: 2026 Toyota Camry XSE (low hammerhead nose projection, sleek fastback taper)
  - ford_truck: 2026 Ford F-150 Craftsman Truck

Preserves all 12 required Chassis_Root nodes for verify_rig_hierarchy().
Coordinate convention (Blender Z-up, before export_yup=True):
  +X = forward, -X = rear, +Z = up, -Y = left, +Y = right, Z = 0.000 ground.
"""

from __future__ import annotations

import math
from typing import Dict, List, Tuple

import bmesh
import bpy
from mathutils import Vector

from vehicle_base import (
    create_empty,
    create_mesh_object,
    ensure_cylinder_between,
)
from vehicle_config import NascarCarSpec
from vehicle_geometry import add_box, add_lofted_tube, rounded_rect_ring


# Per-OEM continuous body shaping profiles (t runs 0.0=tail -> 1.0=nose)
_OEM_PROFILES = {
    "chevy": dict(
        deck=[(0.0, 0.80), (0.14, 0.87), (0.34, 0.89), (0.62, 0.85), (0.82, 0.77), (0.94, 0.66), (1.0, 0.52)],
        width=[(0.0, 0.90), (0.20, 1.00), (0.48, 0.95), (0.78, 1.00), (1.0, 0.88)],
        cab=(0.66, 0.53, 0.35, 0.14),   # (windshield base, roof front, roof rear, rear glass end)
        nose=(0.20, 2.3),               # (plan bow m, power)
        tail=(0.08, 0.04, 0.03),        # (plan round m, rake m, ducktail m)
        flank=(0.95, 0.36, 1.00, 0.78, 0.99, 0.92),
        glass=(0.76, 3.8, 0.98),
        hood_dome=0.042,
        nostrils=False,
        taper=0.12,
    ),
    "ford": dict(
        deck=[(0.0, 0.82), (0.12, 0.90), (0.33, 0.90), (0.60, 0.87), (0.84, 0.82), (0.96, 0.73), (1.0, 0.62)],
        width=[(0.0, 0.92), (0.20, 1.00), (0.48, 0.96), (0.78, 1.00), (1.0, 0.93)],
        cab=(0.65, 0.52, 0.35, 0.13),
        nose=(0.09, 3.8),
        tail=(0.05, -0.03, 0.055),
        flank=(0.96, 0.42, 1.00, 0.82, 1.00, 0.95),
        glass=(0.78, 4.6, 1.00),
        hood_dome=0.030,
        nostrils=True,
        taper=0.06,
    ),
    "toyota": dict(
        deck=[(0.0, 0.78), (0.15, 0.86), (0.35, 0.88), (0.64, 0.84), (0.84, 0.74), (0.95, 0.61), (1.0, 0.47)],
        width=[(0.0, 0.89), (0.20, 1.00), (0.48, 0.94), (0.78, 1.00), (1.0, 0.85)],
        cab=(0.68, 0.54, 0.36, 0.15),
        nose=(0.25, 1.9),
        tail=(0.11, 0.06, 0.025),
        flank=(0.94, 0.34, 0.99, 0.75, 0.99, 0.90),
        glass=(0.74, 3.4, 0.97),
        hood_dome=0.020,
        nostrils=False,
        taper=0.16,
    ),
    "ford_truck": dict(
        deck=[(0.0, 0.92), (0.20, 0.96), (0.44, 0.98), (0.66, 1.02), (0.86, 0.95), (0.96, 0.86), (1.0, 0.74)],
        width=[(0.0, 0.92), (0.22, 1.00), (0.50, 0.98), (0.78, 1.00), (1.0, 0.93)],
        cab=(0.64, 0.56, 0.36, 0.30),
        nose=(0.06, 4.0),
        tail=(0.02, 0.0, 0.02),
        flank=(0.97, 0.44, 1.00, 0.86, 1.00, 0.96),
        glass=(0.86, 5.0, 1.00),
        hood_dome=0.025,
        nostrils=False,
        taper=0.04,
    ),
}


def _interp(pts: List[Tuple[float, float]], t: float) -> float:
    if t <= pts[0][0]:
        return pts[0][1]
    for (a, va), (b, vb) in zip(pts, pts[1:]):
        if t <= b:
            return va + (vb - va) * (t - a) / max(b - a, 1e-6)
    return pts[-1][1]


def _assign_nascar_atlas_uv(
    mesh: bpy.types.Mesh,
    length: float,
    width: float,
    height: float,
) -> None:
    """Assign 3-zone Top + Left + Right UV atlas matching nascar_livery_gen.py.

    U in [0.00, 0.84], V in [0.70, 1.00]: LEFT side  (-Y, PIL y=0..614, upright)
    U in [0.00, 0.84], V in [0.30, 0.70]: TOP view   (PIL y=614..1434)
    U in [0.00, 0.84], V in [0.00, 0.30]: RIGHT side (+Y, PIL y=1434..2048, horiz-flipped upright)
    """
    if not mesh.loops:
        return
    uv_layer = mesh.uv_layers.get("UVMap") or mesh.uv_layers.new(name="UVMap")
    uv_data = uv_layer.data
    verts = mesh.vertices
    half_l = max(length * 0.5, 0.5)
    half_w = max(width * 0.5, 0.5)
    h_max = max(height, 0.8)

    for poly in mesh.polygons:
        ny = poly.normal.y
        nz = poly.normal.z
        use_side = abs(ny) > abs(nz) * 0.90
        for li in poly.loop_indices:
            co = verts[mesh.loops[li].vertex_index].co
            u_norm = max(0.0, min(1.0, (co.x + half_l) / (2.0 * half_l)))
            u = u_norm * 0.838
            if use_side:
                z_norm = max(0.0, min(1.0, co.z / h_max))
                if ny < 0.0:
                    # Left side (-Y): belt/roof=high V (0.995), rocker=low V (0.705)
                    v = 0.705 + z_norm * 0.290
                else:
                    # Right side (+Y): belt/roof=high V (0.295), rocker=low V (0.005)
                    v = 0.005 + z_norm * 0.290
            else:
                y_norm = max(0.0, min(1.0, 0.5 - (co.y / (2.0 * half_w))))
                v = 0.305 + y_norm * 0.390
            uv_data[li].uv = (u, v)


def _create_curved_fascia_decal(
    name: str,
    x_fn,
    half_w: float,
    z_bot: float,
    z_top: float,
    facing_front: bool,
    u0: float,
    u1: float,
    v0: float,
    v1: float,
    mat: bpy.types.Material,
    parent: bpy.types.Object,
    col: bpy.types.Collection,
) -> bpy.types.Object:
    """Create a body-hugging curved OEM fascia decal panel matching bow()/back()."""
    bm = bmesh.new()
    segs_u, segs_v = 20, 8
    grid = []
    offset = 0.016 if facing_front else -0.016
    for iv in range(segs_v + 1):
        tv = iv / segs_v
        z = z_bot + (z_top - z_bot) * tv
        row = []
        for iu in range(segs_u + 1):
            tu = iu / segs_u
            # Left (-Y) -> Right (+Y) when facing front
            y = (tu * 2.0 - 1.0) * half_w
            x = x_fn(y, z) + offset
            row.append(bm.verts.new((x, y, z)))
        grid.append(row)

    uv_layer = bm.loops.layers.uv.new("UVMap")
    for iv in range(segs_v):
        tv0, tv1 = iv / segs_v, (iv + 1) / segs_v
        for iu in range(segs_u):
            tu0, tu1 = iu / segs_u, (iu + 1) / segs_u
            v_bl = grid[iv][iu]
            v_br = grid[iv][iu + 1]
            v_tr = grid[iv + 1][iu + 1]
            v_tl = grid[iv + 1][iu]
            if facing_front:
                f = bm.faces.new((v_bl, v_br, v_tr, v_tl))
                uvs = (
                    (u0 + (u1 - u0) * tu0, v0 + (v1 - v0) * tv0),
                    (u0 + (u1 - u0) * tu1, v0 + (v1 - v0) * tv0),
                    (u0 + (u1 - u0) * tu1, v0 + (v1 - v0) * tv1),
                    (u0 + (u1 - u0) * tu0, v0 + (v1 - v0) * tv1),
                )
            else:
                f = bm.faces.new((v_br, v_bl, v_tl, v_tr))
                uvs = (
                    (u0 + (u1 - u0) * tu1, v0 + (v1 - v0) * tv0),
                    (u0 + (u1 - u0) * tu0, v0 + (v1 - v0) * tv0),
                    (u0 + (u1 - u0) * tu0, v0 + (v1 - v0) * tv1),
                    (u0 + (u1 - u0) * tu1, v0 + (v1 - v0) * tv1),
                )
            f.smooth = True
            for loop, uv in zip(f.loops, uvs):
                loop[uv_layer].uv = uv

    return create_mesh_object(name, bm, mat, parent=parent, col=col, smooth=True, ensure_uv=False)


def build_nascar_vehicle(
    spec: NascarCarSpec,
    mats: Dict[str, bpy.types.Material],
    chassis_root: bpy.types.Object,
    col: bpy.types.Collection,
) -> None:
    L, W, H = spec.length, spec.width, spec.height
    hl, hw = L * 0.5, W * 0.5
    rh = spec.ride_height
    wr = spec.wheel_radius
    is_truck = spec.body_style == "truck"
    oem = getattr(spec, "oem", "chevy")
    if oem not in _OEM_PROFILES:
        oem = "chevy"
    prof = _OEM_PROFILES[oem]
    spoiler_preset = getattr(spec, "spoiler_preset", "intermediate")

    X = lambda t: -hl + L * t
    deck_raw = lambda t: _interp(prof["deck"], t)
    smooth_deck = lambda t: sum(deck_raw(min(1.0, max(0.0, t + d / 100.0))) for d in range(-4, 5)) / 9.0
    half_w_at = lambda t: hw * min(0.992, _interp(prof["width"], t))

    nose_amt, nose_pow = prof["nose"]
    t_round, t_rake, duck = prof["tail"]
    sill_k, lz, lk, uz, uk, sh_k = prof["flank"]
    g_taper, g_pow, g_width = prof["glass"]
    axles = (-spec.wheelbase * 0.5, spec.wheelbase * 0.5)

    def nose_blend(x: float) -> float:
        return min(1.0, max(0.0, (x - (hl - 0.62)) / 0.62))

    def bow_x(x: float, y: float) -> float:
        return x - nose_amt * (min(1.0, abs(y) / hw) ** nose_pow) * nose_blend(x)

    def back_x(x: float, y: float, z: float) -> float:
        w = max(0.0, 1.0 - (x + hl) / 0.55) ** 2
        return x + w * (t_round * (min(1.0, abs(y) / hw) ** 2.2) + t_rake * max(0.0, min(1.0, (z - 0.42) / 0.45)))

    # 1. Continuous Catmull-Rom Sculpted Body Skin (real wheel-arch cutouts + flared haunches)
    bm_body = bmesh.new()
    N, M = 104, 28
    rows = []
    flat = {}
    # Smooth continuous automotive front-corner rounding (no flat boxy wedge corner!)
    for i in range(N + 1):
        t = i / N
        x = X(t)
        end = max(0.0, 1.0 - min(x + hl, hl - x) / 0.36)
        round_end = 1.0 - 0.11 * end * end
        nb = nose_blend(x)
        d = smooth_deck(t) + duck * max(0.0, 1.0 - t / 0.08) - prof["taper"] * 0.24 * (nb ** 2.2)
        w = half_w_at(t) * round_end * (1.0 - prof["taper"] * 0.42 * (nb ** 2.2))

        arch, flare = 0.0, 0.0
        for a in axles:
            u = (x - a) / (wr * 1.13)
            if abs(u) < 1.0:
                arch = max(arch, wr + wr * 1.13 * math.sqrt(1.0 - u * u))
            flare = max(flare, math.exp(-((x - a) / (wr * 1.28)) ** 2))

        zb = max(rh + 0.024, arch)
        lift = wr * 2.18 * flare + (d - 0.04) * (1.0 - flare)
        shoulder = 0.5 * (lift + d - 0.04 + math.sqrt((lift - d + 0.04) ** 2 + 0.0018))
        ww = min(hw - 0.004, w + 0.040 * flare)

        hood_bump = prof["hood_dome"] * math.exp(-((t - 0.77) / 0.14) ** 2)
        ctrl = [
            (min(hw - 0.004, ww * sill_k), zb),
            (min(hw - 0.004, ww * lk), zb + (shoulder - zb) * lz),
            (min(hw - 0.004, ww * uk), zb + (shoulder - zb) * uz),
            (min(hw - 0.004, ww * sh_k), shoulder),
            (w * 0.78, shoulder + 0.004 - 0.025 * flare),
            (w * 0.54, d + 0.008),
            (w * 0.26, d + 0.024 + hood_bump * 0.8),
            (0.0, d + 0.032 + hood_bump),
        ]
        half_pts = []
        for k in range(M + 1):
            f = k / M * (len(ctrl) - 1)
            n_idx = min(int(f), len(ctrl) - 2)
            p0, p1, p2, p3 = (Vector(ctrl[min(len(ctrl) - 1, max(0, n_idx + o))]) for o in (-1, 0, 1, 2))
            q = f - n_idx
            v = 0.5 * (2.0 * p1 + (p2 - p0) * q + (2.0 * p0 - 5.0 * p1 + 4.0 * p2 - p3) * q * q + (3.0 * p1 - p0 - 3.0 * p2 + p3) * (q ** 3))
            half_pts.append((v.x, max(v.y, zb)))

        ring_pts = [(x, y, z) for y, z in half_pts] + [(x, -y, z) for y, z in reversed(half_pts[:-1])]
        row = []
        for vx, vy, vz in ring_pts:
            pz = vz
            # Subtle muscular NASCAR rear quarter haunches
            if not is_truck:
                pz += 0.042 * math.exp(-((abs(vy) - hw * 0.76) / 0.16) ** 2 - ((vx + hl * 0.50) / 0.44) ** 2)
            if prof["nostrils"] and vx > hl * 0.55 and vx < hl * 0.86:
                pz += 0.024 * math.exp(-((abs(vy) - 0.28) / 0.09) ** 2)
            vtx = bm_body.verts.new((back_x(bow_x(vx, vy), vy, pz), vy, pz))
            flat[vtx] = (vx, vy, vz)
            row.append(vtx)
        rows.append(row)

    for a, b in zip(rows, rows[1:]):
        for k in range(len(a) - 1):
            f = bm_body.faces.new((a[k], a[k + 1], b[k + 1], b[k]))
            f.smooth = True

    # Smooth curved stern cap
    stern = [flat[v] for v in rows[0]]
    sz = sum(p[2] for p in stern) / len(stern)
    prev = rows[0]
    for j in range(1, 9):
        k = 1.0 - j / 9.0
        cur = [
            bm_body.verts.new((back_x(-hl, y * k, sz + (v.co.z - sz) * k), y * k, sz + (v.co.z - sz) * k))
            for v, (_, y, _z) in zip(rows[0], stern)
        ]
        for i in range(len(cur) - 1):
            bm_body.faces.new((prev[i], cur[i], cur[i + 1], prev[i + 1])).smooth = True
        prev = cur
    bm_body.faces.new(prev)

    # Smooth curved nose cap
    front = [flat[v] for v in rows[-1]]
    zmid = (min(p[2] for p in front) + max(p[2] for p in front)) * 0.5
    prev_f = rows[-1]
    for j in range(1, 9):
        k = 1.0 - j / 9.0
        cur_f = [
            bm_body.verts.new((bow_x(hl, y * k), y * k, zmid + (z - zmid) * k))
            for _, y, z in front
        ]
        for i in range(len(cur_f) - 1):
            bm_body.faces.new((prev_f[i], prev_f[i + 1], cur_f[i + 1], cur_f[i])).smooth = True
        prev_f = cur_f
    bm_body.faces.new(prev_f)

    # Sculpted painted crowned roof integrated into Body_Shell (shows crisp roof #!)
    base_f, roof_f, roof_r, base_r = prof["cab"]
    def house(t: float) -> Tuple[float, float]:
        z = _interp([(base_r, smooth_deck(base_r)), (roof_r, H - 0.004), (roof_f, H - 0.016), (base_f, smooth_deck(base_f))], t)
        k = _interp([(base_r, 0.72), (roof_r, 0.74), (roof_f, 0.75), (base_f, 0.88)], t)
        return max(z, smooth_deck(t) + 0.014), k * g_width

    roof_ts = [roof_r + (roof_f - roof_r) * i / 10 for i in range(11)]
    roof_rings = [
        rounded_rect_ring(X(t), 0.0, H - 0.048, H - 0.002, half_w_at(t) * house(t)[1] * (g_taper + 0.04), corner_pow=g_pow, n_pts=28, top_taper=0.94, bottom_taper=0.98)
        for t in roof_ts
    ]
    add_lofted_tube(bm_body, roof_rings, closed_profile=True, cap_start=True, cap_end=True)

    bmesh.ops.recalc_face_normals(bm_body, faces=bm_body.faces[:])
    body_obj = create_mesh_object("Body_Shell", bm_body, mats["livery"], parent=chassis_root, col=col, smooth=True, ensure_uv=False)
    _assign_nascar_atlas_uv(body_obj.data, L, W, H)

    # 2. Sealed Carbon Undertray + Splitter + Wheel-Well Liners + Louvers + A-Post Flaps + Side Exhausts
    bm_fw = bmesh.new()
    # Stepped front splitter following nose curve slightly
    add_box(bm_fw, (hl - 0.14, 0.0, rh + 0.014), (0.34, W * 0.96, 0.026))
    add_box(bm_fw, (hl - 0.03, 0.0, rh + 0.008), (0.14, W * 0.90, 0.016))
    # Full sealed flat carbon undertray between axles
    add_box(bm_fw, (0.0, 0.0, rh + 0.018), (L * 0.80, W * 0.90, 0.024))
    # Inner dark wheel-well backing core (no see-through daylight under arches)
    add_box(bm_fw, (0.0, 0.0, rh + 0.24), (spec.wheelbase - wr * 2.15, W * 0.86, 0.42))
    for ax in axles:
        add_box(bm_fw, (ax, 0.0, wr + 0.08), (wr * 2.05, W * 0.62, wr * 1.15))

    if not is_truck:
        # Recessed carbon hood radiator louvers flanking hood sponsor
        for i in range(5):
            lx = hl * 0.42 + i * 0.075
            for sy in (-0.42, 0.42):
                add_box(bm_fw, (lx, sy, smooth_deck((lx + hl) / L) + 0.014), (0.042, 0.18, 0.014))
        # Mandatory 2026 A-post aero flaps on both windshield pillars
        for side in (-1.0, 1.0):
            ensure_cylinder_between(
                bm_fw,
                (X(base_f), side * half_w_at(base_f) * house(base_f)[1] * 0.95, smooth_deck(base_f) + 0.02),
                (X(roof_f), side * half_w_at(roof_f) * house(roof_f)[1] * 0.78, H - 0.028),
                0.016, 0.014, segments=6, flatten_z=0.35,
            )
            # C-pillar / B-pillar dark trims
            ensure_cylinder_between(
                bm_fw,
                (X(base_r), side * half_w_at(base_r) * house(base_r)[1] * 0.92, smooth_deck(base_r) + 0.02),
                (X(roof_r), side * half_w_at(roof_r) * house(roof_r)[1] * 0.78, H - 0.028),
                0.014, 0.012, segments=6,
            )
            # Recessed twin roof flap borders
            add_box(bm_fw, (-0.18, side * 0.25, H - 0.004), (0.34, 0.26, 0.008))
            # Sculpted side aero mirrors tucked inside width
            my = side * min(hw - 0.055, half_w_at(base_f) * 0.90)
            mz = smooth_deck(base_f) + 0.11
            add_box(bm_fw, (X(base_f) - 0.08, my, mz), (0.11, 0.09, 0.055))
            ensure_cylinder_between(bm_fw, (X(base_f) - 0.08, side * half_w_at(base_f) * 0.76, mz - 0.02), (X(base_f) - 0.08, my, mz), 0.012, 0.010, segments=6)

        # Rear-facing roof camera pod above rear glass
        add_box(bm_fw, (X(roof_r) - 0.04, 0.0, H - 0.012), (0.15, 0.10, 0.048))

    # Split side-exit exhaust booms embedded in both rocker panels
    for side in (-1.0, 1.0):
        add_box(bm_fw, (-0.06, side * (hw - 0.018), rh + 0.092), (0.38, 0.052, 0.058))
        add_box(bm_fw, (0.16, side * (hw - 0.018), rh + 0.092), (0.12, 0.058, 0.064))

    create_mesh_object("Aero_FrontWing", bm_fw, mats["carbon"], parent=chassis_root, col=col, smooth=False)

    # 3. Multi-Strake Underbody Rear Diffuser (7 vertical strakes)
    bm_diff = bmesh.new()
    add_box(bm_diff, (-hl + 0.30, 0.0, rh + 0.072), (0.60, W * 0.80, 0.12))
    for fy in (-0.66, -0.44, -0.22, 0.0, 0.22, 0.44, 0.66):
        add_box(bm_diff, (-hl + 0.18, fy, rh + 0.088), (0.46, 0.018, 0.152))
    create_mesh_object("Aero_Diffuser", bm_diff, mats["carbon_matte"], parent=chassis_root, col=col, smooth=False)

    # 4. Rear Decklid Clear Polycarbonate Spoiler (short_track / intermediate / superspeedway)
    if is_truck:
        spoiler_z, spoiler_h = 0.99, 0.20
    elif spoiler_preset == "short_track":
        spoiler_z, spoiler_h = 0.88, 0.10
    elif spoiler_preset == "superspeedway":
        spoiler_z, spoiler_h = 0.94, 0.185
    else:
        spoiler_z, spoiler_h = 0.91, 0.145

    bm_rw = bmesh.new()
    add_box(bm_rw, (-hl + 0.07, 0.0, spoiler_z - spoiler_h * 0.34), (0.042, W * 0.88, 0.028))
    for sy in (-0.70, -0.35, 0.0, 0.35, 0.70):
        ensure_cylinder_between(bm_rw, (-hl + 0.18, sy, spoiler_z - spoiler_h * 0.42), (-hl + 0.06, sy, spoiler_z + spoiler_h * 0.18), 0.010, 0.010, segments=6)
    create_mesh_object("Aero_RearWing", bm_rw, mats["carbon"], parent=chassis_root, col=col, smooth=False)

    drs_pivot = create_empty("DRS_Flap", location=(-hl + 0.055, 0.0, spoiler_z + spoiler_h * 0.12), parent=chassis_root, col=col, display_size=0.06)
    bm_drs = bmesh.new()
    add_box(bm_drs, (0.0, 0.0, spoiler_h * 0.22), (0.018, W * 0.88, spoiler_h * 0.92))
    create_mesh_object("DRS_Flap_Mesh", bm_drs, mats["glass_visor"], parent=drs_pivot, col=col, smooth=False)

    # 5. Smooth Sculpted Curved Greenhouse Canopy + Driver-Side Window Net
    ts_cab = [base_r + (base_f - base_r) * i / 22 for i in range(23)]
    bm_glass = bmesh.new()
    add_lofted_tube(
        bm_glass,
        [rounded_rect_ring(X(t), 0.0, smooth_deck(t) - 0.04, house(t)[0], half_w_at(t) * house(t)[1], corner_pow=g_pow, n_pts=28, top_taper=g_taper, bottom_taper=0.98) for t in ts_cab],
        closed_profile=True, cap_start=True, cap_end=True,
    )
    if not is_truck:
        # Driver-side window net mesh bars (-Y)
        for i in range(6):
            nx = -0.58 + i * 0.16
            ensure_cylinder_between(bm_glass, (nx, -hw * 0.78, 0.94), (nx, -hw * 0.72, 1.18), 0.007, 0.007, segments=4)
        for nz in (0.98, 1.06, 1.14):
            ensure_cylinder_between(bm_glass, (-0.60, -hw * 0.76, nz), (0.26, -hw * 0.76, nz), 0.007, 0.007, segments=4)
    create_mesh_object("Glass_Canopy", bm_glass, mats["glass_visor"], parent=chassis_root, col=col, smooth=True)

    # 6. Cockpit Interior, Visible Steel Tubular Roll Cage & Steering Wheel Pivot
    bm_int = bmesh.new()
    add_box(bm_int, (-0.06, 0.0, 0.68), (1.16, 1.24, 0.38))
    add_box(bm_int, (0.28, -0.34, 0.80), (0.12, 0.36, 0.22))
    for side in (-1.0, 1.0):
        ensure_cylinder_between(bm_int, (-0.34, side * 0.56, 0.62), (-0.22, side * 0.52, 1.21), 0.022, 0.022, segments=8)
        ensure_cylinder_between(bm_int, (0.58, side * 0.58, 0.82), (0.24, side * 0.52, 1.21), 0.022, 0.022, segments=8)
        ensure_cylinder_between(bm_int, (-0.22, side * 0.52, 1.21), (0.24, side * 0.52, 1.21), 0.020, 0.020, segments=8)
        ensure_cylinder_between(bm_int, (-0.34, side * 0.56, 0.66), (0.48, side * 0.58, 0.90), 0.018, 0.018, segments=6)
    ensure_cylinder_between(bm_int, (-0.22, -0.52, 1.21), (-0.22, 0.52, 1.21), 0.022, 0.022, segments=8)
    ensure_cylinder_between(bm_int, (0.24, -0.52, 1.21), (0.24, 0.52, 1.21), 0.022, 0.022, segments=8)
    ensure_cylinder_between(bm_int, (-0.22, -0.46, 1.19), (-0.98, 0.44, 0.84), 0.018, 0.018, segments=6)
    create_mesh_object("Cockpit_Interior", bm_int, mats["cockpit_alcantara"], parent=chassis_root, col=col, smooth=True)

    sw_pivot = create_empty("Steering_Wheel", location=(0.24, -0.34, 0.85), parent=chassis_root, col=col, display_size=0.05)
    bm_sw = bmesh.new()
    add_box(bm_sw, (0.0, 0.0, 0.0), (0.04, 0.28, 0.22))
    create_mesh_object("Steering_Wheel_Mesh", bm_sw, mats["carbon_matte"], parent=sw_pivot, col=col, smooth=False)

    # 7. Curved Body-Hugging OEM Front & Rear Fascia Decals (true 4:1 1024x256 aspect — zero squish!)
    import os
    liv_dir = os.path.join(os.path.dirname(os.path.abspath(__file__)), "liveries", "nascar")

    def _load_decal_mat(suffix: str, fallback: bpy.types.Material, rough: float = 0.22) -> bpy.types.Material:
        p = os.path.join(liv_dir, f"{spec.id}_{suffix}.png")
        if not os.path.exists(p):
            return fallback
        mat = bpy.data.materials.new(f"Mat_{spec.id}_{suffix}")
        mat.use_nodes = True
        nt = mat.node_tree
        bsdf = nt.nodes.get("Principled BSDF")
        tex = nt.nodes.new("ShaderNodeTexImage")
        img = bpy.data.images.load(p)
        img.name = f"Tex_{spec.id}_{suffix}"
        try:
            img.pack()
        except Exception:
            pass
        tex.image = img
        tex.extension = "EXTEND"
        if bsdf:
            nt.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
            bsdf.inputs["Roughness"].default_value = rough
            bsdf.inputs["Coat Weight"].default_value = 0.45
        return mat

    mat_front = _load_decal_mat("front", mats["livery"], rough=0.20)
    mat_rear = _load_decal_mat("rear", mats["livery"], rough=0.22)
    f_z_top = 0.70 if is_truck else (0.59 if oem == "ford" else (0.49 if oem == "toyota" else 0.53))
    front_half_w = hw * (0.80 if oem == "toyota" else 0.84)
    rear_half_w = hw * 0.84
    _create_curved_fascia_decal(
        "Headlights",
        x_fn=lambda y, _z: bow_x(hl, y),
        half_w=front_half_w,
        z_bot=rh + 0.05,
        z_top=f_z_top,
        facing_front=True,
        u0=0.0,
        u1=1.0,
        v0=0.0,
        v1=1.0,
        mat=mat_front,
        parent=chassis_root,
        col=col,
    )
    _create_curved_fascia_decal(
        "Brake_Lights",
        x_fn=lambda y, z: back_x(-hl, y, z),
        half_w=rear_half_w,
        z_bot=rh + 0.14,
        z_top=0.79,
        facing_front=False,
        u0=1.0,
        u1=0.0,
        v0=0.0,
        v1=1.0,
        mat=mat_rear,
        parent=chassis_root,
        col=col,
    )

    bm_rl = bmesh.new()
    add_box(bm_rl, (-hl + 0.02, 0.0, 0.34), (0.04, 0.08, 0.08))
    create_mesh_object("Rain_Light", bm_rl, mats["rain_light"], parent=chassis_root, col=col, smooth=False)

    # 2026 Next Gen Motorsport Hardware: twin hood cooling louvre vents, roof camera pod,
    # escape-hatch trim, right-side NACA duct, splitter tie-rods & dual side-skirt exhaust tips
    bm_nhw = bmesh.new()
    if not is_truck:
        for side in (-1.0, 1.0):
            # Twin Next Gen hood cooling louvre vent panels embedded flush into hood slope
            add_box(bm_nhw, (hl - 0.96, side * 0.32, smooth_deck(0.80) - 0.002), (0.40, 0.24, 0.016))
            # Dual side-skirt exhaust tips exiting ahead of rear wheels
            add_box(bm_nhw, (-0.36, side * (hw - 0.02), rh + 0.092), (0.24, 0.042, 0.046))
        # Roof broadcast camera pod + roof escape-hatch trim bezel seated flush on roof crown
        add_box(bm_nhw, (0.02, 0.0, 1.280), (0.18, 0.075, 0.042))
        add_box(bm_nhw, (-0.18, 0.24, 1.268), (0.28, 0.22, 0.016))
        # Right-side rear quarter window NACA cooling duct
        add_box(bm_nhw, (-0.72, hw * 0.78, 1.04), (0.16, 0.036, 0.085))
    create_mesh_object("NASCAR_Hardware", bm_nhw, mats["carbon_matte"], parent=chassis_root, col=col, smooth=False)

    create_empty("Exhaust_Anchor", location=(0.06, hw * 0.98, rh + 0.092), parent=chassis_root, col=col, display_size=0.06)
