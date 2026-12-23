export type AiMode = "clean" | "balanced" | "aggressive" | "adaptive";

export const AI_MODES: Record<AiMode, { color: string; desc: string }> = {
  clean: { color: "#2dd4bf", desc: "Safe braking margins, extra room side-by-side, low incident rate." },
  balanced: { color: "#38bdf8", desc: "Realistic overtakes, moderate defending, consistent racecraft." },
  aggressive: { color: "#ff303b", desc: "Late braking, hard defending, high-risk divebombs." },
  adaptive: { color: "#f59e0b", desc: "Clean on Lap 1, balanced mid-race, aggressive in closing laps." },
};

export const isAiMode = (v: unknown): v is AiMode => typeof v === "string" && Object.prototype.hasOwnProperty.call(AI_MODES, v);

/** pullOut: metres behind a rival where the AI leaves the tow. */
export const RACECRAFT = {
  clean: { room: 4.4, pullOut: 22, closing: 3, brakeTrim: -0.03, brakeMargin: 3.8, block: 0, ers: 45 },
  balanced: { room: 3.4, pullOut: 16, closing: 1.5, brakeTrim: 0.02, brakeMargin: 4.8, block: 0.38, ers: 25 },
  aggressive: { room: 2.8, pullOut: 11, closing: 0, brakeTrim: 0.06, brakeMargin: 5.6, block: 0.56, ers: 12 },
};

export function resolveAiMode(
  mode: AiMode,
  o: { timed: boolean; lap: number; totalLaps: number; position: number; fighting: boolean }
): keyof typeof RACECRAFT {
  if (o.timed) return "clean";
  if (mode !== "adaptive") return mode;
  if (o.lap <= 1) return "clean";
  const closing = o.totalLaps - o.lap < Math.max(2, Math.ceil(o.totalLaps * 0.2));
  return closing || (o.fighting && o.position <= 10) ? "aggressive" : "balanced";
}
