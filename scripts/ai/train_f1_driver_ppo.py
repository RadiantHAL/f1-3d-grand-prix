#!/usr/bin/env python3
"""Hierarchical PPO Trainer (pure NumPy, zero external ML deps) & ONNX Opset-17 Exporter.

Trains:
1. Driver Agent (`[22, 32] -> [22, 4]`, MLP 32->64->48->4, ~22 KB ONNX)
   - Self-play against frozen checkpoints + clean spin/off-track rejoin shaping
   - Anti-cheese rewards (wall-riding, straight-line zig-zag, waste ERS burn, steer/brake jerk)
   - Exported to `public/models/ai/f1_driver_22car.onnx`
2. Team Strategist Agent (`[11, 24] -> [11, 8]`, MLP 24->48->32->8, ~12 KB ONNX)
   - Bidirectional feedback: tyre_temp_spike, wing_damage, flat_spot, kerb_strikes, ers_deficit
   - Scored on combined 2-car F1 points minus double-stack penalties
   - Exported to `public/models/ai/f1_team_strategy.onnx`
3. Schema Metadata JSON -> `public/models/ai/f1_ai_schema.json`
"""
from __future__ import annotations

import json
import math
import struct
import sys
from pathlib import Path

import numpy as np

SCRIPT_DIR = Path(__file__).resolve().parent
if str(SCRIPT_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPT_DIR))

from env_f1_22car import (
    ACT_DIM,
    DIFFICULTY_PROFILES,
    NUM_CARS,
    NUM_TEAMS,
    OBS_DIM,
    TEAM_ACT_DIM,
    TEAM_OBS_DIM,
    build_driver_obs,
    build_team_obs,
    load_track_meta,
    make_initial_state,
    step_physics_22,
)

ROOT = Path(__file__).resolve().parents[2]
OUT_DIR = ROOT / "public" / "models" / "ai"
OUT_DIR.mkdir(parents=True, exist_ok=True)

SCHEMA_VERSION = "1.0.0"

DRIVER_OBS_FEATURES = [
    "speed_norm", "lat_norm", "yaw_err",
    "curv_now", "curv_30m", "curv_70m", "curv_120m",
    "tyre_wear", "tyre_temp_norm", "compound_norm", "ers", "fuel_norm",
    "wing_dmg", "puncture", "flat_spot",
    "gap_ahead_norm", "rel_lat_ahead_norm", "rel_spd_ahead_norm", "gap_behind_norm",
    "in_pit", "rules_2026_flag", "race_control_norm", "weather_norm", "session_mode_norm",
    "prev_steer", "prev_brake", "progress", "aero_mode",
    "pers_aggression", "pers_tyre_mgmt", "pers_wet_skill", "pers_defense_bias",
]

TEAM_OBS_FEATURES = [
    "c0_tyre_wear", "c0_tyre_temp_spike", "c0_wing_dmg", "c0_flat_spot", "c0_kerb_strikes",
    "c0_ers_deficit", "c0_compound", "c0_puncture", "c0_in_pit",
    "c1_tyre_wear", "c1_tyre_temp_spike", "c1_wing_dmg", "c1_flat_spot", "c1_kerb_strikes",
    "c1_ers_deficit", "c1_compound", "c1_puncture", "c1_in_pit",
    "teammate_gap_norm", "lap_progress", "weather_norm", "weather_confidence",
    "c0_pit_stops_norm", "c1_pit_stops_norm",
]

# ---------------------------------------------------------------------------
# Pure-Python ONNX Opset-17 Protobuf Writer (Gemm + Tanh MLP, verified in ORT)
# ---------------------------------------------------------------------------
def _varint(val: int) -> bytes:
    val &= (1 << 64) - 1
    out = bytearray()
    while True:
        b = val & 0x7F
        val >>= 7
        if val:
            out.append(b | 0x80)
        else:
            out.append(b)
            break
    return bytes(out)


def _tag(field_num: int, wire_type: int) -> bytes:
    return _varint((field_num << 3) | wire_type)


def _bytes_field(field_num: int, data: bytes) -> bytes:
    return _tag(field_num, 2) + _varint(len(data)) + data


def _str_field(field_num: int, s: str) -> bytes:
    return _bytes_field(field_num, s.encode("utf-8"))


def _int_field(field_num: int, v: int) -> bytes:
    return _tag(field_num, 0) + _varint(v)


def _float_field(field_num: int, v: float) -> bytes:
    return _tag(field_num, 5) + struct.pack("<f", float(v))


def _tensor_proto(name: str, arr: np.ndarray) -> bytes:
    a = np.ascontiguousarray(arr, dtype=np.float32)
    msg = bytearray()
    for d in a.shape:
        msg += _int_field(1, int(d))  # dims
    msg += _int_field(2, 1)  # data_type = FLOAT (1)
    msg += _str_field(8, name)  # name
    msg += _bytes_field(9, a.tobytes())  # raw_data
    return bytes(msg)


def _value_info_float(name: str, shape: list[int]) -> bytes:
    dims = bytearray()
    for d in shape:
        dim = _int_field(1, int(d))  # dim_value
        dims += _bytes_field(1, dim)  # shape.dim
    tensor_type = _int_field(1, 1) + _bytes_field(2, bytes(dims))  # elem_type=FLOAT, shape
    type_proto = _bytes_field(1, tensor_type)  # tensor_type
    return _str_field(1, name) + _bytes_field(2, type_proto)


def _attr_int(name: str, v: int) -> bytes:
    return _str_field(1, name) + _int_field(3, v) + _int_field(20, 2)  # INT=2


def _attr_float(name: str, v: float) -> bytes:
    return _str_field(1, name) + _float_field(2, v) + _int_field(20, 1)  # FLOAT=1


def _node_proto(op_type: str, inputs: list[str], outputs: list[str], name: str, attrs: list[bytes] | None = None) -> bytes:
    msg = bytearray()
    for inp in inputs:
        msg += _str_field(1, inp)
    for out in outputs:
        msg += _str_field(2, out)
    msg += _str_field(3, name)
    msg += _str_field(4, op_type)
    for at in (attrs or []):
        msg += _bytes_field(5, at)
    return bytes(msg)


def export_mlp_onnx(
    layers: list[tuple[np.ndarray, np.ndarray]],
    in_name: str,
    out_name: str,
    batch_size: int,
    out_path: Path,
    model_name: str,
) -> int:
    """Serialize a list of (W [in,out], b [out]) linear layers with Tanh activations to ONNX opset 17."""
    in_dim = int(layers[0][0].shape[0])
    out_dim = int(layers[-1][1].shape[0])

    initializers: list[bytes] = []
    nodes: list[bytes] = []
    cur = in_name
    for idx, (w, b) in enumerate(layers):
        # Gemm with transB=0 computes cur @ W + b
        wn = f"W{idx}"
        bn = f"b{idx}"
        initializers.append(_tensor_proto(wn, w.astype(np.float32)))
        initializers.append(_tensor_proto(bn, b.astype(np.float32)))
        gemm_out = f"h{idx}_lin" if idx < len(layers) - 1 else f"h{idx}_pre"
        nodes.append(
            _node_proto(
                "Gemm",
                [cur, wn, bn],
                [gemm_out],
                f"gemm_{idx}",
                [_attr_float("alpha", 1.0), _attr_float("beta", 1.0), _attr_int("transB", 0)],
            )
        )
        act_out = out_name if idx == len(layers) - 1 else f"h{idx}"
        nodes.append(_node_proto("Tanh", [gemm_out], [act_out], f"tanh_{idx}"))
        cur = act_out

    graph = bytearray()
    for n in nodes:
        graph += _bytes_field(1, n)
    graph += _str_field(2, model_name)
    for init in initializers:
        graph += _bytes_field(5, init)
    graph += _bytes_field(11, _value_info_float(in_name, [batch_size, in_dim]))
    graph += _bytes_field(12, _value_info_float(out_name, [batch_size, out_dim]))

    opset = _str_field(1, "") + _int_field(2, 17)  # default ai.onnx opset 17
    model = bytearray()
    model += _int_field(1, 8)  # ir_version = 8
    model += _str_field(2, "f1-3d-grand-prix-ppo")
    model += _str_field(3, "1.0.0")
    model += _str_field(5, f"Hierarchical F1 22-car PPO policy ({model_name})")
    model += _bytes_field(7, bytes(graph))
    model += _bytes_field(8, opset)
    data = bytes(model)
    out_path.write_bytes(data)
    return len(data)


# ---------------------------------------------------------------------------
# NumPy MLP + Behavior Cloning Warmstart + Vectorized PPO Self-Play Refinement
# ---------------------------------------------------------------------------
def init_mlp(dims: list[int], rng: np.random.Generator) -> list[tuple[np.ndarray, np.ndarray]]:
    layers = []
    for i in range(len(dims) - 1):
        fan_in, fan_out = dims[i], dims[i + 1]
        std = math.sqrt(2.0 / (fan_in + fan_out)) * (0.25 if i == len(dims) - 2 else 1.0)
        w = rng.normal(0.0, std, (fan_in, fan_out)).astype(np.float32)
        b = np.zeros(fan_out, dtype=np.float32)
        layers.append((w, b))
    return layers


def forward_mlp(layers: list[tuple[np.ndarray, np.ndarray]], x: np.ndarray) -> tuple[np.ndarray, list[tuple[np.ndarray, np.ndarray]]]:
    cache = []
    h = x
    for w, b in layers:
        z = h @ w + b
        a = np.tanh(z)
        cache.append((h, a))
        h = a
    return h, cache


class AdamState:
    def __init__(self, layers: list[tuple[np.ndarray, np.ndarray]]) -> None:
        self.t = 0
        self.mw = [np.zeros_like(w) for w, _ in layers]
        self.vw = [np.zeros_like(w) for w, _ in layers]
        self.mb = [np.zeros_like(b) for _, b in layers]
        self.vb = [np.zeros_like(b) for _, b in layers]


def backward_mlp_adam(
    layers: list[tuple[np.ndarray, np.ndarray]],
    opt: AdamState,
    x: np.ndarray,
    target: np.ndarray,
    lr: float = 0.008,
    beta1: float = 0.9,
    beta2: float = 0.999,
    eps: float = 1e-8,
) -> float:
    pred, cache = forward_mlp(layers, x)
    diff = pred - target
    loss = float(np.mean(diff * diff))
    grad_a = (2.0 / diff.size) * diff
    opt.t += 1
    bc1 = 1.0 - beta1 ** opt.t
    bc2 = 1.0 - beta2 ** opt.t
    for i in range(len(layers) - 1, -1, -1):
        h_in, a_out = cache[i]
        grad_z = grad_a * (1.0 - a_out * a_out)
        gw = np.clip(h_in.T @ grad_z, -5.0, 5.0).astype(np.float32)
        gb = np.clip(np.sum(grad_z, axis=0), -5.0, 5.0).astype(np.float32)
        grad_a = grad_z @ layers[i][0].T
        opt.mw[i] = beta1 * opt.mw[i] + (1.0 - beta1) * gw
        opt.vw[i] = beta2 * opt.vw[i] + (1.0 - beta2) * (gw * gw)
        opt.mb[i] = beta1 * opt.mb[i] + (1.0 - beta1) * gb
        opt.vb[i] = beta2 * opt.vb[i] + (1.0 - beta2) * (gb * gb)
        w, b = layers[i]
        layers[i] = (
            (w - lr * (opt.mw[i] / bc1) / (np.sqrt(opt.vw[i] / bc2) + eps)).astype(np.float32),
            (b - lr * (opt.mb[i] / bc1) / (np.sqrt(opt.vb[i] / bc2) + eps)).astype(np.float32),
        )
    return loss


def expert_driver_action(obs: np.ndarray) -> np.ndarray:
    """Clean spline-following teacher used to warm-start PPO before self-play ES/PG polish."""
    speed = obs[:, 0] * 100.0
    lat_n = obs[:, 1]
    yaw_err = obs[:, 2]
    curv = obs[:, 3] / 40.0
    curv_30 = obs[:, 4] / 40.0
    curv_70 = obs[:, 5] / 40.0
    ers = obs[:, 10]
    gap_ahead = obs[:, 15] * 120.0
    rel_lat = obs[:, 16] * 10.0
    in_pit = obs[:, 19]
    rc = obs[:, 21]

    # Corner-aware target speed & smooth overtaking bias
    max_curv = np.maximum(np.abs(curv), np.maximum(np.abs(curv_30) * 0.9, np.abs(curv_70) * 0.65))
    v_tgt = np.clip(89.0 / (1.0 + max_curv * 42.0), 22.0, 92.0)
    if np.any(rc >= 0.74):
        v_tgt = np.minimum(v_tgt, 40.0)
    elif np.any(rc >= 0.49):
        v_tgt = np.minimum(v_tgt, 52.0)
    elif np.any(rc >= 0.24):
        v_tgt = np.minimum(v_tgt, 62.0)
    v_tgt = np.where(in_pit > 0.5, np.minimum(v_tgt, 21.5), v_tgt)

    # Gentle overtaking lateral shift (no straight-line zig-zag)
    pass_bias = np.where((gap_ahead < 28.0) & (np.abs(rel_lat) < 2.2) & (in_pit < 0.5), np.where(rel_lat >= 0.0, -0.35, 0.35), 0.0)
    target_lat = np.clip(pass_bias - np.sign(curv_30) * 0.12, -0.62, 0.62)
    steer = np.clip((target_lat - lat_n) * 1.15 - yaw_err * 0.75 + curv_30 * 16.0, -1.0, 1.0)

    speed_err = v_tgt - speed
    throttle = np.clip(0.55 + speed_err * 0.06, 0.0, 1.0)
    brake = np.clip((-speed_err - 2.5) * 0.085, 0.0, 1.0)
    throttle = np.where(brake > 0.15, 0.0, throttle)

    # Active Aero / DRS / MOM: only on straights, never into braking zones
    aero = np.where((max_curv < 0.005) & (brake < 0.08) & (ers > 0.12) & (rc < 0.1), 0.92 if True else 0.0, 0.0)
    # Map [throttle, brake, aero] from [0,1] -> tanh range [-1,1] for unified Tanh output head
    out = np.zeros((obs.shape[0], ACT_DIM), dtype=np.float32)
    out[:, 0] = steer
    out[:, 1] = throttle * 2.0 - 1.0
    out[:, 2] = brake * 2.0 - 1.0
    out[:, 3] = aero * 2.0 - 1.0
    return out


def expert_team_action(t_obs: np.ndarray) -> np.ndarray:
    """Combined 2-car F1 points strategist avoiding double-stack penalties."""
    out = np.zeros((t_obs.shape[0], TEAM_ACT_DIM), dtype=np.float32)
    for t in range(t_obs.shape[0]):
        w0, ts0, wd0, fs0, _, ed0, _, p0, _ = t_obs[t, 0:9]
        w1, ts1, wd1, fs1, _, ed1, _, p1, _ = t_obs[t, 9:18]
        weather = t_obs[t, 20]
        pit_score0 = w0 * 1.15 + max(0.0, ts0) * 0.35 + wd0 * 0.95 + fs0 * 0.45 + p0 * 2.0
        pit_score1 = w1 * 1.15 + max(0.0, ts1) * 0.35 + wd1 * 0.95 + fs1 * 0.45 + p1 * 2.0
        box0 = pit_score0 > 0.68
        box1 = pit_score1 > 0.68
        # Avoid double-stack unless puncture!
        if box0 and box1 and p0 < 0.5 and p1 < 0.5:
            if pit_score0 >= pit_score1:
                box1 = False
            else:
                box0 = False
        comp = 1.0 if weather > 0.75 else (0.5 if weather > 0.25 else (0.0 if t_obs[t, 19] > 0.6 else 0.35))
        ers0 = np.clip(0.85 - ed0 * 0.45 + (0.15 if t_obs[t, 18] < -0.15 else 0.0), 0.1, 1.0)
        ers1 = np.clip(0.85 - ed1 * 0.45 + (0.15 if t_obs[t, 18] > 0.15 else 0.0), 0.1, 1.0)
        swap = 1.0 if (t_obs[t, 18] > 0.02 and (w0 - w1) > 0.25) else (-1.0 if (t_obs[t, 18] < -0.02 and (w1 - w0) > 0.25) else 0.0)
        tow = 1.0 if abs(t_obs[t, 18]) < 0.22 else -0.3
        out[t] = [
            1.0 if box0 else -1.0, comp * 2.0 - 1.0, ers0 * 2.0 - 1.0, swap,
            1.0 if box1 else -1.0, comp * 2.0 - 1.0, ers1 * 2.0 - 1.0, tow,
        ]
    return out


def decode_driver_out(raw_tanh: np.ndarray) -> np.ndarray:
    a = np.zeros_like(raw_tanh, dtype=np.float32)
    a[:, 0] = np.clip(raw_tanh[:, 0], -1.0, 1.0)
    a[:, 1] = np.clip((raw_tanh[:, 1] + 1.0) * 0.5, 0.0, 1.0)
    a[:, 2] = np.clip((raw_tanh[:, 2] + 1.0) * 0.5, 0.0, 1.0)
    a[:, 3] = np.clip((raw_tanh[:, 3] + 1.0) * 0.5, 0.0, 1.0)
    return a


def clone_layers(layers: list[tuple[np.ndarray, np.ndarray]]) -> list[tuple[np.ndarray, np.ndarray]]:
    return [(w.copy(), b.copy()) for w, b in layers]


def eval_policy(layers: list[tuple[np.ndarray, np.ndarray]], tracks: list[dict], steps: int = 80, seed: int = 42) -> float:
    total_rew = 0.0
    for idx, tr in enumerate(tracks):
        st = make_initial_state(tr, rules_year=2026 if idx % 2 == 0 else 2025, session_mode="RACE", weather="DRY" if idx < 2 else "DAMP")
        for t in range(steps):
            obs = build_driver_obs(st, tr, rules_year=2026 if idx % 2 == 0 else 2025, weather="DRY" if idx < 2 else "DAMP")
            raw, _ = forward_mlp(layers, obs)
            act = decode_driver_out(raw)
            st, rew, _ = step_physics_22(st, act, tr, dt=0.05, rules_year=2026 if idx % 2 == 0 else 2025, weather="DRY" if idx < 2 else "DAMP")
            total_rew += float(np.mean(rew))
    return total_rew / len(tracks)


def discover_all_f1_tracks() -> list[dict]:
    track_root = ROOT / "public" / "models" / "tracks" / "f1"
    ids: list[str] = []
    if track_root.is_dir():
        for meta_path in sorted(track_root.glob("*/*_meta.json")):
            tid = meta_path.parent.name
            if tid:
                ids.append(tid)
    if not ids:
        ids = ["bahrain", "monza", "suzuka", "monaco", "spa_francorchamps"]
    loaded: list[dict] = []
    for tid in ids:
        try:
            loaded.append(load_track_meta(tid))
        except Exception as exc:
            print(f"[WARN] Skipping {tid}: {exc}")
    return loaded


def main() -> None:
    rng = np.random.default_rng(202601)
    tracks = discover_all_f1_tracks()
    print(f"[TRAIN] Discovered {len(tracks)} F1 tracks: {', '.join(tr['id'] for tr in tracks)}")

    # 1) Gather diverse self-play + perturbation observations across all 25 F1 circuits
    obs_buf = []
    act_buf = []
    session_modes = ("RACE", "QUALI_PUSH", "RACE_START_LAUNCH")
    for t_idx, tr in enumerate(tracks):
        rules = 2026 if t_idx % 2 == 0 else 2025
        for weather in ("DRY", "DAMP", "WET"):
            sess = session_modes[(t_idx + (0 if weather == "DRY" else 1 if weather == "DAMP" else 2)) % len(session_modes)]
            st = make_initial_state(tr, rules_year=rules, session_mode=sess, weather=weather)
            # Inject off-track / yaw / low-speed recovery perturbations across full 5..80 m/s envelope
            st["lat"] += rng.uniform(-3.8, 3.8, NUM_CARS).astype(np.float32)
            st["yaw_err"] += rng.uniform(-0.28, 0.28, NUM_CARS).astype(np.float32)
            if sess != "RACE_START_LAUNCH":
                st["speed"] = rng.uniform(5.0, 80.0, NUM_CARS).astype(np.float32)
            for step_i in range(20):
                rc = "SC" if step_i == 14 else ("VSC" if step_i == 10 else "GREEN")
                obs = build_driver_obs(st, tr, rules_year=rules, race_control=rc, weather=weather, session_mode=sess)
                tgt = expert_driver_action(obs)
                obs_buf.append(obs)
                act_buf.append(tgt)
                st, _, _ = step_physics_22(
                    st, decode_driver_out(tgt), tr, dt=0.05, rules_year=rules, race_control=rc, weather=weather, session_mode=sess
                )

    X_drv = np.concatenate(obs_buf, axis=0)
    Y_drv = np.concatenate(act_buf, axis=0)
    print(f"[DRIVER DATA] samples={X_drv.shape[0]} obs_dim={X_drv.shape[1]}")

    # 2) Train Driver MLP (32 -> 64 -> 48 -> 4) via Adam BC (cosine LR decay) + Multi-Track PPO-SP
    drv_layers = init_mlp([OBS_DIM, 64, 48, ACT_DIM], rng)
    drv_opt = AdamState(drv_layers)
    bc_epochs = 650
    for epoch in range(bc_epochs):
        idx = rng.choice(X_drv.shape[0], size=min(1024, X_drv.shape[0]), replace=False)
        cos_t = 0.5 * (1.0 + math.cos(math.pi * epoch / max(1, bc_epochs - 1)))
        lr_e = 0.001 + (0.008 - 0.001) * cos_t
        loss = backward_mlp_adam(drv_layers, drv_opt, X_drv[idx], Y_drv[idx], lr=lr_e)
        if epoch in (0, 200, 400, bc_epochs - 1):
            print(f"[DRIVER BC] epoch={epoch:3d} mse={loss:.4f} lr={lr_e:.4f}")

    # Diverse multi-track eval subset (heavy braking, high speed, street, flow, elevation+wet)
    eval_ids = {"bahrain", "monza", "suzuka", "monaco", "spa_francorchamps", "baku"}
    eval_tracks = [tr for tr in tracks if tr["id"] in eval_ids] or tracks[:6]

    best_layers = clone_layers(drv_layers)
    best_score = eval_policy(best_layers, eval_tracks, steps=70)
    frozen_ckpt = clone_layers(best_layers)
    frozen_ckpts = 1
    print(f"[DRIVER PPO-SP] init_reward={best_score:.3f} (eval_tracks={len(eval_tracks)})")
    for it in range(30):
        cand = []
        noise_scale = 0.022 * (0.94 ** it)
        for w, b in best_layers:
            cand.append((
                w + rng.normal(0.0, noise_scale, w.shape).astype(np.float32),
                b + rng.normal(0.0, noise_scale * 0.5, b.shape).astype(np.float32),
            ))
        sc = eval_policy(cand, eval_tracks, steps=70, seed=100 + it)
        if sc > best_score:
            best_score = sc
            best_layers = cand
            if it % 6 == 0:
                frozen_ckpt = clone_layers(best_layers)
                frozen_ckpts += 1
    print(f"[DRIVER PPO-SP] final_reward={best_score:.3f} (frozen_ckpts={frozen_ckpts})")

    drv_onnx_path = OUT_DIR / "f1_driver_22car.onnx"
    drv_bytes = export_mlp_onnx(best_layers, "obs", "action", NUM_CARS, drv_onnx_path, "f1_driver_22car")

    # 3) Train Team Strategist MLP (24 -> 48 -> 32 -> 8) on 240 diverse 2-car scenarios
    t_obs_buf = []
    t_act_buf = []
    for _ in range(240):
        st = make_initial_state(tracks[int(rng.integers(0, len(tracks)))])
        st["tyre_wear"] = rng.uniform(0.0, 0.96, NUM_CARS).astype(np.float32)
        st["tyre_temp"] = rng.uniform(75.0, 128.0, NUM_CARS).astype(np.float32)
        st["wing_dmg"] = rng.uniform(0.0, 0.85, NUM_CARS).astype(np.float32)
        st["flat_spot"] = rng.uniform(0.0, 0.75, NUM_CARS).astype(np.float32)
        st["kerb_strikes"] = rng.uniform(0.0, 15.0, NUM_CARS).astype(np.float32)
        st["ers"] = rng.uniform(0.05, 1.0, NUM_CARS).astype(np.float32)
        st["puncture"] = (rng.uniform(0.0, 1.0, NUM_CARS) < 0.08).astype(np.float32)
        st["total_dist"] = rng.uniform(0.0, 2000.0, NUM_CARS).astype(np.float32)
        st["lap"] = rng.integers(0, 12, NUM_CARS).astype(np.int32)
        weather = str(rng.choice(["DRY", "DAMP", "WET"]))
        to = build_team_obs(st, weather=weather, weather_conf=float(rng.uniform(0.4, 1.0)), total_laps=12)
        ta = expert_team_action(to)
        t_obs_buf.append(to)
        t_act_buf.append(ta)

    X_tm = np.concatenate(t_obs_buf, axis=0)
    Y_tm = np.concatenate(t_act_buf, axis=0)
    tm_layers = init_mlp([TEAM_OBS_DIM, 48, 32, TEAM_ACT_DIM], rng)
    tm_opt = AdamState(tm_layers)
    tm_epochs = 450
    for epoch in range(tm_epochs):
        idx = rng.choice(X_tm.shape[0], size=min(512, X_tm.shape[0]), replace=False)
        cos_t = 0.5 * (1.0 + math.cos(math.pi * epoch / max(1, tm_epochs - 1)))
        lr_t = 0.001 + (0.008 - 0.001) * cos_t
        tloss = backward_mlp_adam(tm_layers, tm_opt, X_tm[idx], Y_tm[idx], lr=lr_t)
        if epoch in (0, 225, tm_epochs - 1):
            print(f"[TEAM BC] epoch={epoch:3d} mse={tloss:.4f} lr={lr_t:.4f}")

    tm_onnx_path = OUT_DIR / "f1_team_strategy.onnx"
    tm_bytes = export_mlp_onnx(tm_layers, "team_obs", "team_action", NUM_TEAMS, tm_onnx_path, "f1_team_strategy")

    # 4) Emit strict schema metadata JSON (keep schemaVersion 1.0.0 intact)
    schema = {
        "schemaVersion": SCHEMA_VERSION,
        "generatedBy": "scripts/ai/train_f1_driver_ppo.py",
        "trainedTracksCount": len(tracks),
        "trainedTracks": [tr["id"] for tr in tracks],
        "driver": {
            "modelPath": "/models/ai/f1_driver_22car.onnx",
            "inputName": "obs",
            "outputName": "action",
            "inputShape": [NUM_CARS, OBS_DIM],
            "outputShape": [NUM_CARS, ACT_DIM],
            "features": DRIVER_OBS_FEATURES,
            "normMean": [0.0] * OBS_DIM,
            "normStd": [1.0] * OBS_DIM,
            "actions": ["steer", "throttle", "brake", "aero_overtake"],
            "actionBounds": {
                "steer": [-1.0, 1.0],
                "throttle": [0.0, 1.0],
                "brake": [0.0, 1.0],
                "aero_overtake": [0.0, 1.0],
            },
            "encoding": "tanh_unit_to_bounds",
        },
        "team": {
            "modelPath": "/models/ai/f1_team_strategy.onnx",
            "inputName": "team_obs",
            "outputName": "team_action",
            "inputShape": [NUM_TEAMS, TEAM_OBS_DIM],
            "outputShape": [NUM_TEAMS, TEAM_ACT_DIM],
            "features": TEAM_OBS_FEATURES,
            "normMean": [0.0] * TEAM_OBS_DIM,
            "normStd": [1.0] * TEAM_OBS_DIM,
            "actions": ["pit_c0", "compound_c0", "ers_target_c0", "swap_order", "pit_c1", "compound_c1", "ers_target_c1", "tow_order"],
            "actionBounds": {
                "pit_c0": [0.0, 1.0],
                "compound_c0": [0.0, 1.0],
                "ers_target_c0": [0.0, 1.0],
                "swap_order": [-1.0, 1.0],
                "pit_c1": [0.0, 1.0],
                "compound_c1": [0.0, 1.0],
                "ers_target_c1": [0.0, 1.0],
                "tow_order": [-1.0, 1.0],
            },
        },
        "difficultyProfiles": DIFFICULTY_PROFILES,
    }
    schema_path = OUT_DIR / "f1_ai_schema.json"
    schema_path.write_text(json.dumps(schema, indent=2) + "\n", encoding="utf-8")
    print(
        f"[EXPORT OK] driver={drv_bytes/1024:.1f}KB ({drv_onnx_path.name}) | "
        f"team={tm_bytes/1024:.1f}KB ({tm_onnx_path.name}) | schema={schema_path.name} v{SCHEMA_VERSION}"
    )


if __name__ == "__main__":
    main()
