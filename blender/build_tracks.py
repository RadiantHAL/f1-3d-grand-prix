"""
build_tracks.py  --  F1 circuit environment assets for a Three.js game.

    blender --background --python build_tracks.py

Blender 4.x / 5.x.  Exports 10 .glb files (+ circuit_layout.json) to ./output_models/
Existing car models are never touched.

Conventions
-----------
* Everything is AUTHORED in game space (x = along track, y = up, z = across track / forward,
  meters, bottom-centre origin at y=0) and converted to Blender Z-up in one place (finish()),
  then exported with export_yup=True -> identical axes in glTF / Three.js.
* Props face +Z.  Pit buildings / garages / tyre walls / fences run along X and face +Z
  (toward the track / pit lane).  Start gantry spans Z (pillars outside +-16 m), lights face +-X.
* Exact material names are used so Three.js can recolor them at runtime.
"""
import bpy, bmesh, math, os, json, random
from mathutils import Vector, Matrix, Euler

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "output_models")

# --------------------------------------------------------------------------------------
# Materials  (name: base colour (linear), metallic, roughness, emission (colour, strength), alpha)
# --------------------------------------------------------------------------------------
MATS = {
    "GarageTrim":      ((0.86, 0.07, 0.11), 0.35, 0.28, None, 1.0),
    "Banner":          ((0.86, 0.07, 0.11), 0.30, 0.45, None, 1.0),
    "Steel":           ((0.78, 0.82, 0.88), 0.80, 0.28, None, 1.0),
    "StartLight":      ((1.00, 0.08, 0.08), 0.20, 0.10, ((1.0, 0.08, 0.08), 8.0), 1.0),
    "Housing":         ((0.07, 0.08, 0.11), 0.35, 0.45, None, 1.0),
    "GreenStrip":      ((0.12, 0.92, 0.38), 0.20, 0.10, ((0.13, 1.0, 0.41), 6.0), 1.0),
    "GarageWall":      ((0.12, 0.16, 0.23), 0.30, 0.52, None, 1.0),
    "GarageFloor":     ((0.22, 0.27, 0.35), 0.20, 0.35, None, 1.0),
    "GarageLight":     ((0.97, 0.98, 1.00), 0.20, 0.10, ((1.0, 1.0, 1.0), 10.0), 1.0),
    "TelemetryScreen": ((0.08, 0.72, 0.95), 0.20, 0.15, ((0.10, 0.75, 1.0), 4.0), 1.0),
    "ToolChest":       ((0.72, 0.08, 0.10), 0.40, 0.32, None, 1.0),
    "SafetyBollard":   ((0.98, 0.80, 0.08), 0.25, 0.32, None, 1.0),
    "TireRubber":      ((0.05, 0.05, 0.06), 0.04, 0.92, None, 1.0),
    "CarbonFiber":     ((0.07, 0.08, 0.10), 0.30, 0.40, None, 1.0),
    "Concrete":        ((0.26, 0.28, 0.32), 0.00, 0.85, None, 1.0),
    "Grass":           ((0.12, 0.42, 0.10), 0.00, 0.95, None, 1.0),
    # extras (not recolored by the game, but needed by the props)
    "Glass":           ((0.03, 0.06, 0.12), 0.00, 0.03, None, 0.28),
    "Seat":            ((0.05, 0.14, 0.45), 0.00, 0.60, None, 1.0),
    "SeatAlt":         ((0.70, 0.07, 0.08), 0.00, 0.60, None, 1.0),
    "RoofSheet":       ((0.14, 0.17, 0.22), 0.60, 0.38, None, 1.0),
    "BoardWhite":      ((0.90, 0.90, 0.92), 0.00, 0.50, None, 1.0),
    "Trunk":           ((0.16, 0.09, 0.05), 0.00, 0.95, None, 1.0),
    "PineLeaf":        ((0.03, 0.22, 0.07), 0.00, 0.95, None, 1.0),
    "Foliage":         ((0.10, 0.38, 0.08), 0.00, 0.95, None, 1.0),
    "SakuraBlossom":   ((0.95, 0.55, 0.68), 0.00, 0.90, None, 1.0),
}


def get_mat(name):
    m = bpy.data.materials.get(name)
    if m:
        return m
    col, met, rou, emi, alpha = MATS[name]
    m = bpy.data.materials.new(name)
    try:
        m.use_nodes = True          # deprecated (always on) in newer Blender; harmless
    except Exception:
        pass
    bsdf = next((n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED"), None)
    if bsdf is None:
        bsdf = m.node_tree.nodes.new("ShaderNodeBsdfPrincipled")

    def put(keys, val):
        for k in keys:
            if k in bsdf.inputs:
                bsdf.inputs[k].default_value = val
                return

    put(["Base Color"], (*col, 1.0))
    put(["Metallic"], met)
    put(["Roughness"], rou)
    if emi:
        put(["Emission Color", "Emission"], (*emi[0], 1.0))
        put(["Emission Strength"], emi[1])
    if alpha < 1.0:
        put(["Alpha"], alpha)
        for attr, val in (("blend_method", "BLEND"), ("surface_render_method", "BLENDED")):
            try:
                setattr(m, attr, val)
            except Exception:
                pass
    return m


# --------------------------------------------------------------------------------------
# Raw geometry generators (local space, no dependency on bmesh.ops primitive signatures)
# --------------------------------------------------------------------------------------
def g_box(bm, sx, sy, sz):
    v = [bm.verts.new((x * sx / 2, y * sy / 2, z * sz / 2)) for x in (-1, 1) for y in (-1, 1) for z in (-1, 1)]
    for f in ((0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)):
        bm.faces.new([v[i] for i in f])


def g_frustum(bm, r1, r2, h, seg):          # axis = local Z, r2 == 0 -> cone
    b = [bm.verts.new((r1 * math.cos(2 * math.pi * i / seg), r1 * math.sin(2 * math.pi * i / seg), -h / 2)) for i in range(seg)]
    if r2 <= 1e-6:
        apex = bm.verts.new((0, 0, h / 2))
        for i in range(seg):
            bm.faces.new((b[i], b[(i + 1) % seg], apex))
    else:
        t = [bm.verts.new((r2 * math.cos(2 * math.pi * i / seg), r2 * math.sin(2 * math.pi * i / seg), h / 2)) for i in range(seg)]
        for i in range(seg):
            j = (i + 1) % seg
            bm.faces.new((b[i], b[j], t[j], t[i]))
        bm.faces.new(t)
    bm.faces.new(b[::-1])


def g_sphere(bm, seg, rings):               # unit sphere
    top, bot = bm.verts.new((0, 0, 1)), bm.verts.new((0, 0, -1))
    rs = []
    for j in range(1, rings):
        th = math.pi * j / rings
        rs.append([bm.verts.new((math.sin(th) * math.cos(2 * math.pi * i / seg),
                                 math.sin(th) * math.sin(2 * math.pi * i / seg), math.cos(th))) for i in range(seg)])
    for i in range(seg):
        j = (i + 1) % seg
        bm.faces.new((top, rs[0][j], rs[0][i]))
        for k in range(len(rs) - 1):
            bm.faces.new((rs[k][i], rs[k][j], rs[k + 1][j], rs[k + 1][i]))
        bm.faces.new((bot, rs[-1][i], rs[-1][j]))


def g_torus(bm, R, r, seg, sub):            # axis = local Z
    vs = []
    for i in range(seg):
        a = 2 * math.pi * i / seg
        vs.append([bm.verts.new(((R + r * math.cos(2 * math.pi * j / sub)) * math.cos(a),
                                 (R + r * math.cos(2 * math.pi * j / sub)) * math.sin(a),
                                 r * math.sin(2 * math.pi * j / sub))) for j in range(sub)])
    for i in range(seg):
        for j in range(sub):
            bm.faces.new((vs[i][j], vs[(i + 1) % seg][j], vs[(i + 1) % seg][(j + 1) % sub], vs[i][(j + 1) % sub]))


AXIS = {"z": Matrix.Identity(4),
        "y": Matrix.Rotation(math.radians(-90), 4, "X"),     # local Z -> game +Y
        "x": Matrix.Rotation(math.radians(90), 4, "Y")}      # local Z -> game +X


def M(t=(0, 0, 0), r=(0, 0, 0)):
    return Matrix.Translation(Vector(t)) @ Euler([math.radians(a) for a in r], "XYZ").to_matrix().to_4x4()


def seg_matrix(p0, p1):                      # local Z runs p0 -> p1, centred on the midpoint
    z = (p1 - p0).normalized()
    ref = Vector((0, 1, 0)) if abs(z.y) < 0.99 else Vector((1, 0, 0))
    x = ref.cross(z).normalized()
    y = z.cross(x)
    c = (p0 + p1) / 2
    return Matrix(((x.x, y.x, z.x, c.x), (x.y, y.y, z.y, c.y), (x.z, y.z, z.z, c.z), (0, 0, 0, 1)))


# --------------------------------------------------------------------------------------
# Asset builder: one bmesh per (part, material) -> few objects, clean material slots
# --------------------------------------------------------------------------------------
class A:
    def __init__(self, name):
        self.name, self.cur, self.parts, self.stack = name, None, {}, [Matrix.Identity(4)]

    def part(self, name):
        self.cur = name

    def push(self, t=(0, 0, 0), r=(0, 0, 0)):
        self.stack.append(self.stack[-1] @ M(t, r))

    def pop(self):
        self.stack.pop()

    def _emit(self, mat, gen, local=None, bev=0.0, bseg=2):
        bm = bmesh.new()
        gen(bm)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
        if bev > 0:
            bmesh.ops.bevel(bm, geom=list(bm.edges), offset=bev, offset_type="OFFSET", segments=bseg,
                            profile=0.5, affect="EDGES", clamp_overlap=True)
        bmesh.ops.transform(bm, matrix=self.stack[-1] @ (local if local is not None else Matrix.Identity(4)),
                            verts=bm.verts[:])
        d = self.parts.setdefault(self.cur, {}).setdefault(mat, bmesh.new())
        mp = {v: d.verts.new(v.co) for v in bm.verts}
        for f in bm.faces:
            d.faces.new([mp[v] for v in f.verts])
        bm.free()

    # --- primitives (game-space coordinates) ---
    def box(self, mat, c, s, r=(0, 0, 0), bev=0.02):
        b = bev if min(s) > 0.08 else 0.0
        b = min(b, min(s) * 0.3)
        self._emit(mat, lambda bm: g_box(bm, *s), M(c, r), b, 2 if b >= 0.03 else 1)

    def cyl(self, mat, c, r1, h, axis="y", seg=12, r2=None, r=(0, 0, 0)):
        r2 = r1 if r2 is None else r2
        self._emit(mat, lambda bm: g_frustum(bm, r1, r2, h, seg), M(c, r) @ AXIS[axis])

    def cylp(self, mat, p0, p1, r1, r2=None, seg=8):
        p0, p1 = Vector(p0), Vector(p1)
        r2 = r1 if r2 is None else r2
        self._emit(mat, lambda bm: g_frustum(bm, r1, r2, (p1 - p0).length, seg), seg_matrix(p0, p1))

    def beam(self, mat, p0, p1, t=0.1, tt=None, bev=0.0):
        p0, p1 = Vector(p0), Vector(p1)
        tt = t if tt is None else tt
        self._emit(mat, lambda bm: g_box(bm, t, tt, (p1 - p0).length), seg_matrix(p0, p1), bev, 1)

    def sph(self, mat, c, rad, seg=8, rings=5, sc=(1, 1, 1)):
        S = Matrix.Diagonal(Vector((rad * sc[0], rad * sc[1], rad * sc[2], 1.0)))
        self._emit(mat, lambda bm: g_sphere(bm, seg, rings), M(c) @ S @ AXIS["y"])

    def tor(self, mat, c, R, r, axis="y", seg=10, sub=6):
        self._emit(mat, lambda bm: g_torus(bm, R, r, seg, sub), M(c) @ AXIS[axis])


def sharpen(bm, ang=math.radians(35)):
    for f in bm.faces:
        f.smooth = True
    for e in bm.edges:
        if len(e.link_faces) == 2:
            e.smooth = e.calc_face_angle(0.0) < ang


def finish(a):
    """game space -> Blender Z-up objects (rot X +90: (x,y,z)->(x,-z,y)); returns triangle count."""
    conv = Matrix.Rotation(math.pi / 2, 4, "X")
    tris = 0
    for pname, mats in a.parts.items():
        parent = None
        if pname:
            parent = bpy.data.objects.new(pname, None)
            bpy.context.scene.collection.objects.link(parent)
        for mname, bm in mats.items():
            bmesh.ops.transform(bm, matrix=conv, verts=bm.verts[:])
            sharpen(bm)
            base = f"{pname or a.name}_{mname}"
            me = bpy.data.meshes.new(base)
            bm.to_mesh(me)
            bm.free()
            if hasattr(me, "use_auto_smooth"):          # Blender <= 4.0
                me.use_auto_smooth = True
                me.auto_smooth_angle = math.pi
            me.materials.append(get_mat(mname))
            ob = bpy.data.objects.new(base, me)
            bpy.context.scene.collection.objects.link(ob)
            ob.parent = parent
            tris += sum(len(p.vertices) - 2 for p in me.polygons)
    return tris


# --------------------------------------------------------------------------------------
# Shared helpers
# --------------------------------------------------------------------------------------
FONT = {"D": ["11110", "10001", "10001", "10001", "10001", "10001", "11110"],
        "R": ["11110", "10001", "10001", "11110", "10100", "10010", "10001"],
        "S": ["01111", "10000", "10000", "01110", "00001", "00001", "11110"]}


def pixel_text(a, mat, s, center, right, up, px, face):
    """5x7 pixel letters made of boxes. face 'x' -> panel normal along X, 'z' -> along Z."""
    cols = len(s) * 6 - 1
    c0 = -(cols - 1) / 2.0
    size = (0.05, px, px) if face == "x" else (px, px, 0.05)
    for n, ch in enumerate(s):
        for ry, row in enumerate(FONT[ch]):
            for rx, bit in enumerate(row):
                if bit == "1":
                    u, v = (c0 + n * 6 + rx) * px, (3 - ry) * px
                    a.box(mat, Vector(center) + right * u + up * v, size, bev=0)


def bay_interior(a, cx, W, D, H, full):
    """Tool chests, telemetry, ceiling lights, bollards (+ air booms and tyre rack when full)."""
    z0 = -D / 2
    a.box("ToolChest", (cx - W / 2 + 1.6, 0.62, z0 + 0.8), (2.0, 1.0, 0.8), bev=0.03)
    a.box("ToolChest", (cx - W / 2 + 3.3, 0.45, z0 + 0.8), (1.2, 0.66, 0.8), bev=0.03)
    a.box("CarbonFiber", (cx + 0.6, 0.57, z0 + 1.3), (4.4, 0.9, 0.7), bev=0.03)           # pit-wall console
    for k in (-1, 1):
        a.box("Housing", (cx + k * 1.8 + 0.6, 2.5, z0 + 0.32), (3.0, 1.5, 0.1), bev=0.02)
        a.box("TelemetryScreen", (cx + k * 1.8 + 0.6, 2.5, z0 + 0.39), (2.7, 1.2, 0.04), bev=0)
    for z in (-D * 0.25, 0.0, D * 0.25):
        a.box("GarageLight", (cx, H - 0.2, z), (W - 2.4, 0.08, 0.4), bev=0)
    for sx in (-1, 1):
        x = cx + sx * (W / 2 - 0.5)
        a.cyl("SafetyBollard", (x, 0.45, D / 2 + 0.7), 0.11, 0.9, "y", 10)
        a.cyl("Housing", (x, 0.92, D / 2 + 0.7), 0.12, 0.06, "y", 10)
    if full:
        for bx in (cx + 2.4, cx - 0.6):
            a.box("Steel", (bx, H - 0.5, 0), (0.14, 0.14, D - 2.6), bev=0.01)               # air-boom rail
            a.cylp("Housing", (bx, H - 0.55, z0 + 3.5), (bx, 1.4, z0 + 3.5), 0.04, seg=6)    # hose
            a.box("Steel", (bx, 1.3, z0 + 3.5), (0.12, 0.2, 0.12), bev=0.01)                 # nozzle
        rx = cx + W / 2 - 0.9
        for dz in (-0.7, 0.7):
            for dx in (-0.4, 0.4):
                a.box("Steel", (rx + dx, 1.1, z0 + 2.4 + dz), (0.07, 2.2, 0.07), bev=0)
        for yy in (0.35, 1.15, 1.95):
            a.box("Steel", (rx, yy, z0 + 2.4), (1.0, 0.06, 1.6), bev=0)
            for dz in (-0.4, 0.4):
                a.tor("TireRubber", (rx, yy + 0.2, z0 + 2.4 + dz), 0.2, 0.12, "y", 10, 6)


# --------------------------------------------------------------------------------------
# 1. pit_building.glb
# --------------------------------------------------------------------------------------
def build_pit_building(a):
    N, BW, D, H = 6, 10.0, 14.0, 4.8
    W = N * BW
    a.box("GarageFloor", (0, 0.06, 0), (W, 0.12, D), bev=0)
    a.box("GarageWall", (0, H / 2, -D / 2 + 0.15), (W, H, 0.3))
    for i in range(N + 1):
        a.box("GarageWall", (-W / 2 + i * BW, H / 2, 0), (0.3, H, D))
    a.box("Concrete", (0, H + 0.25, 1.25), (W + 0.6, 0.5, D + 2.5))                  # slab + balcony
    a.box("GarageTrim", (0, H - 0.45, D / 2 + 0.1), (W, 0.9, 0.25))                  # bay fascia
    a.box("GarageTrim", (0, H + 0.25, D / 2 + 2.56), (W + 0.6, 0.5, 0.12))           # balcony edge
    for i in range(N):
        cx = -W / 2 + BW / 2 + i * BW
        a.box("Banner", (cx, H - 0.45, D / 2 + 0.26), (5.0, 0.55, 0.05), bev=0)       # sponsor plate
        bay_interior(a, cx, BW, D, H, full=False)

    # upper race-control / paddock level
    y0, h2 = H + 0.5, 3.4
    a.box("Concrete", (0, y0 + h2 / 2, -D / 2 + 0.2), (W + 0.6, h2, 0.4))
    for k in (-1, 1):
        a.box("Concrete", (k * (W / 2 + 0.1), y0 + h2 / 2, 0), (0.4, h2, D))
    a.box("Concrete", (0, y0 + 0.3, D / 2 - 0.4), (W, 0.6, 0.25))                    # knee wall
    a.box("Glass", (0, y0 + 0.6 + (h2 - 0.6) / 2, D / 2 - 0.4), (W - 0.2, h2 - 0.6, 0.06), bev=0)
    for i in range(int(W / 2.5) + 1):
        a.box("Steel", (-W / 2 + 0.1 + i * 2.5, y0 + h2 / 2, D / 2 - 0.4), (0.12, h2, 0.16), bev=0.01)
    a.box("Concrete", (0, y0 + h2 + 0.2, 1.0), (W + 0.8, 0.4, D + 3.0))              # roof over balcony
    a.box("GarageTrim", (0, y0 + h2 + 0.2, D / 2 + 2.56), (W + 0.8, 0.55, 0.1))
    zr = D / 2 + 2.3
    for i in range(N + 1):                                                           # roof columns
        a.cyl("Steel", (-W / 2 + i * BW, y0 + h2 / 2, zr), 0.12, h2, "y", 10)
    for i in range(int(W / 2.0) + 1):                                                # railing
        a.cyl("Steel", (-W / 2 + i * 2.0, y0 + 0.55, zr + 0.1), 0.03, 1.1, "y", 8)
    a.box("Steel", (0, y0 + 1.1, zr + 0.1), (W, 0.05, 0.05), bev=0)
    a.box("Glass", (0, y0 + 0.6, zr + 0.1), (W, 0.8, 0.03), bev=0)

    # stairs (solid treads) on the -X end + rails
    n, rise, run, xs, zs = 24, (H + 0.5) / 24.0, 0.28, -(W / 2 + 1.1), -D / 2 + 0.6
    for i in range(n):
        a.box("Concrete", (xs, (i + 1) * rise / 2, zs + i * run), (1.4, (i + 1) * rise, run), bev=0)
    a.box("Concrete", (xs, n * rise - 0.07, zs + n * run + 0.6), (1.4, 0.15, 1.6), bev=0.01)
    for k in (-1, 1):
        a.beam("Steel", (xs + k * 0.7, 0.95, zs), (xs + k * 0.7, n * rise + 0.95, zs + n * run), 0.05, 0.05)

    # rooftop floodlight masts
    yr = y0 + h2 + 0.4
    for i in range(7):
        x = -W / 2 + 2.0 + i * (W - 4.0) / 6.0
        a.cyl("Steel", (x, yr + 1.75, -2.0), 0.09, 3.5, "y", 8)
        a.push((x, yr + 3.7, -1.7), (20, 0, 0))
        a.box("Housing", (0, 0, 0), (3.2, 1.0, 0.22), bev=0.02)
        for lx in (-1.0, 0.0, 1.0):
            for ly in (-0.2, 0.2):
                a.box("GarageLight", (lx, ly, 0.13), (0.8, 0.32, 0.06), bev=0)
        a.pop()


# --------------------------------------------------------------------------------------
# 2. grandstand.glb
# --------------------------------------------------------------------------------------
def build_grandstand(a):
    W, rows, rise, run, zf = 40.0, 14, 0.45, 0.85, 6.5
    for i in range(rows):
        y, z = (i + 1) * rise, zf - i * run
        a.box("Concrete", (0, y / 2, z), (W, y, run), bev=0.01)
    secs, gap, margin = 4, 1.6, 0.4
    sw = (W - (secs - 1) * gap - 2 * margin) / secs
    for i in range(rows):
        y, z = (i + 1) * rise, zf - i * run
        for s in range(secs):
            x0 = -W / 2 + margin + s * (sw + gap)
            a.box("Seat", (x0 + sw / 2, y + 0.18, z + 0.1), (sw, 0.36, 0.38), bev=0)
            n = int(sw / 0.5)
            for k in range(n):
                alt = (i * 3 + k + s) % 9 == 0
                a.box("SeatAlt" if alt else "Seat", (x0 + (k + 0.5) * sw / n, y + 0.58, z - 0.1),
                      (sw / n - 0.06, 0.44, 0.06), bev=0)
    zN, yN = zf - (rows - 1) * run, rows * rise
    # front hoarding (sponsor fascia) + tinted glass safety balustrade
    a.box("Concrete", (0, 0.35, zf + run / 2 + 0.5), (W, 0.7, 0.3))
    a.box("Banner", (0, 0.45, zf + run / 2 + 0.67), (W - 0.2, 0.8, 0.04), bev=0)
    zr = zf + run / 2 + 0.25
    for i in range(int(W / 2) + 1):
        a.cyl("Steel", (-W / 2 + i * 2.0, rise + 0.55, zr), 0.032, 1.15, "y", 10)
    a.box("Glass", (0, rise + 0.62, zr), (W - 0.2, 0.92, 0.04), bev=0)
    for yy in (rise + 1.15, rise + 0.14):
        a.box("Steel", (0, yy, zr), (W, 0.06, 0.06), bev=0)
    for s in range(secs - 1):                                                    # aisle handrails
        xa = -W / 2 + margin + (s + 1) * sw + s * gap + gap / 2
        for k in (-1, 1):
            a.beam("Steel", (xa + k * 0.7, rise + 1.0, zf), (xa + k * 0.7, yN + 1.0, zN), 0.05, 0.05)
    # VIP skybox gallery behind the upper deck
    a.box("GarageWall", (0, yN + 1.45, zN - 1.3), (W, 2.9, 2.2), bev=0.03)
    a.box("Glass", (0, yN + 1.45, zN - 0.18), (W - 1.2, 1.85, 0.06), bev=0)
    a.box("GarageLight", (0, yN + 2.45, zN - 0.55), (W - 3.0, 0.12, 0.16), bev=0)
    # roof: cantilever trusses on rear columns
    zc, yb, yf, zfront = zN - 1.5, 12.6, 10.4, zf + 2.0
    xs = [-20 + i * 5.0 for i in range(9)]
    for x in xs:
        a.cyl("Steel", (x, yb / 2, zc), 0.22, yb, "y", 10)
        a.box("Concrete", (x, 0.15, zc), (0.9, 0.3, 0.9), bev=0.02)
        top0, top1 = Vector((x, yb, zc)), Vector((x, yf, zfront))
        bot0, bot1 = Vector((x, yb - 1.1, zc)), Vector((x, yf - 0.1, zfront))
        a.beam("Steel", top0, top1, 0.16, 0.16)
        a.beam("Steel", bot0, bot1, 0.14, 0.14)
        for i in range(6):
            t0, t1 = i / 6.0, (i + 1) / 6.0
            if i % 2 == 0:
                a.beam("Steel", top0.lerp(top1, t0), bot0.lerp(bot1, t1), 0.08, 0.08)
            else:
                a.beam("Steel", bot0.lerp(bot1, t0), top0.lerp(top1, t1), 0.08, 0.08)
    a.beam("RoofSheet", Vector((0, yb + 0.15, zc)), Vector((0, yf + 0.15, zfront)), W + 1.0, 0.12)
    a.box("Banner", (0, yf - 0.35, zfront + 0.04), (W + 1.0, 1.0, 0.06), bev=0)   # roof sponsor fascia
    for z in (zc,):
        a.box("Steel", (0, yb - 0.5, z - 0.1), (W, 0.12, 0.12), bev=0)            # rear purlin


# --------------------------------------------------------------------------------------
# 3. tyre_wall.glb  (8 m, tileable on X)
# --------------------------------------------------------------------------------------
def build_tyre_wall(a):
    for k in (-1, 1):                                       # two 4 m interlocking concrete blocks
        a.box("Concrete", (k * 2.0, 0.75, -0.75), (3.96, 1.5, 0.5), bev=0.04)
        a.box("Concrete", (k * 2.0, 1.55, -0.75), (3.5, 0.1, 0.4), bev=0.02)
    a.box("Steel", (0, 1.05, -0.48), (0.6, 0.45, 0.05), bev=0.01)               # link plate at the joint
    for sx in (-1, 1):
        a.box("Steel", (sx * 3.95, 1.05, -0.48), (0.1, 0.45, 0.05), bev=0)       # half plates at the ends
    n, pitch = 11, 8.0 / 11
    for layer in range(3):
        y = 0.17 + layer * 0.34
        for row, z in enumerate((-0.14, 0.57)):
            cnt = n if row == 0 else n - 1
            off = pitch / 2 if row == 0 else pitch
            for i in range(cnt):
                a.tor("TireRubber", (-4 + off + i * pitch, y, z), 0.2, 0.15, "y", 16, 10)
    a.box("Housing", (0, 1.04, 0.22), (7.9, 0.05, 1.6), bev=0.01)               # tyre cap plate
    for i in range(4):                                                          # TecPro-style fascia
        a.box("Banner" if i % 2 == 0 else "Concrete", (-3.0 + i * 2.0, 0.55, 1.0), (1.94, 1.05, 0.08), bev=0.03)
    for yy in (0.2, 0.55, 0.9):
        a.box("Steel", (0, yy, 1.06), (8.0, 0.05, 0.03), bev=0)


# --------------------------------------------------------------------------------------
# 4. braking_board.glb   (150 / 100 / 50 m -> 3 / 2 / 1 red slashes, as on real circuits)
# --------------------------------------------------------------------------------------
def build_braking_board(a):
    for xc, dist, n in ((-3.2, 150, 3), (0.0, 100, 2), (3.2, 50, 1)):
        a.part(f"Board_{dist}")
        a.push((xc, 0, 0))
        a.box("Concrete", (0, 0.06, 0), (1.5, 0.12, 0.6), bev=0.02)
        for sx in (-0.6, 0.6):
            a.cyl("Steel", (sx, 1.5, -0.05), 0.05, 3.0, "y", 10)
        a.box("BoardWhite", (0, 2.3, 0.0), (1.8, 1.4, 0.06), bev=0.02)
        for sy in (1.6, 3.0):
            a.box("Steel", (0, sy, 0.0), (1.9, 0.06, 0.1), bev=0.01)
        for sx in (-0.95, 0.95):
            a.box("Steel", (sx, 2.3, 0.0), (0.06, 1.46, 0.1), bev=0.01)
        for i in range(n):
            a.box("Banner", ((i - (n - 1) / 2.0) * 0.42, 2.3, 0.045), (0.16, 1.5, 0.02), r=(0, 0, -30), bev=0)
        a.pop()


# --------------------------------------------------------------------------------------
# 5. drs_board.glb
# --------------------------------------------------------------------------------------
def border(a, c, w, h, face, t=0.07):
    x, y, z = c
    for sy in (-1, 1):
        a.box("GreenStrip", (x, y + sy * (h / 2 - t / 2), z), (0.05, t, w) if face == "x" else (w, t, 0.05), bev=0)
    for sx in (-1, 1):
        off = sx * (w / 2 - t / 2)
        a.box("GreenStrip", (x, y, z + off) if face == "x" else (x + off, y, z),
              (0.05, h, t) if face == "x" else (t, h, 0.05), bev=0)


def build_drs_board(a):
    # overhead cantilever gantry: board faces +-X (oncoming cars)
    a.part("DRS_Overhead")
    a.push((-6, 0, 0))
    a.box("Concrete", (0, 0.25, -1.5), (1.6, 0.5, 1.6), bev=0.03)
    a.cyl("Steel", (0, 4.25, -1.5), 0.25, 8.0, "y", 12, r2=0.18)
    a.beam("Steel", (0, 8.0, -1.5), (0, 8.0, 7.5), 0.22, 0.3)
    a.beam("Steel", (0, 4.6, -1.5), (0, 7.8, 4.5), 0.12, 0.12)
    for dz in (-1.5, 1.5):
        a.beam("Steel", (0, 7.85, 5.5 + dz), (0, 7.0, 5.5 + dz), 0.08, 0.08)
    a.box("Housing", (0, 5.9, 5.5), (0.28, 2.2, 4.6), bev=0.03)
    border(a, (0.16, 5.9, 5.5), 4.6, 2.2, "x")
    border(a, (-0.16, 5.9, 5.5), 4.6, 2.2, "x")
    pixel_text(a, "GreenStrip", "DRS", (0.16, 5.9, 5.5), Vector((0, 0, -1)), Vector((0, 1, 0)), 0.2, "x")
    pixel_text(a, "GreenStrip", "DRS", (-0.16, 5.9, 5.5), Vector((0, 0, 1)), Vector((0, 1, 0)), 0.2, "x")
    a.box("GreenStrip", (0, 7.68, 2.0), (0.06, 0.06, 7.0), bev=0)
    a.pop()
    # roadside post sign: faces +Z
    a.part("DRS_Roadside")
    a.push((5, 0, 0))
    a.box("Concrete", (0, 0.06, 0), (0.9, 0.12, 0.9), bev=0.02)
    a.cyl("Steel", (0, 1.7, -0.05), 0.08, 3.4, "y", 10)
    a.box("Housing", (0, 3.1, 0.0), (2.2, 1.4, 0.1), bev=0.02)
    border(a, (0, 3.1, 0.06), 2.2, 1.4, "z", 0.06)
    pixel_text(a, "GreenStrip", "DRS", (0, 3.1, 0.06), Vector((1, 0, 0)), Vector((0, 1, 0)), 0.1, "z")
    a.pop()


# --------------------------------------------------------------------------------------
# 6. track_trees.glb   (three separate nodes: Pine / ParkTree / Sakura)
# --------------------------------------------------------------------------------------
def build_track_trees(a):
    rnd = random.Random(11)
    a.part("Pine")
    a.push((-9, 0, 0))
    a.cyl("Grass", (0, 0.05, 0), 1.85, 0.1, "y", 16, r2=1.45)
    a.cyl("Trunk", (0, 1.5, 0), 0.38, 3.0, "y", 12, r2=0.18)
    for i in range(7):
        h = 2.8 - i * 0.14
        r1 = 3.2 - 0.38 * i
        a.cyl("PineLeaf", (0, 1.7 + i * 1.75 + h / 2, 0), r1, h, "y", 14, r2=0.05, r=(0, 26 * i, 0))
    a.pop()

    a.part("ParkTree")
    a.cyl("Grass", (0, 0.05, 0), 2.0, 0.1, "y", 16, r2=1.55)
    a.cyl("Trunk", (0, 2.3, 0), 0.52, 4.6, "y", 12, r2=0.28)
    a.cylp("Trunk", (0, 3.6, 0), (-1.7, 6.2, 0.7), 0.23, 0.13, 10)
    a.cylp("Trunk", (0, 4.0, 0), (1.8, 6.4, -0.6), 0.23, 0.13, 10)
    a.cylp("Trunk", (0, 4.1, 0), (-0.4, 6.8, -1.7), 0.18, 0.10, 8)
    a.sph("Foliage", (0, 8.2, 0), 3.3, 14, 9, (1.05, 0.86, 1.0))
    for c, rd in (
        ((-2.3, 6.9, 0.9), 2.3), ((2.4, 7.0, -0.8), 2.4), ((0.4, 9.6, 0.6), 2.1),
        ((-0.9, 7.2, -2.1), 2.1), ((1.3, 8.4, 1.9), 1.9), ((-1.6, 8.7, 1.2), 1.8),
    ):
        a.sph("Foliage", (c[0] + rnd.uniform(-.2, .2), c[1], c[2] + rnd.uniform(-.2, .2)), rd, 12, 8, (1.0, 0.86, 1.0))

    a.part("Sakura")
    a.push((9, 0, 0))
    a.cyl("Grass", (0, 0.05, 0), 2.0, 0.1, "y", 16, r2=1.55)
    a.cylp("Trunk", (0, 0, 0), (0.5, 2.4, 0.2), 0.42, 0.30, 12)
    a.cylp("Trunk", (0.5, 2.3, 0.2), (-0.4, 4.5, 0.0), 0.30, 0.19, 10)
    for p0, p1 in (
        ((0.2, 3.3, 0.1), (2.3, 5.1, 0.7)),
        ((0.0, 3.6, 0.0), (-2.5, 5.2, -0.6)),
        ((0.1, 4.0, 0.0), (0.6, 5.9, -1.9)),
    ):
        a.cylp("Trunk", p0, p1, 0.17, 0.09, 10)
    for c, rd in (
        ((0, 6.3, 0), 2.8), ((2.6, 5.4, 0.8), 2.2), ((-2.7, 5.5, -0.7), 2.3),
        ((0.7, 5.7, -2.2), 2.1), ((-0.8, 7.5, 0.9), 2.0), ((1.6, 7.0, 1.6), 1.8),
        ((-1.4, 6.8, 1.5), 1.6),
    ):
        a.sph("SakuraBlossom", c, rd, 14, 9, (1.05, 0.78, 1.0))
    a.pop()


# --------------------------------------------------------------------------------------
# 7. catch_fence.glb  (10 m, tileable on X)
# --------------------------------------------------------------------------------------
def build_catch_fence(a):
    a.box("Concrete", (0, 0.3, 0), (10.0, 0.6, 0.7), bev=0.05)
    for x in (-4.9, -2.45, 0.0, 2.45, 4.9):
        a.box("Steel", (x, 4.3, 0), (0.16, 7.4, 0.16), bev=0.02)
        a.box("Steel", (x, 0.65, 0), (0.4, 0.1, 0.4), bev=0.01)
        a.beam("Steel", (x, 6.6, 0), (x, 8.9, 0.95), 0.12, 0.12)
    a.box("Steel", (0, 8.9, 0.95), (10.0, 0.08, 0.08), bev=0)
    for i in range(19):
        a.cyl("Housing", (0, 1.0 + i * 0.38, 0.1), 0.012, 10.0, "x", 4)
    for i in range(20):
        a.cyl("Housing", (-4.75 + i * 0.5, 4.3, 0.1), 0.012, 7.4, "y", 4)


# --------------------------------------------------------------------------------------
# 8. floodlight_tower.glb
# --------------------------------------------------------------------------------------
def build_floodlight_tower(a):
    a.cyl("Concrete", (0, 0.4, 0), 1.05, 0.8, "y", 14, r2=0.82)
    a.cyl("Steel", (0, 14.8, 0), 0.56, 28.0, "y", 16, r2=0.28)
    for sx in (-0.2, 0.2):
        a.box("Steel", (sx, 14.0, 0.62), (0.05, 27.0, 0.05), bev=0)
    for i in range(44):
        a.box("Steel", (0, 1.2 + i * 0.6, 0.62), (0.4, 0.04, 0.04), bev=0)
    a.box("Steel", (0, 28.6, 0), (3.2, 0.15, 3.2), bev=0.02)
    for sx in (-1, 1):
        for sz in (-1, 1):
            a.cyl("Steel", (sx * 1.5, 29.15, sz * 1.5), 0.03, 1.0, "y", 8)
    a.box("Steel", (0, 29.65, 0), (3.2, 0.05, 3.2), bev=0)
    a.beam("Steel", (0, 28.8, 0.0), (0, 31.0, 0.7), 0.3, 0.3)
    a.push((0, 31.4, 0.9), (15, 0, 0))
    a.box("Housing", (0, 0, 0), (7.4, 4.5, 0.38), bev=0.04)
    # Cool-white stadium LED floodlight banks (was mistakenly red StartLight)
    for i in range(6):
        for j in range(4):
            a.box("GarageLight", (-3.0 + i * 1.2, -1.65 + j * 1.1, 0.22), (1.02, 0.86, 0.1), bev=0.01)
    a.pop()


# --------------------------------------------------------------------------------------
# 9. track_gantry.glb   (span along Z, pillars outside +-16 m)
# --------------------------------------------------------------------------------------
def build_track_gantry(a):
    PZ, yl, yt = 17.2, 6.9, 8.3
    for sz in (-1, 1):
        for sx in (-0.6, 0.6):
            a.cyl("Steel", (sx, 4.0, sz * PZ), 0.32, 8.0, "y", 10)
        a.box("Concrete", (0, 0.25, sz * PZ), (2.4, 0.5, 2.0), bev=0.03)
        for yy in (1.8, 4.2, 6.6):
            a.box("Steel", (0, yy, sz * PZ), (1.2, 0.12, 0.12), bev=0)
        a.beam("Steel", (-0.6, 1.0, sz * PZ), (0.6, 4.0, sz * PZ), 0.08, 0.08)
    L = 2 * (PZ + 0.8)
    for sx in (-0.55, 0.55):
        a.box("Steel", (sx, yl, 0), (0.2, 0.2, L), bev=0.01)
        a.box("Steel", (sx, yt, 0), (0.2, 0.2, L), bev=0.01)
        step, n = 1.4, int(L / 1.4)
        for i in range(n):
            z0 = -L / 2 + i * step
            p, q = (sx, yl, z0), (sx, yt, z0 + step)
            if i % 2:
                p, q = (sx, yt, z0), (sx, yl, z0 + step)
            a.beam("Steel", p, q, 0.09, 0.09)
    for i in range(int(L / 2.8) + 1):
        z = -L / 2 + i * 2.8
        for yy in (yl, yt):
            a.box("Steel", (0, yy, z), (1.1, 0.1, 0.1), bev=0)
    for sx in (-1, 1):
        a.box("Banner", (sx * 0.64, 7.6, 0), (0.06, 1.2, 26.0), bev=0.01)
        a.box("GreenStrip", (sx * 0.64, 8.5, 0), (0.05, 0.1, 33.0), bev=0)            # green edge LED
    for z in (-2.6, -1.3, 0.0, 1.3, 2.6):                                             # 5 light pods
        a.box("Housing", (0, 6.15, z), (0.8, 1.25, 0.95), bev=0.03)
        for sx in (-1, 1):
            for yy in (6.45, 5.85):
                a.cyl("StartLight", (sx * 0.43, yy, z), 0.3, 0.06, "x", 14)
            a.box("CarbonFiber", (sx * 0.46, 6.82, z), (0.18, 0.12, 0.9), bev=0)       # visor
        a.box("Steel", (0, 6.7, z), (0.15, 0.2, 0.15), bev=0)


# --------------------------------------------------------------------------------------
# 10. pit_garage.glb
# --------------------------------------------------------------------------------------
def build_pit_garage(a):
    W, D, H = 9.5, 12.0, 4.8
    a.box("GarageFloor", (0, 0.06, 0), (W, 0.12, D), bev=0)
    a.box("GarageWall", (0, H / 2, -D / 2 + 0.15), (W, H, 0.3))
    for k in (-1, 1):
        a.box("GarageWall", (k * (W / 2 - 0.15), H / 2, 0), (0.3, H, D))
        a.box("GarageTrim", (k * (W / 2 - 0.32), 0.3, 0), (0.04, 0.6, D - 0.4), bev=0)
    a.box("GarageTrim", (0, 0.3, -D / 2 + 0.32), (W - 0.7, 0.6, 0.04), bev=0)
    a.box("Concrete", (0, H + 0.15, 0.3), (W, 0.3, D + 0.6))
    a.box("GarageTrim", (0, H - 0.5, D / 2 + 0.1), (W, 1.0, 0.3))
    a.box("Banner", (0, H - 0.5, D / 2 + 0.28), (5.0, 0.55, 0.05), bev=0)
    bay_interior(a, 0, W, D, H, full=True)


# --------------------------------------------------------------------------------------
# Circuit layout cheat-sheet (game dimensions from the brief; hw/barrier per circuit are
# editable assumptions inside the stated 13.8-16.0 / 22.5-26.5 ranges)
# --------------------------------------------------------------------------------------
CIRCUITS = {
    "monza_park":   dict(hw=15.0, barrier=24.0, kerb="red/white", trees="ParkTree+Pine", stands="Monza grandstands"),
    "yas_twilight": dict(hw=15.5, barrier=24.5, kerb="blue/red", trees=None, stands="modern canopies + floodlight_tower"),
    "monte_azur":   dict(hw=13.8, barrier=22.5, kerb="red/white", trees=None, stands="harbour barriers, Armco, yachts/buildings"),
    "sakura_alps":  dict(hw=14.5, barrier=24.0, kerb="red/white", trees="Sakura+Pine", stands="Esses grandstands"),
    "silver_moor":  dict(hw=16.0, barrier=26.5, kerb="red/white", trees="ParkTree", stands="British grandstands"),
    "inter_hills":  dict(hw=14.8, barrier=25.0, kerb="yellow/green", trees="ParkTree", stands="stadium grandstands"),
}


def layout():
    out = {"world_scale_factor": 1.9, "units": "meters", "axes": "x=along track, z=across track, y=up",
           "note": "pit offsets are negative lateral; hw/barrier values are editable assumptions", "circuits": {}}
    for n, c in CIRCUITS.items():
        h, b = c["hw"], c["barrier"]
        out["circuits"][n] = {**c, "road_edge_line": h - 0.8, "kerb_outer": h + 2.5,
                              "runoff_outer": min(h + 8.3, b - 0.5), "barrier": b,
                              "pit_wall": [-(h + 2.0), -(h + 3.2)], "pit_lane": [-(h + 3.2), -(h + 10.5)],
                              "pit_box_offset": -(h + 6.5), "pit_garage_offset": -(h + 12.2)}
    return out


# --------------------------------------------------------------------------------------
ASSETS = [("pit_building", build_pit_building, 50000), ("grandstand", build_grandstand, 50000),
          ("tyre_wall", build_tyre_wall, 15000), ("braking_board", build_braking_board, 15000),
          ("drs_board", build_drs_board, 15000), ("track_trees", build_track_trees, 15000),
          ("catch_fence", build_catch_fence, 15000), ("floodlight_tower", build_floodlight_tower, 15000),
          ("track_gantry", build_track_gantry, 15000), ("pit_garage", build_pit_garage, 15000)]


def main():
    os.makedirs(OUT, exist_ok=True)
    print(f"Exporting to {OUT}")
    for name, fn, limit in ASSETS:
        bpy.ops.wm.read_factory_settings(use_empty=True)
        try:
            import addon_utils
            addon_utils.enable("io_scene_gltf2", default_set=False)
        except Exception:
            pass
        a = A(name)
        fn(a)
        tris = finish(a)
        path = os.path.join(OUT, name + ".glb")
        bpy.ops.export_scene.gltf(filepath=path, export_format="GLB", export_yup=True,
                                  export_apply=True, export_materials="EXPORT")
        flag = "  <-- OVER BUDGET" if tris > limit else ""
        print(f"{name + '.glb':22s} {os.path.getsize(path) / 1024:9.1f} KB {tris:8d} tris{flag}")
    with open(os.path.join(OUT, "circuit_layout.json"), "w") as f:
        json.dump(layout(), f, indent=2)
    print("circuit_layout.json written")


if __name__ == "__main__":
    main()
