export type F1AiDifficultyId = "easy" | "medium" | "hard" | "expert" | "legend";

export const F1_AI_DIFFICULTY_ORDER: readonly F1AiDifficultyId[] = [
  "easy",
  "medium",
  "hard",
  "expert",
  "legend",
] as const;

export interface F1AiRacecraft {
  room: number;
  pullOut: number;
  closing: number;
  brakeTrim: number;
  brakeMargin: number;
  block: number;
  ers: number;
}

export interface F1AiDifficultyStats {
  pace: number;
  aggression: number;
  tow: number;
}

export interface F1AiDifficultySpec {
  id: F1AiDifficultyId;
  label: string;
  /** Normalized scalar passed to the difficulty-conditioned F1 policy (0.0 to 1.0). */
  level: number;
  /** Pace multiplier applied to F1 AI cars. */
  paceMult: number;
  /** Whether AGGRO + TOW behaviors are fully active. */
  aggroTow: boolean;
  /** 0–100 preview bars shown in the F1 race setup UI. */
  stats: F1AiDifficultyStats;
  /** Single-line behavior summary shown beneath the segmented selector. */
  summary: string;
  /** Built-in racecraft fallback parameters for F1 cars. */
  racecraft: F1AiRacecraft;
}

export const F1_AI_DIFFICULTY: Record<F1AiDifficultyId, F1AiDifficultySpec> = {
  easy: {
    id: "easy",
    label: "EASY",
    level: 0.0,
    paceMult: 0.78,
    aggroTow: false,
    stats: { pace: 35, aggression: 15, tow: 10 },
    summary:
      "EASY — Standard clean racing, conservative braking, forgiving corner speed & minimal defending",
    racecraft: {
      room: 4.4,
      pullOut: 22,
      closing: 3.0,
      brakeTrim: -0.04,
      brakeMargin: 3.6,
      block: 0.0,
      ers: 50,
    },
  },
  medium: {
    id: "medium",
    label: "MEDIUM",
    level: 0.25,
    paceMult: 0.9,
    aggroTow: false,
    stats: { pace: 55, aggression: 32, tow: 28 },
    summary:
      "MEDIUM — Clean midfield pace, predictable lines & basic straight-line overtaking",
    racecraft: {
      room: 3.9,
      pullOut: 19,
      closing: 2.2,
      brakeTrim: 0.0,
      brakeMargin: 4.2,
      block: 0.12,
      ers: 36,
    },
  },
  hard: {
    id: "hard",
    label: "HARD",
    level: 0.5,
    paceMult: 1.0,
    aggroTow: false,
    stats: { pace: 72, aggression: 55, tow: 65 },
    summary:
      "HARD — Faster apex speed, active slipstream hunting on straights & clean overtaking gaps",
    racecraft: {
      room: 3.4,
      pullOut: 15,
      closing: 1.4,
      brakeTrim: 0.025,
      brakeMargin: 4.8,
      block: 0.35,
      ers: 24,
    },
  },
  expert: {
    id: "expert",
    label: "EXPERT",
    level: 0.75,
    paceMult: 1.08,
    aggroTow: true,
    stats: { pace: 88, aggression: 80, tow: 85 },
    summary:
      "EXPERT — High pace, active slipstream hunting, inside-line defense & late braking",
    racecraft: {
      room: 2.9,
      pullOut: 12,
      closing: 0.5,
      brakeTrim: 0.05,
      brakeMargin: 5.4,
      block: 0.52,
      ers: 14,
    },
  },
  legend: {
    id: "legend",
    label: "LEGEND",
    level: 1.0,
    paceMult: 1.16,
    aggroTow: true,
    stats: { pace: 100, aggression: 96, tow: 100 },
    summary:
      "LEGEND — Peak pace, aggressive tow hunting, assertive late braking & tight defensive positioning",
    racecraft: {
      room: 2.6,
      pullOut: 9.5,
      closing: 0.0,
      brakeTrim: 0.07,
      brakeMargin: 5.9,
      block: 0.64,
      ers: 8,
    },
  },
};

export function isF1AiDifficulty(v: unknown): v is F1AiDifficultyId {
  return typeof v === "string" && Object.prototype.hasOwnProperty.call(F1_AI_DIFFICULTY, v);
}

export function f1DifficultyLevel(d: F1AiDifficultyId): number {
  return F1_AI_DIFFICULTY[d].level;
}

export function nearestF1Difficulty(level: number): F1AiDifficultyId {
  let best: F1AiDifficultyId = "medium";
  let bestDist = Infinity;
  for (const id of F1_AI_DIFFICULTY_ORDER) {
    const dist = Math.abs(F1_AI_DIFFICULTY[id].level - level);
    if (dist < bestDist) {
      bestDist = dist;
      best = id;
    }
  }
  return best;
}
