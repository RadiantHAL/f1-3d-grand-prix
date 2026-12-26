import { CarTelemetrySnapshot, DetectedIncident, progressToSector } from "./types";

export interface WeatherHazardSnapshot {
  weather: "dry" | "damp" | "wet";
  rainIntensity: number; // 0..1
  standingWater: boolean;
}

const RECOVERY_WINDOW_SECS = 4.0;
const BLOCKAGE_HOLD_SECS = 6.0;
const LIGHT_COLLISION_INTENSITY = 0.3;

export class IncidentDetection {
  private readonly cooldownByKey = new Map<string, number>();
  private readonly stallTimers = new Map<number, number>();
  private readonly spinTimers = new Map<number, number>();
  private readonly blockageTimerBySector: [number, number, number] = [0, 0, 0];
  private readonly debrisSpots: Array<{
    id: string;
    sector: 0 | 1 | 2;
    progress: number;
    expiresAt: number;
  }> = [];
  private seq = 0;

  public reset(): void {
    this.cooldownByKey.clear();
    this.stallTimers.clear();
    this.spinTimers.clear();
    this.blockageTimerBySector[0] = 0;
    this.blockageTimerBySector[1] = 0;
    this.blockageTimerBySector[2] = 0;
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
    isTimedSession: boolean,
    dt = 0.1
  ): DetectedIncident[] {
    const found: DetectedIncident[] = [];
    const safeDt = Math.max(0, Math.min(dt, 1.0));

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

    const blockingWrecksBySector: [number[], number[], number[]] = [[], [], []];
    const blockedLateralBySector: [number, number, number] = [0, 0, 0];

    for (const c of cars) {
      if (c.finished || c.inPitLane || c.pitting) {
        this.stallTimers.delete(c.index);
        this.spinTimers.delete(c.index);
        continue;
      }

      const sector = progressToSector(c.totalProgress);
      const frac = ((c.totalProgress % 1) + 1) % 1;
      const onOrNearLine = Math.abs(c.lateralOffset) < Math.max(2.5, c.trackHalfWidth * 0.58);

      // Track multi-car track blockage (3+ wrecked/immobilized cars blocking >70% width for >6s)
      const isWreckedStopped =
        Math.abs(c.speed) < 3.5 && (c.damageMax >= 0.85 || Boolean(c.retired));
      if (isWreckedStopped && Math.abs(c.lateralOffset) <= c.trackHalfWidth * 0.92) {
        blockingWrecksBySector[sector].push(c.index);
        const carWidthCoverage = Math.min(0.32, 2.2 / Math.max(c.trackHalfWidth * 2, 6));
        blockedLateralBySector[sector] = Math.min(
          1,
          blockedLateralBySector[sector] + Math.max(carWidthCoverage, 0.25)
        );
      }

      // 1. Collisions — ignore light wheel-to-wheel rubs (< 0.30 intensity)
      if (c.collidedRecently && c.collisionIntensity >= LIGHT_COLLISION_INTENSITY) {
        const key = `col_s${sector}_c${c.index}`;
        if (canEmit(key, 6.5)) {
          this.seq += 1;
          found.push({
            id: `inc_col_${this.seq}`,
            kind: "collision",
            sector,
            progress: frac,
            carIndices: [c.index],
            // Cap single-car collision intensity so it can escalate up to SC, never direct Red Flag
            intensity: Math.min(0.89, c.collisionIntensity),
            timestamp: now,
            blockingLine: onOrNearLine,
          });
          if (c.collisionIntensity >= 0.72) {
            this.addDebris(frac, now, 20);
          }
        }
      }

      // 2. Spun / stalled cars — immediate Single Yellow, 4.0s recovery window before escalation
      if (c.spinning) {
        const spunSecs = (this.spinTimers.get(c.index) ?? 0) + safeDt;
        this.spinTimers.set(c.index, spunSecs);

        if (spunSecs < RECOVERY_WINDOW_SECS) {
          const key = `spin_yel_s${sector}_c${c.index}`;
          if (canEmit(key, 4.0)) {
            this.seq += 1;
            found.push({
              id: `inc_spin_${this.seq}`,
              kind: "blocking_line",
              sector,
              progress: frac,
              carIndices: [c.index],
              // LOW -> SINGLE_YELLOW during recovery window
              intensity: 0.28,
              timestamp: now,
              blockingLine: false,
            });
          }
        } else {
          const key = `spin_esc_s${sector}_c${c.index}`;
          if (canEmit(key, 6.0)) {
            this.seq += 1;
            found.push({
              id: `inc_spin_esc_${this.seq}`,
              kind: "blocking_line",
              sector,
              progress: frac,
              carIndices: [c.index],
              // MEDIUM -> DOUBLE_YELLOW if car fails to recover within 4s
              intensity: onOrNearLine ? 0.5 : 0.4,
              timestamp: now,
              blockingLine: onOrNearLine,
            });
          }
        }
      } else {
        this.spinTimers.delete(c.index);
      }

      // 3. Stopped / stalled AI cars — 4.0s recovery window before escalating from Single Yellow
      if (!isTimedSession && now > 5.0 && Math.abs(c.speed) < 5.5 && !c.isPlayer && !c.spinning) {
        const stoppedSecs = (this.stallTimers.get(c.index) ?? 0) + safeDt;
        this.stallTimers.set(c.index, stoppedSecs);

        if (stoppedSecs < RECOVERY_WINDOW_SECS) {
          const key = `stop_yel_s${sector}_c${c.index}`;
          if (canEmit(key, 4.5)) {
            this.seq += 1;
            found.push({
              id: `inc_stop_yel_${this.seq}`,
              kind: "stopped_car",
              sector,
              progress: frac,
              carIndices: [c.index],
              intensity: 0.28, // SINGLE_YELLOW while recovering
              timestamp: now,
              blockingLine: false,
            });
          }
        } else {
          const key = `stop_esc_s${sector}_c${c.index}`;
          if (canEmit(key, 7.0)) {
            this.seq += 1;
            found.push({
              id: `inc_stop_esc_${this.seq}`,
              kind: onOrNearLine ? "blocking_line" : "stopped_car",
              sector,
              progress: frac,
              carIndices: [c.index],
              // On line after 4s -> DOUBLE_YELLOW/VSC; safe runoff -> VSC/DOUBLE_YELLOW
              intensity: onOrNearLine ? 0.64 : 0.48,
              timestamp: now,
              blockingLine: onOrNearLine,
            });
          }
        }
      } else {
        this.stallTimers.delete(c.index);
      }

      // 4. Off-track car (local single yellow only)
      if (c.offTrack && !c.spinning && Math.abs(c.speed) < 28) {
        const key = `off_s${sector}_c${c.index}`;
        if (canEmit(key, 5.0)) {
          this.seq += 1;
          found.push({
            id: `inc_off_${this.seq}`,
            kind: "stopped_car",
            sector,
            progress: frac,
            carIndices: [c.index],
            intensity: 0.25,
            timestamp: now,
            blockingLine: false,
          });
        }
      }

      // 5. Heavily damaged stopped car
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
            intensity: Math.min(0.84, c.damageMax),
            timestamp: now,
            blockingLine: onOrNearLine,
          });
        }
      }
    }

    // 6. Strict multi-car track blockage check for Red Flag:
    //    3+ cars wrecked/immobilized blocking >70% width for >6 consecutive seconds
    for (const s of [0, 1, 2] as const) {
      const wrecks = blockingWrecksBySector[s];
      const blockedRatio = Math.max(blockedLateralBySector[s], wrecks.length >= 3 ? 0.75 : 0);
      if (!isTimedSession && wrecks.length >= 3 && blockedRatio > 0.7) {
        this.blockageTimerBySector[s] += safeDt;
        if (this.blockageTimerBySector[s] >= BLOCKAGE_HOLD_SECS) {
          const key = `blocked_s${s}`;
          if (canEmit(key, 20.0)) {
            this.seq += 1;
            found.push({
              id: `inc_block_${this.seq}`,
              kind: "blocking_line",
              sector: s,
              progress: (s + 0.5) / 3,
              carIndices: [...wrecks],
              intensity: 0.97,
              timestamp: now,
              blockingLine: true,
            });
          }
        }
      } else {
        this.blockageTimerBySector[s] = 0;
      }
    }

    // 7. Track debris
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

    // 8. Extreme heavy-rain aquaplaning
    if (weather.weather === "wet" && weather.rainIntensity >= 0.94 && weather.standingWater) {
      if (canEmit("weather_extreme", 30.0)) {
        this.seq += 1;
        found.push({
          id: `inc_wx_${this.seq}`,
          kind: "severe_weather",
          sector: 0,
          progress: 0,
          carIndices: [],
          intensity: 0.98,
          timestamp: now,
          blockingLine: true,
        });
      }
    }

    return found;
  }
}
