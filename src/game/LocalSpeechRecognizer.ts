// 100% local in-browser speech recognition fallback using Whisper Base EN (WASM)
// Runs model loading & inference inside a dedicated Web Worker so driving stays smooth at 60 FPS.

const HALLUCINATIONS = new Set([
  "thank you",
  "thank you very much",
  "thanks for watching",
  "thank you for watching",
  "you",
  "bye",
  "goodbye",
  "subscribe",
  "please subscribe",
  "subtitles by",
  "music",
  "applause",
  "hmm",
  "uh",
  "um",
  "oh",
]);

export function cleanWhisperTranscript(raw: string): string {
  const cleaned = raw
    .replace(/\[[^\]]*\]/g, " ") // [BLANK_AUDIO], [inaudible], [MUSIC], etc.
    .replace(/\([^)]*\)/g, " ") // (static), (laughter), etc.
    .replace(/[.,!?;:]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  if (!cleaned) return "";
  const key = cleaned.toLowerCase().replace(/['’]/g, "");
  if (
    HALLUCINATIONS.has(key) ||
    key.startsWith("subtitles by ") ||
    key.startsWith("thanks for watching")
  ) {
    return "";
  }
  return cleaned;
}

/** Trim leading/trailing silence, reject pure silence/hum, and peak-normalize audio for Whisper. */
export function prepareAudioForWhisper(samples: Float32Array): Float32Array | null {
  if (!samples || samples.length === 0) return null;

  let peak = 0;
  for (let i = 0; i < samples.length; i++) {
    const a = Math.abs(samples[i]);
    if (a > peak) peak = a;
  }
  // Ignore pure silence / faint ambient hum so Whisper doesn't hallucinate
  if (peak < 0.012) return null;

  const thresh = peak * 0.06;
  let start = 0;
  while (start < samples.length && Math.abs(samples[start]) < thresh) start++;
  let end = samples.length - 1;
  while (end > start && Math.abs(samples[end]) < thresh) end--;

  // Keep 100ms padding on each side at 16kHz
  const pad = 1600;
  const from = Math.max(0, start - pad);
  const to = Math.min(samples.length, end + pad + 1);
  if (to - from < 800) return null; // Too short (< 50ms)

  const out = new Float32Array(to - from);
  const gain = 0.88 / peak;
  for (let i = 0; i < out.length; i++) {
    out[i] = Math.max(-1, Math.min(1, samples[from + i] * gain));
  }
  return out;
}

interface PendingReq {
  resolve: (value: string) => void;
  reject: (err: Error) => void;
  onStatus?: (msg: string, pct?: number) => void;
}

export class LocalSpeechRecognizer {
  private worker: Worker | null = null;
  private reqSeq = 1;
  private pending = new Map<number, PendingReq>();
  private activeRecorder: MediaRecorder | null = null;
  private stopRequested = false;
  public isRecording = false;

  private getWorker(): Worker {
    if (this.worker) return this.worker;
    const worker = new Worker(new URL("./whisper.worker.ts", import.meta.url), {
      type: "module",
    });
    worker.onmessage = (
      ev: MessageEvent<{
        type: "progress" | "done" | "result" | "error";
        id: number;
        msg?: string;
        pct?: number;
        text?: string;
        message?: string;
      }>
    ) => {
      const msg = ev.data;
      if (!msg) return;
      const entry = this.pending.get(msg.id);
      if (!entry) return;

      if (msg.type === "progress") {
        entry.onStatus?.(msg.msg ?? "Working...", msg.pct);
      } else if (msg.type === "done") {
        this.pending.delete(msg.id);
        entry.resolve("");
      } else if (msg.type === "result") {
        this.pending.delete(msg.id);
        entry.resolve(msg.text ?? "");
      } else if (msg.type === "error") {
        this.pending.delete(msg.id);
        entry.reject(new Error(msg.message ?? "Offline voice failed"));
      }
    };
    worker.onerror = (ev) => {
      const err = new Error(ev.message || "Whisper worker error");
      for (const entry of this.pending.values()) entry.reject(err);
      this.pending.clear();
    };
    this.worker = worker;
    return worker;
  }

  public dispose(): void {
    this.stopEarly();
    if (this.worker) {
      this.worker.terminate();
      this.worker = null;
    }
    this.pending.clear();
  }

  public stopEarly(): void {
    this.stopRequested = true;
    if (this.activeRecorder && this.activeRecorder.state === "recording") {
      try {
        this.activeRecorder.stop();
      } catch {
        // Ignore stop race
      }
    }
  }

  public async isCachedInBrowser(): Promise<boolean> {
    if (typeof caches === "undefined") return false;
    try {
      const names = await caches.keys();
      for (const name of names) {
        if (!name.toLowerCase().includes("transformers")) continue;
        const cache = await caches.open(name);
        const keys = await cache.keys();
        if (keys.some((req) => req.url.includes("whisper-base.en"))) {
          return true;
        }
      }
      return false;
    } catch {
      return false;
    }
  }

  public async preload(onStatus: (msg: string, pct?: number) => void): Promise<void> {
    const id = this.reqSeq++;
    const worker = this.getWorker();
    await new Promise<string>((resolve, reject) => {
      this.pending.set(id, { resolve, reject, onStatus });
      worker.postMessage({ type: "preload", id });
    });
    onStatus("Offline Whisper Base model cached & ready!", 100);
  }

  private async decodeTo16kMono(blob: Blob): Promise<Float32Array> {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const arr = await blob.arrayBuffer();
    const decodeCtx = new AudioCtx();
    try {
      const decoded = await decodeCtx.decodeAudioData(arr.slice(0));
      const targetRate = 16000;
      const frameCount = Math.max(1, Math.ceil(decoded.duration * targetRate));
      const offline = new OfflineAudioContext(1, frameCount, targetRate);
      const src = offline.createBufferSource();
      src.buffer = decoded;
      src.connect(offline.destination);
      src.start(0);
      const rendered = await offline.startRendering();
      return rendered.getChannelData(0);
    } finally {
      void decodeCtx.close().catch(() => {});
    }
  }

  public async listenOnce(onStatus: (msg: string) => void): Promise<string> {
    if (
      typeof navigator === "undefined" ||
      !navigator.mediaDevices?.getUserMedia ||
      typeof MediaRecorder === "undefined"
    ) {
      throw new Error("Microphone recording is unavailable in this browser.");
    }

    // Warm up the worker & model in the background while recording so pressing E never lags
    const preloadId = this.reqSeq++;
    const worker = this.getWorker();
    const preloadTask = new Promise<string>((resolve, reject) => {
      this.pending.set(preloadId, { resolve, reject, onStatus });
      worker.postMessage({ type: "preload", id: preloadId });
    });
    preloadTask.catch(() => {});

    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
          channelCount: 1,
        },
      });
    } catch {
      throw new Error("Mic permission denied — allow microphone access in browser settings.");
    }

    this.stopRequested = false;
    this.isRecording = true;

    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const vadCtx = new AudioCtx();
    const source = vadCtx.createMediaStreamSource(stream);
    const analyser = vadCtx.createAnalyser();
    analyser.fftSize = 512;
    source.connect(analyser);
    const pcmBuf = new Uint8Array(analyser.fftSize);

    const chunks: BlobPart[] = [];
    const mimeType = MediaRecorder.isTypeSupported("audio/webm;codecs=opus")
      ? "audio/webm;codecs=opus"
      : MediaRecorder.isTypeSupported("audio/webm")
        ? "audio/webm"
        : "";
    const recorder = mimeType
      ? new MediaRecorder(stream, { mimeType })
      : new MediaRecorder(stream);
    this.activeRecorder = recorder;

    const blob = await new Promise<Blob>((resolve, reject) => {
      let heardSpeech = false;
      let silenceMs = 0;
      let elapsedMs = 0;
      const tickMs = 60;
      const minMs = 480;
      const maxMs = 2400;
      const speechThreshold = 0.028;

      const timer = setInterval(() => {
        elapsedMs += tickMs;
        analyser.getByteTimeDomainData(pcmBuf);
        let sumSq = 0;
        for (let i = 0; i < pcmBuf.length; i++) {
          const v = (pcmBuf[i] - 128) / 128;
          sumSq += v * v;
        }
        const rms = Math.sqrt(sumSq / pcmBuf.length);
        if (rms > speechThreshold) {
          heardSpeech = true;
          silenceMs = 0;
        } else if (heardSpeech) {
          silenceMs += tickMs;
        }

        if (
          this.stopRequested ||
          elapsedMs >= maxMs ||
          (heardSpeech && elapsedMs >= minMs && silenceMs >= 360)
        ) {
          clearInterval(timer);
          if (recorder.state === "recording") {
            try {
              recorder.stop();
            } catch {
              resolve(new Blob(chunks, { type: mimeType || "audio/webm" }));
            }
          }
        }
      }, tickMs);

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) chunks.push(ev.data);
      };
      recorder.onerror = () => {
        clearInterval(timer);
        reject(new Error("Audio recording failed."));
      };
      recorder.onstop = () => {
        clearInterval(timer);
        resolve(new Blob(chunks, { type: recorder.mimeType || mimeType || "audio/webm" }));
      };

      onStatus('Offline mic listening... say "Box Box", "Softs", "Hammer Time" (E to stop)');
      recorder.start(100);
    }).finally(() => {
      this.isRecording = false;
      this.activeRecorder = null;
      stream.getTracks().forEach((t) => t.stop());
      void vadCtx.close().catch(() => {});
    });

    if (blob.size < 256) return "";

    onStatus("Cleaning audio...");
    const raw16k = await this.decodeTo16kMono(blob);
    const audio16k = prepareAudioForWhisper(raw16k);
    if (!audio16k) return "";

    // Wait for background worker preload if still downloading
    await preloadTask;

    const txId = this.reqSeq++;
    const rawText = await new Promise<string>((resolve, reject) => {
      this.pending.set(txId, { resolve, reject, onStatus });
      // Zero-copy transfer of Float32Array buffer to worker thread
      worker.postMessage({ type: "transcribe", id: txId, audio: audio16k }, [
        audio16k.buffer,
      ]);
    });

    return cleanWhisperTranscript(rawText);
  }
}
