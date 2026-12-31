#!/usr/bin/env python3
"""Fetch real 1:1 OSM centerlines for the remaining 5 circuits using relations & retries:
`yas_marina`, `barcelona`, `albert_park`, `baku`, `las_vegas`.
"""
from __future__ import annotations

import json
import math
import time
import urllib.parse
import urllib.request
from pathlib import Path

from fetch_f1_14_configs import SPECS, center_and_rotate_straight, poly_len, stitch_best_loop, to_xz_m

ROOT = Path(__file__).resolve().parent
CONFIGS_DIR = ROOT / "configs"
APIS = [
    "https://overpass-api.de/api/interpreter",
    "https://overpass.kumi.systems/api/interpreter",
    "https://maps.mail.ru/osm/tools/overpass/api/interpreter",
]

TARGETS = ["albert_park", "baku", "las_vegas"]
EXTRA_QUERY = {
    "yas_marina": 'way["highway"="raceway"](24.460,54.594,24.482,54.614);',
    "barcelona": 'way["highway"="raceway"](41.561,2.248,41.578,2.269);',
    "albert_park": 'relation["name"~"Albert Park Circuit|Melbourne Grand Prix",i](-37.865,144.950,-37.835,144.990);way["name"~"Albert Park Circuit",i](-37.865,144.950,-37.835,144.990);',
    "baku": 'relation["name"~"Baku City Circuit",i](40.355,49.820,40.385,49.865);way["highway"="raceway"](40.355,49.820,40.385,49.865);',
    "las_vegas": 'relation["name"~"Las Vegas Strip Circuit|Las Vegas Grand Prix",i](36.100,-115.182,36.129,-115.152);way["highway"="raceway"](36.100,-115.182,36.129,-115.152);',
}


def query_overpass(body: str) -> list[dict]:
    q = f"[out:json][timeout:60];({body});out geom;"
    data = urllib.parse.urlencode({"data": q}).encode()
    for api in APIS:
        try:
            req = urllib.request.Request(api, data=data, headers={"User-Agent": "f1-3d-gp-track-pipeline/2.1"})
            with urllib.request.urlopen(req, timeout=65) as resp:
                js = json.loads(resp.read().decode())
            els = js.get("elements", [])
            if els:
                return els
        except Exception as ex:
            print(f"    [{api.split('/')[2]}] warn: {ex}")
            time.sleep(1.5)
    return []


def extract_ways_from_elements(els: list[dict]) -> list[dict]:
    ways = []
    for el in els:
        if el.get("type") == "way" and el.get("geometry"):
            ways.append(el)
        elif el.get("type") == "relation":
            for m in el.get("members", []):
                if m.get("type") == "way" and m.get("geometry"):
                    role = str(m.get("role", ""))
                    if "pit" in role:
                        continue
                    ways.append({
                        "type": "way",
                        "id": m.get("ref", 0),
                        "geometry": m["geometry"],
                        "nodes": [],
                        "tags": {},
                    })
    return ways


def main() -> None:
    spec_map = {s["id"]: s for s in SPECS}
    for tid in TARGETS:
        sp = spec_map[tid]
        print(f"Fetching {tid} ...", flush=True)
        els = query_overpass(EXTRA_QUERY[tid])
        ways = extract_ways_from_elements(els)
        print(f"  got {len(els)} elements -> {len(ways)} ways", flush=True)
        res = stitch_best_loop(ways, float(sp["lengthMeters"])) if ways else None
        if not res:
            # Try even looser stitch via relation ordered member concatenation
            best_rel = None
            for el in els:
                if el.get("type") != "relation":
                    continue
                mways = [m for m in el.get("members", []) if m.get("type") == "way" and m.get("geometry") and "pit" not in str(m.get("role", ""))]
                if len(mways) < 2:
                    continue
                la0 = mways[0]["geometry"][0]["lat"]
                lo0 = mways[0]["geometry"][0]["lon"]
                chain = []
                for mw in mways:
                    xy = [to_xz_m(g["lat"], g["lon"], la0, lo0) for g in mw["geometry"]]
                    if not chain:
                        chain.extend(xy)
                    else:
                        d_fwd = math.dist(chain[-1], xy[0])
                        d_rev = math.dist(chain[-1], xy[-1])
                        if d_rev < d_fwd:
                            xy.reverse()
                        if math.dist(chain[-1], xy[0]) < 80.0:
                            chain.extend(xy[1:])
                L = poly_len(chain, True)
                if len(chain) > 20 and abs(L - sp["lengthMeters"]) / sp["lengthMeters"] < 0.16:
                    if best_rel is None or abs(L - sp["lengthMeters"]) < best_rel[0]:
                        best_rel = (abs(L - sp["lengthMeters"]), chain, [el["id"]], L)
            if best_rel:
                res = (best_rel[1], best_rel[2], best_rel[3])
        if not res:
            print(f"  [MISS] {tid} — needs manual fallback")
            continue
        raw_pts, wids, raw_len = res
        final_pts = center_and_rotate_straight(raw_pts, sp["direction"], float(sp["lengthMeters"]))
        cfg = {
            "id": tid,
            "out_rel": sp["out_rel"],
            "name": sp["name"],
            "country": sp["country"],
            "disciplines": sp["disciplines"],
            "calendarEra": "2026",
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
            "dataSource": f"OpenStreetMap Overpass API ({len(wids)} ways/rels: {','.join(str(x) for x in wids[:6])})",
            "osmAttribution": "© OpenStreetMap contributors (ODbL)",
            "sourceCenterline": [[x, z] for x, z in final_pts],
            "sourceElevation": [0.0] * len(final_pts),
        }
        (CONFIGS_DIR / f"{tid}.config.json").write_text(json.dumps(cfg, indent=2), encoding="utf-8")
        err_pct = (raw_len - sp["lengthMeters"]) / sp["lengthMeters"] * 100.0
        print(f"  [OSM OK] {tid:14s} raw={raw_len:7.1f}m ({err_pct:+.2f}%) pts={len(final_pts)}")
        time.sleep(1.5)


if __name__ == "__main__":
    main()
