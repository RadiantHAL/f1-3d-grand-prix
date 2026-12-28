export class InputManager {
  private held = new Set<string>();
  private virtualHeld = new Set<string>();
  private justPressed = new Set<string>();
  private analogSteer: number | null = null;

  constructor() {
    window.addEventListener("keydown", this.onKeyDown);
    window.addEventListener("keyup", this.onKeyUp);
    window.addEventListener("blur", this.onBlur);
  }

  private onKeyDown = (e: KeyboardEvent): void => {
    const active = document.activeElement as HTMLElement | null;
    if (
      e.code !== "Escape" &&
      active &&
      (active.tagName === "INPUT" ||
        active.tagName === "TEXTAREA" ||
        active.tagName === "SELECT" ||
        active.isContentEditable)
    ) {
      return;
    }
    if (e.repeat) return;
    if (
      ["Space", "Tab", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(e.code)
    ) {
      e.preventDefault();
    }
    if (!this.held.has(e.code)) {
      this.justPressed.add(e.code);
    }
    this.held.add(e.code);
  };

  private onKeyUp = (e: KeyboardEvent): void => {
    this.held.delete(e.code);
  };

  private onBlur = (): void => {
    this.held.clear();
    this.virtualHeld.clear();
    this.justPressed.clear();
    this.analogSteer = null;
  };

  public setAnalogSteer(value: number | null): void {
    this.analogSteer = value === null ? null : Math.max(-1, Math.min(1, value));
  }

  public getAnalogSteer(): number | null {
    return this.analogSteer;
  }

  public setVirtualHeld(code: string, down: boolean): void {
    if (down) {
      if (!this.virtualHeld.has(code)) {
        this.justPressed.add(code);
      }
      this.virtualHeld.add(code);
    } else {
      this.virtualHeld.delete(code);
    }
  }

  public triggerVirtualPress(code: string): void {
    this.justPressed.add(code);
  }

  public isHeld(code: string): boolean {
    return this.held.has(code) || this.virtualHeld.has(code);
  }

  public isAnyHeld(codes: readonly string[]): boolean {
    return codes.some((c) => this.held.has(c) || this.virtualHeld.has(c));
  }

  public wasPressed(code: string): boolean {
    return this.justPressed.has(code);
  }

  public endFrame(): void {
    this.justPressed.clear();
  }

  public dispose(): void {
    window.removeEventListener("keydown", this.onKeyDown);
    window.removeEventListener("keyup", this.onKeyUp);
    window.removeEventListener("blur", this.onBlur);
  }
}
