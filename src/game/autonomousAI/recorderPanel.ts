import type { LapRecorder } from "./LapRecorder";

/** Small on-screen counter and download button, shown only with `?record`. */
export function mountRecorderPanel(recorder: LapRecorder): void {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "lap-recorder-panel";
  const refresh = (): void => {
    button.textContent = `REC: ${recorder.laps.length} clean laps - download`;
  };
  button.addEventListener("click", () => {
    if (!recorder.laps.length) return;
    const url = URL.createObjectURL(new Blob([recorder.toJsonl()], { type: "application/x-ndjson" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `human-laps-${Date.now()}.jsonl`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  });
  refresh();
  setInterval(refresh, 1000);
  document.body.appendChild(button);
}
