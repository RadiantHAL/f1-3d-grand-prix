import { RaceEngineerAI, type EngineerPersona, type RadioVoiceConfig } from "../RaceEngineerAI";
import { priorityRank } from "./TelemetryAnalyzer";
import type { RadioMessage, RadioPriority } from "./types";

export class RadioQueueManager {
  private queue: RadioMessage[] = [];
  private activePriority: RadioPriority | null = null;
  private recentTexts = new Map<string, number>();
  private muted = false;
  private volume = 0.85;
  private audioCtx: AudioContext | null = null;

  public get isMuted(): boolean {
    return this.muted;
  }

  public get currentVolume(): number {
    return this.volume;
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (muted && typeof window !== "undefined" && "speechSynthesis" in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Ignore
      }
      this.activePriority = null;
    }
  }

  public setVolume(volume: number): void {
    this.volume = Math.max(0, Math.min(1, volume));
  }

  public clear(): void {
    this.queue = [];
    this.activePriority = null;
  }

  public enqueue(msg: RadioMessage, voiceCfg?: RadioVoiceConfig): boolean {
    const key = msg.text.trim().toLowerCase();
    const now = Date.now();
    const prev = this.recentTexts.get(key) ?? 0;
    const dedupeMs = msg.priority === "CRITICAL" ? 4_000 : 10_000;
    if (now - prev < dedupeMs) return false;
    this.recentTexts.set(key, now);

    // Higher-priority safety message interrupts lower-priority chatter
    if (
      this.activePriority !== null &&
      priorityRank(msg.priority) > priorityRank(this.activePriority)
    ) {
      this.queue = [msg, ...this.queue];
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        try {
          window.speechSynthesis.cancel();
        } catch {
          // Ignore
        }
      }
      this.playRadioBeep("start");
      this.speakMessage(msg, voiceCfg);
      return true;
    }

    this.queue.push(msg);
    this.queue.sort((a, b) => priorityRank(b.priority) - priorityRank(a.priority));
    if (this.queue.length > 6) {
      this.queue.length = 6;
    }

    if (this.activePriority === null) {
      this.flushNext(voiceCfg);
    }
    return true;
  }

  private flushNext(voiceCfg?: RadioVoiceConfig): void {
    const next = this.queue.shift();
    if (!next) {
      this.activePriority = null;
      return;
    }
    this.playRadioBeep("start");
    this.speakMessage(next, voiceCfg);
  }

  private speakMessage(msg: RadioMessage, voiceCfg?: RadioVoiceConfig): void {
    this.activePriority = msg.priority;
    if (!this.muted && voiceCfg?.enabled) {
      const persona: EngineerPersona = msg.persona;
      RaceEngineerAI.speak(msg.text, {
        ...voiceCfg,
        enabled: true,
        persona,
      });
    }
    // Release active slot cleanly after estimated speech time (never blocks physics)
    const approxMs = Math.min(6_500, Math.max(1_600, msg.text.length * 48));
    setTimeout(() => {
      if (this.activePriority === msg.priority) {
        this.playRadioBeep("end");
        this.activePriority = null;
        this.flushNext(voiceCfg);
      }
    }, approxMs);
  }

  public playRadioBeep(kind: "start" | "end"): void {
    if (this.muted || typeof window === "undefined") return;
    try {
      const Ctx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctx) return;
      if (!this.audioCtx) this.audioCtx = new Ctx();
      const ctx = this.audioCtx;
      if (ctx.state === "suspended") void ctx.resume();

      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(kind === "start" ? 1320 : 880, ctx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(
        kind === "start" ? 1760 : 620,
        ctx.currentTime + 0.06
      );
      gain.gain.setValueAtTime(0.06 * this.volume, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.075);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.08);
    } catch {
      // Ignore audio errors on headless/locked browsers
    }
  }
}
