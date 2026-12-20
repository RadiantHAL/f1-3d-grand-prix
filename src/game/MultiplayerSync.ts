export interface NetCarState {
  type: "car_state";
  user: string;
  trackId: string;
  x: number;
  z: number;
  yaw: number;
  speed: number;
  lap: number;
  tire: string;
  flag: string;
  ts: number;
}

export class MultiplayerSync {
  private sendAccum = 0;
  private readonly sendInterval = 1 / 15; // 15 Hz throttle

  public tickSend(
    dt: number,
    socket: WebSocket | null,
    user: string | null,
    state: Omit<NetCarState, "type" | "user" | "ts">
  ): boolean {
    if (!socket || socket.readyState !== WebSocket.OPEN || !user) {
      return false;
    }
    this.sendAccum += dt;
    if (this.sendAccum < this.sendInterval) {
      return false;
    }
    this.sendAccum = 0;

    const packet: NetCarState = {
      type: "car_state",
      user,
      ...state,
      ts: Date.now(),
    };
    try {
      socket.send(JSON.stringify(packet));
      return true;
    } catch {
      return false;
    }
  }

  public static parsePacket(raw: unknown): NetCarState | null {
    if (typeof raw !== "string") return null;
    try {
      const obj = JSON.parse(raw) as Partial<NetCarState>;
      if (
        obj.type === "car_state" &&
        typeof obj.user === "string" &&
        typeof obj.x === "number" &&
        typeof obj.z === "number" &&
        typeof obj.yaw === "number"
      ) {
        return {
          type: "car_state",
          user: obj.user,
          trackId: typeof obj.trackId === "string" ? obj.trackId : "",
          x: obj.x,
          z: obj.z,
          yaw: obj.yaw,
          speed: typeof obj.speed === "number" ? obj.speed : 0,
          lap: typeof obj.lap === "number" ? obj.lap : 1,
          tire: typeof obj.tire === "string" ? obj.tire : "medium",
          flag: typeof obj.flag === "string" ? obj.flag : "GREEN",
          ts: typeof obj.ts === "number" ? obj.ts : Date.now(),
        };
      }
    } catch {
      // ignore malformed messages
    }
    return null;
  }
}
