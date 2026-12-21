import { DEFAULT_OLLAMA_CONFIG, type OllamaConfig } from "./types";

export interface OllamaAskOptions {
  systemPrompt: string;
  userPrompt: string;
  onToken?: (partial: string) => void;
  timeoutMs?: number;
}

export class OllamaEngineerClient {
  private cfg: OllamaConfig;
  private activeAbort: AbortController | null = null;
  private requestSeq = 0;
  private cache = new Map<string, { text: string; expiresAt: number }>();

  public connected = false;
  public modelAvailable = false;
  public lastError: string | null = null;
  public lastLatencyMs: number | null = null;

  constructor(config?: Partial<OllamaConfig>) {
    this.cfg = { ...DEFAULT_OLLAMA_CONFIG, ...(config ?? {}) };
  }

  public get modelName(): string {
    return this.cfg.model;
  }

  public abortInFlight(): void {
    if (this.activeAbort) {
      this.activeAbort.abort();
      this.activeAbort = null;
    }
  }

  public async checkAvailability(timeoutMs = 2500): Promise<{
    connected: boolean;
    modelAvailable: boolean;
    error: string | null;
  }> {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
      const res = await fetch(`${this.cfg.baseUrl}/api/tags`, {
        method: "GET",
        signal: ctrl.signal,
      });
      if (!res.ok) {
        this.connected = false;
        this.modelAvailable = false;
        this.lastError = `Ollama HTTP ${res.status}`;
        return { connected: false, modelAvailable: false, error: this.lastError };
      }
      const data = (await res.json()) as { models?: Array<{ name?: string }> };
      const models = Array.isArray(data.models) ? data.models : [];
      const wanted = this.cfg.model.toLowerCase();
      const found = models.some((m) => (m.name ?? "").toLowerCase() === wanted || (m.name ?? "").toLowerCase().startsWith(`${wanted}`));
      this.connected = true;
      this.modelAvailable = found;
      this.lastError = found ? null : `Model ${this.cfg.model} not found in Ollama`;
      return { connected: true, modelAvailable: found, error: this.lastError };
    } catch (err) {
      this.connected = false;
      this.modelAvailable = false;
      this.lastError = err instanceof Error ? err.message : "Ollama unreachable";
      return { connected: false, modelAvailable: false, error: this.lastError };
    } finally {
      clearTimeout(timer);
    }
  }

  public async askStream(opts: OllamaAskOptions): Promise<{
    text: string | null;
    stale: boolean;
    cached: boolean;
    latencyMs: number;
    error: string | null;
  }> {
    const cacheKey = `${opts.userPrompt.trim().toLowerCase()}`;
    const now = Date.now();
    const hit = this.cache.get(cacheKey);
    if (hit && hit.expiresAt > now) {
      return { text: hit.text, stale: false, cached: true, latencyMs: 0, error: null };
    }

    // Cancel any older request so outdated recommendations are never delivered
    this.abortInFlight();
    const seq = ++this.requestSeq;
    const ctrl = new AbortController();
    this.activeAbort = ctrl;
    const timeoutMs = opts.timeoutMs ?? this.cfg.timeoutMs;
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    const startMs = Date.now();

    try {
      const res = await fetch(`${this.cfg.baseUrl}/api/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: ctrl.signal,
        body: JSON.stringify({
          model: this.cfg.model,
          stream: true,
          think: false,
          options: {
            temperature: this.cfg.temperature,
            num_ctx: this.cfg.numCtx,
            num_predict: 90,
          },
          messages: [
            { role: "system", content: opts.systemPrompt },
            { role: "user", content: opts.userPrompt },
          ],
        }),
      });

      if (!res.ok) {
        const msg = `Ollama HTTP ${res.status}`;
        this.connected = false;
        this.lastError = msg;
        return { text: null, stale: seq !== this.requestSeq, cached: false, latencyMs: Date.now() - startMs, error: msg };
      }

      this.connected = true;
      this.modelAvailable = true;
      this.lastError = null;

      let assembled = "";
      if (res.body && typeof res.body.getReader === "function") {
        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          if (seq !== this.requestSeq) {
            return { text: null, stale: true, cached: false, latencyMs: Date.now() - startMs, error: null };
          }
          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split("\n");
          buffer = lines.pop() ?? "";
          for (const line of lines) {
            const trimmed = line.trim();
            if (!trimmed) continue;
            try {
              const chunk = JSON.parse(trimmed) as { message?: { content?: string } };
              const tok = chunk.message?.content ?? "";
              if (tok) {
                assembled += tok;
                opts.onToken?.(stripThinkingTags(assembled));
              }
            } catch {
              // Skip partial JSON line
            }
          }
        }
      } else {
        const full = await res.text();
        for (const line of full.split("\n")) {
          const trimmed = line.trim();
          if (!trimmed) continue;
          try {
            const chunk = JSON.parse(trimmed) as { message?: { content?: string } };
            assembled += chunk.message?.content ?? "";
          } catch {
            // Skip malformed line
          }
        }
      }

      const cleaned = stripThinkingTags(assembled).replace(/\s+/g, " ").trim();
      const latencyMs = Date.now() - startMs;
      this.lastLatencyMs = latencyMs;
      if (!cleaned) {
        return { text: null, stale: seq !== this.requestSeq, cached: false, latencyMs, error: "Empty response" };
      }
      this.cache.set(cacheKey, { text: cleaned, expiresAt: Date.now() + 8_000 });
      return {
        text: cleaned,
        stale: seq !== this.requestSeq,
        cached: false,
        latencyMs,
        error: null,
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Request failed";
      const isAbort = err instanceof Error && err.name === "AbortError";
      this.lastError = isAbort ? "timeout/aborted" : msg;
      return {
        text: null,
        stale: seq !== this.requestSeq,
        cached: false,
        latencyMs: Date.now() - startMs,
        error: this.lastError,
      };
    } finally {
      clearTimeout(timer);
      if (this.activeAbort === ctrl) this.activeAbort = null;
    }
  }
}

export function stripThinkingTags(text: string): string {
  return text.replace(/<think>[\s\S]*?<\/think>/gi, "").replace(/<\/?think>/gi, "");
}
