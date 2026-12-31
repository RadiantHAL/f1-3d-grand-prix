import { type EnvironmentPreset } from "../engine3d";
import { REAL_TRACK_SPLINES } from "./realTrackSplines";
import { COTA, ZANDVOORT, INTERLAGOS, MARINA, MONACO, MONZA, REDBULL, SILVERSTONE, SPA, SUZUKA } from "./circuitData";
import { type CreatorProject, type TimeOfDay, type WeatherPreset } from "./CreatorTypes";

import { type VehicleClass } from "./CarCatalog";
import { getNascarTrackById } from "./NascarTrackCatalog";

export type DisciplineGroup =
  | "F1"
  | "GT"
  | "RALLY"
  | "ENDURANCE"
  | "NASCAR"
  | "OPEN_WHEEL"
  | "TOURING";

export type TrackSurfaceType = "asphalt" | "gravel" | "tarmac" | "snow" | "dirt";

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
  | "imola_enzo"
  | "ouninpohja_finland"
  | "col_de_turini"
  | "varmland_snow"
  | "le_mans_sarthe"
  | "daytona_road"
  | "bathurst_panorama"
  | "daytona_oval"
  | "bristol_short"
  | "charlotte_oval"
  | "eldora_dirt"
  // 2026 F1 full calendar additions
  | "bahrain_sakhir"
  | "jeddah_corniche"
  | "lusail_qatar"
  | "shanghai_intl"
  | "baku_city"
  | "barcelona_catalunya"
  | "madring_madrid"
  | "hungaroring"
  | "albert_park"
  | "montreal_gilles"
  | "miami_autodrome"
  | "mexico_rodriguez"
  | "las_vegas_strip"
  // 2026 GT iconic additions
  | "nurburgring_gp"
  | "laguna_seca"
  | "brands_hatch"
  | "donington_park"
  | "misano_adriatico"
  | "kyalami_gp"
  | "hockenheimring"
  // 2026 Endurance (WEC / IMSA) additions
  | "fuji_speedway"
  | "sebring_intl"
  | "road_atlanta"
  | "nordschleife"
  | "watkins_glen_gp"
  | "road_america_gp"
  | "portimao_algarve"
  | "paul_ricard"
  // 2026 Rally WRC additions (Tarmac + Gravel)
  | "baumholder_germany"
  | "islas_canarias"
  | "aichi_japan"
  | "fafe_portugal"
  | "safari_kenya"
  | "acropolis_greece"
  | "sardinia_italy"
  | "el_condor_argentina"
  | "biobio_chile"
  | "saudi_desert"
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
  /** Discipline compatibility tags used for automatic Vehicle -> Track filtering. */
  disciplines: DisciplineGroup[];
  /** Calendar era: active 2026 real-life schedule vs. LEGACY / BONUS archive. */
  calendarEra?: "2026" | "LEGACY";
  /** Primary surface type for grip metadata and high-contrast card thumbnails. */
  surfaceType?: TrackSurfaceType;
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
    disciplines: ["F1", "GT", "ENDURANCE", "OPEN_WHEEL", "TOURING"],
    surfaceType: "asphalt",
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
    name: "Yas Marina Circuit",
    country: "Abu Dhabi, UAE",
    tagline: "Turn 5 hairpin, twin straights, banked Turn 9 & illuminated hotel arch",
    laps: 3,
    halfWidth: 15.5,
    kerbWidth: 2.6,
    barrierDist: 26.0,
    controlPoints: REAL_TRACK_SPLINES.yas_twilight,
    drsZones: [
      [0.34, 0.48],
      [0.56, 0.68],
    ],
    elevationProfile: [
      [0.0, 0], [0.08, 0], [0.22, 4], [0.38, 2], [0.55, 6], [0.72, 3], [0.90, 0], [1.0, 0],
    ],
    terrainAmplitude: 12,
    disciplines: ["F1", "OPEN_WHEEL", "GT"],
    surfaceType: "asphalt",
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
    disciplines: ["F1", "OPEN_WHEEL"],
    surfaceType: "asphalt",
    groundColor: 0x3b4450,
    asphaltColor: 0x262930,
    drsAsphaltColor: 0x2e3540,
    kerbColorA: 0xdc2626,
    kerbColorB: 0xf8fafc,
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
    disciplines: ["F1", "GT", "OPEN_WHEEL", "TOURING"],
    surfaceType: "asphalt",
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
    disciplines: ["F1", "GT", "ENDURANCE", "OPEN_WHEEL", "TOURING"],
    surfaceType: "asphalt",
    groundColor: 0x2a5c34,
    asphaltColor: 0x2b3038,
    drsAsphaltColor: 0x333a46,
    kerbColorA: 0x18181b,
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
    disciplines: ["F1", "GT", "ENDURANCE", "OPEN_WHEEL"],
    surfaceType: "asphalt",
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
    disciplines: ["F1", "GT", "ENDURANCE", "OPEN_WHEEL", "TOURING"],
    surfaceType: "asphalt",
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
    disciplines: ["F1", "GT", "OPEN_WHEEL", "TOURING"],
    surfaceType: "asphalt",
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
    disciplines: ["F1", "GT", "ENDURANCE", "OPEN_WHEEL", "NASCAR", "TOURING"],
    surfaceType: "asphalt",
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
    disciplines: ["F1", "GT", "OPEN_WHEEL", "TOURING"],
    surfaceType: "asphalt",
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
    disciplines: ["F1", "OPEN_WHEEL"],
    surfaceType: "asphalt",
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
  // --- Multi-Discipline GT, Rally, Endurance & NASCAR Tracks ---
  {
    id: "imola_enzo",
    name: "Autodromo Enzo e Dino Ferrari (Imola)",
    country: "Italy",
    tagline: "Tamburello, Acque Minerali, Variante Alta & Rivazza",
    laps: 3,
    halfWidth: 14.5,
    kerbWidth: 2.4,
    barrierDist: 23.5,
    controlPoints: REAL_TRACK_SPLINES.imola_enzo,
    drsZones: [[0.90, 0.10]],
    elevationProfile: [[0, 0], [0.15, 2], [0.35, 12], [0.55, 18], [0.75, 6], [0.90, 0], [1, 0]],
    terrainAmplitude: 18,
    disciplines: ["F1", "GT", "ENDURANCE", "OPEN_WHEEL", "TOURING"],
    calendarEra: "LEGACY",
    surfaceType: "asphalt",
    groundColor: 0x2c6334,
    asphaltColor: 0x2b3038,
    drsAsphaltColor: 0x343c48,
    kerbColorA: 0xdc2626,
    kerbColorB: 0x16a34a,
    gantryBannerColor: 0x16a34a,
    scenery: "parkland",
    environment: {
      skyColor: 0x7fb4eb, fogNear: 280, fogFar: 1180, hemiSkyColor: 0xdbeafe,
      hemiGroundColor: 0x2d5a27, hemiIntensity: 0.88, sunColor: 0xfffbeb,
      sunIntensity: 1.85, sunPos: [120, 165, 90], exposure: 1.05,
    },
  },
  {
    id: "bathurst_panorama",
    name: "Mount Panorama Circuit (Bathurst)",
    country: "Australia",
    tagline: "Mountain Straight, The Cutting, Dipper & Conrod Straight",
    laps: 3,
    halfWidth: 14.0,
    kerbWidth: 2.2,
    barrierDist: 22.0,
    controlPoints: REAL_TRACK_SPLINES.bathurst_panorama,
    drsZones: [[0.58, 0.78]],
    elevationProfile: [[0, 0], [0.12, 4], [0.28, 34], [0.46, 48], [0.62, 18], [0.85, 0], [1, 0]],
    terrainAmplitude: 38,
    disciplines: ["GT", "TOURING"],
    surfaceType: "asphalt",
    groundColor: 0x5c6838,
    asphaltColor: 0x2b2f36,
    drsAsphaltColor: 0x353b44,
    kerbColorA: 0xdc2626,
    kerbColorB: 0xf8fafc,
    gantryBannerColor: 0x0f172a,
    scenery: "parkland",
    environment: {
      skyColor: 0x7cb7f2, fogNear: 280, fogFar: 1200, hemiSkyColor: 0xe0f2fe,
      hemiGroundColor: 0x4d542d, hemiIntensity: 0.9, sunColor: 0xfff7ed,
      sunIntensity: 1.9, sunPos: [140, 160, 80], exposure: 1.06,
    },
  },
  {
    id: "le_mans_sarthe",
    name: "Circuit de la Sarthe (Le Mans)",
    country: "France",
    tagline: "Mulsanne Straight, Porsche Curves & night endurance racing",
    laps: 3,
    halfWidth: 15.5,
    kerbWidth: 2.5,
    barrierDist: 25.5,
    controlPoints: REAL_TRACK_SPLINES.le_mans_sarthe,
    drsZones: [[0.22, 0.44], [0.90, 0.08]],
    elevationProfile: [[0, 0], [0.15, 3], [0.38, 10], [0.65, 6], [0.88, 0], [1, 0]],
    terrainAmplitude: 12,
    disciplines: ["ENDURANCE", "GT"],
    surfaceType: "asphalt",
    groundColor: 0x224a2b,
    asphaltColor: 0x262b33,
    drsAsphaltColor: 0x303744,
    kerbColorA: 0x1d4ed8,
    kerbColorB: 0xfacc15,
    gantryBannerColor: 0x1d4ed8,
    scenery: "night_city",
    environment: {
      skyColor: 0x162238, fogNear: 290, fogFar: 1280, hemiSkyColor: 0x94a3b8,
      hemiGroundColor: 0x1e293b, hemiIntensity: 0.98, sunColor: 0xfde68a,
      sunIntensity: 1.55, sunPos: [90, 145, 70], exposure: 1.15,
    },
  },
  {
    id: "daytona_road",
    name: "Daytona International Road Course",
    country: "USA",
    tagline: "Banked tri-oval walls linked with a technical infield road course",
    laps: 3,
    halfWidth: 15.5,
    kerbWidth: 2.5,
    barrierDist: 25.5,
    controlPoints: REAL_TRACK_SPLINES.daytona_road,
    drsZones: [[0.84, 0.08]],
    banking: [[0.78, 0.95, 11]],
    terrainAmplitude: 6,
    disciplines: ["ENDURANCE", "GT", "NASCAR"],
    surfaceType: "asphalt",
    groundColor: 0x2d5e31,
    asphaltColor: 0x2a2e36,
    drsAsphaltColor: 0x333945,
    kerbColorA: 0xf97316,
    kerbColorB: 0xf8fafc,
    gantryBannerColor: 0xf97316,
    scenery: "parkland",
    environment: {
      skyColor: 0x6ba7e8, fogNear: 280, fogFar: 1200, hemiSkyColor: 0xe0f2fe,
      hemiGroundColor: 0x2e5c31, hemiIntensity: 0.92, sunColor: 0xfff8dc,
      sunIntensity: 1.9, sunPos: [140, 175, 90], exposure: 1.06,
    },
  },
  {
    id: "ouninpohja_finland",
    name: "Ouninpohja Gravel Stage",
    country: "Finland",
    tagline: "Fast forest gravel crests, sweeping jumps & loose traction",
    laps: 3,
    halfWidth: 12.5,
    kerbWidth: 1.8,
    barrierDist: 21.0,
    controlPoints: REAL_TRACK_SPLINES.ouninpohja_finland,
    drsZones: [],
    elevationProfile: [[0, 0], [0.16, 14], [0.32, 4], [0.50, 22], [0.68, 6], [0.85, 0], [1, 0]],
    terrainAmplitude: 28,
    disciplines: ["RALLY"],
    surfaceType: "gravel",
    groundColor: 0x3b4d2b,
    asphaltColor: 0x8b6b43,
    drsAsphaltColor: 0x9c784c,
    kerbColorA: 0xd97706,
    kerbColorB: 0xfef3c7,
    gantryBannerColor: 0x0284c7,
    scenery: "parkland",
    environment: {
      skyColor: 0x8ab8e6, fogNear: 260, fogFar: 1120, hemiSkyColor: 0xe0f2fe,
      hemiGroundColor: 0x4b3f2a, hemiIntensity: 0.88, sunColor: 0xfffbeb,
      sunIntensity: 1.8, sunPos: [110, 150, 90], exposure: 1.05,
    },
  },
  {
    id: "col_de_turini",
    name: "Col de Turini Tarmac Stage",
    country: "France",
    tagline: "Tight alpine tarmac hairpins & high mountain passes",
    laps: 3,
    halfWidth: 12.0,
    kerbWidth: 1.8,
    barrierDist: 20.5,
    controlPoints: REAL_TRACK_SPLINES.col_de_turini,
    drsZones: [],
    elevationProfile: [[0, 0], [0.22, 20], [0.46, 36], [0.72, 14], [0.88, 0], [1, 0]],
    terrainAmplitude: 42,
    disciplines: ["RALLY"],
    surfaceType: "tarmac",
    groundColor: 0x3a4752,
    asphaltColor: 0x262a31,
    drsAsphaltColor: 0x313640,
    kerbColorA: 0xdc2626,
    kerbColorB: 0xf8fafc,
    gantryBannerColor: 0xdc2626,
    scenery: "sakura_highlands",
    environment: {
      skyColor: 0x7ea5cf, fogNear: 240, fogFar: 1080, hemiSkyColor: 0xdbeafe,
      hemiGroundColor: 0x334155, hemiIntensity: 0.86, sunColor: 0xfff7ed,
      sunIntensity: 1.75, sunPos: [120, 165, -70], exposure: 1.05,
    },
  },
  {
    id: "varmland_snow",
    name: "Värmland / Umeå Snow Stage",
    country: "Sweden",
    tagline: "Packed snow & ice banks through Nordic winter pines",
    laps: 3,
    halfWidth: 12.5,
    kerbWidth: 1.8,
    barrierDist: 21.0,
    controlPoints: REAL_TRACK_SPLINES.varmland_snow,
    drsZones: [],
    elevationProfile: [[0, 0], [0.18, 9], [0.42, 16], [0.68, 7], [0.88, 0], [1, 0]],
    terrainAmplitude: 24,
    disciplines: ["RALLY"],
    surfaceType: "snow",
    groundColor: 0xdbeafe,
    asphaltColor: 0x64748b,
    drsAsphaltColor: 0x475569,
    kerbColorA: 0x0284c7,
    kerbColorB: 0xf8fafc,
    gantryBannerColor: 0x0284c7,
    scenery: "parkland",
    environment: {
      skyColor: 0xcbd5e1, fogNear: 230, fogFar: 1050, hemiSkyColor: 0xf8fafc,
      hemiGroundColor: 0x94a3b8, hemiIntensity: 0.95, sunColor: 0xe0f2fe,
      sunIntensity: 1.65, sunPos: [100, 120, 90], exposure: 1.02,
    },
  },
  {
    id: "daytona_oval",
    name: "Daytona Superspeedway",
    country: "USA",
    tagline: "2.5-mile high-banked tri-oval built for pack drafting",
    laps: 3,
    halfWidth: 18.0,
    kerbWidth: 2.0,
    barrierDist: 27.5,
    controlPoints: REAL_TRACK_SPLINES.daytona_oval,
    drsZones: [[0.85, 0.15], [0.35, 0.65]],
    banking: [[0.14, 0.36, 14], [0.64, 0.86, 14]],
    terrainAmplitude: 2,
    disciplines: ["NASCAR", "OPEN_WHEEL"],
    surfaceType: "asphalt",
    groundColor: 0x2d6132,
    asphaltColor: 0x282c34,
    drsAsphaltColor: 0x333944,
    kerbColorA: 0xfacc15,
    kerbColorB: 0xf8fafc,
    gantryBannerColor: 0xe11d48,
    scenery: "parkland",
    environment: {
      skyColor: 0x70adf0, fogNear: 300, fogFar: 1300, hemiSkyColor: 0xe0f2fe,
      hemiGroundColor: 0x2e5c31, hemiIntensity: 0.92, sunColor: 0xfff8dc,
      sunIntensity: 1.9, sunPos: [140, 175, 90], exposure: 1.06,
    },
  },
  {
    id: "bristol_short",
    name: "Bristol Motor Speedway",
    country: "USA",
    tagline: "High-banked half-mile concrete bullring coliseum",
    laps: 3,
    halfWidth: 16.0,
    kerbWidth: 1.8,
    barrierDist: 24.5,
    controlPoints: REAL_TRACK_SPLINES.bristol_short,
    drsZones: [],
    banking: [[0.14, 0.36, 13], [0.64, 0.86, 13]],
    terrainAmplitude: 8,
    disciplines: ["NASCAR"],
    surfaceType: "asphalt",
    groundColor: 0x2c5632,
    asphaltColor: 0x4b5563,
    drsAsphaltColor: 0x566070,
    kerbColorA: 0xef4444,
    kerbColorB: 0xf8fafc,
    gantryBannerColor: 0xdc2626,
    scenery: "night_city",
    environment: {
      skyColor: 0x162138, fogNear: 260, fogFar: 1120, hemiSkyColor: 0x94a3b8,
      hemiGroundColor: 0x334155, hemiIntensity: 1.02, sunColor: 0xf8fafc,
      sunIntensity: 1.6, sunPos: [70, 160, 50], exposure: 1.15,
    },
  },
  {
    id: "charlotte_oval",
    name: "Charlotte Motor Speedway",
    country: "USA",
    tagline: "Classic 1.5-mile quad-oval under the lights",
    laps: 3,
    halfWidth: 17.5,
    kerbWidth: 2.0,
    barrierDist: 26.5,
    controlPoints: REAL_TRACK_SPLINES.charlotte_oval,
    drsZones: [[0.86, 0.14]],
    banking: [[0.16, 0.36, 12], [0.64, 0.84, 12]],
    terrainAmplitude: 4,
    disciplines: ["NASCAR", "OPEN_WHEEL"],
    surfaceType: "asphalt",
    groundColor: 0x2c5e34,
    asphaltColor: 0x292d35,
    drsAsphaltColor: 0x353b46,
    kerbColorA: 0x0284c7,
    kerbColorB: 0xf8fafc,
    gantryBannerColor: 0x0284c7,
    scenery: "night_city",
    environment: {
      skyColor: 0x121c33, fogNear: 280, fogFar: 1200, hemiSkyColor: 0x94a3b8,
      hemiGroundColor: 0x1e293b, hemiIntensity: 1.0, sunColor: 0xfef3c7,
      sunIntensity: 1.6, sunPos: [80, 165, 55], exposure: 1.15,
    },
  },
  {
    id: "eldora_dirt",
    name: "Eldora Dirt Speedway",
    country: "USA",
    tagline: "Half-mile clay oval built for sideways dirt racing",
    laps: 3,
    halfWidth: 16.5,
    kerbWidth: 1.8,
    barrierDist: 25.0,
    controlPoints: REAL_TRACK_SPLINES.eldora_dirt,
    drsZones: [],
    banking: [[0.14, 0.36, 20], [0.64, 0.86, 20]],
    terrainAmplitude: 6,
    disciplines: ["NASCAR", "RALLY"],
    surfaceType: "dirt",
    groundColor: 0x4b3b28,
    asphaltColor: 0x8b5a2b,
    drsAsphaltColor: 0x9b6633,
    kerbColorA: 0xf59e0b,
    kerbColorB: 0x451a03,
    gantryBannerColor: 0xf59e0b,
    scenery: "parkland",
    environment: {
      skyColor: 0x3b2a47, fogNear: 250, fogFar: 1080, hemiSkyColor: 0xfdba74,
      hemiGroundColor: 0x451a03, hemiIntensity: 0.84, sunColor: 0xfed7aa,
      sunIntensity: 1.85, sunPos: [-130, 80, -90], exposure: 1.12,
    },
  },
  // --- Full 2026 F1 Real-Life Calendar Additions (13 new -> 24 total F1 tracks) ---
  {
    id: "bahrain_sakhir",
    name: "Bahrain International Circuit",
    country: "Sakhir, Bahrain",
    tagline: "Floodlit desert Grand Prix • Heavy braking hairpins & twin DRS straights",
    laps: 3, halfWidth: 15.5, kerbWidth: 2.5, barrierDist: 26.0,
    controlPoints: REAL_TRACK_SPLINES.bahrain_sakhir,
    drsZones: [[0.92, 0.08], [0.22, 0.34], [0.64, 0.76]],
    elevationProfile: [[0, 0], [0.20, 4], [0.45, 9], [0.72, 3], [0.90, 0], [1, 0]],
    terrainAmplitude: 8, disciplines: ["F1", "ENDURANCE", "GT", "OPEN_WHEEL"], calendarEra: "2026", surfaceType: "asphalt",
    groundColor: 0xc2a26f, asphaltColor: 0x262930, drsAsphaltColor: 0x2f3540, kerbColorA: 0xdc2626, kerbColorB: 0xf8fafc,
    gantryBannerColor: 0xdc2626, scenery: "desert_twilight",
    environment: { skyColor: 0x0f172a, fogNear: 230, fogFar: 1050, hemiSkyColor: 0x94a3b8, hemiGroundColor: 0x5c4728, hemiIntensity: 0.78, sunColor: 0xfff3d4, sunIntensity: 1.55, sunPos: [110, 160, 90], exposure: 1.04 },
  },
  {
    id: "jeddah_corniche",
    name: "Jeddah Corniche Circuit",
    country: "Saudi Arabia",
    tagline: "Fastest street circuit • Floodlit Red Sea sweepers & concrete walls",
    laps: 3, halfWidth: 13.5, kerbWidth: 2.2, barrierDist: 20.5, streetCircuit: true,
    controlPoints: REAL_TRACK_SPLINES.jeddah_corniche,
    drsZones: [[0.92, 0.08], [0.46, 0.58], [0.72, 0.84]],
    terrainAmplitude: 4, disciplines: ["F1", "OPEN_WHEEL"], calendarEra: "2026", surfaceType: "asphalt",
    groundColor: 0x1e293b, asphaltColor: 0x232730, drsAsphaltColor: 0x2c3340, kerbColorA: 0x10b981, kerbColorB: 0xf8fafc,
    gantryBannerColor: 0x10b981, scenery: "night_city",
    environment: { skyColor: 0x091326, fogNear: 210, fogFar: 980, hemiSkyColor: 0x64748b, hemiGroundColor: 0x1e293b, hemiIntensity: 0.76, sunColor: 0xe0f2fe, sunIntensity: 1.45, sunPos: [80, 165, 100], exposure: 1.06 },
  },
  {
    id: "lusail_qatar",
    name: "Lusail International Circuit",
    country: "Qatar",
    tagline: "High-speed flowing desert floodlight track • Triple-apex right-hander",
    laps: 3, halfWidth: 15.0, kerbWidth: 2.4, barrierDist: 25.0,
    controlPoints: REAL_TRACK_SPLINES.lusail_qatar,
    drsZones: [[0.90, 0.12]],
    terrainAmplitude: 5, disciplines: ["F1", "ENDURANCE", "GT"], calendarEra: "2026", surfaceType: "asphalt",
    groundColor: 0xa68960, asphaltColor: 0x242830, drsAsphaltColor: 0x2e3440, kerbColorA: 0x9f1239, kerbColorB: 0xf8fafc,
    gantryBannerColor: 0x9f1239, scenery: "desert_twilight",
    environment: { skyColor: 0x0f172a, fogNear: 230, fogFar: 1050, hemiSkyColor: 0x94a3b8, hemiGroundColor: 0x4b3b28, hemiIntensity: 0.76, sunColor: 0xfef3c7, sunIntensity: 1.5, sunPos: [95, 170, 95], exposure: 1.05 },
  },
  {
    id: "shanghai_intl",
    name: "Shanghai International Circuit",
    country: "China",
    tagline: "Snail-shell Turn 1 & massive 1.2 km back straight",
    laps: 3, halfWidth: 16.0, kerbWidth: 2.5, barrierDist: 26.0,
    controlPoints: REAL_TRACK_SPLINES.shanghai_intl,
    drsZones: [[0.92, 0.08], [0.58, 0.76]],
    elevationProfile: [[0, 0], [0.22, 6], [0.52, 10], [0.78, 3], [0.90, 0], [1, 0]],
    terrainAmplitude: 10, disciplines: ["F1", "GT"], calendarEra: "2026", surfaceType: "asphalt",
    groundColor: 0x3b6640, asphaltColor: 0x2a2f38, drsAsphaltColor: 0x333a45, kerbColorA: 0xe11d48, kerbColorB: 0xf8fafc,
    gantryBannerColor: 0xe11d48, scenery: "parkland",
    environment: { skyColor: 0x8ea4b8, fogNear: 260, fogFar: 1120, hemiSkyColor: 0xdbeafe, hemiGroundColor: 0x2e4c32, hemiIntensity: 0.88, sunColor: 0xf8fafc, sunIntensity: 1.55, sunPos: [130, 155, 80], exposure: 1.02 },
  },
  {
    id: "baku_city",
    name: "Baku City Circuit",
    country: "Azerbaijan",
    tagline: "Old Town castle narrow squeeze & 2.2 km Caspian flat-out straight",
    laps: 3, halfWidth: 13.0, kerbWidth: 2.0, barrierDist: 20.0, streetCircuit: true,
    controlPoints: REAL_TRACK_SPLINES.baku_city,
    drsZones: [[0.88, 0.12], [0.24, 0.36]],
    elevationProfile: [[0, 0], [0.35, 12], [0.55, 16], [0.75, 4], [0.90, 0], [1, 0]],
    terrainAmplitude: 12, disciplines: ["F1", "OPEN_WHEEL"], calendarEra: "2026", surfaceType: "asphalt",
    groundColor: 0x5f6b7a, asphaltColor: 0x252932, drsAsphaltColor: 0x2e3440, kerbColorA: 0x0ea5e9, kerbColorB: 0xf8fafc,
    gantryBannerColor: 0x0ea5e9, scenery: "coastal_harbor",
    environment: { skyColor: 0x7cb0e0, fogNear: 260, fogFar: 1120, hemiSkyColor: 0xe0f2fe, hemiGroundColor: 0x334155, hemiIntensity: 0.86, sunColor: 0xfffbeb, sunIntensity: 1.8, sunPos: [145, 150, 95], exposure: 1.05 },
  },
  {
    id: "barcelona_catalunya",
    name: "Circuit de Barcelona-Catalunya",
    country: "Spain",
    tagline: "Aero benchmark sweepers, Campsa crest & sweeping final corner",
    laps: 3, halfWidth: 15.0, kerbWidth: 2.4, barrierDist: 25.0,
    controlPoints: REAL_TRACK_SPLINES.barcelona_catalunya,
    drsZones: [[0.90, 0.12], [0.48, 0.62]],
    elevationProfile: [[0, 0], [0.22, 8], [0.52, 16], [0.76, 6], [0.90, 0], [1, 0]],
    terrainAmplitude: 16, disciplines: ["F1", "GT", "OPEN_WHEEL", "TOURING"], calendarEra: "2026", surfaceType: "asphalt",
    groundColor: 0x4b703d, asphaltColor: 0x2c3038, drsAsphaltColor: 0x363d48, kerbColorA: 0xdc2626, kerbColorB: 0xfacc15,
    gantryBannerColor: 0xdc2626, scenery: "parkland",
    environment: { skyColor: 0x7cb8ee, fogNear: 280, fogFar: 1180, hemiSkyColor: 0xdbeafe, hemiGroundColor: 0x3f5e32, hemiIntensity: 0.86, sunColor: 0xfff8dc, sunIntensity: 1.9, sunPos: [140, 175, 100], exposure: 1.06 },
  },
  {
    id: "madring_madrid",
    name: "MADRING Madrid Street Circuit",
    country: "Madrid, Spain",
    tagline: "2026 new Grand Prix • IFEMA boulevards & banked La Monumental",
    laps: 3, halfWidth: 14.0, kerbWidth: 2.3, barrierDist: 21.5, streetCircuit: true,
    controlPoints: REAL_TRACK_SPLINES.madring_madrid,
    drsZones: [[0.91, 0.09], [0.55, 0.67]],
    banking: [[0.42, 0.52, 12]],
    elevationProfile: [[0, 0], [0.25, 6], [0.58, 10], [0.80, 4], [0.90, 0], [1, 0]],
    terrainAmplitude: 8, disciplines: ["F1"], calendarEra: "2026", surfaceType: "asphalt",
    groundColor: 0x6b7280, asphaltColor: 0x262a32, drsAsphaltColor: 0x303642, kerbColorA: 0xe11d48, kerbColorB: 0xfacc15,
    gantryBannerColor: 0xe11d48, scenery: "night_city",
    environment: { skyColor: 0x84b6e8, fogNear: 260, fogFar: 1120, hemiSkyColor: 0xe0f2fe, hemiGroundColor: 0x4b5563, hemiIntensity: 0.88, sunColor: 0xfff8dc, sunIntensity: 1.9, sunPos: [130, 165, 95], exposure: 1.06 },
  },
  {
    id: "hungaroring",
    name: "Hungaroring",
    country: "Budapest, Hungary",
    tagline: "Twisty amphitheatre circuit • High downforce & relentless corners",
    laps: 3, halfWidth: 14.0, kerbWidth: 2.3, barrierDist: 23.0,
    controlPoints: REAL_TRACK_SPLINES.hungaroring,
    drsZones: [[0.90, 0.12]],
    elevationProfile: [[0, 0], [0.20, 8], [0.46, 15], [0.70, 8], [0.90, 0], [1, 0]],
    terrainAmplitude: 18, disciplines: ["F1", "GT", "OPEN_WHEEL"], calendarEra: "2026", surfaceType: "asphalt",
    groundColor: 0x3d6e35, asphaltColor: 0x2b3038, drsAsphaltColor: 0x353c48, kerbColorA: 0xdc2626, kerbColorB: 0x16a34a,
    gantryBannerColor: 0xdc2626, scenery: "parkland",
    environment: { skyColor: 0x89bde8, fogNear: 280, fogFar: 1150, hemiSkyColor: 0xdbeafe, hemiGroundColor: 0x2e5828, hemiIntensity: 0.88, sunColor: 0xfff8dc, sunIntensity: 1.85, sunPos: [130, 175, 85], exposure: 1.06 },
  },
  {
    id: "albert_park",
    name: "Albert Park Circuit",
    country: "Melbourne, Australia",
    tagline: "Lakeside parkland blast • Fast Lakeside Drive chicane",
    laps: 3, halfWidth: 14.5, kerbWidth: 2.3, barrierDist: 23.5, streetCircuit: true,
    controlPoints: REAL_TRACK_SPLINES.albert_park,
    drsZones: [[0.91, 0.09], [0.45, 0.62]],
    terrainAmplitude: 6, disciplines: ["F1", "TOURING"], calendarEra: "2026", surfaceType: "asphalt",
    groundColor: 0x2d663a, asphaltColor: 0x292d35, drsAsphaltColor: 0x333944, kerbColorA: 0xf59e0b, kerbColorB: 0x16a34a,
    gantryBannerColor: 0x16a34a, scenery: "coastal_harbor",
    environment: { skyColor: 0x7ab8eb, fogNear: 280, fogFar: 1180, hemiSkyColor: 0xe0f2fe, hemiGroundColor: 0x2a5430, hemiIntensity: 0.88, sunColor: 0xfffbeb, sunIntensity: 1.85, sunPos: [120, 165, 95], exposure: 1.06 },
  },
  {
    id: "montreal_gilles",
    name: "Circuit Gilles Villeneuve",
    country: "Montreal, Canada",
    tagline: "Stop-go island circuit, Casino hairpin & Wall of Champions",
    laps: 3, halfWidth: 14.0, kerbWidth: 2.2, barrierDist: 21.5, streetCircuit: true,
    controlPoints: REAL_TRACK_SPLINES.montreal_gilles,
    drsZones: [[0.90, 0.08], [0.60, 0.78]],
    terrainAmplitude: 5, disciplines: ["F1"], calendarEra: "2026", surfaceType: "asphalt",
    groundColor: 0x2f633b, asphaltColor: 0x282c34, drsAsphaltColor: 0x323945, kerbColorA: 0xdc2626, kerbColorB: 0xf8fafc,
    gantryBannerColor: 0xdc2626, scenery: "coastal_harbor",
    environment: { skyColor: 0x86b6e6, fogNear: 270, fogFar: 1150, hemiSkyColor: 0xdbeafe, hemiGroundColor: 0x2c5234, hemiIntensity: 0.86, sunColor: 0xfff8dc, sunIntensity: 1.8, sunPos: [115, 165, 85], exposure: 1.06 },
  },
  {
    id: "miami_autodrome",
    name: "Miami International Autodrome",
    country: "Miami, USA",
    tagline: "Stadium loop, fake marina chicane & blistering back straight",
    laps: 3, halfWidth: 15.0, kerbWidth: 2.4, barrierDist: 23.0, streetCircuit: true,
    controlPoints: REAL_TRACK_SPLINES.miami_autodrome,
    drsZones: [[0.91, 0.09], [0.52, 0.68]],
    terrainAmplitude: 4, disciplines: ["F1"], calendarEra: "2026", surfaceType: "asphalt",
    groundColor: 0x38bdf8, asphaltColor: 0x292d35, drsAsphaltColor: 0x343a46, kerbColorA: 0x06b6d4, kerbColorB: 0xf472b6,
    gantryBannerColor: 0x06b6d4, scenery: "coastal_harbor",
    environment: { skyColor: 0x6cb8f0, fogNear: 280, fogFar: 1180, hemiSkyColor: 0xe0f2fe, hemiGroundColor: 0x334155, hemiIntensity: 0.9, sunColor: 0xfffbeb, sunIntensity: 1.95, sunPos: [140, 175, 90], exposure: 1.08 },
  },
  {
    id: "mexico_rodriguez",
    name: "Autódromo Hermanos Rodríguez",
    country: "Mexico City, Mexico",
    tagline: "High-altitude 2,240m thin air • Massive straight & Foro Sol stadium",
    laps: 3, halfWidth: 15.0, kerbWidth: 2.4, barrierDist: 24.0,
    controlPoints: REAL_TRACK_SPLINES.mexico_rodriguez,
    drsZones: [[0.90, 0.14], [0.22, 0.34]],
    terrainAmplitude: 10, disciplines: ["F1", "NASCAR", "OPEN_WHEEL"], calendarEra: "2026", surfaceType: "asphalt",
    groundColor: 0x3c6638, asphaltColor: 0x2a2e36, drsAsphaltColor: 0x333944, kerbColorA: 0x16a34a, kerbColorB: 0xdc2626,
    gantryBannerColor: 0x16a34a, scenery: "parkland",
    environment: { skyColor: 0x80b4e8, fogNear: 280, fogFar: 1180, hemiSkyColor: 0xdbeafe, hemiGroundColor: 0x304d2d, hemiIntensity: 0.88, sunColor: 0xfff8dc, sunIntensity: 1.9, sunPos: [120, 175, 95], exposure: 1.07 },
  },
  {
    id: "las_vegas_strip",
    name: "Las Vegas Strip Circuit",
    country: "Las Vegas, USA",
    tagline: "Midnight neon Strip blast • 1.9 km flat-out slipstream battle",
    laps: 3, halfWidth: 14.5, kerbWidth: 2.2, barrierDist: 21.5, streetCircuit: true,
    controlPoints: REAL_TRACK_SPLINES.las_vegas_strip,
    drsZones: [[0.90, 0.10], [0.46, 0.68]],
    terrainAmplitude: 4, disciplines: ["F1"], calendarEra: "2026", surfaceType: "asphalt",
    groundColor: 0x1e1b2e, asphaltColor: 0x1f242e, drsAsphaltColor: 0x2a3140, kerbColorA: 0xec4899, kerbColorB: 0x38bdf8,
    gantryBannerColor: 0xec4899, scenery: "night_city",
    environment: { skyColor: 0x090d1f, fogNear: 200, fogFar: 960, hemiSkyColor: 0x64748b, hemiGroundColor: 0x1e1b2e, hemiIntensity: 0.74, sunColor: 0xf5d0fe, sunIntensity: 1.45, sunPos: [95, 160, 85], exposure: 1.08 },
  },
  // --- Iconic 1:1 GT Series Additions (7 new -> 20+ GT tracks) ---
  {
    id: "nurburgring_gp",
    name: "Nürburgring GP-Strecke",
    country: "Germany",
    tagline: "Eifel hills Grand Prix loop • Technical arena & Schumacher-S",
    laps: 3, halfWidth: 15.0, kerbWidth: 2.4, barrierDist: 24.5,
    controlPoints: REAL_TRACK_SPLINES.nurburgring_gp,
    drsZones: [[0.90, 0.10]],
    elevationProfile: [[0, 0], [0.22, 10], [0.48, 22], [0.74, 10], [0.90, 0], [1, 0]],
    terrainAmplitude: 24, disciplines: ["GT", "ENDURANCE", "OPEN_WHEEL"], calendarEra: "2026", surfaceType: "asphalt",
    groundColor: 0x2c5630, asphaltColor: 0x282c34, drsAsphaltColor: 0x323944, kerbColorA: 0xdc2626, kerbColorB: 0xf8fafc,
    gantryBannerColor: 0xdc2626, scenery: "parkland",
    environment: { skyColor: 0x8ea4b8, fogNear: 250, fogFar: 1080, hemiSkyColor: 0xcbd5e1, hemiGroundColor: 0x244226, hemiIntensity: 0.85, sunColor: 0xe2e8f0, sunIntensity: 1.45, sunPos: [100, 155, 80], exposure: 1.0 },
  },
  {
    id: "laguna_seca",
    name: "WeatherTech Raceway Laguna Seca",
    country: "California, USA",
    tagline: "Iconic blind-crest Corkscrew plunge & Rahal Straight",
    laps: 3, halfWidth: 13.5, kerbWidth: 2.2, barrierDist: 22.0,
    controlPoints: REAL_TRACK_SPLINES.laguna_seca,
    drsZones: [[0.88, 0.08]],
    elevationProfile: [[0, 0], [0.22, 10], [0.46, 26], [0.62, 6], [0.80, 2], [0.90, 0], [1, 0]],
    terrainAmplitude: 28, disciplines: ["GT", "OPEN_WHEEL"], calendarEra: "2026", surfaceType: "asphalt",
    groundColor: 0x9c865c, asphaltColor: 0x292d34, drsAsphaltColor: 0x323842, kerbColorA: 0xdc2626, kerbColorB: 0xf8fafc,
    gantryBannerColor: 0x2563eb, scenery: "desert_twilight",
    environment: { skyColor: 0x80b8ec, fogNear: 280, fogFar: 1180, hemiSkyColor: 0xe0f2fe, hemiGroundColor: 0x6b5c3e, hemiIntensity: 0.88, sunColor: 0xfff8dc, sunIntensity: 1.9, sunPos: [145, 165, 95], exposure: 1.06 },
  },
  {
    id: "brands_hatch",
    name: "Brands Hatch GP",
    country: "Kent, UK",
    tagline: "Paddock Hill Bend drop, Druids hairpin & woodland GP loop",
    laps: 3, halfWidth: 13.5, kerbWidth: 2.2, barrierDist: 21.5,
    controlPoints: REAL_TRACK_SPLINES.brands_hatch,
    drsZones: [],
    elevationProfile: [[0, 0], [0.18, -10], [0.40, 12], [0.68, 18], [0.88, 0], [1, 0]],
    terrainAmplitude: 22, disciplines: ["GT", "TOURING"], calendarEra: "2026", surfaceType: "asphalt",
    groundColor: 0x2f6330, asphaltColor: 0x292d35, drsAsphaltColor: 0x333944, kerbColorA: 0xdc2626, kerbColorB: 0xf8fafc,
    gantryBannerColor: 0xdc2626, scenery: "parkland",
    environment: { skyColor: 0x8cb4db, fogNear: 270, fogFar: 1150, hemiSkyColor: 0xdbeafe, hemiGroundColor: 0x264a28, hemiIntensity: 0.86, sunColor: 0xfffbeb, sunIntensity: 1.65, sunPos: [115, 155, 90], exposure: 1.04 },
  },
  {
    id: "donington_park",
    name: "Donington Park GP",
    country: "Derbyshire, UK",
    tagline: "Craner Curves plunge, Starkey's Bridge & Melbourne Hairpin",
    laps: 3, halfWidth: 14.0, kerbWidth: 2.3, barrierDist: 23.0,
    controlPoints: REAL_TRACK_SPLINES.donington_park,
    drsZones: [],
    elevationProfile: [[0, 0], [0.22, -12], [0.45, 8], [0.72, 12], [0.90, 0], [1, 0]],
    terrainAmplitude: 18, disciplines: ["GT", "TOURING"], calendarEra: "2026", surfaceType: "asphalt",
    groundColor: 0x326634, asphaltColor: 0x2b2f38, drsAsphaltColor: 0x353b46, kerbColorA: 0xdc2626, kerbColorB: 0xf8fafc,
    gantryBannerColor: 0xdc2626, scenery: "parkland",
    environment: { skyColor: 0x8cb4db, fogNear: 270, fogFar: 1150, hemiSkyColor: 0xdbeafe, hemiGroundColor: 0x284d28, hemiIntensity: 0.86, sunColor: 0xfffbeb, sunIntensity: 1.65, sunPos: [120, 160, 85], exposure: 1.04 },
  },
  {
    id: "misano_adriatico",
    name: "Misano World Circuit",
    country: "Italy",
    tagline: "Adriatic coastal GT sprint • Curvone flat-out right-hander",
    laps: 3, halfWidth: 14.5, kerbWidth: 2.3, barrierDist: 23.5,
    controlPoints: REAL_TRACK_SPLINES.misano_adriatico,
    drsZones: [],
    terrainAmplitude: 8, disciplines: ["GT"], calendarEra: "2026", surfaceType: "asphalt",
    groundColor: 0x45733b, asphaltColor: 0x2a2f38, drsAsphaltColor: 0x333944, kerbColorA: 0xfacc15, kerbColorB: 0x2563eb,
    gantryBannerColor: 0x2563eb, scenery: "coastal_harbor",
    environment: { skyColor: 0x7cb8ee, fogNear: 280, fogFar: 1180, hemiSkyColor: 0xe0f2fe, hemiGroundColor: 0x355c2e, hemiIntensity: 0.88, sunColor: 0xfff8dc, sunIntensity: 1.88, sunPos: [130, 170, 95], exposure: 1.06 },
  },
  {
    id: "kyalami_gp",
    name: "Kyalami Grand Prix Circuit",
    country: "South Africa",
    tagline: "Highveld roller-coaster • Leeukop crest & Mine Shaft kink",
    laps: 3, halfWidth: 14.5, kerbWidth: 2.3, barrierDist: 24.0,
    controlPoints: REAL_TRACK_SPLINES.kyalami_gp,
    drsZones: [],
    elevationProfile: [[0, 0], [0.22, -8], [0.46, 12], [0.72, 16], [0.90, 0], [1, 0]],
    terrainAmplitude: 20, disciplines: ["GT", "ENDURANCE"], calendarEra: "2026", surfaceType: "asphalt",
    groundColor: 0x7a6e42, asphaltColor: 0x292d34, drsAsphaltColor: 0x333842, kerbColorA: 0xdc2626, kerbColorB: 0xf8fafc,
    gantryBannerColor: 0x16a34a, scenery: "parkland",
    environment: { skyColor: 0x7fb4e8, fogNear: 280, fogFar: 1180, hemiSkyColor: 0xe0f2fe, hemiGroundColor: 0x52492a, hemiIntensity: 0.88, sunColor: 0xfff8dc, sunIntensity: 1.9, sunPos: [135, 170, 100], exposure: 1.06 },
  },
  {
    id: "hockenheimring",
    name: "Hockenheimring",
    country: "Germany",
    tagline: "Parabolika slipstream blast & iconic Sachskurve Stadium",
    laps: 3, halfWidth: 15.0, kerbWidth: 2.4, barrierDist: 24.5,
    controlPoints: REAL_TRACK_SPLINES.hockenheimring,
    drsZones: [[0.90, 0.10], [0.30, 0.44]],
    terrainAmplitude: 10, disciplines: ["GT", "TOURING"], calendarEra: "2026", surfaceType: "asphalt",
    groundColor: 0x2f5e34, asphaltColor: 0x282c34, drsAsphaltColor: 0x333944, kerbColorA: 0xdc2626, kerbColorB: 0xf8fafc,
    gantryBannerColor: 0xdc2626, scenery: "parkland",
    environment: { skyColor: 0x8cb4db, fogNear: 270, fogFar: 1150, hemiSkyColor: 0xdbeafe, hemiGroundColor: 0x264b2a, hemiIntensity: 0.86, sunColor: 0xfffbeb, sunIntensity: 1.75, sunPos: [120, 165, 90], exposure: 1.05 },
  },
  // --- Core 2026 Endurance (WEC / IMSA) Additions (3 new -> 12 Endurance tracks) ---
  {
    id: "fuji_speedway",
    name: "Fuji Speedway",
    country: "Japan",
    tagline: "1.475 km main straight beneath Mount Fuji & technical Sector 3",
    laps: 3, halfWidth: 16.0, kerbWidth: 2.5, barrierDist: 26.0,
    controlPoints: REAL_TRACK_SPLINES.fuji_speedway,
    drsZones: [[0.88, 0.14]],
    elevationProfile: [[0, 0], [0.22, 8], [0.55, 16], [0.80, 6], [0.90, 0], [1, 0]],
    terrainAmplitude: 24, disciplines: ["ENDURANCE", "GT"], calendarEra: "2026", surfaceType: "asphalt",
    groundColor: 0x2d5e36, asphaltColor: 0x272b33, drsAsphaltColor: 0x313742, kerbColorA: 0xdc2626, kerbColorB: 0xf8fafc,
    gantryBannerColor: 0xdc2626, scenery: "sakura_highlands",
    environment: { skyColor: 0x8bb6e6, fogNear: 280, fogFar: 1180, hemiSkyColor: 0xdbeafe, hemiGroundColor: 0x294d2e, hemiIntensity: 0.86, sunColor: 0xfff8dc, sunIntensity: 1.85, sunPos: [130, 165, 95], exposure: 1.06 },
  },
  {
    id: "sebring_intl",
    name: "Sebring International Raceway",
    country: "Florida, USA",
    tagline: "12 Hours concrete airfield classic • Sunset Bend & Ullman Straight",
    laps: 3, halfWidth: 16.5, kerbWidth: 2.4, barrierDist: 26.0,
    controlPoints: REAL_TRACK_SPLINES.sebring_intl,
    drsZones: [],
    terrainAmplitude: 4, disciplines: ["ENDURANCE", "GT"], calendarEra: "2026", surfaceType: "asphalt",
    groundColor: 0x5c7542, asphaltColor: 0x4b515b, drsAsphaltColor: 0x525864, kerbColorA: 0xfacc15, kerbColorB: 0x0f172a,
    gantryBannerColor: 0x2563eb, scenery: "parkland",
    environment: { skyColor: 0xd98a6c, fogNear: 260, fogFar: 1120, hemiSkyColor: 0xfcd5b5, hemiGroundColor: 0x3f4f2d, hemiIntensity: 0.86, sunColor: 0xffb36b, sunIntensity: 1.75, sunPos: [200, 75, 95], exposure: 1.05 },
  },
  {
    id: "road_atlanta",
    name: "Michelin Raceway Road Atlanta",
    country: "Georgia, USA",
    tagline: "Petit Le Mans crests, sweeping Esses & plunging Turn 12",
    laps: 3, halfWidth: 14.5, kerbWidth: 2.3, barrierDist: 23.5,
    controlPoints: REAL_TRACK_SPLINES.road_atlanta,
    drsZones: [],
    elevationProfile: [[0, 0], [0.22, 16], [0.46, 22], [0.72, 6], [0.88, 0], [1, 0]],
    terrainAmplitude: 24, disciplines: ["ENDURANCE", "GT"], calendarEra: "2026", surfaceType: "asphalt",
    groundColor: 0x2d6133, asphaltColor: 0x282c34, drsAsphaltColor: 0x333944, kerbColorA: 0xdc2626, kerbColorB: 0x2563eb,
    gantryBannerColor: 0xdc2626, scenery: "parkland",
    environment: { skyColor: 0x80b6e8, fogNear: 280, fogFar: 1180, hemiSkyColor: 0xe0f2fe, hemiGroundColor: 0x244c28, hemiIntensity: 0.88, sunColor: 0xfff8dc, sunIntensity: 1.85, sunPos: [130, 170, 95], exposure: 1.06 },
  },
  {
    id: "nordschleife",
    name: "Nürburgring Nordschleife",
    country: "Germany",
    tagline: "The Green Hell — 20.8 km Eifel forest classic, Karussell & Döttinger Höhe",
    laps: 1, halfWidth: 13.0, kerbWidth: 2.0, barrierDist: 20.0,
    controlPoints: REAL_TRACK_SPLINES.nordschleife,
    drsZones: [],
    elevationProfile: [[0, 0], [0.20, 40], [0.45, 75], [0.70, 35], [0.90, 5], [1, 0]],
    terrainAmplitude: 42, disciplines: ["ENDURANCE", "GT"], calendarEra: "2026", surfaceType: "asphalt",
    groundColor: 0x224429, asphaltColor: 0x272c34, drsAsphaltColor: 0x323842, kerbColorA: 0xdc2626, kerbColorB: 0xf8fafc,
    gantryBannerColor: 0xdc2626, scenery: "parkland",
    environment: { skyColor: 0x82a6c9, fogNear: 290, fogFar: 1300, hemiSkyColor: 0xdbeafe, hemiGroundColor: 0x233e27, hemiIntensity: 0.88, sunColor: 0xfff8dc, sunIntensity: 1.75, sunPos: [120, 160, 90], exposure: 1.06 },
  },
  {
    id: "watkins_glen_gp",
    name: "Watkins Glen International (GP Boot)",
    country: "New York, USA",
    tagline: "Fast Finger Lakes flowing sweepers, Bus Stop & full Grand Prix Boot",
    laps: 3, halfWidth: 14.5, kerbWidth: 2.2, barrierDist: 23.0,
    controlPoints: REAL_TRACK_SPLINES.watkins_glen_gp,
    drsZones: [],
    elevationProfile: [[0, 0], [0.25, 14], [0.55, 18], [0.80, 6], [1, 0]],
    terrainAmplitude: 20, disciplines: ["GT", "ENDURANCE"], calendarEra: "2026", surfaceType: "asphalt",
    groundColor: 0x2d5e35, asphaltColor: 0x262b33, drsAsphaltColor: 0x313742, kerbColorA: 0x2563eb, kerbColorB: 0xfacc15,
    gantryBannerColor: 0x2563eb, scenery: "parkland",
    environment: { skyColor: 0x84b8ea, fogNear: 280, fogFar: 1180, hemiSkyColor: 0xe0f2fe, hemiGroundColor: 0x264b2c, hemiIntensity: 0.88, sunColor: 0xfff8dc, sunIntensity: 1.85, sunPos: [130, 170, 95], exposure: 1.06 },
  },
  {
    id: "road_america_gp",
    name: "Road America",
    country: "Wisconsin, USA",
    tagline: "6.515 km power circuit — Kettle Bottoms, Carousel & Canada Corner",
    laps: 3, halfWidth: 14.5, kerbWidth: 2.3, barrierDist: 23.5,
    controlPoints: REAL_TRACK_SPLINES.road_america_gp,
    drsZones: [],
    elevationProfile: [[0, 0], [0.20, 12], [0.50, 20], [0.78, 8], [1, 0]],
    terrainAmplitude: 20, disciplines: ["GT", "ENDURANCE"], calendarEra: "2026", surfaceType: "asphalt",
    groundColor: 0x2d6033, asphaltColor: 0x282c34, drsAsphaltColor: 0x333944, kerbColorA: 0xdc2626, kerbColorB: 0xf8fafc,
    gantryBannerColor: 0x16a34a, scenery: "parkland",
    environment: { skyColor: 0x82b6ea, fogNear: 280, fogFar: 1180, hemiSkyColor: 0xe0f2fe, hemiGroundColor: 0x254b29, hemiIntensity: 0.88, sunColor: 0xfff8dc, sunIntensity: 1.85, sunPos: [130, 170, 95], exposure: 1.06 },
  },
  {
    id: "portimao_algarve",
    name: "Autódromo do Algarve (Portimão)",
    country: "Portugal",
    tagline: "Rollercoaster crests, blind apexes & steep downhill Turn 1",
    laps: 3, halfWidth: 15.0, kerbWidth: 2.4, barrierDist: 24.5,
    controlPoints: REAL_TRACK_SPLINES.portimao_algarve,
    drsZones: [],
    elevationProfile: [[0, 0], [0.18, 22], [0.42, 6], [0.68, 24], [0.88, 4], [1, 0]],
    terrainAmplitude: 28, disciplines: ["GT", "ENDURANCE"], calendarEra: "2026", surfaceType: "asphalt",
    groundColor: 0x8b7b56, asphaltColor: 0x292d35, drsAsphaltColor: 0x343a44, kerbColorA: 0x16a34a, kerbColorB: 0xdc2626,
    gantryBannerColor: 0x16a34a, scenery: "coastal_dunes",
    environment: { skyColor: 0x7cb6ee, fogNear: 280, fogFar: 1180, hemiSkyColor: 0xe0f2fe, hemiGroundColor: 0x5f533a, hemiIntensity: 0.9, sunColor: 0xfff4cc, sunIntensity: 1.95, sunPos: [145, 170, 95], exposure: 1.07 },
  },
  {
    id: "paul_ricard",
    name: "Circuit Paul Ricard",
    country: "France",
    tagline: "Mistral Straight, high-speed Signes & Le Castellet runoff strips",
    laps: 3, halfWidth: 15.5, kerbWidth: 2.5, barrierDist: 26.0,
    controlPoints: REAL_TRACK_SPLINES.paul_ricard,
    drsZones: [],
    elevationProfile: [[0, 0], [0.35, 8], [0.65, 12], [0.90, 2], [1, 0]],
    terrainAmplitude: 10, disciplines: ["GT", "ENDURANCE"], calendarEra: "2026", surfaceType: "asphalt",
    groundColor: 0x4b5563, asphaltColor: 0x252a32, drsAsphaltColor: 0x303642, kerbColorA: 0x2563eb, kerbColorB: 0xdc2626,
    gantryBannerColor: 0x2563eb, scenery: "coastal_dunes",
    environment: { skyColor: 0x7cb5ec, fogNear: 280, fogFar: 1180, hemiSkyColor: 0xe0f2fe, hemiGroundColor: 0x374151, hemiIntensity: 0.9, sunColor: 0xfff8dc, sunIntensity: 1.9, sunPos: [140, 175, 95], exposure: 1.06 },
  },
  // --- Full 2026 WRC Rally Additions (10 new -> 13 Rally stages) ---
  {
    id: "baumholder_germany",
    name: "Baumholder Panzerplatte (Central Europe)",
    country: "Germany",
    tagline: "Fast broken-concrete tarmac junctions & hinkelstein curbs",
    laps: 3, halfWidth: 11.5, kerbWidth: 1.8, barrierDist: 20.0,
    controlPoints: REAL_TRACK_SPLINES.baumholder_germany,
    drsZones: [], elevationProfile: [[0, 0], [0.25, 12], [0.55, 18], [0.80, 6], [0.92, 0], [1, 0]],
    terrainAmplitude: 18, disciplines: ["RALLY"], calendarEra: "2026", surfaceType: "tarmac",
    groundColor: 0x3c5935, asphaltColor: 0x363b42, drsAsphaltColor: 0x414750, kerbColorA: 0x94a3b8, kerbColorB: 0x334155,
    gantryBannerColor: 0xf59e0b, scenery: "parkland",
    environment: { skyColor: 0x8da4b8, fogNear: 250, fogFar: 1080, hemiSkyColor: 0xcbd5e1, hemiGroundColor: 0x2d4228, hemiIntensity: 0.86, sunColor: 0xe2e8f0, sunIntensity: 1.5, sunPos: [110, 155, 85], exposure: 1.02 },
  },
  {
    id: "islas_canarias",
    name: "Rally Islas Canarias Tarmac",
    country: "Spain",
    tagline: "Volcanic cliffside tarmac switchbacks & grippy island asphalt",
    laps: 3, halfWidth: 11.5, kerbWidth: 1.8, barrierDist: 20.0,
    controlPoints: REAL_TRACK_SPLINES.islas_canarias,
    drsZones: [], elevationProfile: [[0, 0], [0.22, 14], [0.50, 24], [0.76, 10], [0.90, 0], [1, 0]],
    terrainAmplitude: 28, disciplines: ["RALLY"], calendarEra: "2026", surfaceType: "tarmac",
    groundColor: 0x6b5b4b, asphaltColor: 0x2b3038, drsAsphaltColor: 0x353b44, kerbColorA: 0xfacc15, kerbColorB: 0x0ea5e9,
    gantryBannerColor: 0x0ea5e9, scenery: "coastal_harbor",
    environment: { skyColor: 0x7ab8ee, fogNear: 270, fogFar: 1150, hemiSkyColor: 0xe0f2fe, hemiGroundColor: 0x4d4135, hemiIntensity: 0.88, sunColor: 0xfff8dc, sunIntensity: 1.9, sunPos: [130, 175, 95], exposure: 1.06 },
  },
  {
    id: "aichi_japan",
    name: "Rally Japan — Aichi Forest Tarmac",
    country: "Japan",
    tagline: "Narrow autumn mountain cedar tarmac & leaf-strewn hairpins",
    laps: 3, halfWidth: 11.5, kerbWidth: 1.8, barrierDist: 20.0,
    controlPoints: REAL_TRACK_SPLINES.aichi_japan,
    drsZones: [], elevationProfile: [[0, 0], [0.24, 12], [0.52, 22], [0.78, 8], [0.90, 0], [1, 0]],
    terrainAmplitude: 26, disciplines: ["RALLY"], calendarEra: "2026", surfaceType: "tarmac",
    groundColor: 0x4d5932, asphaltColor: 0x2c3038, drsAsphaltColor: 0x363c46, kerbColorA: 0xef4444, kerbColorB: 0xf8fafc,
    gantryBannerColor: 0xef4444, scenery: "sakura_highlands",
    environment: { skyColor: 0x8bb6e6, fogNear: 260, fogFar: 1120, hemiSkyColor: 0xdbeafe, hemiGroundColor: 0x3a4224, hemiIntensity: 0.86, sunColor: 0xfff8dc, sunIntensity: 1.75, sunPos: [120, 155, 85], exposure: 1.04 },
  },
  {
    id: "fafe_portugal",
    name: "Fafe Gravel Stage",
    country: "Portugal",
    tagline: "Iconic granite-sand jump, sweeping crests & packed hillside crowds",
    laps: 3, halfWidth: 12.0, kerbWidth: 1.8, barrierDist: 21.0,
    controlPoints: REAL_TRACK_SPLINES.fafe_portugal,
    drsZones: [], elevationProfile: [[0, 0], [0.20, 10], [0.46, 20], [0.70, 8], [0.90, 0], [1, 0]],
    terrainAmplitude: 24, disciplines: ["RALLY"], calendarEra: "2026", surfaceType: "gravel",
    groundColor: 0x7d6548, asphaltColor: 0x9c7b52, drsAsphaltColor: 0xa8865c, kerbColorA: 0xf59e0b, kerbColorB: 0x16a34a,
    gantryBannerColor: 0x16a34a, scenery: "parkland",
    environment: { skyColor: 0x7fb4e8, fogNear: 270, fogFar: 1150, hemiSkyColor: 0xe0f2fe, hemiGroundColor: 0x5c4830, hemiIntensity: 0.88, sunColor: 0xfff8dc, sunIntensity: 1.88, sunPos: [130, 170, 90], exposure: 1.06 },
  },
  {
    id: "safari_kenya",
    name: "Safari Rally Kenya — Naivasha",
    country: "Kenya",
    tagline: "Rough savannah fesh-fesh sand, acacia plains & high-speed ruts",
    laps: 3, halfWidth: 13.0, kerbWidth: 1.8, barrierDist: 22.0,
    controlPoints: REAL_TRACK_SPLINES.safari_kenya,
    drsZones: [], elevationProfile: [[0, 0], [0.25, 6], [0.55, 14], [0.80, 5], [0.90, 0], [1, 0]],
    terrainAmplitude: 14, disciplines: ["RALLY"], calendarEra: "2026", surfaceType: "gravel",
    groundColor: 0x9c7e4c, asphaltColor: 0xb08956, drsAsphaltColor: 0xbe9560, kerbColorA: 0x16a34a, kerbColorB: 0xdc2626,
    gantryBannerColor: 0xdc2626, scenery: "desert_twilight",
    environment: { skyColor: 0x82b4e6, fogNear: 260, fogFar: 1100, hemiSkyColor: 0xfef3c7, hemiGroundColor: 0x6b5230, hemiIntensity: 0.88, sunColor: 0xfff3c4, sunIntensity: 1.95, sunPos: [140, 165, 95], exposure: 1.07 },
  },
  {
    id: "acropolis_greece",
    name: "Acropolis Rally Greece",
    country: "Greece",
    tagline: "Rocky limestone mountain climbs & scorching gravel switchbacks",
    laps: 3, halfWidth: 11.8, kerbWidth: 1.8, barrierDist: 20.5,
    controlPoints: REAL_TRACK_SPLINES.acropolis_greece,
    drsZones: [], elevationProfile: [[0, 0], [0.22, 12], [0.48, 22], [0.74, 9], [0.90, 0], [1, 0]],
    terrainAmplitude: 28, disciplines: ["RALLY"], calendarEra: "2026", surfaceType: "gravel",
    groundColor: 0x8f826a, asphaltColor: 0xa69474, drsAsphaltColor: 0xb3a07e, kerbColorA: 0x0ea5e9, kerbColorB: 0xf8fafc,
    gantryBannerColor: 0x0ea5e9, scenery: "desert_twilight",
    environment: { skyColor: 0x7cb4ee, fogNear: 270, fogFar: 1150, hemiSkyColor: 0xe0f2fe, hemiGroundColor: 0x615746, hemiIntensity: 0.88, sunColor: 0xfff8dc, sunIntensity: 1.92, sunPos: [145, 175, 95], exposure: 1.06 },
  },
  {
    id: "sardinia_italy",
    name: "Rally Italia Sardegna",
    country: "Italy",
    tagline: "Narrow rocky island tracks lined with scrub & sandy hairpins",
    laps: 3, halfWidth: 11.5, kerbWidth: 1.8, barrierDist: 20.5,
    controlPoints: REAL_TRACK_SPLINES.sardinia_italy,
    drsZones: [], elevationProfile: [[0, 0], [0.22, 10], [0.50, 18], [0.76, 8], [0.90, 0], [1, 0]],
    terrainAmplitude: 22, disciplines: ["RALLY"], calendarEra: "2026", surfaceType: "gravel",
    groundColor: 0x7a7048, asphaltColor: 0xa3895d, drsAsphaltColor: 0xaf9468, kerbColorA: 0x16a34a, kerbColorB: 0xdc2626,
    gantryBannerColor: 0x16a34a, scenery: "coastal_harbor",
    environment: { skyColor: 0x7eb8ee, fogNear: 270, fogFar: 1150, hemiSkyColor: 0xe0f2fe, hemiGroundColor: 0x544b30, hemiIntensity: 0.88, sunColor: 0xfff8dc, sunIntensity: 1.9, sunPos: [130, 175, 90], exposure: 1.06 },
  },
  {
    id: "el_condor_argentina",
    name: "El Cóndor — Copina Stage",
    country: "Argentina",
    tagline: "High-altitude boulder-strewn moonscape & sweeping valley drops",
    laps: 3, halfWidth: 12.0, kerbWidth: 1.8, barrierDist: 21.0,
    controlPoints: REAL_TRACK_SPLINES.el_condor_argentina,
    drsZones: [], elevationProfile: [[0, 0], [0.25, 12], [0.52, 24], [0.76, 10], [0.90, 0], [1, 0]],
    terrainAmplitude: 30, disciplines: ["RALLY"], calendarEra: "2026", surfaceType: "gravel",
    groundColor: 0x786c58, asphaltColor: 0x948063, drsAsphaltColor: 0xa08b6e, kerbColorA: 0x38bdf8, kerbColorB: 0xf8fafc,
    gantryBannerColor: 0x38bdf8, scenery: "parkland",
    environment: { skyColor: 0x80b4e6, fogNear: 270, fogFar: 1150, hemiSkyColor: 0xdbeafe, hemiGroundColor: 0x524838, hemiIntensity: 0.86, sunColor: 0xfffbeb, sunIntensity: 1.85, sunPos: [130, 170, 95], exposure: 1.05 },
  },
  {
    id: "biobio_chile",
    name: "Rally Chile Biobío",
    country: "Chile",
    tagline: "Smooth flowing pine-forest gravel camber & blind crests",
    laps: 3, halfWidth: 12.2, kerbWidth: 1.8, barrierDist: 21.0,
    controlPoints: REAL_TRACK_SPLINES.biobio_chile,
    drsZones: [], elevationProfile: [[0, 0], [0.22, 10], [0.50, 19], [0.75, 8], [0.90, 0], [1, 0]],
    terrainAmplitude: 24, disciplines: ["RALLY"], calendarEra: "2026", surfaceType: "gravel",
    groundColor: 0x3b5e36, asphaltColor: 0x8f7454, drsAsphaltColor: 0x9c805e, kerbColorA: 0xdc2626, kerbColorB: 0x2563eb,
    gantryBannerColor: 0x2563eb, scenery: "parkland",
    environment: { skyColor: 0x8cb4db, fogNear: 260, fogFar: 1120, hemiSkyColor: 0xdbeafe, hemiGroundColor: 0x2b4527, hemiIntensity: 0.86, sunColor: 0xfffbeb, sunIntensity: 1.7, sunPos: [120, 160, 85], exposure: 1.04 },
  },
  {
    id: "saudi_desert",
    name: "Rally Saudi Arabia Desert Stage",
    country: "Saudi Arabia",
    tagline: "Fast golden-sand wadi tracks & rocky desert plateaus",
    laps: 3, halfWidth: 13.0, kerbWidth: 1.8, barrierDist: 22.0,
    controlPoints: REAL_TRACK_SPLINES.saudi_desert,
    drsZones: [], elevationProfile: [[0, 0], [0.24, 8], [0.52, 15], [0.78, 5], [0.90, 0], [1, 0]],
    terrainAmplitude: 16, disciplines: ["RALLY"], calendarEra: "2026", surfaceType: "gravel",
    groundColor: 0xc29e68, asphaltColor: 0xb58d58, drsAsphaltColor: 0xc29a64, kerbColorA: 0x16a34a, kerbColorB: 0xf8fafc,
    gantryBannerColor: 0x16a34a, scenery: "desert_twilight",
    environment: { skyColor: 0xd4a46a, fogNear: 260, fogFar: 1100, hemiSkyColor: 0xfef3c7, hemiGroundColor: 0x806238, hemiIntensity: 0.88, sunColor: 0xffedd5, sunIntensity: 1.95, sunPos: [165, 145, 95], exposure: 1.06 },
  },
];

export function disciplineGroupForVehicle(
  vehicleClass: VehicleClass,
  specClass?: string
): DisciplineGroup {
  const sc = (specClass ?? "").toUpperCase();
  if (sc === "F1") return "F1";
  if (sc === "F2" || sc === "F3" || sc === "INDYCAR" || sc === "FORMULA E") return "OPEN_WHEEL";
  if (sc === "NASCAR" || vehicleClass === "nascar") return "NASCAR";
  if (sc === "TCR" || sc === "SUPERCARS") return "TOURING";
  if (sc === "ENDURANCE" || sc === "LMP2" || vehicleClass === "endurance") return "ENDURANCE";
  if (sc.startsWith("RALLY") || sc === "HISTORIC" || vehicleClass === "rally") return "RALLY";
  if (sc === "GT3" || sc === "GT4" || sc === "GT2" || sc === "GTE" || sc === "CUP" || vehicleClass === "gt") return "GT";
  return "F1";
}

export function getTracksForDiscipline(
  group: DisciplineGroup,
  eraFilter: "2026" | "legacy" | "all" = "all"
): TrackSpec[] {
  const matched = TRACK_PRESETS.filter((t) => {
    if (!t.disciplines.includes(group)) return false;
    const era = t.calendarEra ?? "2026";
    if (eraFilter === "2026") return era === "2026";
    if (eraFilter === "legacy") return era === "LEGACY";
    return true;
  });
  return matched.length > 0 ? matched : TRACK_PRESETS.filter((t) => t.disciplines.includes(group));
}

export function disciplineTrackHeader(group: DisciplineGroup, count: number): string {
  switch (group) {
    case "RALLY": return `RALLY STAGES (${count})`;
    case "ENDURANCE": return `ENDURANCE (${count})`;
    case "GT": return `GT CIRCUITS (${count})`;
    case "NASCAR": return `NASCAR (${count})`;
    case "OPEN_WHEEL": return `OPEN-WHEEL (${count})`;
    case "TOURING": return `TOURING (${count})`;
    default: return `CIRCUITS (${count})`;
  }
}

export function getTrackPreset(id: TrackId): TrackSpec {
  const found = TRACK_PRESETS.find((t) => t.id === id);
  if (found) return found;
  const ns = getNascarTrackById(id);
  if (ns) return ns.spec;
  return TRACK_PRESETS[0];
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
