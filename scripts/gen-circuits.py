#!/usr/bin/env python3
"""Generate src/game/circuitData.ts from real circuit centre lines.

Source: scripts/data/f1-circuits.geojson (MIT, Tomislav Bacinger).
Coordinates come out in TrackSpec units (metres / 1.9), starting at the start
line and running in race direction. Landmarks are source point indices.
"""
import json
import math
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
WORLD_SCALE = 1.9
SPACING_M = 10.0

# start: source index of the start line (fractional allowed), then moved shift_m
# elevation: (source index, metres above the start line), approximate real relief
# drs: (from index, to index)
# min_radius: tightest corner kept, so the road ribbon cannot fold over itself
CIRCUITS = {
    "monaco": dict(id="mc-1929", start=119, shift_m=-80, min_radius=10.5, drs=[(114, 128)],
        elevation=[(130, 1), (140, 13), (150, 25), (158, 29), (10, 25), (20, 18), (30, 10), (40, 3),
                   (60, 1), (90, 0)]),
    "monza": dict(id="it-1922", start=0, min_radius=14, drs=[(115, 6), (66, 77)],
        elevation=[(10, 0), (28, 3), (49, 6), (63, 8), (77, 3), (91, 0), (105, -1)]),
    "silverstone": dict(id="gb-1948", start=68, shift_m=260, min_radius=16, drs=[(104, 112), (32, 40)],
        elevation=[(80, 0), (96, -3), (112, -4), (128, 1), (8, 5), (24, 4), (40, -5), (56, -2)]),
    "spa": dict(id="be-1925", start=-1.5, shift_m=220, min_radius=13, drs=[(20, 33)],
        elevation=[(4, 2), (12, -22), (16, -20), (27, 18), (31, 30), (38, 42), (54, 16), (72, -6),
                   (90, -30), (108, -52), (126, -34), (144, -3)]),
    "suzuka": dict(id="jp-1962", start=0, min_radius=14, drs=[(168, 8)],
        elevation=[(10, -10), (25, -6), (40, 4), (60, 12), (70, 10), (80, 6), (100, 16), (120, 28),
                   (130, 22), (141, 12), (150, 8), (165, 3)],
        # The back straight flies over the run from Degner to the hairpin
        flyover=dict(under=0.399, over=0.807, low=3, high=13)),
    "interlagos": dict(id="br-1940", start=0, min_radius=13, drs=[(165, 8), (22, 38)],
        elevation=[(10, -12), (20, -20), (40, -26), (60, -38), (80, -30), (90, -36), (105, -28),
                   (120, -40), (135, -34), (150, -20), (160, -8)]),
    "redbull": dict(id="at-1969", start=0, min_radius=15, drs=[(77, 4), (7, 14), (22, 28)],
        elevation=[(5, 4), (15, 34), (22, 40), (30, 30), (40, 24), (50, 20), (60, 28), (67, 26),
                   (73, 10)]),
    "marina": dict(id="sg-2008", start=0, reverse=True, min_radius=10.5, drs=[(4, 110), (84, 70)],
        elevation=[(14, 0), (28, 3), (42, 0), (70, 2), (91, 0)]),
    # Turn 1 at the top of a climb of about 11%; lowest at the far hairpin: 41 m from top to bottom
    "cota": dict(id="us-2012", start=0, shift_m=-110, min_radius=14, drs=[(92, 100), (168, 3)],
        elevation=[(0.6, 0), (8, 15.5), (14, 15), (32, 4), (44, 7), (56, -2), (76, -10), (90, -25.5), (101, -22),
                   (112, -15), (128, -17), (144, -10), (158, -11), (166, -3)]),
    # banking: (from index, to index, degrees); Hugenholtzbocht and Arie Luyendykbocht
    "zandvoort": dict(id="nl-1948", start=0, min_radius=15, drs=[(115, 1), (80, 87)],
        elevation=[(6, 0), (14, 1), (20, 3), (26, 9), (34, 7), (40, 11), (46, 12), (54, 4), (62, 2),
                   (72, 7), (82, 5), (90, 3), (100, 2), (108, 1)],
        banking=[(19.5, 27, 18), (104, 116, 17)]),
}


def load(fid):
    data = json.loads((ROOT / "scripts/data/f1-circuits.geojson").read_text())
    feature = next(f for f in data["features"] if f["properties"]["id"] == fid)
    coords = feature["geometry"]["coordinates"]
    if coords[0] == coords[-1]:
        coords = coords[:-1]
    lat0 = sum(p[1] for p in coords) / len(coords)
    lon0 = sum(p[0] for p in coords) / len(coords)
    kx = 111320 * math.cos(math.radians(lat0))
    # x = east, z = south, so maps are not mirrored when seen from above
    return [((lon - lon0) * kx, -(lat - lat0) * 110540) for lon, lat in coords]


def centripetal(p0, p1, p2, p3, u):
    def knot(t, a, b):
        return t + max(math.dist(a, b), 1e-6) ** 0.5

    t0 = 0.0
    t1 = knot(t0, p0, p1)
    t2 = knot(t1, p1, p2)
    t3 = knot(t2, p2, p3)
    t = t1 + (t2 - t1) * u

    def lerp(a, b, ta, tb):
        w = (t - ta) / (tb - ta)
        return (a[0] + (b[0] - a[0]) * w, a[1] + (b[1] - a[1]) * w)

    a1, a2, a3 = lerp(p0, p1, t0, t1), lerp(p1, p2, t1, t2), lerp(p2, p3, t2, t3)
    b1, b2 = lerp(a1, a2, t0, t2), lerp(a2, a3, t1, t3)
    return lerp(b1, b2, t1, t2)


def build(cfg):
    pts = load(cfg["id"])
    n = len(pts)
    dense, at_index = [], []
    for i in range(n):
        at_index.append(len(dense))
        for s in range(40):
            dense.append(centripetal(pts[i - 1], pts[i], pts[(i + 1) % n], pts[(i + 2) % n], s / 40))
    cum = [0.0]
    for i in range(len(dense)):
        cum.append(cum[-1] + math.dist(dense[i], dense[(i + 1) % len(dense)]))
    total = cum[-1]

    def arc_of(index):
        i = math.floor(index) % n
        a = cum[at_index[i]]
        b = cum[at_index[i + 1]] if i + 1 < n else total
        return a + (b - a) * (index - math.floor(index))

    direction = -1 if cfg.get("reverse") else 1
    # shift_m nudges the line so the whole pit lane sits on the straight
    start = (arc_of(cfg["start"]) + direction * cfg.get("shift_m", 0)) % total

    def progress(index):
        return round(((arc_of(index) - start) * direction / total) % 1.0, 4)

    count = round(total / SPACING_M)
    out = []
    for j in range(count):
        s = (start + direction * total * j / count) % total
        lo, hi = 0, len(dense) - 1
        while lo < hi:
            mid = (lo + hi + 1) // 2
            if cum[mid] <= s:
                lo = mid
            else:
                hi = mid - 1
        a, b = dense[lo], dense[(lo + 1) % len(dense)]
        w = (s - cum[lo]) / max(cum[lo + 1] - cum[lo], 1e-9)
        out.append([a[0] + (b[0] - a[0]) * w, a[1] + (b[1] - a[1]) * w])

    open_corners(out, cfg["min_radius"])
    elevation = sorted((progress(i), h) for i, h in cfg["elevation"])
    fly = cfg.get("flyover")
    if fly:
        for at, height in ((fly["under"], fly["low"]), (fly["over"], fly["high"])):
            elevation = [(p, h) for p, h in elevation if abs(p - at) > 0.04]
            elevation += [(round(at - 0.018, 4), height), (round(at + 0.018, 4), height)]
        elevation.sort()
    elevation = [(0.0, 0)] + [(p, h) for p, h in elevation if 0.01 < p < 0.99] + [(1.0, 0)]
    drs = []
    for a, b in cfg["drs"]:
        pa, pb = progress(a), progress(b)
        drs += [(pa, pb)] if pa < pb else [(pa, 0.999), (0.0, pb)]
    result = dict(
        points=[[round(x / WORLD_SCALE, 2), round(z / WORLD_SCALE, 2)] for x, z in out],
        elevation=elevation,
        drs=sorted(drs),
        metres=round(total),
        banking=[(progress(a), progress(b), deg) for a, b, deg in cfg.get("banking", [])],
    )
    return result


def radius(a, b, c):
    ab, bc, ca = math.dist(a, b), math.dist(b, c), math.dist(c, a)
    area2 = abs((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]))
    return math.inf if area2 < 1e-9 else ab * bc * ca / (2 * area2)


def open_corners(pts, min_radius):
    n = len(pts)
    for _ in range(400):
        tight = [i for i in range(n) if radius(pts[i - 1], pts[i], pts[(i + 1) % n]) < min_radius]
        if not tight:
            return
        for i in {(t + d) % n for t in tight for d in (-1, 0, 1)}:
            a, c = pts[i - 1], pts[(i + 1) % n]
            pts[i] = [pts[i][0] * 0.6 + (a[0] + c[0]) * 0.2, pts[i][1] * 0.6 + (a[1] + c[1]) * 0.2]


def main():
    lines = [
        "// Generated by scripts/gen-circuits.py. Do not edit by hand.",
        "// Centre lines: github.com/bacinger/f1-circuits (MIT, see scripts/data).",
        "",
        "export interface CircuitData {",
        "  controlPoints: [number, number][];",
        "  elevationProfile: [number, number][];",
        "  drsZones: [number, number][];",
        "  /** [from progress, to progress, degrees]: the outside of the corner is raised. */",
        "  banking?: [number, number, number][];",
        "}",
        "",
    ]
    for key, cfg in CIRCUITS.items():
        r = build(cfg)
        print(f"{key:12s} {r['metres']:5d} m  {len(r['points'])} points  drs={r['drs']}")
        compact = lambda v: json.dumps(v, separators=(",", ":"))
        lines += [
            f"export const {key.upper()}: CircuitData = {{",
            f"  controlPoints: {compact(r['points'])},",
            f"  elevationProfile: {compact(r['elevation'])},",
            f"  drsZones: {compact(r['drs'])},",
            *([f"  banking: {compact(r['banking'])},"] if r["banking"] else []),
            "};",
            "",
        ]
    (ROOT / "src/game/circuitData.ts").write_text("\n".join(lines))


if __name__ == "__main__":
    main()
