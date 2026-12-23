# Circuit pipeline (48 circuits: 24 F1 + 24 GT)
1. On a machine with internet:  python3 fetch_osm.py [--elevation] [ids...]   -> data/<id>.gpx (OSM ODbL; verify each; failures are listed)
   Or drop your own data/<id>.gpx|.geojson|.csv (lat,lon[,ele]); first point = start/finish.
2. python3 build_all.py out        -> out/f1/<id>.glb, <id>_collision.glb, <id>.json, <id>.validation.txt; out/BUILD_REPORT.md
3. Copy out/f1, out/gt to /public/models/tracks/. Load with loadTrack.ts (see ../monza).
Notes: manifest lengths/night flags/pit sides are from memory - verify. GT circuits with sameAs reuse the F1 centreline (no alternate GT configurations yet).
Auto-detected corners are unnamed; sectors are thirds; DRS = two longest straights; widths/pit geometry are assumptions (see dataQuality in each JSON).
Missing vs spec: rally stages (need DEM terrain pipeline), night lighting/weather, texture maps, LOD, instancing, Blender source files.

## Build targets

`blender/build_all.py` is the one entry point for every asset build. Run
`python3 blender/build_all.py --help` for the targets (circuits, props, pitstop,
garage, tracks, nascar, collision, vehicles). Superseded scripts are in
`blender/archive/`.

## Vehicle specs

Edit `blender/specs/{f1,gt,endurance,rally}.json`. Each entry has a `phase` (the
`--phase` group in `build_vehicles.py`). `vehicle_config.py` defines the fields and
their defaults and loads these files.
