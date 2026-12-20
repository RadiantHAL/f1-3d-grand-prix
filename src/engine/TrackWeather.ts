import * as THREE from "three";

export type WeatherKind =
  | "sunny"
  | "cloudy"
  | "overcast"
  | "light_rain"
  | "heavy_rain"
  | "thunderstorm"
  | "fog"
  | "snow"
  | "ice";

export interface WeatherState {
  kind: WeatherKind;
  wetness: number; // 0..1
  puddleIntensity: number; // 0..1
  reflectivity: number; // 0..1
  rainIntensity: number; // 0..1
  rubberVisibility: number; // 0..1
}

const WEATHER_PRESETS: Record<WeatherKind, WeatherState> = {
  sunny: { kind: "sunny", wetness: 0.0, puddleIntensity: 0.0, reflectivity: 0.08, rainIntensity: 0.0, rubberVisibility: 1.0 },
  cloudy: { kind: "cloudy", wetness: 0.05, puddleIntensity: 0.0, reflectivity: 0.12, rainIntensity: 0.0, rubberVisibility: 0.95 },
  overcast: { kind: "overcast", wetness: 0.12, puddleIntensity: 0.0, reflectivity: 0.18, rainIntensity: 0.0, rubberVisibility: 0.90 },
  light_rain: { kind: "light_rain", wetness: 0.55, puddleIntensity: 0.25, reflectivity: 0.55, rainIntensity: 0.45, rubberVisibility: 0.65 },
  heavy_rain: { kind: "heavy_rain", wetness: 0.92, puddleIntensity: 0.78, reflectivity: 0.85, rainIntensity: 0.90, rubberVisibility: 0.35 },
  thunderstorm: { kind: "thunderstorm", wetness: 1.0, puddleIntensity: 1.0, reflectivity: 0.92, rainIntensity: 1.0, rubberVisibility: 0.25 },
  fog: { kind: "fog", wetness: 0.25, puddleIntensity: 0.05, reflectivity: 0.28, rainIntensity: 0.05, rubberVisibility: 0.85 },
  snow: { kind: "snow", wetness: 0.35, puddleIntensity: 0.0, reflectivity: 0.32, rainIntensity: 0.6, rubberVisibility: 0.20 },
  ice: { kind: "ice", wetness: 0.40, puddleIntensity: 0.15, reflectivity: 0.88, rainIntensity: 0.0, rubberVisibility: 0.15 },
};

export class TrackWeather {
  public state: WeatherState = { ...WEATHER_PRESETS.sunny };

  public apply(kind: WeatherKind, root: THREE.Object3D): WeatherState {
    this.state = { ...WEATHER_PRESETS[kind] };
    root.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (!mesh.isMesh) return;
      const n = mesh.name.toLowerCase();
      if (!n.includes("asphalt") && !n.includes("pitlane") && !n.includes("kerb")) return;
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const m of mats) {
        if (m instanceof THREE.MeshStandardMaterial) {
          m.roughness = THREE.MathUtils.lerp(0.82, 0.12, this.state.wetness);
          m.metalness = THREE.MathUtils.lerp(0.0, 0.22, this.state.reflectivity);
          m.envMapIntensity = THREE.MathUtils.lerp(0.8, 1.8, this.state.reflectivity);
          m.needsUpdate = true;
        }
      }
    });
    return this.state;
  }

  public gripMultiplier(wetnessResponse: number): number {
    return Math.max(0.42, 1.0 - this.state.wetness * wetnessResponse);
  }
}
