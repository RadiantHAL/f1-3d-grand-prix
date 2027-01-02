"""LMH / LMDh prototypes: low nose, tall wheel pods, narrow canopy, shark fin. x: nose (+), z up."""
import math, os
import bmesh
import bpy
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from vehicle_base import create_empty, create_mesh_object
from vehicle_geometry import add_box, add_extruded_airfoil, add_plate_strip
from vehicle_base import ensure_cylinder_between

# bow: nose plan (m, power). nose: centre height at the tip. pod: front pod height. cut: sidepod undercut.
# cab: (canopy half width, front t, rear t, roof z). fin: top height. lamp: headlight signature.
# Optional: tip (nose edge height, default .26), chisel (angular V nose with a centre keel),
# wedge (straight line from the screen to the tip), wing (wing height), tunnels (open Venturi channels).
def car(bow, nose, pod, cut, cab, fin, lamp, **kw):
    return dict(bow=bow, nose=nose, pod=pod, cut=cut, cab=cab, fin=fin, lamp=lamp, **kw)

H = {
 "ferrari_499p":        car((.34, 2.0), .16, .69, .12, (.42, .72, .34, 1.06), 1.10, "bars", biplane=True, tip=.13),
 "porsche_963":         car((.22, 2.6), .34, .82, .08, (.45, .70, .34, 1.07), 1.17, "quad"),
 "cadillac_v_series_r": car((.62, 1.0), .24, .75, .18, (.44, .71, .34, 1.07), 1.10, "vertical", tip=.14, chisel=True),
 "bmw_m_hybrid_v8":     car((.16, 3.0), .42, .76, .10, (.45, .70, .33, 1.08), 1.10, "hook", kidneys=True),
 "toyota_gr010":        car((.24, 1.8), .46, .73, .16, (.43, .72, .35, 1.06), 1.10, "slash"),
 "peugeot_9x8":         car((.46, 1.2), .15, .62, .10, (.42, .74, .30, 1.03), .95, "claw", wing=.80, tip=.11, wedge=True),
 "alpine_a424":         car((.42, 1.1), .28, .73, .15, (.43, .71, .33, 1.07), 1.12, "triangle"),
 "lamborghini_sc63":    car((.66, 1.0), .18, .71, .17, (.43, .72, .34, 1.05), 1.10, "why", tip=.12, chisel=True),
 "acura_arx06":         car((.38, 1.3), .36, .75, .22, (.42, .71, .34, 1.06), 1.11, "jewel"),
 "aston_valkyrie_lmh":  car((.28, 2.0), .28, .78, .24, (.30, .73, .36, 1.07), 1.09, "ell", tunnels=True),
 "genesis_gmr001":      car((.26, 2.4), .30, .76, .12, (.44, .72, .32, 1.07), 1.08, "twoline"),
 "oreca_07_lmp2":       car((.30, 2.0), .22, .72, .16, (.43, .71, .34, 1.03), 1.05, "slash", wing=.96),
 "ligier_js_p217_lmp2": car((.28, 2.2), .26, .74, .14, (.44, .70, .33, 1.03), 1.06, "quad", wing=.96),
}


def interp(pts, t):
    if t <= pts[0][0]:
        return pts[0][1]
    for (a, va), (b, vb) in zip(pts, pts[1:]):
        if t <= b:
            k = (t - a) / (b - a)
            return va + (vb - va) * k * k * (3 - 2 * k)
    return pts[-1][1]


SLIM_BACKING = {"porsche_963", "acura_arx06", "genesis_gmr001", "bmw_m_hybrid_v8"}


def build_hyper(spec, mats, root, col):
    c = H[spec.id]
    L, hw, rh, wr = spec.length, spec.width / 2, spec.ride_height, spec.wheel_radius
    hl = L / 2
    X = lambda t: -hl + L * t
    T = lambda x: (x + hl) / L
    axles = (-spec.wheelbase / 2, spec.wheelbase / 2)
    ta, tf = T(axles[0]), T(axles[1])
    tip = c.get("tip", .26)
    def centre(t):
        if c.get("wedge") and t > .6:
            return .58 + (c["nose"] - .58) * (t - .6) / .4
        return interp([(0, .50), (.12, .60), (.3, .66), (.6, .58), (.78, .50), (1, c["nose"])], t)
    pod = lambda t: interp([(0, .76), (ta, .84), (.42, .60), (.56, .56), (tf, c["pod"]), (.9, c["pod"] - .17), (1, tip)], t)
    valley = lambda t: min(centre(t), pod(t)) - interp([(0, .02), (.45, .05), (.62, .16), (.85, .12), (1, .02)], t)
    half = lambda t: hw * interp([(0, .94), (ta, 1.0), (.5, .93), (tf, 1.0), (.92, .95), (1, .86)], t)
    amt, power = c["bow"]
    nose = lambda x: max(0, min(1, (x - (hl - .7)) / .7))
    bow = lambda x, y: x - amt * min(1, abs(y) / hw) ** power * nose(x)

    def mat(name, rgb, rough=.3):
        m = bpy.data.materials.new(f"Mat_{spec.id}_{name}")
        m.use_nodes = True
        b = m.node_tree.nodes["Principled BSDF"]
        b.inputs["Base Color"].default_value = (*rgb, 1)
        b.inputs["Roughness"].default_value = rough
        return m
    accent = mat("GtAccent", spec.accent_color[:3])
    banner_m = mat("GtBanner", (.008, .009, .012))

    groups = {}
    def bm(name, m, parent=root):
        if name not in groups:
            groups[name] = (bmesh.new(), m, parent)
        return groups[name][0]
    body, carbon = bm("Body_Shell", mats["livery"]), bm("Aero_FrontWing", mats["carbon"])
    dark, led = bm("Body_Trim", mats["carbon_matte"]), bm("Headlights", mats["headlight"])

    def bar(mesh, a, b, r, seg=8):
        ensure_cylinder_between(mesh, a, b, r, r, segments=seg)

    def smooth(pts, f):
        f *= len(pts) - 1
        n = min(int(f), len(pts) - 2)
        p0, p1, p2, p3 = (Vector(pts[min(len(pts) - 1, max(0, n + o))]) for o in (-1, 0, 1, 2))
        q = f - n
        return .5 * (2 * p1 + (p2 - p0) * q + (2 * p0 - 5 * p1 + 4 * p2 - p3) * q * q + (3 * p1 - p0 - 3 * p2 + p3) * q ** 3)

    def ceil_at(a, b):  # smooth maximum, so arches swell out of the pods without a crease
        return .5 * (a + b + math.sqrt((a - b) ** 2 + .0016))

    # Extra cross-sections hug both ends of each wheel arch, so the arch walls stay crisp.
    R = wr * 1.13
    xs = [X(i / 160) for i in range(161)]
    xs += [a + e * R * k for a in axles for e in (-1, 1) for k in (1.0008, .9999, .997, .988, .97)]
    xs = sorted(x for x in xs if -hl <= x <= hl)

    rows = []
    for x in xs:
        t = T(x)
        w = half(t) * (1 - .14 * nose(x) ** 3)
        arch = max([wr + wr * 1.13 * math.sqrt(1 - u * u) for u in ((x - a) / (wr * 1.13) for a in axles) if abs(u) < 1] or [0])
        zb = max(rh + .03, arch)
        p, v, z0 = pod(t), valley(t), centre(t)
        if arch:
            p = ceil_at(p, arch + .07)
        # The undercut sits ahead of the number panel, which needs a flat flank.
        under = c["cut"] * math.exp(-((t - .60) / .065) ** 2)
        side = max(zb + .03, p - .13)
        ctrl = [(w * .95 - under, zb), (w - under * .8, zb + (side - zb) * .4), (w * .99, side), (w * .86, p),
                (w * .66, p - .01), (w * .46, max(v, arch * .7)), (w * .27, z0 - .02), (0, z0 + .015)]
        if c.get("tunnels"):
            deep = math.exp(-((t - .61) / .085) ** 4)
            for n, k in ((3, .25), (4, .8), (5, 1.0)):
                y, z = ctrl[n]
                ctrl[n] = (y, z + (min(z, rh + .09) - z) * deep * k)
        if c.get("chisel"):
            k = max(0, min(1, (t - .76) / .14))
            zc, edge = z0 + .045, ctrl[3][1]
            for n in (4, 5, 6):
                y, z = ctrl[n]
                ctrl[n] = (y, z + (zc + (edge - zc) * y / ctrl[3][0] - z) * k)
            ctrl[7] = (0, z0 + .015 + .03 * k)
        pts = [smooth(ctrl, k / 40) for k in range(41)]
        # Over a wheel, squeeze the flank up into the space above the arch instead of
        # flattening points onto it, which pinched the normals.
        floor = rh + .03
        ring = []
        for q in pts:
            y, z = q.x, q.y
            if zb > floor + 1e-6 and y > w * .4 and z < p:
                blend = min(1, (y - w * .4) / (w * .25))  # fade in, so the inner pod wall has no kink
                z += (p - (p - max(z, floor)) * (p - zb) / (p - floor) - z) * blend
            ring.append((y, max(z, floor)))
        ring += [(-y, z) for y, z in reversed(ring[:-1])]
        rows.append([body.verts.new((bow(x, y), y, z)) for y, z in ring])
    # Livery projection is picked per loft column, so the top/side border follows one
    # smooth line along the car instead of zig-zagging between neighbouring faces.
    flank, channel = set(), []
    cols = len(rows[0])
    for a, b, xa in zip(rows, rows[1:], xs):
        for k in range(cols - 1):
            face = body.faces.new((a[k], a[k + 1], b[k + 1], b[k]))
            face.smooth = True
            if k < 14 or k >= cols - 15:
                flank.add(face)
            if c.get("tunnels") and .54 < T(xa) < .68 and (20 <= k < 32 or cols - 33 <= k < cols - 21):
                channel.append(face)
    for face in channel:
        face.material_index = 1

    # Ringed end caps
    front_ring = [v.co.copy() for v in rows[-1]]
    for row, front in ((rows[-1], True), (rows[0], False)):
        base = [v.co.copy() for v in row]
        zs = [p.z for p in base]
        zm = (min(zs) + max(zs)) / 2
        prev = row
        for j in range(1, 16):
            k = 1 - j / 16
            cur = []
            for p in base:
                y, z = p.y * k, zm + (p.z - zm) * k
                x = bow(hl, y) + .04 * (1 - k * k) if front else -hl - .01 * (1 - k * k)
                cur.append(body.verts.new((x, y, z)))
            for i in range(len(cur) - 1):
                body.faces.new((prev[i], prev[i + 1], cur[i + 1], cur[i])).smooth = True
            prev = cur
        body.faces.new(prev)
    bmesh.ops.recalc_face_normals(body, faces=body.faces[:])
    bvh = BVHTree.FromBMesh(body)
    add_box(dark, (0, 0, rh + .16), (spec.wheelbase - wr * 2.4, hw * 1.5, .2))

    def drop(x, y, off):
        hit = bvh.ray_cast(Vector((x, y, 3)), Vector((0, 0, -1)))[0]
        return (x, y, (hit.z if hit else .3) + off)

    def patch(mesh, outline, off):
        pts = [(a[0] + (b[0] - a[0]) * j / 8, a[1] + (b[1] - a[1]) * j / 8)
               for a, b in zip(outline, outline[1:] + outline[:1]) for j in range(8)]
        cx, cy = (sum(p[i] for p in pts) / len(pts) for i in (0, 1))
        grid = [[mesh.verts.new(drop(cx + (x - cx) * k, cy + (y - cy) * k, off)) for x, y in pts] for k in (1, .9, .8, .7, .6, .5, .4, .3, .2, .1, .03)]
        for a, b in zip(grid, grid[1:]):
            for i in range(len(pts)):
                n = (i + 1) % len(pts)
                mesh.faces.new((a[i], a[n], b[n], b[i])).smooth = True
        mesh.faces.new(grid[-1])

    def strip(mesh, a, b, w=.022, off=.019):
        dx, dy = b[0] - a[0], b[1] - a[1]
        d = math.hypot(dx, dy) or 1
        nx, ny = -dy / d * w / 2, dx / d * w / 2
        patch(mesh, [(a[0] + nx, a[1] + ny), (b[0] + nx, b[1] + ny), (b[0] - nx, b[1] - ny), (a[0] - nx, a[1] - ny)], off)

    def face_top(y):  # height of the nose face at lateral position y
        half_ring = sorted((abs(p.y), p.z) for p in front_ring)
        return interp(half_ring, abs(y))

    def plate(mesh, loop, depth):  # flat panel standing just proud of the nose face
        mesh.faces.new([mesh.verts.new((bow(hl, y) + depth, y, z)) for y, z in loop])

    floor_z = rh + .045
    for sd in (-1, 1):
        inner = .34 if c.get("kidneys") else .2
        ys = [sd * (inner + (.66 - inner) * i / 8) for i in range(9)]
        upper = [(y, max(floor_z + .02, face_top(y) - .075)) for y in ys]
        plate(dark, [(y, floor_z) for y in ys] + upper[::-1], .05)

    # Headlights on the front face of each pod. u forward, s outward, metres.
    SIG = {"bars": [((.04, -.14), (.04, .14)), ((-.07, -.14), (-.07, .14))],
           "quad": [((u, s), (u + .065, s)) for u in (-.12, .06) for s in (-.08, .08)],
           "vertical": [((-.2, -.05), (.15, -.05)), ((-.2, .06), (.1, .06))],
           "hook": [((.06, -.15), (.06, .1)), ((.06, .1), (-.12, .14))],
           "slash": [((.08, -.16), (-.05, .14))],
           "claw": [((.1, s), (-.14, s + .07)) for s in (-.12, -.02, .08)],
           "triangle": [],
           "why": [((0, 0), (.14, 0)), ((0, 0), (-.12, -.09)), ((0, 0), (-.12, .09))],
           "jewel": [((.02 - s * .2, s), (.02 - (s + .05) * .2, s + .05)) for s in (-.15, -.07, .01, .09)],
           "ell": [((.12, -.04), (-.14, -.04)), ((-.14, -.04), (-.14, .12))],
           "twoline": [((.14, s), (-.55, s + .05)) for s in (-.05, .06)]}
    lx, ly = X(.915), hw * .68
    smoke = mat("LampSmoke", (.055, .06, .07), .35)
    for sd in (-1, 1):
        at = lambda u, s: (bow(lx + u, ly), sd * (ly + s))
        big = 1.0 if c["lamp"] == "twoline" else 1.2
        # short Porsche dots are wider so each point reads as a square LED
        width = .085 if c["lamp"] == "quad" else .038
        slim = spec.id in SLIM_BACKING
        if not slim:
            patch(bm("Lamp_Housing", mats["carbon_matte"]), [at(.23 * math.cos(q), .21 * math.sin(q)) for q in [math.tau * i / 20 for i in range(20)]], .016)
        for a, b in SIG[c["lamp"]]:
            a, b = (a[0] * big, a[1] * big), (b[0] * big, b[1] * big)
            if slim:  # a thin graphite bezel that follows each LED instead of one big oval
                du, ds = b[0] - a[0], b[1] - a[1]
                eu, es = (.014 * v / math.hypot(du, ds) for v in (du, ds))
                strip(bm("Lamp_Housing", smoke), at(a[0] - eu, a[1] - es), at(b[0] + eu, b[1] + es), width + .026, .012)
            strip(led, at(*a), at(*b), width, .024 if slim else .028)
        if c["lamp"] == "triangle":
            for o in (-.15, 0, .15):
                pts = ((o * .4 - .07, o - .06), (o * .4 + .09, o), (o * .4 - .07, o + .06))
                patch(led, [at(u, v) for u, v in pts], .03)
        # FIA safety louvres over the front wheels and channel vents behind them
        for j in range(5):
            x = axles[1] - .2 + j * .09
            strip(bm("Hood_Vents", mats["carbon_matte"]), (x, sd * hw * .68), (x - .04, sd * hw * .9), .038, .008)
        patch(dark, [(X(.66), sd * hw * .36), (X(.56), sd * hw * .4), (X(.56), sd * hw * .56), (X(.66), sd * hw * .52)], .008)
        if c["lamp"] == "why":  # NACA ducts
            patch(dark, [(X(.5), sd * hw * .66), (X(.42), sd * hw * .6), (X(.42), sd * hw * .78)], .008)

    if c.get("kidneys"):
        for sd in (-1, 1):
            loop = [(sd * y, z) for y, z in ((.025, .13), (.25, .14), (.31, .27), (.25, .37), (.05, .39))]
            plate(dark, loop, .05)
            cy, cz = (sum(p[i] for p in loop) / len(loop) for i in (0, 1))
            rim = [(cy + (y - cy) * .84, cz + (z - cz) * .84) for y, z in loop]
            for mesh, pts, depth, r in ((carbon, loop, .115, .022), (led, rim, .062, .014)):
                for (ya, za), (yb, zb_) in zip(pts, pts[1:] + pts[:1]):
                    bar(mesh, (bow(hl, ya) + depth, ya, za), (bow(hl, yb) + depth, yb, zb_), r)
            for (ya, za) in loop:  # side walls that give the surround its depth
                bar(carbon, (bow(hl, ya) + .04, ya, za), (bow(hl, ya) + .115, ya, za), .02)
            for y in (.085, .145, .205):
                bar(carbon, (bow(hl, y) + .058, sd * y, .165), (bow(hl, y) + .058, sd * y, .35), .006, 6)

    # Narrow teardrop canopy
    cw, tf_c, tr_c, roof = c["cab"]
    def canopy(t):
        k = (t - tr_c) / (tf_c - tr_c)
        z = interp([(0, centre(tr_c) + .2), (.45, roof), (.62, roof), (1, centre(tf_c) + .02)], k)
        return z, cw * interp([(0, .45), (.45, .92), (.7, 1.0), (1, .62)], k)

    def ringed(mesh, sections):
        made = []
        for t, z0, z1, w in sections:
            made.append([mesh.verts.new((X(t), w * math.copysign(abs(math.cos(q)) ** .8, math.cos(q)),
                        z0 + (z1 - z0) * abs(math.sin(q)) ** .65)) for q in [math.pi * i / 24 for i in range(25)]])
        for a, b in zip(made, made[1:]):
            for i in range(24):
                mesh.faces.new((a[i], a[i + 1], b[i + 1], b[i])).smooth = True

    ts = [tr_c + (tf_c - tr_c) * i / 24 for i in range(25)]
    ringed(bm("Glass_Canopy", mats["glass_visor"]), [(t, centre(t) - .08, *canopy(t)) for t in ts])
    ringed(body, [(t, canopy(t)[0] - .08, canopy(t)[0] + .008, canopy(t)[1] * .66) for t in ts[4:16]])
    for sd in (-1, 1):
        for a, b in zip(ts, ts[1:]):
            bar(dark, (X(a), sd * canopy(a)[1], centre(a) + .02), (X(b), sd * canopy(b)[1], centre(b) + .02), .02, 6)
        my, mz = sd * (cw + .24), centre(.68) + .2
        add_box(bm("Body_Mirrors", accent), (X(.685), my, mz), (.12, .17, .075))
        bar(carbon, (X(.685), sd * cw * .9, centre(.68) + .05), (X(.685), my, mz - .03), .014)
    bar(dark, (X(tf_c) - .02, .05, centre(tf_c) + .04), (X(tf_c - .1), -.16, canopy(tf_c - .1)[0] + .012), .008)
    strip_t = [tf_c - (tf_c - tr_c) * .38, tf_c - (tf_c - tr_c) * .28]
    sun = bm("Sun_Strip", banner_m)
    e = [[sun.verts.new((X(t), y, canopy(t)[0] + .012)) for y in (-canopy(t)[1] * .6, canopy(t)[1] * .6)] for t in strip_t]
    sun.faces.new((e[0][0], e[1][0], e[1][1], e[0][1]))
    scoop_x = X(tr_c) + (tf_c - tr_c) * L * .45
    add_box(body, (scoop_x, 0, roof + .05), (.42, .22, .09))
    add_box(dark, (scoop_x + .22, 0, roof + .05), (.02, .17, .06))

    # Driver, seat, low-poly tubular rollcage & steering wheel under the canopy
    mt = tr_c + (tf_c - tr_c) * .6
    seat = bm("Cockpit_Interior", mats["cockpit_alcantara"])
    add_box(seat, (X(mt) - .16, 0, centre(mt)), (.14, .4, .36))
    bar(bm("Driver_Helmet", mats["helmet"]), (X(mt), 0, roof - .3), (X(mt), 0, roof - .13), .11, 12)
    cage = bm("Roll_Cage", mats["carbon_matte"])
    for sd in (-1, 1):
        bar(cage, (X(mt) - .32, sd * cw * .72, centre(mt) - .08), (X(mt) - .26, sd * cw * .56, roof - .08), .015, 6)
        bar(cage, (X(mt) - .26, sd * cw * .56, roof - .08), (X(mt) + .30, sd * cw * .52, roof - .10), .014, 6)
    bar(cage, (X(mt) - .26, -cw * .56, roof - .08), (X(mt) - .26, cw * .56, roof - .08), .015, 6)
    wheel = create_empty("Steering_Wheel", location=(X(mt) + .28, 0, centre(mt) + .1), parent=root, col=col, display_size=.06)
    add_box(bm("Steering_Wheel_Mesh", mats["carbon"], wheel), (0, 0, 0), (.025, .28, .1))

    # Shark fin, wing, endplates and swan necks
    wz = .97 if c.get("biplane") else c.get("wing", 1.02)
    wx = -hl + .16
    fin = bm("Shark_Fin", mats["carbon"])
    add_plate_strip(fin, [(scoop_x - .2, roof), (wx + .12, min(c["fin"], wz + .16)), (wx + .02, centre(.04)), (X(.2), centre(.2) - .02),
                          (X(tr_c) + .1, centre(tr_c) + .12)], y_center=0, thickness=.022)
    wing = bm("Aero_RearWing", mats["carbon"])
    span = hw * .9
    for dx, dz, chord in [(.16, 0, .3)] + ([(-.06, .13, .19)] if c.get("biplane") else []):
        add_extruded_airfoil(bm=wing, y_stations=[-span + span * i / 8 for i in range(17)], chord_fn=lambda _y: chord,
                             x_le_fn=lambda _y: wx + dx, z_le_fn=lambda _y: wz + dz, aoa_deg_fn=lambda _y: -10,
                             thickness_ratio=.12, camber=.09, n_side=6)
    top = .18 if c.get("biplane") else .11
    for sd in (-1, 1):
        add_plate_strip(wing, [(wx + .22, wz - .08), (wx + .15, wz + top), (wx - .2, wz + top + .02), (wx - .14, wz - .2)],
                        y_center=sd * span, thickness=.018)
        neck = [(wx + .5, .55), (wx + .42, wz + .14), (wx + .1, wz + .02)]
        pts = [tuple((1 - q) ** 2 * neck[0][i] + 2 * q * (1 - q) * neck[1][i] + q * q * neck[2][i] for i in (0, 1)) for q in [j / 8 for j in range(9)]]
        for a, b in zip(pts, pts[1:]):
            bar(wing, (a[0], sd * .32, a[1]), (b[0], sd * .32, b[1]), .019)
    create_empty("DRS_Flap", location=(wx - .12, 0, wz + .06), parent=root, col=col, display_size=.07)

    # Splitter lip following the nose, diffuser, tail lights (inset on LMP2 for strict spec length)
    lip = bm("Front_Lip", mats["carbon"])
    wl = half(.98) * .9
    ys = [wl * (i / 12 - 1) for i in range(25)]
    lip_ext = 0.0 if spec.id in ("oreca_07_lmp2", "ligier_js_p217_lmp2") else 0.08
    outline = [(bow(hl, y) + lip_ext, y) for y in ys] + [(hl - .65, y) for y in reversed(ys)]
    plates = [[lip.verts.new((x, y, rh + dz)) for x, y in outline] for dz in (-.012, .012)]
    lip.faces.new(plates[0])
    lip.faces.new(plates[1])
    for i in range(len(outline)):
        n = (i + 1) % len(outline)
        lip.faces.new((plates[0][i], plates[0][n], plates[1][n], plates[1][i]))

    # FIA WEC / LMP2 front-fender pressure-relief wheel-arch louvre slats, wiper & pitot probe
    # (mirrors already provided cleanly by Body_Mirrors!)
    wec_hw = bm("WEC_Hardware", mats["carbon"])
    for sd in (-1, 1):
        # 4 front-fender wheel-arch relief louvre slats atop each front pod
        for li in range(4):
            lx = axles[1] + 0.14 - li * 0.095
            add_box(wec_hw, (lx, sd * (hw * 0.72), c["pod"] + 0.012), (0.045, 0.24, 0.012))
        # Front splitter vertical aero strakes seated solidly onto the front lip
        sy_str = sd * (wl * 0.72)
        add_box(wec_hw, (bow(hl, sy_str) - 0.10, sy_str, rh + 0.055), (0.18, 0.014, 0.085))
    # Central endurance windshield wiper & canopy pitot probe
    ensure_cylinder_between(wec_hw, (X(tf_c) - 0.04, 0.0, centre(tf_c) + 0.02), (X(tf_c) - 0.26, 0.02, roof - 0.12), 0.007, 0.006, segments=6)
    ensure_cylinder_between(wec_hw, (X(tr_c) + 0.25, 0.0, roof + 0.02), (X(tr_c) + 0.25, 0.0, min(spec.height + 0.04, roof + 0.06)), 0.004, 0.004, segments=6)
    diff = bm("Aero_Diffuser", mats["carbon"])
    add_box(diff, (0, 0, rh + .005), (L * .74, hw * 1.7, .02))
    for y in (-.7, -.47, -.23, 0, .23, .47, .7):
        add_plate_strip(diff, [(-hl + .7, rh + .01), (-hl - .05, rh + .08), (-hl - .05, rh + .28), (-hl + .7, rh + .08)],
                        y_center=y, thickness=.016)
    brake = bm("Brake_Lights", mats["brake_light"])
    if spec.id == "lamborghini_sc63":
        for sd in (-1, 1):
            for dy, dz in ((-.14, .07), (.14, 0), (-.05, -.08)):
                bar(brake, (-hl - .02, sd * .68, .56), (-hl - .02, sd * (.68 + dy), .56 + dz), .016)
    elif spec.id == "cadillac_v_series_r":
        # Iconic vertical stacked rear LED blades flanking the diffuser
        for sd in (-1, 1):
            add_box(brake, (-hl - .015, sd * .86, .52), (.022, .028, .44))
            add_box(brake, (-hl - .018, sd * .79, .48), (.018, .020, .30))
    else:
        add_box(brake, (-hl - .014, 0, .62), (.02, hw * 1.7, .032))
        if spec.id in ("ferrari_499p", "porsche_963"):
            add_box(brake, (-hl - .016, 0, .66), (.016, hw * 1.56, .016))
    add_box(bm("Rain_Light", mats["rain_light"]), (-hl - .03, 0, .38), (.03, .11, .06))

    # Livery atlas UVs: top view in the upper half, then right and left sides
    uv = body.loops.layers.uv.new("UVMap")
    body.normal_update()
    for f in body.faces:
        side = f in flank
        right = f.calc_center_median().y < 0
        for loop in f.loops:
            x, y, z = loop.vert.co
            if side:
                loop[uv].uv = (.5 + (1 if right else -1) * x / L, (.25 if right else 0) + min(.999, max(0, z / 1.5)) * .25)
            else:
                loop[uv].uv = (.5 + x / L, .5 + (min(1, max(-1, y / hw)) * .5 + .5) * .5)

    for name, (mesh, m, parent) in groups.items():
        obj = create_mesh_object(name, mesh, m, parent=parent, col=col)
        if name == "Body_Shell":
            obj.data.materials.append(mats["carbon_matte"])
        if name in ("Body_Shell", "Glass_Canopy", "Aero_RearWing", "Lamp_Housing", "Hood_Vents"):
            obj.data.polygons.foreach_set("use_smooth", [True] * len(obj.data.polygons))
            obj.data.set_sharp_from_angle(angle=math.radians(35))
    create_empty("Exhaust_Anchor", location=(-hl - .06, 0, .36), parent=root, col=col, display_size=.07)

    lamp = mats["headlight"].node_tree.nodes["Principled BSDF"]
    lamp.inputs["Emission Strength"].default_value = 6.0

    tree = mats["livery"].node_tree
    pb = tree.nodes["Principled BSDF"]
    for link in list(tree.links):
        if link.to_socket.name == "Base Color":
            tree.links.remove(link)
    img = bpy.data.images.load(os.path.join(os.path.dirname(os.path.abspath(__file__)), "liveries", f"{spec.id}.png"))
    img.pack()
    tex = tree.nodes.new("ShaderNodeTexImage")
    tex.image = img
    tree.links.new(tex.outputs["Color"], pb.inputs["Base Color"])
    for key, val in (("Roughness", .17), ("Metallic", .4), ("Coat Weight", 1.0), ("Coat Roughness", .04)):
        pb.inputs[key].default_value = val
    mats["carbon"].node_tree.nodes["Principled BSDF"].inputs["Roughness"].default_value = .35
    tb = mats["tire_compound"].node_tree.nodes.get("Principled BSDF")
    if tb:
        tb.inputs["Base Color"].default_value = (.012, .012, .014, 1)
        tb.inputs["Emission Color"].default_value = (0, 0, 0, 1)
