#!/usr/bin/env python3
"""Single entry point for the asset builds.

    python3 blender/build_all.py <target> [options]

Targets (and the script each one runs):
  circuits [outdir]  manifest.json circuits with data files -> outdir (default "out")
                     (gpx_to_config.py + gen_track.py, pure Python). The default target.
  props [--install]  trackside props (build_tracks.py)
  pitstop [--install] pit gantry, wall pod, equipment, crew (build_pitstop.py)
  garage             pit_garage and track_gantry, written to public/ (generate_assets.py)
  tracks             F1 and rally track folders from track_data/ (track_builder.py)
  nascar [args]      NASCAR tracks, written to public/ (build_nascar_tracks.py);
                     all of them, or e.g. --category road
  collision          re-export collision meshes only (build_collision.py)
  vehicles [args]    vehicle models; args go to build_vehicles.py, e.g. --all-f1

props and pitstop write to blender/output_models/; --install also copies the
files the game ships into public/models/.

bpy targets run with this Python (pip "bpy"); set BLENDER=/path/to/blender to use
a Blender install instead.
"""
import json
import os
import shutil
import subprocess
import sys
import time
from pathlib import Path

HERE = Path(__file__).resolve().parent
if str(HERE) not in sys.path:
    sys.path.insert(0, str(HERE))
from track_lock_guard import check_can_build, parse_force_tracks  # noqa: E402
ROOT = HERE.parent
OUTPUT = HERE / "output_models"
MODELS = ROOT / "public" / "models"

# Only these are copied: build_tracks.py and build_pitstop.py also emit pit_garage,
# track_gantry and pit_building variants that the game does not use.
INSTALL = {
    "props": {f"{n}.glb": f"props/{n}.glb" for n in (
        "grandstand", "tyre_wall", "braking_board", "drs_board", "track_trees",
        "catch_fence", "floodlight_tower")},
    "pitstop": {f"{n}.glb": f"{n}.glb" for n in (
        "pit_gantry", "pit_wall_pod", "pit_crew_figure",
        "pit_equip_front_jack", "pit_equip_rear_jack", "pit_equip_wing_trolley", "pit_equip_tyre_trolley")},
}


def run(script, *args):
    # The bpy scripts only read arguments that follow "--".
    args = ["--", *args] if args else []
    cmd = [sys.executable, str(HERE / script), *args]
    if os.environ.get("BLENDER"):
        cmd = [os.environ["BLENDER"], "--background", "--python-exit-code", "1",
               "--python", str(HERE / script), *args]
    print("+", " ".join(cmd), flush=True)
    subprocess.run(cmd, cwd=ROOT, check=True)


def compress_new_tracks(since):
    """Draco-compress track meshes written after `since`.

    The bpy pip module has no Draco library and silently exports plain meshes. This
    runs after the build scripts, whose validators re-import what they exported.
    """
    plain = []
    for path in (MODELS / "tracks").rglob("*.glb"):
        if path.stat().st_mtime < since:
            continue
        with path.open("rb") as f:
            header = f.read(20)
            if b"KHR_draco_mesh_compression" not in f.read(int.from_bytes(header[12:16], "little")):
                plain.append(str(path))
    if plain:
        subprocess.run(["node", str(HERE / "compress_glb.mjs"), *plain], cwd=ROOT, check=True)
        print(f"compressed {len(plain)} track meshes")


def install(target):
    for name, dest in INSTALL[target].items():
        shutil.copyfile(OUTPUT / name, MODELS / dest)
        print(f"installed public/models/{dest}")


def circuits(out):
    """Circuits without data are SKIPPED (never faked). Writes <out>/BUILD_REPORT.md."""
    out = Path(out).resolve()
    manifest = json.loads((HERE / "manifest.json").read_text(encoding="utf-8"))["circuits"]
    (out / "_cfg").mkdir(parents=True, exist_ok=True)
    rows = []

    def find(stem):
        for ext in (".gpx", ".geojson", ".csv"):
            path = HERE / "data" / f"{stem}{ext}"
            if path.exists():
                return path
        return None

    def python(script, *args):
        return subprocess.run([sys.executable, str(HERE / script), *args],
                              cwd=HERE, capture_output=True, text=True)

    for e in manifest:
        cat, cid = e["category"], e["id"]
        src = find(cid) or find(e.get("sameAs", cid))
        if not src:
            rows.append((cat, cid, "SKIPPED", "no data file in data/"))
            continue
        cfg = str(out / "_cfg" / f"{cat}_{cid}.config.json")
        r = python("gpx_to_config.py", str(src), "--id", cid, "--name", e["name"],
                   "--country", e["country"], "--category", cat.upper(),
                   "--length", str(e["lengthMeters"]), "--pit-side", e["pitSide"],
                   "--out", cfg, *(["--night"] if e["nightRacing"] else []))
        if r.returncode:
            rows.append((cat, cid, "CONFIG ERROR", r.stderr.strip().splitlines()[-1]))
            continue
        r = python("gen_track.py", cfg, str(out / cat))
        fails = [line for line in r.stdout.splitlines() if line.startswith("[FAIL]")]
        rows.append((cat, cid, "OK" if "RESULT: VALID" in r.stdout else "CHECKS FAILED",
                     "; ".join(fails) or (r.stderr.strip().splitlines()[-1] if r.returncode else "")))
    report = ["# Build report", "", "| category | circuit | status | notes |", "|---|---|---|---|"]
    report += [f"| {a} | {b} | {c} | {d} |" for a, b, c, d in rows]
    (out / "BUILD_REPORT.md").write_text("\n".join(report), encoding="utf-8")
    print("\n".join(report))


def main(argv):
    targets = ("circuits", "props", "pitstop", "garage", "tracks", "nascar", "collision", "vehicles")
    if argv[:1] in (["-h"], ["--help"]):
        print(__doc__)
        return
    # `build_all.py [outdir]` still means the circuit build.
    target, args = (argv[0], argv[1:]) if argv and argv[0] in targets else ("circuits", argv)
    if target == "circuits":
        if len(args) > 1 or (args and args[0].startswith("-")):
            sys.exit(__doc__)
        circuits(args[0] if args else "out")
    elif target in INSTALL:
        if args not in ([], ["--install"]):
            sys.exit(__doc__)
        if target == "props":
            run("build_tracks.py")
        else:
            run("build_pitstop.py", "--skip-garage")
        if args:
            install(target)
    elif target in ("tracks", "nascar"):
        since = time.time() - 1
        force_tracks = parse_force_tracks(args)
        if target == "nascar":
            run("build_nascar_tracks.py", *(args or ["--all"]))
        else:
            # Allow only --force [<id>|all] or --force=<id> for tracks target
            idx = 0
            while idx < len(args):
                if args[idx] == "--force":
                    idx += 2 if (idx + 1 < len(args) and not args[idx + 1].startswith("-")) else 1
                elif args[idx].startswith("--force="):
                    idx += 1
                else:
                    sys.exit(__doc__)
            for data in sorted((ROOT / "track_data").glob("*.json")):
                # NASCAR tracks share track_data/ but have their own target.
                if "NASCAR" not in json.loads(data.read_text(encoding="utf-8")).get("categories", []):
                    if not check_can_build(data.stem, force_tracks):
                        continue
                    run("track_builder.py", "--track", data.stem)
        compress_new_tracks(since)
    elif target == "vehicles":
        run("build_vehicles.py", *args)
    elif args:
        sys.exit(__doc__)
    elif target == "garage":
        run("generate_assets.py")
    else:
        run("build_collision.py")


if __name__ == "__main__":
    main(sys.argv[1:])
