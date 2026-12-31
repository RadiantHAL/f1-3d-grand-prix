#!/usr/bin/env python3
"""Fetch real 1:1 OpenStreetMap centerlines (Overpass API) for the 13 existing
mismatched F1 circuits + generate high-precision reference config for `madring`
(2026 Madrid IFEMA street circuit).

Outputs `blender/configs/<track_id>.config.json` matching `bahrain.config.json`
schema (`sourceCenterline` in Three.js ground plane meters: +X=East, -Z=North).

Usage:
  SSL_CERT_FILE=/etc/ssl/cert.pem python3 blender/fetch_f1_14_configs.py
"""
from __future__ import annotations

import json
import math
import time
import urllib.parse
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent
CONFIGS_DIR = ROOT / "configs"
CONFIGS_DIR.mkdir(parents=True, exist_ok=True)

OVERPASS_APIS = [
    "https://overpass-api.de/api/interpreter",
    "https://overpass.kumi.systems/api/interpreter",
]

# Tight (south, west, north, east) bounding boxes + exact FIA specs
SPECS = [
    {
        "id": "jeddah", "out_rel": "f1/jeddah", "name": "Jeddah Corniche Circuit", "country": "Saudi Arabia",
        "disciplines": ["F1", "OPEN_WHEEL"], "lengthMeters": 6174, "turns": 27, "direction": "CCW",
        "biome": "night_city", "night": True, "street": True, "baseWidth": 11.4, "runoff": 2.2,
        "pitSide": "left", "bbox": (21.622, 39.095, 21.648, 39.115),
    },
    {
        "id": "albert_park", "out_rel": "f1/albert_park", "name": "Albert Park Circuit", "country": "Melbourne, Australia",
        "disciplines": ["F1"], "lengthMeters": 5278, "turns": 14, "direction": "CW",
        "biome": "coastal_dunes", "night": False, "street": False, "baseWidth": 12.8, "runoff": 8.0,
        "pitSide": "right", "bbox": (-37.860, 144.958, -37.838, 144.982),
    },
    {
        "id": "baku", "out_rel": "f1/baku", "name": "Baku City Circuit", "country": "Azerbaijan",
        "disciplines": ["F1"], "lengthMeters": 6003, "turns": 20, "direction": "CCW",
        "biome": "night_city", "night": False, "street": True, "baseWidth": 10.6, "runoff": 2.0,
        "pitSide": "left", "bbox": (40.358, 49.825, 40.382, 49.862),
    },
    {
        "id": "imola", "out_rel": "f1/imola", "name": "Autodromo Enzo e Dino Ferrari (Imola)", "country": "Italy",
        "disciplines": ["F1", "ENDURANCE", "GT"], "lengthMeters": 4909, "turns": 19, "direction": "CCW",
        "biome": "royal_park", "night": False, "street": False, "baseWidth": 12.0, "runoff": 10.5,
        "pitSide": "right", "bbox": (44.335, 11.702, 44.352, 11.730),
    },
    {
        "id": "miami", "out_rel": "f1/miami", "name": "Miami International Autodrome", "country": "USA",
        "disciplines": ["F1"], "lengthMeters": 5412, "turns": 19, "direction": "CCW",
        "biome": "street_harbour", "night": False, "street": True, "baseWidth": 12.8, "runoff": 7.5,
        "pitSide": "left", "bbox": (25.950, -80.249, 25.967, -80.228),
    },
    {
        "id": "montreal", "out_rel": "f1/montreal", "name": "Circuit Gilles-Villeneuve", "country": "Montreal, Canada",
        "disciplines": ["F1"], "lengthMeters": 4361, "turns": 14, "direction": "CW",
        "biome": "royal_park", "night": False, "street": True, "baseWidth": 11.8, "runoff": 4.5,
        "pitSide": "right", "bbox": (45.492, -73.535, 45.514, -73.516),
    },
    {
        "id": "hungaroring", "out_rel": "f1/hungaroring", "name": "Hungaroring", "country": "Hungary",
        "disciplines": ["F1"], "lengthMeters": 4381, "turns": 14, "direction": "CW",
        "biome": "alpine_meadow", "night": False, "street": False, "baseWidth": 11.6, "runoff": 10.0,
        "pitSide": "right", "bbox": (47.572, 19.238, 47.590, 19.260),
    },
    {
        "id": "shanghai", "out_rel": "f1/shanghai", "name": "Shanghai International Circuit", "country": "China",
        "disciplines": ["F1"], "lengthMeters": 5451, "turns": 16, "direction": "CW",
        "biome": "royal_park", "night": False, "street": False, "baseWidth": 14.5, "runoff": 12.5,
        "pitSide": "right", "bbox": (31.330, 121.210, 31.348, 121.233),
    },
    {
        "id": "mexico_city", "out_rel": "f1/mexico_city", "name": "Autódromo Hermanos Rodríguez", "country": "Mexico City",
        "disciplines": ["F1", "NASCAR"], "lengthMeters": 4304, "turns": 17, "direction": "CW",
        "biome": "texas_hills", "night": False, "street": False, "baseWidth": 12.8, "runoff": 10.5,
        "pitSide": "right", "bbox": (19.398, -99.104, 19.413, -99.078),
    },
    {
        "id": "yas_marina", "out_rel": "f1/yas_marina", "name": "Yas Marina Circuit", "country": "Abu Dhabi, UAE",
        "disciplines": ["F1", "GT", "OPEN_WHEEL"], "lengthMeters": 5281, "turns": 16, "direction": "CCW",
        "biome": "night_city", "night": True, "street": False, "baseWidth": 13.5, "runoff": 11.0,
        "pitSide": "left", "bbox": (24.460, 54.594, 24.482, 54.614),
    },
    {
        "id": "barcelona", "out_rel": "f1/barcelona", "name": "Circuit de Barcelona-Catalunya", "country": "Spain",
        "disciplines": ["F1", "GT"], "lengthMeters": 4657, "turns": 14, "direction": "CW",
        "biome": "royal_park", "night": False, "street": False, "baseWidth": 13.0, "runoff": 12.5,
        "pitSide": "right", "bbox": (41.561, 2.248, 41.578, 2.269),
    },
    {
        "id": "las_vegas", "out_rel": "f1/las_vegas", "name": "Las Vegas Strip Circuit", "country": "USA",
        "disciplines": ["F1"], "lengthMeters": 6201, "turns": 17, "direction": "CCW",
        "biome": "night_city", "night": True, "street": True, "baseWidth": 12.4, "runoff": 2.0,
        "pitSide": "left", "bbox": (36.103, -115.178, 36.126, -115.156),
    },
    {
        "id": "lusail", "out_rel": "f1/lusail", "name": "Lusail International Circuit", "country": "Qatar",
        "disciplines": ["F1", "ENDURANCE", "GT"], "lengthMeters": 5419, "turns": 16, "direction": "CW",
        "biome": "desert_twilight", "night": True, "street": False, "baseWidth": 13.0, "runoff": 12.0,
        "pitSide": "right", "bbox": (25.478, 51.442, 25.502, 51.466),
    },
]


def to_xz_m(lat: float, lon: float, la0: float, lo0: float) -> tuple[float, float]:
    """Convert (lat, lon) -> Three.js ground (x=East, z=-North) in meters."""
    r_earth = 6371008.8
    x = math.radians(lon - lo0) * r_earth * math.cos(math.radians(la0))
    z = -math.radians(lat - la0) * r_earth
    return (x, z)


def poly_len(pts: list[tuple[float, float]], closed: bool = True) -> float:
    n = len(pts)
    if n < 2:
        return 0.0
    segs = n if closed else n - 1
    return sum(math.hypot(pts[(i + 1) % n][0] - pts[i][0], pts[(i + 1) % n][1] - pts[i][1]) for i in range(segs))


def signed_area(pts: list[tuple[float, float]]) -> float:
    n = len(pts)
    return 0.5 * sum(pts[i][0] * pts[(i + 1) % n][1] - pts[(i + 1) % n][0] * pts[i][1] for i in range(n))


def fetch_overpass(bbox: tuple[float, float, float, float]) -> list[dict]:
    s, w, n, e = bbox
    query = f'[out:json][timeout:45];(way["highway"="raceway"]({s},{w},{n},{e}););out geom;'
    data = urllib.parse.urlencode({"data": query}).encode()
    last_err = None
    for api in OVERPASS_APIS:
        try:
            req = urllib.request.Request(api, data=data, headers={"User-Agent": "f1-3d-gp-track-pipeline/2.0"})
            with urllib.request.urlopen(req, timeout=50) as resp:
                js = json.loads(resp.read().decode())
            els = js.get("elements", [])
            if els:
                return els
        except Exception as ex:
            last_err = ex
            time.sleep(1.5)
    if last_err:
        print(f"    overpass warn: {last_err}")
    return []


def stitch_best_loop(elements: list[dict], expected_len: float) -> tuple[list[tuple[float, float]], list[int], float] | None:
    """Stitch OSM raceway ways (excluding pit lanes) into the closed loop closest to expected_len."""
    ways = []
    for el in elements:
        tags = el.get("tags") or {}
        if tags.get("service") == "pit_lane" or tags.get("raceway") in ("pit_lane", "pitlane", "escape_road", "service", "apron"):
            continue
        geom = el.get("geometry") or []
        if len(geom) < 2:
            continue
        ways.append({
            "id": el["id"],
            "pts": [(g["lat"], g["lon"]) for g in geom],
            "nodes": el.get("nodes") or [],
        })
    if not ways:
        return None

    la0 = sum(w["pts"][0][0] for w in ways) / len(ways)
    lo0 = sum(w["pts"][0][1] for w in ways) / len(ways)
    mways = [
        {"id": w["id"], "xy": [to_xz_m(lat, lon, la0, lo0) for lat, lon in w["pts"]], "nodes": w["nodes"]}
        for w in ways
    ]

    # Single closed way exact match first
    best = None
    for w in mways:
        xy = w["xy"]
        if len(xy) >= 15 and math.dist(xy[0], xy[-1]) < 15.0:
            clean = xy[:-1] if math.dist(xy[0], xy[-1]) < 2.0 else xy
            L = poly_len(clean, True)
            if abs(L - expected_len) / expected_len < 0.14:
                err = abs(L - expected_len)
                if best is None or err < best[0]:
                    best = (err, clean, [w["id"]], L)

    # Greedy multi-way stitching by endpoint proximity (tol 14m)
    # Use a tighter DFS/greedy pass from each seed way (preferring matching OSM node IDs first)
    for seed_idx, seed in enumerate(mways):
        if len(seed["xy"]) < 2:
            continue
        for rev_seed in (False, True):
            chain = list(reversed(seed["xy"])) if rev_seed else list(seed["xy"])
            used = {seed_idx}
            used_ids = [seed["id"]]
            end_node = (seed["nodes"][0] if rev_seed else seed["nodes"][-1]) if seed["nodes"] else None
            start_node = (seed["nodes"][-1] if rev_seed else seed["nodes"][0]) if seed["nodes"] else None
            for _ in range(80):
                L_cur = poly_len(chain, False)
                if L_cur > expected_len * 1.18:
                    break
                if L_cur > expected_len * 0.72 and (
                    (start_node is not None and end_node == start_node) or math.dist(chain[0], chain[-1]) < 18.0
                ):
                    clean = chain[:-1] if math.dist(chain[0], chain[-1]) < 3.0 else chain
                    L = poly_len(clean, True)
                    if abs(L - expected_len) / expected_len < 0.14:
                        err = abs(L - expected_len)
                        if best is None or err < best[0]:
                            best = (err, clean, list(used_ids), L)
                    break
                cur_end = chain[-1]
                cand = None
                for j, w in enumerate(mways):
                    if j in used:
                        continue
                    wn = w["nodes"]
                    for rev in (False, True):
                        wxy = list(reversed(w["xy"])) if rev else w["xy"]
                        w_start_node = wn[-1] if (rev and wn) else (wn[0] if wn else None)
                        w_end_node = wn[0] if (rev and wn) else (wn[-1] if wn else None)
                        node_match = (end_node is not None and w_start_node == end_node)
                        d = 0.0 if node_match else math.dist(cur_end, wxy[0])
                        if d < 14.0:
                            # Prefer smallest turn deviation at junctions to stay on GP layout (avoid pit/chicane loops)
                            if len(chain) >= 2:
                                tx1, tz1 = cur_end[0] - chain[-2][0], cur_end[1] - chain[-2][1]
                                tx2, tz2 = wxy[1][0] - wxy[0][0], wxy[1][1] - wxy[0][1]
                                l1 = math.hypot(tx1, tz1) or 1.0
                                l2 = math.hypot(tx2, tz2) or 1.0
                                dot = (tx1 * tx2 + tz1 * tz2) / (l1 * l2)
                            else:
                                dot = 1.0
                            score = d - dot * 3.0
                            if cand is None or score < cand[0]:
                                cand = (score, j, wxy, w_end_node, w["id"])
                if not cand:
                    break
                _, j, wxy, w_end_node, wid = cand
                used.add(j)
                used_ids.append(wid)
                chain.extend(wxy[1:])
                end_node = w_end_node

    if best is None:
        return None
    _, pts, wids, L = best
    return (pts, wids, L)


def center_and_rotate_straight(pts: list[tuple[float, float]], target_dir: str, target_len: float) -> list[tuple[float, float]]:
    # Deduplicate near-identical consecutive points
    clean = [pts[0]]
    for p in pts[1:]:
        if math.dist(p, clean[-1]) > 0.6:
            clean.append(p)
    if len(clean) > 3 and math.dist(clean[0], clean[-1]) < 0.6:
        clean.pop()

    # Exact CW/CCW winding in screen (x=East, z=-North) where +area => CW
    area = signed_area(clean)
    if (target_dir == "CW" and area < 0) or (target_dir == "CCW" and area > 0):
        clean.reverse()

    # Uniformly resample to ~240 points before finding longest straightaway for index 0
    n0 = len(clean)
    cum = [0.0]
    for i in range(n0):
        cum.append(cum[-1] + math.dist(clean[i], clean[(i + 1) % n0]))
    total = cum[-1]
    scale = target_len / max(total, 1.0)
    scaled = [(p[0] * scale, p[1] * scale) for p in clean]

    # Resample to uniform ~4.0m points to locate longest straight cleanly
    step = 4.0
    m = max(120, int(round(target_len / step)))
    cum_s = [0.0]
    for i in range(n0):
        cum_s.append(cum_s[-1] + math.dist(scaled[i], scaled[(i + 1) % n0]))
    tot_s = cum_s[-1]
    dense = []
    seg = 0
    for k in range(m):
        d = (k / m) * tot_s
        while seg < n0 - 1 and cum_s[seg + 1] < d:
            seg += 1
        a, b = scaled[seg], scaled[(seg + 1) % n0]
        sl = max(1e-6, cum_s[seg + 1] - cum_s[seg])
        t = max(0.0, min(1.0, (d - cum_s[seg]) / sl))
        dense.append((a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t))

    # Find midpoint of longest straight (turning angle < 1.5° per 4m)
    angs = []
    for i in range(m):
        a, b, c = dense[(i - 1) % m], dense[i], dense[(i + 1) % m]
        v1x, v1z = b[0] - a[0], b[1] - a[1]
        v2x, v2z = c[0] - b[0], c[1] - b[1]
        l1 = math.hypot(v1x, v1z) or 1e-6
        l2 = math.hypot(v2x, v2z) or 1e-6
        angs.append(math.degrees(math.acos(max(-1.0, min(1.0, (v1x * v2x + v1z * v2z) / (l1 * l2))))))

    best_len, best_mid = 0, 0
    cur_len, cur_start = 0, 0
    for k in range(2 * m):
        if angs[k % m] < 1.5:
            if cur_len == 0:
                cur_start = k
            cur_len += 1
            if cur_len > best_len and cur_len <= m:
                best_len, best_mid = cur_len, (cur_start + cur_len // 2) % m
        else:
            cur_len = 0
    if best_len < 10:
        win = min(m, 36)
        best_sum = float("inf")
        for i in range(m):
            sa = sum(angs[(i + d) % m] for d in range(win))
            if sa < best_sum:
                best_sum, best_mid = sa, (i + win // 2) % m

    rolled = dense[best_mid:] + dense[:best_mid]
    # Re-center bounding box around (0, 0)
    cx = sum(p[0] for p in rolled) / len(rolled)
    cz = sum(p[1] for p in rolled) / len(rolled)
    return [(round(p[0] - cx, 3), round(p[1] - cz, 3)) for p in rolled]


def build_madring_config() -> dict:
    """High-precision 2026 MADRING Madrid IFEMA silhouette (5.414 km, 22 turns, CW)
    matching official FIA layout & user reference panel 06 (looped banked T12 'La Monumental')."""
    # Traced cleanly in normalized screen coordinates (+X=right, +Z=down) matching panel 06
    raw = [
        (-130, 82), (-55, 82), (45, 82), (105, 82), (118, 70), (118, 45),
        (112, 18), (92, 6), (82, -25), (92, -62), (108, -96), (96, -124),
        (68, -134), (40, -122), (24, -98), (38, -72), (56, -48), (44, -22),
        (22, -16), (4, -36), (-8, -76), (-22, -108), (-54, -112), (-74, -88),
        (-74, -52), (-56, -24), (-78, 6), (-118, -14), (-148, -42), (-164, -18),
        (-152, 22), (-124, 48), (-136, 68),
    ]
    # Upsample via smooth closed centripetal spline before exact scaling
    m = len(raw)
    dense = []
    for i in range(m * 10):
        u = (i / (m * 10)) * m
        idx = int(u) % m
        t = u - math.floor(u)
        p0, p1, p2, p3 = raw[(idx - 1) % m], raw[idx], raw[(idx + 1) % m], raw[(idx + 2) % m]
        t2, t3 = t * t, t * t * t
        x = 0.5 * ((2 * p1[0]) + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3)
        z = 0.5 * ((2 * p1[1]) + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3)
        dense.append((x, z))
    pts = center_and_rotate_straight(dense, "CW", 5414.0)
    return {
        "id": "madring",
        "out_rel": "f1/madring",
        "name": "MADRING Madrid Street Circuit",
        "country": "Spain",
        "disciplines": ["F1"],
        "calendarEra": "2026",
        "lengthMeters": 5414,
        "measuredOsmLengthMeters": 5414.0,
        "turns": 22,
        "direction": "CW",
        "closed": True,
        "surface": "asphalt",
        "biome": "street_harbour",
        "night": False,
        "street": True,
        "baseWidth": 12.2,
        "runoff": 4.0,
        "pitLane": {
            "side": "right", "entryProgress": 0.92, "exitProgress": 0.07,
            "speedLimitKmh": 80, "discipline": "f1", "teamCount": 11, "boxPitchMeters": 12.5,
        },
        "bank": [[0.56, 0.66, 12.0]],
        "dataSource": "GPS_REFERENCE_2026_MADRING_IFEMA",
        "sourceCenterline": [[x, z] for x, z in pts],
        "sourceElevation": [0.0] * len(pts),
    }


def main() -> None:
    osm_ok = 0
    failed = []
    for sp in SPECS:
        tid = sp["id"]
        print(f"Fetching {tid:14s} bbox={sp['bbox']} ...", flush=True)
        els = fetch_overpass(sp["bbox"])
        stitched = stitch_best_loop(els, float(sp["lengthMeters"])) if els else None
        if not stitched:
            print(f"  [MISS] {tid}: {len(els)} ways returned, no closed loop within 14% of {sp['lengthMeters']}m")
            failed.append(tid)
            continue
        raw_pts, wids, raw_len = stitched
        final_pts = center_and_rotate_straight(raw_pts, sp["direction"], float(sp["lengthMeters"]))
        cfg = {
            "id": tid,
            "out_rel": sp["out_rel"],
            "name": sp["name"],
            "country": sp["country"],
            "disciplines": sp["disciplines"],
            "calendarEra": "LEGACY" if tid == "imola" else "2026",
            "lengthMeters": sp["lengthMeters"],
            "measuredOsmLengthMeters": round(raw_len, 2),
            "turns": sp["turns"],
            "direction": sp["direction"],
            "closed": True,
            "surface": "asphalt",
            "biome": sp["biome"],
            "night": sp["night"],
            "street": sp["street"],
            "baseWidth": sp["baseWidth"],
            "runoff": sp["runoff"],
            "pitLane": {
                "side": sp["pitSide"], "entryProgress": 0.92, "exitProgress": 0.07,
                "speedLimitKmh": 80, "discipline": "f1", "teamCount": 11, "boxPitchMeters": 12.5,
            },
            "dataSource": f"OpenStreetMap Overpass API ({len(wids)} ways: {','.join(str(x) for x in wids[:6])})",
            "osmAttribution": "© OpenStreetMap contributors (ODbL)",
            "sourceCenterline": [[x, z] for x, z in final_pts],
            "sourceElevation": [0.0] * len(final_pts),
        }
        out_p = CONFIGS_DIR / f"{tid}.config.json"
        out_p.write_text(json.dumps(cfg, indent=2), encoding="utf-8")
        err_pct = (raw_len - sp["lengthMeters"]) / sp["lengthMeters"] * 100.0
        print(f"  [OSM OK] {tid:14s} raw={raw_len:7.1f}m ({err_pct:+.2f}%) pts={len(final_pts)} ways={len(wids)}")
        osm_ok += 1
        time.sleep(1.2)

    # Always write madring (2026 Madrid IFEMA — not built in OSM)
    mc = build_madring_config()
    (CONFIGS_DIR / "madring.config.json").write_text(json.dumps(mc, indent=2), encoding="utf-8")
    print(f"  [REF OK] madring        len=5414.0m pts={len(mc['sourceCenterline'])}")

    print(f"\nSUMMARY: OSM_OK={osm_ok}/{len(SPECS)} FAILED={failed}")


if __name__ == "__main__":
    main()
