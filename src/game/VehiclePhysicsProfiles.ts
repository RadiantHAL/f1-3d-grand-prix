export type VehicleSpecClass =
  | "F1"
  | "F2"
  | "F3"
  | "IndyCar"
  | "Formula E"
  | "GT3"
  | "GT4"
  | "GT2"
  | "GTE"
  | "CUP"
  | "Endurance"
  | "LMP2"
  | "NASCAR"
  | "TCR"
  | "Supercars"
  | "Rally1"
  | "Rally2"
  | "Rally3"
  | "Rally4"
  | "Historic";

export type EngineSoundProfile =
  | "f1_v6_hybrid"
  | "f2_v6_turbo"
  | "formula_e_ev"
  | "gt_flat6"
  | "gt_v8"
  | "gt_v10"
  | "nascar_v8"
  | "endurance_proto"
  | "rally_i4_turbo"
  | "rally_groupb_i5";

export type DrivetrainType = "RWD" | "AWD" | "FWD";

export interface ClassPhysicsProfile {
  specClass: VehicleSpecClass;
  label: string;
  category: "f1" | "gt" | "endurance" | "rally" | "nascar" | "open_wheel" | "touring";
  horsepower: number;
  torqueNm: number;
  massKg: number;
  drivetrain: DrivetrainType;
  maxSpeedKmh: number;
  downforceMult: number;
  slickGripMult: number;
  gravelGripMult: number;
  turboLagSec: number;
  absEnabled: boolean;
  tcEnabled: boolean;
  hasErs?: boolean;
  hasDrs?: boolean;
  handlingRating: number; // 1–10
  soundProfile: EngineSoundProfile;
  engineLabel: string;
}

export const CLASS_PHYSICS_PROFILES: Record<VehicleSpecClass, ClassPhysicsProfile> = {
  F1: {
    specClass: "F1",
    label: "Formula 1 (2025)",
    category: "f1",
    horsepower: 1000,
    torqueNm: 680,
    massKg: 800,
    drivetrain: "RWD",
    maxSpeedKmh: 350,
    downforceMult: 1.0,
    slickGripMult: 1.0,
    gravelGripMult: 0.48,
    turboLagSec: 0.02,
    absEnabled: false,
    tcEnabled: false,
    hasErs: true,
    hasDrs: true,
    handlingRating: 10,
    soundProfile: "f1_v6_hybrid",
    engineLabel: "1.6L V6 Turbo Hybrid",
  },
  Endurance: {
    specClass: "Endurance",
    label: "Endurance / Hypercar",
    category: "endurance",
    horsepower: 680,
    torqueNm: 760,
    massKg: 1030,
    drivetrain: "AWD",
    maxSpeedKmh: 338,
    downforceMult: 0.92,
    slickGripMult: 0.97,
    gravelGripMult: 0.55,
    turboLagSec: 0.04,
    absEnabled: false,
    tcEnabled: true,
    handlingRating: 9.4,
    soundProfile: "endurance_proto",
    engineLabel: "V6/V8 Hybrid LMDh/LMH",
  },
  GTE: {
    specClass: "GTE",
    label: "GTE / Endurance GT",
    category: "gt",
    horsepower: 520,
    torqueNm: 650,
    massKg: 1245,
    drivetrain: "RWD",
    maxSpeedKmh: 306,
    downforceMult: 0.80,
    slickGripMult: 0.94,
    gravelGripMult: 0.56,
    turboLagSec: 0.05,
    absEnabled: false,
    tcEnabled: true,
    handlingRating: 8.6,
    soundProfile: "gt_v8",
    engineLabel: "4.0L–5.5L NA / Twin-Turbo",
  },
  GT3: {
    specClass: "GT3",
    label: "GT3 Racing",
    category: "gt",
    horsepower: 560,
    torqueNm: 620,
    massKg: 1280,
    drivetrain: "RWD",
    maxSpeedKmh: 298,
    downforceMult: 0.78,
    slickGripMult: 0.92,
    gravelGripMult: 0.58,
    turboLagSec: 0.06,
    absEnabled: true,
    tcEnabled: true,
    handlingRating: 8.4,
    soundProfile: "gt_flat6",
    engineLabel: "Flat-6 / V8 / V10 GT3",
  },
  GT2: {
    specClass: "GT2",
    label: "GT2 Clubsport",
    category: "gt",
    horsepower: 680,
    torqueNm: 730,
    massKg: 1320,
    drivetrain: "RWD",
    maxSpeedKmh: 319,
    downforceMult: 0.66,
    slickGripMult: 0.88,
    gravelGripMult: 0.58,
    turboLagSec: 0.10,
    absEnabled: true,
    tcEnabled: true,
    handlingRating: 7.9,
    soundProfile: "gt_v10",
    engineLabel: "Twin-Turbo / V10 High-Output",
  },
  GT4: {
    specClass: "GT4",
    label: "GT4 Production",
    category: "gt",
    horsepower: 440,
    torqueNm: 510,
    massKg: 1410,
    drivetrain: "RWD",
    maxSpeedKmh: 268,
    downforceMult: 0.50,
    slickGripMult: 0.84,
    gravelGripMult: 0.62,
    turboLagSec: 0.08,
    absEnabled: true,
    tcEnabled: true,
    handlingRating: 7.3,
    soundProfile: "gt_v8",
    engineLabel: "3.0L–5.0L GT4 Production",
  },
  Rally1: {
    specClass: "Rally1",
    label: "WRC Rally1",
    category: "rally",
    horsepower: 500,
    torqueNm: 560,
    massKg: 1190,
    drivetrain: "AWD",
    maxSpeedKmh: 205,
    downforceMult: 0.56,
    slickGripMult: 0.86,
    gravelGripMult: 0.96,
    turboLagSec: 0.12,
    absEnabled: false,
    tcEnabled: false,
    handlingRating: 8.8,
    soundProfile: "rally_i4_turbo",
    engineLabel: "1.6L I4 Turbo WRC Hybrid",
  },
  Rally2: {
    specClass: "Rally2",
    label: "Rally2 / R5",
    category: "rally",
    horsepower: 290,
    torqueNm: 420,
    massKg: 1230,
    drivetrain: "AWD",
    maxSpeedKmh: 196,
    downforceMult: 0.44,
    slickGripMult: 0.82,
    gravelGripMult: 0.92,
    turboLagSec: 0.14,
    absEnabled: false,
    tcEnabled: false,
    handlingRating: 8.0,
    soundProfile: "rally_i4_turbo",
    engineLabel: "1.6L I4 Turbo 4WD",
  },
  Rally3: {
    specClass: "Rally3",
    label: "Rally3 Junior 4WD",
    category: "rally",
    horsepower: 235,
    torqueNm: 400,
    massKg: 1210,
    drivetrain: "AWD",
    maxSpeedKmh: 186,
    downforceMult: 0.36,
    slickGripMult: 0.78,
    gravelGripMult: 0.88,
    turboLagSec: 0.16,
    absEnabled: false,
    tcEnabled: false,
    handlingRating: 7.5,
    soundProfile: "rally_i4_turbo",
    engineLabel: "1.5L–1.6L Turbo 4WD",
  },
  Rally4: {
    specClass: "Rally4",
    label: "Rally4 2WD",
    category: "rally",
    horsepower: 212,
    torqueNm: 290,
    massKg: 1080,
    drivetrain: "FWD",
    maxSpeedKmh: 181,
    downforceMult: 0.30,
    slickGripMult: 0.76,
    gravelGripMult: 0.82,
    turboLagSec: 0.14,
    absEnabled: false,
    tcEnabled: false,
    handlingRating: 7.1,
    soundProfile: "rally_i4_turbo",
    engineLabel: "1.0L–1.2L Turbo FWD",
  },
  Historic: {
    specClass: "Historic",
    label: "Group B & Classic Rally",
    category: "rally",
    horsepower: 480,
    torqueNm: 510,
    massKg: 1050,
    drivetrain: "AWD",
    maxSpeedKmh: 225,
    downforceMult: 0.42,
    slickGripMult: 0.80,
    gravelGripMult: 0.90,
    turboLagSec: 0.28,
    absEnabled: false,
    tcEnabled: false,
    handlingRating: 8.2,
    soundProfile: "rally_groupb_i5",
    engineLabel: "Group B I5 / Twin-Charged / Boxer",
  },
  CUP: {
    specClass: "CUP",
    label: "One-Make Cup / Challenge",
    category: "gt",
    horsepower: 510,
    torqueNm: 530,
    massKg: 1260,
    drivetrain: "RWD",
    maxSpeedKmh: 295,
    downforceMult: 0.68,
    slickGripMult: 0.90,
    gravelGripMult: 0.56,
    turboLagSec: 0.04,
    absEnabled: true,
    tcEnabled: false,
    handlingRating: 8.1,
    soundProfile: "gt_flat6",
    engineLabel: "4.0L NA Flat-6 / 3.0L V6TT Cup",
  },
  NASCAR: {
    specClass: "NASCAR",
    label: "NASCAR Cup Series Next Gen",
    category: "nascar",
    horsepower: 670,
    torqueNm: 710,
    massKg: 1542,
    drivetrain: "RWD",
    maxSpeedKmh: 322,
    downforceMult: 0.48,
    slickGripMult: 0.83,
    gravelGripMult: 0.56,
    turboLagSec: 0.0,
    absEnabled: false,
    tcEnabled: false,
    handlingRating: 6.9,
    soundProfile: "nascar_v8",
    engineLabel: "358 cu in NA Pushrod V8 • 5-Spd Seq",
  },
  LMP2: {
    specClass: "LMP2",
    label: "LMP2 Prototype",
    category: "endurance",
    horsepower: 600,
    torqueNm: 555,
    massKg: 930,
    drivetrain: "RWD",
    maxSpeedKmh: 330,
    downforceMult: 0.89,
    slickGripMult: 0.96,
    gravelGripMult: 0.52,
    turboLagSec: 0.03,
    absEnabled: false,
    tcEnabled: true,
    handlingRating: 9.3,
    soundProfile: "endurance_proto",
    engineLabel: "4.2L Gibson GK428 NA V8",
  },
  F2: {
    specClass: "F2",
    label: "FIA Formula 2",
    category: "open_wheel",
    horsepower: 620,
    torqueNm: 570,
    massKg: 795,
    drivetrain: "RWD",
    maxSpeedKmh: 335,
    downforceMult: 0.84,
    slickGripMult: 0.94,
    gravelGripMult: 0.46,
    turboLagSec: 0.06,
    absEnabled: false,
    tcEnabled: false,
    hasDrs: true,
    handlingRating: 9.2,
    soundProfile: "f2_v6_turbo",
    engineLabel: "3.4L Mecachrome V6 Turbo",
  },
  F3: {
    specClass: "F3",
    label: "FIA Formula 3",
    category: "open_wheel",
    horsepower: 380,
    torqueNm: 345,
    massKg: 673,
    drivetrain: "RWD",
    maxSpeedKmh: 300,
    downforceMult: 0.76,
    slickGripMult: 0.90,
    gravelGripMult: 0.46,
    turboLagSec: 0.02,
    absEnabled: false,
    tcEnabled: false,
    hasDrs: true,
    handlingRating: 8.9,
    soundProfile: "f2_v6_turbo",
    engineLabel: "3.4L NA V6",
  },
  IndyCar: {
    specClass: "IndyCar",
    label: "IndyCar DW12 IR18",
    category: "open_wheel",
    horsepower: 750,
    torqueNm: 610,
    massKg: 780,
    drivetrain: "RWD",
    maxSpeedKmh: 380,
    downforceMult: 0.86,
    slickGripMult: 0.95,
    gravelGripMult: 0.46,
    turboLagSec: 0.04,
    absEnabled: false,
    tcEnabled: false,
    hasErs: true,
    handlingRating: 9.1,
    soundProfile: "f2_v6_turbo",
    engineLabel: "2.2L Twin-Turbo V6 Hybrid",
  },
  "Formula E": {
    specClass: "Formula E",
    label: "Formula E Gen3 Evo",
    category: "open_wheel",
    horsepower: 476,
    torqueNm: 690,
    massKg: 840,
    drivetrain: "AWD",
    maxSpeedKmh: 322,
    downforceMult: 0.64,
    slickGripMult: 0.87,
    gravelGripMult: 0.56,
    turboLagSec: 0.0,
    absEnabled: false,
    tcEnabled: false,
    hasErs: true,
    handlingRating: 8.7,
    soundProfile: "formula_e_ev",
    engineLabel: "350 kW Dual-Motor EV AWD",
  },
  TCR: {
    specClass: "TCR",
    label: "TCR Touring Car",
    category: "touring",
    horsepower: 350,
    torqueNm: 420,
    massKg: 1265,
    drivetrain: "FWD",
    maxSpeedKmh: 260,
    downforceMult: 0.52,
    slickGripMult: 0.85,
    gravelGripMult: 0.64,
    turboLagSec: 0.09,
    absEnabled: true,
    tcEnabled: true,
    handlingRating: 7.7,
    soundProfile: "rally_i4_turbo",
    engineLabel: "2.0L I4 Turbo FWD",
  },
  Supercars: {
    specClass: "Supercars",
    label: "Gen3 V8 Supercars",
    category: "touring",
    horsepower: 635,
    torqueNm: 650,
    massKg: 1335,
    drivetrain: "RWD",
    maxSpeedKmh: 300,
    downforceMult: 0.58,
    slickGripMult: 0.86,
    gravelGripMult: 0.54,
    turboLagSec: 0.02,
    absEnabled: false,
    tcEnabled: false,
    handlingRating: 7.6,
    soundProfile: "nascar_v8",
    engineLabel: "5.4L / 5.7L NA V8",
  },
};

export function getPhysicsProfile(specClass: string | undefined, category?: string): ClassPhysicsProfile {
  if (specClass && specClass in CLASS_PHYSICS_PROFILES) {
    return CLASS_PHYSICS_PROFILES[specClass as VehicleSpecClass];
  }
  if (category === "nascar") return CLASS_PHYSICS_PROFILES.NASCAR;
  if (category === "open_wheel") return CLASS_PHYSICS_PROFILES.F2;
  if (category === "touring") return CLASS_PHYSICS_PROFILES.TCR;
  if (category === "endurance") return CLASS_PHYSICS_PROFILES.Endurance;
  if (category === "gt") return CLASS_PHYSICS_PROFILES.GT3;
  if (category === "rally") return CLASS_PHYSICS_PROFILES.Rally1;
  return CLASS_PHYSICS_PROFILES.F1;
}

export function getSoundProfileForVehicleId(vehicleId: string, specClass?: string): EngineSoundProfile {
  const id = vehicleId.toLowerCase();
  if (id.includes("formula_e")) return "formula_e_ev";
  if (id.includes("nascar") || id.includes("supercar")) return "nascar_v8";
  if (id.includes("f2_") || id.includes("f3_") || id.includes("indycar")) return "f2_v6_turbo";
  if (id.includes("tcr")) return "rally_i4_turbo";
  if (id.includes("lmp2")) return "endurance_proto";
  if (id.includes("porsche_911") || id.includes("cayman")) return "gt_flat6";
  if (id.includes("r8") || id.includes("huracan")) return "gt_v10";
  if (id.includes("mustang") || id.includes("camaro") || id.includes("corvette") || id.includes("amg") || id.includes("vantage") || id.includes("m8") || id.includes("m4") || id.includes("bentley") || id.includes("lexus")) return "gt_v8";
  if (id.includes("quattro") || id.includes("delta_s4") || id.includes("205") || id.includes("rs200") || id.includes("metro")) return "rally_groupb_i5";
  return getPhysicsProfile(specClass).soundProfile;
}

export const CUSTOM_PAINT_PRESETS: ReadonlyArray<{ name: string; hex: string }> = [
  { name: "Factory", hex: "" },
  { name: "Rosso Corsa", hex: "#dc1e24" },
  { name: "Papaya Glow", hex: "#ff7300" },
  { name: "Racing Green", hex: "#0b4f3d" },
  { name: "Midnight Navy", hex: "#0c1d4a" },
  { name: "Arrow Silver", hex: "#b8c2cc" },
  { name: "Alpine Blue", hex: "#1457d6" },
  { name: "Signal Acid", hex: "#1ae84b" },
  { name: "Stealth Carbon", hex: "#16191f" },
];

export const CUSTOM_WHEEL_PRESETS: ReadonlyArray<{ name: string; hex: string }> = [
  { name: "Anthracite", hex: "#282c34" },
  { name: "Rally Gold", hex: "#d4a62a" },
  { name: "Tarmac White", hex: "#eef2f6" },
  { name: "Satin Bronze", hex: "#8c653e" },
  { name: "Carbon Black", hex: "#101216" },
];
