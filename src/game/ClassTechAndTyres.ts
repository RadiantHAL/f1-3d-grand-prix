/**
 * Single source of truth for real-life per-class Boost/Aero systems and Tyre sets.
 *
 * Boost rules:
 * - F1 2025: DRS + ERS
 * - F1 2026: Active Aero (X-Mode / Z-Mode) + Manual Override / Overtake + ERS
 * - Endurance (LMH / LMDh): Hybrid MGU-K / Virtual Energy deployment (NO DRS)
 * - Endurance (LMP2): NO DRS, NO Hybrid/ERS
 * - Open-Wheel / Touring sub-classes:
 *   - IndyCar: Push-to-Pass (P2P)
 *   - Formula E: Attack Mode
 *   - F2 / F3: DRS only (no ERS)
 *   - Supercars: Push-to-Pass (P2P)
 *   - TCR: None
 * - GT (GT3 / GT4 / GT2 / GTE / CUP): NO DRS, NO ERS
 * - Rally (Rally1–4 / Classic): NO DRS, NO ERS
 * - NASCAR: NO DRS, NO ERS (bump-drafting only on superspeedways)
 */
import type { VehicleClass } from "./CarCatalog";
import type { TireCompound } from "./Car";

export type RealBoostSystem =
  | "ers"
  | "active_aero_override"
  | "hybrid_mguk"
  | "push_to_pass"
  | "attack_mode"
  | "drs_only"
  | "bump_draft"
  | "none";

export interface ClassBoostProfile {
  system: RealBoostSystem;
  hasDrs: boolean;
  hasErs: boolean;
  boostLabel: string;
  drsLabel: string;
  drainRate: number;
  regenCoast: number;
  regenBrakeHigh: number;
  regenBrakeLow: number;
}

export interface ClassTyreOption {
  compound: TireCompound;
  label: string;
  short: string;
  cssColor: string;
}

export interface ClassTyreProfile {
  supplier: string;
  mandatoryTwoDry: boolean;
  options: ClassTyreOption[];
}

function detectSubClass(vehicleClass: VehicleClass, hint?: string | null): string {
  const k = `${vehicleClass} ${hint ?? ""}`.toLowerCase();
  if (k.includes("lmp2")) return "lmp2";
  if (k.includes("indycar") || k.includes("indy")) return "indycar";
  if (k.includes("formula_e") || k.includes("formula e") || k.includes("gen3")) return "formula_e";
  if (k.includes("supercar") || k.includes("v8_super")) return "supercars";
  if (k.includes("tcr")) return "tcr";
  if (k.includes("f2") || k.includes("formula 2")) return "f2";
  if (k.includes("f3") || k.includes("formula 3")) return "f3";
  return vehicleClass;
}

export function getClassBoostProfile(
  vehicleClass: VehicleClass,
  modelHint?: string | null,
  f1RegYear: 2025 | 2026 = 2026,
): ClassBoostProfile {
  const sub = detectSubClass(vehicleClass, modelHint);

  if (sub === "f1") {
    if (f1RegYear === 2026) {
      return {
        system: "active_aero_override",
        hasDrs: true,
        hasErs: true,
        boostLabel: "OVERTAKE",
        drsLabel: "X-MODE",
        drainRate: 22.0,
        regenCoast: 14.0,
        regenBrakeHigh: 34.0,
        regenBrakeLow: 20.0,
      };
    }
    return {
      system: "ers",
      hasDrs: true,
      hasErs: true,
      boostLabel: "ERS",
      drsLabel: "DRS",
      drainRate: 24.0,
      regenCoast: 14.0,
      regenBrakeHigh: 30.0,
      regenBrakeLow: 18.0,
    };
  }

  if (sub === "lmp2") {
    return {
      system: "none",
      hasDrs: false,
      hasErs: false,
      boostLabel: "—",
      drsLabel: "",
      drainRate: 0,
      regenCoast: 0,
      regenBrakeHigh: 0,
      regenBrakeLow: 0,
    };
  }

  if (sub === "endurance") {
    return {
      system: "hybrid_mguk",
      hasDrs: false,
      hasErs: true,
      boostLabel: "HYBRID",
      drsLabel: "",
      drainRate: 19.0,
      regenCoast: 12.0,
      regenBrakeHigh: 36.0,
      regenBrakeLow: 22.0,
    };
  }

  if (sub === "indycar" || sub === "supercars") {
    return {
      system: "push_to_pass",
      hasDrs: false,
      hasErs: true,
      boostLabel: "P2P",
      drsLabel: "",
      drainRate: 26.0,
      regenCoast: 8.0,
      regenBrakeHigh: 12.0,
      regenBrakeLow: 8.0,
    };
  }

  if (sub === "formula_e") {
    return {
      system: "attack_mode",
      hasDrs: false,
      hasErs: true,
      boostLabel: "ATTACK",
      drsLabel: "",
      drainRate: 20.0,
      regenCoast: 18.0,
      regenBrakeHigh: 38.0,
      regenBrakeLow: 24.0,
    };
  }

  if (sub === "f2" || sub === "f3") {
    return {
      system: "drs_only",
      hasDrs: true,
      hasErs: false,
      boostLabel: "—",
      drsLabel: "DRS",
      drainRate: 0,
      regenCoast: 0,
      regenBrakeHigh: 0,
      regenBrakeLow: 0,
    };
  }

  if (sub === "nascar") {
    return {
      system: "bump_draft",
      hasDrs: false,
      hasErs: false,
      boostLabel: "DRAFT",
      drsLabel: "",
      drainRate: 0,
      regenCoast: 0,
      regenBrakeHigh: 0,
      regenBrakeLow: 0,
    };
  }

  // GT (GT3/GT4/GTE/GT2/CUP), Rally (Rally1-4/Classic), TCR: NO DRS, NO ERS
  return {
    system: "none",
    hasDrs: false,
    hasErs: false,
    boostLabel: "—",
    drsLabel: "",
    drainRate: 0,
    regenCoast: 0,
    regenBrakeHigh: 0,
    regenBrakeLow: 0,
  };
}

export function getClassTyreProfile(
  vehicleClass: VehicleClass,
  modelHint?: string | null,
): ClassTyreProfile {
  const sub = detectSubClass(vehicleClass, modelHint);

  if (sub === "f1") {
    return {
      supplier: "Pirelli P Zero",
      mandatoryTwoDry: true,
      options: [
        { compound: "soft", label: "Soft (C5)", short: "S", cssColor: "#ef4444" },
        { compound: "medium", label: "Medium (C4)", short: "M", cssColor: "#facc15" },
        { compound: "hard", label: "Hard (C3)", short: "H", cssColor: "#f8fafc" },
        { compound: "inter", label: "Intermediate", short: "I", cssColor: "#22c55e" },
        { compound: "wet", label: "Full Wet", short: "W", cssColor: "#3b82f6" },
      ],
    };
  }

  if (sub === "endurance" || sub === "lmp2") {
    return {
      supplier: "Michelin Pilot Sport",
      mandatoryTwoDry: false,
      options: [
        { compound: "soft", label: "Soft Slick", short: "S", cssColor: "#ef4444" },
        { compound: "medium", label: "Medium Slick", short: "M", cssColor: "#facc15" },
        { compound: "hard", label: "Hard Slick", short: "H", cssColor: "#f8fafc" },
        { compound: "wet", label: "Rain", short: "W", cssColor: "#3b82f6" },
      ],
    };
  }

  if (sub === "indycar") {
    return {
      supplier: "Firestone Firehawk",
      mandatoryTwoDry: true,
      options: [
        { compound: "soft", label: "Alternate (Red)", short: "A", cssColor: "#ef4444" },
        { compound: "medium", label: "Primary (Black)", short: "P", cssColor: "#94a3b8" },
        { compound: "wet", label: "Rain", short: "W", cssColor: "#3b82f6" },
      ],
    };
  }

  if (sub === "formula_e") {
    return {
      supplier: "Hankook iON",
      mandatoryTwoDry: false,
      options: [
        { compound: "medium", label: "All-Weather", short: "AW", cssColor: "#22c55e" },
      ],
    };
  }

  if (sub === "nascar") {
    return {
      supplier: "Goodyear Eagle",
      mandatoryTwoDry: false,
      options: [
        { compound: "medium", label: "Eagle Slick", short: "SL", cssColor: "#facc15" },
        { compound: "wet", label: "Rain", short: "W", cssColor: "#3b82f6" },
      ],
    };
  }

  if (sub === "rally") {
    return {
      supplier: "Hankook / Pirelli Rally",
      mandatoryTwoDry: false,
      options: [
        { compound: "soft", label: "Tarmac Soft", short: "TS", cssColor: "#ef4444" },
        { compound: "medium", label: "Gravel Medium", short: "GM", cssColor: "#facc15" },
        { compound: "hard", label: "Gravel Hard", short: "GH", cssColor: "#f8fafc" },
        { compound: "wet", label: "Snow / Wet", short: "SW", cssColor: "#3b82f6" },
      ],
    };
  }

  if (sub === "f2" || sub === "f3") {
    return {
      supplier: "Pirelli",
      mandatoryTwoDry: sub === "f2",
      options: [
        { compound: "soft", label: "Soft", short: "S", cssColor: "#ef4444" },
        { compound: "medium", label: "Medium", short: "M", cssColor: "#facc15" },
        { compound: "hard", label: "Hard", short: "H", cssColor: "#f8fafc" },
        { compound: "wet", label: "Wet", short: "W", cssColor: "#3b82f6" },
      ],
    };
  }

  // GT (GT3/GT4/GTE/GT2/CUP), TCR, Supercars: Slick / Wet
  return {
    supplier: sub === "supercars" ? "Dunlop" : "Michelin / Pirelli GT",
    mandatoryTwoDry: false,
    options: [
      { compound: "medium", label: "Dry Slick", short: "SL", cssColor: "#facc15" },
      { compound: "wet", label: "Wet", short: "W", cssColor: "#3b82f6" },
    ],
  };
}
