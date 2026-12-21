import type { EngineerTelemetrySnapshot, RadioPriority } from "./types";

export type SpecialistAgentRole =
  | "driver"
  | "race_engineer"
  | "strategy_engineer"
  | "tyre_engineer"
  | "performance_engineer"
  | "weather_engineer";

export type ValidatedStrategyAction =
  | "stay_out"
  | "box_soft"
  | "box_medium"
  | "box_hard"
  | "box_inter"
  | "box_wet"
  | "save_tyres"
  | "save_fuel"
  | "push_ers"
  | "harvest_ers"
  | "defend"
  | "attack"
  | "follow_safety_flag";

const ALLOWED_ACTIONS = new Set<string>([
  "stay_out",
  "box_soft",
  "box_medium",
  "box_hard",
  "box_inter",
  "box_wet",
  "save_tyres",
  "save_fuel",
  "push_ers",
  "harvest_ers",
  "defend",
  "attack",
  "follow_safety_flag",
]);

const ALLOWED_ROLES = new Set<string>([
  "driver",
  "race_engineer",
  "strategy_engineer",
  "tyre_engineer",
  "performance_engineer",
  "weather_engineer",
]);

const ALLOWED_PRIORITIES = new Set<string>(["CRITICAL", "HIGH", "NORMAL", "LOW"]);

export interface ValidatedAgentDecision {
  role: SpecialistAgentRole;
  priority: RadioPriority;
  action: ValidatedStrategyAction;
  message: string;
  confidence: number;
}

export function validateAgentDecisionJson(
  rawJson: string
): { valid: boolean; decision: ValidatedAgentDecision | null; error: string | null } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    return { valid: false, decision: null, error: "Invalid JSON from LLM" };
  }
  if (!parsed || typeof parsed !== "object") {
    return { valid: false, decision: null, error: "Decision payload must be an object" };
  }
  const obj = parsed as Record<string, unknown>;
  const role = String(obj.role ?? "");
  const priority = String(obj.priority ?? "");
  const action = String(obj.action ?? "");
  const message = String(obj.message ?? "").trim();
  const confidence = Number(obj.confidence ?? 0.5);

  if (!ALLOWED_ROLES.has(role)) {
    return { valid: false, decision: null, error: `Invalid role: ${role}` };
  }
  if (!ALLOWED_PRIORITIES.has(priority)) {
    return { valid: false, decision: null, error: `Invalid priority: ${priority}` };
  }
  if (!ALLOWED_ACTIONS.has(action)) {
    return { valid: false, decision: null, error: `Disallowed action: ${action}` };
  }
  if (!message || message.length > 260) {
    return { valid: false, decision: null, error: "Invalid message length" };
  }
  if (!Number.isFinite(confidence) || confidence < 0 || confidence > 1) {
    return { valid: false, decision: null, error: "Confidence must be 0..1" };
  }

  return {
    valid: true,
    decision: {
      role: role as SpecialistAgentRole,
      priority: priority as RadioPriority,
      action: action as ValidatedStrategyAction,
      message,
      confidence,
    },
    error: null,
  };
}

export class RealTelemetryRecorder {
  private readonly maxRows: number;
  private rows: string[] = [];

  constructor(maxRows = 5000) {
    this.maxRows = maxRows;
  }

  public get count(): number {
    return this.rows.length;
  }

  public record(
    category: "f1" | "gt" | "rally" | "nascar",
    snap: EngineerTelemetrySnapshot,
    expectedAction?: ValidatedStrategyAction
  ): void {
    const row = {
      category,
      flag: snap.flag,
      weather: snap.env.weather,
      lap: snap.race.lap,
      totalLaps: snap.race.totalLaps,
      speedKmh: Math.round(snap.vehicle.speedKmh * 10) / 10,
      tyreWearPct: Math.round(snap.tyres.wearPct * 10) / 10,
      ersPct: Math.round(snap.ers.batteryPct * 10) / 10,
      compound: snap.tyres.compound,
      position: snap.race.position,
      expectedAction: expectedAction ?? "stay_out",
    };
    this.rows.push(JSON.stringify(row));
    if (this.rows.length > this.maxRows) {
      this.rows.shift();
    }
  }

  public exportJsonl(): string {
    return this.rows.join("\n");
  }

  public clear(): void {
    this.rows = [];
  }
}
