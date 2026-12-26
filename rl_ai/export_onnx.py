"""Export to policy.onnx + policy_weights.bin/policy_meta.json and verify both in the real game code."""
from __future__ import annotations

import argparse
import json
from pathlib import Path

import numpy as np
import torch

from .config import ACTION_DIM, CATEGORIES, CONT_DIM, OBS_DIM, SCHEMA_VERSION, PPOConfig, obs_dim_for
from .policy_binary import write_policy
from .ppo import RacingActorCritic, TanhHead
from .sim_env import Sim, build_sim


def weights_payload(model: RacingActorCritic, category: str, version: str) -> dict:
    layers = []
    for mod in model.actor_net:
        if isinstance(mod, torch.nn.Linear):
            layers.append({
                "type": "linear",
                "weight": [[round(v, 6) for v in row] for row in mod.weight.detach().tolist()],
                "bias": [round(v, 6) for v in mod.bias.detach().tolist()],
            })
        elif isinstance(mod, TanhHead):
            layers.append({"type": "tanh_head", "n": CONT_DIM})
        else:
            layers.append({"type": "tanh"})
    payload = {
        "schemaVersion": SCHEMA_VERSION,
        "category": category,
        "version": version,
        "obsDim": obs_dim_for(category),
        "actionDim": ACTION_DIM,
        "layers": layers,
        "approvedTracks": [],
    }
    if category == "f1":
        payload["difficultyConditioned"] = True
        payload["difficultyFeatureIndex"] = OBS_DIM
        payload["difficultyTiers"] = {
            "easy": 0.0,
            "medium": 0.25,
            "hard": 0.5,
            "expert": 0.75,
            "legend": 1.0,
        }
    return payload


def export_onnx(model: RacingActorCritic, path: Path, obs_dim: int) -> None:
    model.eval()
    path.parent.mkdir(parents=True, exist_ok=True)
    torch.onnx.export(
        model.actor_net, torch.zeros(1, obs_dim), str(path),
        input_names=["observation"], output_names=["action"],
        dynamic_axes={"observation": {0: "batch"}, "action": {0: "batch"}},
        opset_version=17, dynamo=False,
    )


def verify_parity(model: RacingActorCritic, onnx_path: Path, payload: dict, obs_dim: int) -> float:
    import onnx

    onnx.checker.check_model(onnx.load(str(onnx_path)))
    x = np.random.default_rng(0).uniform(-2, 2, (64, obs_dim)).astype(np.float32)
    with torch.no_grad():
        want = model.actor_net(torch.from_numpy(x)).numpy()
    cur = x
    for layer in payload["layers"]:
        if layer["type"] == "linear":
            cur = cur @ np.asarray(layer["weight"], np.float32).T + np.asarray(layer["bias"], np.float32)
        elif layer["type"] == "tanh":
            cur = np.tanh(cur)
        else:
            cur = np.concatenate([np.tanh(cur[:, : layer["n"]]), cur[:, layer["n"]:]], axis=1)
    diff = float(np.abs(cur - want).max())
    try:
        import onnxruntime as ort

        got = ort.InferenceSession(str(onnx_path), providers=["CPUExecutionProvider"]).run(["action"], {"observation": x})[0]
        assert got.shape == (64, ACTION_DIM), f"Unexpected ONNX output shape: {got.shape}"
        diff = float(max(diff, np.abs(got - want).max()))
    except ImportError:
        print("Note: onnxruntime not installed; verified ONNX schema via onnx.checker and matrix parity vs PyTorch.")
    assert diff < 1e-4, f"Export parity failed: {diff}"
    return diff


def approve(game: dict, bench: dict, max_dnf: float) -> list:
    """Tracks where the model is safe alone, quicker than the built-in AI, and no rougher
    than it in a six-car field (one contact of slack, since the samples are small)."""
    out = []
    for track, r in game.items():
        builtin = bench[track]["builtin"]
        ai, base = r["race"], r["builtinRace"]
        slack = 100.0 / max(1.0, ai["km"])
        if (r["bestLap"] and (builtin is None or r["bestLap"] < builtin)
                and r["soloCrashRate"] <= max_dnf
                and ai["incidentsPer100km"] <= base["incidentsPer100km"] + slack
                and ai["redFlagsPer100km"] <= base["redFlagsPer100km"] + slack
                and ai["offRoadTimeShare"] <= base["offRoadTimeShare"] + 0.01):
            out.append(track)
    return out


def main() -> None:
    p = argparse.ArgumentParser(description="Export a trained policy.")
    p.add_argument("--category", choices=CATEGORIES, default="f1")
    p.add_argument("--checkpoint", default=None)
    p.add_argument("--version", default="v3")
    p.add_argument("--out-dir", default="public/models/ai")
    args = p.parse_args()

    obs_dim = obs_dim_for(args.category)
    model = RacingActorCritic(PPOConfig().hidden_size, obs_dim=obs_dim)
    ckpt = args.checkpoint or f"rl_ai/models/{args.category}/best.pt"
    if not Path(ckpt).exists():
        ckpt = f"rl_ai/models/{args.category}/fallback.pt"
        print(f"WARNING: no checkpoint passed the DNF gate; exporting {ckpt}.")
    model.load_state_dict(torch.load(ckpt, map_location="cpu")["state_dict"])
    out = Path(args.out_dir) / args.category
    payload = weights_payload(model, args.category, args.version)
    export_onnx(model, out / "policy.onnx", obs_dim)
    diff = verify_parity(model, out / "policy.onnx", payload, obs_dim)

    build_sim()
    sim = Sim()
    bench = sim.call("benchmark", category=args.category)["tracks"]
    game = sim.call("gameEvaluate", category=args.category, weights=payload, tracks=[])["tracks"]
    sim.close()
    payload["approvedTracks"] = approve(game, bench, PPOConfig().max_dnf)
    write_policy(payload, out)

    report = {t: {**{k: v for k, v in r.items() if k != "trace"}, "builtinLap": bench[t]["builtin"],
                  "expertLap": bench[t]["expert"], "approved": t in payload["approvedTracks"]}
              for t, r in game.items()}
    run_dir = Path("rl_ai/runs") / args.category
    run_dir.mkdir(parents=True, exist_ok=True)
    (run_dir / "game_eval.json").write_text(json.dumps(report, indent=1), encoding="utf-8")
    for t, r in report.items():
        ai, base = r["race"], r["builtinRace"]
        print(f"{t:22s} lap={r['bestLap'] and round(r['bestLap'], 2)} builtin={r['builtinLap'] and round(r['builtinLap'], 2)} "
              f"solo-crash={100 * r['soloCrashRate']:.0f}% | pack incidents/100km {ai['incidentsPer100km']:.1f} vs {base['incidentsPer100km']:.1f}, "
              f"red {ai['redFlagsPer100km']:.1f} vs {base['redFlagsPer100km']:.1f}, off-road time "
              f"{100 * ai['offRoadTimeShare']:.1f}% vs {100 * base['offRoadTimeShare']:.1f}% {'APPROVED' if r['approved'] else 'held back'}")
    print(f"Exported {out} (parity max diff {diff:.1e}); approved on {len(payload['approvedTracks'])}/{len(report)} tracks")


if __name__ == "__main__":
    main()
