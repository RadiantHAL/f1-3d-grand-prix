"""Shared configuration, paths, coordinate transforms, and QA budgets for the track engine."""
import hashlib
from pathlib import Path

BLENDER_DIR = Path(__file__).resolve().parent
ROOT_DIR = BLENDER_DIR.parent
TRACK_DATA_DIR = ROOT_DIR / "track_data"
PROPS_DIR = ROOT_DIR / "public" / "models" / "props"
TRACKS_OUT_DIR = ROOT_DIR / "public" / "models" / "tracks"

# Performance QA budgets (Master Brief section 15)
MAX_CIRCUIT_GLB_MB = 12.0
MAX_CIRCUIT_TRIS = 120000
MAX_CHUNK_GLB_MB = 4.0
LENGTH_TOLERANCE_PCT = 2.0
MAX_GRADE_PCT = 22.0


def blender_to_three(x: float, y: float, z: float) -> list[float]:
    """Convert Blender Z-up (x=East, y=North, z=Up) to glTF/Three.js Y-up (x, y=Up, z=-North)."""
    return [round(float(x), 3), round(float(z), 3), round(float(-y), 3)]


def deterministic_seed(track_id: str) -> int:
    digest = hashlib.sha256(track_id.encode("utf-8")).digest()
    return int.from_bytes(digest[:4], "big")


def default_output_dir(data: dict) -> Path:
    categories = [c.upper() for c in data.get("categories", ["F1"])]
    if "RALLY" in categories:
        country = data.get("country", "unknown").lower().replace(" ", "_")
        return TRACKS_OUT_DIR / "rally" / country / data["id"]
    if "GT" in categories and "F1" not in categories:
        return TRACKS_OUT_DIR / "gt" / data["id"]
    return TRACKS_OUT_DIR / "f1" / data["id"]
