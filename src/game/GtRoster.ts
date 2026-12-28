// GT3 championship line-up. It re-skins the 11 catalog slots in place, so ids, pit
// boxes, standings and saves keep working when the class changes.
import { CAR_CATALOG, type CarModelId, type CarTeamSpec, type VehicleClass } from "./CarCatalog";
import { HYPER_TEAMS } from "./HyperRoster";

export interface GtDriver {
  name: string;
  code: string;
  nat: string;
  number: number;
  pace: number;
  racecraft: number;
  tyreManagement: number;
  wetSkill: number;
  consistency: number;
}

export interface GtTeam {
  teamName: string;
  chassis: string;
  model: string; // public/models/vehicles/gt/<model>_lod*.glb
  livery: string;
  primary: number;
  secondary: number;
  /** Windshield banner and mirror colour for [car 1, car 2]. */
  seatAccents: [number, number];
  /** Balance of Performance: [top speed, acceleration, grip]. Each row totals 3.00. */
  bop: [number, number, number];
  drivers: [GtDriver, GtDriver];
}

// stats: pace, racecraft, tyre management, wet skill, consistency
const d = (number: number, name: string, code: string, nat: string, s: number[]): GtDriver => ({
  number, name, code, nat,
  pace: s[0], racecraft: s[1], tyreManagement: s[2], wetSkill: s[3], consistency: s[4],
});

export const GT_TEAMS: Record<CarModelId, GtTeam> = {
  rossa: {
    teamName: "AF Corse", chassis: "Ferrari 296 GT3", model: "ferrari_296_gt3", livery: "Rosso Corsa & Yellow",
    primary: 0xd40000, secondary: 0xffdd00, seatAccents: [0xffdd00, 0xffffff], bop: [1.0, 0.995, 1.005],
    drivers: [d(51, "PIER GUIDI", "PIG", "ITA", [95, 95, 92, 91, 93]), d(50, "ROVERA", "ROV", "ITA", [92, 89, 88, 87, 89])],
  },
  apex_rb: {
    teamName: "Manthey EMA", chassis: "Porsche 911 GT3 R", model: "porsche_911_gt3r", livery: "Neon Green & Yellow",
    primary: 0xccf000, secondary: 0x8a2be2, seatAccents: [0x8a2be2, 0x111216], bop: [0.995, 1.0, 1.005],
    drivers: [d(911, "ESTRE", "EST", "FRA", [96, 96, 90, 94, 91]), d(912, "L. VANTHOOR", "VAN", "BEL", [94, 93, 92, 92, 93])],
  },
  silver_arrow: {
    teamName: "Mercedes-AMG Team HRT", chassis: "Mercedes-AMG GT3 Evo", model: "mercedes_amg_gt3", livery: "Matte Silver & Teal",
    primary: 0xb8c0c8, secondary: 0x00a19c, seatAccents: [0x00a19c, 0xff3b30], bop: [1.005, 0.995, 1.0],
    drivers: [d(4, "ENGEL", "ENG", "GER", [93, 94, 90, 95, 92]), d(5, "GOUNON", "GOU", "AND", [94, 92, 91, 90, 91])],
  },
  enstone: {
    teamName: "Team WRT", chassis: "BMW M4 GT3", model: "bmw_m4_gt3", livery: "White, Blue & Red M-Stripes",
    primary: 0xf5f7fa, secondary: 0x0066b1, seatAccents: [0x0066b1, 0xe4002b], bop: [1.005, 1.0, 0.995],
    drivers: [d(31, "MARCIELLO", "MAR", "SUI", [95, 93, 91, 93, 92]), d(32, "D. VANTHOOR", "DVA", "BEL", [94, 92, 89, 90, 90])],
  },
  emerald: {
    teamName: "Heart of Racing Team", chassis: "Aston Martin Vantage GT3 Evo", model: "aston_martin_vantage_gt3", livery: "British Racing Green & Lime",
    primary: 0x004d38, secondary: 0xc6ff00, seatAccents: [0xc6ff00, 0xffffff], bop: [0.995, 1.005, 1.0],
    drivers: [d(23, "SORENSEN", "SOR", "DEN", [91, 91, 92, 91, 92]), d(27, "THIIM", "THI", "DEN", [92, 93, 88, 90, 89])],
  },
  papaya: {
    teamName: "Garage 59", chassis: "McLaren 720S GT3 Evo", model: "mclaren_720s_gt3", livery: "Papaya Orange & Carbon",
    primary: 0xff8000, secondary: 0x1b1d21, seatAccents: [0x26282d, 0xff8000], bop: [1.0, 1.005, 0.995],
    drivers: [d(59, "KIRCHHOFER", "KIR", "GER", [92, 90, 89, 89, 90]), d(58, "GAMBLE", "GAM", "GBR", [90, 87, 86, 88, 87])],
  },
  faenza: {
    teamName: "Iron Lynx", chassis: "Lamborghini Huracán GT3 Evo2", model: "lamborghini_huracan_gt3", livery: "Acid Yellow & Matte Black",
    primary: 0xd4ff00, secondary: 0x0c0d0f, seatAccents: [0x0c0d0f, 0xff2d95], bop: [1.005, 0.99, 1.005],
    drivers: [d(63, "BORTOLOTTI", "BOR", "ITA", [94, 92, 90, 91, 91]), d(60, "CALDARELLI", "CAL", "ITA", [91, 90, 91, 89, 90])],
  },
  grove: {
    teamName: "Saintéloc Racing", chassis: "Audi R8 LMS GT3 Evo II", model: "audi_r8_lms_gt3", livery: "Gunmetal Grey & Crimson",
    primary: 0x4a525c, secondary: 0xd0021b, seatAccents: [0xb3001b, 0xf5f7fa], bop: [0.99, 1.005, 1.005],
    drivers: [d(25, "HAASE", "HAA", "GER", [90, 91, 92, 92, 91]), d(26, "FELLER", "FEL", "SUI", [92, 89, 87, 89, 88])],
  },
  kannapolis: {
    teamName: "Proton Competition", chassis: "Ford Mustang GT3", model: "ford_mustang_gt3", livery: "Midnight Blue & White",
    primary: 0x0b1f4d, secondary: 0xffffff, seatAccents: [0xffffff, 0x38bdf8], bop: [1.01, 0.995, 0.995],
    drivers: [d(77, "OLSEN", "OLS", "NOR", [91, 89, 89, 91, 90]), d(88, "MIES", "MIE", "GER", [90, 90, 91, 90, 91])],
  },
  hinwil: {
    teamName: "Gradient Racing", chassis: "Acura NSX GT3 Evo22", model: "acura_nsx_gt3", livery: "Pearl White & Electric Blue",
    primary: 0xeef2f7, secondary: 0x007bff, seatAccents: [0x007bff, 0xff7a00], bop: [0.995, 1.01, 0.995],
    drivers: [d(66, "FARNBACHER", "FAR", "GER", [89, 89, 90, 90, 90]), d(67, "LEGGE", "LEG", "GBR", [87, 89, 89, 88, 88])],
  },
  detroit: {
    teamName: "Vasser Sullivan", chassis: "Lexus RC F GT3", model: "lexus_rcf_gt3", livery: "Fluorescent Yellow & Gloss Black",
    primary: 0x0d0e10, secondary: 0xe4ff1a, seatAccents: [0x19b35a, 0xe4ff1a], bop: [1.0, 1.0, 1.0],
    drivers: [d(14, "HAWKSWORTH", "HAW", "GBR", [91, 91, 89, 89, 89]), d(12, "BARNICOAT", "BAR", "GBR", [92, 90, 88, 90, 89])],
  },
};

const F1_SPECS: CarTeamSpec[] = CAR_CATALOG.map((c) => ({ ...c }));
let active: Record<CarModelId, GtTeam> | null = null;

/** True for either sports-car roster (GT3 or Hypercar). */
export const isGtRoster = (): boolean => active !== null;
export const isHyperRoster = (): boolean => active === HYPER_TEAMS;
export const rosterTeam = (id: CarModelId): GtTeam => (active ?? GT_TEAMS)[id];

/** Swaps the catalog between the F1, GT3 and Hypercar line-ups. Rally keeps the F1 names. */
export function setRosterClass(cls: VehicleClass): void {
  const next = cls === "gt" ? GT_TEAMS : cls === "endurance" ? HYPER_TEAMS : null;
  if (next === active) return;
  active = next;
  CAR_CATALOG.forEach((c, i) => {
    if (!next) return Object.assign(c, F1_SPECS[i]);
    const t = next[c.id];
    const [a, b] = t.drivers;
    Object.assign(c, {
      teamName: t.teamName, carCode: t.chassis, aeroTag: t.livery,
      driverName: a.name, carNumber: a.number, driver2Name: b.name, car2Number: b.number,
      primaryHex: t.primary, secondaryHex: t.secondary, accentHex: t.seatAccents[0],
      helmetHex: t.seatAccents[0], tireRingHex: t.secondary,
      aiPace: (a.pace + b.pace) / 200,
      topSpeedMult: t.bop[0], accelMult: t.bop[1], gripMult: t.bop[2],
    });
  });
}

/** Race number as painted on the car: the Valkyries run as 007 and 009. */
export const carNo = (spec: CarTeamSpec, n: number = spec.carNumber): string =>
  isHyperRoster() && spec.id === "emerald" ? String(n).padStart(3, "0") : String(n);

export const gtDriver = (id: CarModelId, seat: 1 | 2): GtDriver => rosterTeam(id).drivers[seat - 1];

export const gtCode = (name: string): string | undefined =>
  active ? Object.values(active).flatMap((t) => t.drivers).find((x) => x.name === name)?.code : undefined;

export const seatPace = (spec: CarTeamSpec, seat: 1 | 2): number =>
  active ? gtDriver(spec.id, seat).pace / 100 : spec.aiPace - (seat === 2 ? 0.008 : 0);

/** Per-car copy so seat 2 carries its own number and driver name for both F1 and GT3. */
export function carSpecForSeat(spec: CarTeamSpec, seat: 1 | 2): CarTeamSpec {
  if (!active) {
    if (seat === 2) {
      return {
        ...spec,
        driverName: spec.driver2Name,
        carNumber: spec.car2Number,
        isSecondSeat: true,
      } as CarTeamSpec;
    }
    return spec;
  }
  const driver = gtDriver(spec.id, seat);
  const accent = rosterTeam(spec.id).seatAccents[seat - 1];
  return {
    ...spec,
    driverName: driver.name,
    carNumber: driver.number,
    accentHex: accent,
    helmetHex: accent,
    aiPace: driver.pace / 100,
  };
}
