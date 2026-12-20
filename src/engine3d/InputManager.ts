export class InputManager {
  private held = new Set<string>();
  private justPressed = new Set<string>();

  constructor() {
    window.addEventListener("keydown", this.onKeyDown);
    window.addEventListener("keyup", this.onKeyUp);
    window.addEventListener("blur", this.onBlur);
  }

  private onKeyDown = (e: KeyboardEvent): void => {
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
    this.justPressed.clear();
  };

  public isHeld(code: string): boolean {
    return this.held.has(code);
  }

  public isAnyHeld(codes: readonly string[]): boolean {
    return codes.some((c) => this.held.has(c));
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
