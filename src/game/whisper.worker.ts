// Dedicated Web Worker for off-thread Whisper Base EN (WASM) model loading & transcription.
// Keeps the Three.js racing loop at a smooth 60 FPS with zero stutter when pressing E.

type WhisperPipeline = (
  audio: Float32Array,
  options?: Record<string, unknown>
) => Promise<{ text?: string }>;

const TRANSFORMERS_CDN =
  "https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.4.0";
const MODEL_ID = "onnx-community/whisper-base.en";

let transcriber: WhisperPipeline | null = null;
let loadingPromise: Promise<WhisperPipeline> | null = null;

async function ensureModel(id: number): Promise<WhisperPipeline> {
  if (transcriber) return transcriber;
  if (loadingPromise) return loadingPromise;

  loadingPromise = (async () => {
    self.postMessage({
      type: "progress",
      id,
      msg: "Loading offline Whisper Base model (background)...",
      pct: 0,
    });
    const mod = (await import(/* @vite-ignore */ TRANSFORMERS_CDN)) as {
      env?: { allowLocalModels?: boolean; useBrowserCache?: boolean };
      pipeline: (
        task: string,
        model: string,
        opts?: Record<string, unknown>
      ) => Promise<WhisperPipeline>;
    };
    if (mod.env) {
      mod.env.allowLocalModels = false;
      mod.env.useBrowserCache = true;
    }
    const pipe = await mod.pipeline("automatic-speech-recognition", MODEL_ID, {
      dtype: "q8",
      device: "wasm",
      progress_callback: (p: { status?: string; progress?: number }) => {
        if (p?.status === "progress" && typeof p.progress === "number") {
          const pct = Math.round(p.progress);
          self.postMessage({
            type: "progress",
            id,
            msg: `Downloading offline voice model: ${pct}%`,
            pct,
          });
        }
      },
    });
    transcriber = pipe;
    return pipe;
  })();

  try {
    return await loadingPromise;
  } catch (err) {
    loadingPromise = null;
    throw err;
  }
}

self.onmessage = async (
  ev: MessageEvent<
    | { type: "preload"; id: number }
    | { type: "transcribe"; id: number; audio: Float32Array }
  >
) => {
  const data = ev.data;
  if (!data) return;

  try {
    if (data.type === "preload") {
      await ensureModel(data.id);
      self.postMessage({ type: "done", id: data.id });
    } else if (data.type === "transcribe") {
      const pipe = await ensureModel(data.id);
      self.postMessage({
        type: "progress",
        id: data.id,
        msg: "Transcribing in background...",
      });
      const result = await pipe(data.audio, {
        return_timestamps: false,
        temperature: 0,
        no_repeat_ngram_size: 3,
        condition_on_previous_text: false,
      });
      self.postMessage({
        type: "result",
        id: data.id,
        text: result?.text ?? "",
      });
    }
  } catch (err) {
    self.postMessage({
      type: "error",
      id: data.id,
      message: err instanceof Error ? err.message : "Worker transcription failed",
    });
  }
};
