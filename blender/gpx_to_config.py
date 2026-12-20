#!/usr/bin/env python3
"""gpx_to_config.py <track.gpx|.geojson|.csv> --id silverstone --name "Silverstone Circuit" --country "United Kingdom" --length 5891 [--pit-side left|right] [--reverse] [--category F1]
Converts a real centreline (GPX trkpt / GeoJSON LineString / CSV lat,lon[,ele]) into a gen_track.py config (dense mode, metres).
The first point becomes the start/finish line. Provide only data you are licensed to use (e.g. your own OSM export / GPS lap)."""
import sys, json, math, csv, argparse, xml.etree.ElementTree as ET
ap = argparse.ArgumentParser(); ap.add_argument("src"); ap.add_argument("--id", required=True); ap.add_argument("--name", required=True)
ap.add_argument("--country", default=""); ap.add_argument("--category", default="F1"); ap.add_argument("--length", type=float, default=0)
ap.add_argument("--pit-side", default="right"); ap.add_argument("--pit-limit", type=float, default=80); ap.add_argument("--reverse", action="store_true")
ap.add_argument("--night", action="store_true"); ap.add_argument("--smooth", type=int, default=5); ap.add_argument("--out", default=None)
a = ap.parse_args(); ll = []
if a.src.lower().endswith(".gpx"):
    for e in ET.parse(a.src).iter():
        if e.tag.endswith("trkpt") or e.tag.endswith("rtept"):
            z = next((float(c.text) for c in e if c.tag.endswith("ele")), 0.0); ll.append((float(e.get("lat")), float(e.get("lon")), z))
elif a.src.lower().endswith((".geojson", ".json")):
    g = json.load(open(a.src)); f = g["features"][0]["geometry"] if g.get("type") == "FeatureCollection" else g.get("geometry", g)
    co = f["coordinates"]; co = co[0] if f["type"] == "MultiLineString" else co
    ll = [(c[1], c[0], c[2] if len(c) > 2 else 0.0) for c in co]
else:
    for r in csv.reader(open(a.src)):
        try: ll.append((float(r[0]), float(r[1]), float(r[2]) if len(r) > 2 else 0.0))
        except ValueError: pass
if len(ll) > 2 and abs(ll[0][0] - ll[-1][0]) + abs(ll[0][1] - ll[-1][1]) < 1e-5: ll = ll[:-1]
if a.reverse: ll = ll[::-1]
la0 = sum(p[0] for p in ll) / len(ll); lo0 = sum(p[1] for p in ll) / len(ll); R = 6371008.8
pts = [[round(R * math.cos(math.radians(la0)) * math.radians(p[1] - lo0), 3), round(R * math.radians(p[0] - la0), 3), round(p[2], 2)] for p in ll]
area = sum(pts[i][0] * pts[(i + 1) % len(pts)][1] - pts[(i + 1) % len(pts)][0] * pts[i][1] for i in range(len(pts))) / 2
cfg = {"id": a.id, "name": a.name, "category": a.category, "country": a.country, "lengthMeters": a.length, "direction": "clockwise" if area < 0 else "anticlockwise",
       "pitSide": a.pit_side, "pitSpeedLimitKph": a.pit_limit, "nightRacing": a.night, "dense": True, "denseSmooth": a.smooth, "baseWidth": 12.0, "straightWidth": 15.0,
       "dataQuality": {"centreline": f"From supplied data file {a.src} (accuracy = accuracy of that file). Widths are NOT from data: set per-circuit values.",
                       "elevation": "From the 'ele' values of the supplied file (GPS elevation is noisy; prefer a DEM).", "widths": "ASSUMED 12/15 m",
                       "pitLane": "ASSUMED geometry on the configured side", "cornersSectorsDrs": "Corners auto-detected from curvature (names/numbers unverified); sectors in thirds; DRS = two longest straights"},
       "points": pts}
out = a.out or f"{a.id}.config.json"; json.dump(cfg, open(out, "w")); print(f"wrote {out}: {len(pts)} points, {cfg['direction']}, first point = start/finish")
