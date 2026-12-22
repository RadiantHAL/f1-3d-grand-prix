"""Headless motorsport simulation environment for PPO + Curriculum + Self-Play training."""
from __future__ import annotations

import math
from dataclasses import dataclass
from typing import Dict, List, Optional, Tuple

import numpy as np

from .config import ACTION_DIM, CURRICULUM_STAGES, OBS_DIM, VEHICLE_PROFILES, VehicleCategory
from .personalities import get_personality


@dataclass
class OpponentCar:
    s: float
    lat: float
    speed: float
    skill: float  # 0.45 beginner .. 0.98 pro


class RacingSimEnv:
    """Fast vectorized-friendly kinematic+grip racing circuit simulator.

    Matches the game's core physics dimensions (speed, grip, tyre wear/temp,
    fuel, ERS, damage, weather, traffic) with anti-exploit reward shaping.
    """

    def __init__(
        self,
        category: VehicleCategory = "f1",
        stage_id: int = 1,
        seed: int = 42,
        personality: str = "balanced",
    ) -> None:
        self.category = category
        self.profile = VEHICLE_PROFILES[category]
        self.personality = get_personality(personality)
        self.rng = np.random.default_rng(seed)
        self.stage_id = max(1, min(len(CURRICULUM_STAGES), stage_id))
        self.stage = CURRICULUM_STAGES[self.stage_id - 1]

        self.track_len = 4800.0 if category != "nascar" else 4023.0
        self.half_width = 7.5 * self.stage.track_width_scale
        self.dt = 0.08
        self.total_laps = 3 if self.stage_id >= 5 else 1

        # Build deterministic multi-corner track curvature profile (straights, chicanes, hairpins)
        self._build_track_profile()
        self.reset()

    def set_stage(self, stage_id: int) -> None:
        self.stage_id = max(1, min(len(CURRICULUM_STAGES), stage_id))
        self.stage = CURRICULUM_STAGES[self.stage_id - 1]
        self.half_width = 7.5 * self.stage.track_width_scale
        self.total_laps = 3 if self.stage_id >= 5 else 1

    def _build_track_profile(self) -> None:
        self.n_samples = 480
        self.curvature = np.zeros(self.n_samples, dtype=np.float32)
        self.elevation = np.zeros(self.n_samples, dtype=np.float32)
        if self.category == "nascar":
            # High-speed banked oval
            for i in range(self.n_samples):
                u = i / self.n_samples
                if 0.15 < u < 0.35 or 0.65 < u < 0.85:
                    self.curvature[i] = 0.008
                self.elevation[i] = 2.0 * math.sin(u * math.tau)
        else:
            # Road course with fast sweep, chicane, hairpin, and medium corners
            features = [
                (0.12, 0.035, 0.018),  # T1 fast right
                (0.28, 0.025, -0.026), # chicane left
                (0.32, 0.025, 0.026),  # chicane right
                (0.52, 0.040, -0.042), # hairpin
                (0.72, 0.055, 0.016),  # high-speed sweep
                (0.88, 0.030, -0.022), # final corner
            ]
            for i in range(self.n_samples):
                u = i / self.n_samples
                k = 0.0
                for center, width, amp in features:
                    k += amp * math.exp(-0.5 * ((u - center) / width) ** 2)
                self.curvature[i] = k
                self.elevation[i] = 18.0 * math.sin(u * math.tau) + 6.0 * math.cos(u * 2 * math.tau)

    def _sample_curvature(self, s: float) -> float:
        idx = int(((s % self.track_len) / self.track_len) * self.n_samples) % self.n_samples
        return float(self.curvature[idx])

    def _sample_elevation(self, s: float) -> float:
        idx = int(((s % self.track_len) / self.track_len) * self.n_samples) % self.n_samples
        return float(self.elevation[idx])

    def _pick_weather(self) -> Tuple[str, float]:
        w = self.stage.weather
        if w == "mixed":
            w = str(self.rng.choice(["dry", "damp", "wet"], p=[0.55, 0.25, 0.20]))
        grip = 1.0 if w == "dry" else 0.78 if w == "damp" else 0.60
        rain = 0.0 if w == "dry" else 0.45 if w == "damp" else 0.90
        return w, grip if rain >= 0 else 1.0

    def reset(self, opponent_skills: Optional[List[float]] = None) -> np.ndarray:
        self.s = 0.0
        self.lat = 0.0
        self.heading_err = 0.0
        self.speed = 18.0
        self.prev_speed = 18.0
        self.steer = 0.0
        self.prev_steer = 0.0
        self.throttle = 0.0
        self.brake = 0.0
        self.gear = 2
        self.damage = 0.0
        self.fuel = 1.0
        self.ers = 1.0
        self.engine_temp = 92.0
        self.tyre_wear = 1.0
        self.tyre_temp = np.array([82.0, 82.0, 84.0, 84.0], dtype=np.float32)
        self.lap = 1
        self.lap_time = 0.0
        self.best_lap_time = 999.0
        self.steps = 0
        self.stall_steps = 0
        self.offtrack_steps = 0
        self.collision_count = 0
        self.overtake_count = 0
        self.last_s = 0.0
        self.weather, self.weather_grip = self._pick_weather()
        self.rain_intensity = 0.0 if self.weather == "dry" else 0.45 if self.weather == "damp" else 0.9

        # Spawn opponents for wheel-to-wheel / overtaking stages
        self.opponents: List[OpponentCar] = []
        for idx in range(self.stage.opponents):
            skill = (
                opponent_skills[idx]
                if opponent_skills and idx < len(opponent_skills)
                else float(self.rng.uniform(0.55, 0.95))
            )
            self.opponents.append(
                OpponentCar(
                    s=(65.0 + idx * 55.0) % self.track_len,
                    lat=float(self.rng.uniform(-self.half_width * 0.55, self.half_width * 0.55)),
                    speed=self.profile["max_speed_ms"] * skill * 0.65,
                    skill=skill,
                )
            )
        return self._build_obs()

    def _build_obs(self) -> np.ndarray:
        obs = np.zeros(OBS_DIM, dtype=np.float32)
        max_v = self.profile["max_speed_ms"]
        k0 = self._sample_curvature(self.s)
        k1 = self._sample_curvature(self.s + 40.0)
        k2 = self._sample_curvature(self.s + 100.0)
        k3 = self._sample_curvature(self.s + 180.0)
        elev0 = self._sample_elevation(self.s)
        elev1 = self._sample_elevation(self.s + 60.0)

        # Nearest opponent ahead / behind
        gap_ahead = 1.0
        lat_ahead = 0.0
        gap_behind = 1.0
        for opp in self.opponents:
            ds = (opp.s - self.s) % self.track_len
            if ds < 180.0:
                norm = ds / 180.0
                if norm < gap_ahead:
                    gap_ahead = norm
                    lat_ahead = opp.lat / max(self.half_width, 1.0)
            ds_back = (self.s - opp.s) % self.track_len
            if ds_back < 180.0:
                gap_behind = min(gap_behind, ds_back / 180.0)

        obs[0] = self.speed / max_v
        obs[1] = (self.speed - self.prev_speed) / (self.dt * 25.0)
        obs[2] = self.steer
        obs[3] = self.brake
        obs[4] = self.throttle
        obs[5] = self.gear / 8.0
        obs[6] = min(1.0, (self.speed / max_v) * 1.1)
        obs[7] = math.sin(self.heading_err)
        obs[8] = math.cos(self.heading_err)
        obs[9] = self.lat / max(self.half_width, 1.0)
        obs[10] = (self.half_width - abs(self.lat)) / max(self.half_width, 1.0)
        obs[11] = (self.s / self.track_len)
        obs[12] = k0 * 25.0
        obs[13] = k1 * 25.0
        obs[14] = k2 * 25.0
        obs[15] = k3 * 25.0
        obs[16] = (elev1 - elev0) / 10.0
        obs[17] = 1.0 if abs(self.lat) < self.half_width * 0.92 else 0.0  # on asphalt
        obs[18] = 1.0 if 0.92 <= abs(self.lat) / self.half_width <= 1.05 else 0.0  # kerb
        obs[19] = self.weather_grip
        obs[20:24] = np.clip((self.tyre_temp - 40.0) / 90.0, 0.0, 1.5)
        obs[24] = self.tyre_wear
        obs[25] = 0.72  # nominal tyre pressure proxy
        obs[26] = self.tyre_wear * self.weather_grip
        obs[27] = 1.0 - self.tyre_wear
        obs[28] = 0.5  # position proxy
        obs[29] = gap_ahead
        obs[30] = lat_ahead
        obs[31] = gap_behind
        obs[32] = self.lap / max(1, self.total_laps)
        obs[33] = min(1.0, self.lap_time / 120.0)
        obs[34] = max(0.0, 1.0 - ((self.lap - 1) + self.s / self.track_len) / max(1, self.total_laps))
        obs[35] = self.rain_intensity
        obs[36] = 1.0 if self.weather == "wet" else 0.5 if self.weather == "damp" else 0.0
        obs[37] = (36.0 - 15.0 * self.rain_intensity) / 50.0
        obs[38] = self.fuel
        obs[39] = self.ers
        obs[40] = (self.engine_temp - 70.0) / 60.0
        obs[41] = self.damage
        return np.clip(np.nan_to_num(obs, nan=0.0, posinf=1.0, neginf=-1.0), -5.0, 5.0)

    def step(self, action: np.ndarray) -> Tuple[np.ndarray, float, bool, Dict[str, float]]:
        a = np.asarray(action, dtype=np.float32)
        if a.shape[0] != ACTION_DIM or not np.all(np.isfinite(a)):
            a = np.zeros(ACTION_DIM, dtype=np.float32)

        steer = float(np.clip(a[0], -1.0, 1.0))
        throttle = float(np.clip(a[1], 0.0, 1.0))
        brake = float(np.clip(a[2], 0.0, 1.0))
        ers_deploy = float(np.clip(a[3], 0.0, 1.0))

        self.prev_speed = self.speed
        self.prev_steer = self.steer
        self.steer = steer
        self.throttle = throttle
        self.brake = brake

        max_v = self.profile["max_speed_ms"]
        eff_grip = self.profile["grip_base"] * self.weather_grip * (0.55 + 0.45 * self.tyre_wear)
        off_track = abs(self.lat) > self.half_width
        if off_track:
            eff_grip *= 0.62

        # ERS deployment & harvesting
        boost_acc = 0.0
        if ers_deploy > 0.3 and self.ers > 0.02 and throttle > 0.5:
            boost_acc = 3.2 * ers_deploy
            self.ers = max(0.0, self.ers - 0.018 * self.dt * ers_deploy * 6.0)
        elif brake > 0.2:
            self.ers = min(1.0, self.ers + 0.025 * self.dt * brake * 6.0)

        # Longitudinal dynamics
        drag = 0.0022 * self.speed * self.speed
        accel = throttle * self.profile["accel_ms2"] * min(1.1, eff_grip) + boost_acc
        decel = brake * self.profile["brake_ms2"] * min(1.1, eff_grip) + drag
        if off_track:
            decel += 4.5
        self.speed = float(np.clip(self.speed + (accel - decel) * self.dt, 0.0, max_v * 1.04))
        self.gear = int(np.clip(1 + int((self.speed / max_v) * 7.5), 1, 8))

        # Lateral dynamics & cornering
        curvature = self._sample_curvature(self.s)
        yaw_rate = steer * self.profile["turn_rate"] * (0.45 + 0.55 * (1.0 - self.speed / (max_v * 1.6)))
        lat_accel = self.speed * self.speed * abs(curvature) + abs(steer) * self.speed * 0.25
        slip_excess = max(0.0, lat_accel / max(eff_grip * 12.0, 1.0) - 1.0)

        self.heading_err = float(np.clip(self.heading_err + (yaw_rate - curvature * self.speed) * self.dt, -1.6, 1.6))
        self.lat += self.speed * math.sin(self.heading_err) * self.dt
        ds = max(0.0, self.speed * math.cos(self.heading_err) * self.dt)

        self.last_s = self.s
        self.s += ds
        self.lap_time += self.dt
        self.steps += 1

        # Update tyre wear, temps, fuel, engine temp
        wear_delta = (0.00022 + 0.0008 * slip_excess) * self.profile["tyre_wear_rate"] * self.dt * 10.0
        self.tyre_wear = max(0.05, self.tyre_wear - wear_delta)
        target_temp = 75.0 + 35.0 * (self.speed / max_v) + 22.0 * slip_excess - 14.0 * self.rain_intensity
        self.tyre_temp += (target_temp - self.tyre_temp) * self.dt * 0.35
        self.fuel = max(0.05, self.fuel - (0.00018 + 0.0005 * throttle) * self.dt * 8.0)
        self.engine_temp += ((90.0 + 24.0 * throttle) - self.engine_temp) * self.dt * 0.2

        # Move opponents & check collisions / overtakes
        collided = False
        overtook = False
        for opp in self.opponents:
            prev_rel = ((opp.s - self.last_s + self.track_len * 0.5) % self.track_len) - self.track_len * 0.5
            opp_curv = abs(self._sample_curvature(opp.s))
            opp_target_v = max_v * opp.skill * (1.0 - min(0.55, opp_curv * 14.0)) * (0.78 if self.weather == "wet" else 1.0)
            opp.speed += (opp_target_v - opp.speed) * self.dt * 1.2
            opp.s = (opp.s + opp.speed * self.dt) % self.track_len
            cur_rel = ((opp.s - self.s + self.track_len * 0.5) % self.track_len) - self.track_len * 0.5

            if prev_rel > 0 and cur_rel <= 0 and abs(cur_rel) < 20.0:
                overtook = True
                self.overtake_count += 1
            if abs(cur_rel) < 4.5 and abs(opp.lat - self.lat) < 2.1:
                collided = True
                self.collision_count += 1
                self.damage = min(1.0, self.damage + 0.12)
                self.speed *= 0.72

        # Lap completion
        completed_lap = False
        if self.s >= self.track_len:
            self.s -= self.track_len
            completed_lap = True
            self.best_lap_time = min(self.best_lap_time, self.lap_time)
            self.lap_time = 0.0
            self.lap += 1

        # Anti-exploit reward function (zero free points for standing still!)
        pw = self.personality
        speed_ratio = self.speed / max(max_v, 1.0)
        reward = 0.0
        reward += ds * 0.22 * pw.progress_mult  # forward progress along circuit
        line_err = abs(self.lat) / max(self.half_width, 1.0)
        # Gate lane-centering bonus by forward motion so parking cannot farm reward
        if ds > 0.25:
            reward += max(-0.15, 0.14 * (1.0 - line_err)) * speed_ratio * pw.line_mult
        reward -= 0.08 * abs(self.heading_err)  # align heading with track tangent
        reward -= 0.03 * abs(steer - self.prev_steer) * pw.smooth_penalty_mult
        reward -= 0.04 * slip_excess * pw.slip_penalty_mult
        if self.speed < 8.0:
            self.stall_steps += 1
            reward -= 0.45
        else:
            self.stall_steps = 0
        if brake > 0.5 and abs(self._sample_curvature(self.s + 60.0)) < 0.004 and self.speed < max_v * 0.65:
            reward -= 0.12  # unnecessary braking on straight
        if completed_lap:
            reward += 45.0
        if overtook:
            reward += 6.0 * pw.overtake_mult
        if off_track:
            self.offtrack_steps += 1
            reward -= 0.55 * pw.offtrack_penalty_mult
        if collided:
            reward -= 4.5 * pw.collision_penalty_mult
        if abs(self.heading_err) > 1.1:
            reward -= 0.8

        done = False
        crashed = self.damage >= 0.99 or abs(self.lat) > self.half_width * 2.2
        stalled = self.stall_steps >= 80
        finished = self.lap > self.total_laps
        # Gentle, realistic lap completion horizon so all categories (F1/GT/Rally/NASCAR) can finish
        max_steps = 3600 if self.total_laps >= 3 else 1600
        if finished:
            reward += 60.0
            done = True
        elif crashed or stalled:
            reward -= 15.0
            done = True
        elif self.steps >= max_steps:
            done = True

        info: Dict[str, float] = {
            "completed": 1.0 if finished else 0.0,
            "lap": float(self.lap - 1),
            "best_lap": float(self.best_lap_time if self.best_lap_time < 900.0 else 0.0),
            "collisions": float(self.collision_count),
            "offtrack_rate": float(self.offtrack_steps / max(1, self.steps)),
            "overtakes": float(self.overtake_count),
            "crashed": 1.0 if crashed else 0.0,
        }
        return self._build_obs(), float(reward), done, info
