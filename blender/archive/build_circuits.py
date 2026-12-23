#!/usr/bin/env python3
"""
build_circuits.py - 6 realistic F1-inspired circuits + pit props -> .glb for Three.js

  blender -b --python build_circuits.py                 # everything
  blender -b --python build_circuits.py -- monte_azur   # only some circuits ("props" = pit props only)

Conventions
  * Built Z-up in Blender, exported Y-up (export_yup=True). Units = meters.
  * Lateral axis: +lat = RIGHT of travel direction, -lat = LEFT. Pit complex is on the LEFT (-lat).
  * Layout points are authored in "game units"; world = units * TRACK_WORLD_SCALE.
    Built-in layouts are stylised outlines fitted so lap length == real lap length at scale 1.9.
    To use YOUR game's real centerlines drop ./track_data/<id>.json:
        {"points": [[x, z], ...], "elevation": [[progress, height_m], ...]}   (x,z in game coords)
    (no length fitting is applied to JSON layouts; they are multiplied by TRACK_WORLD_SCALE only).
  * Garages / pit gear face the track (glTF +Z in the local pit frame). Props face glTF +Z.
  * Empties exported with extras: PitBox_k (props -> pit_gantry.glb, pit_wall_pod.glb),
    PitGarage_k (pit_equipment.glb), START_LINE, TRACK_META, ENV (suggested sun/sky/fog values).
"""
import bpy, bmesh, math, os, sys, json
import numpy as np
from mathutils import Vector, Matrix

# ----------------------------------------------------------------------------- config
TRACK_WORLD_SCALE = 1.9
LAYOUT_REF_SCALE = 1.9            # built-in layouts are fitted so that REF scale == real length
OUT_DIR = os.path.abspath("./output_models")
DATA_DIR = os.path.abspath("./track_data")
SAMPLE_DS = 7.0                   # meters between centerline samples (poly budget knob)
PIT_P0, PIT_P1 = 0.925, 0.058     # pit zone progress window (wraps over the start line)
PIT_BOX_SPACING = 24.0            # meters between the 6 team boxes/garages (centered in pit zone)
PIT = dict(wall=(2.0, 3.2), fast=4.4, fast_w=2.4, box=6.5, garage=12.2)  # offsets from halfWidth

# ----------------------------------------------------------------------------- colours / materials
def hexc(h):
    h = h.lstrip('#'); r, g, b = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    f = lambda c: c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4
    return (f(r), f(g), f(b), 1.0)

def srgb(h):
    h = h.lstrip('#'); return np.array([int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)])

def MT(col, met=0.0, rough=0.8, emi=None, es=0.0, alpha=1.0): return (col, met, rough, emi, es, alpha)

MATS = {
    # ---- exact recolorable names
    'GarageTrim': MT('#c8102e', .1, .45), 'Banner': MT('#f2f2f2', 0, .7), 'Steel': MT('#9aa0a6', .9, .38),
    'StartLight': MT('#ff1a1a', 0, .3, '#ff1a1a', 6), 'Housing': MT('#1b1d21', .4, .5),
    'GreenStrip': MT('#18d46a', 0, .4, '#18d46a', 3), 'GarageWall': MT('#d9dcdf', 0, .8),
    'GarageFloor': MT('#55595e', 0, .55), 'GarageLight': MT('#fff4dc', 0, .3, '#fff4dc', 5),
    'TelemetryScreen': MT('#0a2236', 0, .2, '#3aa8ff', 2.5), 'ToolChest': MT('#d11f26', .3, .45),
    'SafetyBollard': MT('#ff7a00', 0, .5), 'TireRubber': MT('#121212', 0, .92),
    'CarbonFiber': MT('#16171a', .5, .3), 'Concrete': MT('#8d8d88', 0, .9), 'Grass': MT('#4a7a32', 0, 1.0),
    # ---- circuit-only
    'PitAsphalt': MT('#2b2b2d', 0, .85), 'PitApron': MT('#3b3b3e', 0, .85), 'RunoffApron': MT('#4a4a4d', 0, .85),
    'RunoffBlue': MT('#1d4fa8', 0, .75), 'Gravel': MT('#b3a384', 0, 1.0), 'Sand': MT('#d8c48f', 0, 1.0),
    'TecPro': MT('#e8eef5', 0, .5), 'CatchFence': MT('#202426', .3, .6, alpha=.4),
    'Water': MT('#1f6f8f', 0, .08), 'Glass': MT('#2a3f55', .6, .1), 'LineWhite': MT('#f0f0f0', 0, .6),
    'LineBlack': MT('#101010', 0, .6), 'BoardWhite': MT('#f4f4f4', 0, .6), 'BoardBlack': MT('#101010', 0, .6),
    'BoardRed': MT('#c8102e', 0, .6), 'Trunk': MT('#5a3b22', 0, 1), 'Foliage': MT('#3f6f2a', 0, 1),
    'Pine': MT('#1f4a2c', 0, 1), 'Sakura': MT('#f4a7c0', 0, 1), 'Palm': MT('#3f8a3a', 0, 1),
    'SeatA': MT('#c8102e', 0, .8), 'SeatB': MT('#e8e8e8', 0, .8), 'BuildingA': MT('#e9c9a0', 0, .9),
    'BuildingB': MT('#d98f6b', 0, .9), 'BuildingC': MT('#f1e6c8', 0, .9), 'Roof': MT('#b5502f', 0, .8),
    'LEDGlow': MT('#59d8ff', 0, .3, '#59d8ff', 6), 'FloodLED': MT('#fff1d6', 0, .3, '#fff1d6', 10),
    'YachtHull': MT('#f6f6f6', .1, .25),
}
OVER = {}
_mats = {}

def mat(name):
    if name in _mats: return _mats[name]
    col, met, rough, emi, es, alpha = MATS[name]
    m = bpy.data.materials.new(name); m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = hexc(OVER.get(name, col))
    b.inputs['Metallic'].default_value = met
    b.inputs['Roughness'].default_value = rough
    if emi:
        b.inputs['Emission Color'].default_value = hexc(emi); b.inputs['Emission Strength'].default_value = es
    if alpha < 1:
        b.inputs['Alpha'].default_value = alpha
        for attr, val in (('surface_render_method', 'BLENDED'), ('blend_method', 'BLEND')):
            try: setattr(m, attr, val)
            except Exception: pass
    _mats[name] = m
    return m

def make_image(name, arr):
    h, w, _ = arr.shape
    img = bpy.data.images.new(name, w, h, alpha=False)
    img.pixels.foreach_set(np.clip(arr, 0, 1).astype(np.float32).ravel())
    img.colorspace_settings.name = 'sRGB'
    img.pack()
    return img

def tex_mat(name, img, rough=.85):
    m = bpy.data.materials.new(name); m.use_nodes = True
    nt = m.node_tree; b = nt.nodes['Principled BSDF']
    t = nt.nodes.new('ShaderNodeTexImage'); t.image = img; t.extension = 'REPEAT'
    nt.links.new(t.outputs['Color'], b.inputs['Base Color'])
    b.inputs['Roughness'].default_value = rough
    return m

def asphalt_image(hw, seed):
    """Dark weathered asphalt: rubbered racing lines, marbles off-line, worn white FIA edge lines at +-(hw-0.8)."""
    rng = np.random.default_rng(seed); W, H = 1024, 256
    lat = np.broadcast_to((np.arange(W) + .5) / W * 2 * hw - hw, (H, W))
    g = 0.17 + rng.normal(0, .012, (H, W)) + np.kron(rng.normal(0, .02, (H // 8, W // 8)), np.ones((8, 8)))
    for c in (-.32 * hw, .32 * hw): g = g - .05 * np.exp(-((lat - c) / (.09 * hw)) ** 2)
    g = g - .025 * np.exp(-(lat / (.55 * hw)) ** 2) + .018 * (np.abs(lat) > .62 * hw)
    edge = np.abs(np.abs(lat) - (hw - .8)) < .09
    g = np.where(edge, rng.uniform(.72, .95, (H, W)), g)
    g = np.clip(g, 0, 1)
    return np.dstack([g, g, g * 1.03, np.ones_like(g)])

def kerb_image(cols):
    n = len(cols); H, W = 16 * n, 8
    arr = np.ones((H, W, 4))
    for k, c in enumerate(cols): arr[k * 16:(k + 1) * 16, :, :3] = srgb(c)
    arr[..., :3] *= (1 + np.random.default_rng(3).normal(0, .02, (H, W, 1)))
    return arr

# ----------------------------------------------------------------------------- math helpers
def cr_centripetal(P, alpha=.5):
    P = np.asarray(P, float); N = len(P); out = []
    for i in range(N):
        p0, p1, p2, p3 = P[(i - 1) % N], P[i], P[(i + 1) % N], P[(i + 2) % N]
        t0 = 0.; t1 = t0 + np.linalg.norm(p1 - p0) ** alpha; t2 = t1 + np.linalg.norm(p2 - p1) ** alpha
        t3 = t2 + np.linalg.norm(p3 - p2) ** alpha
        n = max(10, int(np.linalg.norm(p2 - p1) / 8))
        t = np.linspace(t1, t2, n, endpoint=False)[:, None]
        A1 = (t1 - t) / (t1 - t0) * p0 + (t - t0) / (t1 - t0) * p1
        A2 = (t2 - t) / (t2 - t1) * p1 + (t - t1) / (t2 - t1) * p2
        A3 = (t3 - t) / (t3 - t2) * p2 + (t - t2) / (t3 - t2) * p3
        B1 = (t2 - t) / (t2 - t0) * A1 + (t - t0) / (t2 - t0) * A2
        B2 = (t3 - t) / (t3 - t1) * A2 + (t - t1) / (t3 - t1) * A3
        out.append((t2 - t) / (t2 - t1) * B1 + (t - t1) / (t2 - t1) * B2)
    return np.vstack(out)

def hermite_periodic(ps, vs, q):
    ps = np.asarray(ps, float); vs = np.asarray(vs, float); n = len(ps); m = np.empty(n)
    for i in range(n):
        a = ps[i - 1] - (1 if i == 0 else 0); b = ps[(i + 1) % n] + (1 if i == n - 1 else 0)
        m[i] = (vs[(i + 1) % n] - vs[i - 1]) / (b - a)
    ps2 = np.append(ps, ps[0] + 1); vs2 = np.append(vs, vs[0]); m2 = np.append(m, m[0])
    q = np.asarray(q, float) % 1; x = np.where(q < ps[0], q + 1, q)
    j = np.clip(np.searchsorted(ps2, x, side='right') - 1, 0, n - 1)
    dx = ps2[j + 1] - ps2[j]; t = (x - ps2[j]) / dx
    return ((2 * t ** 3 - 3 * t ** 2 + 1) * vs2[j] + (t ** 3 - 2 * t ** 2 + t) * dx * m2[j]
            + (-2 * t ** 3 + 3 * t ** 2) * vs2[j + 1] + (t ** 3 - t ** 2) * dx * m2[j + 1])

def smooth_circ(a, w):
    return np.convolve(np.r_[a[-w:], a, a[:w]], np.ones(2 * w + 1) / (2 * w + 1), 'same')[w:-w]

def rrect(a, b, z0, z1, c):          # CCW chamfered rectangle in (lat, dz)
    return [(a + c, z0), (b - c, z0), (b, z0 + c), (b, z1 - c), (b - c, z1), (a + c, z1), (a, z1 - c), (a, z0 + c)]

def tyre_prof(a, w=1.2, h=1.4, n=4):
    pts = [(a, 0), (a + w, 0), (a + w, h), (a + .15, h)]; st = h / n
    for k in range(n):
        top = h - k * st
        pts += [(a + .08, top - .02), (a, top - .12), (a, top - st + .12), (a + .08, top - st + .02)]
    return pts

def mir(prof): return [(-x, z) for x, z in reversed(prof)]

# ----------------------------------------------------------------------------- mesh plumbing
class MeshSet:
    def __init__(s): s.d = {}
    def bm(s, name, matn, smooth=False):
        k = (name, matn)
        if k not in s.d: s.d[k] = (bmesh.new(), smooth)
        return s.d[k][0]
    def commit(s):
        cnt = {}
        for (n, m) in s.d: cnt[n] = cnt.get(n, 0) + 1
        for (n, m), (bm, smooth) in s.d.items():
            if not bm.faces: bm.free(); continue
            if smooth:
                for f in bm.faces: f.smooth = True
            nm = n if cnt[n] == 1 else f"{n}_{m}"
            me = bpy.data.meshes.new(nm); bm.to_mesh(me); bm.free()
            ob = bpy.data.objects.new(nm, me); ob.data.materials.append(mat(m))
            bpy.context.scene.collection.objects.link(ob)

def box(bm, c, size, yaw=0., tilt=0., bevel=0.):
    m = (Matrix.Translation(c) @ Matrix.Rotation(yaw, 4, 'Z') @ Matrix.Rotation(tilt, 4, 'X')
         @ Matrix.Diagonal((size[0], size[1], size[2], 1)))
    r = bmesh.ops.create_cube(bm, size=1.0, matrix=m)
    if bevel > 0:
        edges = list({e for v in r['verts'] for e in v.link_edges})
        bmesh.ops.bevel(bm, geom=edges, offset=bevel, offset_type='OFFSET', segments=1, profile=.5, affect='EDGES')

def cone(bm, c, r1, r2, h, seg=8):
    bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=seg, radius1=r1, radius2=r2, depth=h,
                          matrix=Matrix.Translation(c))

def ico(bm, c, r, zs=1.0):
    bmesh.ops.create_icosphere(bm, subdivisions=1, radius=r, matrix=Matrix.Translation(c) @ Matrix.Diagonal((1, 1, zs, 1)))

def beam(bm, p0, p1, w):
    p0, p1 = Vector(p0), Vector(p1); d = p1 - p0
    up = 'Y' if abs(d.y) < .9 * d.length else 'X'
    m = Matrix.Translation((p0 + p1) / 2) @ d.to_track_quat('Z', up).to_matrix().to_4x4() @ Matrix.Diagonal((w, w, d.length, 1))
    bmesh.ops.create_cube(bm, size=1.0, matrix=m)

def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    _mats.clear(); OVER.clear()

def empty(name, loc, yaw=0., **props):
    e = bpy.data.objects.new(name, None); e.empty_display_type = 'ARROWS'
    e.location = loc; e.rotation_euler = (0, 0, yaw)
    for k, v in props.items(): e[k] = v
    bpy.context.scene.collection.objects.link(e); return e

# ----------------------------------------------------------------------------- Track
class Track:
    def __init__(s, cfg):
        s.cfg = cfg; s.hw, s.kw, s.bd = cfg['hw'], cfg['kw'], cfg['bd']; s.Wb = s.hw + s.kw
        elev = cfg['elev']; jp = os.path.join(DATA_DIR, cfg['id'] + '.json'); fit = True
        if os.path.exists(jp):
            d = json.load(open(jp)); pts = np.array([[p[0], -p[1]] for p in d['points']], float)
            elev = d.get('elevation', elev); fit = False; print(f"  using {jp}")
        else: pts = np.array(cfg['pts'], float)
        raw = cr_centripetal(pts)
        Lr = np.hypot(*(np.roll(raw, -1, 0) - raw).T).sum()
        k = (cfg['real_len'] / LAYOUT_REF_SCALE / Lr) if fit else 1.0
        raw = raw * k * TRACK_WORLD_SCALE
        seg = np.hypot(*(np.roll(raw, -1, 0) - raw).T); d = np.r_[0, np.cumsum(seg)]; s.L = d[-1]
        s.N = int(round(s.L / SAMPLE_DS)); s.ds = s.L / s.N; s.s = np.arange(s.N) * s.ds; s.p = s.s / s.L
        cx = np.r_[raw[:, 0], raw[0, 0]]; cy = np.r_[raw[:, 1], raw[0, 1]]
        s.C = np.c_[np.interp(s.s, d, cx), np.interp(s.s, d, cy)]
        t = np.roll(s.C, -1, 0) - np.roll(s.C, 1, 0); t /= np.hypot(t[:, 0], t[:, 1])[:, None]
        s.t = t; s.Nn = np.c_[t[:, 1], -t[:, 0]]; s.yaw = np.arctan2(t[:, 1], t[:, 0])
        da = np.angle(np.exp(1j * (np.roll(s.yaw, -1) - np.roll(s.yaw, 1)))) / (2 * s.ds)
        s.kap = smooth_circ(da, 3); s.R = np.minimum(1 / np.maximum(np.abs(s.kap), 1e-4), 5000.)
        s.bank = smooth_circ(np.radians(np.clip(s.kap * 300, -cfg['bank_max'], cfg['bank_max'])), 4)
        ep, ev = zip(*sorted(elev)); s.h_base = hermite_periodic(ep, ev, s.p); s.h = s.h_base.copy()
        s.pit = (s.p >= PIT_P0) | (s.p <= PIT_P1)
        s.corner = np.convolve((s.R < cfg['corner_R']).astype(float), np.ones(11), 'same') > 0
        s.slope = {-1: cfg['slope'][0], 1: cfg['slope'][1]}
        s.tunnel = s.rng(*cfg['tunnel']) if cfg.get('tunnel') else np.zeros(s.N, bool)
        s.harbor = s.rng(*cfg['harbor']) if cfg.get('harbor') else np.zeros(s.N, bool)
        s.sa = s.sb = None; s.bump = np.zeros(s.N); s.cross = np.zeros(s.N, bool)
        if cfg.get('bridge'): s.detect_bridge(cfg['bridge'])
        s.skip = s.tunnel | s.cross | (s.bump > .3)

    def rng(s, p0, p1): return (s.p >= p0) & (s.p <= p1) if p0 <= p1 else (s.p >= p0) | (s.p <= p1)
    def cdist(s, a, b): d = abs(a - b) % s.L; return min(d, s.L - d)
    def idx(s, p): return int(p * s.N) % s.N

    def detect_bridge(s, hgt):
        A = s.C; r = np.roll(A, -1, 0) - A
        den = r[:, None, 0] * r[None, :, 1] - r[:, None, 1] * r[None, :, 0]; den = np.where(den == 0, 1e-9, den)
        q = A[None, :, :] - A[:, None, :]
        tt = (q[..., 0] * r[None, :, 1] - q[..., 1] * r[None, :, 0]) / den
        uu = (q[..., 0] * r[:, None, 1] - q[..., 1] * r[:, None, 0]) / den
        ii = np.arange(s.N); gap = np.minimum(abs(ii[:, None] - ii[None, :]), s.N - abs(ii[:, None] - ii[None, :])) > 15
        hit = np.triu((tt >= 0) & (tt < 1) & (uu >= 0) & (uu < 1) & gap)
        pr = np.argwhere(hit)
        if not len(pr): print("  ! no self-crossing found, bridge skipped"); return
        i, j = pr[0]; s.sa, s.sb = i * s.ds, j * s.ds
        amp = max(0., hgt + s.h_base[i] - s.h_base[j])
        dist = np.minimum(abs(s.s - s.sb), s.L - abs(s.s - s.sb))
        s.bump = amp * np.exp(-(dist / 70.) ** 2); s.h = s.h_base + s.bump
        for c in (s.sa, s.sb): s.cross |= np.array([s.cdist(x, c) < 40 for x in s.s])

    def terr(s, side, d): return -.12 + s.slope[side] * max(0., d - s.bd)

    def P(s, i, lat, dz=0.):
        i %= s.N; k = s.kap[i]; eff = lat
        if lat * k < 0: eff = math.copysign(min(abs(lat), .85 * s.R[i]), lat)
        z = s.h[i] + max(-s.Wb, min(s.Wb, eff)) * math.tan(s.bank[i]) + dz
        return (s.C[i, 0] + s.Nn[i, 0] * eff, s.C[i, 1] + s.Nn[i, 1] * eff, z)

    def Pf(s, sm, lat, dz=0.):
        f = (sm / s.ds) % s.N; i = int(f); j = (i + 1) % s.N; a = f - i
        c = (1 - a) * s.C[i] + a * s.C[j]; n = (1 - a) * s.Nn[i] + a * s.Nn[j]; n = n / np.hypot(*n)
        z = (1 - a) * s.h[i] + a * s.h[j] + max(-s.Wb, min(s.Wb, lat)) * math.tan((1 - a) * s.bank[i] + a * s.bank[j]) + dz
        return Vector((c[0] + n[0] * lat, c[1] + n[1] * lat, z))

    def yawf(s, sm):
        i = int((sm / s.ds) % s.N); d = s.C[(i + 1) % s.N] - s.C[i]; return math.atan2(d[1], d[0])

    def runs(s, m):
        if m.all(): return [(list(range(s.N)), True)]
        if not m.any(): return []
        st = int(np.argmin(m)); out = []; cur = []
        for k in range(1, s.N + 1):
            i = (st + k) % s.N
            if m[i]: cur.append(i)
            else:
                if cur: cur.append(i); out.append((cur, False)); cur = []
        return out

    def snap_straight(s, p, span=.08):
        best, bi = 1e9, s.idx(p)
        for k in range(-int(span * s.N), int(span * s.N) + 1):
            i = (s.idx(p) + k) % s.N; sc = abs(s.kap[(i - 6):(i + 7)].mean() if i > 6 else s.kap[i]) * 1e4 + abs(k) * .01
            if s.R[i] > 450 and sc < best: best, bi = sc, i
        return bi

def strip(T, M, name, matn, prof, mask=None, tile=6.0, us=None, smooth=True, closed=False):
    """Sweep a (lat,dz) profile along the centerline. Per-profile-segment vertices => crisp across, smooth along."""
    bm = M.bm(name, matn, smooth); uvl = bm.loops.layers.uv.verify()
    mask = np.ones(T.N, bool) if mask is None else mask
    pts = list(prof) + ([prof[0]] if closed else []); nseg = len(pts) - 1
    if us is None:
        cum = [0.]
        for a, b in zip(pts[:-1], pts[1:]): cum.append(cum[-1] + math.hypot(b[0] - a[0], b[1] - a[1]))
        us = [c / 4. for c in cum]
    tl = T.L / max(1, round(T.L / tile))
    for idxs, loop in T.runs(mask):
        n = len(idxs); V = []
        for idx in idxs:
            V.append([(bm.verts.new(T.P(idx, pts[j][0], pts[j][1])), bm.verts.new(T.P(idx, pts[j + 1][0], pts[j + 1][1])))
                      for j in range(nseg)])
        for k in range(n if loop else n - 1):
            k2 = (k + 1) % n; v0 = (idxs[0] + k) * T.ds / tl; v1 = v0 + T.ds / tl
            for j in range(nseg):
                try: f = bm.faces.new((V[k][j][0], V[k][j][1], V[k2][j][1], V[k2][j][0]))
                except ValueError: continue
                f.smooth = smooth
                for lp, uv in zip(f.loops, ((us[j], v0), (us[j + 1], v0), (us[j + 1], v1), (us[j], v1))): lp[uvl].uv = uv

def S2(T, M, name, matn, prof, mask, side, **kw):
    """Right-side profile; mirrored automatically for side<0."""
    strip(T, M, name, matn, prof if side > 0 else mir(prof), mask, **kw)

def sidemask(T, side, extra=None):
    m = ~T.skip
    if side < 0: m = m & ~T.pit
    return m if extra is None else m & extra

# ----------------------------------------------------------------------------- layers
def layer_track(T, M, cfg):
    hw, kw = T.hw, T.kw
    strip(T, M, 'track_surface', 'Asphalt', [(-hw, 0), (hw, 0)], tile=16.0, us=[0, 1])
    glow = cfg.get('kerb_glow')
    for side in (-1, 1):
        m = sidemask(T, side)
        prof = [(hw, -.02), (hw, 0), (hw + .2 * kw, .055), (hw + .5 * kw, .065), (hw + .8 * kw, .055), (hw + kw, 0), (hw + kw, -.02)]
        S2(T, M, 'kerbs', 'Kerb', prof, m, side, tile=float(len(cfg['kerb'])), us=[0, 0, .2, .5, .8, 1, 1])
        if glow: S2(T, M, 'kerb_led', 'LEDGlow', [(hw + kw, .03), (hw + kw + .18, .03)], m, side)
    # start line (chequer)
    i0 = 0; c0 = T.C[0]; t0 = T.t[0]; n0 = T.Nn[0]; z0 = T.h[0] + .012; cols = 24
    for r in range(2):
        for j in range(cols):
            bm = M.bm('start_line', 'LineBlack' if (j + r) % 2 == 0 else 'LineWhite')
            la, lb = -hw + 2 * hw * j / cols, -hw + 2 * hw * (j + 1) / cols; a, b = r * .6, (r + 1) * .6
            q = [c0 + n0 * la + t0 * a, c0 + n0 * lb + t0 * a, c0 + n0 * lb + t0 * b, c0 + n0 * la + t0 * b]
            bm.faces.new([bm.verts.new((x[0], x[1], z0)) for x in q])
    empty('START_LINE', (c0[0], c0[1], T.h[0]), T.yaw[0])

def layer_pit(T, M, cfg):
    hw = T.hw; w0, w1 = PIT['wall']; fl, fw, bx = PIT['fast'], PIT['fast_w'], PIT['box']; m = T.pit
    strip(T, M, 'pit_entry_apron', 'PitAsphalt', [(-(hw + w0), 0), (-hw, 0)], m)
    strip(T, M, 'pit_wall', 'Concrete', rrect(-(hw + w1), -(hw + w0), 0, 1.05, .1), m, closed=True, smooth=False)
    strip(T, M, 'pit_fast_lane', 'PitAsphalt', [(-(hw + fl + fw / 2), 0), (-(hw + fl - fw / 2), 0)], m)
    strip(T, M, 'pit_box_apron', 'PitApron', [(-(hw + 8.7), 0), (-(hw + fl + fw / 2), 0)], m)
    for a in ((hw + fl + fw / 2 + .05), (hw + fl - fw / 2 - .2)):
        strip(T, M, 'pit_lines', 'LineWhite', [(-(a + .2), .012), (-a, .012)], m)
    if cfg['pit_style'] == 'wing':
        wing = [(-(hw + 40), 0), (-(hw + 15.8), 0), (-(hw + 15.8), 8.2), (-(hw + 22), 11.5), (-(hw + 32), 13.0), (-(hw + 40), 12.2)]
        strip(T, M, 'pit_building', 'Banner', wing, m, closed=True, smooth=False)
        strip(T, M, 'pit_glass', 'Glass', [(-(hw + 15.7), 1.0), (-(hw + 15.7), 7.8)], m, smooth=False)
    else:
        strip(T, M, 'pit_building', 'Concrete', rrect(-(hw + 24), -(hw + 15.8), 0, 7.5, .1), m, closed=True, smooth=False)
        strip(T, M, 'pit_banner', 'Banner', [(-(hw + 15.7), 5.6), (-(hw + 15.7), 7.0)], m, smooth=False)
    # 6 boxes + garages, centred in pit zone
    pc = (PIT_P0 + 1 + PIT_P1) / 2 % 1; sc = pc * T.L
    for k in range(6):
        sk = sc + (k - 2.5) * PIT_BOX_SPACING; yaw = T.yawf(sk)
        empty(f'PitBox_{k}', T.Pf(sk, -(hw + bx)), yaw, props='pit_gantry.glb,pit_wall_pod.glb', team=k)
        empty(f'PitGarage_{k}', T.Pf(sk, -(hw + PIT['garage'])), yaw, props='pit_equipment.glb', team=k)
        lw = M.bm('pit_box_paint', 'LineWhite')
        for (da, la, sz) in ((0, hw + 5.9, (14, .12)), (0, hw + 8.3, (14, .12)), (-7, hw + 7.1, (.12, 2.5)), (7, hw + 7.1, (.12, 2.5))):
            box(lw, T.Pf(sk + da, -la, .02), (sz[0], sz[1], .02), yaw)
        garage(T, M, sk, yaw, hw)

def garage(T, M, s, yaw, hw):
    W, D, H = 22., 7., 5.5; lc = -(hw + PIT['garage']); at = lambda lat, dz=0, ds=0: T.Pf(s + ds, lat, dz)
    box(M.bm('pit_garage_floor', 'GarageFloor'), at(lc, .08), (W, D, .16), yaw)
    wl = M.bm('pit_garage_walls', 'GarageWall')
    box(wl, at(lc - D / 2 + .15, H / 2), (W, .3, H), yaw, bevel=.04)
    for sg in (-1, 1): box(wl, at(lc, H / 2, sg * (W / 2 - .15)), (.3, D, H), yaw, bevel=.04)
    box(M.bm('pit_garage_roof', 'Concrete'), at(lc, H + .2), (W + .6, D + .6, .4), yaw, bevel=.05)
    box(M.bm('pit_garage_trim', 'GarageTrim'), at(lc + D / 2, H - .45), (W, .5, .9), yaw, bevel=.04)
    box(M.bm('pit_garage_trim', 'GarageTrim'), at(lc + D / 2 - .2, .1), (W, .4, .03), yaw)
    box(M.bm('pit_garage_banner', 'Banner'), at(lc + D / 2 + .3, H - .5), (8, .08, .7), yaw)
    for ds in (-6, 0, 6): box(M.bm('pit_garage_lights', 'GarageLight'), at(lc, H - .05, ds), (3, .25, .08), yaw)

def layer_runoff(T, M, cfg):
    r = cfg['runoff']; x0 = T.Wb; xe = T.bd - .6; G = cfg['ground_w']
    for side in (-1, 1):
        base = sidemask(T, side)
        var = [(base & ~T.corner, r['apron']), (base & T.corner, 1.2)] if r['gravel'] else [(base, xe - x0)]
        for mask, aw in var:
            S2(T, M, 'runoff_apron', r['apron_mat'], [(x0, -.02), (x0 + aw, -.02)], mask, side)
            if r['gravel']:
                g0 = x0 + aw; deep = -.25 if aw < 2 else -.16
                S2(T, M, 'runoff_gravel', r['gravel_mat'], [(g0, -.02), (g0 + .6, deep), (xe - .6, deep), (xe, -.04)], mask, side, smooth=False)
        gm = ~T.skip & ~T.harbor
        g0 = T.bd + .6
        if side < 0:
            S2(T, M, 'ground', 'Grass', [(g0 + k * G / 4, T.terr(side, g0 + k * G / 4)) for k in range(5)], gm & ~T.pit, side, tile=20.)
            S2(T, M, 'ground', 'Grass', [(hw_ + k * G / 4, T.terr(side, hw_ + k * G / 4)) for hw_ in [T.hw + 24] for k in range(5)], gm & T.pit, side, tile=20.)
        else:
            S2(T, M, 'ground', 'Grass', [(g0 + k * G / 4, T.terr(side, g0 + k * G / 4)) for k in range(5)], gm, side, tile=20.)

BAR = {'armco': (lambda a: rrect(a, a + .12, .30, .78, .04), 'Steel'),
       'tecpro': (lambda a: rrect(a, a + .9, 0, 1.3, .1), 'TecPro'),
       'concrete': (lambda a: rrect(a, a + .6, 0, 1.1, .06), 'Concrete'),
       'tyre': (lambda a: tyre_prof(a), 'TireRubber')}

def layer_barriers(T, M, cfg):
    bd = T.bd
    for side in (-1, 1):
        for typ, sel in ((cfg['bar_straight'], ~T.corner), (cfg['bar_corner'], T.corner)):
            m = sidemask(T, side, sel); prof, mn = BAR[typ]
            S2(T, M, f'barrier_{typ}', mn, prof(bd), m, side, closed=True)
            if typ == 'armco':
                pb = M.bm('armco_posts', 'Steel')
                for i in range(0, T.N, 2):
                    if m[i]: x, y, z = T.P(i, side * (bd + .18), .4); box(pb, (x, y, z), (.12, .12, .8), T.yaw[i])
    # catch fencing near corners / grandstands / high-speed zones
    fm = np.zeros(T.N, bool)
    if cfg.get('fence_corners'): fm |= T.corner
    fm |= T.fence_extra
    for side in (-1, 1):
        m = sidemask(T, side, fm)
        S2(T, M, 'catch_fence', 'CatchFence', [(bd + 1.4, .8), (bd + 1.4, 6.2)], m, side, smooth=False)
        pb = M.bm('catch_fence_posts', 'Steel')
        for i in range(0, T.N, 2):
            if m[i]: x, y, z = T.P(i, side * (bd + 1.4), 3.4); box(pb, (x, y, z), (.15, .15, 6.2), T.yaw[i])

# ----------------------------------------------------------------------------- scenery
def grandstand(T, M, i, side, length, tiers, style, cfg, tiers_d=.95):
    lat0 = T.bd + 3.5; yaw = T.yaw[i]; ba = T.s[i]; cs = M.bm('stand_concrete', 'Concrete')
    for k in range(tiers):
        lat = side * (lat0 + (k + .5) * tiers_d); x, y, z = T.P(i, lat); zt = .7 * (k + 1)
        box(cs, (x, y, z - .1 + zt / 2), (length, tiers_d, zt + .1), yaw, bevel=.05)
        box(M.bm('stand_seats', 'SeatA' if k % 2 == 0 else 'SeatB'), (x, y, z - .1 + zt + .05), (length - 1, tiers_d * .7, .1), yaw)
    depth = tiers * tiers_d; ztop = .7 * tiers
    if style != 'open':
        x, y, z = T.P(i, side * (lat0 + depth / 2)); th = {'flat': 0., 'slant': .16, 'wave': .22}[style]
        rm = {'flat': 'Housing', 'slant': 'Banner', 'wave': 'Steel'}[style]
        box(M.bm('stand_roof', rm), (x, y, z + ztop + 4.2), (length + 4, depth + 3, .35), yaw, tilt=-side * th, bevel=.05)
        if style == 'wave': box(M.bm('stand_led', 'LEDGlow'), (x, y, z + ztop + 3.9), (length + 4, .25, .12), yaw)
        for k in range(0, int(length // 12) + 1):
            ds = -length / 2 + k * 12 + 1
            for fb in (-.45, .45):
                p = T.Pf(ba + ds, side * (lat0 + depth / 2 + fb * depth), 0)
                box(M.bm('stand_columns', 'Steel'), (p.x, p.y, p.z + (ztop + 4) / 2), (.4, .4, ztop + 4), yaw)
    # mark fence zone
    T.fence_extra |= np.array([T.cdist(x, ba) < length / 2 + 30 for x in T.s])

def scatter(T, M, rng, kind, count, latr, zmask=None):
    placed = 0; att = 0
    while placed < count and att < count * 8:
        att += 1; i = int(rng.integers(T.N)); side = 1 if rng.random() < .5 else -1; d = rng.uniform(*latr)
        if zmask is not None and not zmask[i]: continue
        if side < 0 and (T.pit[i] and d < T.hw + 45 or T.harbor[i]): continue
        x, y, z = T.P(i, side * d, T.terr(side, d))
        if np.min(np.hypot(T.C[:, 0] - x, T.C[:, 1] - y)) < T.bd + 6: continue
        sc = rng.uniform(.8, 1.4); tm = M.bm('trees', 'Trunk')
        if kind == 'deciduous':
            cone(tm, (x, y, z + 1.6 * sc), .28 * sc, .18 * sc, 3.2 * sc, 6); ico(M.bm('trees', 'Foliage'), (x, y, z + 4.6 * sc), 3. * sc, 1.)
        elif kind == 'sakura':
            cone(tm, (x, y, z + 1.6 * sc), .28 * sc, .18 * sc, 3.2 * sc, 6)
            sk = M.bm('trees', 'Sakura'); ico(sk, (x, y, z + 4.3 * sc), 3.4 * sc, .85); ico(sk, (x + 1.8 * sc, y + 1.2 * sc, z + 3.8 * sc), 2.2 * sc, .8)
        elif kind == 'pine':
            cone(tm, (x, y, z + 1.5 * sc), .3 * sc, .2 * sc, 3 * sc, 6); pm = M.bm('trees', 'Pine')
            cone(pm, (x, y, z + 5. * sc), 2.4 * sc, .1, 5 * sc, 8); cone(pm, (x, y, z + 8. * sc), 1.7 * sc, .1, 4.5 * sc, 8)
        elif kind == 'palm':
            cone(tm, (x, y, z + 4.5 * sc), .25 * sc, .15 * sc, 9 * sc, 6); ico(M.bm('trees', 'Palm'), (x, y, z + 9.3 * sc), 2.8 * sc, .35)
        placed += 1

def board(T, M, i, side, n, red=False):
    x, y, z = T.P(i, side * (T.bd + 1.6)); yaw = T.yaw[i]; t = T.t[i]; nn = T.Nn[i]
    box(M.bm('boards', 'Steel'), (x, y, z + .9), (.1, .1, 1.8), yaw)
    box(M.bm('boards', 'BoardRed' if red else 'BoardWhite'), (x, y, z + 2.4), (.06, 1.5, 1.4), yaw, bevel=.01)
    for k in range(n):
        o = (k - (n - 1) / 2) * .4
        box(M.bm('boards', 'BoardWhite' if red else 'BoardBlack'), (x - t[0] * .05 + nn[0] * o, y - t[1] * .05 + nn[1] * o, z + 2.4), (.05, .16, 1.15), yaw)

def layer_boards(T, M):
    w = int(60 / T.ds); peaks = []
    for i in range(T.N):
        if T.R[i] < 140 and T.R[i] <= min(T.R[(i + k) % T.N] for k in range(-w, w + 1)):
            if not peaks or (i - peaks[-1]) * T.ds > 150: peaks.append(i)
    for pk in peaks:
        j = pk; st = 0
        while T.R[j % T.N] < 2 * T.R[pk] and st < 100: j -= 1; st += 1
        side = 1 if T.kap[pk] > 0 else -1
        for n, d in ((3, 150), (2, 100), (1, 50)):
            i = (j - int(d / T.ds)) % T.N
            board(T, M, i, 1 if (side < 0 and T.pit[i]) else side, n)
    st = [(r, len(r) * T.ds) for r, _ in T.runs(T.R > 700) if len(r) * T.ds > 350 and r[0] != 0]
    for r, ln in sorted(st, key=lambda x: -x[1])[:2]: board(T, M, (r[0] + 3) % T.N, 1, 2, red=True)

def tunnel(T, M):
    if not T.tunnel.any(): return
    hw = T.hw
    for sg in (-1, 1):
        S2(T, M, 'tunnel_walls', 'Concrete', rrect(hw + 1.2, hw + 2.0, 0, 7.2, .08), T.tunnel, sg, smooth=False, closed=True)
    strip(T, M, 'tunnel_roof', 'Concrete', [(-(hw + 2), 6.4), (hw + 2, 6.4), (hw + 2, 7.4), (-(hw + 2), 7.4)], T.tunnel, closed=True, smooth=False)
    for a in (-4.0, 3.4): strip(T, M, 'tunnel_lights', 'GarageLight', [(a, 6.33), (a + .6, 6.33)], T.tunnel, smooth=False)

def bridge(T, M):
    if T.sb is None: return
    w = T.Wb + .8; m = T.bump > .3
    strip(T, M, 'bridge_deck', 'Concrete', [(-w, -1.7), (w, -1.7), (w, -.12), (-w, -.12)], m, closed=True, smooth=False)
    for sg in (-1, 1): S2(T, M, 'bridge_parapet', 'Concrete', rrect(w, w + .45, -1.7, 1.1, .05), m, sg, closed=True, smooth=False)
    pb = M.bm('bridge_piers', 'Concrete')
    for i in range(0, T.N, 4):
        if T.bump[i] > 2.5 and T.cdist(T.s[i], T.sb) > 34:
            zt = T.h[i] - 1.7; zb = T.h[i] - T.bump[i] - .5
            for sg in (-1, 1):
                x, y, _ = T.P(i, sg * (w - 1.2)); box(pb, (x, y, (zt + zb) / 2), (2.4, 2.4, zt - zb), T.yaw[i], bevel=.08)

def ferris(M, base, yaw, R=28.):
    hub = Vector(base) + Vector((0, 0, R + 3)); ex = Vector((math.cos(yaw), math.sin(yaw), 0)); ey = Vector((-math.sin(yaw), math.cos(yaw), 0))
    st = M.bm('ferris_wheel', 'Steel'); n = 24
    pt = lambda a, r, off=0: hub + ex * (math.cos(a) * r) + Vector((0, 0, math.sin(a) * r)) + ey * off
    for off in (-1.1, 1.1):
        for k in range(n): beam(st, pt(2 * math.pi * k / n, R, off), pt(2 * math.pi * (k + 1) / n, R, off), .35)
        for k in range(0, n, 2): beam(st, hub + ey * off, pt(2 * math.pi * k / n, R, off), .15)
    for sg in (-1, 1):
        for ex_s in (-1, 1): beam(st, hub + ey * sg * 1.1, Vector(base) + ex * ex_s * 11 + ey * sg * 4, .5)
    for k in range(12):
        a = 2 * math.pi * k / 12; c = pt(a, R) - Vector((0, 0, 1.5))
        box(M.bm('ferris_gondolas', 'GarageTrim' if k % 2 else 'Banner'), c, (2.2, 2.2, 2.0), yaw, bevel=.1)

def monaco_extras(T, M, rng, cfg):
    hw = T.hw
    strip(T, M, 'quay', 'Concrete', [(-(hw + 30), -.3), (-(hw + 24), -.3)], T.harbor, smooth=False)
    strip(T, M, 'harbor_water', 'Water', [(-(hw + 320), -3.0), (-(hw + 30), -3.0)], T.harbor, tile=40.)
    hs = np.where(T.harbor)[0]
    for _ in range(18):
        i = int(rng.choice(hs)); lat = -(hw + rng.uniform(48, 160)); sc = rng.uniform(.8, 1.5); x, y, z = T.P(i, lat, -3.0 + 1.0); yaw = T.yaw[i]
        box(M.bm('yachts', 'YachtHull'), (x, y, z), (22 * sc, 5.5 * sc, 2.4 * sc), yaw, bevel=.35)
        box(M.bm('yachts', 'YachtHull'), (x - 1 * sc, y, z + 2 * sc), (11 * sc, 4.2 * sc, 2 * sc), yaw, bevel=.25)
        box(M.bm('yachts', 'Glass'), (x - 1 * sc, y, z + 2.2 * sc), (11.2 * sc, 4.3 * sc, .7 * sc), yaw)
        box(M.bm('yachts', 'YachtHull'), (x - 2 * sc, y, z + 3.6 * sc), (5 * sc, 3 * sc, 1.2 * sc), yaw, bevel=.2)
    cols = ('BuildingA', 'BuildingB', 'BuildingC'); n = 0; att = 0
    while n < 260 and att < 4000:
        att += 1; i = int(rng.integers(T.N)); side = 1 if rng.random() < .6 else -1; d = rng.uniform(T.bd + 8, T.bd + 130)
        if side < 0 and (T.harbor[i] or T.pit[i] or T.tunnel[i]): continue
        x, y, z = T.P(i, side * d, T.terr(side, d))
        if np.min(np.hypot(T.C[:, 0] - x, T.C[:, 1] - y)) < T.bd + 8: continue
        w, dp, hh = rng.uniform(12, 26), rng.uniform(10, 20), rng.uniform(12, 38); yaw = T.yaw[i]
        box(M.bm('buildings', cols[int(rng.integers(3))]), (x, y, z + hh / 2 - 2), (w, dp, hh + 4), yaw, bevel=.12)
        box(M.bm('buildings', 'Roof'), (x, y, z + hh + .3), (w + .6, dp + .6, .5), yaw, bevel=.08); n += 1
    scatter(T, M, rng, 'palm', 40, (T.bd + 6, T.bd + 60), ~T.harbor)

def yas_extras(T, M, rng, cfg):
    for i in range(0, T.N, 16):
        for side in (-1, 1):
            if side < 0 and T.pit[i]: continue
            if T.skip[i]: continue
            x, y, z = T.P(i, side * (T.bd + 9)); yaw = T.yaw[i]
            cone(M.bm('floodlights', 'Steel'), (x, y, z + 14), .45, .3, 28, 8)
            box(M.bm('floodlights', 'Housing'), (x, y, z + 28.4), (.8, 5, 2.2), yaw, bevel=.05)
            box(M.bm('floodlights', 'FloodLED'), (x - T.t[i][0] * .45, y - T.t[i][1] * .45, z + 28.4), (.12, 4.6, 1.9), yaw)
    s = .075 * T.L; yaw = T.yawf(s); half = T.bd + 12; hb = M.bm('hotel', 'Glass')
    box(hb, T.Pf(s, 0, 18.5), (26, 2 * half, 9), yaw, bevel=.2)
    for dz in (13.9, 23.1): box(M.bm('hotel_led', 'LEDGlow'), T.Pf(s, 0, dz), (26.4, 2 * half + .3, .35), yaw)
    for sg in (-1, 1):
        box(M.bm('hotel_pylons', 'Concrete'), T.Pf(s, sg * (half - 5), 8), (14, 10, 16), yaw, bevel=.2)
        box(M.bm('hotel_pylons', 'Housing'), T.Pf(s, sg * (half - 5), 19), (26, 10, 6), yaw, bevel=.2)
    scatter(T, M, rng, 'palm', 60, (T.bd + 10, T.bd + 90))

def suzuka_extras(T, M, rng, cfg):
    i = T.idx(.80); side = 1; d = T.bd + 260
    x, y, z = T.P(i, side * d, T.terr(side, d)); ferris(M, (x, y, z), T.yaw[i] + math.pi / 2)
    scatter(T, M, rng, 'pine', 380, (T.bd + 8, T.bd + 110)); scatter(T, M, rng, 'sakura', 320, (T.bd + 8, T.bd + 70))

# ----------------------------------------------------------------------------- circuits
def L(*pts): return list(pts)

CIRCUITS = [
 dict(id='monza_park', name='Autodromo Park (Monza)', laps=53, hw=15.0, kw=2.5, bd=25.5, real_len=5793, seed=11,
  pts=L((0,-300),(0,100),(0,800),(25,900),(-10,960),(20,1030),(90,1180),(230,1300),(430,1350),(560,1300),(620,1220),(670,1170),
        (640,1110),(720,1010),(790,960),(880,860),(900,760),(860,600),(820,420),(800,300),(850,220),(790,150),(800,-100),(800,-500),
        (780,-700),(700,-850),(520,-900),(330,-860),(180,-740),(60,-560)),
  elev=[(0,0),(.3,-1),(.6,1.5),(.8,.5)], bank_max=3.5, corner_R=260, slope=(0, 0), ground_w=90,
  kerb=['#d62828','#f5f5f5','#1a9a47','#f5f5f5'], pit_style='box',
  runoff=dict(apron=2.5, gravel=1, apron_mat='RunoffApron', gravel_mat='Gravel'),
  bar_straight='armco', bar_corner='tyre', fence_corners=True,
  stands=[(.975,1,70,9,'flat'),(.02,1,70,9,'flat'),(.2,1,60,7,'flat'),(.62,1,60,7,'flat')],
  over={'Concrete':'#9b9a92','Grass':'#4f7a35','SeatA':'#b3202a','SeatB':'#1c7a3d'},
  trees=[('deciduous',700,(34,90)),('pine',120,(40,100))], extras=None,
  env=dict(sun_elevation_deg=38, sun_azimuth_deg=220, sun_color='#ffe6bf', sun_intensity=3.2, sky_top='#6fa5d8', sky_horizon='#f2e3c6', fog_color='#d9d2c0', fog_density=.0006, mood='warm late-summer daylight')),
 dict(id='yas_twilight', name='Yas Dunes Circuit (Yas Marina)', laps=58, hw=15.5, kw=2.6, bd=26.0, real_len=5281, seed=22,
  pts=L((-600,0),(-100,0),(450,0),(650,60),(760,200),(700,330),(560,380),(500,500),(560,620),(520,760),(380,800),(300,700),
        (160,720),(60,830),(-120,880),(-320,820),(-420,660),(-380,520),(-520,460),(-700,380),(-780,220),(-720,80)),
  elev=[(0,0),(.3,1.5),(.6,-1),(.85,.5)], bank_max=3.0, corner_R=260, slope=(0, 0), ground_w=80,
  kerb=['#f5f5f5','#d62828'], kerb_glow=True, pit_style='box',
  runoff=dict(apron=7.3, gravel=0, apron_mat='RunoffBlue', gravel_mat='Sand'),
  bar_straight='tecpro', bar_corner='tecpro', fence_corners=True,
  stands=[(.975,1,80,10,'wave'),(.03,1,80,10,'wave'),(.35,1,60,8,'wave'),(.7,1,60,8,'wave')],
  over={'Grass':'#c9b27a','SeatA':'#2c3a4d','SeatB':'#e6e6e6','Concrete':'#b9b6ad'},
  trees=[], extras=yas_extras,
  env=dict(sun_elevation_deg=-3, sun_azimuth_deg=250, sun_color='#ff8a4a', sun_intensity=.6, sky_top='#0a1030', sky_horizon='#ff7a4d', fog_color='#2a1c3a', fog_density=.0009, mood='sunset-to-night twilight, floodlights on')),
 dict(id='monte_azur', name='Monte-Azur Harbor (Monaco)', laps=78, fia_km=260, hw=13.8, kw=2.2, bd=22.5, real_len=3337, seed=33,
  pts=L((0,-300),(0,100),(70,230),(190,290),(290,390),(380,530),(500,610),(640,630),(740,600),(790,520),(750,430),(640,400),
        (520,370),(420,330),(390,230),(390,100),(350,-80),(270,-210),(170,-290),(60,-340)),
  elev=[(0,0),(.08,2),(.15,14),(.22,30),(.28,42),(.36,38),(.45,30),(.52,12),(.6,6),(.7,3),(.85,0),(.95,0)],
  bank_max=1.0, corner_R=140, slope=(.25, .45), ground_w=110, tunnel=(.52, .60), harbor=(.80, .07),
  kerb=['#d62828','#f5f5f5'], pit_style='box',
  runoff=dict(apron=5.9, gravel=0, apron_mat='RunoffApron', gravel_mat='Gravel'),
  bar_straight='armco', bar_corner='armco', fence_corners=False,
  stands=[(.975,1,60,7,'slant'),(.03,1,50,6,'slant')],
  over={'Grass':'#5a7f46','SeatA':'#c8102e','SeatB':'#f2f2f2'},
  trees=[], extras=monaco_extras,
  env=dict(sun_elevation_deg=55, sun_azimuth_deg=190, sun_color='#fff2dc', sun_intensity=3.4, sky_top='#4aa3df', sky_horizon='#dfeaf5', fog_color='#cfe0ee', fog_density=.0004, mood='bright Mediterranean day')),
 dict(id='sakura_alps', name='Sakura Highlands (Suzuka)', laps=53, hw=14.8, kw=2.4, bd=25.0, real_len=5807, seed=44,
  pts=L((-340,-600),(-150,-550),(0,-400),(150,-250),(350,-130),(500,-250),(520,-450),(400,-600),(200,-620),(110,-510),
        (-150,-250),(-350,-130),(-520,-250),(-560,-430),(-470,-570)),
  elev=[(0,0),(.12,6),(.25,16),(.35,26),(.45,30),(.55,22),(.65,12),(.75,6),(.88,2),(.95,0)],
  bank_max=4.0, corner_R=260, slope=(.12, .12), ground_w=100, bridge=7.5,
  kerb=['#d62828','#f5f5f5'], pit_style='box',
  runoff=dict(apron=2.2, gravel=1, apron_mat='RunoffApron', gravel_mat='Gravel'),
  bar_straight='armco', bar_corner='tecpro', fence_corners=True,
  stands=[(.975,1,70,9,'slant'),(.02,1,70,9,'slant'),(.3,1,50,10,'open'),(.55,1,50,10,'open')],
  over={'Grass':'#4d8a3a','SeatA':'#c8102e','SeatB':'#2a5db0'},
  trees=[], extras=suzuka_extras,
  env=dict(sun_elevation_deg=45, sun_azimuth_deg=200, sun_color='#fff4e6', sun_intensity=3.0, sky_top='#8fc3ee', sky_horizon='#e9f2fb', fog_color='#dfeaf4', fog_density=.0005, mood='crisp spring daylight')),
 dict(id='silver_moor', name='Silvermoor GP (Silverstone)', laps=52, hw=16.0, kw=2.5, bd=26.5, real_len=5891, seed=55,
  pts=L((0,-400),(0,150),(60,260),(200,330),(400,350),(520,300),(570,200),(680,170),(900,220),(1150,360),(1300,320),(1350,180),
        (1260,80),(1330,-40),(1250,-170),(1130,-210),(1060,-300),(980,-250),(900,-340),(740,-430),(500,-470),(260,-540),(100,-540),(-20,-470)),
  elev=[(0,0),(.3,2),(.6,-1),(.85,1)], bank_max=3.0, corner_R=300, slope=(0, 0), ground_w=100,
  kerb=['#151515','#f5f5f5','#d62828','#f5f5f5'], pit_style='wing',
  runoff=dict(apron=2.4, gravel=1, apron_mat='RunoffApron', gravel_mat='Gravel'),
  bar_straight='tecpro', bar_corner='tyre', fence_corners=True,
  stands=[(.975,1,90,10,'flat'),(.03,1,90,10,'flat'),(.2,1,80,9,'flat'),(.45,1,80,9,'flat'),(.62,1,80,9,'flat')],
  over={'Grass':'#5a8a3c','SeatA':'#1f3a8a','SeatB':'#f2f2f2'},
  trees=[('deciduous',70,(60,140))], extras=None,
  env=dict(sun_elevation_deg=28, sun_azimuth_deg=200, sun_color='#dfe6ee', sun_intensity=1.3, sky_top='#a9b3bd', sky_horizon='#cfd5db', fog_color='#c4cbd2', fog_density=.0007, mood='overcast bright British sky')),
 dict(id='inter_hills', name='Inter-Hills Circuit (Interlagos)', laps=71, hw=15.0, kw=2.4, bd=25.5, real_len=4309, seed=66,
  pts=L((-200,-100),(-60,-20),(100,10),(300,20),(380,100),(360,190),(420,260),(330,350),(150,410),(-120,430),(-400,420),(-600,360),
        (-700,250),(-700,120),(-620,30),(-520,-10),(-470,-90),(-540,-170),(-650,-240),(-560,-300),(-380,-290),(-250,-210)),
  elev=[(0,0),(.03,-8),(.1,-22),(.2,-30),(.35,-20),(.5,-8),(.62,-18),(.72,-35),(.8,-38),(.9,-22),(.96,-6)],
  bank_max=4.5, corner_R=260, slope=(.16, .16), ground_w=140,
  kerb=['#ffd400','#0a8f3c','#f5f5f5'], pit_style='box',
  runoff=dict(apron=3.2, gravel=1, apron_mat='RunoffApron', gravel_mat='Gravel'),
  bar_straight='armco', bar_corner='tecpro', fence_corners=True,
  stands=[(.975,1,70,9,'slant'),(.02,1,70,9,'slant'),(.3,-1,70,10,'slant'),(.78,-1,70,10,'slant'),(.88,-1,60,10,'slant')],
  over={'Grass':'#3e8a3a','SeatA':'#009c3b','SeatB':'#ffdf00'},
  trees=[('deciduous',380,(34,110)),('palm',90,(34,90))], extras=None,
  env=dict(sun_elevation_deg=62, sun_azimuth_deg=180, sun_color='#fff0d0', sun_intensity=3.3, sky_top='#4f9be0', sky_horizon='#e8f0f6', fog_color='#cfdbe6', fog_density=.0005,
           mood='warm sunny, looming rain clouds optional', rain_clouds_optional=True, cloud_color='#4a5560')),
]

# ----------------------------------------------------------------------------- build / export
def export(path):
    kw = dict(filepath=path, export_format='GLB', export_yup=True, export_apply=True, export_extras=True,
              export_cameras=False, export_lights=False, use_selection=False)
    try: bpy.ops.export_scene.gltf(**kw)
    except TypeError:
        for k in ('export_lights', 'export_cameras'): kw.pop(k, None)
        bpy.ops.export_scene.gltf(**kw)
    tris = sum(len(p.vertices) - 2 for o in bpy.context.scene.objects if o.type == 'MESH' for p in o.data.polygons)
    print(f"  -> {os.path.basename(path):24s} {tris:9,d} tris  {os.path.getsize(path) / 1048576:7.2f} MB")
    return tris, os.path.getsize(path)

def build_circuit(cfg):
    print(f"\n[{cfg['id']}] {cfg['name']}")
    reset(); OVER.update(cfg['over'])
    T = Track(cfg); M = MeshSet(); rng = np.random.default_rng(cfg['seed']); T.fence_extra = np.zeros(T.N, bool)
    _mats['Asphalt'] = tex_mat('Asphalt', make_image('AsphaltTex', asphalt_image(T.hw, cfg['seed'])), .88)
    _mats['Kerb'] = tex_mat('Kerb', make_image('KerbTex', kerb_image(cfg['kerb'])), .6)
    for (p, side, length, tiers, style) in cfg['stands']:                       # stands first -> fence zones
        i = T.snap_straight(p)
        if side < 0 and T.pit[i]: side = 1
        grandstand(T, M, i, side, length, tiers, style, cfg)
    layer_track(T, M, cfg); layer_pit(T, M, cfg); layer_runoff(T, M, cfg); layer_barriers(T, M, cfg)
    layer_boards(T, M); tunnel(T, M); bridge(T, M)
    for kind, cnt, latr in cfg['trees']: scatter(T, M, rng, kind, cnt, latr)
    if cfg['extras']: cfg['extras'](T, M, rng, cfg)
    M.commit()
    meta = dict(id=cfg['id'], name=cfg['name'], maxLaps=cfg['laps'], halfWidth=cfg['hw'], kerbWidth=cfg['kw'], barrierDist=cfg['bd'],
                trackWorldScale=TRACK_WORLD_SCALE, lengthMeters=round(float(T.L), 1), pitStart=PIT_P0, pitEnd=PIT_P1,
                pitWall=f"-(hw+{PIT['wall'][0]}) to -(hw+{PIT['wall'][1]})", pitFastLane=f"-(hw+{PIT['fast']}) 60kmh",
                pitBoxes=f"-(hw+{PIT['box']})", pitGarages=f"-(hw+{PIT['garage']})", fia_km=cfg.get('fia_km', 305))
    empty('TRACK_META', (0, 0, 0), **meta)
    env = dict(cfg['env']);  empty('ENV', (0, 0, 0), **{k: (str(v) if isinstance(v, bool) else v) for k, v in env.items()})
    return export(os.path.join(OUT_DIR, cfg['id'] + '.glb'))

def build_props():
    print("\n[props]")
    # ---- pit_gantry (faces glTF +Z == Blender -Y)
    reset(); M = MeshSet()
    for sx in (-3, 3): box(M.bm('gantry', 'Steel'), (sx, 0, 2.4), (.25, .25, 4.8), 0, bevel=.02)
    box(M.bm('gantry', 'Steel'), (0, 0, 4.7), (6.5, .35, .35), 0, bevel=.03)
    box(M.bm('gantry', 'Housing'), (0, 0, 3.5), (5.4, .45, 1.0), 0, bevel=.03)
    for k in range(5): box(M.bm('gantry', 'StartLight'), ((k - 2) * .9, -.26, 3.55), (.38, .08, .38), 0)
    box(M.bm('gantry', 'GreenStrip'), (0, -.26, 2.85), (4.2, .06, .12), 0)
    box(M.bm('gantry', 'Banner'), (0, -.1, 4.3), (4.6, .08, .5), 0)
    for sx in (-3, 3): box(M.bm('gantry', 'Concrete'), (sx, 0, .06), (.7, .7, .12), 0, bevel=.02)
    M.commit(); export(os.path.join(OUT_DIR, 'pit_gantry.glb'))
    # ---- pit_wall_pod
    reset(); M = MeshSet()
    box(M.bm('pod', 'CarbonFiber'), (0, 0, .45), (2.2, 1.0, .9), 0, bevel=.03)
    box(M.bm('pod', 'GarageTrim'), (0, 0, .93), (2.22, 1.02, .06), 0)
    for sx in (-1.05, 1.05):
        for sy in (-.45, .45): box(M.bm('pod', 'Steel'), (sx, sy, 1.3), (.06, .06, .8), 0)
    box(M.bm('pod', 'Housing'), (0, 0, 1.75), (2.4, 1.2, .08), 0, bevel=.02)
    for sx in (-.5, .5): box(M.bm('pod', 'TelemetryScreen'), (sx, -.46, 1.25), (.7, .04, .45), 0)
    box(M.bm('pod', 'Banner'), (0, -.52, .5), (1.2, .03, .3), 0)
    M.commit(); export(os.path.join(OUT_DIR, 'pit_wall_pod.glb'))
    # ---- pit_equipment
    reset(); M = MeshSet()
    box(M.bm('eq', 'GarageFloor'), (0, 0, .02), (6.2, 3.0, .04), 0)
    box(M.bm('eq', 'GarageTrim'), (0, -1.45, .045), (6.2, .12, .02), 0)
    box(M.bm('eq', 'GarageWall'), (0, 1.4, 1.0), (6.0, .08, 2.0), 0, bevel=.01)
    box(M.bm('eq', 'GarageTrim'), (0, 1.4, 2.05), (6.0, .1, .15), 0)
    for x in (-2.5, -1.4):
        box(M.bm('eq', 'ToolChest'), (x, 0.3, .55), (1.0, .6, 1.1), 0, bevel=.03)
        for z in (.3, .6, .9): box(M.bm('eq', 'Steel'), (x, -.02, z), (.5, .03, .04), 0)
    box(M.bm('eq', 'TelemetryScreen'), (-2.5, .4, 1.3), (.5, .03, .3), 0)
    for x in (1.2, 1.9):
        for k in range(4): cone(M.bm('eq', 'TireRubber'), (x, 0.4, .15 + .3 * k), .33, .33, .3, 12)
    for sx in (-2.9, 2.9):
        for sy in (-1.2, 1.0): cone(M.bm('eq', 'SafetyBollard'), (sx, sy, .45), .12, .08, .9, 8)
    for sx in (.2, 1.0): box(M.bm('eq', 'Steel'), (sx, 0.3, .3), (.05, .05, .6), 0)
    box(M.bm('eq', 'CarbonFiber'), (.6, .3, .62), (1.6, .5, .04), 0)
    box(M.bm('eq', 'Steel'), (2.8, 1.2, 1.2), (.05, .05, 2.4), 0)
    box(M.bm('eq', 'GarageLight'), (2.8, 1.1, 2.45), (.5, .2, .1), 0)
    M.commit(); export(os.path.join(OUT_DIR, 'pit_equipment.glb'))

def main():
    ids = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    os.makedirs(OUT_DIR, exist_ok=True); rows = []
    if not ids or 'props' in ids: build_props()
    for c in CIRCUITS:
        if not ids or c['id'] in ids: rows.append((c['id'],) + build_circuit(c))
    print("\n=== summary ===")
    for n, t, sz in rows: print(f"{n:14s} {t:9,d} tris  {sz / 1048576:7.2f} MB")

main()
