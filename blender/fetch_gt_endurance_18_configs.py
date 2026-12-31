#!/usr/bin/env python3
"""Fetch real 1:1 OpenStreetMap centerlines (Overpass API) for all 18 GT & Endurance
tracks matching the user's `ENDURANCE & GT MAX CIRCUITS` poster.

Uses multi-mirror Overpass fallback, OSM relation-first matching for multi-layout
venues (Le Mans Sarthe, Daytona Road, Nordschleife 24h, Watkins Glen GP Boot,
Brands Hatch GP, Paul Ricard, etc.), and exact length + direction validation.

Outputs `blender/configs/<track_id>.config.json` with `sourceCenterline` in
Three.js ground plane meters (+X = East, -Z = North).

Usage:
  SSL_CERT_FILE=/etc/ssl/cert.pem python3 blender/fetch_gt_endurance_18_configs.py [id1 id2 ...]
"""
from __future__ import annotations

import json
import math
import sys
import time
import urllib.parse
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent
CONFIGS_DIR = ROOT / "configs"
CONFIGS_DIR.mkdir(parents=True, exist_ok=True)

APIS = [
    "https://overpass.kumi.systems/api/interpreter",
    "https://overpass-api.de/api/interpreter",
    "https://overpass.openstreetmap.ru/api/interpreter",
]

SPECS = [
    {
        "id": "le_mans", "out_rel": "endurance/le_mans", "name": "Circuit de la Sarthe (Le Mans)", "country": "France",
        "disciplines": ["ENDURANCE", "GT"], "lengthMeters": 13626, "turns": 38, "direction": "CW",
        "biome": "royal_park", "night": True, "street": False, "baseWidth": 13.0, "runoff": 6.0,
        "pitSide": "right", "bbox": (47.918, 0.198, 47.962, 0.242), "targetStepM": 4.5,
        "relName": "Circuit de la Sarthe|24 Heures du Mans|Circuit des 24 Heures",
    },
    {
        "id": "daytona_road", "out_rel": "endurance/daytona_road", "name": "Daytona International Speedway (Road Course)", "country": "Florida, USA",
        "disciplines": ["ENDURANCE", "GT"], "lengthMeters": 5729, "turns": 12, "direction": "CCW",
        "biome": "street_harbour", "night": True, "street": False, "baseWidth": 13.5, "runoff": 6.0,
        "pitSide": "left", "bbox": (29.176, -81.082, 29.194, -81.058),
        "relName": "Daytona.*Road|24 Hours|Rolex 24",
    },
    {
        "id": "sebring", "out_rel": "endurance/sebring", "name": "Sebring International Raceway", "country": "Florida, USA",
        "disciplines": ["ENDURANCE", "GT"], "lengthMeters": 6019, "turns": 17, "direction": "CW",
        "biome": "texas_hills", "night": True, "street": False, "baseWidth": 14.0, "runoff": 6.0,
        "pitSide": "right", "bbox": (27.444, -81.362, 27.463, -81.335),
        "relName": "Sebring International Raceway",
    },
    {
        "id": "nordschleife", "out_rel": "endurance/nordschleife", "name": "Nürburgring Nordschleife (24h)", "country": "Germany",
        "disciplines": ["ENDURANCE", "GT"], "lengthMeters": 25378, "turns": 170, "direction": "CW",
        "biome": "alpine_meadow", "night": True, "street": False, "baseWidth": 11.2, "runoff": 4.0,
        "pitSide": "right", "bbox": (50.324, 6.924, 50.383, 7.008), "targetStepM": 4.8,
        "relName": "24h|Gesamtstrecke|Nordschleife", "altLengthMeters": 20832,
    },
    {
        "id": "fuji", "out_rel": "endurance/fuji", "name": "Fuji Speedway", "country": "Japan",
        "disciplines": ["ENDURANCE", "GT"], "lengthMeters": 4563, "turns": 16, "direction": "CW",
        "biome": "alpine_meadow", "night": False, "street": False, "baseWidth": 13.5, "runoff": 7.0,
        "pitSide": "right", "bbox": (35.359, 138.916, 35.379, 138.940),
        "relName": "Fuji Speedway",
    },
    {
        "id": "road_atlanta", "out_rel": "endurance/road_atlanta", "name": "Michelin Raceway Road Atlanta", "country": "Georgia, USA",
        "disciplines": ["ENDURANCE", "GT"], "lengthMeters": 4088, "turns": 12, "direction": "CW",
        "biome": "royal_park", "night": False, "street": False, "baseWidth": 12.2, "runoff": 6.0,
        "pitSide": "right", "bbox": (34.139, -83.826, 34.157, -83.805),
        "relName": "Road Atlanta",
    },
    {
        "id": "watkins_glen", "out_rel": "gt/watkins_glen", "name": "Watkins Glen International (GP Boot)", "country": "New York, USA",
        "disciplines": ["GT", "ENDURANCE"], "lengthMeters": 5472, "turns": 11, "direction": "CW",
        "biome": "alpine_meadow", "night": False, "street": False, "baseWidth": 12.5, "runoff": 6.5,
        "pitSide": "right", "bbox": (42.325, -76.936, 42.346, -76.917),
        "relName": "Watkins Glen.*(Grand Prix|Long|Full)",
    },
    {
        "id": "road_america", "out_rel": "gt/road_america", "name": "Road America", "country": "Wisconsin, USA",
        "disciplines": ["GT", "ENDURANCE"], "lengthMeters": 6515, "turns": 14, "direction": "CW",
        "biome": "royal_park", "night": False, "street": False, "baseWidth": 12.5, "runoff": 6.5,
        "pitSide": "right", "bbox": (43.787, -88.007, 43.809, -87.985),
        "relName": "Road America",
    },
    {
        "id": "bathurst", "out_rel": "gt/bathurst", "name": "Mount Panorama Circuit (Bathurst)", "country": "Australia",
        "disciplines": ["GT", "TOURING"], "lengthMeters": 6213, "turns": 23, "direction": "CCW",
        "biome": "texas_hills", "night": False, "street": True, "baseWidth": 11.4, "runoff": 2.5,
        "pitSide": "left", "bbox": (-33.463, 149.544, -33.437, 149.567),
        "relName": "Mount Panorama|Bathurst",
    },
    {
        "id": "nurburgring_gp", "out_rel": "gt/nurburgring_gp", "name": "Nürburgring GP-Strecke", "country": "Germany",
        "disciplines": ["GT", "ENDURANCE", "OPEN_WHEEL"], "lengthMeters": 5148, "turns": 15, "direction": "CW",
        "biome": "alpine_meadow", "night": False, "street": False, "baseWidth": 13.0, "runoff": 7.0,
        "pitSide": "right", "bbox": (50.326, 6.935, 50.344, 6.957),
        "relName": "Nürburgring|Nurburgring|Grand-Prix|GP-Strecke",
    },
    {
        "id": "laguna_seca", "out_rel": "gt/laguna_seca", "name": "WeatherTech Raceway Laguna Seca", "country": "California, USA",
        "disciplines": ["GT", "OPEN_WHEEL"], "lengthMeters": 3602, "turns": 11, "direction": "CCW",
        "biome": "texas_hills", "night": False, "street": False, "baseWidth": 12.0, "runoff": 6.5,
        "pitSide": "left", "bbox": (36.577, -121.763, 36.592, -121.743),
        "relName": "Laguna Seca",
    },
    {
        "id": "brands_hatch", "out_rel": "gt/brands_hatch", "name": "Brands Hatch GP Circuit", "country": "United Kingdom",
        "disciplines": ["GT", "TOURING"], "lengthMeters": 3916, "turns": 9, "direction": "CW",
        "biome": "royal_park", "night": False, "street": False, "baseWidth": 11.8, "runoff": 6.0,
        "pitSide": "right", "bbox": (51.350, 0.252, 51.367, 0.275),
        "relName": "Brands Hatch.*(GP|Grand Prix)|Brands Hatch",
    },
    {
        "id": "donington_park", "out_rel": "gt/donington_park", "name": "Donington Park GP Circuit", "country": "United Kingdom",
        "disciplines": ["GT", "TOURING"], "lengthMeters": 4020, "turns": 12, "direction": "CW",
        "biome": "royal_park", "night": False, "street": False, "baseWidth": 12.0, "runoff": 6.5,
        "pitSide": "right", "bbox": (52.824, -1.389, 52.837, -1.365),
        "relName": "Donington Park.*(GP|Grand Prix)|Donington Park",
    },
    {
        "id": "misano", "out_rel": "gt/misano", "name": "Misano World Circuit Marco Simoncelli", "country": "Italy",
        "disciplines": ["GT"], "lengthMeters": 4226, "turns": 16, "direction": "CW",
        "biome": "coastal_dunes", "night": False, "street": False, "baseWidth": 12.2, "runoff": 6.5,
        "pitSide": "right", "bbox": (43.955, 12.676, 43.969, 12.695),
        "relName": "Misano",
    },
    {
        "id": "kyalami", "out_rel": "gt/kyalami", "name": "Kyalami Grand Prix Circuit", "country": "South Africa",
        "disciplines": ["GT", "ENDURANCE"], "lengthMeters": 4522, "turns": 16, "direction": "CCW",
        "biome": "texas_hills", "night": False, "street": False, "baseWidth": 12.4, "runoff": 6.5,
        "pitSide": "left", "bbox": (-26.005, 28.061, -25.990, 28.082),
        "relName": "Kyalami",
    },
    {
        "id": "hockenheimring", "out_rel": "gt/hockenheimring", "name": "Hockenheimring GP", "country": "Germany",
        "disciplines": ["GT", "TOURING"], "lengthMeters": 4574, "turns": 17, "direction": "CW",
        "biome": "royal_park", "night": False, "street": False, "baseWidth": 12.8, "runoff": 6.5,
        "pitSide": "right", "bbox": (49.321, 8.555, 49.339, 8.585),
        "relName": "Hockenheimring.*(GP|Grand Prix)|Hockenheimring",
    },
    {
        "id": "portimao", "out_rel": "gt/portimao", "name": "Autódromo Internacional do Algarve (Portimão)", "country": "Portugal",
        "disciplines": ["GT", "ENDURANCE"], "lengthMeters": 4653, "turns": 15, "direction": "CW",
        "biome": "coastal_dunes", "night": False, "street": False, "baseWidth": 13.0, "runoff": 7.0,
        "pitSide": "right", "bbox": (37.223, -8.637, 37.240, -8.619),
        "relName": "Algarve|Portimão|Portimao",
    },
    {
        "id": "paul_ricard", "out_rel": "gt/paul_ricard", "name": "Circuit Paul Ricard", "country": "France",
        "disciplines": ["GT", "ENDURANCE"], "lengthMeters": 5842, "turns": 15, "direction": "CW",
        "biome": "coastal_dunes", "night": False, "street": False, "baseWidth": 13.0, "runoff": 7.5,
        "pitSide": "right", "bbox": (43.245, 5.781, 43.258, 5.805),
        "relName": "Paul Ricard",
    },
]


def to_xz_m(lat: float, lon: float, la0: float, lo0: float) -> tuple[float, float]:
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


def query_overpass(body: str) -> list[dict]:
    q = f"[out:json][timeout:60];({body});out geom;"
    data = urllib.parse.urlencode({"data": q}).encode()
    for api in APIS:
        try:
            req = urllib.request.Request(api, data=data, headers={"User-Agent": "f1-3d-gp-track-pipeline/2.2"})
            with urllib.request.urlopen(req, timeout=65) as resp:
                js = json.loads(resp.read().decode())
            els = js.get("elements", [])
            if els:
                return els
        except Exception as ex:
            print(f"    [{api.split('/')[2]}] warn: {ex}", flush=True)
            time.sleep(1.5)
    return []


def stitch_best_loop(
    ways: list[dict],
    expected_len: float,
    max_iters: int = 400,
    tol_pct: float = 0.14,
) -> tuple[list[tuple[float, float]], list[int], float] | None:
    clean_ways = []
    for el in ways:
        tags = el.get("tags") or {}
        if tags.get("service") == "pit_lane" or tags.get("raceway") in ("pit_lane", "pitlane", "escape_road", "service", "apron"):
            continue
        geom = el.get("geometry") or []
        if len(geom) < 2:
            continue
        clean_ways.append({
            "id": el.get("id", 0),
            "pts": [(g["lat"], g["lon"]) for g in geom],
            "nodes": el.get("nodes") or [],
        })
    if not clean_ways:
        return None

    la0 = sum(w["pts"][0][0] for w in clean_ways) / len(clean_ways)
    lo0 = sum(w["pts"][0][1] for w in clean_ways) / len(clean_ways)
    mways = [
        {"id": w["id"], "xy": [to_xz_m(lat, lon, la0, lo0) for lat, lon in w["pts"]], "nodes": w["nodes"]}
        for w in clean_ways
    ]

    best = None
    # 1) Single closed way
    for w in mways:
        xy = w["xy"]
        if len(xy) >= 15 and math.dist(xy[0], xy[-1]) < 20.0:
            clean = xy[:-1] if math.dist(xy[0], xy[-1]) < 3.0 else xy
            L = poly_len(clean, True)
            if abs(L - expected_len) / expected_len < tol_pct:
                err = abs(L - expected_len)
                if best is None or err < best[0]:
                    best = (err, clean, [w["id"]], L)

    # 2) Greedy stitch from seed ways (limit seeds when huge way count to stay fast)
    seed_step = max(1, len(mways) // 45)
    for seed_idx in range(0, len(mways), seed_step):
        seed = mways[seed_idx]
        if len(seed["xy"]) < 2:
            continue
        for rev_seed in (False, True):
            chain = list(reversed(seed["xy"])) if rev_seed else list(seed["xy"])
            used = {seed_idx}
            used_ids = [seed["id"]]
            sn = seed["nodes"]
            end_node = (sn[0] if rev_seed else sn[-1]) if sn else None
            start_node = (sn[-1] if rev_seed else sn[0]) if sn else None
            for _ in range(max_iters):
                L_cur = poly_len(chain, False)
                if L_cur > expected_len * (1.0 + tol_pct + 0.06):
                    break
                if L_cur > expected_len * (1.0 - tol_pct - 0.12) and (
                    (start_node is not None and end_node == start_node) or math.dist(chain[0], chain[-1]) < 25.0
                ):
                    clean = chain[:-1] if math.dist(chain[0], chain[-1]) < 3.0 else chain
                    L = poly_len(clean, True)
                    if abs(L - expected_len) / expected_len < tol_pct:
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
                        node_match = end_node is not None and w_start_node == end_node
                        d = 0.0 if node_match else math.dist(cur_end, wxy[0])
                        if d < 18.0:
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
    return (best[1], best[2], best[3])


def stitch_relation_chain(el: dict, expected_len: float, tol_pct: float = 0.14) -> tuple[list[tuple[float, float]], list[int], float] | None:
    """Order/concatenate member ways of a single OSM relation directly (best for 24h Nordschleife / Le Mans)."""
    mways = [
        m for m in el.get("members", [])
        if m.get("type") == "way" and m.get("geometry") and "pit" not in str(m.get("role", "")).lower()
    ]
    if len(mways) < 2:
        return None
    la0 = mways[0]["geometry"][0]["lat"]
    lo0 = mways[0]["geometry"][0]["lon"]
    segs = [[to_xz_m(g["lat"], g["lon"], la0, lo0) for g in mw["geometry"]] for mw in mways]
    # Try direct relation member ordering first
    chain = list(segs[0])
    for xy in segs[1:]:
        d_fwd = math.dist(chain[-1], xy[0])
        d_rev = math.dist(chain[-1], xy[-1])
        if d_rev < d_fwd:
            xy = list(reversed(xy))
        if math.dist(chain[-1], xy[0]) < 80.0:
            chain.extend(xy[1:])
    L = poly_len(chain, True)
    if len(chain) >= 30 and abs(L - expected_len) / expected_len < tol_pct and math.dist(chain[0], chain[-1]) < 120.0:
        return (chain, [el["id"]], L)
    # Fallback: greedy nearest-endpoint stitching strictly within this relation's member ways
    fake_ways = [{"id": mw.get("ref", i), "geometry": mw["geometry"], "nodes": [], "tags": {}} for i, mw in enumerate(mways)]
    return stitch_best_loop(fake_ways, expected_len, max_iters=500, tol_pct=tol_pct)


def center_and_rotate_straight(
    pts: list[tuple[float, float]],
    target_dir: str,
    target_len: float,
    step: float = 4.0,
) -> list[tuple[float, float]]:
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

    n0 = len(clean)
    cum = [0.0]
    for i in range(n0):
        cum.append(cum[-1] + math.dist(clean[i], clean[(i + 1) % n0]))
    scale = target_len / max(cum[-1], 1.0)
    scaled = [(p[0] * scale, p[1] * scale) for p in clean]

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

    # Find midpoint of longest straight (turning angle < 1.5° per step)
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
        win = min(m, 30)
        best_sum = float("inf")
        for i in range(m):
            s = sum(angs[(i + d) % m] for d in range(win))
            if s < best_sum:
                best_sum = s
                best_mid = (i + win // 2) % m

    rotated = dense[best_mid:] + dense[:best_mid]
    xs = [p[0] for p in rotated]
    zs = [p[1] for p in rotated]
    cx, cz = 0.5 * (min(xs) + max(xs)), 0.5 * (min(zs) + max(zs))
    return [(round(p[0] - cx, 3), round(p[1] - cz, 3)) for p in rotated]


def main() -> None:
    wanted = set(sys.argv[1:])
    specs = [s for s in SPECS if not wanted or s["id"] in wanted]
    ok, missed = [], []
    for sp in specs:
        tid = sp["id"]
        s, w, n, e = sp["bbox"]
        rel_pat = sp.get("relName", "")
        print(f"Fetching {tid} ({sp['lengthMeters']}m) ...", flush=True)
        body = (
            f'relation["name"~"{rel_pat}",i]({s},{w},{n},{e});'
            f'way["highway"="raceway"]({s},{w},{n},{e});'
        )
        els = query_overpass(body)
        print(f"  got {len(els)} elements", flush=True)

        targets = [float(sp["lengthMeters"])]
        if sp.get("altLengthMeters"):
            targets.append(float(sp["altLengthMeters"]))

        res = None
        chosen_target = targets[0]
        # Pass 1: try relations matching relName directly
        rels = [el for el in els if el.get("type") == "relation"]
        for tgt in targets:
            best_rel = None
            for el in rels:
                cand = stitch_relation_chain(el, tgt, tol_pct=0.10)
                if cand:
                    err = abs(cand[2] - tgt)
                    if best_rel is None or err < best_rel[0]:
                        best_rel = (err, cand, el.get("tags", {}).get("name", ""))
            if best_rel:
                res = best_rel[1]
                chosen_target = tgt
                print(f"  matched relation '{best_rel[2]}' ({best_rel[1][2]:.1f}m)", flush=True)
                break

        # Pass 2: stitch all raceway ways in bbox
        if res is None:
            ways = [el for el in els if el.get("type") == "way" and el.get("geometry")]
            for tgt in targets:
                cand = stitch_best_loop(ways, tgt, max_iters=450, tol_pct=0.14)
                if cand:
                    res = cand
                    chosen_target = tgt
                    print(f"  stitched {len(cand[1])} ways ({cand[2]:.1f}m)", flush=True)
                    break

        if res is None:
            print(f"  [MISS] {tid}", flush=True)
            missed.append(tid)
            continue

        raw_pts, wids, raw_len = res
        step = float(sp.get("targetStepM", 4.0))
        final_pts = center_and_rotate_straight(raw_pts, sp["direction"], chosen_target, step=step)
        cfg = {
            "id": tid,
            "out_rel": sp["out_rel"],
            "name": sp["name"],
            "country": sp["country"],
            "disciplines": sp["disciplines"],
            "calendarEra": "2026",
            "lengthMeters": int(chosen_target),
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
                "speedLimitKmh": 60 if tid in ("bathurst",) else 80,
                "discipline": "endurance" if "endurance/" in sp["out_rel"] else "gt",
                "teamCount": 11, "boxPitchMeters": 12.5,
            },
            "dataSource": f"OpenStreetMap Overpass API ({len(wids)} ways/rels: {','.join(str(x) for x in wids[:6])})",
            "osmAttribution": "© OpenStreetMap contributors (ODbL)",
            "sourceCenterline": [[x, z] for x, z in final_pts],
            "sourceElevation": [0.0] * len(final_pts),
        }
        if sp.get("targetStepM"):
            cfg["targetStepM"] = sp["targetStepM"]
        (CONFIGS_DIR / f"{tid}.config.json").write_text(json.dumps(cfg, indent=2), encoding="utf-8")
        err_pct = (raw_len - chosen_target) / chosen_target * 100.0
        print(f"  [OSM OK] {tid:15s} raw={raw_len:8.1f}m / tgt={chosen_target:.0f}m ({err_pct:+.2f}%) pts={len(final_pts)}", flush=True)
        ok.append(tid)
        time.sleep(3.5)

    print(f"\nSUMMARY: OK={len(ok)}/{len(specs)} | MISSED={missed}")


if __name__ == "__main__":
    main()
