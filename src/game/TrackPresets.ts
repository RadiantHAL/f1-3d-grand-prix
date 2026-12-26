import { type EnvironmentPreset } from "../engine3d";
import { COTA, ZANDVOORT, INTERLAGOS, MARINA, MONACO, MONZA, REDBULL, SILVERSTONE, SPA, SUZUKA } from "./circuitData";
import { type CreatorProject, type TimeOfDay, type WeatherPreset } from "./CreatorTypes";

export type TrackId =
  | "monza_park"
  | "yas_twilight"
  | "monte_azur"
  | "sakura_alps"
  | "silver_moor"
  | "inter_hills"
  | "spa_francorchamps"
  | "red_bull_ring"
  | "cota_austin"
  | "zandvoort_dunes"
  | "marina_bay"
  | "custom_creator";

export type SceneryTheme =
  | "parkland"
  | "desert_twilight"
  | "coastal_harbor"
  | "sakura_highlands"
  | "coastal_dunes"
  | "night_city";

export interface TrackSpec {
  id: TrackId;
  name: string;
  country: string;
  tagline: string;
  laps: number;
  halfWidth: number;
  kerbWidth: number;
  barrierDist: number;
  controlPoints: [number, number][];
  drsZones: [number, number][];
  /** Optional real-world elevation keyframes: [progress 0..1, heightM] (pinned to 0 in pit zone 0.90..0.07). */
  elevationProfile?: [number, number][];
  /** [from progress, to progress, degrees]: corners whose outside is raised. */
  banking?: [number, number, number][];
  /** Circuit-specific landmarks and scenery. */
  landmarks?: "cota" | "zandvoort";
  /** Painted asphalt run-off in these colours instead of gravel. */
  runoffColors?: number[];
  /** Grandstands beyond the usual three: [lap fraction, side (+1 = driver's right)]. */
  grandstands?: [number, number][];
  /** Share of the crowd dressed in this colour. */
  crowdColor?: number;
  /** Metres after the start line where the pit exit has rejoined, if later than usual. */
  pitExitM?: number;
  /** Surrounding terrain hill/mountain amplitude in metres. */
  terrainAmplitude?: number;
  groundColor: number;
  asphaltColor: number;
  drsAsphaltColor: number;
  kerbColorA: number;
  kerbColorB: number;
  gantryBannerColor: number;
  scenery: SceneryTheme;
  /** Real-scale circuit: paved street run-off instead of gravel. */
  streetCircuit?: boolean;
  /** Suzuka-style flyover: two parts of the lap cross at different heights. */
  hasOverpass?: boolean;
  environment: EnvironmentPreset;
}

export const TRACK_PRESETS: readonly TrackSpec[] = [
  {
    id: "monza_park",
    name: "Autodromo Nazionale Monza",
    country: "Italy",
    tagline: "Temple of speed: Rettifilo, Lesmos, Ascari & Parabolica",
    laps: 3,
    halfWidth: 15.0,
    kerbWidth: 2.5,
    barrierDist: 25.5,
    controlPoints: MONZA.controlPoints,
    drsZones: MONZA.drsZones,
    elevationProfile: MONZA.elevationProfile,
    terrainAmplitude: 8,
    groundColor: 0x26632e,
    asphaltColor: 0x2d3139,
    drsAsphaltColor: 0x353d49,
    kerbColorA: 0xdc2626,
    kerbColorB: 0xf1f5f9,
    gantryBannerColor: 0xdc2626,
    scenery: "parkland",
    environment: {
      skyColor: 0x8bb6e6,
      fogNear: 280,
      fogFar: 1180,
      hemiSkyColor: 0xdbeafe,
      hemiGroundColor: 0x2d5a27,
      hemiIntensity: 0.85,
      sunColor: 0xfffbeb,
      sunIntensity: 1.85,
      sunPos: [120, 160, 90],
      exposure: 1.08,
    },
  },
  {
    id: "yas_twilight",
    name: "Yas Dunes Circuit",
    country: "Abu Dhabi",
    tagline: "Sunset floodlights, twin straights & hotel arch",
    laps: 3,
    halfWidth: 15.5,
    kerbWidth: 2.6,
    barrierDist: 26.0,
    controlPoints: [
      [5, -20],
      [5, 120],
      [60, 115],
      [90, 65],
      [165, 78],
      [245, 82],
      [225, 35],
      [100, -45],
      [-25, -145],
      [-75, -95],
      [-150, -75],
      [-235, 95],
      [-185, 125],
      [-145, 25],
      [-100, 25],
      [-100, 72],
      [-55, 68],
      [-55, -25],
    ],
    drsZones: [
      [0.34, 0.48],
      [0.56, 0.68],
    ],
    elevationProfile: [
      [0.0, 0], [0.08, 0], [0.22, 4], [0.38, 2], [0.55, 6], [0.72, 3], [0.90, 0], [1.0, 0],
    ],
    terrainAmplitude: 12,
    groundColor: 0xb88b52,
    asphaltColor: 0x282c34,
    drsAsphaltColor: 0x313845,
    kerbColorA: 0x06b6d4,
    kerbColorB: 0xf8fafc,
    gantryBannerColor: 0x0891b2,
    scenery: "desert_twilight",
    environment: {
      skyColor: 0x2a1f3d,
      fogNear: 280,
      fogFar: 1180,
      hemiSkyColor: 0x9333ea,
      hemiGroundColor: 0x78350f,
      hemiIntensity: 0.75,
      sunColor: 0xffb26b,
      sunIntensity: 2.0,
      sunPos: [-160, 75, -110],
      exposure: 1.15,
    },
  },
  {
    id: "monte_azur",
    name: "Circuit de Monaco",
    country: "Monaco",
    tagline: "Sainte Dévote, Casino, the hairpin, the tunnel & the harbour",
    laps: 3,
    halfWidth: 13.8,
    kerbWidth: 2.2,
    barrierDist: 22.5,
    controlPoints: MONACO.controlPoints,
    drsZones: MONACO.drsZones,
    elevationProfile: MONACO.elevationProfile,
    streetCircuit: true,
    terrainAmplitude: 24,
    groundColor: 0x3b4450,
    asphaltColor: 0x262930,
    drsAsphaltColor: 0x2e3540,
    kerbColorA: 0xfacc15,
    kerbColorB: 0xdc2626,
    gantryBannerColor: 0xeab308,
    scenery: "coastal_harbor",
    environment: {
      skyColor: 0x5da9f6,
      fogNear: 270,
      fogFar: 1160,
      hemiSkyColor: 0xe0f2fe,
      hemiGroundColor: 0x334155,
      hemiIntensity: 0.9,
      sunColor: 0xfff7ed,
      sunIntensity: 1.95,
      sunPos: [100, 175, 130],
      exposure: 1.1,
    },
  },
  {
    id: "sakura_alps",
    name: "Suzuka Circuit",
    country: "Japan",
    tagline: "Figure-eight flyover, the Esses, Degners, Spoon & 130R",
    laps: 3,
    halfWidth: 14.8,
    kerbWidth: 2.4,
    barrierDist: 25.0,
    controlPoints: SUZUKA.controlPoints,
    drsZones: SUZUKA.drsZones,
    elevationProfile: SUZUKA.elevationProfile,
    hasOverpass: true,
    terrainAmplitude: 22,
    groundColor: 0x255234,
    asphaltColor: 0x2a2e36,
    drsAsphaltColor: 0x323945,
    kerbColorA: 0x16a34a,
    kerbColorB: 0xf8fafc,
    gantryBannerColor: 0xe11d48,
    scenery: "sakura_highlands",
    environment: {
      skyColor: 0x93c5fd,
      fogNear: 290,
      fogFar: 1260,
      hemiSkyColor: 0xfce7f3,
      hemiGroundColor: 0x1e3a2f,
      hemiIntensity: 0.9,
      sunColor: 0xfffbeb,
      sunIntensity: 1.75,
      sunPos: [140, 145, -100],
      exposure: 1.06,
    },
  },
  {
    id: "silver_moor",
    name: "Silverstone Circuit",
    country: "United Kingdom",
    tagline: "Copse, Maggotts, Becketts, Hangar Straight & Stowe",
    laps: 3,
    halfWidth: 16.0,
    kerbWidth: 2.5,
    barrierDist: 26.5,
    controlPoints: SILVERSTONE.controlPoints,
    drsZones: SILVERSTONE.drsZones,
    elevationProfile: SILVERSTONE.elevationProfile,
    terrainAmplitude: 8,
    groundColor: 0x2a5c34,
    asphaltColor: 0x2b3038,
    drsAsphaltColor: 0x333a46,
    kerbColorA: 0xe11d48,
    kerbColorB: 0xf8fafc,
    gantryBannerColor: 0x1d4ed8,
    scenery: "parkland",
    environment: {
      skyColor: 0x94a3b8,
      fogNear: 280,
      fogFar: 1180,
      hemiSkyColor: 0xe2e8f0,
      hemiGroundColor: 0x1e3a2f,
      hemiIntensity: 0.95,
      sunColor: 0xf8fafc,
      sunIntensity: 1.65,
      sunPos: [100, 150, 80],
      exposure: 1.05,
    },
  },
  {
    id: "inter_hills",
    name: "Autódromo de Interlagos",
    country: "Brazil",
    tagline: "Senna S, plunging infield & the climb to the flag",
    laps: 3,
    halfWidth: 15.0,
    kerbWidth: 2.4,
    barrierDist: 23.0,
    controlPoints: INTERLAGOS.controlPoints,
    drsZones: INTERLAGOS.drsZones,
    elevationProfile: INTERLAGOS.elevationProfile,
    terrainAmplitude: 22,
    groundColor: 0x2f6832,
    asphaltColor: 0x2c3037,
    drsAsphaltColor: 0x353b47,
    kerbColorA: 0x16a34a,
    kerbColorB: 0xfacc15,
    gantryBannerColor: 0x15803d,
    scenery: "parkland",
    environment: {
      skyColor: 0x60a5fa,
      fogNear: 280,
      fogFar: 1180,
      hemiSkyColor: 0xdbeafe,
      hemiGroundColor: 0x2d5a27,
      hemiIntensity: 0.9,
      sunColor: 0xfef3c7,
      sunIntensity: 1.9,
      sunPos: [130, 165, -80],
      exposure: 1.08,
    },
  },
  {
    id: "spa_francorchamps",
    name: "Circuit de Spa-Francorchamps",
    country: "Belgium",
    tagline: "Eau Rouge / Raidillon climb, Kemmel Straight & Ardennes forest",
    laps: 3,
    halfWidth: 14.5,
    kerbWidth: 2.5,
    barrierDist: 25.5,
    controlPoints: SPA.controlPoints,
    drsZones: SPA.drsZones,
    elevationProfile: SPA.elevationProfile,
    terrainAmplitude: 34,
    groundColor: 0x1f5129,
    asphaltColor: 0x2b3038,
    drsAsphaltColor: 0x333b46,
    kerbColorA: 0xe11d48,
    kerbColorB: 0xfacc15,
    gantryBannerColor: 0xe11d48,
    scenery: "parkland",
    environment: {
      skyColor: 0x7ea6cf,
      fogNear: 290,
      fogFar: 1240,
      hemiSkyColor: 0xdbeafe,
      hemiGroundColor: 0x1f4525,
      hemiIntensity: 0.85,
      sunColor: 0xfffbeb,
      sunIntensity: 1.75,
      sunPos: [140, 175, 80],
      exposure: 1.0,
    },
  },
  {
    id: "red_bull_ring",
    name: "Red Bull Ring",
    country: "Austria",
    tagline: "Steep Styrian alpine climb, 3 DRS zones & high-speed sweepers",
    laps: 3,
    halfWidth: 15.0,
    kerbWidth: 2.6,
    barrierDist: 23.8,
    controlPoints: REDBULL.controlPoints,
    drsZones: REDBULL.drsZones,
    elevationProfile: REDBULL.elevationProfile,
    terrainAmplitude: 42,
    groundColor: 0x2b6b33,
    asphaltColor: 0x2c3038,
    drsAsphaltColor: 0x353c48,
    kerbColorA: 0xdc2626,
    kerbColorB: 0xf8fafc,
    gantryBannerColor: 0x0f172a,
    scenery: "parkland",
    environment: {
      skyColor: 0x7ab4f5,
      fogNear: 290,
      fogFar: 1260,
      hemiSkyColor: 0xe0f2fe,
      hemiGroundColor: 0x29592f,
      hemiIntensity: 0.9,
      sunColor: 0xfff8dc,
      sunIntensity: 1.85,
      sunPos: [120, 190, -110],
      exposure: 1.0,
    },
  },
  {
    id: "cota_austin",
    name: "Circuit of the Americas",
    country: "USA",
    tagline: "Iconic steep uphill Turn 1, flowing Esses & Texas Hill Country",
    laps: 3,
    halfWidth: 15.2,
    kerbWidth: 2.5,
    barrierDist: 22.8,
    controlPoints: COTA.controlPoints,
    drsZones: COTA.drsZones,
    elevationProfile: COTA.elevationProfile,
    terrainAmplitude: 24,
    groundColor: 0x4f6d34,
    asphaltColor: 0x2c3037,
    drsAsphaltColor: 0x343b46,
    kerbColorA: 0xdc2626,
    kerbColorB: 0xf8fafc,
    landmarks: "cota",
    runoffColors: [0xb91c1c, 0xe5e7eb, 0x1d4ed8],
    // main grandstand facing the pits, then Turn 1, the back straight and the stadium
    grandstands: [[0.985, 1], [0.008, 1], [0.031, 1], [0.054, 1], [0.6, 1], [0.76, 1], [0.8, -1]],
    gantryBannerColor: 0x1d4ed8,
    scenery: "parkland",
    environment: {
      skyColor: 0x82b2e8,
      fogNear: 280,
      fogFar: 1220,
      hemiSkyColor: 0xfef3c7,
      hemiGroundColor: 0x4a5d2d,
      hemiIntensity: 0.88,
      sunColor: 0xfff5d6,
      sunIntensity: 1.9,
      sunPos: [160, 165, 100],
      exposure: 1.0,
    },
  },
  {
    id: "zandvoort_dunes",
    name: "Circuit Zandvoort",
    country: "Netherlands",
    tagline: "Flowing coastal dunes, Hugenholtz bowl & banked final turn",
    laps: 3,
    halfWidth: 14.0,
    kerbWidth: 2.4,
    barrierDist: 24.5,
    controlPoints: ZANDVOORT.controlPoints,
    drsZones: ZANDVOORT.drsZones,
    elevationProfile: ZANDVOORT.elevationProfile,
    banking: ZANDVOORT.banking,
    // the pit exit runs round the outside of Tarzan and rejoins after the corner
    pitExitM: 575,
    terrainAmplitude: 22,
    groundColor: 0xb8a672,
    asphaltColor: 0x2a2f37,
    drsAsphaltColor: 0x333a46,
    kerbColorA: 0xff6b00,
    kerbColorB: 0xf8fafc,
    gantryBannerColor: 0xff6b00,
    scenery: "coastal_dunes",
    landmarks: "zandvoort",
    crowdColor: 0xff6b00,
    // main straight, Tarzanbocht and the Hans Ernst arena
    grandstands: [[0.985, 1], [0.042, 1], [0.115, 1], [0.74, 1], [0.77, -1], [0.8, 1]],
    environment: {
      skyColor: 0x8bb0d6,
      fogNear: 280,
      fogFar: 1200,
      hemiSkyColor: 0xe2e8f0,
      hemiGroundColor: 0x6b6f47,
      hemiIntensity: 0.86,
      sunColor: 0xfff8e7,
      sunIntensity: 1.75,
      sunPos: [100, 155, 130],
      exposure: 1.0,
    },
  },
  {
    id: "marina_bay",
    name: "Marina Bay Street Circuit",
    country: "Singapore",
    tagline: "Floodlit night race between the walls, under the skyline",
    laps: 3,
    halfWidth: 13.8,
    kerbWidth: 2.2,
    barrierDist: 22.5,
    controlPoints: MARINA.controlPoints,
    drsZones: MARINA.drsZones,
    elevationProfile: MARINA.elevationProfile,
    streetCircuit: true,
    terrainAmplitude: 2,
    groundColor: 0x1f2a37,
    asphaltColor: 0x2a2e37,
    drsAsphaltColor: 0x333947,
    kerbColorA: 0xdc2626,
    kerbColorB: 0xf8fafc,
    gantryBannerColor: 0x0ea5e9,
    scenery: "night_city",
    environment: {
      skyColor: 0x0b1026,
      fogNear: 320,
      fogFar: 1300,
      hemiSkyColor: 0x93a4d6,
      hemiGroundColor: 0x334155,
      hemiIntensity: 1.05,
      sunColor: 0xdbeafe,
      sunIntensity: 1.5,
      sunPos: [60, 190, 40],
      exposure: 1.18,
    },
  },
];

export function getTrackPreset(id: TrackId): TrackSpec {
  return TRACK_PRESETS.find((t) => t.id === id) ?? TRACK_PRESETS[0];
}

export function environmentForCreator(
  timeOfDay: TimeOfDay,
  weather: WeatherPreset
): EnvironmentPreset {
  const isRain = weather === "light_rain" || weather === "heavy_rain";
  const isCloudy = weather === "cloudy" || isRain;

  if (timeOfDay === "night") {
    return {
      skyColor: 0x0f172a,
      fogNear: 80,
      fogFar: 300,
      hemiSkyColor: 0x334155,
      hemiGroundColor: 0x1e293b,
      hemiIntensity: 0.75,
      sunColor: 0xe2e8f0,
      sunIntensity: 1.4,
      sunPos: [90, 140, 60],
      exposure: 1.2,
    };
  }
  if (timeOfDay === "sunset" || timeOfDay === "dawn") {
    return {
      skyColor: timeOfDay === "sunset" ? 0x3b234a : 0x64748b,
      fogNear: 95,
      fogFar: 340,
      hemiSkyColor: 0xfdba74,
      hemiGroundColor: 0x451a03,
      hemiIntensity: 0.8,
      sunColor: 0xffedd5,
      sunIntensity: isCloudy ? 1.3 : 1.9,
      sunPos: [-150, 75, -100],
      exposure: 1.12,
    };
  }
  return {
    skyColor: isCloudy ? 0x64748b : 0x8bb6e6,
    fogNear: isRain ? 190 : 280,
    fogFar: isRain ? 720 : 1180,
    hemiSkyColor: isCloudy ? 0xcbd5e1 : 0xdbeafe,
    hemiGroundColor: 0x2d5a27,
    hemiIntensity: 0.88,
    sunColor: 0xfffbeb,
    sunIntensity: isRain ? 1.2 : isCloudy ? 1.45 : 1.85,
    sunPos: [120, 160, 90],
    exposure: 1.08,
  };
}

export function buildCreatorTrackSpec(project: CreatorProject): TrackSpec {
  const base = getTrackPreset(project.race.builtinTrackId);
  const useCustom = project.race.useCustomTrack && project.track.controlPoints.length >= 4;
  return {
    ...base,
    id: useCustom ? "custom_creator" : base.id,
    name: useCustom ? project.track.name : base.name,
    country: useCustom ? project.track.country : base.country,
    laps: project.race.laps,
    halfWidth: useCustom ? project.track.halfWidth : base.halfWidth,
    barrierDist: useCustom ? project.track.halfWidth + 10.5 : base.barrierDist,
    controlPoints: useCustom ? project.track.controlPoints : base.controlPoints,
    drsZones: project.track.drsEnabled ? base.drsZones : [],
    // Flyover and street run-off belong to the built-in layout, not a user-drawn one.
    ...(useCustom ? { streetCircuit: false, hasOverpass: false } : {}),
    environment: environmentForCreator(project.weather.timeOfDay, project.weather.preset),
  };
}
