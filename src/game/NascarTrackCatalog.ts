import type { EnvironmentPreset } from "../engine3d";
import type { SceneryTheme, TrackId, TrackSpec } from "./TrackPresets";

export type NascarCategory =
  | "superspeedways"
  | "intermediate"
  | "short_tracks"
  | "road_courses"
  | "dirt_ovals";

export type NascarCalendarEra = "2026" | "LEGACY" | "DIRT";

export type NascarWeatherPreset = "day" | "night" | "sunset" | "cloudy" | "rain";

export interface NascarTrackEntry {
  id: string;
  name: string;
  location: string;
  category: NascarCategory;
  calendarEra: NascarCalendarEra;
  shape: "tri_oval" | "rect_oval" | "triangle" | "quad_oval" | "d_oval" | "egg_oval" | "paperclip" | "bowl" | "dogleg" | "flat_mile" | "dirt_oval" | "road";
  lengthMiles: number;
  lengthMeters: number;
  turns: number;
  maxBankingDeg: number;
  bankingLabel: string;
  surface: "asphalt" | "concrete" | "dirt";
  defaultLaps: number;
  nightCapable: boolean;
  elevationDeltaM: number;
  spec: TrackSpec;
}

const DAY_ENV: EnvironmentPreset = {
  skyColor: 0x7cb4ee,
  fogNear: 300,
  fogFar: 1350,
  hemiSkyColor: 0xe0f2fe,
  hemiGroundColor: 0x2f5e2e,
  hemiIntensity: 0.9,
  sunColor: 0xfff8dc,
  sunIntensity: 1.85,
  sunPos: [140, 175, 110],
  exposure: 1.0,
};

const NIGHT_ENV: EnvironmentPreset = {
  skyColor: 0x0b1224,
  fogNear: 200,
  fogFar: 980,
  hemiSkyColor: 0x3b4e7a,
  hemiGroundColor: 0x161b24,
  hemiIntensity: 0.72,
  sunColor: 0xfff3d4,
  sunIntensity: 1.15,
  sunPos: [90, 150, 80],
  exposure: 0.95,
};

const SUNSET_ENV: EnvironmentPreset = {
  skyColor: 0xd98a6c,
  fogNear: 250,
  fogFar: 1200,
  hemiSkyColor: 0xfcd5b5,
  hemiGroundColor: 0x3b2a24,
  hemiIntensity: 0.85,
  sunColor: 0xffb36b,
  sunIntensity: 1.75,
  sunPos: [210, 65, 95],
  exposure: 1.02,
};

const CLOUDY_ENV: EnvironmentPreset = {
  skyColor: 0x8b9eb2,
  fogNear: 220,
  fogFar: 960,
  hemiSkyColor: 0xcbd5e1,
  hemiGroundColor: 0x334155,
  hemiIntensity: 0.88,
  sunColor: 0xe2e8f0,
  sunIntensity: 1.1,
  sunPos: [120, 160, 80],
  exposure: 0.95,
};

export function getNascarEnvironment(preset: NascarWeatherPreset): EnvironmentPreset {
  if (preset === "night") return NIGHT_ENV;
  if (preset === "sunset") return SUNSET_ENV;
  if (preset === "cloudy" || preset === "rain") return CLOUDY_ENV;
  return DAY_ENV;
}

function ovalControlPoints(shape: NascarTrackEntry["shape"], scale: number): [number, number][] {
  const n = 16;
  const pts: [number, number][] = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    let x = 0;
    let z = 0;
    if (shape === "triangle") {
      const r = 1.0 + 0.18 * Math.cos(3 * a);
      x = 1.28 * r * ca;
      z = 1.05 * r * sa;
    } else if (shape === "rect_oval") {
      x = Math.sign(ca) * Math.pow(Math.abs(ca), 0.55) * 1.48;
      z = Math.sign(sa) * Math.pow(Math.abs(sa), 0.55) * 0.82;
    } else if (shape === "tri_oval") {
      x = 1.50 * ca;
      const b = 0.16 * Math.exp(-Math.pow((a - Math.PI * 0.5) / 0.5, 2));
      z = (0.86 + b) * sa;
    } else if (shape === "quad_oval") {
      x = 1.44 * ca;
      const b = 0.12 * (Math.exp(-Math.pow((a - Math.PI * 0.35) / 0.32, 2)) + Math.exp(-Math.pow((a - Math.PI * 0.65) / 0.32, 2)));
      z = (0.88 + b) * sa;
    } else if (shape === "egg_oval") {
      const asym = ca > 0 ? 0.88 : 1.12;
      x = 1.46 * ca;
      z = 0.86 * asym * sa;
    } else if (shape === "paperclip") {
      x = 1.68 * Math.sign(ca) * Math.pow(Math.abs(ca), 0.66);
      z = 0.72 * sa;
    } else if (shape === "bowl") {
      x = 1.22 * ca;
      z = 0.94 * sa;
    } else if (shape === "dogleg") {
      x = 1.44 * ca;
      const d = 0.14 * Math.exp(-Math.pow((a - Math.PI * 1.45) / 0.3, 2));
      z = (0.86 + d) * sa;
    } else {
      x = 1.42 * ca;
      z = 0.86 * sa;
    }
    pts.push([Math.round(x * scale), Math.round(z * scale)]);
  }
  return pts;
}

type RawNascarDef = [
  id: string,
  name: string,
  location: string,
  category: NascarCategory,
  shape: NascarTrackEntry["shape"],
  lengthMiles: number,
  turns: number,
  maxBankingDeg: number,
  bankingLabel: string,
  surface: NascarTrackEntry["surface"],
  defaultLaps: number,
  nightCapable: boolean,
  elevationDeltaM: number,
  roadPts?: [number, number][]
];

const RAW_NASCAR: RawNascarDef[] = [
  // Superspeedways (4)
  ["daytona_speedway", "Daytona International Speedway", "Daytona Beach, FL", "superspeedways", "tri_oval", 2.5, 4, 31, "31° turns / 18° tri-oval", "asphalt", 200, true, 2],
  ["talladega_superspeedway", "Talladega Superspeedway", "Lincoln, AL", "superspeedways", "tri_oval", 2.66, 4, 33, "33° turns / 16.5° tri-oval", "asphalt", 188, false, 2.5],
  ["indianapolis_oval", "Indianapolis Motor Speedway", "Speedway, IN", "superspeedways", "rect_oval", 2.5, 4, 9.2, "9.2° all four turns", "asphalt", 160, false, 1],
  ["pocono_raceway", "Pocono Raceway", "Long Pond, PA", "superspeedways", "triangle", 2.5, 3, 14, "14° T1 / 8° T2 / 6° T3", "asphalt", 160, false, 4.5],

  // Intermediate Ovals (10)
  ["charlotte_oval", "Charlotte Motor Speedway", "Concord, NC", "intermediate", "quad_oval", 1.5, 4, 24, "24° turns / 5° quad-oval", "asphalt", 400, true, 2],
  ["las_vegas_oval", "Las Vegas Motor Speedway", "Las Vegas, NV", "intermediate", "tri_oval", 1.5, 4, 20, "20° progressive turns", "asphalt", 267, true, 1.8],
  ["kansas_speedway", "Kansas Speedway", "Kansas City, KS", "intermediate", "tri_oval", 1.5, 4, 20, "17–20° progressive turns", "asphalt", 267, true, 2],
  ["texas_motor_speedway", "Texas Motor Speedway", "Fort Worth, TX", "intermediate", "quad_oval", 1.5, 4, 24, "20° T1-2 / 24° T3-4", "asphalt", 267, true, 1.8],
  ["michigan_speedway", "Michigan International Speedway", "Brooklyn, MI", "intermediate", "d_oval", 2.0, 4, 18, "18° turns / 12° front", "asphalt", 200, false, 2.5],
  ["homestead_miami", "Homestead-Miami Speedway", "Homestead, FL", "intermediate", "d_oval", 1.5, 4, 20, "18–20° variable turns", "asphalt", 267, true, 1.5],
  ["atlanta_speedway", "Atlanta Motor Speedway", "Hampton, GA", "intermediate", "quad_oval", 1.54, 4, 28, "28° turns / 5° quad-oval", "asphalt", 260, true, 2],
  ["auto_club_speedway", "Auto Club Speedway (Historic)", "Fontana, CA", "intermediate", "d_oval", 2.0, 4, 14, "14° turns / 11° front", "asphalt", 200, false, 2],
  ["nashville_superspeedway", "Nashville Superspeedway", "Lebanon, TN", "intermediate", "d_oval", 1.33, 4, 14, "14° concrete turns", "concrete", 300, true, 1.5],
  ["darlington_raceway", "Darlington Raceway", "Darlington, SC", "intermediate", "egg_oval", 1.366, 4, 25, "25° T1-2 / 23° T3-4", "asphalt", 367, true, 1.5],

  // Short Tracks (8)
  ["bristol_motor_speedway", "Bristol Motor Speedway", "Bristol, TN", "short_tracks", "bowl", 0.533, 4, 28, "24–28° concrete bowl", "concrete", 500, true, 1.2],
  ["dover_motor_speedway", "Dover Motor Speedway", "Dover, DE", "short_tracks", "d_oval", 1.0, 4, 24, "24° Monster Mile concrete", "concrete", 400, false, 1.0],
  ["martinsville_speedway", "Martinsville Speedway", "Ridgeway, VA", "short_tracks", "paperclip", 0.526, 4, 12, "12° paperclip turns", "concrete", 500, true, 0.8],
  ["richmond_raceway", "Richmond Raceway", "Richmond, VA", "short_tracks", "d_oval", 0.75, 4, 14, "14° turns / 8° front", "asphalt", 400, true, 1],
  ["iowa_speedway", "Iowa Speedway", "Newton, IA", "short_tracks", "d_oval", 0.875, 4, 14, "12–14° progressive turns", "asphalt", 350, true, 1.2],
  ["north_wilkesboro", "North Wilkesboro Speedway", "North Wilkesboro, NC", "short_tracks", "d_oval", 0.625, 4, 14, "14° uphill-downhill", "asphalt", 400, true, 4.2],
  ["phoenix_raceway", "Phoenix Raceway", "Avondale, AZ", "short_tracks", "dogleg", 1.0, 4, 11, "8–11° dogleg tri-oval", "asphalt", 312, false, 1.5],
  ["new_hampshire_oval", "New Hampshire Motor Speedway", "Loudon, NH", "short_tracks", "flat_mile", 1.058, 4, 7, "2–7° flat turns", "asphalt", 301, false, 1.5],
  ["wwt_raceway_gateway", "World Wide Technology Raceway", "Madison, IL", "short_tracks", "egg_oval", 1.25, 4, 11, "11° T1-2 / 9° T3-4", "asphalt", 240, true, 1.2],

  // Road Courses (10)
  ["watkins_glen_nascar", "Watkins Glen International", "Watkins Glen, NY", "road_courses", "road", 2.454, 7, 6, "Up to 6° Ess/Carousel", "asphalt", 90, false, 24,
    [[-120, 75], [0, 75], [115, 78], [150, 20], [115, -45], [140, -95], [40, -125], [-75, -100], [-135, -40], [-160, 25]]],
  ["cota_nascar", "Circuit of the Americas", "Austin, TX", "road_courses", "road", 3.41, 20, 3, "40 m Turn 1 climb", "asphalt", 68, false, 22,
    [[135, 110], [-55, 110], [-162, 118], [-232, 72], [-172, 24], [-128, 2], [-158, -42], [-132, -88], [-152, -148], [-65, -162], [45, -115], [165, -80], [256, -54], [190, 22], [222, 34], [244, 72], [190, 108]]],
  ["sonoma_raceway", "Sonoma Raceway", "Sonoma, CA", "road_courses", "road", 1.99, 12, 4, "Hillside elevation", "asphalt", 110, false, 24,
    [[-120, 68], [0, 78], [105, 86], [155, 38], [120, -28], [145, -85], [65, -120], [-25, -100], [-95, -112], [-155, -52], [-150, 15]]],
  ["chicago_street", "Chicago Street Course", "Chicago, IL", "road_courses", "road", 2.2, 12, 0, "Flat urban street grid", "asphalt", 75, true, 2,
    [[-145, 75], [0, 75], [135, 75], [140, -15], [65, -25], [65, -100], [-55, -100], [-65, -130], [-150, -125], [-155, -15]]],
  ["charlotte_roval", "Charlotte Motor Speedway Roval", "Concord, NC", "road_courses", "road", 2.28, 17, 24, "24° outer oval / infield", "asphalt", 109, true, 6,
    [[-140, 82], [0, 82], [125, 82], [175, 30], [135, -35], [55, -18], [15, -75], [-65, -45], [-95, -95], [-155, -60], [-180, 12]]],
  ["indy_road_course", "Indianapolis Motor Speedway RC", "Speedway, IN", "road_courses", "road", 2.439, 14, 9, "9° banked T14 / infield", "asphalt", 82, false, 2.5,
    [[-145, 75], [0, 75], [135, 75], [140, -15], [65, -20], [55, -85], [-20, -80], [-25, -125], [-125, -120], [-160, -45], [-165, 22]]],
  ["daytona_road_course", "Daytona Road Course", "Daytona Beach, FL", "road_courses", "road", 3.61, 14, 31, "31° outer oval / infield", "asphalt", 70, true, 3,
    [[-165, 92], [0, 102], [165, 92], [195, 22], [140, -32], [55, -10], [10, -70], [-75, -52], [-105, -105], [-175, -72], [-205, 8]]],
  ["road_america", "Road America", "Elkhart Lake, WI", "road_courses", "road", 4.048, 14, 4, "Fast rolling hills", "asphalt", 62, false, 24,
    [[-180, 98], [20, 98], [175, 98], [205, 30], [135, -28], [175, -88], [85, -135], [-25, -115], [-95, -142], [-180, -95], [-145, -35], [-210, 18]]],
  ["portland_raceway", "Portland International Raceway", "Portland, OR", "road_courses", "road", 1.967, 12, 0, "Flat technical chicane", "asphalt", 75, false, 2,
    [[-140, 70], [0, 70], [140, 70], [165, 12], [110, -55], [18, -42], [-42, -88], [-125, -68], [-160, -10]]],
  ["mosport_ctmp", "Canadian Tire Motorsport Park", "Bowmanville, ON, Canada", "road_courses", "road", 2.459, 10, 6, "High-speed elevation sweeps", "asphalt", 64, false, 22,
    [[-150, 82], [-10, 86], [125, 82], [168, 18], [115, -62], [18, -95], [-75, -78], [-150, -98], [-185, -28], [-172, 42]]],

  // Dirt Ovals (4)
  ["eldora_speedway", "Eldora Speedway", "New Weston, OH", "dirt_ovals", "dirt_oval", 0.5, 4, 24, "24° high-banked clay dirt", "dirt", 150, true, 1.5],
  ["bristol_dirt", "Bristol Dirt (Historic)", "Bristol, TN", "dirt_ovals", "dirt_oval", 0.533, 4, 19, "19° clay dirt bowl", "dirt", 250, true, 1.2],
  ["knoxville_raceway", "Knoxville Raceway", "Knoxville, IA", "dirt_ovals", "dirt_oval", 0.5, 4, 12, "12° wide dirt half-mile", "dirt", 150, true, 1],
  ["lucas_oil_speedway", "Lucas Oil Speedway", "Wheatland, MO", "dirt_ovals", "dirt_oval", 0.375, 4, 15, "15° red-clay dirt oval", "dirt", 150, true, 1],
];

export const NASCAR_TRACK_CATALOG: readonly NascarTrackEntry[] = RAW_NASCAR.map((row) => {
  const [
    id,
    name,
    location,
    category,
    shape,
    lengthMiles,
    turns,
    maxBankingDeg,
    bankingLabel,
    surface,
    defaultLaps,
    nightCapable,
    elevationDeltaM,
    roadPts,
  ] = row;

  const LEGACY_IDS = new Set([
    "auto_club_speedway",
    "indy_road_course",
    "daytona_road_course",
    "road_america",
    "mosport_ctmp",
    "portland_raceway",
  ]);
  const DIRT_IDS = new Set([
    "bristol_dirt",
    "eldora_speedway",
    "knoxville_raceway",
    "lucas_oil_speedway",
  ]);
  const calendarEra: NascarCalendarEra = DIRT_IDS.has(id) ? "DIRT" : LEGACY_IDS.has(id) ? "LEGACY" : "2026";

  const lengthMeters = Math.round(lengthMiles * 1609.344);
  const scale =
    category === "superspeedways" ? 195 :
    category === "intermediate" ? 165 :
    category === "short_tracks" ? 140 :
    category === "dirt_ovals" ? 145 : 165;

  const controlPoints = shape === "road" && roadPts ? roadPts : ovalControlPoints(shape, scale);
  const scenery: SceneryTheme =
    surface === "dirt" ? "parkland" :
    location.includes("NV") || location.includes("AZ") ? "desert_twilight" :
    location.includes("FL") ? "coastal_harbor" : "parkland";

  const asphaltColor = surface === "dirt" ? 0x6b4f35 : surface === "concrete" ? 0x4b515b : 0x2c3037;
  const spec: TrackSpec = {
    id: id as TrackId,
    name,
    country: location,
    tagline: `${lengthMiles.toFixed(2)} mi • ${turns} turns • ${bankingLabel}`,
    laps: Math.min(defaultLaps, 10),
    halfWidth: category === "short_tracks" || surface === "dirt" ? 14.5 : 16.0,
    kerbWidth: category === "road_courses" ? 2.4 : 1.8,
    barrierDist: category === "short_tracks" || surface === "dirt" ? 22.0 : 23.5,
    controlPoints,
    drsZones: category === "road_courses" ? [[0.04, 0.16]] : [],
    elevationProfile: elevationDeltaM > 4
      ? [[0.0, 0], [0.10, 0], [0.28, elevationDeltaM * 0.65], [0.52, elevationDeltaM], [0.76, elevationDeltaM * 0.4], [0.90, 0], [1.0, 0]]
      : [[0.0, 0], [1.0, 0]],
    terrainAmplitude: surface === "dirt" ? 10 : category === "road_courses" ? 22 : 8,
    disciplines: ["NASCAR"],
    calendarEra: calendarEra === "2026" ? "2026" : "LEGACY",
    surfaceType: surface === "dirt" ? "dirt" : "asphalt",
    groundColor: location.includes("NV") || location.includes("AZ") ? 0x9c7b56 : 0x2e5e2e,
    asphaltColor,
    drsAsphaltColor: asphaltColor,
    kerbColorA: surface === "dirt" ? 0x855e3b : 0xdc2626,
    kerbColorB: surface === "dirt" ? 0x5c3e26 : 0xf8fafc,
    gantryBannerColor: 0x0f172a,
    scenery,
    environment: nightCapable && category === "short_tracks" ? NIGHT_ENV : DAY_ENV,
  };

  return {
    id,
    name,
    location,
    category,
    calendarEra,
    shape,
    lengthMiles,
    lengthMeters,
    turns,
    maxBankingDeg,
    bankingLabel,
    surface,
    defaultLaps,
    nightCapable,
    elevationDeltaM,
    spec,
  };
});

export function getNascarTrackById(id: string): NascarTrackEntry | undefined {
  return NASCAR_TRACK_CATALOG.find((t) => t.id === id);
}
