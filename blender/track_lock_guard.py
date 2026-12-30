#!/usr/bin/env python3
"""Track Lock & Regression Guard for Blender track builders.

Reads `blender/track_locks.json` and skips any locked track unless explicitly
overridden via `--force <trackId>` (or `--force a,b` / `--force all`).
"""
from __future__ import annotations

import json
import sys
from pathlib import Path
from typing import Iterable

SCRIPT_DIR = Path(__file__).resolve().parent
LOCKS_PATH = SCRIPT_DIR / "track_locks.json"


def load_locks(path: Path = LOCKS_PATH) -> dict:
    if not path.exists():
        return {"version": 1, "tracks": {}}
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
        if isinstance(data, dict) and isinstance(data.get("tracks"), dict):
            return data
    except Exception as exc:
        print(f"[TRACK LOCK WARNING] Could not read {path}: {exc}", flush=True)
    return {"version": 1, "tracks": {}}


def is_track_locked(track_id: str, path: Path = LOCKS_PATH) -> bool:
    data = load_locks(path)
    entry = data.get("tracks", {}).get(track_id)
    if isinstance(entry, dict):
        return bool(entry.get("locked", False))
    return False


def parse_force_tracks(argv: Iterable[str] | None = None) -> set[str]:
    """Parse `--force <id>`, `--force a,b`, `--force=id`, or `--force all`."""
    if argv is None:
        raw = list(sys.argv[1:])
    else:
        raw = list(argv)
    if "--" in raw:
        raw = raw[raw.index("--") + 1 :]
    forced: set[str] = set()
    i = 0
    while i < len(raw):
        arg = raw[i]
        if arg == "--force":
            if i + 1 < len(raw) and not raw[i + 1].startswith("-"):
                for part in raw[i + 1].split(","):
                    p = part.strip()
                    if p:
                        forced.add(p)
                i += 2
                continue
            else:
                forced.add("all")
        elif arg.startswith("--force="):
            val = arg.split("=", 1)[1].strip()
            for part in val.split(","):
                p = part.strip()
                if p:
                    forced.add(p)
        i += 1
    return forced


def parse_track_filter(argv: Iterable[str] | None = None) -> set[str] | None:
    """Parse optional `--tracks id1,id2` or `--track id` filter."""
    if argv is None:
        raw = list(sys.argv[1:])
    else:
        raw = list(argv)
    if "--" in raw:
        raw = raw[raw.index("--") + 1 :]
    selected: set[str] = set()
    i = 0
    while i < len(raw):
        arg = raw[i]
        if arg in ("--tracks", "--track") and i + 1 < len(raw):
            for part in raw[i + 1].split(","):
                p = part.strip()
                if p:
                    selected.add(p)
            i += 2
            continue
        elif arg.startswith("--tracks=") or arg.startswith("--track="):
            val = arg.split("=", 1)[1].strip()
            for part in val.split(","):
                p = part.strip()
                if p:
                    selected.add(p)
        i += 1
    return selected if selected else None


def check_can_build(track_id: str, force_tracks: set[str] | None = None) -> bool:
    """Return True if track may be built, or log `[SKIPPED - LOCKED] <id>` and return False."""
    if not is_track_locked(track_id):
        return True
    forced = force_tracks or set()
    if "all" in forced or track_id in forced:
        print(f"[FORCE REBUILD] {track_id} (lock overridden via --force)", flush=True)
        return True
    print(f"[SKIPPED - LOCKED] {track_id}", flush=True)
    return False
