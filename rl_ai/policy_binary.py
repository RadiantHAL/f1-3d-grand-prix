"""Browser policy format: policy_weights.bin + policy_meta.json.

The .bin holds every linear layer's weight matrix (row-major) then its bias, as
little-endian Float32. The meta file holds everything else, with each linear layer
reduced to its shape. Standard library only.

Convert exported JSON weights:  python3 rl_ai/policy_binary.py public/models/ai
"""
from __future__ import annotations

import json
import struct
import sys
from pathlib import Path


def write_policy(payload: dict, out_dir: Path) -> None:
    values: list[float] = []
    layers = []
    for layer in payload["layers"]:
        if layer["type"] != "linear":
            layers.append(layer)
            continue
        weight, bias = layer["weight"], layer["bias"]
        cols = len(weight[0])
        if len(weight) != len(bias) or any(len(row) != cols for row in weight):
            raise ValueError("ragged linear layer")
        for row in weight:
            values.extend(row)
        values.extend(bias)
        layers.append({"type": "linear", "in": cols, "out": len(bias)})
    out_dir = Path(out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)
    (out_dir / "policy_weights.bin").write_bytes(struct.pack(f"<{len(values)}f", *values))
    meta = {**payload, "dtype": "float32", "layers": layers}
    (out_dir / "policy_meta.json").write_text(json.dumps(meta, separators=(",", ":")) + "\n", encoding="utf-8")


def main(root: str) -> None:
    found = sorted(Path(root).rglob("policy_weights.json"))
    if not found:
        sys.exit(f"no policy_weights.json under {root}")
    for path in found:
        write_policy(json.loads(path.read_text(encoding="utf-8")), path.parent)
        print(f"{path} -> policy_weights.bin ({(path.parent / 'policy_weights.bin').stat().st_size} bytes)")


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else "public/models/ai")
