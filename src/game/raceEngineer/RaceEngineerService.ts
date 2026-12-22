import {
  ENGINEER_PERSONAS,
  type EngineerPersona,
  type RadioVoiceConfig,
} from "../RaceEngineerAI";
import { GroqEngineerClient } from "./GroqEngineerClient";
import { EngineerMemoryStore } from "./EngineerMemory";
import { RaceStrategyEngine } from "./RaceStrategyEngine";
import { RacingTerminologyKB } from "./RacingTerminologyKB";
import {
  TelemetryAnalyzer,
  formatTelemetryForPrompt,
  validateTelemetry,
} from "./TelemetryAnalyzer";
import {
  DEFAULT_GROQ_CONFIG,
  type EngineerClientEvents,
  type EngineerServerEvents,
  type EngineerStatus,
  type EngineerTelemetrySnapshot,
  type GroqConfig,
  type RadioMessage,
  type RadioPriority,
} from "./types";
import { RadioQueueManager } from "./RadioQueueManager";

type Listener<T> = (payload: T) => void;

export class RaceEngineerService {
  public readonly analyzer = new TelemetryAnalyzer();
  public readonly strategyEngine = new RaceStrategyEngine();
  public readonly kb = new RacingTerminologyKB();
  public readonly memory = new EngineerMemoryStore();
  public readonly groq: GroqEngineerClient;
  public readonly radio = new RadioQueueManager();

  private readonly cfg: GroqConfig;
  private readonly listeners = new Map<string, Set<Listener<unknown>>>();
  private latestSnapshot: EngineerTelemetrySnapshot | null = null;
  private lastTelemetryEmitMs = 0;
  private thinking = false;
  private ws: WebSocket | null = null;
  private wsConnected = false;
  private history: RadioMessage[] = [];

  constructor(config?: Partial<GroqConfig>) {
    this.cfg = { ...DEFAULT_GROQ_CONFIG, ...(config ?? {}) };
    this.groq = new GroqEngineerClient(this.cfg);
  }

  public on<K extends keyof EngineerServerEvents>(
    event: K,
    cb: Listener<EngineerServerEvents[K]>
  ): () => void {
    let set = this.listeners.get(event);
    if (!set) {
      set = new Set();
      this.listeners.set(event, set);
    }
    set.add(cb as Listener<unknown>);
    return () => set?.delete(cb as Listener<unknown>);
  }

  private emit<K extends keyof EngineerServerEvents>(
    event: K,
    payload: EngineerServerEvents[K]
  ): void {
    const set = this.listeners.get(event);
    if (set) {
      for (const cb of set) {
        (cb as Listener<EngineerServerEvents[K]>)(payload);
      }
    }
  }

  private sendWs<K extends keyof EngineerClientEvents>(
    event: K,
    payload: EngineerClientEvents[K]
  ): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      try {
        this.ws.send(JSON.stringify({ event, data: payload }));
      } catch {
        // Non-blocking
      }
    }
  }

  public connectWebSocket(url: string): void {
    this.disconnectWebSocket();
    try {
      const ws = new WebSocket(url);
      this.ws = ws;
      ws.addEventListener("open", () => {
        this.wsConnected = true;
        this.emitStatus();
      });
      ws.addEventListener("close", () => {
        this.wsConnected = false;
        this.emitStatus();
      });
      ws.addEventListener("error", () => {
        this.wsConnected = false;
        this.emitStatus();
      });
      ws.addEventListener("message", (ev) => {
        try {
          const parsed = JSON.parse(String(ev.data)) as {
            event?: keyof EngineerServerEvents;
            data?: unknown;
          };
          if (parsed.event && parsed.data) {
            this.emit(
              parsed.event,
              parsed.data as EngineerServerEvents[keyof EngineerServerEvents]
            );
          }
        } catch {
          // Ignore malformed frame
        }
      });
    } catch {
      this.wsConnected = false;
      this.emitStatus();
    }
  }

  public disconnectWebSocket(): void {
    if (this.ws) {
      try {
        this.ws.close();
      } catch {
        // Ignore
      }
      this.ws = null;
    }
    this.wsConnected = false;
  }

  public getStatus(): EngineerStatus {
    return {
      groqConnected: this.groq.connected,
      modelAvailable: this.groq.modelAvailable,
      modelName: this.groq.modelName,
      mode: this.groq.mode,
      thinking: this.thinking,
      lastError: this.groq.lastError,
      lastLatencyMs: this.groq.lastLatencyMs,
      wsConnected: this.wsConnected,
      muted: this.radio.isMuted,
      volume: this.radio.currentVolume,
    };
  }

  public getHistory(): readonly RadioMessage[] {
    return this.history;
  }

  private emitStatus(): void {
    this.emit("engineer:status", this.getStatus());
  }

  public setMuted(muted: boolean): void {
    this.radio.setMuted(muted);
    this.emitStatus();
  }

  public setVolume(vol: number): void {
    this.radio.setVolume(vol);
    this.emitStatus();
  }

  public setGroqApiKey(key: string): void {
    this.groq.setApiKey(key);
    this.emitStatus();
  }

  public async probeGroq(): Promise<EngineerStatus> {
    await this.groq.checkAvailability();
    const st = this.getStatus();
    this.emit("engineer:status", st);
    return st;
  }

  public pushTelemetry(
    snap: EngineerTelemetrySnapshot,
    persona: EngineerPersona = "gianpiero",
    voiceCfg?: RadioVoiceConfig
  ): void {
    const check = validateTelemetry(snap);
    if (!check.valid) return;
    this.latestSnapshot = snap;

    const now = snap.timestampMs;
    if (now - this.lastTelemetryEmitMs < this.cfg.telemetryIntervalMs) return;
    this.lastTelemetryEmitMs = now;

    this.sendWs("race:telemetry", snap);

    const warnings = this.analyzer.analyzeWarnings(snap);
    for (const w of warnings) {
      this.emit("engineer:warning", w);
      const msg: RadioMessage = {
        id: w.id,
        source: "system",
        priority: w.priority,
        persona,
        text: w.message,
        timestampMs: now,
      };
      this.recordAndQueue(msg, voiceCfg);
    }

    const strat = this.strategyEngine.compute(snap);
    this.emit("engineer:strategy", strat);
  }

  public requestStrategy(
    persona: EngineerPersona = "gianpiero",
    voiceCfg?: RadioVoiceConfig
  ): void {
    this.sendWs("race:request-strategy", { persona });
    if (!this.latestSnapshot) return;
    const strat = this.strategyEngine.compute(this.latestSnapshot);
    this.emit("engineer:strategy", strat);
    const priority: RadioPriority = strat.safetyNote
      ? "CRITICAL"
      : strat.pitNow
        ? "HIGH"
        : "NORMAL";
    const msg: RadioMessage = {
      id: `strat-${Date.now()}`,
      source: "fallback",
      priority,
      persona,
      text: strat.safetyNote ?? strat.summary,
      timestampMs: Date.now(),
    };
    this.recordAndQueue(msg, voiceCfg);
  }

  public async askDriverQuestion(
    question: string,
    persona: EngineerPersona = "gianpiero",
    fallbackText: string,
    voiceCfg?: RadioVoiceConfig,
    onPartial?: (partial: string) => void
  ): Promise<RadioMessage> {
    this.sendWs("race:driver-question", { question, persona });

    const snap = this.latestSnapshot;
    const strategy = snap ? this.strategyEngine.compute(snap) : null;
    const profile = ENGINEER_PERSONAS[persona];

    // Step 1: Local Racing Terminology KB check (answers definition questions with zero cloud API call)
    const termMatch = this.kb.lookup(question);
    if (termMatch.matched && termMatch.entry && this.kb.isDefinitionQuestion(question)) {
      const kbMsg: RadioMessage = {
        id: `kb-${Date.now()}`,
        source: "system",
        priority: "NORMAL",
        persona,
        text: `${termMatch.entry.definition} ${termMatch.entry.engineeringTip}`,
        timestampMs: Date.now(),
        question,
      };
      this.memory.recordMessage(kbMsg);
      this.recordAndQueue(kbMsg, voiceCfg);
      return kbMsg;
    }

    const memCtx = this.memory.buildContextSummary(3);
    const termCtx =
      termMatch.matched && termMatch.entry
        ? `\nTERMINOLOGY (${termMatch.entry.term}): ${termMatch.entry.definition}`
        : termMatch.unknownTerms.length > 0
          ? `\nUNFAMILIAR ABBREVIATIONS: ${termMatch.unknownTerms.join(", ")} — briefly explain if relevant.`
          : "";

    const systemPrompt = [
      `You are ${profile.name}, a calm, confident Formula 1 Race Engineer on team radio.`,
      `RULES:`,
      `- Reply in 1-2 short, crisp radio sentences (max 32 words).`,
      `- Use ONLY the exact telemetry numbers given below. If a field says "unavailable", do NOT invent a number.`,
      `- Never sound like a chatbot, never use markdown, never mention AI or models.`,
      `- Prioritise safety flags (Yellow/Double Yellow/SC/VSC/Red/Blue/Black) over normal strategy.`,
      termCtx,
      memCtx ? `\nRECENT RADIO:\n${memCtx}` : "",
      snap ? `\nLIVE TELEMETRY:\n${formatTelemetryForPrompt(snap)}` : "\nLIVE TELEMETRY: unavailable",
      strategy
        ? `\nSTRATEGY ENGINE:\nPitNow=${strategy.pitNow ? "YES" : "NO"} | RecCompound=${strategy.recommendedCompound.toUpperCase()} | EstLife=${strategy.estimatedRemainingLifeLaps} laps | Stops=${strategy.recommendedStops} | Window=${strategy.pitWindowStartLap ?? "n/a"}-${strategy.pitWindowEndLap ?? "n/a"} | Undercut=${strategy.undercutOpportunity ? "YES" : "NO"} | Summary="${strategy.summary}"`
        : "",
    ].join("\n");

    this.thinking = true;
    this.emitStatus();

    const result = await this.groq.askStream({
      systemPrompt,
      userPrompt: question,
      onToken: onPartial,
    });

    this.thinking = false;
    this.emitStatus();

    if (result.stale) {
      return {
        id: `stale-${Date.now()}`,
        source: "fallback",
        priority: "LOW",
        persona,
        text: fallbackText,
        timestampMs: Date.now(),
        question,
      };
    }

    const finalMsg: RadioMessage = {
      id: `eng-${Date.now()}`,
      source: result.text ? "groq" : "fallback",
      priority: strategy?.safetyNote ? "CRITICAL" : "NORMAL",
      persona,
      text: result.text ?? fallbackText,
      timestampMs: Date.now(),
      question,
    };
    this.memory.recordMessage(finalMsg);
    this.recordAndQueue(finalMsg, voiceCfg);
    return finalMsg;
  }

  private recordAndQueue(msg: RadioMessage, voiceCfg?: RadioVoiceConfig): void {
    this.history.unshift(msg);
    if (this.history.length > 8) this.history.length = 8;
    this.emit("engineer:message", msg);
    this.emit("engineer:radio", msg);
    this.radio.enqueue(msg, voiceCfg);
  }
}
