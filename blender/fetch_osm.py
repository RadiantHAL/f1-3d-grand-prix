#!/usr/bin/env python3
"""fetch_osm.py [--elevation] [ids...]  - run on YOUR machine (needs internet). Downloads OpenStreetMap raceway ways per manifest osmName, stitches them into the
closed lap closest to the official length (+/-10%), writes data/<id>.gpx. OSM data (c) OpenStreetMap contributors, ODbL: keep attribution.
Check every result: OSM may hold several layouts/pit lanes. Circuits where no closed lap matches are reported, not guessed."""
import json, math, sys, os, time, urllib.request, urllib.parse
API = "https://overpass-api.de/api/interpreter"
def to_m(p, la0): return (math.radians(p[1]) * 6371008.8 * math.cos(math.radians(la0)), math.radians(p[0]) * 6371008.8)
def plen(pts, la0): m = [to_m(p, la0) for p in pts]; return sum(math.dist(m[i], m[i + 1]) for i in range(len(m) - 1))
def stitch(ways, expected, tol=6.0):
    """ways: list of [(lat,lon),...]. Returns best closed chain (list of points) or None."""
    if not ways: return None
    la0 = ways[0][0][0]; best = None
    for seed in range(len(ways)):
        chain = list(ways[seed]); used = {seed}
        while True:
            if math.dist(to_m(chain[0], la0), to_m(chain[-1], la0)) < tol and len(chain) > 3: break
            end = to_m(chain[-1], la0); cand = None
            for j, w in enumerate(ways):
                if j in used: continue
                for rev in (False, True):
                    ww = w[::-1] if rev else w
                    d = math.dist(end, to_m(ww[0], la0))
                    if d < tol and (cand is None or d < cand[0]): cand = (d, j, ww)
            if not cand: break
            used.add(cand[1]); chain += cand[2][1:]
        if math.dist(to_m(chain[0], la0), to_m(chain[-1], la0)) < tol and len(chain) > 3:
            L = plen(chain, la0)
            if abs(L - expected) / expected < 0.10 and (best is None or abs(L - expected) < best[0]): best = (abs(L - expected), chain, L)
    return best
def fetch(regex):
    q = f'[out:json][timeout:90];(way["highway"="raceway"]["name"~"{regex}",i];way["leisure"="track"]["sport"~"motor"]["name"~"{regex}",i];);out geom;'
    req = urllib.request.Request(API, urllib.parse.urlencode({"data": q}).encode(), {"User-Agent": "track-pipeline/1.0"})
    js = json.load(urllib.request.urlopen(req, timeout=120))
    return [[(g["lat"], g["lon"]) for g in e["geometry"]] for e in js.get("elements", []) if e.get("geometry")]
def elevations(pts):
    out = []
    for i in range(0, len(pts), 100):
        b = pts[i:i + 100]; body = json.dumps({"locations": [{"latitude": a, "longitude": o} for a, o in b]}).encode()
        r = json.load(urllib.request.urlopen(urllib.request.Request("https://api.open-elevation.com/api/v1/lookup", body, {"Content-Type": "application/json"}), timeout=60))
        out += [x["elevation"] for x in r["results"]]; time.sleep(1)
    return out
def main():
    want_ele = "--elevation" in sys.argv; ids = [a for a in sys.argv[1:] if not a.startswith("--")]
    os.makedirs("data", exist_ok=True)
    for e in json.load(open("manifest.json"))["circuits"]:
        if e.get("sameAs") or (ids and e["id"] not in ids) or os.path.exists(f"data/{e['id']}.gpx"): continue
        try: ways = fetch(e["osmName"])
        except Exception as ex: print(f"{e['id']}: fetch failed ({ex})"); continue
        r = stitch(ways, e["lengthMeters"])
        if not r: print(f"{e['id']}: {len(ways)} ways found, NO closed lap within 10% of {e['lengthMeters']} m -> supply data/{e['id']}.gpx manually"); continue
        _, chain, L = r; ele = elevations(chain) if want_ele else [0] * len(chain)
        with open(f"data/{e['id']}.gpx", "w") as f:
            f.write('<?xml version="1.0"?><gpx version="1.1" creator="fetch_osm"><trk><name>%s (OSM ODbL)</name><trkseg>' % e["name"])
            for (la, lo), z in zip(chain, ele): f.write(f'<trkpt lat="{la}" lon="{lo}"><ele>{z}</ele></trkpt>')
            f.write("</trkseg></trk></gpx>")
        print(f"{e['id']}: OK, {L:.0f} m vs official {e['lengthMeters']} m")
        time.sleep(2)
if __name__ == "__main__": main()
