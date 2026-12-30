export interface GamepadInputState {
  connected: boolean;
  name: string;
  steer: number;
  throttle: number;
  brake: number;
  boost: boolean;
  drs: boolean;
  pausePressed: boolean;
  camPressed: boolean;
}

export interface GamepadConfig {
  deadzone: number;
  linearity: number; // 1.0 = linear, 1.5 = gentle center
  rumbleEnabled: boolean;
}

/**
 * Native Gamepad & Steering Wheel Input Poller with deadzone, steering linearity,
 * analog pedals, and dual-actuator rumble haptics (kerbs, gravel, lockup, bump-draft).
 */
export class GamepadController {
  public config: GamepadConfig = {
    deadzone: 0.08,
    linearity: 1.35,
    rumbleEnabled: true,
  };
  private prevPause = false;
  private prevCam = false;
  private lastRumbleAt = 0;

  public poll(): GamepadInputState {
    if (typeof navigator === "undefined" || !navigator.getGamepads) {
      return {
        connected: false,
        name: "",
        steer: 0,
        throttle: 0,
        brake: 0,
        boost: false,
        drs: false,
        pausePressed: false,
        camPressed: false,
      };
    }
    const pads = navigator.getGamepads();
    const gp = pads.find((p) => p && p.connected) ?? null;
    if (!gp) {
      return {
        connected: false,
        name: "",
        steer: 0,
        throttle: 0,
        brake: 0,
        boost: false,
        drs: false,
        pausePressed: false,
        camPressed: false,
      };
    }
    const rawX = gp.axes[0] ?? 0;
    const dz = this.config.deadzone;
    const mag = Math.abs(rawX);
    const norm = mag < dz ? 0 : Math.min(1, (mag - dz) / (1 - dz));
    const steer = -Math.sign(rawX) * Math.pow(norm, this.config.linearity);
    const throttle = gp.buttons[7]?.value ?? 0;
    const brake = gp.buttons[6]?.value ?? 0;
    const boost = Boolean(gp.buttons[0]?.pressed);
    const drs = Boolean(gp.buttons[3]?.pressed);
    const pauseNow = Boolean(gp.buttons[9]?.pressed);
    const camNow = Boolean(gp.buttons[2]?.pressed);
    const pausePressed = pauseNow && !this.prevPause;
    const camPressed = camNow && !this.prevCam;
    this.prevPause = pauseNow;
    this.prevCam = camNow;

    return {
      connected: true,
      name: gp.id,
      steer,
      throttle,
      brake,
      boost,
      drs,
      pausePressed,
      camPressed,
    };
  }

  public triggerRumble(weak: number, strong: number, durationMs = 120): void {
    if (!this.config.rumbleEnabled || typeof navigator === "undefined" || !navigator.getGamepads) return;
    const now = performance.now();
    if (now - this.lastRumbleAt < 80) return;
    this.lastRumbleAt = now;
    const gp = navigator.getGamepads().find((p) => p && p.connected) as
      | (Gamepad & { vibrationActuator?: { playEffect?: (t: string, p: Record<string, number>) => Promise<void> } })
      | undefined;
    try {
      void gp?.vibrationActuator?.playEffect?.("dual-rumble", {
        duration: durationMs,
        weakMagnitude: Math.max(0, Math.min(1, weak)),
        strongMagnitude: Math.max(0, Math.min(1, strong)),
      });
    } catch {
      // Unsupported actuator
    }
  }
}
