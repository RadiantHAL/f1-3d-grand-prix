import { DEFAULT_GROQ_CONFIG, type GroqConfig } from "./types";

export interface GroqAskOptions {
  systemPrompt: string;
  userPrompt: string;
  onToken?: (partial: string) => void;
  timeoutMs?: number;
}

const STORAGE_KEY_API = "f1_groq_api_key";
const STORAGE_KEY_MODEL = "f1_groq_model";

function readStored(key: string): string {
  try {
    if (typeof localStorage !== "undefined") {
      return (localStorage.getItem(key) ?? "").trim();
    }
  } catch {
    // Ignore storage access errors
  }
  return "";
}

function writeStored(key: string, value: string): void {
  try {
    if (typeof localStorage !== "undefined") {
      if (value.trim()) localStorage.setItem(key, value.trim());
      else localStorage.removeItem(key);
    }
  } catch {
    // Ignore storage access errors
  }
}

export class GroqEngineerClient {
  private cfg: GroqConfig;
  private activeAbort: AbortController | null = null;
  private requestSeq = 0;
  private cache = new Map<string, { text: string; expiresAt: number }>();

  public connected = false;
  public modelAvailable = false;
  public lastError: string | null = null;
  public lastLatencyMs: number | null = null;
  public mode: "proxy" | "direct" | "offline" = "offline";

  constructor(config?: Partial<GroqConfig>) {
    const storedKey = readStored(STORAGE_KEY_API);
    const storedModel = readStored(STORAGE_KEY_MODEL);
    this.cfg = {
      ...DEFAULT_GROQ_CONFIG,
      ...(storedModel ? { model: storedModel } : {}),
      ...(storedKey ? { apiKey: storedKey } : {}),
      ...(config ?? {}),
    };
  }

  public get modelName(): string {
    return this.cfg.model;
  }

  public get hasApiKey(): boolean {
    return Boolean(this.cfg.apiKey && this.cfg.apiKey.trim().length > 0);
  }

  public setApiKey(key: string): void {
    const clean = key.trim();
    this.cfg.apiKey = clean;
    writeStored(STORAGE_KEY_API, clean);
    if (clean) {
      this.connected = true;
      this.modelAvailable = true;
      this.mode = "direct";
      this.lastError = null;
    } else if (this.mode === "direct") {
      this.connected = false;
      this.modelAvailable = false;
      this.mode = "offline";
    }
  }

  public setModel(model: string): void {
    const clean = model.trim();
    if (!clean) return;
    this.cfg.model = clean;
    writeStored(STORAGE_KEY_MODEL, clean);
    this.cache.clear();
  }

  public abortInFlight(): void {
    if (this.activeAbort) {
      this.activeAbort.abort();
      this.activeAbort = null;
    }
  }

  /**
   * Probes whether the server-side Cloudflare Pages proxy (`/api/engineer`) has
   * `GROQ_API_KEY` configured, or whether the user provided a local browser key.
   */
  public async checkAvailability(timeoutMs = 2500): Promise<{
    connected: boolean;
    modelAvailable: boolean;
    mode: "proxy" | "direct" | "offline";
    error: string | null;
  }> {
    if (this.hasApiKey) {
      this.connected = true;
      this.modelAvailable = true;
      this.mode = "direct";
      this.lastError = null;
      return {
        connected: true,
        modelAvailable: true,
        mode: "direct",
        error: null,
      };
    }

    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
      const res = await fetch(this.cfg.proxyUrl, {
        method: "GET",
        signal: ctrl.signal,
      });
      if (res.ok) {
        const data = (await res.json()) as { configured?: boolean; model?: string };
        if (data.configured) {
          if (data.model && !readStored(STORAGE_KEY_MODEL)) {
            this.cfg.model = data.model;
          }
          this.connected = true;
          this.modelAvailable = true;
          this.mode = "proxy";
          this.lastError = null;
          return {
            connected: true,
            modelAvailable: true,
            mode: "proxy",
            error: null,
          };
        }
      }
      this.connected = false;
      this.modelAvailable = false;
      this.mode = "offline";
      this.lastError = "Groq API key not configured";
      return {
        connected: false,
        modelAvailable: false,
        mode: "offline",
        error: this.lastError,
      };
    } catch (err) {
      this.connected = false;
      this.modelAvailable = false;
      this.mode = "offline";
      this.lastError = err instanceof Error ? err.message : "Groq proxy unreachable";
      return {
        connected: false,
        modelAvailable: false,
        mode: "offline",
        error: this.lastError,
      };
    } finally {
      clearTimeout(timer);
    }
  }

  public async askStream(opts: GroqAskOptions): Promise<{
    text: string | null;
    stale: boolean;
    cached: boolean;
    latencyMs: number;
    error: string | null;
  }> {
    const cacheKey = opts.userPrompt.trim().toLowerCase();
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

    const useDirect = this.hasApiKey;
    const url = useDirect
      ? `${this.cfg.baseUrl.replace(/\/+$/, "")}/chat/completions`
      : this.cfg.proxyUrl;

    const headers: Record<string, string> = {
      "Content-Type": "application/json",
    };
    if (useDirect && this.cfg.apiKey) {
      headers.Authorization = `Bearer ${this.cfg.apiKey}`;
    }

    try {
      const res = await fetch(url, {
        method: "POST",
        headers,
        signal: ctrl.signal,
        body: JSON.stringify({
          model: this.cfg.model,
          stream: false,
          temperature: this.cfg.temperature,
          max_tokens: 220,
          reasoning_effort: this.cfg.model.includes("gpt-oss") ? "low" : undefined,
          messages: [
            { role: "system", content: opts.systemPrompt },
            { role: "user", content: opts.userPrompt },
          ],
        }),
      });

      if (!res.ok) {
        const msg = `Groq HTTP ${res.status}`;
        this.lastError = msg;
        if (res.status === 401 || res.status === 403) {
          this.connected = false;
          this.modelAvailable = false;
        }
        return {
          text: null,
          stale: seq !== this.requestSeq,
          cached: false,
          latencyMs: Date.now() - startMs,
          error: msg,
        };
      }

      const data = (await res.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
        text?: string;
      };
      const rawContent =
        data.choices?.[0]?.message?.content ?? data.text ?? "";
      const cleaned = stripReasoningTags(String(rawContent))
        .replace(/\s+/g, " ")
        .trim();

      const latencyMs = Date.now() - startMs;
      this.lastLatencyMs = latencyMs;
      this.connected = true;
      this.modelAvailable = true;
      this.mode = useDirect ? "direct" : "proxy";
      this.lastError = null;

      if (!cleaned) {
        return {
          text: null,
          stale: seq !== this.requestSeq,
          cached: false,
          latencyMs,
          error: "Empty Groq response",
        };
      }
      if (seq !== this.requestSeq) {
        return {
          text: null,
          stale: true,
          cached: false,
          latencyMs,
          error: null,
        };
      }
      opts.onToken?.(cleaned);
      this.cache.set(cacheKey, { text: cleaned, expiresAt: Date.now() + 8_000 });
      return {
        text: cleaned,
        stale: false,
        cached: false,
        latencyMs,
        error: null,
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Groq request failed";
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

export function stripReasoningTags(text: string): string {
  return text.replace(/<think>[\s\S]*?<\/think>/gi, "").replace(/<\/?think>/gi, "");
}
