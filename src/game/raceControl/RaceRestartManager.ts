export class RaceRestartManager {
  public active = false;
  public style: "standing" | "rolling" = "rolling";
  public countdownSecs = 0;

  public reset(): void {
    this.active = false;
    this.countdownSecs = 0;
  }

  public begin(style: "standing" | "rolling", durationSecs = 3.0): void {
    this.active = true;
    this.style = style;
    this.countdownSecs = Math.max(0.5, durationSecs);
  }

  public update(dt: number): { justWentGreen: boolean } {
    if (!this.active) return { justWentGreen: false };
    this.countdownSecs = Math.max(0, this.countdownSecs - dt);
    if (this.countdownSecs <= 0) {
      this.active = false;
      return { justWentGreen: true };
    }
    return { justWentGreen: false };
  }
}
