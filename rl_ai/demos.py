"""Load recorded human laps, or generate stand-in laps from the scripted expert."""
from __future__ import annotations

import argparse
import json
from pathlib import Path
from typing import Dict, List

from .config import CATEGORIES, SCHEMA_VERSION, obs_dim_for
from .sim_env import Sim, build_sim

MIN_HUMAN_LAPS = 15


def load_laps(folder: Path, category: str) -> List[Dict]:
    laps: List[Dict] = []
    for path in sorted(folder.glob("*.jsonl")):
        for line in path.read_text(encoding="utf-8").splitlines():
            if not line.strip():
                continue
            lap = json.loads(line)
            cls = "f1" if category == "nascar" else category
            if lap.get("schemaVersion") != SCHEMA_VERSION or lap.get("category") != cls:
                continue
            # NASCAR shares the f1 car class; its models are told apart by track id.
            if cls == "f1" and str(lap["trackId"]).startswith("nascar_") != (category == "nascar"):
                continue
            expected_obs = obs_dim_for(category)
            if lap["samples"] and len(lap["samples"][0]["o"]) == expected_obs:
                laps.append(lap)
    return laps


def best_lap_times(laps: List[Dict]) -> Dict[str, float]:
    best: Dict[str, float] = {}
    for lap in laps:
        if lap["source"] == "human":
            best[lap["trackId"]] = min(lap["lapTime"], best.get(lap["trackId"], 1e9))
    return best


def main() -> None:
    p = argparse.ArgumentParser(description="Generate scripted-expert demonstration laps.")
    p.add_argument("--category", choices=CATEGORIES, default="f1")
    p.add_argument("--laps-per-track", type=int, default=8)
    p.add_argument("--out", default="rl_ai/laps")
    args = p.parse_args()
    build_sim()
    sim = Sim()
    laps = sim.call("record", category=args.category, laps=args.laps_per_track)["laps"]
    sim.close()
    out = Path(args.out) / f"expert_{args.category}.jsonl"
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text("".join(json.dumps(l) + "\n" for l in laps), encoding="utf-8")
    print(f"Wrote {len(laps)} clean laps to {out}")


if __name__ == "__main__":
    main()
