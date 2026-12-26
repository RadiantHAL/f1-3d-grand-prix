import {
  AIControlDirective,
  CategorySafetyRules,
  RaceControlPhase,
  SectorFlag,
} from "./types";

export class AIResponseManager {
  public getDirective(
    phase: RaceControlPhase,
    sectorFlag: SectorFlag,
    isBlueFlagged: boolean,
    rules: CategorySafetyRules
  ): AIControlDirective {
    if (phase === "RED_FLAG") {
      return {
        maxSpeedFactor: 0.35,
        maxSpeedMs: 18,
        allowOvertake: false,
        yieldToBlueFlag: false,
        holdPosition: true,
        targetGapSecs: 2.0,
        pitAllowed: true,
        reason: phase,
      };
    }

    if (phase === "SC_DEPLOYED" || phase === "SC_ACTIVE" || phase === "SC_IN_THIS_LAP") {
      return {
        maxSpeedFactor: 0.62,
        maxSpeedMs: rules.scTargetSpeedMs,
        allowOvertake: false,
        yieldToBlueFlag: false,
        holdPosition: true,
        targetGapSecs: 1.15,
        pitAllowed: rules.pitOpenUnderSc,
        reason: phase,
      };
    }

    if (
      phase === "VSC_DEPLOYING" ||
      phase === "VSC_ACTIVE" ||
      phase === "VSC_DEPLOYED" ||
      phase === "VSC_ENDING"
    ) {
      return {
        maxSpeedFactor: 0.65,
        maxSpeedMs: rules.vscSpeedCapMs,
        allowOvertake: false,
        yieldToBlueFlag: isBlueFlagged,
        holdPosition: true,
        targetGapSecs: 1.0,
        pitAllowed: rules.pitOpenUnderVsc,
        reason: phase,
      };
    }

    if (phase === "RESTART") {
      return {
        maxSpeedFactor: 0.85,
        maxSpeedMs: null,
        allowOvertake: false,
        yieldToBlueFlag: false,
        holdPosition: true,
        targetGapSecs: 0.8,
        pitAllowed: true,
        reason: phase,
      };
    }

    if (sectorFlag === "DOUBLE_YELLOW") {
      return {
        maxSpeedFactor: rules.doubleYellowSpeedFactor,
        maxSpeedMs: null,
        allowOvertake: false,
        yieldToBlueFlag: false,
        holdPosition: true,
        targetGapSecs: 1.35,
        pitAllowed: true,
        reason: "DOUBLE_YELLOW",
      };
    }

    if (sectorFlag === "YELLOW") {
      return {
        maxSpeedFactor: rules.singleYellowSpeedFactor,
        maxSpeedMs: null,
        allowOvertake: false,
        yieldToBlueFlag: isBlueFlagged,
        holdPosition: true,
        targetGapSecs: 1.0,
        pitAllowed: true,
        reason: "YELLOW",
      };
    }

    return {
      maxSpeedFactor: 1.0,
      maxSpeedMs: null,
      allowOvertake: !isBlueFlagged,
      yieldToBlueFlag: isBlueFlagged,
      holdPosition: false,
      targetGapSecs: 0.45,
      pitAllowed: true,
      reason: phase,
    };
  }
}
