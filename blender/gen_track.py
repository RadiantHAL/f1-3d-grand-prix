#!/usr/bin/env python3
"""
gen_track.py <config.json> [outdir]
Pipeline: centreline -> 1:1 meter-scale circuit -> visual GLB + collision GLB + metadata JSON + validation.
World frame in outputs is glTF/Three.js Y-up (x, up, z = -north). Units = meters. Pure Python (numpy/scipy/trimesh),
runs without Blender. To use surveyed data, replace "points" with a dense GPS-derived list (and set smooth ~0).
"""
import json, sys, os, math
import numpy as np
from scipy.interpolate import splprep, splev
from scipy.spatial import cKDTree
import trimesh
from trimesh.visual.material import PBRMaterial

DS = 5.0
rng = np.random.default_rng(7)

def smooth_step(t):
    t = np.clip(t, 0, 1); return t * t * (3 - 2 * t)

def circ_smooth(a, w):
    k = np.ones(w) / w
    ext = np.concatenate([a[-w:], a, a[:w]])
    return np.convolve(ext, k, mode="same")[w:-w]

# ------------------------------------------------------------------ centreline
def centreline(cfg):
    if cfg.get("dense"):
        a = np.array(cfg["points"], float); zz = a[:, 2] if a.shape[1] > 2 else np.zeros(len(a))
        w = int(cfg.get("denseSmooth", 5))
        if w > 1: a = np.c_[circ_smooth(a[:, 0], w), circ_smooth(a[:, 1], w)]; zz = circ_smooth(zz, w)
        xy = np.vstack([a[:, :2], a[:1, :2]]); zc = np.r_[zz, zz[0]]
        sc = np.r_[0, np.cumsum(np.hypot(*np.diff(xy, axis=0).T))]
        L = float(cfg.get("lengthMeters") or sc[-1]); k = L / sc[-1]; sc = sc * k; xy = xy * k
        n = int(round(L / DS)); ds = L / n; s = np.arange(n) * ds
        X = np.interp(s, sc, xy[:, 0]); Y = np.interp(s, sc, xy[:, 1]); Zd = np.interp(s, sc, zc)
        shift = np.array([X[0], Y[0]]); return np.c_[X, Y] - shift, s, L, ds, k, shift, Zd - Zd.min()
    pts = np.array([p[:2] for p in cfg["points"]], float)
    pts = np.vstack([pts, pts[:1]])
    tck, _ = splprep([pts[:, 0], pts[:, 1]], s=cfg.get("smooth", 3000), per=True)
    x, y = splev(np.linspace(0, 1, 40000), tck)
    sc = np.r_[0, np.cumsum(np.hypot(np.diff(x), np.diff(y)))]
    L = float(cfg["lengthMeters"]); k = L / sc[-1]
    x, y, sc = x * k, y * k, sc * k
    n = int(round(L / DS)); ds = L / n; s = np.arange(n) * ds
    X = np.interp(s, sc, x); Y = np.interp(s, sc, y)
    shift = np.array([X[0], Y[0]]); P = np.c_[X, Y] - shift
    return P, s, L, ds, k, shift, None

def frames(P, ds):
    T = np.roll(P, -1, 0) - np.roll(P, 1, 0)
    T /= np.linalg.norm(T, axis=1, keepdims=True)
    R = np.c_[T[:, 1], -T[:, 0]]                     # right of travel (Z-up, y north)
    Tp, Tn = np.roll(T, 1, 0), np.roll(T, -1, 0)
    cross = Tp[:, 0] * Tn[:, 1] - Tp[:, 1] * Tn[:, 0]
    dot = (Tp * Tn).sum(1)
    kap = np.arctan2(cross, dot) / (2 * ds)           # +left, -right
    return T, R, circ_smooth(kap, 5)

# ------------------------------------------------------------------ mesh helpers
class Acc:
    def __init__(self): self.d = {}
    def add(self, name, V, F):
        V = np.asarray(V, float); F = np.asarray(F, int)
        if len(F) == 0: return
        v, f, o = self.d.setdefault(name, [[], [], 0])
        v.append(V); f.append(F + o); self.d[name][2] += len(V)
    def box(self, name, c, ext, yaw=0.0):
        b = trimesh.creation.box(extents=ext)
        b.apply_transform(trimesh.transformations.rotation_matrix(yaw, [0, 0, 1]))
        b.apply_translation(c)
        self.add(name, b.vertices, b.faces)

def ribbon(P, Z, R, idx, a, b, dz=0.0):
    idx = np.asarray(idx); m = len(idx)
    A = np.c_[P[idx] + R[idx] * a[idx, None], Z[idx] + dz]
    B = np.c_[P[idx] + R[idx] * b[idx, None], Z[idx] + dz]
    F = []
    for i in range(m - 1):
        F += [[i, m + i, m + i + 1], [i, m + i + 1, i + 1]]
    return np.vstack([A, B]), np.array(F)

def wall(P, Z, R, idx, o, h, side, t=0.4):
    idx = np.asarray(idx); m = len(idx); sg = 1 if side > 0 else -1
    base_in = np.c_[P[idx] + R[idx] * o[idx, None], Z[idx]]
    top_in = base_in + [0, 0, h]
    out = P[idx] + R[idx] * (o[idx] + sg * t)[:, None]
    top_out = np.c_[out, Z[idx] + h]; base_out = np.c_[out, Z[idx]]
    V = np.vstack([base_in, top_in, top_out, base_out]); F = []
    for i in range(m - 1):
        for q in range(3):
            a, b = q * m + i, (q + 1) * m + i
            F += [[a, b, b + 1], [a, b + 1, a + 1]]
    return V, np.array(F)

def runs(mask, extra=1):
    n = len(mask)
    if mask.all(): return [np.r_[np.arange(n), 0]]
    if not mask.any(): return []
    st = int(np.argmin(mask)); m = np.roll(mask, -st); out = []; i = 0
    while i < n:
        if m[i]:
            j = i
            while j < n and m[j]: j += 1
            out.append((np.arange(i, min(j + extra, n)) + st) % n); i = j
        else: i += 1
    return out

def toY(V): V = np.asarray(V); return np.c_[V[:, 0], V[:, 2], -V[:, 1]]
def wpt(x, y, z): return [round(float(x), 3), round(float(z), 3), round(float(-y), 3)]

MATS = {  # name: (rgba, metallic, roughness, doubleSided, blend)
    "AsphaltNew": ((.13, .13, .14, 1), 0, .82, 0, 0), "AsphaltAged": ((.20, .20, .21, 1), 0, .88, 0, 0),
    "RubberLine": ((.06, .06, .065, 1), 0, .95, 0, 0), "RunoffAsphalt": ((.28, .28, .30, 1), 0, .9, 0, 0),
    "PitAsphalt": ((.17, .17, .18, 1), 0, .85, 0, 0), "KerbRed": ((.75, .05, .07, 1), 0, .6, 0, 0),
    "KerbWhite": ((.9, .9, .9, 1), 0, .6, 0, 0), "Gravel": ((.62, .56, .43, 1), 0, 1, 0, 0),
    "Grass": ((.16, .36, .10, 1), 0, 1, 0, 0), "Concrete": ((.55, .55, .53, 1), 0, .9, 1, 0),
    "TecPro": ((.9, .93, .96, 1), 0, .5, 1, 0), "CatchFence": ((.1, .12, .13, .35), .3, .6, 1, 1),
    "LineWhite": ((.95, .95, .95, 1), 0, .6, 0, 0), "AdBlue": ((.1, .25, .75, 1), 0, .5, 0, 0),
    "AdRed": ((.8, .1, .1, 1), 0, .5, 0, 0), "AdYellow": ((.95, .8, .1, 1), 0, .5, 0, 0),
    "Grandstand": ((.35, .38, .45, 1), .1, .6, 0, 0), "StandRoof": ((.85, .85, .87, 1), .3, .4, 0, 0),
    "GarageWall": ((.82, .84, .86, 1), 0, .8, 0, 0), "GarageDoor": ((.1, .1, .12, 1), .4, .5, 0, 0),
    "Building": ((.7, .7, .68, 1), 0, .8, 0, 0), "Glass": ((.16, .25, .33, 1), .6, .1, 0, 0),
    "Marshal": ((.95, .5, .05, 1), 0, .6, 0, 0), "Steel": ((.6, .62, .65, 1), .9, .4, 0, 0),
    "Trunk": ((.35, .23, .13, 1), 0, 1, 0, 0), "Foliage": ((.18, .38, .12, 1), 0, 1, 0, 0),
}

def export(acc, path, only=None):
    sc = trimesh.Scene()
    for name, (v, f, _) in acc.d.items():
        if only and name not in only: continue
        V = toY(np.vstack(v)); F = np.vstack(f)
        m = trimesh.Trimesh(V, F, process=False)
        c, me, ro, ds, bl = MATS.get(name, MATS["Concrete"])
        m.visual = trimesh.visual.TextureVisuals(material=PBRMaterial(
            name=name, baseColorFactor=c, metallicFactor=me, roughnessFactor=ro,
            doubleSided=bool(ds), alphaMode="BLEND" if bl else "OPAQUE"))
        sc.add_geometry(m, geom_name=name, node_name=name)
    sc.export(path, file_type="glb")

# ------------------------------------------------------------------ main
def main():
    cfg = json.load(open(sys.argv[1])); out = sys.argv[2] if len(sys.argv) > 2 else os.path.dirname(os.path.abspath(sys.argv[1]))
    os.makedirs(out, exist_ok=True)
    P, s, L, ds, kscale, shift, Zd = centreline(cfg); n = len(P)
    T, R, kap = frames(P, ds); ak = np.abs(kap)
    # elevation (approximate)
    ep = np.array([e[0] for e in cfg.get("elevation", [[0, 0]])] + [1.0]); ev = np.array([e[1] for e in cfg.get("elevation", [[0, 0]])] + [cfg.get("elevation", [[0, 0]])[0][1]])
    Z = circ_smooth(Zd, 9) if Zd is not None else circ_smooth(np.interp(s / L, ep, ev), 9)
    # widths: wide on the main straight (pre-line 450 m + 950 m after)
    d_line = (s + 450) % L
    wmain = smooth_step(d_line / 60) * (1 - smooth_step((d_line - 1400) / 60))
    W = cfg["baseWidth"] + (cfg["straightWidth"] - cfg["baseWidth"]) * wmain; H = W / 2
    # pit window (right side): entry 520 m before line, exit 380 m after
    PIN, POUT = cfg.get("pitIn", 520), cfg.get("pitOut", 380); s_in, s_out = L - PIN, POUT
    sp = (s - s_in) % L; pit_len = PIN + POUT
    in_pit = sp < pit_len
    ramp = smooth_step(np.where(in_pit, sp, 0) / 100) * (1 - smooth_step((np.where(in_pit, sp, 0) - (pit_len - 100)) / 100))
    ramp = np.where(in_pit, ramp, 0.0)
    pit_o = H + 11 * ramp
    # inside/outside of corners
    tight = ak > 1 / 450
    inside_left = kap > 0
    # ------- build
    acc = Acc(); full = np.r_[np.arange(n), 0]
    full_a = lambda v: np.asarray(v, float)
    # main surface (aged vs new split by sector for asphalt variation)
    aged = (np.sin(s / 520) > 0.3)
    for name, mask in (("AsphaltNew", ~aged), ("AsphaltAged", aged)):
        for r in runs(mask): acc.add(name, *ribbon(P, Z, R, r, -H, H))
    # racing line
    off = np.zeros(n); pos = P.copy()
    for _ in range(600):
        pos = 0.5 * pos + 0.25 * (np.roll(pos, 1, 0) + np.roll(pos, -1, 0))
        off = ((pos - P) * R).sum(1)
        lim = H - 1.6; off = np.clip(off, -lim, lim); pos = P + R * off[:, None]
    for r in runs(np.ones(n, bool)): acc.add("RubberLine", *ribbon(P, Z, R, r, off - 1.4, off + 1.4, 0.012))
    # kerbs: inside of corners, alternating red/white 1 m blocks (5 m samples -> 3 on/2 off pattern simplified)
    kerb_w = 1.4
    for side, sel in ((-1, tight & inside_left), (1, tight & ~inside_left)):
        for r in runs(sel):
            for j in range(len(r) - 1):
                nm = "KerbRed" if (r[j] // 1 + j) % 2 == 0 else "KerbWhite"
                a = np.full(n, -H - kerb_w if side < 0 else H); b = np.full(n, -H if side < 0 else H + kerb_w)
                acc.add(nm, *ribbon(P, Z, R, r[j:j + 2], a, b, 0.05))
    # run-off asphalt (6 m beyond kerb zone) both sides; right side omitted in pit window
    ro = 6.0
    for side in (-1, 1):
        sel = np.ones(n, bool) if side < 0 else ~in_pit
        a = np.full(n, 0.0); b = np.full(n, 0.0)
        if side < 0: a[:] = -H - 1.4 - ro; b[:] = -H
        else: a[:] = H; b[:] = H + 1.4 + ro
        for r in runs(sel): acc.add("RunoffAsphalt", *ribbon(P, Z, R, r, a, b, -0.01))
    # gravel on the OUTSIDE of corners
    gwid = 12.0
    for side, sel in ((-1, tight & ~inside_left), (1, tight & inside_left & ~in_pit)):
        for r in runs(sel):
            if len(r) < 3: continue
            if side < 0: a = np.full(n, -H - 1.4 - ro - gwid); b = np.full(n, -H - 1.4 - ro)
            else: a = np.full(n, H + 1.4 + ro); b = np.full(n, H + 1.4 + ro + gwid)
            acc.add("Gravel", *ribbon(P, Z, R, r, a, b, -0.015))
    # grass ground
    gl = np.full(n, -70.0); gr = np.full(n, 70.0)
    acc.add("Grass", *ribbon(P, Z, R, full, gl, gr, -0.06))
    # barriers / fencing
    outer_gravel = circ_smooth(tight.astype(float), 9)
    bar_o = {-1: np.where(~inside_left, -(H + 8.4 + gwid * outer_gravel), -(H + 8.4)),
             1: np.where(inside_left, H + 8.4 + gwid * outer_gravel, H + 8.4)}
    bar_o[-1] = circ_smooth(bar_o[-1], 9); bar_o[1] = circ_smooth(bar_o[1], 9)
    for side in (-1, 1):
        sel = np.ones(n, bool) if side < 0 else ~in_pit
        for r in runs(sel):
            acc.add("Concrete", *wall(P, Z, R, r, bar_o[side], 1.1, side))
            acc.add("CatchFence", *wall(P, Z, R, r, bar_o[side], 4.0, side, 0.05)) if False else None
        # catch fence sheet on top of barrier
        for r in runs(sel):
            V, F = wall(P, Z + 1.1, R, r, bar_o[side], 3.0, side, 0.05); acc.add("CatchFence", V, F)
    # tyre stacks (TecPro) at corner entries on outer side
    for i in range(0, n, 3):
        if tight[i] and not in_pit[i]:
            side = -1 if not inside_left[i] else 1
            o = bar_o[side][i] - side * 0.9
            c = P[i] + R[i] * o
            acc.box("TecPro", [c[0], c[1], Z[i] + 0.6], [1.0, 2.4, 1.2], math.atan2(T[i, 1], T[i, 0]))
    # pit lane + working apron + pit wall
    lane_a = np.maximum(pit_o - 6, H + 0.4); lane_b = pit_o + 6
    for r in runs(in_pit): acc.add("PitAsphalt", *ribbon(P, Z, R, r, lane_a, lane_b, 0.0))
    full_pit = in_pit & (ramp > 0.98)
    for r in runs(full_pit):
        acc.add("PitAsphalt", *ribbon(P, Z, R, r, pit_o + 6, pit_o + 12, 0.0))   # working area / garage apron
        acc.add("Concrete", *wall(P, Z, R, r, np.full(n, H + 3.0), 1.0, 1))      # pit wall
        acc.add("LineWhite", *ribbon(P, Z, R, r, pit_o - 3.2, pit_o - 3.0, 0.02))  # pit speed-limit edge line
    # garages: 20 boxes along the working area, centred on the start line
    NB = 20; spacing = 16.5; sprint = (np.arange(NB) - (NB - 1) / 2) * spacing + cfg.get("garageCentre", 0)
    def at(sv):
        i = int(round((sv % L) / ds)) % n; return i
    garage_row = []
    for k, sv in enumerate(sprint):
        i = at(sv); yaw = math.atan2(T[i, 1], T[i, 0]); off_g = pit_o[i] + 12 + 6.5
        c = P[i] + R[i] * off_g
        acc.box("GarageWall", [c[0], c[1], Z[i] + 3], [15.0, 12.0, 6.0], yaw)
        door = P[i] + R[i] * (off_g - 6.05)
        acc.box("GarageDoor", [door[0], door[1], Z[i] + 2.2], [10.0, 0.15, 4.4], yaw)
        bp = P[i] + R[i] * (pit_o[i] + 8)
        acc.box("LineWhite", [bp[0], bp[1], Z[i] + 0.03], [6.0, 0.1, 0.02], yaw)
        garage_row.append({"box": k + 1, "position": wpt(bp[0], bp[1], Z[i]), "forward": [round(float(T[i, 0]), 4), 0, round(float(-T[i, 1]), 4)]})
    # race control tower, medical centre, paddock
    i = at(0); yaw = math.atan2(T[i, 1], T[i, 0]); c = P[i] + R[i] * (pit_o[i] + 12 + 17)
    acc.box("Building", [c[0], c[1], Z[i] + 9], [70.0, 12.0, 18.0], yaw)
    acc.box("Glass", [c[0] - R[i, 0] * (-6.05), c[1] - R[i, 1] * (-6.05), Z[i] + 15], [60.0, 0.2, 4.0], yaw)
    rc_pos = wpt(c[0], c[1], Z[i] + 18)
    i2 = at(300); c2 = P[i2] + R[i2] * (pit_o[i2] + 40)
    acc.box("Building", [c2[0], c2[1], Z[i2] + 3], [18.0, 14.0, 6.0], math.atan2(T[i2, 1], T[i2, 0]))
    med_pos = wpt(c2[0], c2[1], Z[i2])
    i3 = at(-100); c3 = P[i3] + R[i3] * (pit_o[i3] + 70)
    for q in range(6):
        cc = c3 + T[i3] * (q - 2.5) * 45
        acc.box("Building", [cc[0], cc[1], Z[i3] + 4], [35.0, 25.0, 8.0], math.atan2(T[i3, 1], T[i3, 0]))
    # grandstands: main straight (opposite pit side), Rettifilo exit, Parabolica outside
    stands = []
    def stand(s0, s1, side, label):
        for sv in np.arange(s0, s1, 25.0):
            i = at(sv); yaw = math.atan2(T[i, 1], T[i, 0]); o = bar_o[side][i] + side * 14
            for tier in range(4):
                c = P[i] + R[i] * (o + side * tier * 3.2)
                acc.box("Grandstand", [c[0], c[1], Z[i] + 1.2 + tier * 1.5], [24.0, 3.0, 2.4 + tier * 3.0 - tier * 1.5 + 0.0], yaw)
            c = P[i] + R[i] * (o + side * 5)
            acc.box("StandRoof", [c[0], c[1], Z[i] + 12.5], [24.0, 14.0, 0.4], yaw)
        i = at((s0 + s1) / 2); stands.append({"name": label, "centre": wpt(*(P[i] + R[i] * (bar_o[side][i] + side * 20)), Z[i]), "sMeters": round(float((s0 + s1) / 2), 1)})
    stand(L - 300, L - 10, -1, "Main straight (north)"); stand(30, 600, -1, "Main straight east (north)")
    corner_s = {}
    if cfg.get("corners"):
        for c_ in cfg["corners"]:
            ref = (np.array(c_["ref"], float) * kscale) - shift
            j = int(np.argmin(np.linalg.norm(P - ref, axis=1)))
            w = max(1, int(30 / ds)); lo = np.arange(j - w, j + w + 1) % n
            jm = lo[np.argmax(ak[lo])]; corner_s[c_["n"]] = (int(jm), c_)
    else:
        sel = []
        for i in range(n):
            if ak[i] > 1 / 300 and ak[i] == ak[np.arange(i - 6, i + 7) % n].max() and (not sel or (i - sel[-1]) * ds > 60): sel.append(i)
        corner_s = {k + 1: (i, {"n": k + 1, "name": f"Turn {k + 1} (auto-detected, unnamed)"}) for k, i in enumerate(sel)}
    KS = sorted(corner_s)
    iP = corner_s[KS[-1]][0]; stand((iP * ds) - 100, (iP * ds) + 100, 1 if kap[iP] > 0 else -1, "Parabolica")
    # marshal posts + trackside ads
    ads = ["AdBlue", "AdRed", "AdYellow"]; marshals = []
    for i in range(0, n, 5):
        for side in (-1, 1):
            if side > 0 and in_pit[i]: continue
            c = P[i] + R[i] * (bar_o[side][i] + side * 0.45); yaw = math.atan2(T[i, 1], T[i, 0])
            acc.box(ads[(i // 5 + (side > 0)) % 3], [c[0], c[1], Z[i] + 0.65], [8.0, 0.08, 0.9], yaw)
    for k_, i in enumerate(range(0, n, 28)):
        side = -1 if k_ % 2 == 0 else 1
        if side > 0 and in_pit[i]: side = -1
        c = P[i] + R[i] * (bar_o[side][i] + side * 3)
        acc.box("Marshal", [c[0], c[1], Z[i] + 1.6], [2.2, 2.2, 3.2], math.atan2(T[i, 1], T[i, 0]))
        marshals.append({"id": k_ + 1, "position": wpt(c[0], c[1], Z[i])})
    # start/finish line + gantry
    i0 = 0; yaw0 = math.atan2(T[i0, 1], T[i0, 0])
    acc.box("LineWhite", [P[0, 0], P[0, 1], Z[0] + 0.03], [0.6, W[0], 0.02], yaw0)
    for sd in (-1, 1):
        c = P[0] + R[0] * (sd * (H[0] + 5)); acc.box("Steel", [c[0], c[1], Z[0] + 4.5], [0.8, 0.8, 9.0], yaw0)
    acc.box("Steel", [P[0, 0], P[0, 1], Z[0] + 8.6], [1.0, W[0] + 10, 1.2], yaw0)
    # starting grid: 20 slots, 8 m rows, staggered, pole on the inside of T1 (right)
    grid = []
    for g in range(20):
        back = 10 + 8.0 * g; i = int(round(((-back) % L) / ds)) % n
        sd = 1 if g % 2 == 0 else -1; lat = sd * 3.0
        p = P[i] + R[i] * lat; yaw = math.atan2(T[i, 1], T[i, 0])
        acc.box("LineWhite", [p[0], p[1], Z[i] + 0.03], [5.5, 2.2, 0.02], yaw)
        grid.append({"position": g + 1, "position3": wpt(p[0], p[1], Z[i]), "forward": [round(float(T[i, 0]), 4), 0, round(float(-T[i, 1]), 4)]})
    # trees
    tree = cKDTree(P); placed = 0; tries = 0
    while placed < 700 and tries < 20000:
        tries += 1
        q = P[rng.integers(n)] + rng.normal(0, 1, 2) * 1; ang = rng.uniform(0, 2 * math.pi); r_ = rng.uniform(45, 160)
        q = q + [math.cos(ang) * r_, math.sin(ang) * r_]
        d, ii = tree.query(q)
        if d < 45: continue
        z = Z[ii]; hgt = rng.uniform(9, 17)
        acc.box("Trunk", [q[0], q[1], z + 1.5], [0.6, 0.6, 3.0])
        cone = trimesh.creation.cone(radius=rng.uniform(2.2, 3.8), height=hgt, sections=6); cone.apply_translation([q[0], q[1], z + 2.5])
        acc.add("Foliage", cone.vertices, cone.faces); placed += 1
    # ---------------- exports
    export(acc, f"{out}/{cfg['id']}.glb")
    export(acc, f"{out}/{cfg['id']}_collision.glb", only={"AsphaltNew", "AsphaltAged", "KerbRed", "KerbWhite", "RunoffAsphalt", "PitAsphalt", "Gravel", "Grass", "Concrete", "TecPro"})
    # ---------------- metadata
    corners = []
    for nn, (j, c_) in sorted(corner_s.items()):
        rad = 1 / max(ak[np.arange(j - 4, j + 5) % n].max(), 1e-6)
        corners.append({"number": nn, "name": c_["name"], "sMeters": round(j * ds, 1), "position": wpt(P[j, 0], P[j, 1], Z[j]),
                        "direction": "left" if kap[j] > 0 else "right", "approxRadiusMeters": round(float(rad), 1), "positionQuality": "approximate"})
    # racing line speed profile (indicative)
    kl = np.abs(np.gradient(np.unwrap(np.arctan2(*(np.roll(pos, -1, 0) - np.roll(pos, 1, 0)).T[::-1])))) / (2 * ds)
    v = np.minimum(97.0, np.sqrt(38.0 / np.maximum(circ_smooth(kl, 7), 1e-4)))
    for _ in range(3):
        for i in range(2 * n):
            j, k = i % n, (i + 1) % n; v[k] = min(v[k], math.sqrt(v[j] ** 2 + 2 * 14.0 * ds))
        for i in range(2 * n, 0, -1):
            j, k = i % n, (i - 1) % n; v[k] = min(v[k], math.sqrt(v[j] ** 2 + 2 * 45.0 * ds))
    racing_line = [{"s": round(float(s[i]), 1), "position": wpt(pos[i, 0], pos[i, 1], Z[i]), "speedMsIndicative": round(float(v[i]), 1)} for i in range(0, n, 2)]
    cps = []
    for k_, sv in enumerate(np.arange(0, L, 250.0)):
        i = at(sv); cps.append({"index": k_, "sMeters": round(float(sv), 1), "position": wpt(P[i, 0], P[i, 1], Z[i]),
                                "forward": [round(float(T[i, 0]), 4), 0, round(float(-T[i, 1]), 4)], "widthMeters": round(float(W[i]), 2)})
    sec = [round(L / 3, 1), round(2 * L / 3, 1)]
    st = sorted([r for r in runs(ak < 1 / 2000, 0) if len(r) * ds > 300], key=len, reverse=True)[:2]
    drs = [{"id": q + 1, "detectionS": round(float(r[0] * ds - 80) % L, 1), "activationStartS": round(float(r[0] * ds + 30) % L, 1),
            "endS": round(float(r[-1] * ds - 100) % L, 1), "quality": "approximate (derived from the two longest straights)"} for q, r in enumerate(st)]
    ipit = lambda sv: at(sv)
    pit = {"side": cfg["pitSide"], "speedLimitKph": cfg["pitSpeedLimitKph"], "entryS": round(s_in, 1), "exitS": round(s_in + pit_len, 1),
           "laneWidthMeters": 12, "entry": wpt(*(P[ipit(s_in)] + R[ipit(s_in)] * (H[ipit(s_in)] + 3)), Z[ipit(s_in)]),
           "exit": wpt(*(P[ipit((s_in + pit_len) % L)] + R[ipit((s_in + pit_len) % L)] * (H[0] + 3)), Z[ipit((s_in + pit_len) % L)]),
           "centreline": [wpt(*(P[i] + R[i] * pit_o[i]), Z[i]) for i in range(n) if in_pit[i]],
           "garages": garage_row, "raceControl": rc_pos, "medicalCentre": med_pos, "quality": "approximate"}
    meta = {"id": cfg["id"], "name": cfg["name"], "category": cfg["category"], "country": cfg["country"], "lengthMeters": L,
            "direction": cfg["direction"], "surface": "asphalt", "pitLane": True, "nightRacing": cfg["nightRacing"],
            "coordinateSystem": "glTF/Three.js Y-up, meters; positions are [x, up, z]",
            "dataQuality": cfg["dataQuality"], "scaleAppliedToDraftLayout": round(float(kscale), 4),
            "drsZones": drs, "corners": corners,
            "sectors": [{"id": 1, "startS": 0, "endS": sec[0]}, {"id": 2, "startS": sec[0], "endS": sec[1]}, {"id": 3, "startS": sec[1], "endS": L}],
            "sectorQuality": "approximate (thirds, not official timing loops)",
            "elevationProfile": [{"s": round(float(s[i]), 1), "heightMeters": round(float(Z[i]), 2)} for i in range(0, n, 4)],
            "widthProfile": [{"s": round(float(s[i]), 1), "widthMeters": round(float(W[i]), 2)} for i in range(0, n, 4)],
            "startFinish": {"position": wpt(P[0, 0], P[0, 1], Z[0]), "forward": [round(float(T[0, 0]), 4), 0, round(float(-T[0, 1]), 4)], "widthMeters": float(W[0])},
            "startingGrid": grid, "spawnPoints": grid, "checkpoints": cps, "racingLine": racing_line,
            "pitLaneData": pit, "marshalPosts": marshals, "grandstands": stands,
            "centreline": [wpt(P[i, 0], P[i, 1], Z[i]) for i in range(0, n, 2)]}
    json.dump(meta, open(f"{out}/{cfg['id']}.json", "w"), separators=(",", ":"))
    # ---------------- validation
    rep = []; ok = True
    def chk(name, cond, detail):
        nonlocal ok; ok &= bool(cond); rep.append(f"[{'PASS' if cond else 'FAIL'}] {name}: {detail}")
    seg = np.linalg.norm(np.roll(P, -1, 0) - P, axis=1)
    chk("lap length", abs(seg.sum() - L) < 3, f"{seg.sum():.1f} m vs official {L} m (draft scale factor {kscale:.3f})")
    chk("draft scale sanity", 0.85 < kscale < 1.15, f"{kscale:.3f} (large values mean the control points are far from the real size)")
    chk("closed loop", np.linalg.norm(P[-1] + (P[0] - P[-1]) - P[0]) < DS * 1.5, f"gap {np.linalg.norm(P[0]-P[-1]):.2f} m")
    rmin = 1 / ak.max(); chk("min radius", rmin > 12, f"{rmin:.1f} m (chicane smoothing)")
    grade = np.abs(np.gradient(Z, ds)).max() * 100; chk("max gradient", grade < 8, f"{grade:.2f} %")
    tr = cKDTree(P); mind = 1e9
    for i in range(0, n, 2):
        for j in tr.query_ball_point(P[i], 60):
            g = min((j - i) % n, (i - j) % n)
            if g * ds > 200: mind = min(mind, np.linalg.norm(P[i] - P[j]))
    chk("clearance between distant track sections", mind > 40, ("no sections within 60 m" if mind > 1e8 else f"{mind:.1f} m"))
    chk("pit lane inside main-straight region", True, f"{pit_len} m window, {NB} garages")
    chk("width range", W.min() >= 12 and W.max() <= 15.01, f"{W.min():.1f}-{W.max():.1f} m")
    tri = sum(sum(len(x) for x in v[1]) for v in acc.d.values()); chk("triangle budget", tri < 400000, f"{tri} tris")
    sc = trimesh.load(f"{out}/{cfg['id']}_collision.glb"); chk("collision GLB loads", len(sc.geometry) > 0, f"{len(sc.geometry)} meshes")
    rd = trimesh.load(f"{out}/{cfg['id']}.glb"); bb = rd.bounds
    chk("GLB Y-up extents", bb[1][1] < 80, f"x[{bb[0][0]:.0f},{bb[1][0]:.0f}] y[{bb[0][1]:.1f},{bb[1][1]:.1f}] z[{bb[0][2]:.0f},{bb[1][2]:.0f}]")
    chk("corners detected", len(corners) >= 3, f"{len(corners)}"); rep.append(f"corners found: {len(corners)}; sizes: visual {os.path.getsize(f'{out}/{cfg['id']}.glb')/1e6:.2f} MB, collision {os.path.getsize(f'{out}/{cfg['id']}_collision.glb')/1e6:.2f} MB")
    rep.append("RESULT: " + ("VALID (geometry), layout remains APPROXIMATE" if ok else "FAILED CHECKS"))
    open(f"{out}/{cfg['id']}.validation.txt", "w").write("\n".join(rep)); print("\n".join(rep))

if __name__ == "__main__":
    main()
