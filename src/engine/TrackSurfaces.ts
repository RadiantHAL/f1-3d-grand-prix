export type TrackSurfaceId =
  | "asphalt"
  | "wet_asphalt"
  | "kerb"
  | "concrete"
  | "gravel"
  | "grass"
  | "dirt"
  | "mud"
  | "snow"
  | "ice";

export interface TrackSurfaceConfig {
  id: TrackSurfaceId;
  grip: number;
  rollingResistance: number;
  audioId: string;
  wetnessResponse: number;
  offTrack: boolean;
}

export const DEFAULT_SURFACES: Record<TrackSurfaceId, TrackSurfaceConfig> = {
  asphalt: { id: "asphalt", grip: 1.0, rollingResistance: 0.014, audioId: "road_asphalt", wetnessResponse: 0.34, offTrack: false },
  wet_asphalt: { id: "wet_asphalt", grip: 0.72, rollingResistance: 0.018, audioId: "road_wet", wetnessResponse: 0.45, offTrack: false },
  kerb: { id: "kerb", grip: 0.90, rollingResistance: 0.022, audioId: "road_kerb", wetnessResponse: 0.40, offTrack: false },
  concrete: { id: "concrete", grip: 0.93, rollingResistance: 0.015, audioId: "road_concrete", wetnessResponse: 0.32, offTrack: false },
  gravel: { id: "gravel", grip: 0.62, rollingResistance: 0.055, audioId: "road_gravel", wetnessResponse: 0.20, offTrack: true },
  grass: { id: "grass", grip: 0.48, rollingResistance: 0.085, audioId: "road_grass", wetnessResponse: 0.35, offTrack: true },
  dirt: { id: "dirt", grip: 0.58, rollingResistance: 0.060, audioId: "road_dirt", wetnessResponse: 0.28, offTrack: true },
  mud: { id: "mud", grip: 0.36, rollingResistance: 0.120, audioId: "road_mud", wetnessResponse: 0.25, offTrack: true },
  snow: { id: "snow", grip: 0.42, rollingResistance: 0.075, audioId: "road_snow", wetnessResponse: 0.10, offTrack: false },
  ice: { id: "ice", grip: 0.24, rollingResistance: 0.012, audioId: "road_ice", wetnessResponse: 0.05, offTrack: false },
};

export function classifyMeshSurface(meshName: string): TrackSurfaceId {
  const n = meshName.toLowerCase();
  if (n.includes("kerb")) return "kerb";
  if (n.includes("gravel")) return "gravel";
  if (n.includes("grass")) return "grass";
  if (n.includes("mud")) return "mud";
  if (n.includes("dirt")) return "dirt";
  if (n.includes("snow")) return "snow";
  if (n.includes("ice")) return "ice";
  if (n.includes("concrete")) return "concrete";
  return "asphalt";
}
