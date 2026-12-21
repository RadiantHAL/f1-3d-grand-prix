import { SectorFlag } from "./types";

export class YellowFlagManager {
  private readonly singleTimers: [number, number, number] = [0, 0, 0];
  private readonly doubleTimers: [number, number, number] = [0, 0, 0];

  public reset(): void {
    this.singleTimers[0] = 0;
    this.singleTimers[1] = 0;
    this.singleTimers[2] = 0;
    this.doubleTimers[0] = 0;
    this.doubleTimers[1] = 0;
    this.doubleTimers[2] = 0;
  }

  public triggerSector(sector: 0 | 1 | 2, isDouble: boolean, durationSecs = 6.5): void {
    if (isDouble) {
      this.doubleTimers[sector] = Math.max(this.doubleTimers[sector], durationSecs);
    } else {
      this.singleTimers[sector] = Math.max(this.singleTimers[sector], durationSecs);
    }
  }

  public triggerAll(isDouble: boolean, durationSecs = 6.5): void {
    this.triggerSector(0, isDouble, durationSecs);
    this.triggerSector(1, isDouble, durationSecs);
    this.triggerSector(2, isDouble, durationSecs);
  }

  public clearAll(): void {
    this.reset();
  }

  public update(dt: number): void {
    for (let s = 0; s < 3; s++) {
      if (this.singleTimers[s] > 0) this.singleTimers[s] = Math.max(0, this.singleTimers[s] - dt);
      if (this.doubleTimers[s] > 0) this.doubleTimers[s] = Math.max(0, this.doubleTimers[s] - dt);
    }
  }

  public getSectorFlag(sector: 0 | 1 | 2): SectorFlag {
    if (this.doubleTimers[sector] > 0) return "DOUBLE_YELLOW";
    if (this.singleTimers[sector] > 0) return "YELLOW";
    return "GREEN";
  }

  public getSectorFlags(): [SectorFlag, SectorFlag, SectorFlag] {
    return [this.getSectorFlag(0), this.getSectorFlag(1), this.getSectorFlag(2)];
  }

  public anyDoubleYellow(): boolean {
    return this.doubleTimers[0] > 0 || this.doubleTimers[1] > 0 || this.doubleTimers[2] > 0;
  }

  public anyYellow(): boolean {
    return (
      this.anyDoubleYellow() ||
      this.singleTimers[0] > 0 ||
      this.singleTimers[1] > 0 ||
      this.singleTimers[2] > 0
    );
  }
}
