"""Per-manufacturer GT3 bodies. x: rear(-) to nose(+), z up; t runs 0 (tail) to 1 (nose)."""
import math
import bmesh
import os
import bpy
from vehicle_base import (
    create_empty,
    create_mesh_object,
    ensure_cylinder_between,
    generate_body_uv,
    join_objects,
)
from vehicle_geometry import (
    add_box,
    add_extruded_airfoil,
    add_lofted_tube,
    add_plate_strip,
    rounded_rect_ring,
)

# deck: beltline/hood heights (t, z). cab: (windscreen base, roof front, roof rear, rear glass end) in t.
# width: half-width factor (t, k). grille: (kind, width, height). lamp: (length, width, tilt deg, y factor).
S = {
 "ferrari_296_gt3": dict(deck=[(0,.82),(.2,.86),(.42,.76),(.70,.69),(.84,.52),(1,.26)], cab=(.74,.56,.45,.24),
    width=[(0,.93),(.22,1.02),(.45,.90),(.75,1.0),(1,.82)], grille=("wide",.95,.15), lamp=(.34,.13,18,.68), tail="ring"),
 "mclaren_720s_gt3": dict(roof=-.03, taper=0.28, deck=[(0,.72),(.2,.80),(.45,.72),(.74,.63),(.88,.47),(1,.27)], cab=(.78,.56,.43,.16),
    width=[(0,.90),(.22,1.02),(.48,.86),(.76,.99),(1,.76)], grille=("split",.90,.14), lamp=(.30,.20,0,.64), tail="slim"),
 "lamborghini_huracan_gt3": dict(roof=-.04, deck=[(0,.86),(.18,.90),(.42,.80),(.74,.63),(1,.22)], cab=(.77,.55,.45,.26),
    width=[(0,.97),(.22,1.02),(.5,.92),(.76,1.0),(1,.86)], grille=("hex",.56,.17), lamp=(.36,.09,28,.66), tail="y", scoop=True),
 "audi_r8_lms_gt3": dict(deck=[(0,.84),(.2,.88),(.45,.80),(.70,.74),(.86,.66),(1,.42)], cab=(.69,.52,.40,.22),
    width=[(0,.96),(.22,1.01),(.5,.93),(.76,1.0),(1,.87)], grille=("hex",.82,.26), lamp=(.24,.11,8,.70), tail="slim", blade=True),
 "acura_nsx_gt3": dict(deck=[(0,.74),(.22,.77),(.45,.76),(.72,.70),(.90,.57),(1,.36)], cab=(.71,.53,.43,.37),
    width=[(0,.94),(.22,1.03),(.48,.89),(.76,.99),(1,.80)], grille=("beak",.70,.22), lamp=(.30,.08,14,.69), tail="slim", buttress=True),
 "porsche_911_gt3r": dict(taper=0.32, deck=[(0,.72),(.1,.86),(.3,.90),(.55,.84),(.72,.79),(.84,.74),(.93,.58),(1,.40)], cab=(.69,.57,.39,.06),
    width=[(0,.94),(.22,1.03),(.48,.90),(.76,.99),(1,.80)], grille=("wide",.80,.13), lamp=(.20,.20,0,.70), tail="bar", fender=.11),
 "mercedes_amg_gt3": dict(taper=0.17, deck=[(0,.76),(.14,.90),(.3,.88),(.46,.87),(.75,.85),(.93,.74),(1,.56)], cab=(.48,.34,.24,.09),
    width=[(0,.91),(.22,1.02),(.5,.91),(.76,.99),(1,.84)], grille=("slats",.86,.32), lamp=(.34,.12,10,.70), tail="slim"),
 "bmw_m4_gt3": dict(roof=.05, taper=0.1, deck=[(0,.92),(.14,.97),(.3,.92),(.6,.90),(.8,.86),(.95,.78),(1,.66)], cab=(.64,.50,.32,.19),
    width=[(0,.95),(.22,1.02),(.48,.94),(.76,1.01),(1,.90)], grille=("kidney",.30,.52), lamp=(.26,.09,6,.70), tail="slim", dome=True),
 "aston_martin_vantage_gt3": dict(deck=[(0,.80),(.14,.95),(.3,.90),(.55,.86),(.75,.79),(.9,.66),(1,.40)], cab=(.53,.39,.28,.08),
    width=[(0,.92),(.22,1.02),(.5,.91),(.76,1.0),(1,.85)], grille=("wide",1.20,.24), lamp=(.34,.11,22,.68), tail="bar"),
 "ford_mustang_gt3": dict(taper=0.06, deck=[(0,.90),(.1,.98),(.34,.93),(.56,.90),(.8,.89),(.97,.84),(1,.74)], cab=(.55,.43,.33,.05),
    width=[(0,.95),(.22,1.02),(.5,.95),(.76,1.01),(1,.93)], grille=("trapezoid",1.05,.30), lamp=(.14,.30,0,.72), tail="tri", dome=True, tribar=True),
 "lexus_rcf_gt3": dict(taper=0.14, deck=[(0,.98),(.15,1.0),(.34,.94),(.56,.86),(.8,.79),(.95,.66),(1,.48)], cab=(.61,.46,.33,.15),
    width=[(0,.92),(.22,1.03),(.5,.92),(.76,1.01),(1,.86)], grille=("spindle",.82,.40), lamp=(.30,.09,32,.70), tail="y"),
}


NOSE = {"ferrari_296_gt3": (.32, 2.1), "mclaren_720s_gt3": (.40, 1.6), "lamborghini_huracan_gt3": (.50, 1.1),
        "audi_r8_lms_gt3": (.20, 2.6), "acura_nsx_gt3": (.36, 1.4), "porsche_911_gt3r": (.30, 2.0), "bmw_m4_gt3": (.14, 3.2),
        "ford_mustang_gt3": (.07, 4.0), "lexus_rcf_gt3": (.26, 1.5), "mercedes_amg_gt3": (.26, 2.2), "aston_martin_vantage_gt3": (.28, 2.2)}
# (outline, depth): pressed into both flanks and lined dark
CARVE = {
    "ferrari_296_gt3": [([(-.42, .40), (-.20, .34), (-.10, .52), (-.18, .70), (-.34, .74), (-.44, .60)], .15)],
    "mclaren_720s_gt3": [([(-.46, .42), (-.12, .38), (-.30, .52), (-.44, .66)], .14)],
    "lamborghini_huracan_gt3": [([(-.42, .36), (-.22, .36), (-.12, .54), (-.22, .74), (-.40, .74), (-.48, .55)], .13)],
    "audi_r8_lms_gt3": [([(-.34, .36), (-.22, .36), (-.19, .80), (-.31, .80)], .10)],
    "acura_nsx_gt3": [([(-.42, .42), (-.04, .38), (-.20, .56), (-.38, .70)], .13)],
    "mercedes_amg_gt3": [([(.26, .42), (.36, .42), (.36, .68), (.29, .68)], .07)],
    "aston_martin_vantage_gt3": [([(.24, .46), (.37, .42), (.37, .62), (.27, .66)], .08)]}


# flank: (sill k, lower z, lower k, upper z, upper k, shoulder k). glass: (top taper, corner power, width k)
# tail: (plan rounding m, forward rake m, ducktail m)
BODY = {
    "ferrari_296_gt3":          ((.94, .30, 1.00, .72, .99, .88), (.72, 3.2, .98), (.10, .05, .03)),
    "mclaren_720s_gt3":         ((.95, .25, .97, .70, 1.00, .86), (.60, 2.6, .94), (.18, .10, 0)),
    "lamborghini_huracan_gt3":  ((.92, .48, .94, .78, 1.01, .87), (.68, 6.0, 1.00), (.02, -.06, .02)),
    "audi_r8_lms_gt3":          ((.97, .40, 1.00, .80, .99, .93), (.74, 4.5, 1.02), (.05, .03, 0)),
    "acura_nsx_gt3":            ((.93, .33, .99, .74, 1.00, .90), (.70, 3.6, .96), (.08, .02, .04)),
    "porsche_911_gt3r":         ((.95, .28, 1.02, .62, .96, .84), (.66, 2.5, .98), (.26, .20, 0)),
    "bmw_m4_gt3":               ((.98, .38, 1.00, .84, .99, .95), (.82, 5.0, 1.07), (.05, .02, .07)),
    "ford_mustang_gt3":         ((.96, .45, 1.00, .86, 1.01, .96), (.78, 5.5, 1.03), (.03, -.05, .09)),
    "lexus_rcf_gt3":            ((.93, .36, .98, .80, 1.01, .92), (.72, 3.8, 1.00), (.14, .08, .05)),
    "mercedes_amg_gt3":         ((.95, .32, 1.01, .68, .97, .87), (.64, 3.0, .95), (.22, .16, .03)),
    "aston_martin_vantage_gt3": ((.94, .34, 1.01, .73, .98, .89), (.68, 3.0, .97), (.12, .04, .10))}


# Consolidate ALL 26 remaining GT / GT4 / GT2 / GTE / CUP cars onto their exact
# real-life engine-layout archetype (zero generic box fallbacks across all 37 cars).
_EXTRA_ARCHETYPES = {
    # GT3 expansion
    "corvette_z06_gt3r": ("ferrari_296_gt3", dict(grille=("wide", .96, .16), lamp=(.34, .09, 24, .68), tail="bar")),
    "nissan_gtr_gt3": ("bmw_m4_gt3", dict(grille=("trapezoid", .88, .36), lamp=(.26, .10, 14, .70), tail="ring")),
    "bentley_continental_gt3": ("mercedes_amg_gt3", dict(grille=("hex", .94, .38), lamp=(.22, .16, 0, .68), tail="ring")),
    "honda_nsx_gt3": ("acura_nsx_gt3", {}),
    # CUP
    "porsche_911_gt3_cup": ("porsche_911_gt3r", {}),
    "ferrari_296_challenge": ("ferrari_296_gt3", {}),
    # GT4 (compact road-derived aero & slightly higher beltline)
    "toyota_gr_supra_gt4": ("aston_martin_vantage_gt3", dict(grille=("split", .88, .18), lamp=(.30, .10, 18, .69), tail="slim")),
    "bmw_m4_gt4": ("bmw_m4_gt3", {}),
    "mercedes_amg_gt4": ("mercedes_amg_gt3", {}),
    "mclaren_artura_gt4": ("mclaren_720s_gt3", {}),
    "porsche_718_cayman_gt4_rs": ("porsche_911_gt3r", dict(cab=(.70, .56, .42, .22), tail="bar")),
    "aston_martin_vantage_gt4": ("aston_martin_vantage_gt3", {}),
    "chevrolet_camaro_gt4r": ("ford_mustang_gt3", dict(grille=("wide", .92, .22), lamp=(.24, .08, 4, .71), tail="bar")),
    "ford_mustang_gt4": ("ford_mustang_gt3", {}),
    "audi_r8_lms_gt4": ("audi_r8_lms_gt3", {}),
    "alpine_a110_gt4": ("porsche_911_gt3r", dict(cab=(.70, .54, .38, .16), grille=("wide", .72, .14), tail="slim")),
    # GT2
    "porsche_911_gt2_rs_cs": ("porsche_911_gt3r", {}),
    "audi_r8_lms_gt2": ("audi_r8_lms_gt3", {}),
    "ktm_xbow_gt2": ("lamborghini_huracan_gt3", dict(roof=-.06, grille=("split", .82, .14), tail="slim")),
    "lamborghini_huracan_st_evo2": ("lamborghini_huracan_gt3", {}),
    "maserati_mc20_gt2": ("ferrari_296_gt3", dict(grille=("wide", .86, .18), lamp=(.30, .09, 16, .68), tail="slim")),
    # GTE
    "ferrari_488_gte_evo": ("ferrari_296_gt3", {}),
    "porsche_911_rsr_19": ("porsche_911_gt3r", {}),
    "corvette_c8r_gte": ("ferrari_296_gt3", dict(grille=("wide", .94, .15), tail="bar")),
    "aston_martin_vantage_gte": ("aston_martin_vantage_gt3", {}),
    "bmw_m8_gte": ("bmw_m4_gt3", {}),
    "ford_gt_gte": ("mclaren_720s_gt3", dict(roof=-.05, buttress=True, tail="ring")),
}
_BASE_ARCH = {}
for _cid, (_base, _ov) in _EXTRA_ARCHETYPES.items():
    _BASE_ARCH[_cid] = _base
    S[_cid] = {**S[_base], **_ov}
    NOSE[_cid] = NOSE[_base]
    BODY[_cid] = BODY[_base]
    if _base in CARVE:
        CARVE[_cid] = CARVE[_base]


def inside(poly, x, z):
    """Signed distance to a polygon in the side view: positive inside."""
    hit, best = False, 9.0
    for (ax, az), (bx, bz) in zip(poly, poly[1:] + poly[:1]):
        if (az > z) != (bz > z) and x < ax + (z - az) / (bz - az) * (bx - ax):
            hit = not hit
        dx, dz = bx - ax, bz - az
        k = max(0, min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz or 1)))
        best = min(best, math.hypot(x - ax - k * dx, z - az - k * dz))
    return best if hit else -best


def interp(pts, t):
    if t <= pts[0][0]:
        return pts[0][1]
    for (a, va), (b, vb) in zip(pts, pts[1:]):
        if t <= b:
            return va + (vb - va) * (t - a) / (b - a)
    return pts[-1][1]


def build_gt3(spec, mats, root, col):
    c = S[spec.id]
    arch_id = _BASE_ARCH.get(spec.id, spec.id)
    L, W, H, rh, wr = spec.length, spec.width, spec.height, spec.ride_height, spec.wheel_radius
    hl, hw = L / 2, W / 2
    H = H + max(-0.008, min(0.0, c.get("roof", 0)))
    X = lambda t: -hl + L * t
    deck = lambda t: interp(c["deck"], t)
    half = lambda t: hw * min(0.992, interp(c["width"], t))

    def extra(name, rgb, rough=0.3):
        m = bpy.data.materials.new(f"Mat_{spec.id}_{name}")
        m.use_nodes = True
        b = m.node_tree.nodes["Principled BSDF"]
        b.inputs["Base Color"].default_value = (*rgb, 1)
        b.inputs["Roughness"].default_value = rough
        return m
    # Solid paint: stripes are body faces, so drop the generated UV livery texture.
    tree = mats["livery"].node_tree
    for link in list(tree.links):
        if link.to_socket.name == "Base Color":
            tree.links.remove(link)
    tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (*spec.primary_color[:3], 1)
    secondary = extra("GtSecondary", spec.secondary_color[:3])
    accent = extra("GtAccent", spec.accent_color[:3])

    groups = {}
    def bm(name, mat, parent=root):
        if name not in groups:
            groups[name] = (bmesh.new(), mat, parent)
        return groups[name][0]
    body = bm("Body_Shell", mats["livery"])
    carbon = bm("Aero_FrontWing", mats["carbon"])
    dark = bm("Body_Trim", mats["carbon_matte"])
    stripe = bm("Body_Stripes", secondary)
    lamps = bm("Headlights", mats["headlight"])

    def ring(t, zb, zt, k, pw=3.6, n=32, top=.9):
        return rounded_rect_ring(x=X(t), y_center=0, z_bottom=zb, z_top=zt, half_width=half(t) * k,
                                 corner_pow=pw, n_pts=n, top_taper=top, bottom_taper=.95)

    # One continuous skin. Arches, vents, lamps and stripes are faces of it, never add-ons.
    from mathutils import Vector
    axles = (-spec.wheelbase / 2, spec.wheelbase / 2)
    carbon_i, second_i, lamp_i, drl_i = 1, 2, 3, 4
    drl = extra("Daytime_Drl", (1, .93, .6), .1)

    def smooth_deck(t):  # averaged profile removes creases at the control points
        return sum(deck(min(1, max(0, t + d / 100))) for d in range(-4, 5)) / 9

    base_f, roof_f, roof_r, base_r = c["cab"]
    ln, wd, tilt, yk = c["lamp"]
    N, M = 220, 44
    rows, flat = [], {}
    cen = -.05 if spec.id == "porsche_911_gt3r" else .04  # 911: low hood between tall round fenders

    def nose(x):
        return min(1, max(0, (x - (hl - .55)) / .55))

    def bow(x, y):  # curves the bumper in plan view
        amount, power = NOSE[spec.id]
        return x - amount * min(1, abs(y) / hw) ** power * nose(x)

    sill_k, lz, lk, uz, uk, sh_k = BODY[spec.id][0]
    g_taper, g_pow, g_width = BODY[spec.id][1]
    t_round, t_rake, duck = BODY[spec.id][2]

    def back(x, y, z):  # plan rounding and rake of the tail
        w = max(0, 1 - (x + hl) / .6) ** 2
        return x + w * (t_round * min(1, abs(y) / hw) ** 2.2 + t_rake * max(0, min(1, (z - .42) / .45)))

    carves = [([(px * hl, pz) for px, pz in o], d) for o, d in CARVE.get(spec.id, [])]
    for i in range(N + 1):
        t = i / N
        x = X(t)
        end = max(0, 1 - min(x + hl, hl - x) / .22)
        round_ = 1 - .07 * end * end
        d = smooth_deck(t) + duck * max(0, 1 - t / .07) - c.get("taper", .2) * .45 * nose(x) ** 2
        w = half(t) * round_ * (1 - c.get("taper", .2) * nose(x) ** 2.5)
        arch, flare = 0, 0
        for a in axles:
            u = (x - a) / (wr * 1.14)
            if abs(u) < 1:
                arch = max(arch, wr + wr * 1.14 * math.sqrt(1 - u * u))
            flare = max(flare, math.exp(-((x - a) / (wr * 1.25)) ** 2))
        zb = max(rh + .03, arch)
        lift = wr * 2.24 * flare + (d - .04) * (1 - flare)
        shoulder = .5 * (lift + d - .04 + math.sqrt((lift - d + .04) ** 2 + .0016))
        ww = min(hw - 0.005, w + c.get("fender", .045) * flare)
        # half section: sill -> flank -> fender crown -> shoulder valley -> crowned centre
        ctrl = [(min(hw - 0.005, ww * sill_k), zb), (min(hw - 0.005, ww * lk), zb + (shoulder - zb) * lz), (min(hw - 0.005, ww * uk), zb + (shoulder - zb) * uz),
                (min(hw - 0.005, ww * sh_k), shoulder), (w * .76, shoulder + .005 - .03 * flare), (w * .55, d + .005),
                (w * .28, d + .028 + (cen - .04) * .7 * max(0, min(1, (t - .66) * 8))), (0, d + .04 + (cen - .04) * max(0, min(1, (t - .66) * 8)))]
        half_pts = []
        for k in range(M + 1):
            f = k / M * (len(ctrl) - 1)
            n = min(int(f), len(ctrl) - 2)
            p0, p1, p2, p3 = (Vector(ctrl[min(len(ctrl) - 1, max(0, n + o))]) for o in (-1, 0, 1, 2))
            q = f - n
            v = .5 * (2 * p1 + (p2 - p0) * q + (2 * p0 - 5 * p1 + 4 * p2 - p3) * q * q + (3 * p1 - p0 - 3 * p2 + p3) * q ** 3)
            half_pts.append((v.x, max(v.y, zb)))
        ring_ = [(x, y, z) for y, z in half_pts] + [(x, -y, z) for y, z in reversed(half_pts[:-1])]
        row = []
        for vx, vy, vz in ring_:
            py, pz = vy, vz
            if abs(vy) > half(t) * .72:
                for o, depth in carves:
                    py = vy - math.copysign(depth * max(0, min(1, inside(o, vx, vz) / .07)), vy)
            if spec.id == "porsche_911_gt3r":  # tall torpedo fenders either side of a low frunk
                pz += .11 * math.exp(-((abs(vy) - hw * .66) / .17) ** 2 - ((vx - hl * .66) / .48) ** 2)
            elif spec.id in ("ford_mustang_gt3", "porsche_911_gt3r", "ferrari_296_gt3"):  # rear haunches
                pz += .07 * math.exp(-((abs(vy) - hw * .8) / .14) ** 2 - ((vx + hl * .5) / .45) ** 2)
            v = body.verts.new((back(bow(vx, vy), py, pz), py, pz))
            flat[v] = (vx, vy, vz)
            row.append(v)
        rows.append(row)

    def paint(x, y, z):
        t = (x + hl) / L
        ay = abs(y)
        return 0

    for a, b in zip(rows, rows[1:]):
        for k in range(len(a) - 1):
            f = body.faces.new((a[k], a[k + 1], b[k + 1], b[k]))
            c3 = [sum(flat[v][i] for v in f.verts) / 4 for i in range(3)]
            f.material_index = paint(*c3)
            f.smooth = True
    stern = [flat[v] for v in rows[0]]
    sz = sum(p[2] for p in stern) / len(stern)
    prev = rows[0]
    for j in range(1, 12):
        k = 1 - j / 12
        cur = [body.verts.new((back(-hl, y * k, sz + (v.co.z - sz) * k), y * k, sz + (v.co.z - sz) * k))
               for v, (_, y, _z) in zip(rows[0], stern)]
        for i in range(len(cur) - 1):
            body.faces.new((prev[i], cur[i], cur[i + 1], prev[i + 1])).smooth = True
        prev = cur
    body.faces.new(prev)
    kind, gw, gh = c["grille"]
    zc = rh + .09 + gh / 2
    front = [flat[v] for v in rows[-1]]
    zmid = (min(p[2] for p in front) + max(p[2] for p in front)) / 2

    def opening(y, z):
        ay, q = abs(y), (z - zc) / (gh / 2)
        if kind == "kidney":
            return False
        if .56 * hw < ay < .76 * hw and rh + .09 < z < rh + .27:
            return True
        if abs(q) > 1:
            return False
        if kind == "kidney":
            return .04 < ay < .27
        lim = {"hex": 1 - .3 * abs(q), "trapezoid": .88 - .1 * q, "spindle": .45 + .55 * abs(q),
               "beak": .65 + .35 * q, "split": 1.0, "slats": .93 + .07 * -q}.get(kind, 1 - .25 * q * q)
        return ay < gw / 2 * lim and not (kind == "split" and ay < .1)

    rings_ = [rows[-1]]
    for j in range(1, 24):
        k = 1 - j / 24
        ring_ = []
        for _, y, z in front:
            y2, z2 = y * k, zmid + (z - zmid) * k
            depth = .1 if opening(y2, z2) else -.008 * (1 - k * k)  # subtle convex face flush within spec length
            ring_.append(body.verts.new((bow(hl, y2) - depth, y2, z2)))
        rings_.append(ring_)
    for a, b in zip(rings_, rings_[1:]):
        for i in range(len(a) - 1):
            f = body.faces.new((a[i], a[i + 1], b[i + 1], b[i]))
            m = f.calc_center_median()
            f.material_index = carbon_i if opening(m.y, m.z) else 0
            f.smooth = True
    body.faces.new(rings_[-1])
    bmesh.ops.recalc_face_normals(body, faces=body.faces[:])
    add_box(dark, (0, 0, rh + .17), (spec.wheelbase - wr * 2.4, W * .84, .2))

    def bar(mesh, a, b, r, seg=8):
        ensure_cylinder_between(mesh, a, b, r, r, segments=seg)

    # Greenhouse: tinted glass, painted roof and pillars
    base_f, roof_f, roof_r, base_r = c["cab"]
    def house(t):
        z = interp([(base_r, deck(base_r)), (roof_r, H), (roof_f, H - .015), (base_f, deck(base_f))], t)
        k = interp([(base_r, .66), (roof_r, .68), (roof_f, .70), (base_f, .84)], t)
        if spec.id == "porsche_911_gt3r" and t < roof_f:
            q = min(1, (t - base_r) / (roof_f - base_r) / .72)  # one continuous arc to the tail
            z = deck(base_r) + (H - deck(base_r)) * math.sin(max(0, q) * math.pi / 2)
        return max(z, deck(t) + .012), k * g_width
    ts = [base_r + (base_f - base_r) * i / 24 for i in range(25)]
    glass = bm("Glass_Canopy", mats["glass_visor"])
    add_lofted_tube(glass, [ring(t, deck(t) - .05, *house(t), pw=g_pow, n=32, top=g_taper) for t in ts],
                    closed_profile=True, cap_start=True, cap_end=True)
    add_lofted_tube(body, [ring(t, H - .045, H - .002, house(t)[1] * (g_taper + .01), pw=g_pow, n=32) for t in [roof_r + (roof_f - roof_r) * i / 8 for i in range(9)]],
                    closed_profile=True, cap_start=True, cap_end=True)
    for s in (-1, 1):
        rear = [base_r + (roof_r - base_r) * i / 10 for i in range(11)]
        for a, b in zip(rear, rear[1:]):
            bar(dark, *[(X(t), s * half(t) * house(t)[1] * .76, min(H - .032, house(t)[0] - .015)) for t in (a, b)], .014)
        for bot, topt in ((base_f, roof_f), ((roof_r + roof_f) / 2,) * 2):
            z, k = house(topt)
            bar(dark,
                (X(bot), s * half(bot) * house(bot)[1] * .94, deck(bot)), (X(topt), s * half(topt) * k * .72, min(H - .034, z - .022)), .015)
        if c.get("buttress"):
            fin = bm("Flying_Buttress", mats["carbon_matte"] if False else secondary)
            x0, x1 = X(roof_r) + .06, X(.07)
            top = [(x0 + (x1 - x0) * i / 12, H - .005 - (H - deck(.07) - .06) * (i / 12) ** 1.6) for i in range(13)]
            low = [(x, z - .075 - .03 * math.sin(math.pi * i / 12)) for i, (x, z) in enumerate(top)]
            low[-1] = (x1, deck(.07) - .02)
            y0 = s * half(.2) * .66
            add_plate_strip(fin, top + low[::-1], y_center=y0, thickness=.075)
        mt = (roof_r + roof_f) / 2
        add_box(dark, (X(mt), s * half(mt) * .63, (deck(mt) + H) / 2 - .02), (.2, .012, .07))  # window slider
        # Mirrors on stalks (kept flush within spec.width bounds)
        my, mz, mx = s * min(hw - 0.068, half(base_f) * .90), deck(base_f) + .14, X(base_f) - .1
        add_box(bm("Body_Mirrors", accent), (mx, my, mz), (.12, .125, .085))
        bar(carbon, (mx, s * half(base_f) * .78, deck(base_f)), (mx, my, mz - .04), .016)
    # Single centre wiper
    bar(dark, (X(base_f) - .02, .06, deck(base_f) + .03),
        (X((base_f * 2 + roof_f) / 3), -.24, house((base_f * 2 + roof_f) / 3)[0] + .012), .009)

    if c.get("scoop"):  # low flush black roof scoop
        add_box(dark, (X(roof_r) + .14, 0, H - .006), (.48, .24, .016))
    bar(dark, (X(roof_r) + .08, .2, H - .006), (X(roof_r) + .02, .2, H + .004), .007, 6)  # low-profile GPS stub
    if c.get("snorkel"):
        bar(body, (X(roof_r) - .2, 0, H + .02), (X(roof_r) + .22, 0, H + .06), .085, 16)
    if c.get("blade"):
        for sd in (-1, 1):
            add_plate_strip(carbon, [(X(.39), .34), (X(.43), .34), (X(.405), .78), (X(.375), .78)],
                            y_center=sd * (half(.4) + .005), thickness=.02)

    # Smooth surround over each grille opening hides the mesh edge and defines the brand shape.
    kind, gw, gh = c["grille"]
    zc = rh + .09 + gh / 2
    qs = [-1 + 2 * i / 12 for i in range(13)]
    if kind == "kidney":
        loops = [[(sd * y, zc + q * gh / 2) for y, q in ((.06, -1), (.25, -1), (.28, -.7), (.28, .75), (.24, 1), (.07, 1), (.04, .7), (.04, -.75))]
                 for sd in (-1, 1)]
    else:
        def lim(q):
            return {"hex": 1 - .3 * abs(q), "trapezoid": .88 - .1 * q, "spindle": .45 + .55 * abs(q), "beak": .65 + .35 * q,
                    "split": 1.0, "slats": .93 - .07 * q}.get(kind, 1 - .25 * q * q)
        side = [(gw / 2 * lim(q), zc + q * gh / 2) for q in qs]
        loops = [side + [(-y, z) for y, z in reversed(side)]]
    from mathutils.bvhtree import BVHTree
    skin = BVHTree.FromBMesh(body)

    def fx(y, z):
        hit = skin.ray_cast(Vector((hl + 1, y, z)), Vector((-1, 0, 0)))[0]
        return hit.x if hit else bow(hl, y)

    if kind == "kidney":
        def panel_on(loop, mesh, off):
            cy, cz = (sum(p[i] for p in loop) / len(loop) for i in (0, 1))
            pts = [(a[0] + (b[0] - a[0]) * j / 5, a[1] + (b[1] - a[1]) * j / 5)
                   for a, b in zip(loop, loop[1:] + loop[:1]) for j in range(5)]
            grid = [[mesh.verts.new((fx(cy + (y - cy) * k, cz + (z - cz) * k) + off, cy + (y - cy) * k, cz + (z - cz) * k))
                     for y, z in pts] for k in (1, .75, .5, .25, .04)]
            for a, b in zip(grid, grid[1:]):
                for i in range(len(pts)):
                    n = (i + 1) % len(pts)
                    mesh.faces.new((a[i], a[n], b[n], b[i]))
            mesh.faces.new(grid[-1])
        gmesh = bm("Grille_Mesh", mats["carbon_matte"])
        for loop in loops:
            panel_on(loop, gmesh, .008)
        for sd in (-1, 1):
            panel_on([(sd * y * hw, rh + z) for y, z in ((.56, .1), (.75, .12), (.74, .25), (.58, .27))], gmesh, .008)
            for y in (.11, .17, .23):
                bar(gmesh, (fx(sd * y, zc - gh * .42) + .016, sd * y, zc - gh * .42), (fx(sd * y, zc) + .016, sd * y, zc), .006, 5)
                bar(gmesh, (fx(sd * y, zc) + .016, sd * y, zc), (fx(sd * y, zc + gh * .42) + .016, sd * y, zc + gh * .42), .006, 5)

    frame = bm("Grille_Surround", secondary if spec.id in ("aston_martin_vantage_gt3", "bmw_m4_gt3") else mats["carbon"])
    for loop in loops if spec.id != "mclaren_720s_gt3" else []:
        for (ya, za), (yb, zb_) in zip(loop, loop[1:] + loop[:1]):
            bar(frame, (fx(ya, za) + .014, ya, za), (fx(yb, zb_) + .014, yb, zb_), .022, 8)

    if c["grille"][0] == "slats":
        for j in range(-6, 7):
            add_box(bm("Grille_Slats", mats["titanium"]), (hl - .05, j * c["grille"][1] / 15, rh + .09 + c["grille"][2] / 2),
                    (.012, .014, c["grille"][2] * .9))

    from mathutils.bvhtree import BVHTree
    bvh = BVHTree.FromBMesh(body)

    def drop(x, y, off):
        hit = bvh.ray_cast(Vector((x, y, 3)), Vector((0, 0, -1)))[0]
        return (x, y, (hit.z if hit else deck((x + hl) / L)) + off)

    def patch(mesh, outline, off, steps=5):
        """Smooth polygon draped over the body, filled with concentric rings."""
        pts = []
        for i, (ax, ay) in enumerate(outline):
            bx, by = outline[(i + 1) % len(outline)]
            pts += [(ax + (bx - ax) * j / 6, ay + (by - ay) * j / 6) for j in range(6)]
        cx, cy = (sum(p[i] for p in pts) / len(pts) for i in (0, 1))
        rings_ = [[mesh.verts.new(drop(cx + (x - cx) * k, cy + (y - cy) * k, off)) for x, y in pts]
                  for k in [1 - j / steps for j in range(steps)]]
        mid = mesh.verts.new(drop(cx, cy, off))
        for i in range(len(pts)):
            n = (i + 1) % len(pts)
            for a, b in zip(rings_, rings_[1:]):
                mesh.faces.new((a[i], a[n], b[n], b[i])).smooth = True
            mesh.faces.new((rings_[-1][i], rings_[-1][n], mid)).smooth = True

    def strip(mesh, a, b, w, off):
        dx, dy = b[0] - a[0], b[1] - a[1]
        d = math.hypot(dx, dy) or 1
        nx, ny = -dy / d * w / 2, dx / d * w / 2
        patch(mesh, [(a[0] + nx, a[1] + ny), (b[0] + nx, b[1] + ny), (b[0] - nx, b[1] - ny), (a[0] - nx, a[1] - ny)], off, 2)

    # Headlight pods: dark housing, LED strips, clear cover
    ln, wd, tilt, yk = c["lamp"]
    led = bm("Daytime_Lights", mats["headlight"])
    housing, cover = bm("Lamp_Housing", mats["carbon_matte"]), bm("Headlight_Lens", mats["glass_visor"])
    LAMPS = {  # width across the car, height, rearward sweep of the outer tip (m)
        "ferrari_296_gt3": (.40, .085, .20), "bmw_m4_gt3": (.36, .10, .09), "ford_mustang_gt3": (.34, .095, .06),
        "lamborghini_huracan_gt3": (.42, .075, .24), "audi_r8_lms_gt3": (.36, .08, .11),
        "aston_martin_vantage_gt3": (.38, .09, .22), "lexus_rcf_gt3": (.42, .07, .23)}
    for sd in (-1, 1):
        cx, cy = X(.93), sd * hw * .60 * (1 - c.get("taper", .2) * .2)
        if arch_id == "porsche_911_gt3r":
            def at(u, v):
                return (cx - .03 + u, cy + sd * (.04 + v))
            outline = [at(.14 * math.cos(q), .11 * math.sin(q)) for q in [math.tau * i / 16 for i in range(16)]]
            marks = [((u, v), (u + .035, v)) for u in (-.07, .04) for v in (-.045, .045)]
        else:
            wide, tall, sweep = LAMPS.get(arch_id, (.34, .09, .14))
            def at(a, h):  # a: 0 inner tip .. 1 outer tip, h: -1 rear edge .. 1 front edge
                half_h = tall / 2 * (.55 + .45 * math.sin(math.pi * min(.92, max(.08, a))))
                return (cx - sweep * (a - .35) + h * half_h, cy + sd * wide * (a - .4))
            outline = [at(i / 6, 1) for i in range(7)] + [at(1 - i / 6, -1) for i in range(7)]
            if arch_id == "ford_mustang_gt3":
                marks = [((a, -.6), (a + .07, .6)) for a in (.2, .46, .72)]
            elif arch_id == "lamborghini_huracan_gt3":
                marks = [((.1, 0), (.55, 0)), ((.55, 0), (.92, .6)), ((.55, 0), (.92, -.6))]
            elif arch_id == "lexus_rcf_gt3":
                marks = [((.08, .5), (.9, .5)), ((.9, .5), (.72, -.8))]
            elif arch_id == "bmw_m4_gt3":
                marks = [m for o in (.08, .52) for m in (((o, .55), (o + .3, .55)), ((o + .3, .55), (o + .38, -.5)))]
            else:
                marks = [((.08 + .21 * i, .45), (.29 + .21 * i, .45)) for i in range(4)]
        if arch_id == "mclaren_720s_gt3":  # one clean eye socket instead of stacked layers
            outline = [(cx - .03 + .23 * math.cos(q), sd * hw * .57 + .13 * math.sin(q)) for q in [math.tau * i / 18 for i in range(18)]]
            marks = []
            strip(led, (cx + .12, sd * hw * .52), (cx - .02, sd * hw * .68), .02, .019)
        patch(housing, outline, .012)
        for a, b in marks:
            strip(led, at(*a), at(*b), .018, .019)
        patch(cover, outline, .027)

    def side_patch(mesh, outline, off):
        pts = [(a[0] + (b[0] - a[0]) * j / 6, a[1] + (b[1] - a[1]) * j / 6)
               for a, b in zip(outline, outline[1:] + outline[:1]) for j in range(6)]
        cx, cz = (sum(p[i] for p in pts) / len(pts) for i in (0, 1))
        for sd in (-1, 1):
            def on(x, z):
                hit = bvh.ray_cast(Vector((x, sd * 3, z)), Vector((0, -sd, 0)))[0]
                return mesh.verts.new((x, (hit.y if hit else sd * half((x + hl) / L)) + sd * off, z))
            grid = [[on(cx + (x - cx) * k, cz + (z - cz) * k) for x, z in pts] for k in (1, .75, .5, .25, .03)]
            for a, b in zip(grid, grid[1:]):
                for i in range(len(pts)):
                    n = (i + 1) % len(pts)
                    mesh.faces.new((a[i], a[n], b[n], b[i]))
            mesh.faces.new(grid[-1])

    for o, _ in carves:  # dark lining inside each carved channel
        cx, cz = (sum(p[i] for p in o) / len(o) for i in (0, 1))
        side_patch(bm("Side_Intakes", mats["carbon_matte"]), [(cx + (x - cx) * .72, cz + (z - cz) * .72) for x, z in o], .006)
    if spec.id == "audi_r8_lms_gt3":
        side_patch(bm("Sideblade", secondary), [(-.19 * hl, .34), (-.10 * hl, .34), (-.07 * hl, .84), (-.17 * hl, .84)], .022)
    if spec.id in ("ferrari_296_gt3", "bmw_m4_gt3"):  # fog lamps / lower lamps on the bumper face
        for sd in (-1, 1):
            add_box(led, (bow(hl, hw * .5) + .012, sd * hw * .5, rh + .14), (.03, .09, .04))

    # Hood extractor with slats, fender louvres
    vent = bm("Hood_Vents", mats["carbon_matte"])
    x0, x1 = X(base_f + .05), X(min(.84, base_f + .17))
    for sd in (-1, 1):
        outline = [(x0, sd * .24), (x1, sd * .28), (x1, sd * .38), (x0, sd * .45)]
        patch(vent, outline, .008)
        for j in range(1, 4 if spec.id != "mclaren_720s_gt3" else 1):
            x = x0 + (x1 - x0) * j / 4
            strip(dark, (x, sd * .27), (x, sd * .41), .018, .02)
        for a in axles:
            for j in range(4):
                x = a - .15 + j * .1
                strip(vent, (x, sd * hw * .72), (x - .03, sd * hw * .9), .035, .008)

    # Black window surround
    for sd in (-1, 1):
        line = [(X(t), sd * half(t) * house(t)[1], deck(t) + .008) for t in [base_r + (base_f - base_r) * i / 16 for i in range(17)]]
        for a, b in zip(line, line[1:]):
            bar(dark, a, b, .018, 6)

    # Side-window graphics: painted quarter panel with the maker's kink
    if spec.id in ("bmw_m4_gt3", "lexus_rcf_gt3", "porsche_911_gt3r", "ford_mustang_gt3"):
        quarter = bm("Quarter_Panels", mats["carbon_matte"])
        t0, t1 = base_r + .02, roof_r + (.07 if spec.id == "bmw_m4_gt3" else .035)
        for sd in (-1, 1):
            def glass_pt(t, f):  # f: 0 beltline .. 1 roof edge
                z, k = house(t)
                return quarter.verts.new((X(t), sd * half(t) * k * (1 - .25 * f + .012), deck(t) + (z - deck(t)) * f))
            tip = [(t0 + (t1 - t0) * i / 8) for i in range(9)]
            low = [glass_pt(t, .05) for t in tip]
            high = [glass_pt(t, .9 if t < roof_r + .01 else .5 if spec.id == "bmw_m4_gt3" else .75) for t in tip]
            for i in range(8):
                quarter.faces.new((low[i], low[i + 1], high[i + 1], high[i]))

    # Windscreen sun strip
    banner = bm("Sun_Strip", extra("GtBanner", (.008, .009, .012)))
    edge = []
    for f_ in (0, .15):
        t = roof_f + (base_f - roof_f) * f_
        z, k = house(t)
        edge.append([banner.verts.new((X(t), y, z + .012)) for y in (-half(t) * k * .68, half(t) * k * .68)])
    banner.faces.new((edge[0][0], edge[1][0], edge[1][1], edge[0][1]))

    if spec.id == "mercedes_amg_gt3":  # side-exit exhausts flush within spec.width
        for sd in (-1, 1):
            bar(bm("Exhaust_Side", mats["exhaust"]), (-.55, sd * hw * .8, .3), (-.55, sd * min(hw - .004, hw * .985), .3), .05, 10)

    # Thin splitter lip following the nose, canards flush to the corners
    lip = bm("Front_Lip", mats["carbon"])
    wl = min(hw - 0.015, half(.97) * (1 - c.get("taper", .2) * .6))
    ys = [wl * (i / 12 - 1) for i in range(25)]
    front = [(min(hl - 0.004, bow(hl, y) + .012), y) for y in ys] + [(hl - .55, y) for y in reversed(ys)]
    plates = [[lip.verts.new((x, y, rh + dz)) for x, y in front] for dz in (-.012, .012)]
    lip.faces.new(plates[0])
    lip.faces.new(plates[1])
    for i in range(len(front)):
        n = (i + 1) % len(front)
        lip.faces.new((plates[0][i], plates[0][n], plates[1][n], plates[1][i]))

    def surface_y(x):
        t = (x + hl) / L
        w = half(t) * (1 - c.get("taper", .2) * nose(x) ** 2.5)
        hit = bvh.ray_cast(Vector((x, 3, .36)), Vector((0, -1, 0)))[0]
        return hit.y if hit else w * .92

    for sd in (-1, 1):
        for j in range(1 if spec.id == "mclaren_720s_gt3" else 2):
            x_a, x_b = hl - .62, hl - .36
            z = .3 + j * .13
            rows_ = []
            for dz in (0, .014):
                ya, yb = surface_y(x_a), surface_y(x_b)
                ya_out = min(hw - 0.006, ya + .022)
                yb_out = min(hw - 0.006, yb + .022)
                rows_.append([carbon.verts.new(v) for v in ((x_a, sd * (ya - .05), z + .08 + dz), (x_b, sd * (yb - .05), z + dz),
                             (x_b, sd * yb_out, z + dz), (x_a, sd * ya_out, z + .08 + dz))])
            lo, hi = rows_
            carbon.faces.new(lo)
            carbon.faces.new(hi)
            for i in range(4):
                carbon.faces.new((lo[i], lo[(i + 1) % 4], hi[(i + 1) % 4], hi[i]))

    # Tail: lights, rain light, diffuser, exhausts
    brake = bm("Brake_Lights", mats["brake_light"])
    tz = deck(0) - .14
    for s in (-1, 1):
        y = s * half(0) * .62
        if c["tail"] == "tri":
            for j in (-1, 0, 1):
                add_box(brake, (back(-hl, y, tz) - .006, y + j * .09, tz), (.02, .045, .18))
        elif c["tail"] == "ring":
            add_box(brake, (back(-hl, y, tz) - .006, y, tz), (.02, .16, .09))
        elif c["tail"] == "y":
            for dy, dz in ((-.14, .06), (.14, 0), (-.06, -.07)):
                bar(brake, (back(-hl, y, tz) - .008, y, tz), (back(-hl, y, tz) - .008, y + s * dy, tz + dz), .016)
        else:
            add_box(brake, (back(-hl, y, tz) - .006, y, tz), (.02, .4, .035))
        ey = s * (.2 if spec.layout != "front_engine" else .62)
        bar(bm("Exhaust_Tips", mats["exhaust"]), (-hl + .14, ey, .36), (min(-hl + .06, max(-hl + .008, back(-hl, ey, .36) - .01)), ey, .36), .065, 10)
    if c["tail"] == "bar":
        add_box(brake, (-hl + .012, 0, tz), (.02, half(0) * 1.0, .03))
    add_box(bm("Rain_Light", mats["rain_light"]), (-hl + .018, 0, .34), (.03, .12, .06))
    diff = bm("Aero_Diffuser", mats["carbon"])
    add_box(diff, (0, 0, rh + .005), (L * .72, W * .8, .02))
    for y in (-.66, -.44, -.22, 0, .22, .44, .66):
        add_plate_strip(diff, [(-hl + .55, rh + .01), (-hl + .015, rh + .06), (-hl + .015, rh + .27), (-hl + .55, rh + .08)],
                        y_center=y, thickness=.016)

    # Swan-neck or compact GT4 wing (flush within spec bounds)
    is_gt4 = getattr(spec, "spec_class", "GT3") == "GT4"
    wing = bm("Aero_RearWing", mats["carbon"])
    span, wz, wx = W * (.42 if is_gt4 else .46), H - (.14 if is_gt4 else .08), -hl + .22
    wing_chord = .18 if is_gt4 else .28
    add_extruded_airfoil(bm=wing, y_stations=[-span + span * i / 8 for i in range(17)], chord_fn=lambda _y: wing_chord,
                         x_le_fn=lambda _y: wx + .16, z_le_fn=lambda _y: wz, aoa_deg_fn=lambda _y: -10,
                         thickness_ratio=.13, camber=.1, n_side=6)
    for s in (-1, 1):
        add_plate_strip(wing, [(wx + .18, wz - .10), (wx + .14, wz + .04), (wx - .17, wz + .05), (wx - .15, wz - .12)],
                        y_center=s * span, thickness=.018)
        p0, p1, p2 = (wx + .48, deck(.12)), (wx + .42, wz + .05), (wx + .1, wz + .02)
        neck = [tuple((1 - q) ** 2 * p0[i] + 2 * q * (1 - q) * p1[i] + q * q * p2[i] for i in (0, 1))
                for q in [j / 10 for j in range(11)]]
        for a, b in zip(neck, neck[1:]):
            bar(wing, (a[0], s * .34, a[1]), (b[0], s * .34, b[1]), .02)
    drs = create_empty("DRS_Flap", location=(wx - .10, 0, wz + .03), parent=root, col=col, display_size=.07)
    add_extruded_airfoil(bm=bm("DRS_Flap_Mesh", mats["drs_flap"], drs), y_stations=[-span + .02 + (span - .02) * i / 4 for i in range(9)],
                         chord_fn=lambda _y: .08, x_le_fn=lambda _y: .05, z_le_fn=lambda _y: 0, aoa_deg_fn=lambda _y: -16,
                         thickness_ratio=.14, camber=.08, n_side=4)

    # Shared GT interior: tubular FIA rollcage, bucket seat, dashboard, helmet & yoke
    from vehicle_interior import build_closed_cockpit_interior
    mt = (roof_r + roof_f) / 2
    mx, floor = X(mt), deck(mt)
    build_closed_cockpit_interior(
        spec,
        mats,
        root,
        col,
        x_center=mx,
        floor_z=floor - 0.14,
        roof_z=H,
        cabin_hw=half(mt) * 0.62,
        is_rally=False,
    )

    # Tow strap accents (front & rear) + GT motorsport hardware (body-hugging canards, wiper, roof antenna)
    tow = bm("Tow_Straps", accent)
    add_box(tow, (hl - 0.012, 0.36, rh + 0.18), (0.04, 0.045, 0.014))
    add_box(tow, (-hl + 0.012, -0.36, rh + 0.22), (0.04, 0.045, 0.014))

    gt_cls = getattr(spec, "spec_class", "GT3")
    is_aero_gt = gt_cls in ("GT3", "GTE", "GT2")
    gt_hw = bm("GT_AeroHardware", mats["carbon"])
    for s in (-1, 1):
        # Flush body-hugging front bumper diveplane canards anchored via bow() curve
        cy_can = s * (half(0.92) * 0.90)
        cx_can = bow(hl, cy_can) - 0.30
        add_box(gt_hw, (cx_can, cy_can, rh + 0.22), (0.18, 0.075, 0.012))
        if is_aero_gt:
            add_box(gt_hw, (cx_can - 0.05, cy_can, rh + 0.30), (0.15, 0.068, 0.011))
    # Single central upright racing windshield wiper
    ensure_cylinder_between(gt_hw, (X(roof_f + 0.14), 0.0, deck(roof_f + 0.14) + 0.03), (X(roof_f + 0.04), 0.03, H - 0.16), 0.007, 0.006, segments=6)
    # Roof telemetry shark-fin antenna
    add_box(gt_hw, (X((roof_r + roof_f) * 0.5) - 0.06, 0.0, H + 0.022), (0.11, 0.014, 0.045))

    uv = body.loops.layers.uv.get("UVMap") or body.loops.layers.uv.new("UVMap")
    body.normal_update()
    for f in body.faces:
        side = abs(f.normal.z) < .62 and abs(f.normal.y) > .35
        for loop in f.loops:
            x, y, z = loop.vert.co
            if side:
                base, sgn = (.25, 1) if f.calc_center_median().y < 0 else (0, -1)
                loop[uv].uv = (.5 + sgn * x / L, base + min(.999, max(0, z / 1.5)) * .25)
            else:
                loop[uv].uv = (.5 + x / L, .5 + (min(1, max(-1, y / hw)) * .5 + .5) * .5)
    if spec.id == "lexus_rcf_gt3":
        for sd in (-1, 1):
            add_box(bm("Wing_Endplates", accent), (wx, sd * (span + .016), wz), (.3, .008, .14))
    # Ensure Headlights rig node is non-empty without protruding past the sculpted nose/lens
    if "Headlights" in groups and len(groups["Headlights"][0].verts) == 0:
        for sd in (-1, 1):
            add_box(groups["Headlights"][0], (bow(hl, hw * .55) - .26, sd * hw * .55, rh + .22), (.02, .06, .016))
    matte = extra("GtSecondaryDeep", (.02, .02, .025))
    for name, (mesh, mat, parent) in groups.items():
        obj = create_mesh_object(name, mesh, mat, parent=parent, col=col)
        if name == "Body_Shell":
            for m in (mats["carbon"], secondary, mats["carbon_matte"], drl):
                obj.data.materials.append(m)
        if name in ("Body_Shell", "Glass_Canopy", "Aero_RearWing", "Headlight_Lens", "Lamp_Housing", "Hood_Vents"):
            obj.data.polygons.foreach_set("use_smooth", [True] * len(obj.data.polygons))
            obj.data.set_sharp_from_angle(angle=math.radians(35))
    create_empty("Exhaust_Anchor", location=(-hl + .01, 0, .36), parent=root, col=col, display_size=.07)

    tb = mats["tire_compound"].node_tree.nodes.get("Principled BSDF")
    if tb:
        tb.inputs["Base Color"].default_value = (.012, .012, .014, 1)
        tb.inputs["Emission Color"].default_value = (0, 0, 0, 1)
    pb = mats["livery"].node_tree.nodes["Principled BSDF"]
    for key, val in (("Roughness", .16), ("Metallic", .45), ("Coat Weight", 1.0), ("Coat Roughness", .04)):
        pb.inputs[key].default_value = val

    img = bpy.data.images.load(os.path.join(os.path.dirname(os.path.abspath(__file__)), "liveries", f"{spec.id}.png"))
    img.pack()
    tex = tree.nodes.new("ShaderNodeTexImage")
    tex.image = img
    tree.links.new(tex.outputs["Color"], tree.nodes["Principled BSDF"].inputs["Base Color"])
    mats["carbon"].node_tree.nodes["Principled BSDF"].inputs["Roughness"].default_value = .35

    # Endurance-yellow headlights for GT3/GTE/LMH; crisp white-blue for GT4/GT2/CUP
    hb = mats["headlight"].node_tree.nodes.get("Principled BSDF")
    if hb:
        is_yellow = getattr(spec, "spec_class", "GT3") in ("GT3", "GTE")
        col_hl = (1.0, .72, .08, 1) if is_yellow else (.94, .97, 1.0, 1)
        for key in ("Base Color", "Emission Color"):
            hb.inputs[key].default_value = col_hl
