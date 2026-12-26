import { CarTelemetrySnapshot, CategorySafetyRules } from "./types";

export type VscPhase =
  | "INACTIVE"
  | "VSC_DEPLOYING"
  | "VSC_ACTIVE"
  | "VSC_ENDING"
  | "GREEN_FLAG";

export const VSC_DEPLOY_GRACE_SECS = 4.0;
export const VSC_NEGATIVE_RECOVERY_SECS = 5.0;
export const VSC_PENALTY_COOLDOWN_SECS = 9.0; // within 8–10s FIA anti-spam cooldown

export class VirtualSafetyCarManager {
  public active = false;
  public ending = false;
  public phase: VscPhase = "INACTIVE";
  public remainingSecs = 0;
  public graceRemaining = 0;
  public endingDurationSecs = 12.0;

  /**
   * Positive = compliant (slower than VSC reference pace),
   * Negative = too fast (above VSC reference pace).
   */
  public playerDeltaSecs = 0;
  public playerSpeeding = false;
  public negativeDeltaTimer = 0;
  public penaltyCooldown = 0;

  public reset(): void {
    this.active = false;
    this.ending = false;
    this.phase = "INACTIVE";
    this.remainingSecs = 0;
    this.graceRemaining = 0;
    this.endingDurationSecs = 12.0;
    this.playerDeltaSecs = 0;
    this.playerSpeeding = false;
    this.negativeDeltaTimer = 0;
    this.penaltyCooldown = 0;
  }

  public deploy(durationSecs = 28, endingSecs?: number): boolean {
    if (this.active) return false;
    this.active = true;
    this.ending = false;
    this.phase = "VSC_DEPLOYING";
    this.graceRemaining = VSC_DEPLOY_GRACE_SECS;
    // Randomized 10–15s FIA VSC ending window unless caller explicitly pins a value
    const randEnding =
      endingSecs !== undefined
        ? Math.max(10, Math.min(15, endingSecs))
        : 10 + Math.random() * 5;
    this.endingDurationSecs = randEnding;
    // Ensure total duration always covers deploying grace + active window + ending window
    this.remainingSecs = Math.max(durationSecs, VSC_DEPLOY_GRACE_SECS + this.endingDurationSecs + 4);
    this.playerDeltaSecs = 0.5;
    this.playerSpeeding = false;
    this.negativeDeltaTimer = 0;
    this.penaltyCooldown = 0;
    return true;
  }

  public endNow(): void {
    this.reset();
  }

  public triggerEnding(endingSecs?: number): boolean {
    if (!this.active || this.ending) return false;
    const dur =
      endingSecs !== undefined
        ? Math.max(10, Math.min(15, endingSecs))
        : 10 + Math.random() * 5;
    this.endingDurationSecs = dur;
    this.remainingSecs = Math.min(this.remainingSecs, dur);
    this.graceRemaining = 0;
    this.ending = true;
    this.phase = "VSC_ENDING";
    return true;
  }

  public update(
    dt: number,
    rules: CategorySafetyRules,
    player: CarTelemetrySnapshot | null
  ): {
    justStartedActive: boolean;
    justStartedEnding: boolean;
    justCleared: boolean;
    penaltySecs: number;
    warningActive: boolean;
  } {
    let justStartedActive = false;
    let justStartedEnding = false;
    let justCleared = false;
    let penaltySecs = 0;

    if (this.penaltyCooldown > 0) {
      this.penaltyCooldown = Math.max(0, this.penaltyCooldown - dt);
    }

    if (!this.active) {
      this.phase = "INACTIVE";
      this.playerDeltaSecs = 0;
      this.playerSpeeding = false;
      this.negativeDeltaTimer = 0;
      return {
        justStartedActive,
        justStartedEnding,
        justCleared,
        penaltySecs,
        warningActive: false,
      };
    }

    const safeDt = Math.max(0, dt);
    this.remainingSecs = Math.max(0, this.remainingSecs - safeDt);

    // Phase 1: VSC_DEPLOYING (4.0s grace period — ZERO penalties while decelerating)
    if (this.phase === "VSC_DEPLOYING") {
      this.graceRemaining = Math.max(0, this.graceRemaining - safeDt);
      this.playerSpeeding = false;
      this.negativeDeltaTimer = 0;
      this.playerDeltaSecs = 0.5;
      if (this.graceRemaining <= 0) {
        this.phase = "VSC_ACTIVE";
        justStartedActive = true;
      }
      if (this.remainingSecs <= 0) {
        this.reset();
        this.phase = "GREEN_FLAG";
        justCleared = true;
      }
      return {
        justStartedActive,
        justStartedEnding,
        justCleared,
        penaltySecs: 0,
        warningActive: false,
      };
    }

    // Phase 2 -> Phase 3: VSC_ENDING (randomized 10–15s window)
    if (!this.ending && this.remainingSecs <= this.endingDurationSecs && this.remainingSecs > 0) {
      this.ending = true;
      this.phase = "VSC_ENDING";
      justStartedEnding = true;
    }

    // Delta enforcement during VSC_ACTIVE and VSC_ENDING (positive delta pace, 5.0s recovery timer)
    if (player && !player.inPitLane && !player.pitting && !player.finished && !player.retired) {
      const targetSpeedMs = Math.max(15, rules.vscSpeedCapMs);
      const actualSpeedMs = Math.abs(player.speed);
      const rate = (targetSpeedMs - actualSpeedMs) / targetSpeedMs;
      this.playerDeltaSecs = Math.max(-9.99, Math.min(9.99, this.playerDeltaSecs + rate * safeDt));

      if (this.playerDeltaSecs < 0) {
        this.playerSpeeding = true;
        this.negativeDeltaTimer += safeDt;
        if (
          this.negativeDeltaTimer >= VSC_NEGATIVE_RECOVERY_SECS &&
          this.penaltyCooldown <= 0
        ) {
          penaltySecs = 5;
          this.penaltyCooldown = VSC_PENALTY_COOLDOWN_SECS;
          this.negativeDeltaTimer = 0;
        }
      } else {
        this.playerSpeeding = false;
        this.negativeDeltaTimer = 0;
      }
    } else {
      // Pitting / finished pauses delta enforcement cleanly
      this.playerDeltaSecs = 0;
      this.playerSpeeding = false;
      this.negativeDeltaTimer = 0;
    }

    // Phase 4: GREEN_FLAG — clear delta enforcement immediately
    if (this.remainingSecs <= 0) {
      this.reset();
      this.phase = "GREEN_FLAG";
      justCleared = true;
    }

    return {
      justStartedActive,
      justStartedEnding,
      justCleared,
      penaltySecs,
      warningActive: this.playerSpeeding,
    };
  }
}
