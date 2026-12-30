export type VehicleClass = "f1" | "gt" | "rally" | "endurance" | "nascar";

export interface VehicleClassSpec {
  id: VehicleClass;
  label: string;
  sub: string;
  topSpeedMult: number;
  accelMult: number;
  gripMult: number;
  offroadSpeedMult: number;
}

export const VEHICLE_CLASS_SPECS: Record<VehicleClass, VehicleClassSpec> = {
  f1: {
    id: "f1",
    label: "Formula 1",
    sub: "Max Aero & Top Speed",
    topSpeedMult: 1.0,
    accelMult: 1.0,
    gripMult: 1.0,
    offroadSpeedMult: 0.48,
  },
  gt: {
    id: "gt",
    label: "GT3 Supercar",
    sub: "Mechanical Grip & P2P",
    topSpeedMult: 0.94,
    accelMult: 0.96,
    gripMult: 0.92,
    offroadSpeedMult: 0.58,
  },
  rally: {
    id: "rally",
    label: "Rally WRC",
    sub: "High Torque & Gravel Master",
    topSpeedMult: 0.88,
    accelMult: 1.08,
    gripMult: 0.88,
    offroadSpeedMult: 0.92,
  },
  endurance: {
    id: "endurance",
    label: "Endurance Hypercar",
    sub: "LMH/LMDh Hybrid • High-Speed Aero",
    topSpeedMult: 0.98,
    accelMult: 1.02,
    gripMult: 0.97,
    offroadSpeedMult: 0.54,
  },
  nascar: {
    id: "nascar",
    label: "NASCAR Cup Series",
    sub: "2026 Next Gen • 5-Spd V8",
    topSpeedMult: 0.95,
    accelMult: 0.94,
    gripMult: 0.84,
    offroadSpeedMult: 0.68,
  },
};

export type CarModelId =
  | "rossa"
  | "apex_rb"
  | "silver_arrow"
  | "papaya"
  | "emerald"
  | "enstone"
  | "grove"
  | "faenza"
  | "kannapolis"
  | "hinwil"
  | "detroit";

export interface CarTeamSpec {
  id: CarModelId;
  teamName: string;
  carCode: string;
  driverName: string;
  carNumber: number;
  driver2Name: string;
  car2Number: number;
  primaryHex: number;
  secondaryHex: number;
  accentHex: number;
  helmetHex: number;
  tireRingHex: number;
  aiPace: number;
  topSpeedMult: number;
  accelMult: number;
  gripMult: number;
  aeroTag: string;
}

export const CAR_CATALOG: readonly CarTeamSpec[] = [
  {
    id: "rossa",
    teamName: "Scuderia Rossa",
    carCode: "SF-26",
    driverName: "LECLERC",
    carNumber: 16,
    driver2Name: "HAMILTON",
    car2Number: 44,
    primaryHex: 0xe10600,
    secondaryHex: 0x16161a,
    accentHex: 0xffd700,
    helmetHex: 0xef4444,
    tireRingHex: 0xe11d48,
    aiPace: 0.94,
    topSpeedMult: 1.02,
    accelMult: 1.01,
    gripMult: 1.0,
    aeroTag: "In-Wash Bathtub Sidepods",
  },
  {
    id: "apex_rb",
    teamName: "Apex RB Racing",
    carCode: "RB-22",
    driverName: "VERSTAPPEN",
    carNumber: 1,
    driver2Name: "LAWSON",
    car2Number: 30,
    primaryHex: 0x0b1638,
    secondaryHex: 0xda291c,
    accentHex: 0xfcd116,
    helmetHex: 0xf8fafc,
    tireRingHex: 0xf8fafc,
    aiPace: 0.96,
    topSpeedMult: 1.01,
    accelMult: 1.02,
    gripMult: 1.02,
    aeroTag: "Overbite Downwash Ramp",
  },
  {
    id: "silver_arrow",
    teamName: "Silver Arrows",
    carCode: "W17",
    driverName: "RUSSELL",
    carNumber: 63,
    driver2Name: "ANTONELLI",
    car2Number: 12,
    primaryHex: 0xc8d2dc,
    secondaryHex: 0x11161d,
    accentHex: 0x00d2be,
    helmetHex: 0xfacc15,
    tireRingHex: 0xfacc15,
    aiPace: 0.93,
    topSpeedMult: 1.0,
    accelMult: 1.01,
    gripMult: 1.03,
    aeroTag: "Zero-Pod + Twin Bazookas",
  },
  {
    id: "papaya",
    teamName: "Papaya Racing",
    carCode: "MCL-39",
    driverName: "NORRIS",
    carNumber: 4,
    driver2Name: "PIASTRI",
    car2Number: 81,
    primaryHex: 0xff8000,
    secondaryHex: 0x14171c,
    accentHex: 0x00a3e0,
    helmetHex: 0xd9f99d,
    tireRingHex: 0xfacc15,
    aiPace: 0.95,
    topSpeedMult: 1.01,
    accelMult: 1.02,
    gripMult: 1.01,
    aeroTag: "Waterslide Channel Pods",
  },
  {
    id: "emerald",
    teamName: "Emerald AMR",
    carCode: "AMR-26",
    driverName: "ALONSO",
    carNumber: 14,
    driver2Name: "STROLL",
    car2Number: 18,
    primaryHex: 0x006f62,
    secondaryHex: 0x022c27,
    accentHex: 0xcedc00,
    helmetHex: 0x38bdf8,
    tireRingHex: 0x22c55e,
    aiPace: 0.91,
    topSpeedMult: 0.99,
    accelMult: 1.0,
    gripMult: 1.04,
    aeroTag: "Excavated Canyon Gulleys",
  },
  {
    id: "enstone",
    teamName: "Enstone Blue",
    carCode: "A526",
    driverName: "GASLY",
    carNumber: 10,
    driver2Name: "DOOHAN",
    car2Number: 7,
    primaryHex: 0x0090ff,
    secondaryHex: 0x14161f,
    accentHex: 0xff5fa2,
    helmetHex: 0xf8fafc,
    tireRingHex: 0xf1f5f9,
    aiPace: 0.89,
    topSpeedMult: 1.03,
    accelMult: 0.99,
    gripMult: 0.98,
    aeroTag: "Stepped Pods + Low-Drag Wing",
  },
  {
    id: "grove",
    teamName: "Grove Williams",
    carCode: "FW48",
    driverName: "ALBON",
    carNumber: 23,
    driver2Name: "SAINZ",
    car2Number: 55,
    primaryHex: 0x005aff,
    secondaryHex: 0x041e42,
    accentHex: 0x00a3e0,
    helmetHex: 0xf8fafc,
    tireRingHex: 0x38bdf8,
    aiPace: 0.90,
    topSpeedMult: 1.02,
    accelMult: 0.99,
    gripMult: 0.99,
    aeroTag: "Low-Drag Slipstream Spec",
  },
  {
    id: "faenza",
    teamName: "Faenza VCARB",
    carCode: "VCARB-03",
    driverName: "TSUNODA",
    carNumber: 22,
    driver2Name: "HADJAR",
    car2Number: 6,
    primaryHex: 0xf4f7fb,
    secondaryHex: 0x1d4ed8,
    accentHex: 0xe11d48,
    helmetHex: 0xef4444,
    tireRingHex: 0xf8fafc,
    aiPace: 0.885,
    topSpeedMult: 1.0,
    accelMult: 1.0,
    gripMult: 1.0,
    aeroTag: "Compact Mid-Pack Aero",
  },
  {
    id: "kannapolis",
    teamName: "Kannapolis Haas",
    carCode: "VF-26",
    driverName: "OCON",
    carNumber: 31,
    driver2Name: "BEARMAN",
    car2Number: 87,
    primaryHex: 0xf1f5f9,
    secondaryHex: 0x111318,
    accentHex: 0xe6002b,
    helmetHex: 0xfacc15,
    tireRingHex: 0xef4444,
    aiPace: 0.875,
    topSpeedMult: 1.01,
    accelMult: 0.99,
    gripMult: 0.98,
    aeroTag: "High-Efficiency Cooling",
  },
  {
    id: "hinwil",
    teamName: "Hinwil Audi",
    carCode: "C46",
    driverName: "HULKENBERG",
    carNumber: 27,
    driver2Name: "BORTOLETO",
    car2Number: 5,
    primaryHex: 0x00e701,
    secondaryHex: 0x0b0e11,
    accentHex: 0x00e701,
    helmetHex: 0x00e701,
    tireRingHex: 0x22c55e,
    aiPace: 0.865,
    topSpeedMult: 0.99,
    accelMult: 1.0,
    gripMult: 0.99,
    aeroTag: "Balanced Ground-Effect",
  },
  {
    id: "detroit",
    teamName: "Detroit Cadillac",
    carCode: "CAD-26",
    driverName: "BOTTAS",
    carNumber: 77,
    driver2Name: "PEREZ",
    car2Number: 11,
    primaryHex: 0xd4a017,
    secondaryHex: 0x0f1116,
    accentHex: 0xe11d48,
    helmetHex: 0x38bdf8,
    tireRingHex: 0xfacc15,
    aiPace: 0.855,
    topSpeedMult: 1.0,
    accelMult: 0.98,
    gripMult: 0.98,
    aeroTag: "Works Entry Chassis",
  },
];

export function getCarSpec(id: CarModelId): CarTeamSpec {
  return CAR_CATALOG.find((c) => c.id === id) ?? CAR_CATALOG[0];
}
