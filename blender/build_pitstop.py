"""
build_pitstop.py - F1 pit-stop asset kit for a Three.js game.

Run:  blender --background --python build_pitstop.py [-- --out DIR]

Everything is authored in GAME space (X along pit lane, Y up, Z toward the
track / pit lane, origin bottom-centre) and converted to Blender's Z-up frame
at vertex-creation time, so the glTF exporter (export_yup=True) writes the
exact same coordinates back out. Assets face +Z.
"""
import os
import sys
import json
import math
import struct

import bpy
import bmesh
from mathutils import Matrix, Vector, Euler

try:
    import numpy as np
except Exception:
    np = None

try:
    from PIL import Image, ImageDraw, ImageFont
    HAS_PIL = True
except Exception:
    HAS_PIL = False

argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
OUT_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), "output_models")
if "--out" in argv:
    OUT_DIR = os.path.abspath(argv[argv.index("--out") + 1])
SKIP_GARAGE = "--skip-garage" in argv
os.makedirs(OUT_DIR, exist_ok=True)

# game (x, y, z) -> blender (x, -z, y); proper rotation, no winding flip
CONV = Matrix(((1, 0, 0, 0), (0, 0, -1, 0), (0, 1, 0, 0), (0, 0, 0, 1)))
SHARP_DEG = 40.0


def cv(v):
    return Vector((v[0], -v[2], v[1]))


# --------------------------------------------------------------------------
# Textures (generated with PIL, packed into the .glb)
# --------------------------------------------------------------------------
def _font(size, bold=True):
    for p in ("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
              "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"):
        if os.path.exists(p):
            return ImageFont.truetype(p, size)
    return ImageFont.load_default()


def to_blender_image(name, pil):
    pil = pil.convert("RGBA")
    w, h = pil.size
    arr = np.asarray(pil, dtype=np.float32) / 255.0
    arr = np.flipud(arr).copy()
    img = bpy.data.images.new(name, w, h, alpha=False)
    img.pixels.foreach_set(arr.ravel())
    img.pack()
    return img


def tex_floor():
    """9.6 m x 7.1 m glossy epoxy floor: 0.6 m tiles, guide rails, centre line."""
    W, H = 1024, 768
    ppm = W / 9.6
    im = Image.new("RGB", (W, H), (46, 54, 66))
    d = ImageDraw.Draw(im)
    tile = int(0.6 * ppm)
    rng = np.random.RandomState(7)
    for ty in range(0, H, tile):
        for tx in range(0, W, tile):
            s = int(rng.randint(-5, 6))
            d.rectangle([tx, ty, tx + tile, ty + tile], fill=(46 + s, 54 + s, 66 + s))
    for x in range(0, W, tile):
        d.line([(x, 0), (x, H)], fill=(20, 24, 30), width=2)
    for y in range(0, H, tile):
        d.line([(0, y), (W, y)], fill=(20, 24, 30), width=2)

    def X(m):  # metres from floor centre -> px
        return int(W / 2 + m * ppm)

    # image row 0 = far (-Z) edge of the garage; row H = open front (+Z)
    for gx in (-1.3, 1.3):  # painted guide rails
        d.rectangle([X(gx) - 7, 0, X(gx) + 7, H], fill=(236, 190, 24))
    for gx in (-1.15, 1.15):
        d.line([(X(gx), 0), (X(gx), H)], fill=(255, 255, 255), width=2)
    for y in range(0, H, 44):  # dashed centre alignment line
        d.rectangle([X(0) - 4, y, X(0) + 4, y + 26], fill=(250, 250, 250))
    for zc in (0.18, 0.82):  # jack / wheel position boxes
        yy = int(H * zc)
        for gx in (-1.3, 1.3):
            d.rectangle([X(gx) - 40, yy - 36, X(gx) + 40, yy + 36], outline=(255, 255, 255), width=3)
    for yy in (int(H * 0.5),):  # cross mark
        d.line([(X(-0.45), yy), (X(0.45), yy)], fill=(255, 255, 255), width=4)
    # hazard stripe at the open edge
    for x in range(0, W, 40):
        d.polygon([(x, H - 16), (x + 20, H - 16), (x + 36, H), (x + 16, H)], fill=(236, 190, 24))
    return im


def tex_telemetry():
    """3-panel atlas (each panel 512x288): laps / traces / tyre temps."""
    W, H = 1536, 288
    im = Image.new("RGB", (W, H), (4, 10, 18))
    d = ImageDraw.Draw(im)
    f1, f2 = _font(22), _font(15)
    # panel A: lap table
    d.text((16, 10), "LAP TIMES", fill=(90, 220, 255), font=f1)
    for i in range(9):
        y = 46 + i * 26
        col = (80, 255, 120) if i == 3 else (200, 220, 235)
        d.text((16, y), "L%02d" % (i + 1), fill=col, font=f2)
        d.text((90, y), "1:2%d.%03d" % (3 + (i * 7) % 5, (i * 337) % 999), fill=col, font=f2)
        d.text((260, y), "S1 %d.%d  S2 %d.%d" % (28 + i % 3, i * 3 % 10, 31 + i % 2, i * 7 % 10), fill=(120, 150, 170), font=f2)
    # panel B: traces
    ox = 512
    d.text((ox + 16, 10), "SPEED / THROTTLE", fill=(90, 220, 255), font=f1)
    for g in range(1, 6):
        d.line([(ox + 16, 40 + g * 40), (ox + 496, 40 + g * 40)], fill=(20, 40, 55))
    for ch, col, amp, ph in ((0, (255, 80, 80), 55, 0.0), (1, (80, 255, 140), 40, 1.3), (2, (255, 210, 60), 30, 2.4)):
        pts = [(ox + 16 + i * 4, 150 + ch * 8 + amp * math.sin(i * 0.11 + ph) * math.cos(i * 0.035)) for i in range(120)]
        d.line(pts, fill=col, width=3)
    # panel C: tyre temps
    ox = 1024
    d.text((ox + 16, 10), "TYRE TEMP", fill=(90, 220, 255), font=f1)
    for k, (cx, cy) in enumerate(((140, 100), (370, 100), (140, 210), (370, 210))):
        t = 88 + k * 5
        c = (int(min(255, t * 2.2)), int(max(0, 255 - abs(t - 95) * 9)), 60)
        d.rounded_rectangle([ox + cx - 50, cy - 36, ox + cx + 50, cy + 36], 8, fill=c)
        d.text((ox + cx - 28, cy - 12), "%dC" % t, fill=(0, 0, 0), font=f1)
    for p in (0, 512, 1024):
        d.rectangle([p, 0, p + 511, H - 1], outline=(40, 120, 160), width=2)
    return im


def tex_sign():
    """Pit-lane speed limit sign 0.8 x 1.0 m: red ring + 60 + PIT LANE bar."""
    W, H = 512, 640
    im = Image.new("RGB", (W, H), (245, 245, 245))
    d = ImageDraw.Draw(im)
    d.rectangle([0, 0, W - 1, H - 1], outline=(20, 20, 20), width=10)
    cx, cy, R = W // 2, 270, 215
    d.ellipse([cx - R, cy - R, cx + R, cy + R], fill=(205, 20, 28))
    d.ellipse([cx - R + 48, cy - R + 48, cx + R - 48, cy + R - 48], fill=(255, 255, 255))
    f = _font(230)
    tw = d.textlength("60", font=f)
    d.text((cx - tw / 2, cy - 138), "60", fill=(10, 10, 10), font=f)
    d.rectangle([40, 520, W - 40, 610], fill=(20, 20, 20))
    f2 = _font(52)
    t = "PIT LANE km/h"
    d.text(((W - d.textlength(t, font=f2)) / 2, 534), t, fill=(250, 250, 250), font=f2)
    return im


# --------------------------------------------------------------------------
# Materials (Principled BSDF PBR)
# --------------------------------------------------------------------------
def srgb(h):
    return tuple(((c / 255.0 + 0.055) / 1.055) ** 2.4 if c / 255.0 > 0.04045 else c / 255.0 / 12.92
                 for c in ((h >> 16) & 255, (h >> 8) & 255, h & 255))


def np_to_blender_image(name, rgb):
    h, w, _ = rgb.shape
    rgba = np.ones((h, w, 4), dtype=np.float32)
    rgba[:, :, :3] = np.clip(rgb, 0.0, 1.0)
    rgba = np.flipud(rgba).copy()
    img = bpy.data.images.new(name, w, h, alpha=False)
    img.pixels.foreach_set(rgba.ravel())
    img.pack()
    return img


def np_tex_floor(w=512, h=384):
    arr = np.zeros((h, w, 3), dtype=np.float32)
    arr[:, :] = (0.14, 0.17, 0.22)
    tile = 32
    rng = np.random.default_rng(7)
    for ty in range(0, h, tile):
        for tx in range(0, w, tile):
            arr[ty:ty + tile, tx:tx + tile] += rng.uniform(-0.015, 0.018)
    for x in range(0, w, tile):
        arr[:, x:min(w, x + 2)] = (0.06, 0.07, 0.09)
    for y in range(0, h, tile):
        arr[y:min(h, y + 2), :] = (0.06, 0.07, 0.09)
    for gx in (int(w * 0.36), int(w * 0.64)):
        arr[:, gx - 3:gx + 3] = (0.93, 0.75, 0.10)
    cx = w // 2
    for y in range(0, h, 28):
        arr[y:min(h, y + 16), cx - 2:cx + 2] = (0.94, 0.96, 0.98)
    for x in range(0, w, 24):
        arr[h - 10:, x:min(w, x + 12)] = (0.93, 0.75, 0.10)
    return arr


def np_tex_telemetry(w=512, h=256):
    arr = np.zeros((h, w, 3), dtype=np.float32)
    arr[:, :] = (0.02, 0.05, 0.09)
    pw = w // 3
    for p in range(3):
        x0, x1 = p * pw + 4, (p + 1) * pw - 4
        arr[6:h - 6, x0:x1] = (0.035, 0.08, 0.13)
        arr[6:20, x0:x1] = (0.0, 0.72, 0.92) if p != 1 else (0.95, 0.18, 0.24)
        for gy in range(36, h - 16, 22):
            arr[gy:gy + 1, x0 + 6:x1 - 6] = (0.10, 0.24, 0.34)
        xs = np.arange(x0 + 6, x1 - 6)
        t = np.linspace(0, math.pi * 5 + p, len(xs))
        ys = np.clip((h * 0.56 + np.sin(t) * 32 + np.cos(t * 2.3) * 14).astype(int), 28, h - 14)
        col = (0.12, 0.92, 1.0) if p == 0 else ((0.16, 0.95, 0.50) if p == 2 else (1.0, 0.72, 0.16))
        for dx, dy in zip(xs, ys):
            arr[max(0, dy - 1):min(h, dy + 2), dx] = col
    return arr


def np_tex_sign(size=256):
    arr = np.ones((size, size, 3), dtype=np.float32) * 0.96
    yy, xx = np.mgrid[0:size, 0:size]
    cx = cy = size * 0.5
    rr = np.sqrt((xx - cx) ** 2 + (yy - cy) ** 2)
    red_ring = (rr >= size * 0.36) & (rr <= size * 0.47)
    arr[red_ring] = (0.86, 0.06, 0.10)
    # Crisp geometric "60" speed-limit numerals
    def draw_rect(x0, y0, x1, y1):
        arr[int(y0):int(y1), int(x0):int(x1)] = (0.06, 0.07, 0.09)
    # '6'
    draw_rect(size * 0.27, size * 0.31, size * 0.46, size * 0.37)
    draw_rect(size * 0.27, size * 0.31, size * 0.33, size * 0.69)
    draw_rect(size * 0.27, size * 0.48, size * 0.46, size * 0.54)
    draw_rect(size * 0.40, size * 0.48, size * 0.46, size * 0.69)
    draw_rect(size * 0.27, size * 0.63, size * 0.46, size * 0.69)
    # '0'
    draw_rect(size * 0.54, size * 0.31, size * 0.73, size * 0.37)
    draw_rect(size * 0.54, size * 0.63, size * 0.73, size * 0.69)
    draw_rect(size * 0.54, size * 0.31, size * 0.60, size * 0.69)
    draw_rect(size * 0.67, size * 0.31, size * 0.73, size * 0.69)
    return arr


def make_mat(name, color, metallic=0.0, rough=0.5, emit=None, emit_strength=1.0,
             alpha=1.0, base_img=None, emit_img=None, coat=0.0):
    mat = bpy.data.materials.new(name)
    try:
        mat.use_nodes = True
    except Exception:
        pass
    nt = mat.node_tree
    bsdf = nt.nodes.get("Principled BSDF") or nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.inputs["Base Color"].default_value = (*color, 1.0)
    bsdf.inputs["Metallic"].default_value = metallic
    bsdf.inputs["Roughness"].default_value = rough
    if coat > 0:
        for ck in ("Coat Weight", "Clearcoat"):
            if ck in bsdf.inputs:
                bsdf.inputs[ck].default_value = coat
                break
    if emit is not None:
        bsdf.inputs["Emission Color"].default_value = (*emit, 1.0)
        bsdf.inputs["Emission Strength"].default_value = emit_strength
    if alpha < 1.0:
        bsdf.inputs["Alpha"].default_value = alpha
        for attr, val in (("surface_render_method", "BLENDED"), ("blend_method", "BLEND")):
            try:
                setattr(mat, attr, val)
            except Exception:
                pass
        try:
            mat.use_backface_culling = False
        except Exception:
            pass

    def tex(img, sock, strength=None):
        n = nt.nodes.new("ShaderNodeTexImage")
        n.image = img
        nt.links.new(n.outputs["Color"], bsdf.inputs[sock])
        if strength is not None:
            bsdf.inputs["Emission Strength"].default_value = strength

    if base_img is not None:
        tex(base_img, "Base Color")
    if emit_img is not None:
        bsdf.inputs["Base Color"].default_value = (0.01, 0.01, 0.012, 1)
        tex(emit_img, "Emission Color", emit_strength)
    return mat


def make_materials():
    M = {}
    M["GarageTrim"] = make_mat("GarageTrim", srgb(0xD90F1C), 0.38, 0.24, coat=0.7)
    M["Banner"] = make_mat("Banner", srgb(0xF2F2F5), 0.05, 0.36, coat=0.25)
    M["Steel"] = make_mat("Steel", srgb(0x8E98A6), 0.9, 0.28)
    M["CarbonFiber"] = make_mat("CarbonFiber", srgb(0x14171D), 0.50, 0.26, coat=0.55)
    M["GarageWall"] = make_mat("GarageWall", srgb(0x181E28), 0.30, 0.48)
    M["GarageLight"] = make_mat("GarageLight", srgb(0xF4F8FF), 0.0, 0.12, emit=srgb(0xF4F8FF), emit_strength=3.0)
    M["ToolChest"] = make_mat("ToolChest", srgb(0xC4101A), 0.48, 0.26, coat=0.6)
    M["SafetyBollard"] = make_mat("SafetyBollard", srgb(0xF5C400), 0.15, 0.30)
    M["TireRubber"] = make_mat("TireRubber", srgb(0x0B0B0D), 0.0, 0.90)
    M["StartLight"] = make_mat("StartLight", srgb(0xFF1010), 0.0, 0.15, emit=srgb(0xFF1010), emit_strength=4.0)
    M["StartLightAmber"] = make_mat("StartLightAmber", srgb(0xFFA000), 0.0, 0.15, emit=srgb(0xFFA000), emit_strength=4.0)
    M["Housing"] = make_mat("Housing", srgb(0x0E0F12), 0.35, 0.40)
    M["GreenStrip"] = make_mat("GreenStrip", srgb(0x10FF40), 0.0, 0.15, emit=srgb(0x10FF40), emit_strength=4.0)
    M["Glass"] = make_mat("Glass", srgb(0x98C0D6), 0.0, 0.04, alpha=0.28, coat=1.0)
    M["Concrete"] = make_mat("Concrete", srgb(0x4B525E), 0.0, 0.88)
    M["Skin"] = make_mat("Skin", srgb(0xC89173), 0.0, 0.62)
    if np is not None and HAS_PIL:
        M["GarageFloor"] = make_mat("GarageFloor", (1, 1, 1), 0.15, 0.12, base_img=to_blender_image("FloorTex", tex_floor()))
        M["TelemetryScreen"] = make_mat("TelemetryScreen", (0.01, 0.02, 0.03), 0.0, 0.15,
                                        emit_img=to_blender_image("TelemetryTex", tex_telemetry()), emit_strength=1.8)
        M["SpeedLimitSign"] = make_mat("SpeedLimitSign", (1, 1, 1), 0.0, 0.40, base_img=to_blender_image("SignTex", tex_sign()))
    elif np is not None:
        M["GarageFloor"] = make_mat("GarageFloor", (1, 1, 1), 0.18, 0.18, coat=0.6, base_img=np_to_blender_image("FloorTex", np_tex_floor()))
        M["TelemetryScreen"] = make_mat("TelemetryScreen", (0.01, 0.02, 0.03), 0.0, 0.12,
                                        emit_img=np_to_blender_image("TelemetryTex", np_tex_telemetry()), emit_strength=1.8)
        M["SpeedLimitSign"] = make_mat("SpeedLimitSign", (1, 1, 1), 0.0, 0.35, base_img=np_to_blender_image("SignTex", np_tex_sign()))
    else:
        M["GarageFloor"] = make_mat("GarageFloor", srgb(0x2E3642), 0.15, 0.12)
        M["TelemetryScreen"] = make_mat("TelemetryScreen", srgb(0x0A70A0), 0, 0.15, emit=srgb(0x30C0FF), emit_strength=1.6)
        M["SpeedLimitSign"] = make_mat("SpeedLimitSign", srgb(0xF0F0F0), 0, 0.45)
    return M


# --------------------------------------------------------------------------
# Asset builder: game-space primitives merged per (node, material)
# --------------------------------------------------------------------------
def basis(d, up=(0, 1, 0)):
    """Matrix whose local +Z points along d, X = up x d."""
    z = Vector(d).normalized()
    u = Vector(up)
    if abs(z.dot(u.normalized())) > 0.98:
        u = Vector((1, 0, 0))
    x = u.cross(z).normalized()
    y = z.cross(x)
    m = Matrix.Identity(4)
    for i in range(3):
        m[i][0], m[i][1], m[i][2] = x[i], y[i], z[i]
    return m


class Asset:
    def __init__(self, name, mats):
        self.name, self.M = name, mats
        self.pivots = {}          # node -> (parent, loc)
        self.bms = {}             # (node, matname) -> bmesh
        self.node = None
        self.stack = [Matrix.Identity(4)]
        self.uv_mats = {"GarageFloor", "TelemetryScreen", "SpeedLimitSign"}

    # -- structure
    def pivot(self, name, parent=None, loc=(0, 0, 0)):
        self.pivots[name] = (parent, tuple(loc))
        return name

    def use(self, node):
        self.node = node

    def push(self, loc=(0, 0, 0), rot=(0, 0, 0), scale=1.0):
        self.stack.append(self.stack[-1] @ self.mat(loc, rot, scale))

    def pop(self):
        self.stack.pop()

    @staticmethod
    def mat(loc=(0, 0, 0), rot=(0, 0, 0), scale=(1, 1, 1)):
        if isinstance(scale, (int, float)):
            scale = (scale,) * 3
        s = Matrix.Diagonal((*scale, 1))
        return Matrix.Translation(loc) @ Euler(rot, "XYZ").to_matrix().to_4x4() @ s

    def _bm(self, mat):
        key = (self.node, mat)
        if key not in self.bms:
            b = bmesh.new()
            if mat in self.uv_mats:
                b.loops.layers.uv.verify()
            self.bms[key] = b
        return self.bms[key]

    def _place(self, bm, verts, m, closed_faces=None):
        bmesh.ops.transform(bm, matrix=CONV @ self.stack[-1] @ m, verts=verts)
        if closed_faces:
            bmesh.ops.recalc_face_normals(bm, faces=closed_faces)

    # -- primitives (all return nothing; geometry goes to current node)
    def box(self, mat, c, size, rot=(0, 0, 0), bevel=0.02, m=None):
        bm = self._bm(mat)
        tb = bmesh.new()
        bmesh.ops.create_cube(tb, size=1.0)
        bmesh.ops.transform(tb, matrix=Matrix.Diagonal((*size, 1)), verts=list(tb.verts))
        if bevel > 0:
            b = min(bevel, min(size) * 0.45)
            bmesh.ops.bevel(tb, geom=list(tb.edges), offset=b, segments=1, affect="EDGES")
        vm = {v: bm.verts.new(v.co) for v in tb.verts}
        faces = [bm.faces.new([vm[v] for v in f.verts]) for f in tb.faces]
        tb.free()
        self._place(bm, list(vm.values()), m if m is not None else self.mat(c, rot), faces)

    def lathe(self, mat, c, profile, sides=12, rot=(0, 0, 0), scale=(1, 1, 1), loop=False, m=None):
        """Revolve profile [(radius, y), ...] about local Y. Closed solid."""
        bm = self._bm(mat)
        rings = []
        for r, y in profile:
            if r < 1e-6:
                rings.append([bm.verts.new((0, y, 0))])
            else:
                rings.append([bm.verts.new((r * math.cos(2 * math.pi * i / sides), y,
                                            r * math.sin(2 * math.pi * i / sides))) for i in range(sides)])
        faces = []
        pairs = list(zip(rings[:-1], rings[1:])) + ([(rings[-1], rings[0])] if loop else [])
        for a, b in pairs:
            for i in range(sides):
                j = (i + 1) % sides
                if len(a) == 1 and len(b) == 1:
                    continue
                if len(a) == 1:
                    faces.append(bm.faces.new((a[0], b[j], b[i])))
                elif len(b) == 1:
                    faces.append(bm.faces.new((a[i], a[j], b[0])))
                else:
                    faces.append(bm.faces.new((a[i], a[j], b[j], b[i])))
        verts = [v for r in rings for v in r]
        self._place(bm, verts, m if m is not None else self.mat(c, rot, scale), faces)

    def cyl(self, mat, c, r, h, sides=12, rot=(0, 0, 0), r2=None, scale=(1, 1, 1)):
        r2 = r if r2 is None else r2
        self.lathe(mat, c, [(0, -h / 2), (r, -h / 2), (r2, h / 2), (0, h / 2)], sides, rot, scale)

    def sphere(self, mat, c, radii, sides=12, rings=6, rot=(0, 0, 0)):
        if isinstance(radii, (int, float)):
            radii = (radii,) * 3
        prof = [(math.sin(math.pi * i / rings), -math.cos(math.pi * i / rings)) for i in range(rings + 1)]
        prof[0] = (0, -1)
        prof[-1] = (0, 1)
        self.lathe(mat, c, prof, sides, rot, radii)

    def rod(self, mat, p0, p1, r, sides=6):
        p0, p1 = Vector(p0), Vector(p1)
        d = p1 - p0
        L = d.length
        if L < 1e-5:
            return
        m = basis(d) @ Matrix.Rotation(math.radians(-90), 4, "X")  # local Y -> d
        m = Matrix.Translation((p0 + p1) / 2) @ m
        self.lathe(mat, None, [(0, -L / 2), (r, -L / 2), (r, L / 2), (0, L / 2)], sides, m=m)

    def beam(self, mat, p0, p1, w, h, up=(0, 1, 0), bevel=0.0):
        p0, p1 = Vector(p0), Vector(p1)
        d = p1 - p0
        m = Matrix.Translation((p0 + p1) / 2) @ basis(d, up)
        self.box(mat, None, (w, h, d.length), bevel=bevel, m=m)

    def tube(self, mat, pts, r, sides=6, r_end=None):
        """Swept round tube along polyline pts (hoses, cables)."""
        bm = self._bm(mat)
        pts = [Vector(p) for p in pts]
        rings, faces = [], []
        t0 = (pts[1] - pts[0]).normalized()
        nrm = t0.cross(Vector((0, 1, 0)))
        if nrm.length < 0.1:
            nrm = t0.cross(Vector((1, 0, 0)))
        nrm.normalize()
        for i, p in enumerate(pts):
            t = ((pts[min(i + 1, len(pts) - 1)] - pts[max(i - 1, 0)])).normalized()
            nrm = (nrm - t * nrm.dot(t)).normalized()
            bn = t.cross(nrm)
            rr = r if r_end is None else r + (r_end - r) * i / (len(pts) - 1)
            rings.append([bm.verts.new(p + (nrm * math.cos(2 * math.pi * k / sides) + bn * math.sin(2 * math.pi * k / sides)) * rr)
                          for k in range(sides)])
        for a, b in zip(rings[:-1], rings[1:]):
            for k in range(sides):
                j = (k + 1) % sides
                faces.append(bm.faces.new((a[k], a[j], b[j], b[k])))
        faces.append(bm.faces.new(rings[0][::-1]))
        faces.append(bm.faces.new(rings[-1]))
        verts = [v for r_ in rings for v in r_]
        self._place(bm, verts, Matrix.Identity(4), faces)

    def prism(self, mat, poly, depth, c=(0, 0, 0), rot=(0, 0, 0)):
        """Extrude 2D polygon [(x,y)...] (ccw) along local Z, centred."""
        bm = self._bm(mat)
        a = [bm.verts.new((x, y, -depth / 2)) for x, y in poly]
        b = [bm.verts.new((x, y, depth / 2)) for x, y in poly]
        n = len(poly)
        faces = [bm.faces.new((a[i], a[(i + 1) % n], b[(i + 1) % n], b[i])) for i in range(n)]
        faces.append(bm.faces.new(a[::-1]))
        faces.append(bm.faces.new(b))
        self._place(bm, a + b, self.mat(c, rot), faces)

    def panel(self, mat, pts, normal, uvs=None):
        """Single quad; vertex order auto-fixed so it faces `normal`."""
        bm = self._bm(mat)
        P = [Vector(p) for p in pts]
        n = (P[1] - P[0]).cross(P[2] - P[0])
        order = list(range(4))
        if n.dot(Vector(normal)) < 0:
            order = order[::-1]
        vs = [bm.verts.new(P[i]) for i in order]
        f = bm.faces.new(vs)
        if uvs is not None:
            lay = bm.loops.layers.uv.verify()
            for loop, i in zip(f.loops, order):
                loop[lay].uv = uvs[i]
        self._place(bm, vs, Matrix.Identity(4))

    def curved_screen(self, mat, c, w, h, curve=0.5, seg=6, uv=(0, 0, 1, 1), rot=(0, 0, 0)):
        """Concave screen facing local +Z, u across width. curve = arc radians."""
        bm = self._bm(mat)
        R = w / curve
        lay = bm.loops.layers.uv.verify()
        cols = []
        for i in range(seg + 1):
            th = -curve / 2 + curve * i / seg
            x, z = R * math.sin(th), R * (1 - math.cos(th))
            u = uv[0] + (uv[2] - uv[0]) * i / seg
            cols.append((bm.verts.new((x, -h / 2, z)), bm.verts.new((x, h / 2, z)), u))
        verts = []
        for a, b in zip(cols[:-1], cols[1:]):
            f = bm.faces.new((a[0], b[0], b[1], a[1]))
            for loop, (vv, uu) in zip(f.loops, ((0, a[2]), (0, b[2]), (uv[3], b[2]), (uv[3], a[2]))):
                pass
            f.loops[0][lay].uv = (a[2], uv[1])
            f.loops[1][lay].uv = (b[2], uv[1])
            f.loops[2][lay].uv = (b[2], uv[3])
            f.loops[3][lay].uv = (a[2], uv[3])
        for a in cols:
            verts += [a[0], a[1]]
        self._place(bm, verts, self.mat(c, rot))

    def truss(self, mat, p0, p1, up, depth, width, bays, rc=0.035, rw=0.02):
        p0, p1, up = Vector(p0), Vector(p1), Vector(up).normalized()
        d = (p1 - p0)
        lat = d.cross(up).normalized()
        offs = [(-width / 2, 0), (width / 2, 0), (-width / 2, depth), (width / 2, depth)] if width > 0 else [(0, 0), (0, depth)]
        for lo, uo in offs:
            o = lat * lo + up * uo
            self.rod(mat, p0 + o, p1 + o, rc, 4)
        sides = [-width / 2, width / 2] if width > 0 else [0]
        for i in range(bays + 1):
            t = i / bays
            for lo in sides:
                a = p0 + d * t + lat * lo
                self.rod(mat, a, a + up * depth, rw, 4)
                if i < bays:
                    t2 = (i + 1) / bays
                    b = p0 + d * t2 + lat * lo
                    if i % 2 == 0:
                        self.rod(mat, a, b + up * depth, rw, 4)
                    else:
                        self.rod(mat, a + up * depth, b, rw, 4)

    # -- finalize
    def build(self):
        scene = bpy.context.scene
        objs = {}
        root = bpy.data.objects.new(self.name, None)
        scene.collection.objects.link(root)
        objs[None] = root
        order = list(self.pivots.keys())
        for n in order:  # parents are declared before children
            parent, loc = self.pivots[n]
            e = bpy.data.objects.new(n, None)
            e.location = cv(loc)
            scene.collection.objects.link(e)
            e.parent = objs[parent]
            objs[n] = e
        for (node, matname), bm in self.bms.items():
            if not bm.faces:
                continue
            for f in bm.faces:
                f.smooth = True
            lim = math.radians(SHARP_DEG)
            for e in bm.edges:
                if len(e.link_faces) == 2 and e.calc_face_angle(0.0) > lim:
                    e.smooth = False
            me = bpy.data.meshes.new(f"{self.name}_{matname}_{node or 'root'}")
            bm.to_mesh(me)
            bm.free()
            me.materials.append(self.M[matname])
            ob = bpy.data.objects.new(f"{node + '_' if node else ''}{matname}", me)
            scene.collection.objects.link(ob)
            ob.parent = objs[node]
        return root

    def export(self, filename):
        self.build()
        path = os.path.join(OUT_DIR, filename)
        kw = dict(filepath=path, export_format="GLB", export_yup=True, export_apply=True)
        try:
            bpy.ops.export_scene.gltf(**kw, export_cameras=False, export_lights=False)
        except TypeError:
            bpy.ops.export_scene.gltf(**kw)
        return path


def glb_stats(path):
    with open(path, "rb") as f:
        data = f.read()
    jl = struct.unpack_from("<I", data, 12)[0]
    j = json.loads(data[20:20 + jl].decode())
    tris = 0
    for m in j.get("meshes", []):
        for p in m["primitives"]:
            if "indices" in p:
                tris += j["accessors"][p["indices"]]["count"] // 3
    mats = sorted(m.get("name", "?") for m in j.get("materials", []))
    return len(data), tris, mats, j


# --------------------------------------------------------------------------
# Shared props
# --------------------------------------------------------------------------
def tyre(a, c, r=0.36, w=0.34, rot=(0, 0, 0), sides=16, rim=True):
    prof = [(0.19, -w / 2), (r * 0.88, -w / 2), (r * 0.97, -w * 0.38), (r, -w * 0.15),
            (r, w * 0.15), (r * 0.97, w * 0.38), (r * 0.88, w / 2), (0.19, w / 2)]
    a.lathe("TireRubber", c, prof, sides, rot, loop=True)
    if rim:
        a.cyl("Steel", c, 0.2, w * 0.96, 10, rot)


def tool_chest(a, c, w=1.3, h=1.0, d=0.7, drawers=5):
    x, y, z = c
    a.box("ToolChest", (x, y + 0.12 + h / 2, z), (w, h, d), bevel=0.02)
    a.box("Steel", (x, y + 0.12 + h + 0.02, z + 0.02), (w + 0.04, 0.04, d + 0.06), bevel=0.01)
    a.box("Housing", (x, y + 0.1, z), (w - 0.1, 0.06, d - 0.1), bevel=0.0)
    dh = (h - 0.12) / drawers
    for i in range(drawers):
        yy = y + 0.12 + 0.08 + dh * (i + 0.5)
        a.box("ToolChest", (x, yy, z + d / 2 + 0.01), (w - 0.1, dh - 0.03, 0.03), bevel=0.008)
        a.box("Steel", (x, yy + dh * 0.22, z + d / 2 + 0.04), (w * 0.55, 0.03, 0.03), bevel=0.005)
    for sx in (-1, 1):
        for sz in (-1, 1):
            cx, cz = x + sx * (w / 2 - 0.1), z + sz * (d / 2 - 0.1)
            a.cyl("TireRubber", (cx, y + 0.06, cz), 0.06, 0.05, 8, rot=(0, 0, math.pi / 2))
            a.box("Steel", (cx, y + 0.1, cz), (0.06, 0.04, 0.06), bevel=0.0)


def floor_fan(a, c, yaw=0.0, tilt=-0.1):
    x, y, z = c
    a.push((x, y, z), (0, yaw, 0))
    a.cyl("Steel", (0, 0.03, 0), 0.3, 0.05, 12)
    a.cyl("Steel", (0, 0.55, 0), 0.03, 1.05, 6)
    a.push((0, 1.1, 0), (tilt, 0, 0))
    a.cyl("Housing", (0, 0, -0.1), 0.11, 0.22, 10, rot=(math.pi / 2, 0, 0))
    gp = [(0.46, 0.0), (0.39, 0.12), (0.2, 0.2), (0.0, 0.22)]
    a.lathe("Steel", (0, 0, 0.12), [(0.46, -0.02), (0.47, 0.0), (0.46, 0.02)], 14, rot=(math.pi / 2, 0, 0), loop=True)
    for k in range(6):
        ang = k * math.pi / 3
        a.rod("Steel", (0, 0, 0.14), (0.46 * math.cos(ang), 0.46 * math.sin(ang), 0.14), 0.007, 4)
    for k in range(5):
        ang = k * 2 * math.pi / 5
        a.prism("CarbonFiber", [(0.04, -0.05), (0.4, -0.09), (0.4, 0.09), (0.04, 0.05)], 0.012,
                (0, 0, 0.04), (0, 0, ang))
    a.pop()
    a.pop()


def front_jack(a, c, yaw=0.0, lean=0.0):
    """Quick-lift front jack: wheeled base, mast, long handle, nose fork."""
    a.push(c, (lean, yaw, 0))
    a.box("Steel", (0, 0.1, 0), (0.1, 0.07, 1.0), bevel=0.01)
    a.box("GarageTrim", (0, 0.16, -0.38), (0.5, 0.05, 0.2), bevel=0.01)
    for sx in (-0.22, 0.22):
        a.rod("Steel", (sx, 0.1, 0.45), (sx, 0.1, -0.45), 0.03, 6)
        a.cyl("TireRubber", (sx, 0.07, 0.42), 0.07, 0.05, 10, rot=(0, 0, math.pi / 2))
        a.cyl("TireRubber", (sx, 0.07, -0.42), 0.07, 0.05, 10, rot=(0, 0, math.pi / 2))
    a.rod("Steel", (-0.22, 0.1, 0.0), (0.22, 0.1, 0.0), 0.03, 6)
    a.box("Steel", (0, 0.7, -0.35), (0.14, 1.0, 0.14), bevel=0.02)
    a.box("GarageTrim", (0, 0.5, -0.35), (0.17, 0.18, 0.17), bevel=0.02)
    a.rod("Steel", (0, 1.15, -0.35), (0, 1.85, -0.95), 0.025, 6)
    a.rod("TireRubber", (-0.2, 1.85, -0.95), (0.2, 1.85, -0.95), 0.03, 6)
    a.rod("Steel", (0, 1.0, -0.35), (0, 1.0, 0.25), 0.03, 6)
    a.box("CarbonFiber", (0, 1.0, 0.3), (0.34, 0.04, 0.12), bevel=0.01)
    for sx in (-0.15, 0.15):
        a.box("TireRubber", (sx, 1.04, 0.3), (0.06, 0.04, 0.12), bevel=0.0)
    a.pop()


def rear_jack(a, c, yaw=0.0, lean=0.0):
    """Long-lever rear jack with twin wheels and a lifting hook."""
    a.push(c, (lean, yaw, 0))
    a.rod("Steel", (0, 0.1, 0.0), (0, 1.6, -0.55), 0.035, 6)
    a.box("GarageTrim", (0, 0.5, -0.17), (0.14, 0.3, 0.14), bevel=0.02, rot=(-0.34, 0, 0))
    a.rod("TireRubber", (-0.2, 1.6, -0.55), (0.2, 1.6, -0.55), 0.03, 6)
    a.rod("Steel", (-0.3, 0.12, 0), (0.3, 0.12, 0), 0.03, 6)
    for sx in (-0.3, 0.3):
        a.cyl("TireRubber", (sx, 0.12, 0), 0.12, 0.06, 12, rot=(0, 0, math.pi / 2))
        a.cyl("Steel", (sx, 0.12, 0), 0.05, 0.08, 8, rot=(0, 0, math.pi / 2))
    a.rod("Steel", (0, 0.1, 0), (0, 0.04, 0.5), 0.03, 6)
    a.cyl("TireRubber", (0, 0.04, 0.52), 0.04, 0.05, 8)
    a.rod("Steel", (0, 0.65, -0.19), (0, 0.65, 0.22), 0.03, 6)
    a.box("Steel", (0, 0.66, 0.26), (0.05, 0.12, 0.08), bevel=0.01)
    a.box("CarbonFiber", (0, 0.74, 0.3), (0.2, 0.03, 0.1), bevel=0.008)
    a.pop()


# --------------------------------------------------------------------------
# 1. pit_garage.glb  (10 W x 7.5 D x 4.8 H, open front toward +Z)
# --------------------------------------------------------------------------
def build_garage(M):
    a = Asset("PitGarage", M)
    HX, HZ, H = 5.0, 3.75, 4.8
    # slab + glossy tiled epoxy floor panel (UV mapped, painted rails / centre line)
    a.box("Concrete", (0, 0.02, 0), (10.0, 0.04, 7.5), bevel=0.0)
    fx, fz = 4.8, 3.55
    a.panel("GarageFloor", [(-fx, 0.05, -fz), (-fx, 0.05, fz), (fx, 0.05, fz), (fx, 0.05, -fz)], (0, 1, 0),
            uvs=[(0, 1), (0, 0), (1, 0), (1, 1)])
    for sx in (-1.3, 1.3):  # physical low guide rails
        a.box("Steel", (sx, 0.065, 0.0), (0.05, 0.03, 5.6), bevel=0.008)
    a.box("Concrete", (0, 0.06, 3.65), (10.0, 0.04, 0.2), bevel=0.01)
    # dark composite partition walls with batten seams
    a.box("GarageWall", (0, 2.4, -HZ + 0.12), (10.0, 4.4, 0.24), bevel=0.02)
    for sx in (-1, 1):
        a.box("GarageWall", (sx * (HX - 0.12), 2.4, 0), (0.24, 4.4, 7.5), bevel=0.02)
        a.box("Concrete", (sx * (HX - 0.12), 0.1, 0), (0.3, 0.2, 7.5), bevel=0.01)
    for bx in range(-4, 5):
        a.box("Steel", (bx * 1.1, 2.0, -HZ + 0.27), (0.06, 3.6, 0.05), bevel=0.01)
    for sx in (-1, 1):
        for bz in (-2.2, -0.7, 0.8, 2.3):
            a.box("Steel", (sx * (HX - 0.27), 2.0, bz), (0.05, 3.6, 0.06), bevel=0.01)
    a.box("GarageWall", (0, 4.74, 0), (10.0, 0.12, 7.5), bevel=0.02)  # roof deck
    # team-colourable interior stripe + sponsor band on back wall
    a.box("GarageTrim", (0, 3.95, -HZ + 0.27), (9.8, 0.14, 0.04), bevel=0.0)
    a.box("Banner", (0, 3.35, -HZ + 0.27), (7.4, 0.55, 0.04), bevel=0.01)
    for sx in (-1, 1):
        a.box("GarageTrim", (sx * (HX - 0.27), 3.95, 0), (0.04, 0.14, 7.2), bevel=0.0)
    # open front: steel columns, fascia, sponsor band
    for sx in (-1, 1):
        a.box("Steel", (sx * (HX - 0.12), 2.4, HZ - 0.15), (0.3, 4.4, 0.3), bevel=0.02)
        a.box("GarageTrim", (sx * (HX - 0.12), 1.4, HZ + 0.01), (0.2, 2.4, 0.02), bevel=0.0)
    a.box("GarageTrim", (0, 4.28, HZ - 0.15), (10.0, 0.8, 0.3), bevel=0.03)
    a.box("Banner", (0, 3.75, HZ - 0.06), (8.6, 0.36, 0.08), bevel=0.012)
    a.box("Steel", (0, 3.9, HZ - 0.12), (9.4, 0.05, 0.12), bevel=0.01)
    # safety bollards at the corners
    for bx, bz in ((-4.45, 3.35), (4.45, 3.35), (-4.45, -3.1), (4.45, -3.1)):
        a.lathe("SafetyBollard", (bx, 0.0, bz), [(0, 0.04), (0.14, 0.04), (0.12, 0.08), (0.11, 0.8),
                                                  (0.12, 0.88), (0.08, 0.98), (0, 1.0)], 12)
        a.cyl("TireRubber", (bx, 0.55, bz), 0.116, 0.1, 12)
        a.cyl("Banner", (bx, 0.72, bz), 0.116, 0.05, 12)
    # ceiling steel trusses + hangers + recessed LED strip panels
    for tz in (-3.0, -1.5, 0.0, 1.5, 3.0):
        a.truss("Steel", (-HX + 0.2, 4.2, tz), (HX - 0.2, 4.2, tz), (0, 1, 0), 0.45, 0, 10, 0.045, 0.02)
    for sz in (-3.0, 0.0, 3.0):
        a.beam("Steel", (-HX + 0.2, 4.65, sz - 0.0), (HX - 0.2, 4.65, sz), 0.12, 0.1)
    for lz in (-2.25, -0.75, 0.75, 2.25):
        a.box("Housing", (0, 4.12, lz), (8.4, 0.08, 0.42), bevel=0.01)
        a.box("GarageLight", (0, 4.07, lz), (8.2, 0.02, 0.32), bevel=0.0)
        for hx in (-3.5, 0.0, 3.5):
            a.rod("Steel", (hx, 4.2, lz), (hx, 4.16, lz), 0.015, 4)
    # tool chests (against back wall)
    tool_chest(a, (-3.2, 0.0, -3.0), 1.5, 1.0, 0.7)
    tool_chest(a, (-1.6, 0.0, -3.0), 1.2, 1.0, 0.7)
    tool_chest(a, (3.2, 0.0, -3.0), 1.5, 1.0, 0.7)
    tool_chest(a, (1.6, 0.0, -3.0), 1.2, 1.0, 0.7)
    # wall mounted curved telemetry monitors
    a.box("Steel", (0, 2.62, -HZ + 0.32), (5.4, 0.05, 0.1), bevel=0.01)
    for i, sx in enumerate((-1.75, 0.0, 1.75)):
        a.box("CarbonFiber", (sx, 2.0, -HZ + 0.34), (1.6, 0.8, 0.1), bevel=0.02)
        a.curved_screen("TelemetryScreen", (sx, 2.0, -HZ + 0.4), 1.5, 0.7, 0.45, 6, (i / 3, 0.02, (i + 1) / 3, 0.98))
        a.rod("Steel", (sx, 2.62, -HZ + 0.32), (sx, 2.4, -HZ + 0.34), 0.02, 4)
    # tyre-heating blanket racks with stacked slicks (both side walls)
    for sx in (-1, 1):
        rx = sx * 4.1
        for px in (-0.55, 0.55):
            for pz in (-0.55, 0.55):
                a.box("Steel", (rx + px, 0.9, 0.2 + pz), (0.06, 1.8, 0.06), bevel=0.008)
        for lvl, ly in enumerate((0.15, 0.75, 1.35)):
            a.box("Steel", (rx, ly, 0.2), (1.2, 0.04, 1.2), bevel=0.008)
            for k, kz in enumerate((-0.28, 0.28)):
                tc = (rx, ly + 0.2, 0.2 + kz)
                tyre(a, tc, 0.26, 0.2, rot=(math.pi / 2, 0, 0), sides=12, rim=False)
            a.box("TireRubber", (rx, ly + 0.29, 0.2), (0.62, 0.06, 1.1), bevel=0.02)
            a.box("GarageLight", (rx + sx * 0.0, ly + 0.325, 0.2 + 0.5), (0.2, 0.012, 0.04), bevel=0.0)
        # stack of four loose slicks on the floor beside the rack
        for k in range(4):
            tyre(a, (rx, 0.17 + k * 0.34, -1.3), 0.36, 0.34, sides=14)
    # air hoses on overhead swing arms
    for hx in (-2.2, 2.2):
        a.cyl("Steel", (hx, 4.1, 0.0), 0.1, 0.06, 10)
        a.rod("Steel", (hx, 4.1, 0.0), (hx + 0.9, 3.95, 0.25), 0.03, 6)
        a.sphere("Steel", (hx + 0.9, 3.95, 0.25), 0.05, 8, 4)
        a.rod("Steel", (hx + 0.9, 3.95, 0.25), (hx + 1.6, 3.9, 0.6), 0.025, 6)
        pts = [(hx + 1.6 + 0.12 * math.sin(i * 0.9), 3.9 - i * 0.13, 0.6 + 0.12 * math.cos(i * 0.9)) for i in range(11)]
        a.tube("TireRubber", pts, 0.018, 5)
        a.cyl("Steel", (pts[-1][0], pts[-1][1] - 0.1, pts[-1][2]), 0.03, 0.2, 6)
    # jack rack (right wall) with stored front + rear jacks
    a.box("Steel", (HX - 0.32, 1.9, -1.45), (0.08, 0.06, 1.5), bevel=0.008)
    a.box("Steel", (HX - 0.32, 0.9, -1.45), (0.08, 0.06, 1.5), bevel=0.008)
    for bz in (-2.1, -0.8):
        a.box("Steel", (HX - 0.32, 1.4, bz), (0.08, 1.2, 0.06), bevel=0.008)
    front_jack(a, (HX - 0.85, 0.0, -1.0), yaw=-math.pi / 2)
    rear_jack(a, (HX - 0.85, 0.0, -2.0), yaw=-math.pi / 2)
    # fire extinguisher + bracket + sign
    ex, ez = -HX + 0.4, 2.9
    a.lathe("ToolChest", (ex, 0.85, ez), [(0, 0), (0.07, 0), (0.09, 0.04), (0.09, 0.4), (0.06, 0.5), (0.03, 0.54), (0, 0.54)], 12)
    a.cyl("Steel", (ex, 1.42, ez), 0.025, 0.1, 8)
    a.box("Housing", (ex + 0.06, 1.4, ez), (0.1, 0.04, 0.04), bevel=0.0)
    a.box("Steel", (ex - 0.1, 1.1, ez), (0.04, 0.12, 0.2), bevel=0.006)
    a.box("ToolChest", (ex - 0.15, 1.75, ez), (0.02, 0.26, 0.26), bevel=0.0)
    # cooling fans
    floor_fan(a, (-2.2, 0.0, 2.6), yaw=math.radians(-25))
    floor_fan(a, (2.4, 0.0, 2.7), yaw=math.radians(30))
    return a


# --------------------------------------------------------------------------
# 2. pit_gantry.glb  (4.6 H, 5.2 wide along X, cantilevered from the garage side at -Z)
# --------------------------------------------------------------------------
def build_gantry(M):
    """Origin is the centre of the pit box. Two masts stand at the garage threshold
    (z = -4.6), outside the pit lane, and carry the arm out over the box."""
    a = Asset("PitGantry", M)
    TOP = 5.25  # clears the chase camera (4.4 m) when driving over a box
    k_drop = (TOP - 2.73) / 1.52  # guns stay at working height
    mz = -4.6
    for sx in (-1, 1):
        mx = sx * 2.75
        a.box("Concrete", (mx, 0.1, mz), (0.6, 0.2, 0.55), bevel=0.02)
        a.box("Steel", (mx, TOP / 2 + 0.125, mz), (0.24, TOP - 0.15, 0.24), bevel=0.02)
        a.box("GarageTrim", (mx, 1.4, mz + 0.13), (0.16, 1.6, 0.02), bevel=0.0)
        a.box("Steel", (mx, TOP - 0.02, mz), (0.4, 0.3, 0.4), bevel=0.02)
        a.truss("CarbonFiber", (mx, TOP, mz), (sx * 2.5, TOP, 0.95), (0, 1, 0), 0.28, 0.3, 10, 0.04, 0.02)
        a.rod("Steel", (mx, 2.9, mz + 0.13), (sx * 2.66, TOP - 0.1, mz + 1.9), 0.035, 6)
        a.box("GarageTrim", (sx * 2.78, TOP + 0.15, -1.9), (0.02, 0.2, 5.2), bevel=0.0)
    a.truss("CarbonFiber", (-2.75, TOP, mz), (2.75, TOP, mz), (0, 1, 0), 0.3, 0, 12, 0.04, 0.02)
    # overhead frame carrying the wheel-gun drops, one rail over each side of the car
    for rz in (-0.95, 0.95):
        a.truss("CarbonFiber", (-2.5, TOP, rz), (2.5, TOP, rz), (0, 1, 0), 0.3, 0, 12, 0.04, 0.02)
        a.box("GarageTrim", (0, TOP + 0.15, rz + (0.05 if rz > 0 else -0.05)), (5.2, 0.2, 0.015), bevel=0.0)
    # four pneumatic wheel-gun drop hoses (animatable pivots)
    guns = {"FL": (1.75, 0.95), "FR": (1.75, -0.95), "RL": (-1.75, 0.95), "RR": (-1.75, -0.95)}
    for k, (gx, gz) in guns.items():
        p = a.pivot(f"WheelGun_{k}", None, (gx, TOP - 0.06, gz))
        a.use(p)
        a.cyl("Steel", (0, 0.0, 0), 0.05, 0.06, 8)
        pts = [(0, -0.05, 0), (0, -0.2 * k_drop, 0)]
        n, turns = 36, 4
        for i in range(n + 1):
            t = i / n
            ang = t * turns * 2 * math.pi
            pts.append((0.09 * math.sin(ang), (-0.25 - t * 0.85) * k_drop, 0.09 * math.cos(ang) - 0.09))
        pts += [(0.0, -1.2 * k_drop, 0.0), (0.03, -1.4 * k_drop, 0.03), (0.05, -1.52 * k_drop, 0.05)]
        a.tube("TireRubber", pts, 0.02, 5)
        a.push((0.05, -1.52 * k_drop, 0.05))
        a.cyl("Steel", (0, -0.08, 0), 0.04, 0.18, 8)
        a.box("CarbonFiber", (0, -0.18, 0.06), (0.05, 0.22, 0.05), bevel=0.006, rot=(0.25, 0, 0))
        a.box("Housing", (0, -0.02, 0.02), (0.07, 0.1, 0.1), bevel=0.006)
        a.lathe("Steel", (0, -0.34, 0), [(0, 0.06), (0.05, 0.06), (0.06, 0.0), (0.06, -0.1), (0.03, -0.12), (0, -0.12)], 6)
        a.pop()
        a.use(None)
    # stop/go traffic-light rig hung from the front rail
    rz = 0.95
    for sz in (-0.4, 0.4):
        a.rod("Steel", (0, TOP - 0.06, rz + sz), (0, 3.78, rz + sz), 0.015, 4)
    a.box("Housing", (0, 3.45, rz), (0.18, 0.62, 1.1), bevel=0.02)
    for sx in (-1, 1):
        fx = sx * 0.095
        for i, lz in enumerate((-0.36, -0.12, 0.12, 0.36)):
            m_ = "StartLight" if i < 2 else "StartLightAmber"
            a.cyl(m_, (fx + sx * 0.012, 3.58, rz + lz), 0.09, 0.03, 14, rot=(0, 0, math.pi / 2))
            a.cyl("Steel", (fx + sx * 0.004, 3.58, rz + lz), 0.105, 0.01, 14, rot=(0, 0, math.pi / 2))
        a.box("Housing", (sx * 0.12, 3.7, rz), (0.08, 0.025, 1.05), bevel=0.0)
        a.box("GreenStrip", (fx + sx * 0.005, 3.3, rz), (0.02, 0.07, 0.9), bevel=0.0)
        a.box("GarageTrim", (sx * 0.095, 3.14, rz), (0.012, 0.04, 1.1), bevel=0.0)
    return a


# --------------------------------------------------------------------------
# 3. pit_wall_pod.glb  (6.0 long x 1.2 deep: exactly the pit wall's deck; engineers face +Z, toward the track)
# --------------------------------------------------------------------------
def engineer(a, x):
    """A seated race engineer on the chair at (x, 0.14, -0.22), hands on the desk."""
    a.push((x, 0.14, -0.22))
    a.box("CarbonFiber", (0, 0.52, 0.0), (0.34, 0.14, 0.26), bevel=0.04)                   # hips
    a.box("GarageTrim", (0, 0.81, -0.03), (0.38, 0.48, 0.22), rot=(0.06, 0, 0), bevel=0.06)  # team shirt
    a.box("Banner", (0, 0.89, -0.02), (0.39, 0.07, 0.23), rot=(0.06, 0, 0), bevel=0.01)
    a.cyl("Skin", (0, 1.08, -0.01), 0.05, 0.1, 10)
    a.sphere("Skin", (0, 1.19, 0.0), (0.095, 0.11, 0.1), 14, 10)
    a.sphere("CarbonFiber", (0, 1.225, -0.02), (0.102, 0.092, 0.105), 14, 8)               # hair / cap
    for sx in (-1, 1):
        a.cyl("Housing", (sx * 0.105, 1.19, 0.0), 0.045, 0.035, 10, rot=(0, 0, math.pi / 2))  # headset cups
        a.rod("GarageTrim", (sx * 0.21, 0.98, -0.03), (sx * 0.25, 0.78, 0.1), 0.05, 8)      # upper arm
        a.rod("GarageTrim", (sx * 0.25, 0.78, 0.1), (sx * 0.15, 0.82, 0.34), 0.04, 8)       # forearm
        a.sphere("Skin", (sx * 0.15, 0.81, 0.37), (0.038, 0.028, 0.05), 8, 6)
        a.rod("CarbonFiber", (sx * 0.1, 0.52, 0.02), (sx * 0.12, 0.52, 0.34), 0.075, 8)     # thigh
        a.rod("CarbonFiber", (sx * 0.12, 0.52, 0.34), (sx * 0.12, 0.08, 0.36), 0.055, 8)    # shin
        a.box("TireRubber", (sx * 0.12, 0.04, 0.41), (0.11, 0.08, 0.22), bevel=0.02)
    a.box("Housing", (0, 1.31, 0.0), (0.24, 0.022, 0.05), bevel=0.008)                     # headset band
    a.rod("Steel", (0.11, 1.17, 0.02), (0.02, 1.13, 0.11), 0.007, 5)                       # mic boom
    a.pop()


def build_pod(M):
    a = Asset("PitWallPod", M)
    a.box("Concrete", (0, 0.06, 0), (6.0, 0.12, 1.2), bevel=0.01)
    a.box("CarbonFiber", (0, 0.13, 0), (5.8, 0.02, 1.1), bevel=0.0)
    a.box("GarageWall", (0, 0.27, 0.555), (5.9, 0.28, 0.04), bevel=0.008)
    a.box("Banner", (0, 0.27, 0.581), (4.2, 0.16, 0.012), bevel=0.0)
    a.box("GarageTrim", (0, 0.1, 0.588), (6.0, 0.05, 0.02), bevel=0.0)
    # desk shelf + legs
    a.box("CarbonFiber", (0, 0.9, 0.25), (5.6, 0.04, 0.36), bevel=0.01)
    a.box("GarageTrim", (0, 0.9, 0.44), (5.6, 0.035, 0.02), bevel=0.0)
    for lx in (-2.75, -1.0, 1.0, 2.75):
        a.box("Steel", (lx, 0.51, 0.34), (0.05, 0.76, 0.05), bevel=0.008)
    # six telemetry screens, chairs and engineers
    for i in range(6):
        x = -2.5 + i * 1.0
        yaw = math.pi - x * 0.045
        a.box("CarbonFiber", (x, 1.19, 0.45), (0.76, 0.46, 0.035), rot=(-0.1, yaw, 0), bevel=0.01)
        a.curved_screen("TelemetryScreen", (x, 1.19, 0.428), 0.7, 0.4, 0.15, 3,
                        ((i % 3) / 3, 0.02, (i % 3 + 1) / 3, 0.98), rot=(-0.1, yaw, 0))
        a.rod("Steel", (x, 0.92, 0.43), (x, 1.0, 0.45), 0.02, 6)
        a.box("Steel", (x, 0.927, 0.3), (0.3, 0.012, 0.11), bevel=0.0)                      # keyboard
        cp = a.pivot(f"Chair_{i + 1}", None, (x, 0.14, -0.22))
        a.use(cp)
        for k in range(5):
            ang = k * 2 * math.pi / 5 + 0.3
            ex, ez = 0.27 * math.cos(ang), 0.27 * math.sin(ang)
            a.rod("Steel", (0, 0.09, 0), (ex, 0.07, ez), 0.018, 4)
            a.cyl("TireRubber", (ex, 0.04, ez), 0.04, 0.04, 6)
        a.cyl("Steel", (0, 0.23, 0), 0.03, 0.28, 6)
        a.box("CarbonFiber", (0, 0.39, 0), (0.46, 0.05, 0.42), bevel=0.015)
        a.box("TireRubber", (0, 0.43, 0.0), (0.38, 0.05, 0.36), bevel=0.015)
        a.box("CarbonFiber", (0, 0.76, -0.235), (0.42, 0.56, 0.05), rot=(-0.06, 0, 0), bevel=0.015)
        a.use(None)
        engineer(a, x)
    # canopy on three slim rear posts; the back stays open so the pit boxes are in view
    a.box("CarbonFiber", (0, 2.3, 0.0), (6.0, 0.07, 1.25), rot=(0.05, 0, 0), bevel=0.015)
    a.box("GarageTrim", (0, 2.23, 0.6), (6.0, 0.15, 0.04), rot=(0.05, 0, 0), bevel=0.008)
    a.box("GarageTrim", (0, 2.27, -0.59), (6.0, 0.14, 0.03), bevel=0.008)
    for sx in (-1, 1):
        a.box("GarageTrim", (sx * 2.98, 2.2, 0.0), (0.03, 0.22, 1.2), bevel=0.005)
    a.box("GarageLight", (0, 2.255, 0.1), (5.6, 0.015, 0.12), bevel=0.0)
    for px in (-2.94, 0.0, 2.94):
        a.box("Steel", (px, 1.21, -0.56), (0.07, 2.18, 0.07), bevel=0.01)
    a.box("CarbonFiber", (0, 0.35, -0.575), (5.9, 0.42, 0.03), bevel=0.005)
    # safety glass along the front of the desk
    a.box("Glass", (0, 1.45, 0.54), (5.8, 0.8, 0.012), rot=(-0.08, 0, 0), bevel=0.0)
    a.box("Steel", (0, 1.04, 0.57), (5.8, 0.03, 0.03), bevel=0.006)
    a.box("Steel", (0, 1.85, 0.51), (5.8, 0.03, 0.03), bevel=0.006)
    for gx in (-2.9, -1.45, 0.0, 1.45, 2.9):
        a.beam("Steel", (gx, 1.04, 0.57), (gx, 1.85, 0.51), 0.03, 0.03, bevel=0.004)
    # antenna masts
    for ax, ah in ((-2.6, 3.9), (0.2, 3.4), (2.6, 4.2)):
        a.rod("Steel", (ax, 2.34, -0.45), (ax, ah, -0.45), 0.014, 5)
        a.sphere("Steel", (ax, ah, -0.45), 0.03, 6, 4)
        a.rod("Steel", (ax - 0.25, ah - 0.35, -0.45), (ax + 0.25, ah - 0.35, -0.45), 0.01, 4)
        a.box("Housing", (ax, ah - 0.9, -0.45), (0.08, 0.2, 0.08), bevel=0.01)
    return a


# --------------------------------------------------------------------------
# 4. pit_crew_figure.glb  (~1.8 m, faces +Z, pivots at every joint)
# --------------------------------------------------------------------------
def build_crew(M):
    a = Asset("PitCrewFigure", M)
    a.pivot("Hips", None, (0, 0.95, 0))
    a.use("Hips")
    a.box("GarageTrim", (0, 0.0, 0), (0.34, 0.2, 0.21), bevel=0.04)
    a.box("TireRubber", (0, 0.07, 0), (0.355, 0.04, 0.225), bevel=0.01)        # belt
    a.pivot("Spine", "Hips", (0, 0.1, 0))
    a.use("Spine")
    a.box("GarageTrim", (0, 0.25, 0), (0.39, 0.5, 0.23), bevel=0.055)         # contoured torso
    a.box("Banner", (0, 0.33, 0), (0.402, 0.07, 0.242), bevel=0.012)          # chest band
    a.box("CarbonFiber", (0, 0.1, -0.135), (0.26, 0.3, 0.055), bevel=0.018)   # fireproof HANS / back pack
    a.pivot("Neck", "Spine", (0, 0.48, 0))
    a.use("Neck")
    a.cyl("GarageWall", (0, 0.04, 0), 0.052, 0.1, 16)
    a.pivot("Head", "Neck", (0, 0.1, 0))
    a.use("Head")
    a.sphere("CarbonFiber", (0, 0.07, 0), (0.112, 0.118, 0.138), 24, 14)      # smooth helmet
    a.box("CarbonFiber", (0, 0.0, 0.062), (0.132, 0.06, 0.095), bevel=0.02)   # chin guard
    a.sphere("Glass", (0, 0.1, 0.070), (0.096, 0.045, 0.078), 20, 10)         # tinted visor
    a.rod("Steel", (0.095, 0.045, 0.02), (0.02, 0.025, 0.135), 0.008, 10)     # intercom mic boom
    a.box("GarageTrim", (0, 0.198, 0.0), (0.032, 0.014, 0.21), bevel=0.005)   # helmet fin
    for sx, s in (("L", 1), ("R", -1)):
        a.pivot(f"Shoulder_{sx}", "Spine", (s * 0.238, 0.43, 0))
        a.use(f"Shoulder_{sx}")
        a.sphere("GarageTrim", (0, 0, 0), 0.072, 16, 8)
        a.cyl("GarageTrim", (0, -0.145, 0), 0.046, 0.29, 16, r2=0.06)
        a.cyl("Banner", (0, -0.08, 0), 0.061, 0.03, 16)
        a.pivot(f"Elbow_{sx}", f"Shoulder_{sx}", (0, -0.29, 0))
        a.use(f"Elbow_{sx}")
        a.sphere("GarageTrim", (0, 0, 0), 0.052, 14, 8)
        a.cyl("GarageTrim", (0, -0.13, 0), 0.042, 0.26, 16, r2=0.052)
        a.pivot(f"Wrist_{sx}", f"Elbow_{sx}", (0, -0.26, 0))
        a.use(f"Wrist_{sx}")
        a.box("TireRubber", (0, -0.05, 0), (0.078, 0.1, 0.058), bevel=0.015)    # glove
        a.box("TireRubber", (-s * 0.045, -0.04, 0.02), (0.026, 0.06, 0.032), bevel=0.008)
        a.pivot(f"Hand_{sx}_Attach", f"Wrist_{sx}", (0, -0.08, 0.03))
        a.pivot(f"Hip_{sx}", "Hips", (s * 0.1, -0.02, 0))
        a.use(f"Hip_{sx}")
        a.cyl("GarageTrim", (0, -0.22, 0), 0.062, 0.44, 16, r2=0.084)
        a.pivot(f"Knee_{sx}", f"Hip_{sx}", (0, -0.44, 0))
        a.use(f"Knee_{sx}")
        a.cyl("GarageTrim", (0, -0.2, 0), 0.052, 0.4, 16, r2=0.064)
        a.box("CarbonFiber", (0, 0.0, 0.07), (0.108, 0.125, 0.052), bevel=0.018)  # knee pad
        a.pivot(f"Ankle_{sx}", f"Knee_{sx}", (0, -0.4, 0))
        a.use(f"Ankle_{sx}")
        a.box("TireRubber", (0, -0.04, 0.05), (0.108, 0.092, 0.275), bevel=0.024)  # boot
        a.cyl("TireRubber", (0, 0.03, 0), 0.058, 0.1, 16)
    return a


# --------------------------------------------------------------------------
# 5-8. pit equipment: one file per piece, origin on the floor at its centre, +Z toward the pit box
# --------------------------------------------------------------------------
def build_front_jack(M):
    a = Asset("PitEquipFrontJack", M)
    front_jack(a, (0, 0, 0))
    return a


def build_rear_jack(M):
    a = Asset("PitEquipRearJack", M)
    rear_jack(a, (0, 0, 0))
    return a


def build_wing_trolley(M):
    """Spare front wing on a trolley (span along X)."""
    a = Asset("PitEquipWingTrolley", M)
    for z in (-0.3, 0.3):
        a.box("Steel", (0, 0.3, z), (1.8, 0.05, 0.05), bevel=0.008)
    for x in (-0.85, 0.85):
        a.box("Steel", (x, 0.3, 0), (0.05, 0.05, 0.65), bevel=0.008)
        for z in (-0.3, 0.3):
            a.rod("Steel", (x, 0.3, z), (x, 0.1, z), 0.02, 6)
            a.cyl("TireRubber", (x, 0.07, z), 0.07, 0.05, 10, rot=(0, 0, math.pi / 2))
    for x in (-0.5, 0.5):
        a.rod("Steel", (x, 0.3, 0.0), (x, 0.52, 0.0), 0.022, 6)
        a.box("TireRubber", (x, 0.53, 0.0), (0.16, 0.025, 0.3), bevel=0.006)
    a.box("CarbonFiber", (0, 0.58, 0.1), (1.9, 0.028, 0.46), rot=(0.06, 0, 0), bevel=0.008)
    a.box("CarbonFiber", (0, 0.63, -0.14), (1.9, 0.022, 0.26), rot=(0.3, 0, 0), bevel=0.006)
    a.box("CarbonFiber", (0, 0.7, -0.27), (1.9, 0.02, 0.2), rot=(0.5, 0, 0), bevel=0.006)
    a.box("CarbonFiber", (0, 0.66, 0.34), (0.5, 0.07, 0.3), rot=(-0.1, 0, 0), bevel=0.012)  # nose pylon
    a.box("CarbonFiber", (0, 0.72, 0.4), (0.16, 0.09, 0.4), rot=(-0.05, 0, 0), bevel=0.02)
    for sx in (-1, 1):
        a.box("GarageTrim", (sx * 0.97, 0.7, 0.0), (0.03, 0.3, 0.75), bevel=0.006)
        a.box("CarbonFiber", (sx * 0.93, 0.6, 0.25), (0.05, 0.1, 0.25), bevel=0.006)
        a.box("GarageTrim", (sx * 0.6, 0.62, 0.34), (0.3, 0.012, 0.06), bevel=0.0)
    return a


def build_tyre_trolley(M):
    """Trolley carrying a stack of four slicks."""
    a = Asset("PitEquipTyreTrolley", M)
    a.box("Steel", (0, 0.2, 0), (1.1, 0.06, 0.9), bevel=0.012)
    a.box("GarageTrim", (0, 0.2, 0.46), (0.6, 0.05, 0.02), bevel=0.0)
    for x in (-0.48, 0.48):
        for z in (-0.38, 0.38):
            a.rod("Steel", (x, 0.2, z), (x, 0.1, z), 0.02, 6)
            a.cyl("TireRubber", (x, 0.07, z), 0.07, 0.05, 10, rot=(0, 0, math.pi / 2))
    for x in (-0.45, 0.45):
        a.rod("Steel", (x, 0.22, -0.4), (x, 1.05, -0.58), 0.022, 6)
    a.rod("TireRubber", (-0.45, 1.05, -0.58), (0.45, 1.05, -0.58), 0.03, 8)
    for k in range(4):
        tyre(a, (0, 0.23 + 0.17 + k * 0.34, 0.05), 0.36, 0.34, sides=16)
    for x in (-0.42, 0.42):
        a.rod("Steel", (x, 0.23, 0.3), (x, 1.55, 0.3), 0.015, 5)
    return a


# --------------------------------------------------------------------------
# main
# --------------------------------------------------------------------------
BUDGET = {"pit_garage.glb": 20000, "pit_gantry.glb": 10000, "pit_wall_pod.glb": 20000,
          "pit_crew_figure.glb": 10000, "pit_equip_front_jack.glb": 4000, "pit_equip_rear_jack.glb": 4000,
          "pit_equip_wing_trolley.glb": 4000, "pit_equip_tyre_trolley.glb": 6000}
REQUIRED = ["GarageTrim", "Banner", "Steel", "CarbonFiber", "GarageWall", "GarageFloor", "GarageLight",
            "TelemetryScreen", "ToolChest", "SafetyBollard", "TireRubber", "StartLight", "Housing",
            "GreenStrip", "Glass", "Concrete"]


def main():
    jobs = [("pit_garage.glb", build_garage), ("pit_gantry.glb", build_gantry),
            ("pit_wall_pod.glb", build_pod), ("pit_crew_figure.glb", build_crew),
            ("pit_equip_front_jack.glb", build_front_jack), ("pit_equip_rear_jack.glb", build_rear_jack),
            ("pit_equip_wing_trolley.glb", build_wing_trolley), ("pit_equip_tyre_trolley.glb", build_tyre_trolley)]
    if SKIP_GARAGE:
        jobs = [j for j in jobs if j[0] != "pit_garage.glb"]
    report, used = [], set()
    for fn, fnc in jobs:
        bpy.ops.wm.read_factory_settings(use_empty=True)
        mats = make_materials()
        asset = fnc(mats)
        path = asset.export(fn)
        size, tris, names, _ = glb_stats(path)
        used |= set(names)
        ok = "OK" if tris <= BUDGET[fn] else "OVER BUDGET"
        report.append((fn, size, tris, BUDGET[fn], ok))
        print(f"EXPORTED {path}")
    print("\n%-22s %10s %9s %9s  %s" % ("asset", "size", "tris", "budget", "status"))
    for fn, size, tris, bud, ok in report:
        print("%-22s %8.1f KB %9d %9d  %s" % (fn, size / 1024.0, tris, bud, ok))
    missing = [m for m in REQUIRED if m not in used]
    print("\nrequired materials missing from all exports:", missing or "none")


main()
