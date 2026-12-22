import type { RadioMessage } from "./types";

export interface EngineerSessionMemory {
  sessionId: string;
  trackId: string;
  messages: RadioMessage[];
  driverPreferences: Record<string, string>;
  lastRecommendation: string | null;
}

const MEMORY_KEY = "f1_race_engineer_memory_v1";

export class EngineerMemoryStore {
  private sessions = new Map<string, EngineerSessionMemory>();
  private activeSessionId = "default";

  constructor() {
    this.load();
  }

  private load(): void {
    try {
      if (typeof localStorage === "undefined") return;
      const raw = localStorage.getItem(MEMORY_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw) as EngineerSessionMemory[];
      if (!Array.isArray(parsed)) return;
      for (const s of parsed) {
        if (s && s.sessionId) this.sessions.set(s.sessionId, s);
      }
    } catch {
      // Ignore corrupt memory
    }
  }

  private save(): void {
    try {
      if (typeof localStorage === "undefined") return;
      const list = Array.from(this.sessions.values()).slice(-6);
      localStorage.setItem(MEMORY_KEY, JSON.stringify(list));
    } catch {
      // Ignore quota errors
    }
  }

  public setSession(sessionId: string, trackId: string): void {
    this.activeSessionId = sessionId || "default";
    if (!this.sessions.has(this.activeSessionId)) {
      this.sessions.set(this.activeSessionId, {
        sessionId: this.activeSessionId,
        trackId,
        messages: [],
        driverPreferences: {},
        lastRecommendation: null,
      });
      this.save();
    }
  }

  public getActive(): EngineerSessionMemory {
    let s = this.sessions.get(this.activeSessionId);
    if (!s) {
      s = {
        sessionId: this.activeSessionId,
        trackId: "unknown",
        messages: [],
        driverPreferences: {},
        lastRecommendation: null,
      };
      this.sessions.set(this.activeSessionId, s);
    }
    return s;
  }

  public recordMessage(msg: RadioMessage): void {
    const s = this.getActive();
    s.messages.unshift(msg);
    if (s.messages.length > 20) s.messages.length = 20;
    s.lastRecommendation = msg.text;
    this.save();
  }

  public setPreference(key: string, value: string): void {
    const s = this.getActive();
    s.driverPreferences[key] = value;
    this.save();
  }

  public buildContextSummary(maxItems = 3): string {
    const s = this.getActive();
    if (s.messages.length === 0) return "";
    return s.messages
      .slice(0, maxItems)
      .reverse()
      .map((m) => `${m.question ? `Driver: ${m.question} | ` : ""}Engineer: ${m.text}`)
      .join("\n");
  }
}
