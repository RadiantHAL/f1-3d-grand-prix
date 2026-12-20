import { TrackCollision, type GroundHit } from "./TrackCollision";
import { DEFAULT_SURFACES, type TrackSurfaceConfig } from "./TrackSurfaces";
import { TrackWeather } from "./TrackWeather";

export interface WheelGroundSample {
  hit: GroundHit;
  surface: TrackSurfaceConfig;
  effectiveGrip: number;
}

export class TrackPhysics {
  constructor(
    private readonly collision: TrackCollision,
    private readonly weather: TrackWeather,
    private readonly surfaces: Record<string, TrackSurfaceConfig> = DEFAULT_SURFACES
  ) {}

  public sampleWheel(x: number, y: number, z: number): WheelGroundSample | null {
    const hit = this.collision.queryGround(x, y, z);
    if (!hit) return null;
    const surface = this.surfaces[hit.surface] ?? DEFAULT_SURFACES.asphalt;
    const effectiveGrip = surface.grip * this.weather.gripMultiplier(surface.wetnessResponse);
    return { hit, surface, effectiveGrip };
  }
}
