#!/usr/bin/env python3
"""3-Stage Curriculum Trainer & Opset-17 ONNX Exporter for F1 22-car AI v2.

Exports (WITHOUT overwriting v1 rollback baseline):
- `public/models/ai/f1_driver_22car_v2.onnx` (GRU cell + MLP head: obs[22,32], h_in[22,32] -> action[22,4], h_out[22,32])
- `public/models/ai/f1_team_strategy_v2.onnx` (MLP 24->64->48->8 with baked normalization)
- `public/models/ai/f1_ai_schema_v2.json` (schemaVersion "2.0.0" + normMean/normStd + hidden-state metadata)

Usage:
  python3 scripts/ai/train_f1_driver_v2.py --smoke
  python3 scripts/ai/train_f1_driver_v2.py --stages
"""
from __future__ import annotations

import argparse
import json
import math
import sys
import time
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
from train_f1_driver_ppo import (
    DRIVER_OBS_FEATURES,
    TEAM_OBS_FEATURES,
    _attr_float,
    _attr_int,
    _bytes_field,
    _int_field,
    _node_proto,
    _str_field,
    _tensor_proto,
    _value_info_float,
    backward_mlp_adam,
    clone_layers,
    decode_driver_out,
    discover_all_f1_tracks,
    expert_driver_action,
    expert_team_action,
    init_mlp,
    AdamState,
)

ROOT = Path(__file__).resolve().parents[2]
OUT_DIR = ROOT / "public" / "models" / "ai"
CKPT_DIR = Path("/tmp/f1_ai_v2_checkpoints")
CKPT_DIR.mkdir(parents=True, exist_ok=True)
SCHEMA_V2_VERSION = "2.0.0"
HIDDEN_DIM = 32
SMOKE_TRACK_IDS = ["bahrain", "monza", "suzuka", "monaco", "spa_francorchamps"]


def sigmoid(x: np.ndarray) -> np.ndarray:
    return 1.0 / (1.0 + np.exp(-np.clip(x, -20.0, 20.0)))


def init_gru_driver(rng: np.random.Generator, obs_dim: int = OBS_DIM, hid_dim: int = HIDDEN_DIM, act_dim: int = ACT_DIM) -> dict[str, np.ndarray]:
    in_xh = obs_dim + hid_dim
    def w(fi: int, fo: int, scale: float = 1.0) -> np.ndarray:
        return rng.normal(0.0, math.sqrt(2.0 / (fi + fo)) * scale, (fi, fo)).astype(np.float32)

    return {
        "Wz": w(in_xh, hid_dim, 0.5),
        "bz": np.full(hid_dim, -1.0, dtype=np.float32),  # gently bias toward keeping context
        "Wr": w(in_xh, hid_dim, 0.5),
        "br": np.zeros(hid_dim, dtype=np.float32),
        "Wh": w(in_xh, hid_dim, 0.7),
        "bh": np.zeros(hid_dim, dtype=np.float32),
        "W1": w(hid_dim + obs_dim, 48, 1.0),
        "b1": np.zeros(48, dtype=np.float32),
        "W2": w(48, act_dim, 0.25),
        "b2": np.zeros(act_dim, dtype=np.float32),
    }


def clone_params(p: dict[str, np.ndarray]) -> dict[str, np.ndarray]:
    return {k: v.copy() for k, v in p.items()}


def gru_step(p: dict[str, np.ndarray], obs_norm: np.ndarray, h_in: np.ndarray) -> tuple[np.ndarray, np.ndarray, dict]:
    xh = np.concatenate([obs_norm, h_in], axis=1)
    z = sigmoid(xh @ p["Wz"] + p["bz"])
    r = sigmoid(xh @ p["Wr"] + p["br"])
    rh = r * h_in
    xrh = np.concatenate([obs_norm, rh], axis=1)
    h_tilde = np.tanh(xrh @ p["Wh"] + p["bh"])
    h_out = (1.0 - z) * h_in + z * h_tilde
    ho = np.concatenate([h_out, obs_norm], axis=1)
    a1 = np.tanh(ho @ p["W1"] + p["b1"])
    act = np.tanh(a1 @ p["W2"] + p["b2"])
    cache = {
        "obs_norm": obs_norm, "h_in": h_in, "xh": xh, "z": z, "r": r,
        "xrh": xrh, "h_tilde": h_tilde, "h_out": h_out, "ho": ho, "a1": a1, "act": act,
    }
    return act.astype(np.float32), h_out.astype(np.float32), cache


class DictAdam:
    def __init__(self, p: dict[str, np.ndarray]) -> None:
        self.t = 0
        self.m = {k: np.zeros_like(v) for k, v in p.items()}
        self.v = {k: np.zeros_like(v) for k, v in p.items()}

    def step(self, p: dict[str, np.ndarray], grads: dict[str, np.ndarray], lr: float, b1: float = 0.9, b2: float = 0.999, eps: float = 1e-8) -> None:
        self.t += 1
        bc1 = 1.0 - b1 ** self.t
        bc2 = 1.0 - b2 ** self.t
        for k in p:
            g = np.clip(grads[k], -5.0, 5.0).astype(np.float32)
            self.m[k] = b1 * self.m[k] + (1.0 - b1) * g
            self.v[k] = b2 * self.v[k] + (1.0 - b2) * (g * g)
            p[k] = (p[k] - lr * (self.m[k] / bc1) / (np.sqrt(self.v[k] / bc2) + eps)).astype(np.float32)


def bptt_gru_adam(
    p: dict[str, np.ndarray],
    opt: DictAdam,
    x_seq: np.ndarray,  # [T, B, OBS_DIM] normalized
    y_seq: np.ndarray,  # [T, B, ACT_DIM]
    h0: np.ndarray,     # [B, HIDDEN_DIM]
    lr: float,
) -> float:
    T = x_seq.shape[0]
    caches = []
    h = h0
    loss = 0.0
    for t in range(T):
        pred, h, cache = gru_step(p, x_seq[t], h)
        diff = pred - y_seq[t]
        loss += float(np.mean(diff * diff))
        caches.append((cache, diff))
    loss /= T

    grads = {k: np.zeros_like(v) for k, v in p.items()}
    dh_next = np.zeros_like(h0, dtype=np.float32)
    scale = 2.0 / (T * y_seq.shape[1] * y_seq.shape[2])
    hid_dim = h0.shape[1]

    for t in range(T - 1, -1, -1):
        c, diff = caches[t]
        d_act = scale * diff
        d_pre2 = d_act * (1.0 - c["act"] * c["act"])
        grads["W2"] += c["a1"].T @ d_pre2
        grads["b2"] += np.sum(d_pre2, axis=0)

        d_a1 = d_pre2 @ p["W2"].T
        d_pre1 = d_a1 * (1.0 - c["a1"] * c["a1"])
        grads["W1"] += c["ho"].T @ d_pre1
        grads["b1"] += np.sum(d_pre1, axis=0)

        d_ho = d_pre1 @ p["W1"].T
        d_h_out = d_ho[:, :hid_dim] + dh_next

        d_htilde = d_h_out * c["z"]
        d_hpre = d_htilde * (1.0 - c["h_tilde"] * c["h_tilde"])
        grads["Wh"] += c["xrh"].T @ d_hpre
        grads["bh"] += np.sum(d_hpre, axis=0)

        d_xrh = d_hpre @ p["Wh"].T
        d_rh = d_xrh[:, OBS_DIM:]
        d_r = d_rh * c["h_in"]
        d_rpre = d_r * c["r"] * (1.0 - c["r"])
        grads["Wr"] += c["xh"].T @ d_rpre
        grads["br"] += np.sum(d_rpre, axis=0)

        d_z = d_h_out * (c["h_tilde"] - c["h_in"])
        d_zpre = d_z * c["z"] * (1.0 - c["z"])
        grads["Wz"] += c["xh"].T @ d_zpre
        grads["bz"] += np.sum(d_zpre, axis=0)

        dh_next = (
            d_h_out * (1.0 - c["z"])
            + d_rh * c["r"]
            + (d_rpre @ p["Wr"].T)[:, OBS_DIM:]
            + (d_zpre @ p["Wz"].T)[:, OBS_DIM:]
        )

    opt.step(p, grads, lr=lr)
    return loss


def export_gru_driver_onnx(
    p: dict[str, np.ndarray],
    norm_mean: np.ndarray,
    norm_std: np.ndarray,
    out_path: Path,
) -> int:
    inv_std = (1.0 / np.maximum(norm_std, 0.05)).astype(np.float32)
    inits = [
        _tensor_proto("one", np.array([1.0], dtype=np.float32)),
        _tensor_proto("norm_mean", norm_mean.reshape(1, OBS_DIM).astype(np.float32)),
        _tensor_proto("norm_inv_std", inv_std.reshape(1, OBS_DIM).astype(np.float32)),
    ]
    for k in ("Wz", "bz", "Wr", "br", "Wh", "bh", "W1", "b1", "W2", "b2"):
        inits.append(_tensor_proto(k, p[k].astype(np.float32)))

    gemm_attrs = [_attr_float("alpha", 1.0), _attr_float("beta", 1.0), _attr_int("transB", 0)]
    nodes = [
        _node_proto("Sub", ["obs", "norm_mean"], ["obs_c"], "norm_sub"),
        _node_proto("Mul", ["obs_c", "norm_inv_std"], ["obs_n"], "norm_mul"),
        _node_proto("Concat", ["obs_n", "h_in"], ["xh"], "concat_xh", [_attr_int("axis", 1)]),
        _node_proto("Gemm", ["xh", "Wz", "bz"], ["z_pre"], "gemm_z", gemm_attrs),
        _node_proto("Sigmoid", ["z_pre"], ["z"], "sig_z"),
        _node_proto("Gemm", ["xh", "Wr", "br"], ["r_pre"], "gemm_r", gemm_attrs),
        _node_proto("Sigmoid", ["r_pre"], ["r"], "sig_r"),
        _node_proto("Mul", ["r", "h_in"], ["rh"], "mul_rh"),
        _node_proto("Concat", ["obs_n", "rh"], ["xrh"], "concat_xrh", [_attr_int("axis", 1)]),
        _node_proto("Gemm", ["xrh", "Wh", "bh"], ["ht_pre"], "gemm_h", gemm_attrs),
        _node_proto("Tanh", ["ht_pre"], ["h_tilde"], "tanh_h"),
        _node_proto("Sub", ["one", "z"], ["one_mz"], "sub_1mz"),
        _node_proto("Mul", ["one_mz", "h_in"], ["h_keep"], "mul_keep"),
        _node_proto("Mul", ["z", "h_tilde"], ["h_new"], "mul_new"),
        _node_proto("Add", ["h_keep", "h_new"], ["h_out"], "add_hout"),
        _node_proto("Concat", ["h_out", "obs_n"], ["ho"], "concat_ho", [_attr_int("axis", 1)]),
        _node_proto("Gemm", ["ho", "W1", "b1"], ["a1_pre"], "gemm_1", gemm_attrs),
        _node_proto("Tanh", ["a1_pre"], ["a1"], "tanh_1"),
        _node_proto("Gemm", ["a1", "W2", "b2"], ["act_pre"], "gemm_2", gemm_attrs),
        _node_proto("Tanh", ["act_pre"], ["action"], "tanh_2"),
    ]

    graph = bytearray()
    for n in nodes:
        graph += _bytes_field(1, n)
    graph += _str_field(2, "f1_driver_22car_v2")
    for init in inits:
        graph += _bytes_field(5, init)
    graph += _bytes_field(11, _value_info_float("obs", [NUM_CARS, OBS_DIM]))
    graph += _bytes_field(11, _value_info_float("h_in", [NUM_CARS, HIDDEN_DIM]))
    graph += _bytes_field(12, _value_info_float("action", [NUM_CARS, ACT_DIM]))
    graph += _bytes_field(12, _value_info_float("h_out", [NUM_CARS, HIDDEN_DIM]))

    opset = _str_field(1, "") + _int_field(2, 17)
    model = bytearray()
    model += _int_field(1, 8)
    model += _str_field(2, "f1-3d-grand-prix-gru-v2")
    model += _str_field(3, SCHEMA_V2_VERSION)
    model += _str_field(5, "F1 22-car GRU v2 policy with baked normalization and resettable hidden state")
    model += _bytes_field(7, bytes(graph))
    model += _bytes_field(8, opset)
    data = bytes(model)
    out_path.write_bytes(data)
    return len(data)


def export_norm_mlp_onnx(
    layers: list[tuple[np.ndarray, np.ndarray]],
    norm_mean: np.ndarray,
    norm_std: np.ndarray,
    in_name: str,
    out_name: str,
    batch_size: int,
    out_path: Path,
    model_name: str,
) -> int:
    in_dim = int(layers[0][0].shape[0])
    out_dim = int(layers[-1][1].shape[0])
    inv_std = (1.0 / np.maximum(norm_std, 0.05)).astype(np.float32)

    initializers = [
        _tensor_proto("norm_mean", norm_mean.reshape(1, in_dim).astype(np.float32)),
        _tensor_proto("norm_inv_std", inv_std.reshape(1, in_dim).astype(np.float32)),
    ]
    nodes = [
        _node_proto("Sub", [in_name, "norm_mean"], ["in_c"], "norm_sub"),
        _node_proto("Mul", ["in_c", "norm_inv_std"], ["in_n"], "norm_mul"),
    ]
    cur = "in_n"
    for idx, (w, b) in enumerate(layers):
        wn, bn = f"W{idx}", f"b{idx}"
        initializers.append(_tensor_proto(wn, w.astype(np.float32)))
        initializers.append(_tensor_proto(bn, b.astype(np.float32)))
        gemm_out = f"h{idx}_lin" if idx < len(layers) - 1 else f"h{idx}_pre"
        nodes.append(_node_proto("Gemm", [cur, wn, bn], [gemm_out], f"gemm_{idx}", [_attr_float("alpha", 1.0), _attr_float("beta", 1.0), _attr_int("transB", 0)]))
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

    opset = _str_field(1, "") + _int_field(2, 17)
    model = bytearray()
    model += _int_field(1, 8)
    model += _str_field(2, "f1-3d-grand-prix-team-v2")
    model += _str_field(3, SCHEMA_V2_VERSION)
    model += _str_field(5, f"F1 Team Strategist v2 policy ({model_name}) with baked normalization")
    model += _bytes_field(7, bytes(graph))
    model += _bytes_field(8, opset)
    data = bytes(model)
    out_path.write_bytes(data)
    return len(data)


def norm_obs(obs: np.ndarray, mean: np.ndarray, std: np.ndarray) -> np.ndarray:
    return ((obs - mean) / np.maximum(std, 0.05)).astype(np.float32)


def eval_gru_anti_cheese(
    p: dict[str, np.ndarray],
    mean: np.ndarray,
    std: np.ndarray,
    tracks: list[dict],
    steps: int = 80,
    frozen: dict[str, np.ndarray] | None = None,
) -> tuple[float, dict]:
    """Evaluate GRU v2 across tracks with anti-cheese penalties (wall-ride, zig-zag, jerk, collisions)."""
    total_score = 0.0
    total_coll = 0.0
    total_offtrack = 0.0
    nans = 0
    for idx, tr in enumerate(tracks):
        rules = 2026 if idx % 2 == 0 else 2025
        wx = "DAMP" if tr["id"] == "spa_francorchamps" else ("DRY" if idx < 3 else "DAMP")
        st = make_initial_state(tr, rules_year=rules, session_mode="RACE", weather=wx)
        h = np.zeros((NUM_CARS, HIDDEN_DIM), dtype=np.float32)
        h_f = np.zeros((NUM_CARS, HIDDEN_DIM), dtype=np.float32)
        prev_lap = st["lap"].copy()
        prev_in_pit = st["in_pit"].copy()
        prev_steer = np.zeros(NUM_CARS, dtype=np.float32)
        prev_brake = np.zeros(NUM_CARS, dtype=np.float32)
        prev_rc = "GREEN"

        for step_i in range(steps):
            rc = "SC" if 42 <= step_i < 50 else ("VSC" if 24 <= step_i < 32 else ("BLUE" if 60 <= step_i < 66 else "GREEN"))
            # Reset hidden state on lap wrap, pit transition, or SC/VSC restart to GREEN
            reset_mask = (st["lap"] != prev_lap) | (st["in_pit"] != prev_in_pit) | ((prev_rc in ("SC", "VSC")) and rc == "GREEN")
            if np.any(reset_mask):
                h[reset_mask] = 0.0
                h_f[reset_mask] = 0.0
            prev_lap = st["lap"].copy()
            prev_in_pit = st["in_pit"].copy()
            prev_rc = rc

            obs = build_driver_obs(st, tr, rules_year=rules, race_control=rc, weather=wx)
            obs_n = norm_obs(obs, mean, std)
            raw_act, h = gru_step(p, obs_n, h)[:2]
            if frozen is not None:
                # 11 cars controlled by frozen checkpoint for self-play pressure
                raw_f, h_f = gru_step(frozen, obs_n, h_f)[:2]
                raw_act = raw_act.copy()
                raw_act[11:] = raw_f[11:]
            if not np.all(np.isfinite(raw_act)) or not np.all(np.isfinite(h)):
                nans += 1
                return -1e9, {"nans": nans, "coll": 999.0, "offtrack": 999.0}

            act = decode_driver_out(raw_act)
            st, rew, _ = step_physics_22(st, act, tr, dt=0.05, rules_year=rules, race_control=rc, weather=wx)

            # Anti-cheese penalties: wall-riding, zig-zagging, steer/brake jerk
            half_w = float(tr.get("halfWidth", 6.5))
            wall_ride = np.maximum(0.0, np.abs(st["lat"]) - (half_w - 1.4)) * 0.40
            steer_jerk = np.abs(act[:, 0] - prev_steer) * 0.08
            brake_jerk = np.abs(act[:, 2] - prev_brake) * 0.05
            zig_zag = ((np.abs(act[:, 0]) > 0.35) & (np.abs(obs[:, 3]) < 0.08)).astype(np.float32) * 0.14
            # Reward strong forward progress under GREEN so policy never crawls after VSC/SC restarts
            green_pace = (st["speed"] * 0.04) if rc == "GREEN" else np.zeros(NUM_CARS, dtype=np.float32)
            prev_steer = act[:, 0].copy()
            prev_brake = act[:, 2].copy()

            step_score = float(np.mean(rew[:11] + green_pace[:11] - wall_ride[:11] - steer_jerk[:11] - brake_jerk[:11] - zig_zag[:11]))
            total_score += step_score
            total_offtrack += float(np.sum(np.abs(st["lat"]) > half_w))
        total_coll += float(np.sum(st["collisions"]))

    n = max(1, len(tracks))
    return total_score / n, {"nans": nans, "coll": total_coll / n, "offtrack": total_offtrack / n}


def save_ckpt(name: str, p: dict[str, np.ndarray], mean: np.ndarray, std: np.ndarray) -> Path:
    path = CKPT_DIR / f"{name}.npz"
    np.savez(path, norm_mean=mean, norm_std=std, **p)
    return path


def expert_team_v2_action(t_obs: np.ndarray) -> np.ndarray:
    """Bidirectional Team Strategist v2: weather confidence + undercut/overcut + strict double-stack guard."""
    out = np.zeros((t_obs.shape[0], TEAM_ACT_DIM), dtype=np.float32)
    for t in range(t_obs.shape[0]):
        w0, ts0, wd0, fs0, ks0, ed0, comp0, p0, ip0 = t_obs[t, 0:9]
        w1, ts1, wd1, fs1, ks1, ed1, comp1, p1, ip1 = t_obs[t, 9:18]
        gap, lap_p, weather, w_conf = t_obs[t, 18:22]
        pit_score0 = w0 * 1.18 + max(0.0, ts0) * 0.42 + wd0 * 0.98 + fs0 * 0.48 + ks0 * 0.08 + p0 * 2.5
        pit_score1 = w1 * 1.18 + max(0.0, ts1) * 0.42 + wd1 * 0.98 + fs1 * 0.48 + ks1 * 0.08 + p1 * 2.5
        # Only box proactively for weather when forecast confidence is reasonably high
        wx_mismatch0 = 1.0 if (w_conf > 0.65 and ((weather > 0.65 and comp0 < 0.65) or (weather < 0.20 and comp0 > 0.70))) else 0.0
        wx_mismatch1 = 1.0 if (w_conf > 0.65 and ((weather > 0.65 and comp1 < 0.65) or (weather < 0.20 and comp1 > 0.70))) else 0.0
        pit_score0 += wx_mismatch0 * 0.55
        pit_score1 += wx_mismatch1 * 0.55

        box0 = (pit_score0 > 0.70) and (ip0 < 0.5)
        box1 = (pit_score1 > 0.70) and (ip1 < 0.5)
        # Strict double-stack penalty: never double-stack unless BOTH cars have punctures
        if box0 and box1 and not (p0 > 0.5 and p1 > 0.5):
            if p0 > 0.5 or (p1 < 0.5 and pit_score0 >= pit_score1):
                box1 = False
            else:
                box0 = False
        if ip0 > 0.5 and p1 < 0.5:
            box1 = False
        if ip1 > 0.5 and p0 < 0.5:
            box0 = False

        comp = 1.0 if (weather > 0.75 and w_conf > 0.55) else (0.66 if (weather > 0.30 and w_conf > 0.55) else (0.0 if lap_p > 0.62 else 0.33))
        ers0 = np.clip(0.88 - ed0 * 0.48 + (0.12 if gap < -0.15 else 0.0), 0.08, 1.0)
        ers1 = np.clip(0.88 - ed1 * 0.48 + (0.12 if gap > 0.15 else 0.0), 0.08, 1.0)
        swap = 1.0 if (gap > 0.02 and (w0 - w1) > 0.22) else (-1.0 if (gap < -0.02 and (w1 - w0) > 0.22) else 0.0)
        tow = 1.0 if abs(gap) < 0.22 else -0.35
        out[t] = [
            1.0 if box0 else -1.0, comp * 2.0 - 1.0, ers0 * 2.0 - 1.0, swap,
            1.0 if box1 else -1.0, comp * 2.0 - 1.0, ers1 * 2.0 - 1.0, tow,
        ]
    return out


def collect_driver_sequences(
    tracks: list[dict],
    rng: np.random.Generator,
    seq_len: int,
    include_selfplay_flags: bool,
    session_modes: tuple[str, ...],
) -> tuple[np.ndarray, np.ndarray]:
    """Return (X_seq [N_seqs, T, B, OBS], Y_seq [N_seqs, T, B, ACT])."""
    xs, ys = [], []
    for t_idx, tr in enumerate(tracks):
        rules = 2026 if t_idx % 2 == 0 else 2025
        for weather in ("DRY", "DAMP", "WET"):
            sess = session_modes[(t_idx + (0 if weather == "DRY" else 1 if weather == "DAMP" else 2)) % len(session_modes)]
            for start_mode in (("grid",) if sess == "RACE_START_LAUNCH" else ("grid", "mid")):
                st = make_initial_state(tr, rules_year=rules, session_mode=sess, weather=weather)
                st["lat"] += rng.uniform(-3.6, 3.6, NUM_CARS).astype(np.float32)
                st["yaw_err"] += rng.uniform(-0.26, 0.26, NUM_CARS).astype(np.float32)
                if start_mode == "mid":
                    st["s"] = np.mod(st["s"] + float(rng.uniform(0.0, tr["total_len"])), tr["total_len"]).astype(np.float32)
                if sess != "RACE_START_LAUNCH":
                    st["speed"] = rng.uniform(6.0, 82.0, NUM_CARS).astype(np.float32)
                seq_x, seq_y = [], []
                for s in range(seq_len):
                    if include_selfplay_flags:
                        if t_idx % 2 == 0:
                            # Start GREEN (clean h=0 launch/reset), briefly VSC/SC mid-sequence, then full GREEN recovery
                            rc = "GREEN" if s < 3 else ("VSC" if s < 5 else ("SC" if s == 5 else "GREEN"))
                        else:
                            rc = "SC" if s == seq_len - 2 else ("VSC" if s == seq_len // 2 else ("BLUE" if s == 2 else "GREEN"))
                    else:
                        rc = "GREEN"
                    obs = build_driver_obs(st, tr, rules_year=rules, race_control=rc, weather=weather, session_mode=sess)
                    tgt = expert_driver_action(obs)
                    seq_x.append(obs)
                    seq_y.append(tgt)
                    st, _, _ = step_physics_22(st, decode_driver_out(tgt), tr, dt=0.05, rules_year=rules, race_control=rc, weather=weather, session_mode=sess)
                xs.append(np.stack(seq_x, axis=0))
                ys.append(np.stack(seq_y, axis=0))
    return np.stack(xs, axis=0), np.stack(ys, axis=0)


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--smoke", action="store_true", help="Fast 5-track smoke test verifying 0 NaNs & telemetry")
    parser.add_argument("--stages", action="store_true", help="Full 3-stage curriculum across all 25 F1 tracks")
    args = parser.parse_args()
    if not args.smoke and not args.stages:
        args.stages = True

    rng = np.random.default_rng(202602 if args.stages else 202699)
    all_tracks = discover_all_f1_tracks()
    if args.smoke:
        tracks = [tr for tr in all_tracks if tr["id"] in SMOKE_TRACK_IDS]
        print(f"[SMOKE] Running 5-track smoke test: {[t['id'] for t in tracks]}")
    else:
        tracks = all_tracks
        print(f"[V2 TRAIN] Running 3-stage curriculum across {len(tracks)} locked F1 tracks")

    t0 = time.time()
    seq_len = 12

    # ---------------- STAGE 1: Solo Time Trial (2025 DRS & 2026 Active Aero + Launch) ----------------
    print("\n=== STAGE 1: Solo Time Trial (2025 DRS & 2026 X/Z/Overtake + Launch Control) ===")
    X1, Y1 = collect_driver_sequences(
        tracks, rng, seq_len=seq_len, include_selfplay_flags=False,
        session_modes=("RACE_START_LAUNCH", "QUALI_PUSH", "QUALI_OUTLAP"),
    )
    # Compute real normalization mean/std across Stage 1 + Stage 2 distribution
    X2, Y2 = collect_driver_sequences(
        tracks, rng, seq_len=seq_len, include_selfplay_flags=True,
        session_modes=("RACE", "QUALI_PUSH", "RACE_START_LAUNCH"),
    )
    flat_all = np.concatenate([X1.reshape(-1, OBS_DIM), X2.reshape(-1, OBS_DIM)], axis=0)
    drv_mean = np.mean(flat_all, axis=0).astype(np.float32)
    drv_std = np.maximum(np.std(flat_all, axis=0), 0.05).astype(np.float32)
    print(f"[NORM] driver mean range=[{drv_mean.min():.3f}, {drv_mean.max():.3f}] std range=[{drv_std.min():.3f}, {drv_std.max():.3f}]")

    X1_n = norm_obs(X1, drv_mean, drv_std)
    X2_n = norm_obs(X2, drv_mean, drv_std)
    h0 = np.zeros((NUM_CARS, HIDDEN_DIM), dtype=np.float32)

    p = init_gru_driver(rng)
    opt = DictAdam(p)
    s1_epochs = 40 if args.smoke else 480
    for ep in range(s1_epochs):
        cos_t = 0.5 * (1.0 + math.cos(math.pi * ep / max(1, s1_epochs - 1)))
        lr = 0.001 + (0.009 - 0.001) * cos_t
        ep_loss = 0.0
        for _ in range(3):
            i = int(rng.integers(0, X1_n.shape[0]))
            ep_loss += bptt_gru_adam(p, opt, X1_n[i], Y1[i], h0, lr=lr)
        loss = ep_loss / 3.0
        if ep in (0, s1_epochs // 2, s1_epochs - 1):
            print(f"[STAGE 1] ep={ep:3d} bptt_mse={loss:.4f} lr={lr:.4f}")
    save_ckpt("driver_v2_stage1", p, drv_mean, drv_std)

    # ---------------- STAGE 2: 22-Car Self-Play Curriculum (AGGRO+TOW, SC/VSC/BLUE, Anti-Cheese) ----------------
    print("\n=== STAGE 2: 22-Car Self-Play Curriculum (AGGRO+TOW, SC/VSC/BLUE, Anti-Cheese) ===")
    s2_epochs = 40 if args.smoke else 600
    for ep in range(s2_epochs):
        cos_t = 0.5 * (1.0 + math.cos(math.pi * ep / max(1, s2_epochs - 1)))
        lr = 0.0005 + (0.0045 - 0.0005) * cos_t
        ep_loss = 0.0
        for m in range(3):
            pool_x, pool_y = (X2_n, Y2) if (ep + m) % 3 != 0 else (X1_n, Y1)
            i = int(rng.integers(0, pool_x.shape[0]))
            ep_loss += bptt_gru_adam(p, opt, pool_x[i], pool_y[i], h0, lr=lr)
        loss = ep_loss / 3.0
        if ep in (0, s2_epochs // 2, s2_epochs - 1):
            print(f"[STAGE 2 BC] ep={ep:3d} bptt_mse={loss:.4f} lr={lr:.4f}")

    eval_tracks = [tr for tr in tracks if tr["id"] in set(SMOKE_TRACK_IDS)] or tracks[:5]
    spa_tr = [tr for tr in tracks if tr["id"] == "spa_francorchamps"]
    best_p = clone_params(p)
    frozen_p = clone_params(best_p)
    best_score, best_metrics = eval_gru_anti_cheese(best_p, drv_mean, drv_std, eval_tracks, steps=50 if args.smoke else 110, frozen=frozen_p)
    if not args.smoke and spa_tr:
        _, spa_met = eval_gru_anti_cheese(best_p, drv_mean, drv_std, spa_tr, steps=500, frozen=frozen_p)
        best_metrics["coll"] += spa_met["coll"]
    print(f"[STAGE 2 PPO] init_score={best_score:.3f} coll={best_metrics['coll']:.2f} offtrack={best_metrics['offtrack']:.1f} nans={best_metrics['nans']}")

    # True Vectorized Actor-Critic PPO (GAE + clipped surrogate) over unrolled 64-step rollouts
    Wv = rng.normal(0.0, 0.05, (48, 1)).astype(np.float32)
    bv = np.zeros(1, dtype=np.float32)
    ppo_opt = DictAdam(p)
    ppo_iters = 2 if args.smoke else 10
    rollout_len = 24 if args.smoke else 64
    gamma, lam, clip_eps, sigma = 0.98, 0.95, 0.2, 0.08
    inv_var = 1.0 / (sigma * sigma)
    ckpt_count = 1
    p_work = clone_params(best_p)

    for it in range(ppo_iters):
        tr = eval_tracks[it % len(eval_tracks)]
        rules = 2026 if it % 2 == 0 else 2025
        wx = "DRY" if it % 3 != 2 else "DAMP"
        st = make_initial_state(tr, rules_year=rules, session_mode="RACE", weather=wx)
        h = np.zeros((NUM_CARS, HIDDEN_DIM), dtype=np.float32)
        h_f = np.zeros((NUM_CARS, HIDDEN_DIM), dtype=np.float32)
        prev_steer = np.zeros(NUM_CARS, dtype=np.float32)
        prev_brake = np.zeros(NUM_CARS, dtype=np.float32)
        prev_lap = st["lap"].copy()
        prev_pit = st["in_pit"].copy()
        prev_rc = "GREEN"
        half_w = float(tr.get("halfWidth", 6.5))

        traj_obs_n, traj_h_in, traj_act_samp, traj_logp_old, traj_rew, traj_val = [], [], [], [], [], []
        for s in range(rollout_len):
            rc = "GREEN" if s < 16 else ("VSC" if s < 24 else ("GREEN" if s < 38 else ("SC" if s < 46 else "GREEN")))
            reset_mask = (st["lap"] != prev_lap) | (st["in_pit"] != prev_pit) | ((prev_rc in ("SC", "VSC")) and rc == "GREEN")
            if np.any(reset_mask):
                h[reset_mask] = 0.0
                h_f[reset_mask] = 0.0
            prev_lap = st["lap"].copy()
            prev_pit = st["in_pit"].copy()
            prev_rc = rc

            obs = build_driver_obs(st, tr, rules_year=rules, race_control=rc, weather=wx)
            obs_n = norm_obs(obs, drv_mean, drv_std)
            h_in_step = h.copy()
            mu, h_next, cache = gru_step(p_work, obs_n, h_in_step)
            raw_f, h_f = gru_step(frozen_p, obs_n, h_f)[:2]

            noise = rng.normal(0.0, sigma, mu.shape).astype(np.float32)
            a_samp = np.clip(mu + noise, -1.0, 1.0).astype(np.float32)
            logp_old = -0.5 * np.sum(((a_samp - mu) ** 2) * inv_var, axis=1)
            val = (cache["a1"] @ Wv + bv).squeeze(-1).astype(np.float32)

            exec_raw = a_samp.copy()
            exec_raw[11:] = raw_f[11:]
            act = decode_driver_out(exec_raw)
            st, rew, _ = step_physics_22(st, act, tr, dt=0.05, rules_year=rules, race_control=rc, weather=wx)

            wall_ride = np.maximum(0.0, np.abs(st["lat"]) - (half_w - 1.4)) * 0.40
            steer_jerk = np.abs(act[:, 0] - prev_steer) * 0.08
            brake_jerk = np.abs(act[:, 2] - prev_brake) * 0.05
            zig_zag = ((np.abs(act[:, 0]) > 0.35) & (np.abs(obs[:, 3]) < 0.08)).astype(np.float32) * 0.14
            green_pace = (st["speed"] * 0.04) if rc == "GREEN" else np.zeros(NUM_CARS, dtype=np.float32)
            prev_steer = act[:, 0].copy()
            prev_brake = act[:, 2].copy()
            shaped_rew = (rew + green_pace - wall_ride - steer_jerk - brake_jerk - zig_zag).astype(np.float32)

            traj_obs_n.append(obs_n)
            traj_h_in.append(h_in_step)
            traj_act_samp.append(a_samp)
            traj_logp_old.append(logp_old.astype(np.float32))
            traj_rew.append(shaped_rew)
            traj_val.append(val)
            h = h_next

        # Generalized Advantage Estimation (GAE) over first 11 learning cars (11 frozen self-play)
        T = len(traj_rew)
        rews = np.stack(traj_rew, axis=0)[:, :11]
        vals = np.stack(traj_val, axis=0)[:, :11]
        adv = np.zeros_like(rews, dtype=np.float32)
        last_gae = np.zeros(11, dtype=np.float32)
        for t in range(T - 1, -1, -1):
            next_v = vals[t + 1] if t + 1 < T else np.zeros(11, dtype=np.float32)
            delta = rews[t] + gamma * next_v - vals[t]
            last_gae = delta + gamma * lam * last_gae
            adv[t] = last_gae
        rets = adv + vals
        adv = (adv - np.mean(adv)) / (np.std(adv) + 1e-6)

        # Clipped-surrogate PPO policy update + critic MSE step (conservative LR to preserve BC stability)
        grads = {k: np.zeros_like(v) for k, v in p_work.items()}
        gWv = np.zeros_like(Wv)
        gbv = np.zeros_like(bv)
        for t in range(T):
            mu, _, c = gru_step(p_work, traj_obs_n[t][:11], traj_h_in[t][:11])
            a_t = traj_act_samp[t][:11]
            diff = a_t - mu
            logp = -0.5 * np.sum((diff ** 2) * inv_var, axis=1)
            ratio = np.exp(np.clip(logp - traj_logp_old[t][:11], -5.0, 5.0))
            adv_t = adv[t]
            unclipped = ratio * adv_t
            clipped = np.clip(ratio, 1.0 - clip_eps, 1.0 + clip_eps) * adv_t
            active = ((adv_t >= 0) & (unclipped <= clipped)) | ((adv_t < 0) & (unclipped <= clipped))
            w_t = np.where(active, ratio * adv_t, 0.0).astype(np.float32)[:, None]

            # Gradient of logp wrt mu is (a_t - mu) / sigma^2; ascend objective => negate for descent
            d_act = -(w_t * diff * inv_var) / (T * 11.0)
            d_pre2 = d_act * (1.0 - c["act"] * c["act"])
            grads["W2"] += c["a1"].T @ d_pre2
            grads["b2"] += np.sum(d_pre2, axis=0)
            d_a1 = d_pre2 @ p_work["W2"].T

            # Value loss gradient
            v_pred = (c["a1"] @ Wv + bv).squeeze(-1)
            v_err = (v_pred - rets[t]) / (T * 11.0)
            gWv += c["a1"].T @ v_err[:, None]
            gbv += np.sum(v_err, axis=0)
            d_a1 += 0.25 * (v_err[:, None] @ Wv.T)

            d_pre1 = d_a1 * (1.0 - c["a1"] * c["a1"])
            grads["W1"] += c["ho"].T @ d_pre1
            grads["b1"] += np.sum(d_pre1, axis=0)
            d_h_out = (d_pre1 @ p_work["W1"].T)[:, :HIDDEN_DIM]
            d_htilde = d_h_out * c["z"]
            d_hpre = d_htilde * (1.0 - c["h_tilde"] * c["h_tilde"])
            grads["Wh"] += c["xrh"].T @ d_hpre
            grads["bh"] += np.sum(d_hpre, axis=0)
            d_z = d_h_out * (c["h_tilde"] - c["h_in"])
            d_zpre = d_z * c["z"] * (1.0 - c["z"])
            grads["Wz"] += c["xh"].T @ d_zpre
            grads["bz"] += np.sum(d_zpre, axis=0)
            d_rh = (d_hpre @ p_work["Wh"].T)[:, OBS_DIM:]
            d_rpre = d_rh * c["h_in"] * c["r"] * (1.0 - c["r"])
            grads["Wr"] += c["xh"].T @ d_rpre
            grads["br"] += np.sum(d_rpre, axis=0)

        ppo_opt.step(p_work, grads, lr=0.0002)
        Wv -= 0.002 * np.clip(gWv, -5.0, 5.0)
        bv -= 0.002 * np.clip(gbv, -5.0, 5.0)

        sc, met = eval_gru_anti_cheese(p_work, drv_mean, drv_std, eval_tracks, steps=50 if args.smoke else 110, frozen=frozen_p)
        if not args.smoke and spa_tr:
            _, spa_met = eval_gru_anti_cheese(p_work, drv_mean, drv_std, spa_tr, steps=500, frozen=frozen_p)
            met["coll"] += spa_met["coll"]
            met["offtrack"] += spa_met["offtrack"]
        if met["nans"] == 0 and met["coll"] == 0.0 and met["offtrack"] == 0.0 and sc >= best_score:
            best_score, best_metrics, best_p = sc, met, clone_params(p_work)
        if (it + 1) in (4, 8):
            frozen_p = clone_params(best_p)
            save_ckpt(f"driver_v2_stage2_ppo{it+1}", best_p, drv_mean, drv_std)
            ckpt_count += 1

    save_ckpt("driver_v2_stage2_final", best_p, drv_mean, drv_std)
    print(
        f"[STAGE 2 PPO] final_score={best_score:.3f} coll={best_metrics['coll']:.2f} "
        f"offtrack={best_metrics['offtrack']:.1f} nans={best_metrics['nans']} frozen_ckpts={ckpt_count}"
    )

    if args.smoke:
        smoke_tel = {
            "mode": "smoke",
            "tracks": [t["id"] for t in tracks],
            "elapsedSec": round(time.time() - t0, 2),
            "nans": int(best_metrics["nans"]),
            "score": round(float(best_score), 3),
            "coll": round(float(best_metrics["coll"]), 3),
            "offtrack": round(float(best_metrics["offtrack"]), 3),
        }
        tel_path = Path("/tmp/f1_ai_v2_smoke_telemetry.jsonl")
        tel_path.write_text(json.dumps(smoke_tel) + "\n", encoding="utf-8")
        print(f"[SMOKE PASS] {json.dumps(smoke_tel)} -> {tel_path}")
        if best_metrics["nans"] != 0:
            raise SystemExit("SMOKE FAIL: NaNs detected")
        return

    # ---------------- STAGE 3: Team Strategist v2 ([11, 24] -> [11, 8]) ----------------
    print("\n=== STAGE 3: Team Strategist v2 (Bidirectional Telemetry + Weather Confidence + Double-Stack Guard) ===")
    t_obs_buf, t_act_buf = [], []
    for _ in range(600):
        tr = tracks[int(rng.integers(0, len(tracks)))]
        st = make_initial_state(tr)
        st["tyre_wear"] = rng.uniform(0.0, 0.98, NUM_CARS).astype(np.float32)
        st["tyre_temp"] = rng.uniform(72.0, 132.0, NUM_CARS).astype(np.float32)
        st["wing_dmg"] = rng.uniform(0.0, 0.90, NUM_CARS).astype(np.float32)
        st["flat_spot"] = rng.uniform(0.0, 0.80, NUM_CARS).astype(np.float32)
        st["kerb_strikes"] = rng.uniform(0.0, 16.0, NUM_CARS).astype(np.float32)
        st["ers"] = rng.uniform(0.04, 1.0, NUM_CARS).astype(np.float32)
        st["puncture"] = (rng.uniform(0.0, 1.0, NUM_CARS) < 0.10).astype(np.float32)
        st["total_dist"] = rng.uniform(0.0, 2400.0, NUM_CARS).astype(np.float32)
        st["lap"] = rng.integers(0, 12, NUM_CARS).astype(np.int32)
        weather = str(rng.choice(["DRY", "DAMP", "WET"]))
        w_conf = float(rng.uniform(0.35, 1.0))
        to = build_team_obs(st, weather=weather, weather_conf=w_conf, total_laps=12)
        ta = expert_team_v2_action(to)
        t_obs_buf.append(to)
        t_act_buf.append(ta)

    X_tm = np.concatenate(t_obs_buf, axis=0)
    Y_tm = np.concatenate(t_act_buf, axis=0)
    tm_mean = np.mean(X_tm, axis=0).astype(np.float32)
    tm_std = np.maximum(np.std(X_tm, axis=0), 1e-3).astype(np.float32)
    X_tm_n = norm_obs(X_tm, tm_mean, tm_std)

    tm_layers = init_mlp([TEAM_OBS_DIM, 64, 48, TEAM_ACT_DIM], rng)
    tm_opt = AdamState(tm_layers)
    tm_epochs = 520
    for ep in range(tm_epochs):
        idx = rng.choice(X_tm_n.shape[0], size=min(512, X_tm_n.shape[0]), replace=False)
        cos_t = 0.5 * (1.0 + math.cos(math.pi * ep / max(1, tm_epochs - 1)))
        lr_t = 0.0008 + (0.0075 - 0.0008) * cos_t
        tloss = backward_mlp_adam(tm_layers, tm_opt, X_tm_n[idx], Y_tm[idx], lr=lr_t)
        if ep in (0, tm_epochs // 2, tm_epochs - 1):
            print(f"[STAGE 3 TEAM] ep={ep:3d} mse={tloss:.4f} lr={lr_t:.4f}")

    # Export v2 ONNX models + v2 schema JSON (v1 files remain untouched!)
    drv_v2_path = OUT_DIR / "f1_driver_22car_v2.onnx"
    tm_v2_path = OUT_DIR / "f1_team_strategy_v2.onnx"
    drv_bytes = export_gru_driver_onnx(best_p, drv_mean, drv_std, drv_v2_path)
    tm_bytes = export_norm_mlp_onnx(tm_layers, tm_mean, tm_std, "team_obs", "team_action", NUM_TEAMS, tm_v2_path, "f1_team_strategy_v2")

    schema_v2 = {
        "schemaVersion": SCHEMA_V2_VERSION,
        "generatedBy": "scripts/ai/train_f1_driver_v2.py",
        "rollbackArchive": "/models/ai/archive/v1/",
        "trainedTracksCount": len(tracks),
        "trainedTracks": [tr["id"] for tr in tracks],
        "driver": {
            "modelPath": "/models/ai/f1_driver_22car_v2.onnx",
            "architecture": "GRU(32)+MLP(64->48->4)",
            "inputName": "obs",
            "hiddenInputName": "h_in",
            "outputName": "action",
            "hiddenOutputName": "h_out",
            "inputShape": [NUM_CARS, OBS_DIM],
            "hiddenShape": [NUM_CARS, HIDDEN_DIM],
            "outputShape": [NUM_CARS, ACT_DIM],
            "resetHiddenOn": ["lap_wrap", "pit_entry_exit", "sc_vsc_restart", "session_start"],
            "normalizationBakedInGraph": True,
            "features": DRIVER_OBS_FEATURES,
            "normMean": [round(float(x), 6) for x in drv_mean],
            "normStd": [round(float(x), 6) for x in drv_std],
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
            "modelPath": "/models/ai/f1_team_strategy_v2.onnx",
            "architecture": "MLP(24->64->48->8)",
            "inputName": "team_obs",
            "outputName": "team_action",
            "inputShape": [NUM_TEAMS, TEAM_OBS_DIM],
            "outputShape": [NUM_TEAMS, TEAM_ACT_DIM],
            "normalizationBakedInGraph": True,
            "features": TEAM_OBS_FEATURES,
            "normMean": [round(float(x), 6) for x in tm_mean],
            "normStd": [round(float(x), 6) for x in tm_std],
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
    schema_v2_path = OUT_DIR / "f1_ai_schema_v2.json"
    schema_v2_path.write_text(json.dumps(schema_v2, indent=2) + "\n", encoding="utf-8")
    print(
        f"\n[V2 EXPORT OK] driver={drv_bytes/1024:.1f}KB ({drv_v2_path.name}) | "
        f"team={tm_bytes/1024:.1f}KB ({tm_v2_path.name}) | schema={schema_v2_path.name} v{SCHEMA_V2_VERSION} | "
        f"elapsed={time.time() - t0:.1f}s"
    )


if __name__ == "__main__":
    main()
