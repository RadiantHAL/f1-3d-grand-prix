import { CarTelemetrySnapshot, CategorySafetyRules } from "./types";

export class VirtualSafetyCarManager {
  public active = false;
  public ending = false;
  public remainingSecs = 0;
  public playerDeltaSecs = 0;
  public playerSpeeding = false;

  private warningCooldown = 0;
  private endingWindowSecs = 4.5;

  public reset(): void {
    this.active = false;
    this.ending = false;
    this.remainingSecs = 0;
    this.playerDeltaSecs = 0;
    this.playerSpeeding = false;
    this.warningCooldown = 0;
  }

  public deploy(durationSecs = 16): boolean {
    if (this.active) return false;
    this.active = true;
    this.ending = false;
    this.remainingSecs = Math.max(8, durationSecs);
    this.playerDeltaSecs = 0;
    this.playerSpeeding = false;
    return true;
  }

  public endNow(): void {
    this.reset();
  }

  public update(
    dt: number,
    rules: CategorySafetyRules,
    player: CarTelemetrySnapshot | null
  ): {
    justStartedEnding: boolean;
    justCleared: boolean;
    penaltySecs: number;
  } {
    let justStartedEnding = false;
    let justCleared = false;
    let penaltySecs = 0;

    if (this.warningCooldown > 0) this.warningCooldown = Math.max(0, this.warningCooldown - dt);

    if (!this.active) {
      this.playerDeltaSecs = 0;
      this.playerSpeeding = false;
      return { justStartedEnding, justCleared, penaltySecs };
    }

    this.remainingSecs = Math.max(0, this.remainingSecs - dt);
    if (!this.ending && this.remainingSecs <= this.endingWindowSecs && this.remainingSecs > 0) {
      this.ending = true;
      justStartedEnding = true;
    }

    if (player && !player.inPitLane && !player.pitting && !player.finished) {
      const diff = rules.vscSpeedCapMs - Math.abs(player.speed);
      this.playerDeltaSecs = Math.max(-9.9, Math.min(9.9, diff * 0.08));
      this.playerSpeeding = diff < -3.0;
      if (this.playerSpeeding && this.warningCooldown <= 0) {
        this.warningCooldown = 4.5;
        penaltySecs = 5;
      }
    } else {
      this.playerDeltaSecs = 0;
      this.playerSpeeding = false;
    }

    if (this.remainingSecs <= 0) {
      this.reset();
      justCleared = true;
    }

    return { justStartedEnding, justCleared, penaltySecs };
  }
}
