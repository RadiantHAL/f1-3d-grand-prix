#!/usr/bin/env python3
"""build_all.py [outdir]  - for every circuit in manifest.json with data/<id>.(gpx|geojson|csv) (or its sameAs source): config -> GLB + collision + metadata + validation.
Circuits without data are SKIPPED (never faked). Output: <outdir>/<f1|gt>/<id>.glb ... and <outdir>/BUILD_REPORT.md"""
import json, os, subprocess, sys
M = json.load(open("manifest.json"))["circuits"]; out = sys.argv[1] if len(sys.argv) > 1 else "out"; rows = []
os.makedirs(f"{out}/_cfg", exist_ok=True)
def find(stem):
    for ext in (".gpx", ".geojson", ".csv"):
        p = f"data/{stem}{ext}"
        if os.path.exists(p): return p
for e in M:
    cat = e["category"]
    cid = e["id"]
    src = find(cid) or find(e.get("sameAs", cid))
    if not src: rows.append((cat, cid, "SKIPPED", "no data file in data/")); continue
    cfg = f"{out}/_cfg/{cat}_{cid}.config.json"
    cmd = [sys.executable, "gpx_to_config.py", src, "--id", cid, "--name", e["name"], "--country", e["country"], "--category", cat.upper(),
           "--length", str(e["lengthMeters"]), "--pit-side", e["pitSide"], "--out", cfg] + (["--night"] if e["nightRacing"] else [])
    r = subprocess.run(cmd, capture_output=True, text=True)
    if r.returncode: rows.append((cat, cid, "CONFIG ERROR", r.stderr.strip().splitlines()[-1])); continue
    r = subprocess.run([sys.executable, "gen_track.py", cfg, f"{out}/{cat}"], capture_output=True, text=True)
    fails = [l for l in r.stdout.splitlines() if l.startswith("[FAIL]")]
    rows.append((cat, cid, "OK" if "RESULT: VALID" in r.stdout else "CHECKS FAILED", "; ".join(fails) or (r.stderr.strip().splitlines()[-1] if r.returncode else "")))
rep = ["# Build report", "", "| category | circuit | status | notes |", "|---|---|---|---|"] + [f"| {a} | {b} | {c} | {d} |" for a, b, c, d in rows]
open(f"{out}/BUILD_REPORT.md", "w").write("\n".join(rep)); print("\n".join(rep))
