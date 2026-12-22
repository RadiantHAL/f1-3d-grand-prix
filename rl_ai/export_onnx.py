"""Export trained PyTorch policy weights to ONNX and browser-native JSON."""
from __future__ import annotations

import argparse
import json
from pathlib import Path
from typing import Dict, List

import torch

from .config import ACTION_DIM, OBS_DIM, VehicleCategory
from .ppo import RacingActorCritic


def export_policy_to_json(policy: RacingActorCritic, category: VehicleCategory, version: str, out_path: Path) -> None:
    layers: List[Dict[str, object]] = []
    for mod in policy.actor_net:
        if isinstance(mod, torch.nn.Linear):
            layers.append(
                {
                    "type": "linear",
                    "weight": mod.weight.detach().cpu().tolist(),
                    "bias": mod.bias.detach().cpu().tolist(),
                }
            )
        elif isinstance(mod, torch.nn.Tanh):
            layers.append({"type": "tanh"})

    payload = {
        "schemaVersion": 1,
        "category": category,
        "version": version,
        "obsDim": OBS_DIM,
        "actionDim": ACTION_DIM,
        "layers": layers,
    }
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(json.dumps(payload), encoding="utf-8")


def export_policy_to_onnx(policy: RacingActorCritic, out_path: Path) -> None:
    policy.eval()
    dummy = torch.zeros(1, OBS_DIM, dtype=torch.float32)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    torch.onnx.export(
        policy.actor_net,
        dummy,
        str(out_path),
        input_names=["observation"],
        output_names=["action"],
        dynamic_axes={"observation": {0: "batch"}, "action": {0: "batch"}},
        opset_version=17,
        dynamo=False,
    )


def main() -> None:
    parser = argparse.ArgumentParser(description="Export trained Autonomous Racing AI checkpoint.")
    parser.add_argument("--checkpoint", required=True, help="Path to .pt checkpoint")
    parser.add_argument("--category", choices=["f1", "gt", "rally", "nascar"], default="f1")
    parser.add_argument("--version", default="v1")
    parser.add_argument("--out-dir", default="public/models/ai")
    args = parser.parse_args()

    ckpt = torch.load(args.checkpoint, map_location="cpu")
    hidden = int(ckpt.get("hidden_size", 128))
    policy = RacingActorCritic(OBS_DIM, ACTION_DIM, hidden_size=hidden)
    policy.load_state_dict(ckpt["policy_state_dict"])
    policy.eval()

    out_dir = Path(args.out_dir) / args.category
    export_policy_to_onnx(policy, out_dir / "policy.onnx")
    export_policy_to_json(policy, args.category, args.version, out_dir / "policy_weights.json")

    # Numerical parity check: PyTorch actor_net vs exported JSON weights
    import numpy as np
    test_obs = np.linspace(-0.5, 0.5, OBS_DIM, dtype=np.float32)
    with torch.no_grad():
        pt_out = policy.actor_net(torch.as_tensor(test_obs).unsqueeze(0)).squeeze(0).numpy()
    jdata = json.loads((out_dir / "policy_weights.json").read_text(encoding="utf-8"))
    cur = test_obs.copy()
    for layer in jdata["layers"]:
        if layer["type"] == "linear":
            w = np.asarray(layer["weight"], dtype=np.float32)
            b = np.asarray(layer["bias"], dtype=np.float32)
            cur = w @ cur + b
        elif layer["type"] == "tanh":
            cur = np.tanh(cur)
    max_diff = float(np.max(np.abs(pt_out - cur)))
    assert max_diff < 1e-5, f"Parity check failed: max_diff={max_diff}"
    print(f"Exported ONNX + JSON policy for {args.category} ({args.version}) -> {out_dir} | parity max_diff={max_diff:.2e}")


if __name__ == "__main__":
    main()
