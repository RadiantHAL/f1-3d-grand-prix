import { CarTelemetrySnapshot, DetectedIncident, progressToSector } from "./types";

export interface WeatherHazardSnapshot {
  weather: "dry" | "damp" | "wet";
  rainIntensity: number; // 0..1
  standingWater: boolean;
}

export class IncidentDetection {
  private readonly cooldownByKey = new Map<string, number>();
  private readonly debrisSpots: Array<{ id: string; sector: 0 | 1 | 2; progress: number; expiresAt: number }> = [];
  private seq = 0;

  public reset(): void {
    this.cooldownByKey.clear();
    this.debrisSpots.length = 0;
    this.seq = 0;
  }

  public addDebris(progress: number, now: number, durationSecs = 22): void {
    this.seq += 1;
    this.debrisSpots.push({
      id: `debris_${this.seq}`,
      sector: progressToSector(progress),
      progress: ((progress % 1) + 1) % 1,
      expiresAt: now + durationSecs,
    });
  }

  public detect(
    cars: readonly CarTelemetrySnapshot[],
    weather: WeatherHazardSnapshot,
    now: number,
    isTimedSession: boolean
  ): DetectedIncident[] {
    const found: DetectedIncident[] = [];
    // Prune expired debris & cooldowns
    for (let i = this.debrisSpots.length - 1; i >= 0; i--) {
      if (this.debrisSpots[i].expiresAt <= now) this.debrisSpots.splice(i, 1);
    }
    for (const [k, exp] of this.cooldownByKey.entries()) {
      if (exp <= now) this.cooldownByKey.delete(k);
    }

    const canEmit = (key: string, cooldownSecs: number): boolean => {
      if (this.cooldownByKey.has(key)) return false;
      this.cooldownByKey.set(key, now + cooldownSecs);
      return true;
    };

    for (const c of cars) {
      if (c.finished || c.inPitLane || c.pitting) continue;
      const sector = progressToSector(c.totalProgress);
      const frac = ((c.totalProgress % 1) + 1) % 1;
      const blocking = Math.abs(c.lateralOffset) < Math.max(2.5, c.trackHalfWidth * 0.55);

      if (c.collidedRecently && c.collisionIntensity > 0.2) {
        const key = `col_s${sector}_c${c.index}`;
        if (canEmit(key, 6.0)) {
          this.seq += 1;
          found.push({
            id: `inc_col_${this.seq}`,
            kind: "collision",
            sector,
            progress: frac,
            carIndices: [c.index],
            intensity: Math.min(1, c.collisionIntensity),
            timestamp: now,
            blockingLine: blocking,
          });
          if (c.collisionIntensity >= 0.72) {
            this.addDebris(frac, now, 20);
          }
        }
      }

      if (c.spinning) {
        const key = `spin_s${sector}_c${c.index}`;
        if (canEmit(key, 5.0)) {
          this.seq += 1;
          found.push({
            id: `inc_spin_${this.seq}`,
            kind: "blocking_line",
            sector,
            progress: frac,
            carIndices: [c.index],
            intensity: blocking ? 0.46 : 0.36,
            timestamp: now,
            blockingLine: blocking,
          });
        }
      } else if (!isTimedSession && now > 5.0 && Math.abs(c.speed) < 5.5 && !c.isPlayer) {
        const key = `stop_s${sector}_c${c.index}`;
        if (canEmit(key, 7.0)) {
          this.seq += 1;
          found.push({
            id: `inc_stop_${this.seq}`,
            kind: blocking ? "blocking_line" : "stopped_car",
            sector,
            progress: frac,
            carIndices: [c.index],
            intensity: blocking ? 0.58 : 0.34,
            timestamp: now,
            blockingLine: blocking,
          });
        }
      }

      if (c.damageMax >= 0.92 && Math.abs(c.speed) < 12) {
        const key = `dmg_s${sector}_c${c.index}`;
        if (canEmit(key, 10.0)) {
          this.seq += 1;
          found.push({
            id: `inc_dmg_${this.seq}`,
            kind: "damaged_car",
            sector,
            progress: frac,
            carIndices: [c.index],
            intensity: Math.min(1, c.damageMax),
            timestamp: now,
            blockingLine: blocking,
          });
        }
      }
    }

    for (const d of this.debrisSpots) {
      const key = `deb_${d.id}`;
      if (canEmit(key, 8.0)) {
        found.push({
          id: `inc_${d.id}`,
          kind: "debris",
          sector: d.sector,
          progress: d.progress,
          carIndices: [],
          intensity: 0.62,
          timestamp: now,
          blockingLine: true,
        });
      }
    }

    if (weather.weather === "wet" && weather.rainIntensity >= 0.92 && weather.standingWater) {
      if (canEmit("weather_extreme", 30.0)) {
        this.seq += 1;
        found.push({
          id: `inc_wx_${this.seq}`,
          kind: "severe_weather",
          sector: 0,
          progress: 0,
          carIndices: [],
          intensity: 0.96,
          timestamp: now,
          blockingLine: true,
        });
      }
    }

    return found;
  }
}
