/**
 * Single source of truth for Discipline-Specific Motorsport Rulebooks.
 *
 * Ensures Formula 1 regulations (standing 5-red-light start, strict open-wheel
 * contact/wing sensitivity, 3-strike track limits, blue-flag yields, DRS/Active Aero,
 * ERS, mandatory 2 dry compounds, VSC delta) ONLY apply to Formula 1.
 */

export type RulebookId = "F1" | "GT" | "ENDURANCE" | "RALLY" | "NASCAR";

export type StartProcedure =
  | "standing"
  | "rolling_2x2"
  | "rolling_multiclass"
  | "staggered_stage";

export type RestartProcedure =
  | "standing_or_rolling"
  | "double_file_restart"
  | "single_file_rolling"
  | "none";

export type EngineerRole = "RACE ENGINEER" | "SPOTTER" | "CO-DRIVER";

export interface RulebookContactConfig {
  /** Relative lateral impact (m/s) below which contact is cosmetic rubbing only. */
  lateralRubThresholdMs: number;
  /** Relative rear-to-front bumper impact (m/s) allowed cleanly for bump-drafting. */
  bumperRubThresholdMs: number;
  /** Impact (m/s) required before a 5s steward penalty is even considered. */
  penalty5sThresholdMs: number;
  /** Impact (m/s) required for a 10s severe collision penalty. */
  penalty10sThresholdMs: number;
  /** Multiplier applied to structural/aero damage on contact (0..1). */
  damageScale: number;
  /** Below this impact (m/s), only paint scuffs/sparks show — zero detached parts. */
  cosmeticScuffOnlyBelowMs: number;
  /** Enables momentum-transfer bump-drafting on superspeedways. */
  enableBumpDrafting: boolean;
  /** Smooth forward momentum boost (m/s per s) during sustained bump-draft. */
  bumpDraftBoostMs: number;
  /** Whether stewards hand out F1-style collision time penalties. */
  contactPenaltiesEnabled: boolean;
}

export interface RulebookTrackLimitsConfig {
  /** Enables F1-style 3-strike corner-cut warnings -> penalty. */
  enabled: boolean;
  maxWarnings: number;
  penaltySeconds: number;
  /** NASCAR superspeedway rule: passing below the double-yellow line triggers warning. */
  doubleYellowLineRule: boolean;
  /** Rally off-road reset/recovery penalty (seconds, min..max). */
  offRoadResetPenaltySecs: number;
  /** Rally jump-start penalty (seconds). */
  jumpStartPenaltySecs: number;
}

export interface RulebookCautionConfig {
  allowVsc: boolean;
  allowFcy: boolean;
  fcySpeedLimitKmh: number;
  allowSlowZones: boolean;
  slowZoneSpeedLimitKmh: number;
  allowSafetyCar: boolean;
  allowRedFlag: boolean;
  allowBlueFlags: boolean;
  /** Endurance multi-class: slower GT3 cars hold line instead of yielding like F1. */
  multiClassHoldLine: boolean;
  /** NASCAR Lucky Dog (Free Pass) returns highest-placed 1-lap-down car to lead lap. */
  allowFreePassLuckyDog: boolean;
  /** NASCAR Overtime (Green-White-Checkered) extends race for 2-lap shootout. */
  allowOvertime: boolean;
  maxOvertimeAttempts: number;
  overtimeLaps: number;
}

export interface RulebookTechConfig {
  allowDrs: boolean;
  allowErs: boolean;
  allowAbsTc: boolean;
  mandatoryTwoDryCompounds: boolean;
  allowRefuelling: boolean;
  allowTwoTyrePit: boolean;
  pitSpeedLimitKmh: number;
  hasMidStagePitLane: boolean;
  hasServicePark: boolean;
  virtualEnergyStint: boolean;
}

export interface RulebookHudConfig {
  showDrs: boolean;
  showErs: boolean;
  showDraftTow: boolean;
  showFcyLimiter: boolean;
  showVirtualEnergy: boolean;
  showPaceNotes: boolean;
  show5SpdGear: boolean;
  engineerRole: EngineerRole;
}

export interface RulebookConfig {
  id: RulebookId;
  label: string;
  badgeShort: string;
  summary: string;
  startProcedure: StartProcedure;
  restartProcedure: RestartProcedure;
  contact: RulebookContactConfig;
  trackLimits: RulebookTrackLimitsConfig;
  caution: RulebookCautionConfig;
  tech: RulebookTechConfig;
  hud: RulebookHudConfig;
}

export const RULEBOOKS: Record<RulebookId, RulebookConfig> = {
  F1: {
    id: "F1",
    label: "FIA Formula 1 Sporting Regulations",
    badgeShort: "FIA F1",
    summary: "Standing 5-light start • DRS/Active Aero & ERS • 2-compound rule • 3-strike limits • Blue flags • VSC/SC",
    startProcedure: "standing",
    restartProcedure: "standing_or_rolling",
    contact: {
      lateralRubThresholdMs: 1.5,
      bumperRubThresholdMs: 2.0,
      penalty5sThresholdMs: 14.0,
      penalty10sThresholdMs: 22.0,
      damageScale: 1.0,
      cosmeticScuffOnlyBelowMs: 1.5,
      enableBumpDrafting: false,
      bumpDraftBoostMs: 0,
      contactPenaltiesEnabled: true,
    },
    trackLimits: {
      enabled: true,
      maxWarnings: 3,
      penaltySeconds: 5,
      doubleYellowLineRule: false,
      offRoadResetPenaltySecs: 0,
      jumpStartPenaltySecs: 5,
    },
    caution: {
      allowVsc: true,
      allowFcy: false,
      fcySpeedLimitKmh: 0,
      allowSlowZones: false,
      slowZoneSpeedLimitKmh: 0,
      allowSafetyCar: true,
      allowRedFlag: true,
      allowBlueFlags: true,
      multiClassHoldLine: false,
      allowFreePassLuckyDog: false,
      allowOvertime: false,
      maxOvertimeAttempts: 0,
      overtimeLaps: 0,
    },
    tech: {
      allowDrs: true,
      allowErs: true,
      allowAbsTc: false,
      mandatoryTwoDryCompounds: true,
      allowRefuelling: false,
      allowTwoTyrePit: false,
      pitSpeedLimitKmh: 80,
      hasMidStagePitLane: true,
      hasServicePark: false,
      virtualEnergyStint: false,
    },
    hud: {
      showDrs: true,
      showErs: true,
      showDraftTow: false,
      showFcyLimiter: false,
      showVirtualEnergy: false,
      showPaceNotes: false,
      show5SpdGear: false,
      engineerRole: "RACE ENGINEER",
    },
  },
  GT: {
    id: "GT",
    label: "GT World / SRO Sporting Rules",
    badgeShort: "GT3/GT4",
    summary: "2×2 Rolling start • Rubbing tolerance • ABS/TC • FCY 80 km/h • Refuelling + tyres • No DRS/ERS",
    startProcedure: "rolling_2x2",
    restartProcedure: "double_file_restart",
    contact: {
      lateralRubThresholdMs: 7.5,
      bumperRubThresholdMs: 8.5,
      penalty5sThresholdMs: 18.0,
      penalty10sThresholdMs: 26.0,
      damageScale: 0.55,
      cosmeticScuffOnlyBelowMs: 7.5,
      enableBumpDrafting: false,
      bumpDraftBoostMs: 0,
      contactPenaltiesEnabled: true,
    },
    trackLimits: {
      enabled: true,
      maxWarnings: 4,
      penaltySeconds: 5,
      doubleYellowLineRule: false,
      offRoadResetPenaltySecs: 0,
      jumpStartPenaltySecs: 5,
    },
    caution: {
      allowVsc: false,
      allowFcy: true,
      fcySpeedLimitKmh: 80,
      allowSlowZones: false,
      slowZoneSpeedLimitKmh: 0,
      allowSafetyCar: true,
      allowRedFlag: true,
      allowBlueFlags: false,
      multiClassHoldLine: false,
      allowFreePassLuckyDog: false,
      allowOvertime: false,
      maxOvertimeAttempts: 0,
      overtimeLaps: 0,
    },
    tech: {
      allowDrs: false,
      allowErs: false,
      allowAbsTc: true,
      mandatoryTwoDryCompounds: false,
      allowRefuelling: true,
      allowTwoTyrePit: false,
      pitSpeedLimitKmh: 50,
      hasMidStagePitLane: true,
      hasServicePark: false,
      virtualEnergyStint: false,
    },
    hud: {
      showDrs: false,
      showErs: false,
      showDraftTow: false,
      showFcyLimiter: true,
      showVirtualEnergy: false,
      showPaceNotes: false,
      show5SpdGear: false,
      engineerRole: "RACE ENGINEER",
    },
  },
  ENDURANCE: {
    id: "ENDURANCE",
    label: "FIA WEC / IMSA Endurance Rules",
    badgeShort: "WEC/IMSA",
    summary: "Multi-class 2×2 rolling • Hold-line traffic • FCY & Slow Zones 80 km/h • Virtual Energy + fuel • No DRS",
    startProcedure: "rolling_multiclass",
    restartProcedure: "single_file_rolling",
    contact: {
      lateralRubThresholdMs: 7.5,
      bumperRubThresholdMs: 8.5,
      penalty5sThresholdMs: 18.0,
      penalty10sThresholdMs: 26.0,
      damageScale: 0.55,
      cosmeticScuffOnlyBelowMs: 7.5,
      enableBumpDrafting: false,
      bumpDraftBoostMs: 0,
      contactPenaltiesEnabled: true,
    },
    trackLimits: {
      enabled: true,
      maxWarnings: 4,
      penaltySeconds: 5,
      doubleYellowLineRule: false,
      offRoadResetPenaltySecs: 0,
      jumpStartPenaltySecs: 5,
    },
    caution: {
      allowVsc: false,
      allowFcy: true,
      fcySpeedLimitKmh: 80,
      allowSlowZones: true,
      slowZoneSpeedLimitKmh: 80,
      allowSafetyCar: true,
      allowRedFlag: true,
      allowBlueFlags: false,
      multiClassHoldLine: true,
      allowFreePassLuckyDog: false,
      allowOvertime: false,
      maxOvertimeAttempts: 0,
      overtimeLaps: 0,
    },
    tech: {
      allowDrs: false,
      allowErs: false,
      allowAbsTc: true,
      mandatoryTwoDryCompounds: false,
      allowRefuelling: true,
      allowTwoTyrePit: false,
      pitSpeedLimitKmh: 60,
      hasMidStagePitLane: true,
      hasServicePark: false,
      virtualEnergyStint: true,
    },
    hud: {
      showDrs: false,
      showErs: false,
      showDraftTow: false,
      showFcyLimiter: true,
      showVirtualEnergy: true,
      showPaceNotes: false,
      show5SpdGear: false,
      engineerRole: "RACE ENGINEER",
    },
  },
  RALLY: {
    id: "RALLY",
    label: "FIA WRC Stage Regulations",
    badgeShort: "WRC STAGE",
    summary: "Staggered launch • Jump-start +10s • Recovery +5–15s • No SC/FCY/pits • Service Park repairs • Co-Driver",
    startProcedure: "staggered_stage",
    restartProcedure: "none",
    contact: {
      lateralRubThresholdMs: 5.0,
      bumperRubThresholdMs: 5.0,
      penalty5sThresholdMs: 99,
      penalty10sThresholdMs: 99,
      damageScale: 0.85,
      cosmeticScuffOnlyBelowMs: 5.0,
      enableBumpDrafting: false,
      bumpDraftBoostMs: 0,
      contactPenaltiesEnabled: false,
    },
    trackLimits: {
      enabled: true,
      maxWarnings: 1,
      penaltySeconds: 5,
      doubleYellowLineRule: false,
      offRoadResetPenaltySecs: 10,
      jumpStartPenaltySecs: 10,
    },
    caution: {
      allowVsc: false,
      allowFcy: false,
      fcySpeedLimitKmh: 0,
      allowSlowZones: false,
      slowZoneSpeedLimitKmh: 0,
      allowSafetyCar: false,
      allowRedFlag: true,
      allowBlueFlags: false,
      multiClassHoldLine: false,
      allowFreePassLuckyDog: false,
      allowOvertime: false,
      maxOvertimeAttempts: 0,
      overtimeLaps: 0,
    },
    tech: {
      allowDrs: false,
      allowErs: false,
      allowAbsTc: false,
      mandatoryTwoDryCompounds: false,
      allowRefuelling: false,
      allowTwoTyrePit: false,
      pitSpeedLimitKmh: 0,
      hasMidStagePitLane: false,
      hasServicePark: true,
      virtualEnergyStint: false,
    },
    hud: {
      showDrs: false,
      showErs: false,
      showDraftTow: false,
      showFcyLimiter: false,
      showVirtualEnergy: false,
      showPaceNotes: true,
      show5SpdGear: false,
      engineerRole: "CO-DRIVER",
    },
  },
  NASCAR: {
    id: "NASCAR",
    label: "NASCAR Cup Series Rulebook",
    badgeShort: "NASCAR",
    summary: "2×2 Rolling & Double-File restarts • Rubbin' is Racin' • Bump-draft • Double-yellow line • Lucky Dog • Overtime",
    startProcedure: "rolling_2x2",
    restartProcedure: "double_file_restart",
    contact: {
      lateralRubThresholdMs: 11.5,
      bumperRubThresholdMs: 12.5,
      penalty5sThresholdMs: 99,
      penalty10sThresholdMs: 99,
      damageScale: 0.30,
      cosmeticScuffOnlyBelowMs: 11.5,
      enableBumpDrafting: true,
      bumpDraftBoostMs: 4.5,
      contactPenaltiesEnabled: false,
    },
    trackLimits: {
      enabled: false,
      maxWarnings: 99,
      penaltySeconds: 0,
      doubleYellowLineRule: true,
      offRoadResetPenaltySecs: 0,
      jumpStartPenaltySecs: 0,
    },
    caution: {
      allowVsc: false,
      allowFcy: false,
      fcySpeedLimitKmh: 0,
      allowSlowZones: false,
      slowZoneSpeedLimitKmh: 0,
      allowSafetyCar: true,
      allowRedFlag: true,
      allowBlueFlags: false,
      multiClassHoldLine: false,
      allowFreePassLuckyDog: true,
      allowOvertime: true,
      maxOvertimeAttempts: 3,
      overtimeLaps: 2,
    },
    tech: {
      allowDrs: false,
      allowErs: false,
      allowAbsTc: false,
      mandatoryTwoDryCompounds: false,
      allowRefuelling: true,
      allowTwoTyrePit: true,
      pitSpeedLimitKmh: 72,
      hasMidStagePitLane: true,
      hasServicePark: false,
      virtualEnergyStint: false,
    },
    hud: {
      showDrs: false,
      showErs: false,
      showDraftTow: true,
      showFcyLimiter: false,
      showVirtualEnergy: false,
      showPaceNotes: false,
      show5SpdGear: true,
      engineerRole: "SPOTTER",
    },
  },
};

export const RULEBOOK_IDS: readonly RulebookId[] = ["F1", "GT", "ENDURANCE", "RALLY", "NASCAR"];

export function rulebookIdForVehicleClass(cls: string | null | undefined): RulebookId {
  const c = String(cls || "f1").trim().toLowerCase();
  if (c === "nascar" || c === "stock") return "NASCAR";
  if (c === "rally" || c === "rally1" || c === "rally2" || c === "rally3" || c === "rally4" || c === "wrc" || c === "classic_rally") return "RALLY";
  if (c === "endurance" || c === "hypercar" || c === "lmp2" || c === "wec" || c === "imsa") return "ENDURANCE";
  if (c === "gt" || c === "gt3" || c === "gt4" || c === "gt2" || c === "gte" || c === "cup" || c === "tcr" || c === "supercars") return "GT";
  return "F1";
}

export function rulebookForVehicleClass(cls: string | null | undefined): RulebookConfig {
  return RULEBOOKS[rulebookIdForVehicleClass(cls)];
}

export function sanitizeRulebookId(raw: unknown): RulebookId | undefined {
  if (typeof raw !== "string") return undefined;
  const u = raw.trim().toUpperCase();
  if (u === "F1" || u === "GT" || u === "ENDURANCE" || u === "RALLY" || u === "NASCAR") {
    return u;
  }
  return undefined;
}
