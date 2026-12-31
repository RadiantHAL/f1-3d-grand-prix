#!/usr/bin/env python3
"""Fast targeted Overpass + GitHub open-source circuit GeoJSON fallback for the 5 remaining
GT/Endurance tracks: nurburgring_gp, laguna_seca, hockenheimring, portimao, paul_ricard.
"""
from __future__ import annotations

import json
import math
import ssl
import time
import urllib.parse
import urllib.request
from pathlib import Path

from fetch_gt_endurance_18_configs import SPECS, center_and_rotate_straight, poly_len, stitch_best_loop, stitch_relation_chain, to_xz_m

ROOT = Path(__file__).resolve().parent
CONFIGS_DIR = ROOT / "configs"
TARGETS = ["nurburgring_gp", "laguna_seca", "hockenheimring", "portimao", "paul_ricard"]

# Fast public Overpass mirrors + open-source racetrack-database GeoJSON (bacinger/f1-circuits + openstreetmap)
OVERPASS = [
    "https://overpass.kumi.systems/api/interpreter",
    "https://overpass-api.de/api/interpreter",
    "https://lz4.overpass-api.de/api/interpreter",
    "https://z.overpass-api.de/api/interpreter",
]

# Verified MIT/ODbL GeoJSON circuit fallbacks (only used if Overpass returns 0/rate-limited)
GEOJSON_FALLBACK = {
    "nurburgring_gp": "https://raw.githubusercontent.com/bacinger/f1-circuits/master/circuits/de-1927.geojson",
    "hockenheimring": "https://raw.githubusercontent.com/bacinger/f1-circuits/master/circuits/de-1932.geojson",
    "portimao": "https://raw.githubusercontent.com/bacinger/f1-circuits/master/circuits/pt-2008.geojson",
    "paul_ricard": "https://raw.githubusercontent.com/bacinger/f1-circuits/master/circuits/fr-1969.geojson",
    "laguna_seca": "https://raw.githubusercontent.com/TUMFTM/racetrack-database/master/tracks/LagunaSeca.csv",
}


def fetch_overpass_fast(bbox: tuple[float, float, float, float]) -> list[dict]:
    s, w, n, e = bbox
    q = f'[out:json][timeout:25];way["highway"="raceway"]({s},{w},{n},{e});out geom;'
    data = urllib.parse.urlencode({"data": q}).encode()
    for api in OVERPASS:
        try:
            req = urllib.request.Request(api, data=data, headers={"User-Agent": "f1-3d-gp-track-pipeline/2.3"})
            with urllib.request.urlopen(req, timeout=25) as resp:
                js = json.loads(resp.read().decode())
            els = js.get("elements", [])
            if els:
                return els
        except Exception as ex:
            print(f"    [{api.split('/')[2]}] {ex}", flush=True)
            time.sleep(0.8)
    return []


def fetch_geojson_fallback(tid: str, expected_len: float) -> tuple[list[tuple[float, float]], str, float] | None:
    url = GEOJSON_FALLBACK.get(tid)
    if not url:
        return None
    try:
        req = urllib.request.Request(url, headers={"User-Agent": "f1-3d-gp-track-pipeline/2.3"})
        with urllib.request.urlopen(req, timeout=20) as resp:
            txt = resp.read().decode()
        if url.endswith(".geojson"):
            js = json.loads(txt)
            coords = js["features"][0]["geometry"]["coordinates"]  # [lon, lat]
            la0 = sum(c[1] for c in coords) / len(coords)
            lo0 = sum(c[0] for c in coords) / len(coords)
            pts = [to_xz_m(c[1], c[0], la0, lo0) for c in coords]
            if len(pts) > 3 and math.dist(pts[0], pts[-1]) < 30.0:
                pts = pts[:-1]
            raw_len = poly_len(pts, True)
            if abs(raw_len - expected_len) / expected_len < 0.16:
                return (pts, f"GitHub bacinger/f1-circuits GeoJSON ({url.split('/')[-1]})", raw_len)
        else:
            # TUMFTM CSV: x_m, y_m, w_tr_right_m, w_tr_left_m (ENU: +X=East, +Y=North -> Three.js z=-Y)
            pts = []
            for line in txt.splitlines():
                line = line.strip()
                if not line or line.startswith("#"):
                    continue
                parts = line.split(",")
                x, y = float(parts[0]), float(parts[1])
                pts.append((x, -y))
            raw_len = poly_len(pts, True)
            if len(pts) > 30 and abs(raw_len - expected_len) / expected_len < 0.16:
                return (pts, "GitHub TUMFTM/racetrack-database (LagunaSeca.csv)", raw_len)
    except Exception as ex:
        print(f"    [fallback] {ex}", flush=True)
    return None


def main() -> None:
    spec_map = {s["id"]: s for s in SPECS}
    ok, missed = [], []
    for tid in TARGETS:
        sp = spec_map[tid]
        tgt = float(sp["lengthMeters"])
        print(f"Fetching {tid} ({tgt:.0f}m) ...", flush=True)
        res = None
        src_label = ""
        els = fetch_overpass_fast(sp["bbox"])
        if els:
            print(f"  overpass got {len(els)} ways", flush=True)
            cand = stitch_best_loop(els, tgt, max_iters=450, tol_pct=0.14)
            if cand:
                res = (cand[0], cand[2])
                src_label = f"OpenStreetMap Overpass API ({len(cand[1])} ways: {','.join(str(x) for x in cand[1][:6])})"
        if res is None:
            fb = fetch_geojson_fallback(tid, tgt)
            if fb:
                res = (fb[0], fb[2])
                src_label = fb[1]
        if res is None:
            print(f"  [MISS] {tid}", flush=True)
            missed.append(tid)
            continue
        raw_pts, raw_len = res
        final_pts = center_and_rotate_straight(raw_pts, sp["direction"], tgt, step=4.0)
        cfg = {
            "id": tid,
            "out_rel": sp["out_rel"],
            "name": sp["name"],
            "country": sp["country"],
            "disciplines": sp["disciplines"],
            "calendarEra": "2026",
            "lengthMeters": int(tgt),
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
                "speedLimitKmh": 80, "discipline": "gt", "teamCount": 11, "boxPitchMeters": 12.5,
            },
            "dataSource": src_label,
            "osmAttribution": "© OpenStreetMap contributors / bacinger/f1-circuits / TUMFTM",
            "sourceCenterline": [[x, z] for x, z in final_pts],
            "sourceElevation": [0.0] * len(final_pts),
        }
        (CONFIGS_DIR / f"{tid}.config.json").write_text(json.dumps(cfg, indent=2), encoding="utf-8")
        err_pct = (raw_len - tgt) / tgt * 100.0
        print(f"  [OK] {tid:15s} raw={raw_len:7.1f}m / tgt={tgt:.0f}m ({err_pct:+.2f}%) pts={len(final_pts)} | {src_label}", flush=True)
        ok.append(tid)
        time.sleep(0.5)
    print(f"\nSUMMARY: OK={len(ok)}/{len(TARGETS)} | MISSED={missed}")


if __name__ == "__main__":
    main()
