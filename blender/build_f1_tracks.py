#!/usr/bin/env python3
"""Unified 1:1 FIA F1 config generator & track_data builder.

Reads real MIT OSM GPS centerlines from scripts/data/f1-circuits.geojson (and
blender/data/silverstone.geojson if present), writes standardized <id>.config.json
files in blender/, and builds metric, adaptively-resampled, C2-elevated, banked,
variable-width track_data/<id>.json files for ALL 10 F1 circuits ONLY.

NEVER touches NASCAR or Rally track_data or outputs.
"""
from __future__ import annotations

import json
import math
import sys
from pathlib import Path

SCRIPT_DIR = Path(__file__).resolve().parent
ROOT_DIR = SCRIPT_DIR.parent
if str(SCRIPT_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPT_DIR))

from config import TRACK_DATA_DIR  # noqa: E402
from elevation_engine import analyze_elevation, apply_c2_elevation  # noqa: E402
from banking_engine import apply_banking_and_camber  # noqa: E402
from geometry_engine import apply_variable_widths  # noqa: E402
from spline_engine import adaptive_resample_and_scale, compute_frames  # noqa: E402
from track_lock_guard import check_can_build, parse_force_tracks, parse_track_filter  # noqa: E402

GEOJSON_PATH = ROOT_DIR / "scripts" / "data" / "f1-circuits.geojson"
R_EARTH = 6371008.8


F1_SPECS = [
    {
        "id": "monaco",
        "geoId": "mc-1929",
        "name": "Circuit de Monaco",
        "country": "Monaco",
        "lengthMeters": 3337,
        "direction": "clockwise",
        "biome": "street_harbour",
        "nightCapable": False,
        "pitSide": "right",
        "pitSpeedLimitKmh": 60,
        "runoffMeters": 1.6,
        "baseWidth": 9.8,
        "straightWidth": 12.2,
        "hairpinWidth": 10.5,
        "isStreet": True,
        "defaultCamberDeg": 1.6,
        "kerbColorA": [0.84, 0.10, 0.10],
        "kerbColorB": [0.95, 0.95, 0.96],
        "elevation": [[0.0, 0.0], [0.08, 2.0], [0.17, 22.0], [0.26, 40.0], [0.30, 42.0], [0.38, 26.0], [0.44, 10.0], [0.52, 2.0], [0.72, 1.0], [0.88, 0.0]],
        "banking": [[0.14, 0.22, 3.0], [0.24, 0.30, -2.0], [0.48, 0.56, 2.5]],
        "drsZones": [{"name": "Start/Finish", "startProgress": 0.94, "endProgress": 0.07}],
    },
    {
        "id": "monza",
        "geoId": "it-1922",
        "name": "Autodromo Nazionale Monza",
        "country": "Italy",
        "lengthMeters": 5793,
        "direction": "clockwise",
        "biome": "royal_park",
        "nightCapable": False,
        "pitSide": "right",
        "pitSpeedLimitKmh": 80,
        "runoffMeters": 12.0,
        "baseWidth": 12.0,
        "straightWidth": 14.8,
        "hairpinWidth": 16.8,
        "isStreet": False,
        "defaultCamberDeg": 2.0,
        "kerbColorA": [0.84, 0.10, 0.10],
        "kerbColorB": [0.96, 0.96, 0.96],
        "elevation": [[0.0, 0.0], [0.12, 0.0], [0.24, 3.5], [0.40, 7.5], [0.48, 10.0], [0.64, 4.0], [0.78, -0.5], [0.90, 0.0]],
        "banking": [[0.22, 0.31, 4.0], [0.44, 0.50, 3.5], [0.84, 0.93, 5.0]],
        "drsZones": [{"name": "Main Straight", "startProgress": 0.89, "endProgress": 0.11}, {"name": "Serraglio", "startProgress": 0.50, "endProgress": 0.63}],
    },
    {
        "id": "spa_francorchamps",
        "geoId": "be-1925",
        "name": "Circuit de Spa-Francorchamps",
        "country": "Belgium",
        "lengthMeters": 7004,
        "direction": "clockwise",
        "biome": "ardennes_forest",
        "nightCapable": False,
        "pitSide": "right",
        "pitSpeedLimitKmh": 80,
        "runoffMeters": 14.0,
        "baseWidth": 12.5,
        "straightWidth": 14.8,
        "hairpinWidth": 18.0,
        "isStreet": False,
        "defaultCamberDeg": 2.2,
        "kerbColorA": [0.86, 0.10, 0.10],
        "kerbColorB": [0.96, 0.80, 0.06],
        "elevation": [[0.0, 0.0], [0.05, 3.0], [0.125, -24.0], [0.155, -15.0], [0.220, 22.0], [0.255, 34.0], [0.33, 44.0], [0.36, 48.0], [0.44, 18.0], [0.55, -8.0], [0.65, -34.0], [0.725, -54.0], [0.84, -32.0], [0.94, -3.0]],
        "banking": [[0.11, 0.16, 4.5], [0.39, 0.46, 5.5], [0.53, 0.60, 6.0], [0.80, 0.88, 3.5]],
        "drsZones": [{"name": "Kemmel Straight", "startProgress": 0.17, "endProgress": 0.33}, {"name": "Main Straight", "startProgress": 0.94, "endProgress": 0.04}],
    },
    {
        "id": "silverstone",
        "geoId": "gb-1948",
        "name": "Silverstone Circuit",
        "country": "United Kingdom",
        "lengthMeters": 5891,
        "direction": "clockwise",
        "biome": "british_moor",
        "nightCapable": False,
        "pitSide": "left",
        "pitSpeedLimitKmh": 80,
        "runoffMeters": 14.0,
        "baseWidth": 13.5,
        "straightWidth": 15.0,
        "hairpinWidth": 18.5,
        "isStreet": False,
        "defaultCamberDeg": 2.0,
        "kerbColorA": [0.10, 0.10, 0.12],
        "kerbColorB": [0.96, 0.96, 0.97],
        "elevation": [[0.0, 0.0], [0.08, 1.0], [0.17, -4.0], [0.32, -5.0], [0.42, 2.5], [0.54, 7.0], [0.66, 5.0], [0.82, -5.0], [0.92, -1.5]],
        "banking": [[0.14, 0.20, 4.5], [0.45, 0.56, 5.0], [0.83, 0.89, 4.0]],
        "drsZones": [{"name": "Wellington Straight", "startProgress": 0.19, "endProgress": 0.32}, {"name": "Hangar Straight", "startProgress": 0.69, "endProgress": 0.83}],
    },
    {
        "id": "suzuka",
        "geoId": "jp-1962",
        "name": "Suzuka Circuit",
        "country": "Japan",
        "lengthMeters": 5807,
        "direction": "clockwise",
        "biome": "ardennes_forest",
        "nightCapable": False,
        "pitSide": "right",
        "pitSpeedLimitKmh": 80,
        "runoffMeters": 13.0,
        "baseWidth": 12.0,
        "straightWidth": 14.5,
        "hairpinWidth": 17.0,
        "isStreet": False,
        "defaultCamberDeg": 2.0,
        "kerbColorA": [0.82, 0.10, 0.10],
        "kerbColorB": [0.96, 0.96, 0.97],
        "elevation": [[0.0, 0.0], [0.08, -6.0], [0.18, 4.0], [0.30, 18.0], [0.44, 30.0], [0.58, 16.0], [0.70, 2.0], [0.80, -10.0], [0.92, -2.0]],
        "banking": [[0.10, 0.24, 4.0], [0.58, 0.66, 5.0], [0.84, 0.89, 5.5]],
        "drsZones": [{"name": "Main Straight", "startProgress": 0.91, "endProgress": 0.08}],
    },
    {
        "id": "interlagos",
        "geoId": "br-1940",
        "name": "Autódromo José Carlos Pace (Interlagos)",
        "country": "Brazil",
        "lengthMeters": 4309,
        "direction": "counterclockwise",
        "biome": "royal_park",
        "nightCapable": False,
        "pitSide": "left",
        "pitSpeedLimitKmh": 80,
        "runoffMeters": 12.5,
        "baseWidth": 12.5,
        "straightWidth": 14.8,
        "hairpinWidth": 17.5,
        "isStreet": False,
        "defaultCamberDeg": 2.2,
        "kerbColorA": [0.08, 0.62, 0.24],
        "kerbColorB": [0.96, 0.80, 0.08],
        "elevation": [[0.0, 0.0], [0.08, -14.0], [0.22, -28.0], [0.36, -34.0], [0.50, -43.0], [0.64, -36.0], [0.76, -24.0], [0.86, -12.0], [0.95, -2.0]],
        "banking": [[0.04, 0.10, 5.0], [0.46, 0.56, 6.0], [0.78, 0.88, 7.0]],
        "drsZones": [{"name": "Main Straight", "startProgress": 0.86, "endProgress": 0.05}, {"name": "Reta Oposta", "startProgress": 0.17, "endProgress": 0.30}],
    },
    {
        "id": "red_bull_ring",
        "geoId": "at-1969",
        "name": "Red Bull Ring",
        "country": "Austria",
        "lengthMeters": 4318,
        "direction": "clockwise",
        "biome": "alpine_meadow",
        "nightCapable": False,
        "pitSide": "right",
        "pitSpeedLimitKmh": 80,
        "runoffMeters": 13.0,
        "baseWidth": 12.5,
        "straightWidth": 14.6,
        "hairpinWidth": 17.8,
        "isStreet": False,
        "defaultCamberDeg": 2.0,
        "kerbColorA": [0.85, 0.10, 0.10],
        "kerbColorB": [0.96, 0.96, 0.97],
        "elevation": [[0.0, 0.0], [0.12, 24.0], [0.28, 63.0], [0.40, 46.0], [0.56, 22.0], [0.70, 6.0], [0.82, 12.0], [0.92, 3.0]],
        "banking": [[0.24, 0.30, 5.0], [0.56, 0.64, 4.5], [0.88, 0.94, 4.0]],
        "drsZones": [{"name": "T1-T3", "startProgress": 0.11, "endProgress": 0.25}, {"name": "T3-T4", "startProgress": 0.30, "endProgress": 0.44}, {"name": "Main Straight", "startProgress": 0.91, "endProgress": 0.08}],
    },
    {
        "id": "cota",
        "geoId": "us-2012",
        "name": "Circuit of the Americas",
        "country": "United States",
        "lengthMeters": 5513,
        "direction": "counterclockwise",
        "biome": "texas_hills",
        "nightCapable": False,
        "pitSide": "left",
        "pitSpeedLimitKmh": 80,
        "runoffMeters": 14.0,
        "baseWidth": 13.5,
        "straightWidth": 15.0,
        "hairpinWidth": 19.0,
        "isStreet": False,
        "defaultCamberDeg": 2.0,
        "kerbColorA": [0.85, 0.10, 0.10],
        "kerbColorB": [0.96, 0.96, 0.97],
        "elevation": [[0.0, 0.0], [0.06, 40.0], [0.14, 16.0], [0.28, 22.0], [0.42, 8.0], [0.56, 24.0], [0.70, 12.0], [0.84, 4.0], [0.94, -1.0]],
        "banking": [[0.04, 0.08, 6.0], [0.68, 0.78, 5.5], [0.88, 0.94, 3.5]],
        "drsZones": [{"name": "Back Straight", "startProgress": 0.50, "endProgress": 0.67}, {"name": "Main Straight", "startProgress": 0.93, "endProgress": 0.04}],
    },
    {
        "id": "zandvoort",
        "geoId": "nl-1948",
        "name": "Circuit Zandvoort",
        "country": "Netherlands",
        "lengthMeters": 4259,
        "direction": "clockwise",
        "biome": "coastal_dunes",
        "nightCapable": False,
        "pitSide": "right",
        "pitSpeedLimitKmh": 80,
        "runoffMeters": 11.5,
        "baseWidth": 11.5,
        "straightWidth": 14.2,
        "hairpinWidth": 16.5,
        "isStreet": False,
        "defaultCamberDeg": 2.0,
        "kerbColorA": [0.98, 0.40, 0.02],
        "kerbColorB": [0.96, 0.96, 0.97],
        "elevation": [[0.0, 0.0], [0.10, 3.0], [0.24, 14.0], [0.42, 8.0], [0.58, 15.0], [0.74, 6.0], [0.86, 4.0], [0.94, 0.5]],
        "banking": [[0.14, 0.21, 18.0], [0.85, 0.94, 18.0]],
        "drsZones": [{"name": "Main Straight", "startProgress": 0.86, "endProgress": 0.08}, {"name": "T10-T11", "startProgress": 0.60, "endProgress": 0.72}],
    },
    {
        "id": "marina_bay",
        "geoId": "sg-2008",
        "name": "Marina Bay Street Circuit",
        "country": "Singapore",
        "lengthMeters": 4940,
        "direction": "counterclockwise",
        "biome": "night_city",
        "nightCapable": True,
        "pitSide": "left",
        "pitSpeedLimitKmh": 60,
        "runoffMeters": 1.9,
        "baseWidth": 10.2,
        "straightWidth": 12.6,
        "hairpinWidth": 10.5,
        "isStreet": True,
        "defaultCamberDeg": 1.5,
        "kerbColorA": [0.86, 0.10, 0.10],
        "kerbColorB": [0.96, 0.96, 0.97],
        "elevation": [[0.0, 0.0], [0.20, 2.5], [0.42, 5.5], [0.64, 1.8], [0.82, 0.5], [0.94, 0.0]],
        "banking": [],
        "drsZones": [{"name": "Main Straight", "startProgress": 0.93, "endProgress": 0.06}, {"name": "Raffles Blvd", "startProgress": 0.22, "endProgress": 0.34}, {"name": "Esplanade", "startProgress": 0.62, "endProgress": 0.74}],
    },
]


def _load_geo_features() -> dict[str, list[tuple[float, float]]]:
    data = json.loads(GEOJSON_PATH.read_text(encoding="utf-8"))
    out: dict[str, list[tuple[float, float]]] = {}
    for feat in data.get("features", []):
        fid = feat.get("properties", {}).get("id")
        coords = feat.get("geometry", {}).get("coordinates", [])
        if feat.get("geometry", {}).get("type") == "MultiLineString":
            coords = coords[0]
        if fid and coords:
            ll = [(float(c[1]), float(c[0])) for c in coords]
            if len(ll) > 2 and abs(ll[0][0] - ll[-1][0]) + abs(ll[0][1] - ll[-1][1]) < 1e-5:
                ll = ll[:-1]
            out[fid] = ll
    return out


def _project_metric(latlons: list[tuple[float, float]]) -> list[list[float]]:
    lat0, lon0 = latlons[0]
    cos0 = math.cos(math.radians(lat0))
    return [
        [
            R_EARTH * math.radians(lon - lon0) * cos0,
            R_EARTH * math.radians(lat - lat0),
            0.0,
        ]
        for lat, lon in latlons
    ]


def _detect_corners(frames: list[dict]) -> list[dict]:
    """Detect apex corners from signed curvature peaks cleanly spaced along the lap."""
    corners = []
    n = len(frames)
    min_gap = max(8, n // 28)
    last_i = -min_gap
    for i in range(n):
        k = abs(frames[i]["curvature"])
        if k < 0.011 or i - last_i < min_gap:
            continue
        prev_k = abs(frames[(i - 2) % n]["curvature"])
        next_k = abs(frames[(i + 2) % n]["curvature"])
        if k >= prev_k and k >= next_k:
            corners.append({
                "number": len(corners) + 1,
                "name": f"Turn {len(corners) + 1}",
                "progress": round(frames[i]["progress"], 4),
            })
            last_i = i
    return corners[:24]


def main() -> None:
    force_tracks = parse_force_tracks()
    track_filter = parse_track_filter()
    TRACK_DATA_DIR.mkdir(parents=True, exist_ok=True)
    geo = _load_geo_features()
    built_ids = []

    for spec in F1_SPECS:
        cid = spec["id"]
        if track_filter is not None and cid not in track_filter:
            continue
        if not check_can_build(cid, force_tracks):
            continue
        ll = geo.get(spec["geoId"])
        if not ll:
            raise RuntimeError(f"Missing GeoJSON centerline {spec['geoId']} for {cid}")

        # 1. Write standardized <id>.config.json in blender/
        cfg_path = SCRIPT_DIR / f"{cid}.config.json"
        cfg_obj = {
            **spec,
            "category": "F1",
            "dataSource": "osm_geojson_1to1",
        }
        cfg_path.write_text(json.dumps(cfg_obj, indent=2), encoding="utf-8")

        # 2. Project -> metric adaptive resample & scale -> C2 elevation -> variable width -> banking/camber
        raw_xyz = _project_metric(ll)
        pts_xyz, raw_len, scale_f = adaptive_resample_and_scale(
            raw_xyz,
            float(spec["lengthMeters"]),
            closed=True,
            corner_step_m=2.6,
            straight_step_m=7.0,
        )
        pts_xyz = apply_c2_elevation(pts_xyz, spec["elevation"], closed=True, smooth_sigma=4.2)

        # Build placeholder sample rows to compute initial tangents/curvature/arc length
        base_rows = [
            [p[0], p[1], p[2], spec["baseWidth"] * 0.5, spec["baseWidth"] * 0.5, spec["defaultCamberDeg"], 0.0, 0, 0, "asphalt", 1, 0]
            for p in pts_xyz
        ]
        frames = compute_frames(base_rows, closed=True)
        apply_variable_widths(
            frames,
            base_width=float(spec["baseWidth"]),
            straight_width=float(spec["straightWidth"]),
            hairpin_width=float(spec["hairpinWidth"]),
            is_street=bool(spec["isStreet"]),
        )
        apply_banking_and_camber(
            frames,
            banking_zones=spec["banking"],
            default_camber_deg=float(spec["defaultCamberDeg"]),
            closed=True,
            transition_m=45.0,
        )

        # Mark DRS zones, sectors, and apex kerbs cleanly
        n = len(frames)
        drs_zones = spec["drsZones"]
        final_rows = []
        for i, f in enumerate(frames):
            p = f["progress"]
            sector = 1 if p < 0.333 else (2 if p < 0.666 else 3)
            in_drs = 0
            for dz in drs_zones:
                sp, ep = float(dz["startProgress"]), float(dz["endProgress"])
                if (sp <= ep and sp <= p <= ep) or (sp > ep and (p >= sp or p <= ep)):
                    in_drs = 1
                    break
            k_signed = f["curvature"]
            kerb_l = 1 if k_signed > 0.0055 else 0
            kerb_r = 1 if k_signed < -0.0055 else 0
            final_rows.append([
                round(f["x"], 3),
                round(f["y"], 3),
                round(f["z"], 3),
                round(f["wl"], 3),
                round(f["wr"], 3),
                round(math.degrees(f["camber_rad"]), 3),
                round(math.degrees(f["bank_rad"]), 3),
                kerb_l,
                kerb_r,
                "asphalt",
                sector,
                in_drs,
            ])

        elev_stats = analyze_elevation(final_rows, closed=True)
        corners = _detect_corners(frames)
        out_data = {
            "id": cid,
            "name": spec["name"],
            "categories": ["F1"],
            "country": spec["country"],
            "lengthMeters": spec["lengthMeters"],
            "rawOsmLengthMeters": round(raw_len, 2),
            "scaleFactor": round(scale_f, 5),
            "direction": spec["direction"],
            "closed": True,
            "surface": "asphalt",
            "biome": spec["biome"],
            "nightCapable": spec["nightCapable"],
            "runoffMeters": spec["runoffMeters"],
            "kerbColorA": spec["kerbColorA"],
            "kerbColorB": spec["kerbColorB"],
            "dataSource": "osm_geojson_1to1",
            "elevationMinM": round(elev_stats["minZ"], 2),
            "elevationMaxM": round(elev_stats["maxZ"], 2),
            "elevationDeltaM": round(elev_stats["deltaM"], 2),
            "pitLane": {
                "side": spec["pitSide"],
                "entryProgress": 0.94,
                "exitProgress": 0.05,
                "speedLimitKmh": spec["pitSpeedLimitKmh"],
            },
            "drsZones": drs_zones,
            "sectors": [0.333, 0.666, 1.0],
            "corners": corners,
            "samples": final_rows,
        }
        (TRACK_DATA_DIR / f"{cid}.json").write_text(json.dumps(out_data), encoding="utf-8")
        built_ids.append(cid)
        print(
            f"[F1 DATA] {cid:18s} samples={n:4d} len={elev_stats['arcLengthM']:7.1f}m "
            f"(target {spec['lengthMeters']}m) elev={elev_stats['deltaM']:5.1f}m "
            f"maxGrade={elev_stats['maxGradePct']:4.1f}% slopeΔ={elev_stats['maxSlopeChangeDeg']:.2f}° corners={len(corners)}"
        )

    print(f"[DONE] Prepared {len(built_ids)} F1 circuit configs & track_data files.")


if __name__ == "__main__":
    main()
