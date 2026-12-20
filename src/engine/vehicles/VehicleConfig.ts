export type VehicleCategory = "f1" | "gt" | "rally";
export type VehicleLODLevel = 0 | 1 | 2;
export type TireCompound = "soft" | "medium" | "hard" | "inter" | "wet";
export type DamageComponent =
  | "front_wing"
  | "rear_wing"
  | "floor"
  | "chassis"
  | "susp_fl"
  | "susp_fr"
  | "susp_rl"
  | "susp_rr";

export interface VehicleDimensions {
  length: number;
  width: number;
  height: number;
  wheelbase: number;
  frontTrack: number;
  rearTrack: number;
  wheelRadius: number;
  frontTireWidth: number;
  rearTireWidth: number;
}

export interface VehiclePerformance {
  topSpeedKmh: number;
  downforceRating: number;
  massKg: number;
}

export interface VehicleAssetPaths {
  lod0: string;
  lod1: string;
  lod2: string;
  collision: string;
  meta: string;
  validation: string;
}

export interface VehicleMetadata {
  id: string;
  displayName: string;
  teamLabel: string;
  number: string;
  category: VehicleCategory;
  year: number;
  coordinates: {
    forward: "+X";
    up: "+Y";
    left: "+Z";
    groundY: number;
    units: "meters";
  };
  dimensionsSpec: VehicleDimensions;
  dimensionsMeasured: {
    length_m: number;
    width_m: number;
    height_m: number;
    ground_min_y_gltf: number;
  };
  aeroConfig: {
    noseStyle: string;
    sidepodStyle: string;
    sidepodInletStyle: string;
    engineCoverStyle: string;
    airboxShape: string;
    frontSuspension: string;
    rearSuspension: string;
    rearWingStyle: string;
    frontWingElements: number;
    coolingGills: number;
  };
  performance: VehiclePerformance;
  assets: VehicleAssetPaths;
  stats: Record<"lod0" | "lod1" | "lod2", { tris: number; sizeMb: number }> & {
    collision: { tris: number; sizeMb: number };
  };
}

export interface VehicleManifestEntry {
  id: string;
  displayName: string;
  teamLabel: string;
  number: string;
  category: VehicleCategory;
  year: number;
  primaryColor: string;
  lod0: string;
  lod1: string;
  lod2: string;
  collision: string;
  meta: string;
  validation: string;
  tris: { lod0: number; lod1: number; lod2: number; collision: number };
  sizeMb: { lod0: number; lod1: number; lod2: number };
}

export interface VehicleManifest {
  version: number;
  coordinateSystem: {
    forward: "+X";
    up: "+Y";
    left: "+Z";
    groundY: number;
    units: "meters";
  };
  vehicles: VehicleManifestEntry[];
}

export const REQUIRED_RIG_NODES = [
  "Chassis_Root",
  "Body_Shell",
  "Aero_FrontWing",
  "Aero_RearWing",
  "Aero_Diffuser",
  "Cockpit_Interior",
  "Glass_Canopy",
  "DRS_Flap",
  "Steering_Wheel",
  "Brake_Lights",
  "Headlights",
  "Rain_Light",
  "Exhaust_Anchor",
  "Susp_FL",
  "Susp_FR",
  "Susp_RL",
  "Susp_RR",
  "Steer_FL",
  "Steer_FR",
  "Wheel_FL",
  "Wheel_FR",
  "Wheel_RL",
  "Wheel_RR",
  "Brake_Caliper_FL",
  "Brake_Caliper_FR",
  "Brake_Caliper_RL",
  "Brake_Caliper_RR",
] as const;

export const COMPOUND_COLORS: Record<TireCompound, number> = {
  soft: 0xea1f1f,
  medium: 0xf2c814,
  hard: 0xebedf0,
  inter: 0x16b84e,
  wet: 0x1478ee,
};
