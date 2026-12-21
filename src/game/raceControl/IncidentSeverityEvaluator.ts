import {
  CategorySafetyRules,
  DetectedIncident,
  EvaluatedIncident,
  IncidentSeverity,
  SafetyResponse,
} from "./types";

export class IncidentSeverityEvaluator {
  public evaluate(
    incident: DetectedIncident,
    rules: CategorySafetyRules
  ): EvaluatedIncident {
    let score = incident.intensity;
    if (incident.blockingLine) score += 0.08;
    if (incident.kind !== "severe_weather") {
      score = Math.min(score, 0.93);
    }
    if (incident.kind === "severe_weather") score = Math.max(score, 0.96);
    if (incident.kind === "collision" && incident.intensity >= 0.85) score = Math.max(score, 0.88);
    if (incident.kind === "damaged_car" && incident.blockingLine && incident.intensity >= 0.95) {
      score = Math.max(score, 0.86);
    }

    let severity: IncidentSeverity;
    let response: SafetyResponse;
    let reason: string;

    if (score >= 0.95) {
      severity = "EXTREME";
      response = rules.allowRedFlag
        ? "RED_FLAG"
        : rules.allowSafetyCar
          ? "SAFETY_CAR"
          : "DOUBLE_YELLOW";
      reason =
        incident.kind === "severe_weather"
          ? "Extreme weather / standing water — unsafe track conditions"
          : `Extreme ${incident.kind.replace("_", " ")} blocking Sector ${incident.sector + 1}`;
    } else if (score >= 0.78) {
      severity = "CRITICAL";
      response = rules.allowSafetyCar
        ? "SAFETY_CAR"
        : rules.allowVsc
          ? "VSC"
          : rules.allowRedFlag
            ? "RED_FLAG"
            : "DOUBLE_YELLOW";
      reason = `Critical ${incident.kind.replace("_", " ")} in Sector ${incident.sector + 1}`;
    } else if (score >= 0.62) {
      severity = "HIGH";
      response = rules.allowVsc
        ? "VSC"
        : rules.allowSafetyCar
          ? "SAFETY_CAR"
          : "DOUBLE_YELLOW";
      reason = `High-severity ${incident.kind.replace("_", " ")} in Sector ${incident.sector + 1}`;
    } else if (score >= 0.42) {
      severity = "MEDIUM";
      response = "DOUBLE_YELLOW";
      reason = `Hazard in Sector ${incident.sector + 1} — prepare to stop`;
    } else {
      severity = "LOW";
      response = "SINGLE_YELLOW";
      reason = `Local caution in Sector ${incident.sector + 1}`;
    }

    return {
      ...incident,
      severity,
      response,
      reason,
    };
  }
}
