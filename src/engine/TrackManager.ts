import * as THREE from "three";
import { TrackLighting, type TimeOfDay } from "./TrackLighting";
import { loadTrackPackage, type LoadedTrack } from "./TrackLoader";
import { TrackPhysics } from "./TrackPhysics";
import { TrackWeather, type WeatherKind } from "./TrackWeather";

export class TrackManager {
  public current: LoadedTrack | null = null;
  public readonly weather = new TrackWeather();
  public readonly lighting = new TrackLighting();
  public physics: TrackPhysics | null = null;

  constructor(private readonly scene: THREE.Scene) {}

  public async load(baseUrl: string, trackId: string, propsBase = "/models/props"): Promise<LoadedTrack> {
    this.dispose();
    const loaded = await loadTrackPackage(baseUrl, trackId, this.scene, propsBase);
    this.current = loaded;
    this.physics = new TrackPhysics(loaded.collision, this.weather);
    this.lighting.attachFloodlights(this.scene, loaded.floodlightAnchors);
    return loaded;
  }

  public setWeather(kind: WeatherKind): void {
    if (!this.current) return;
    this.weather.apply(kind, this.current.visual);
  }

  public setTimeOfDay(tod: TimeOfDay, sun?: THREE.DirectionalLight, hemi?: THREE.HemisphereLight): void {
    this.lighting.apply(tod, sun, hemi);
  }

  public update(playerPos: THREE.Vector3): void {
    this.current?.chunks?.update(playerPos);
  }

  public dispose(): void {
    if (!this.current) return;
    this.current.chunks?.dispose();
    this.lighting.dispose(this.scene);
    this.scene.remove(this.current.visual);
    this.scene.remove(this.current.collisionRoot);
    this.scene.remove(this.current.propsGroup);
    this.current = null;
    this.physics = null;
  }
}
