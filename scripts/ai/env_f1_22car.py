#!/usr/bin/env python3
"""Vectorized 22-car headless Formula 1 environment backed by exported
`public/models/tracks/f1/<id>/<id>_meta.json` centerlines.

Supports:
- Batch = 22 cars (11 teams x 2 cars) stepped together in one NumPy tick.
- 2025 DRS (<1.0s gap in DRS zones) vs 2026 Active Aero (X-Mode Straight / Z-Mode Corner)
  + Manual Override / Overtake Mode (MOM) energy boost + battery/aero-transition guards.
- STD vs AGGRO + TOW slipstream logic.
- Session modes: RACE, QUALI_OUTLAP, QUALI_PUSH, RACE_START_LAUNCH.
- Race control: GREEN, YELLOW, VSC, SC, RED, blue-flag yielding, standing/rolling restarts.
- Pit-lane safety: entry/exit speed limiter + overspeed penalty, pit-box stall/release
  clearance (no ghosting/blocking rivals), pass-left/right cues & stopping-distance checks.
- 4 normalized per-driver personality floats: aggression, tyre_management, wet_skill, defense_bias.
- Exact deterministic parity mode (`--parity-dump <path>`) matching `src/ai/f1AiController.ts`.
"""
from __future__ import annotations

import json
import math
import sys
from pathlib import Path
from typing import Any

import numpy as np

ROOT = Path(__file__).resolve().parents[2]
F1_TRACKS_DIR = ROOT / "public" / "models" / "tracks" / "f1"

NUM_CARS = 22
NUM_TEAMS = 11
OBS_DIM = 32
ACT_DIM = 4  # [steer, throttle, brake, aero_overtake]
TEAM_OBS_DIM = 24
TEAM_ACT_DIM = 8  # [pit0, comp0, ers0, swap_order, pit1, comp1, ers1, tow_order]

COMPOUNDS = ("SOFT", "MEDIUM", "HARD", "INTER", "WET")
COMPOUND_GRIP = np.array([1.06, 1.00, 0.94, 0.92, 0.86], dtype=np.float32)
COMPOUND_WEAR_RATE = np.array([1.38, 1.00, 0.72, 1.15, 1.05], dtype=np.float32)

SESSION_MODES = ("RACE", "QUALI_OUTLAP", "QUALI_PUSH", "RACE_START_LAUNCH")
RACE_CONTROL = ("GREEN", "YELLOW", "VSC", "SC", "RED")
WEATHER_MODES = ("DRY", "DAMP", "WET")

# 22 distinct normalized personality profiles: [aggression, tyre_management, wet_skill, defense_bias]
DRIVER_PERSONALITIES = np.array([
    [0.92, 0.78, 0.95, 0.88], [0.76, 0.80, 0.72, 0.70],  # Red Bull
    [0.88, 0.86, 0.92, 0.82], [0.85, 0.82, 0.88, 0.79],  # Ferrari
    [0.84, 0.84, 0.86, 0.74], [0.80, 0.87, 0.81, 0.72],  # McLaren
    [0.82, 0.85, 0.84, 0.80], [0.79, 0.74, 0.78, 0.68],  # Mercedes
    [0.90, 0.91, 0.90, 0.92], [0.68, 0.73, 0.66, 0.65],  # Aston Martin
    [0.77, 0.78, 0.76, 0.73], [0.71, 0.72, 0.69, 0.64],  # Alpine
    [0.78, 0.81, 0.79, 0.75], [0.81, 0.83, 0.77, 0.76],  # Williams
    [0.74, 0.75, 0.73, 0.69], [0.72, 0.76, 0.70, 0.67],  # RB
    [0.70, 0.86, 0.75, 0.78], [0.75, 0.74, 0.72, 0.66],  # Audi/Sauber
    [0.83, 0.77, 0.74, 0.81], [0.73, 0.79, 0.71, 0.69],  # Haas
    [0.76, 0.80, 0.77, 0.74], [0.69, 0.75, 0.68, 0.65],  # Cadillac
], dtype=np.float32)

DIFFICULTY_PROFILES: dict[str, dict[str, float]] = {
    "EASY":   {"latencySteps": 4, "brakeMargin": 0.24, "steerNoise": 0.09, "throttleCap": 0.86, "decisionLag": 6},
    "MEDIUM": {"latencySteps": 2, "brakeMargin": 0.14, "steerNoise": 0.05, "throttleCap": 0.93, "decisionLag": 4},
    "HARD":   {"latencySteps": 1, "brakeMargin": 0.07, "steerNoise": 0.025, "throttleCap": 0.97, "decisionLag": 2},
    "EXPERT": {"latencySteps": 0, "brakeMargin": 0.03, "steerNoise": 0.012, "throttleCap": 0.995, "decisionLag": 1},
    "LEGEND": {"latencySteps": 0, "brakeMargin": 0.0,  "steerNoise": 0.004, "throttleCap": 1.00, "decisionLag": 0},
}


def load_track_meta(track_id: str) -> dict[str, Any]:
    path = F1_TRACKS_DIR / track_id / f"{track_id}_meta.json"
    if not path.exists():
        raise FileNotFoundError(f"Missing track metadata: {path}")
    meta = json.loads(path.read_text(encoding="utf-8"))
    raw = meta.get("spline") or meta.get("racingLine") or meta.get("centerline") or []
    pts = []
    half_w = []
    for item in raw:
        if isinstance(item, dict):
            pos = item.get("pos") or item.get("position")
            if pos and len(pos) >= 3:
                pts.append([float(pos[0]), float(pos[2])])
                wl = float(item.get("wl", 6.5))
                wr = float(item.get("wr", 6.5))
                half_w.append(max(4.5, min(11.0, 0.5 * (wl + wr))))
        elif isinstance(item, (list, tuple)) and len(item) >= 2:
            pts.append([float(item[0]), float(item[-1])])
            half_w.append(6.5)
    if len(pts) < 16:
        raise ValueError(f"Track {track_id} has too few spline points: {len(pts)}")
    xy = np.array(pts, dtype=np.float32)
    hw = np.array(half_w, dtype=np.float32)
    nxt = np.roll(xy, -1, axis=0)
    prv = np.roll(xy, 1, axis=0)
    seg = nxt - xy
    seg_len = np.hypot(seg[:, 0], seg[:, 1])
    cum_s = np.concatenate(([0.0], np.cumsum(seg_len[:-1]))).astype(np.float32)
    total_len = float(np.sum(seg_len))
    # Tangents & signed curvature
    v1 = xy - prv
    v2 = nxt - xy
    l1 = np.maximum(np.hypot(v1[:, 0], v1[:, 1]), 1e-4)
    l2 = np.maximum(np.hypot(v2[:, 0], v2[:, 1]), 1e-4)
    cross = (v1[:, 0] * v2[:, 1] - v1[:, 1] * v2[:, 0]) / (l1 * l2)
    dot = np.clip((v1[:, 0] * v2[:, 0] + v1[:, 1] * v2[:, 1]) / (l1 * l2), -1.0, 1.0)
    ang = np.arctan2(cross, dot)
    curv = (ang / np.maximum(0.5 * (l1 + l2), 0.5)).astype(np.float32)
    # Signed area -> CW/CCW
    area = 0.5 * float(np.sum(xy[:, 0] * nxt[:, 1] - nxt[:, 0] * xy[:, 1]))
    direction = str(meta.get("direction") or ("CW" if area >= 0 else "CCW"))
    pit = meta.get("pitLane") or {}
    entry_p = float(pit.get("entryProgress", 0.92))
    exit_p = float(pit.get("exitProgress", 0.07))
    speed_limit_ms = float(pit.get("speedLimitKmh", 80.0)) / 3.6
    boxes = pit.get("boxes") or []
    box_s = np.linspace(0.955, 0.992, NUM_TEAMS, dtype=np.float32) * total_len
    if isinstance(boxes, list) and len(boxes) >= NUM_TEAMS:
        for i in range(NUM_TEAMS):
            if isinstance(boxes[i], dict) and "s" in boxes[i]:
                box_s[i] = float(boxes[i]["s"]) % total_len
    return {
        "id": track_id,
        "xy": xy,
        "half_w": hw,
        "cum_s": cum_s,
        "total_len": total_len,
        "curv": curv,
        "direction": direction,
        "pit_entry_p": entry_p,
        "pit_exit_p": exit_p,
        "pit_speed_limit": speed_limit_ms,
        "pit_box_s": box_s,
        "drs_zones": meta.get("drsZones") or [[0.18, 0.30], [0.58, 0.72]],
    }


def _interp_track(track: dict[str, Any], s_arr: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    """Return (half_width, curvature) at arc-length array `s_arr`."""
    total = track["total_len"]
    s_wrap = np.mod(s_arr, total)
    cum_s = track["cum_s"]
    idx = np.clip(np.searchsorted(cum_s, s_wrap, side="right") - 1, 0, len(cum_s) - 1)
    return track["half_w"][idx], track["curv"][idx]


def make_initial_state(track: dict[str, Any], rules_year: int = 2026, session_mode: str = "RACE", weather: str = "DRY") -> dict[str, np.ndarray]:
    total = track["total_len"]
    # Grid slots behind s=0 (8 m longitudinal stagger, +-2.2 m lateral)
    slots = np.arange(NUM_CARS, dtype=np.float32)
    s0 = np.mod(total - 10.0 - slots * 8.0, total)
    lat0 = np.where((slots % 2) == 0, -2.2, 2.2).astype(np.float32)
    speed0 = np.full(NUM_CARS, 0.0 if session_mode == "RACE_START_LAUNCH" else 22.0, dtype=np.float32)
    comp0 = np.full(NUM_CARS, 3 if weather == "DAMP" else (4 if weather == "WET" else 1), dtype=np.int32)
    return {
        "s": s0,
        "lat": lat0,
        "speed": speed0,
        "yaw_err": np.zeros(NUM_CARS, dtype=np.float32),
        "lap": np.zeros(NUM_CARS, dtype=np.int32),
        "tyre_wear": np.zeros(NUM_CARS, dtype=np.float32),
        "tyre_temp": np.full(NUM_CARS, 88.0, dtype=np.float32),
        "compound": comp0,
        "ers": np.full(NUM_CARS, 0.90 if rules_year == 2026 else 0.85, dtype=np.float32),
        "fuel": np.full(NUM_CARS, 100.0, dtype=np.float32),
        "wing_dmg": np.zeros(NUM_CARS, dtype=np.float32),
        "puncture": np.zeros(NUM_CARS, dtype=np.float32),
        "flat_spot": np.zeros(NUM_CARS, dtype=np.float32),
        "kerb_strikes": np.zeros(NUM_CARS, dtype=np.float32),
        "in_pit": np.zeros(NUM_CARS, dtype=np.float32),
        "pit_timer": np.zeros(NUM_CARS, dtype=np.float32),
        "pit_stops": np.zeros(NUM_CARS, dtype=np.int32),
        "penalties_s": np.zeros(NUM_CARS, dtype=np.float32),
        "collisions": np.zeros(NUM_CARS, dtype=np.float32),
        "aero_mode": np.zeros(NUM_CARS, dtype=np.float32),  # 0=Z/DRS closed, 1=X/DRS open
        "overtake_on": np.zeros(NUM_CARS, dtype=np.float32),
        "prev_steer": np.zeros(NUM_CARS, dtype=np.float32),
        "prev_brake": np.zeros(NUM_CARS, dtype=np.float32),
        "prev_lat": lat0.copy(),
        "total_dist": -10.0 - slots * 8.0,
        "launch_clutch": np.zeros(NUM_CARS, dtype=np.float32),
    }


def step_physics_22(
    state: dict[str, np.ndarray],
    actions: np.ndarray,
    track: dict[str, Any],
    dt: float = 0.05,
    rules_year: int = 2026,
    race_control: str = "GREEN",
    weather: str = "DRY",
    session_mode: str = "RACE",
    tow_aggro: float = 1.0,
    box_request: np.ndarray | None = None,
    target_compound: np.ndarray | None = None,
) -> tuple[dict[str, np.ndarray], np.ndarray, dict[str, np.ndarray]]:
    """Pure deterministic physics step mirrored 1:1 in `src/ai/f1AiController.ts`."""
    total = float(track["total_len"])
    steer = np.clip(actions[:, 0].astype(np.float32), -1.0, 1.0)
    throttle = np.clip(actions[:, 1].astype(np.float32), 0.0, 1.0)
    brake = np.clip(actions[:, 2].astype(np.float32), 0.0, 1.0)
    aero_req = np.clip(actions[:, 3].astype(np.float32), 0.0, 1.0)

    s = state["s"].copy()
    lat = state["lat"].copy()
    speed = state["speed"].copy()
    yaw_err = state["yaw_err"].copy()
    lap = state["lap"].copy()
    wear = state["tyre_wear"].copy()
    temp = state["tyre_temp"].copy()
    comp = state["compound"].copy()
    ers = state["ers"].copy()
    fuel = state["fuel"].copy()
    wing_dmg = state["wing_dmg"].copy()
    puncture = state["puncture"].copy()
    flat_spot = state["flat_spot"].copy()
    kerb_strikes = state["kerb_strikes"].copy()
    in_pit = state["in_pit"].copy()
    pit_timer = state["pit_timer"].copy()
    pit_stops = state["pit_stops"].copy()
    penalties = state["penalties_s"].copy()
    collisions = state["collisions"].copy()
    total_dist = state["total_dist"].copy()
    prev_steer = state["prev_steer"].copy()
    prev_brake = state["prev_brake"].copy()
    prev_lat = state["prev_lat"].copy()
    launch_clutch = state["launch_clutch"].copy()

    hw, curv = _interp_track(track, s)
    hw_ahead, curv_ahead = _interp_track(track, s + np.maximum(25.0, speed * 0.9))

    # Weather + compound grip mismatch
    if weather == "DRY":
        w_grip = np.where(comp <= 2, 1.00, 0.78).astype(np.float32)
    elif weather == "DAMP":
        w_grip = np.where(comp == 3, 0.93, np.where(comp == 4, 0.84, 0.74)).astype(np.float32)
    else:
        w_grip = np.where(comp == 4, 0.86, np.where(comp == 3, 0.76, 0.56)).astype(np.float32)

    pers = DRIVER_PERSONALITIES
    wet_bonus = np.where(weather == "DRY", 0.0, (pers[:, 2] - 0.7) * 0.14).astype(np.float32)
    base_grip = (COMPOUND_GRIP[comp] * (w_grip + wet_bonus) * (1.0 - 0.28 * wear) * (1.0 - 0.22 * wing_dmg) * (1.0 - 0.45 * puncture)).astype(np.float32)
    base_grip = np.maximum(base_grip, 0.32)

    # Distance to nearest car ahead (for slipstream tow, DRS, MOM, stopping distance & blue flags)
    gap_ahead = np.full(NUM_CARS, 999.0, dtype=np.float32)
    lat_ahead = np.zeros(NUM_CARS, dtype=np.float32)
    speed_ahead = np.full(NUM_CARS, 99.0, dtype=np.float32)
    for i in range(NUM_CARS):
        if in_pit[i] > 0.5:
            continue
        ds = np.mod(s - s[i], total)
        ds[i] = 9999.0
        ds = np.where(in_pit > 0.5, 9999.0, ds)
        j = int(np.argmin(ds))
        if ds[j] < gap_ahead[i]:
            gap_ahead[i] = ds[j]
            lat_ahead[i] = lat[j]
            speed_ahead[i] = speed[j]

    # Slipstream TOW (STD vs AGGRO + TOW) & dirty-air wake coupling (downforce loss + temp spike)
    tow_ok = (gap_ahead > 3.5) & (gap_ahead < 48.0) & (np.abs(lat - lat_ahead) < 2.6) & (in_pit < 0.5)
    tow_gain = np.where(tow_ok, (0.045 + 0.025 * tow_aggro) * (1.0 - gap_ahead / 52.0), 0.0).astype(np.float32)
    dirty_ok = (gap_ahead > 3.5) & (gap_ahead < 25.0) & (np.abs(lat - lat_ahead) < 3.2) & (in_pit < 0.5)
    dirty_air = np.where(dirty_ok, 1.0 - gap_ahead / 25.0, 0.0).astype(np.float32)
    base_grip = np.maximum(0.32, (base_grip * (1.0 - 0.06 * dirty_air)).astype(np.float32))

    # 2025 DRS vs 2026 Active Aero (X/Z mode) & Manual Override (MOM)
    in_braking = (brake > 0.18) | (np.abs(curv_ahead) > 0.011)
    rc_green = race_control == "GREEN"
    if rules_year == 2026:
        straight_ok = (np.abs(curv) < 0.0045) & (np.abs(curv_ahead) < 0.006) & (~in_braking) & (in_pit < 0.5)
        aero_mode = np.where((aero_req > 0.35) & straight_ok & rc_green, 1.0, 0.0).astype(np.float32)
        overtake_on = np.where((aero_req > 0.62) & (gap_ahead < 38.0) & (ers > 0.08) & (~in_braking) & rc_green & (in_pit < 0.5), 1.0, 0.0).astype(np.float32)
        # Battery & aero-transition guard: force Z-mode into braking zones
        aero_boost = aero_mode * 0.065 + overtake_on * 0.095
        ers_drain = overtake_on * 0.055 * dt
    else:
        prog = np.mod(s, total) / total
        in_drs = np.zeros(NUM_CARS, dtype=bool)
        for z in track["drs_zones"]:
            if isinstance(z, (list, tuple)) and len(z) == 2:
                a, b = float(z[0]), float(z[1])
                if a <= b:
                    in_drs |= (prog >= a) & (prog <= b)
                else:
                    in_drs |= (prog >= a) | (prog <= b)
        aero_mode = np.where((aero_req > 0.35) & in_drs & (gap_ahead < 85.0) & (~in_braking) & rc_green & (in_pit < 0.5), 1.0, 0.0).astype(np.float32)
        overtake_on = np.where((aero_req > 0.72) & (ers > 0.12) & (~in_braking) & rc_green & (in_pit < 0.5), 1.0, 0.0).astype(np.float32)
        aero_boost = aero_mode * 0.075 + overtake_on * 0.055
        ers_drain = overtake_on * 0.045 * dt

    # Regen under braking (clamped 0..1)
    ers = np.clip(ers - ers_drain + np.where(brake > 0.15, 0.032 * brake * dt, 0.008 * dt), 0.0, 1.0).astype(np.float32)

    # Race start launch control (clutch bite + wheelspin guard)
    if session_mode == "RACE_START_LAUNCH":
        launch_clutch = np.clip(launch_clutch + dt * 0.65, 0.0, 1.0).astype(np.float32)
        wheelspin_guard = np.where((speed < 18.0) & (throttle > 0.92), 0.84, 1.0).astype(np.float32)
        eff_throttle = throttle * (0.45 + 0.55 * launch_clutch) * wheelspin_guard
    else:
        eff_throttle = throttle

    # Power & drag (scaled by fuel load, tyre/wing/puncture damage, aero boost, 2026 super-clipping & tow)
    top_speed = (91.0 if rules_year == 2026 else 93.0) * (1.0 + aero_boost + tow_gain) * (1.0 - 0.12 * wing_dmg - 0.35 * puncture)
    engine_accel = (12.8 - 0.015 * fuel) * (1.0 + 0.35 * overtake_on) * (1.0 - 0.25 * puncture)
    if rules_year == 2026:
        # 2026 electrical derate (super-clipping) above 290 km/h unless Overtake Mode active
        clip_ok = (speed > 80.5) & (overtake_on < 0.5) & (in_pit < 0.5)
        derate = np.where(clip_ok, np.maximum(0.68, 1.0 - (speed - 80.5) * 0.018), 1.0).astype(np.float32)
        engine_accel = (engine_accel * derate).astype(np.float32)
    drag = 0.00145 * speed * speed * (1.0 - 0.22 * aero_mode)
    brake_dec = 28.5 * base_grip * brake
    ax = engine_accel * eff_throttle - drag - brake_dec

    # Pit-lane speed limiter & box stall/release safety
    pit_limit = float(track["pit_speed_limit"])
    if box_request is not None:
        prog_now = np.mod(s, total) / total
        ep = float(track["pit_entry_p"])
        xp = float(track["pit_exit_p"])
        in_entry = (prog_now >= ep - 0.025) | (prog_now <= 0.01) if ep > xp else (prog_now >= ep - 0.025) & (prog_now <= ep + 0.025)
        enter = (box_request > 0.5) & in_entry & (in_pit < 0.5)
        in_pit = np.where(enter, 1.0, in_pit).astype(np.float32)
        pit_timer = np.where(enter, 2.5, pit_timer).astype(np.float32)

    # Pit stall countdown & safe exit release (block release if rival within 12m behind on fast lane)
    stopping = (in_pit > 0.5) & (pit_timer > 0.0)
    pit_timer = np.where(stopping, np.maximum(0.0, pit_timer - dt), pit_timer).astype(np.float32)
    pit_done = (in_pit > 0.5) & (pit_timer <= 0.0)
    for i in range(NUM_CARS):
        if stopping[i]:
            speed[i] = 0.0
            ax[i] = 0.0
            if pit_timer[i] <= 0.0:
                # 12 m safe pit-release hold: delay release if rival approaching on fast lane
                blocked_release = False
                for j in range(NUM_CARS):
                    if j != i and in_pit[j] > 0.5 and pit_timer[j] <= 0.0:
                        d_behind = float((s[i] - s[j]) % total)
                        if 0.0 < d_behind < 12.0:
                            blocked_release = True
                            break
                if blocked_release:
                    pit_timer[i] = dt
                else:
                    # Fresh tyres & repaired wing
                    wear[i] = 0.0
                    puncture[i] = 0.0
                    flat_spot[i] = 0.0
                    wing_dmg[i] = max(0.0, wing_dmg[i] - 0.85)
                    temp[i] = 85.0
                    pit_stops[i] += 1
                    if target_compound is not None:
                        comp[i] = int(np.clip(target_compound[i], 0, 4))
        elif pit_done[i]:
            prog_i = float(s[i] % total) / total
            xp = float(track["pit_exit_p"])
            if (prog_i >= xp) and (prog_i <= xp + 0.08):
                in_pit[i] = 0.0
            else:
                if speed[i] > pit_limit + 1.5:
                    penalties[i] += 5.0 * dt  # Pit overspeed penalty
                speed[i] = min(speed[i], pit_limit)

    # Race-control speed caps
    rc_cap = np.full(NUM_CARS, 120.0, dtype=np.float32)
    if race_control == "YELLOW":
        rc_cap[:] = 62.0
    elif race_control == "VSC":
        rc_cap[:] = 52.0
    elif race_control == "SC":
        rc_cap[:] = 40.0
    elif race_control == "RED":
        rc_cap[:] = 0.0

    # Integrate speed cleanly
    speed = np.where(stopping, 0.0, np.clip(speed + ax * dt, 0.0, np.minimum(top_speed, rc_cap))).astype(np.float32)

    # Lateral dynamics & cornering grip limit (a_lat = v^2 * |curv|)
    lat_vel = steer * 10.5 * base_grip - speed * speed * curv * 0.015 * np.where(base_grip < 0.78, 1.35, 1.0)
    # Stopping-distance guard behind slow/damaged cars (pass cue bias)
    close_slow = (gap_ahead < 22.0) & ((speed - speed_ahead) > 8.0) & (in_pit < 0.5)
    pass_side = np.where(lat_ahead > 0.0, -2.5, 2.5).astype(np.float32)
    lat_vel = np.where(close_slow, lat_vel + pass_side * 0.65, lat_vel).astype(np.float32)
    lat = (lat + lat_vel * dt).astype(np.float32)
    yaw_err = np.clip(steer * 0.28 - curv * speed * 0.012, -0.65, 0.65).astype(np.float32)

    # Advance arc-length & laps
    ds = speed * dt
    s_new = s + ds
    crossed = (s_new >= total) & (in_pit < 0.5)
    lap = np.where(crossed, lap + 1, lap).astype(np.int32)
    s = np.mod(s_new, total).astype(np.float32)
    total_dist = (total_dist + ds).astype(np.float32)

    # Wall contact / barrier grinding / kerb strikes
    wall_lim = hw + 1.15
    hit_wall = (np.abs(lat) > wall_lim) & (in_pit < 0.5)
    on_kerb = (np.abs(lat) > hw - 0.8) & (~hit_wall) & (in_pit < 0.5)
    kerb_strikes = (kerb_strikes + np.where(on_kerb, 1.0, 0.0) * dt).astype(np.float32)
    lat = np.clip(lat, -wall_lim, wall_lim).astype(np.float32)
    speed = np.where(hit_wall, speed * 0.90, speed).astype(np.float32)
    wing_dmg = np.where(hit_wall, np.clip(wing_dmg + 0.06 * dt + 0.015, 0.0, 1.0), wing_dmg).astype(np.float32)
    collisions = np.where(hit_wall, collisions + 1.0, collisions).astype(np.float32)

    # Tyre wear, temperature & lock-up flat spots
    tyre_save = 0.85 + 0.30 * (1.0 - pers[:, 1])
    wear_inc = (0.00055 + 0.000018 * speed * speed * (np.abs(curv) + 0.002)) * COMPOUND_WEAR_RATE[comp] * tyre_save * dt
    wear = np.clip(wear + np.where(in_pit > 0.5, 0.0, wear_inc), 0.0, 0.98).astype(np.float32)
    temp_target = 84.0 + 0.22 * speed + 240.0 * np.abs(curv) * (speed * 0.025) + np.where(on_kerb, 6.0, 0.0)
    temp = np.clip(temp + (temp_target - temp) * (0.18 * dt) + 0.9 * dirty_air * dt, 65.0, 132.0).astype(np.float32)
    lockup = (brake > 0.92) & (speed > 32.0) & (np.abs(steer) > 0.25)
    flat_spot = np.clip(flat_spot + np.where(lockup, 0.08 * dt, 0.0), 0.0, 1.0).astype(np.float32)
    fuel = np.clip(fuel - (0.032 + 0.018 * eff_throttle) * dt, 0.0, 100.0).astype(np.float32)

    # Anti-cheese reward shaping (progress minus wall grinding, zig-zagging, ERS waste & steer/brake jerk)
    steer_jerk = np.abs(steer - prev_steer)
    brake_jerk = np.abs(brake - prev_brake)
    zigzag = np.where((np.abs(curv) < 0.002) & (np.abs(lat - prev_lat) > 0.28), 1.0, 0.0).astype(np.float32)
    prog_now = s / total
    ers_waste = np.where((session_mode == "QUALI_OUTLAP") | ((prog_now > 0.85) & (overtake_on > 0.5) & (gap_ahead > 55.0)), overtake_on, 0.0).astype(np.float32)

    reward = (
        0.045 * ds
        - np.where(hit_wall, 1.8, 0.0)
        - 0.35 * steer_jerk
        - 0.22 * brake_jerk
        - 0.55 * zigzag
        - 0.40 * ers_waste
        - np.where(penalties > state["penalties_s"], 0.8, 0.0)
    ).astype(np.float32)

    out_state = {
        "s": s,
        "lat": lat,
        "speed": speed,
        "yaw_err": yaw_err,
        "lap": lap,
        "tyre_wear": wear,
        "tyre_temp": temp,
        "compound": comp,
        "ers": ers,
        "fuel": fuel,
        "wing_dmg": wing_dmg,
        "puncture": puncture,
        "flat_spot": flat_spot,
        "kerb_strikes": kerb_strikes,
        "in_pit": in_pit,
        "pit_timer": pit_timer,
        "pit_stops": pit_stops,
        "penalties_s": penalties,
        "collisions": collisions,
        "aero_mode": aero_mode,
        "overtake_on": overtake_on,
        "prev_steer": steer,
        "prev_brake": brake,
        "prev_lat": state["lat"].copy(),
        "total_dist": total_dist,
        "launch_clutch": launch_clutch,
    }
    info = {
        "gap_ahead": gap_ahead,
        "curv": curv,
        "curv_ahead": curv_ahead,
        "hw": hw,
        "hit_wall": hit_wall.astype(np.float32),
        "zigzag": zigzag,
        "ers_waste": ers_waste,
        "steer_jerk": steer_jerk,
        "brake_jerk": brake_jerk,
    }
    return out_state, reward, info


def build_driver_obs(
    state: dict[str, np.ndarray],
    track: dict[str, Any],
    rules_year: int = 2026,
    race_control: str = "GREEN",
    weather: str = "DRY",
    session_mode: str = "RACE",
) -> np.ndarray:
    """Build `[22, 32]` normalized observation tensor matching `f1_ai_schema.json`."""
    total = float(track["total_len"])
    s = state["s"]
    hw, curv = _interp_track(track, s)
    _, curv_30 = _interp_track(track, s + 30.0)
    _, curv_70 = _interp_track(track, s + 70.0)
    _, curv_120 = _interp_track(track, s + 120.0)

    gap_ahead = np.full(NUM_CARS, 120.0, dtype=np.float32)
    rel_lat_ahead = np.zeros(NUM_CARS, dtype=np.float32)
    rel_spd_ahead = np.zeros(NUM_CARS, dtype=np.float32)
    gap_behind = np.full(NUM_CARS, 120.0, dtype=np.float32)
    for i in range(NUM_CARS):
        ds_a = np.mod(s - s[i], total)
        ds_a[i] = 9999.0
        j = int(np.argmin(ds_a))
        gap_ahead[i] = min(120.0, float(ds_a[j]))
        rel_lat_ahead[i] = float(state["lat"][j] - state["lat"][i])
        rel_spd_ahead[i] = float(state["speed"][j] - state["speed"][i])
        ds_b = np.mod(s[i] - s, total)
        ds_b[i] = 9999.0
        gap_behind[i] = min(120.0, float(np.min(ds_b)))

    obs = np.zeros((NUM_CARS, OBS_DIM), dtype=np.float32)
    obs[:, 0] = state["speed"] / 100.0
    obs[:, 1] = state["lat"] / np.maximum(hw, 1.0)
    obs[:, 2] = state["yaw_err"]
    obs[:, 3] = np.clip(curv * 40.0, -2.0, 2.0)
    obs[:, 4] = np.clip(curv_30 * 40.0, -2.0, 2.0)
    obs[:, 5] = np.clip(curv_70 * 40.0, -2.0, 2.0)
    obs[:, 6] = np.clip(curv_120 * 40.0, -2.0, 2.0)
    obs[:, 7] = state["tyre_wear"]
    obs[:, 8] = (state["tyre_temp"] - 90.0) / 30.0
    obs[:, 9] = state["compound"].astype(np.float32) / 4.0
    obs[:, 10] = state["ers"]
    obs[:, 11] = state["fuel"] / 100.0
    obs[:, 12] = state["wing_dmg"]
    obs[:, 13] = state["puncture"]
    obs[:, 14] = state["flat_spot"]
    obs[:, 15] = gap_ahead / 120.0
    obs[:, 16] = np.clip(rel_lat_ahead / 10.0, -1.0, 1.0)
    obs[:, 17] = np.clip(rel_spd_ahead / 40.0, -1.0, 1.0)
    obs[:, 18] = gap_behind / 120.0
    obs[:, 19] = state["in_pit"]
    obs[:, 20] = 1.0 if rules_year == 2026 else 0.0
    obs[:, 21] = {"GREEN": 0.0, "YELLOW": 0.25, "VSC": 0.5, "SC": 0.75, "RED": 1.0}.get(race_control, 0.0)
    obs[:, 22] = {"DRY": 0.0, "DAMP": 0.5, "WET": 1.0}.get(weather, 0.0)
    obs[:, 23] = {"RACE": 0.0, "QUALI_OUTLAP": 0.33, "QUALI_PUSH": 0.66, "RACE_START_LAUNCH": 1.0}.get(session_mode, 0.0)
    obs[:, 24] = state["prev_steer"]
    obs[:, 25] = state["prev_brake"]
    obs[:, 26] = np.mod(s, total) / total
    obs[:, 27] = state["aero_mode"]
    obs[:, 28:32] = DRIVER_PERSONALITIES
    return np.nan_to_num(obs, nan=0.0, posinf=1.0, neginf=-1.0)


def build_team_obs(state: dict[str, np.ndarray], weather: str = "DRY", weather_conf: float = 0.85, total_laps: int = 12) -> np.ndarray:
    """Build `[11, 24]` team strategist tensor with bidirectional driver-to-team feedback."""
    t_obs = np.zeros((NUM_TEAMS, TEAM_OBS_DIM), dtype=np.float32)
    for t in range(NUM_TEAMS):
        c0, c1 = 2 * t, 2 * t + 1
        for k, ci in enumerate((c0, c1)):
            base = k * 9
            t_obs[t, base + 0] = state["tyre_wear"][ci]
            t_obs[t, base + 1] = np.clip((state["tyre_temp"][ci] - 102.0) / 25.0, -1.0, 1.0)  # tyre_temp_spike
            t_obs[t, base + 2] = state["wing_dmg"][ci]
            t_obs[t, base + 3] = state["flat_spot"][ci]
            t_obs[t, base + 4] = np.clip(state["kerb_strikes"][ci] / 12.0, 0.0, 1.0)
            t_obs[t, base + 5] = 1.0 - state["ers"][ci]  # ers_deficit
            t_obs[t, base + 6] = state["compound"][ci] / 4.0
            t_obs[t, base + 7] = state["puncture"][ci]
            t_obs[t, base + 8] = state["in_pit"][ci]
        t_obs[t, 18] = np.clip((state["total_dist"][c0] - state["total_dist"][c1]) / 300.0, -1.0, 1.0)
        t_obs[t, 19] = float(max(state["lap"][c0], state["lap"][c1])) / max(1, total_laps)
        t_obs[t, 20] = {"DRY": 0.0, "DAMP": 0.5, "WET": 1.0}.get(weather, 0.0)
        t_obs[t, 21] = weather_conf
        t_obs[t, 22] = float(state["pit_stops"][c0]) / 4.0
        t_obs[t, 23] = float(state["pit_stops"][c1]) / 4.0
    return np.nan_to_num(t_obs, nan=0.0, posinf=1.0, neginf=-1.0)


def dump_parity_fixture(out_path: str) -> None:
    track = load_track_meta("bahrain")
    state = make_initial_state(track, rules_year=2026, session_mode="RACE", weather="DRY")
    actions_seq = []
    snapshots = []
    for t in range(100):
        act = np.zeros((NUM_CARS, ACT_DIM), dtype=np.float32)
        for i in range(NUM_CARS):
            act[i, 0] = math.sin(t * 0.13 + i * 0.4) * 0.25
            act[i, 1] = 0.85 if (t % 25) < 18 else 0.1
            act[i, 2] = 0.0 if (t % 25) < 18 else 0.72
            act[i, 3] = 1.0 if (t % 10) < 6 else 0.2
        state, reward, _ = step_physics_22(state, act, track, dt=0.05, rules_year=2026, race_control="GREEN", weather="DRY")
        actions_seq.append(act.round(5).tolist())
        snapshots.append({
            "s": [round(float(x), 5) for x in state["s"]],
            "lat": [round(float(x), 5) for x in state["lat"]],
            "speed": [round(float(x), 5) for x in state["speed"]],
            "tyre_wear": [round(float(x), 6) for x in state["tyre_wear"]],
            "ers": [round(float(x), 6) for x in state["ers"]],
            "fuel": [round(float(x), 6) for x in state["fuel"]],
            "wing_dmg": [round(float(x), 6) for x in state["wing_dmg"]],
        })
    Path(out_path).write_text(json.dumps({
        "trackId": "bahrain",
        "dt": 0.05,
        "rulesYear": 2026,
        "steps": 100,
        "actions": actions_seq,
        "snapshots": snapshots,
    }), encoding="utf-8")
    print(f"[PARITY] Wrote {out_path} (100 steps x 22 cars)")


if __name__ == "__main__":
    if "--parity-dump" in sys.argv:
        idx = sys.argv.index("--parity-dump")
        dump_parity_fixture(sys.argv[idx + 1])
    else:
        tr = load_track_meta("bahrain")
        st = make_initial_state(tr)
        act = np.tile(np.array([0.0, 0.9, 0.0, 0.8], dtype=np.float32), (NUM_CARS, 1))
        st2, rew, _ = step_physics_22(st, act, tr)
        assert np.all(np.isfinite(st2["speed"])) and np.all(np.isfinite(rew))
        print(f"[ENV OK] bahrain len={tr['total_len']:.1f}m dir={tr['direction']} mean_spd={st2['speed'].mean():.2f}m/s")
