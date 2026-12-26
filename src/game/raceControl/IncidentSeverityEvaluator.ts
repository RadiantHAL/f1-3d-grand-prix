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
    // Strict FIA criteria for EXTREME / Red Flag:
    // ONLY extreme weather OR 3+ wrecked/immobilized cars blocking >70% of track width.
    const isExtremeWeather = incident.kind === "severe_weather" && incident.intensity >= 0.95;
    const isMassiveBlockage =
      incident.kind === "blocking_line" &&
      incident.blockingLine &&
      incident.carIndices.length >= 3 &&
      incident.intensity >= 0.95;

    let score = incident.intensity;
    if (incident.blockingLine && !isMassiveBlockage && !isExtremeWeather) {
      score += 0.06;
    }

    // Single collisions or damaged cars can NEVER jump straight to Red Flag.
    if (!isExtremeWeather && !isMassiveBlockage) {
      score = Math.min(score, 0.91);
    }

    let severity: IncidentSeverity;
    let response: SafetyResponse;
    let reason: string;

    if (isExtremeWeather || isMassiveBlockage) {
      severity = "EXTREME";
      response = rules.allowRedFlag
        ? "RED_FLAG"
        : rules.allowSafetyCar
          ? "SAFETY_CAR"
          : "DOUBLE_YELLOW";
      reason = isExtremeWeather
        ? "Extreme heavy rain / aquaplaning — unsafe track conditions"
        : `Track blocked by ${incident.carIndices.length} immobilized cars in Sector ${incident.sector + 1}`;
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
      reason = `Double waved yellow in Sector ${incident.sector + 1} — prepare to stop`;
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
