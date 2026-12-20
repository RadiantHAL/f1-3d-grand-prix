import * as THREE from "three";

export type TimeOfDay = "day" | "sunrise" | "sunset" | "twilight" | "night";

interface LightingPreset {
  sunColor: number;
  sunIntensity: number;
  sunPos: [number, number, number];
  hemiSky: number;
  hemiGround: number;
  hemiIntensity: number;
  floodlightIntensity: number;
}

const PRESETS: Record<TimeOfDay, LightingPreset> = {
  day: { sunColor: 0xfff8eb, sunIntensity: 2.2, sunPos: [200, 320, 180], hemiSky: 0x9ec5fe, hemiGround: 0x2f3c2e, hemiIntensity: 0.9, floodlightIntensity: 0.0 },
  sunrise: { sunColor: 0xffb37a, sunIntensity: 1.7, sunPos: [-320, 75, 140], hemiSky: 0x8094c2, hemiGround: 0x3b2c24, hemiIntensity: 0.65, floodlightIntensity: 1.2 },
  sunset: { sunColor: 0xff8a4c, sunIntensity: 1.6, sunPos: [320, 68, -140], hemiSky: 0x7078a8, hemiGround: 0x36241e, hemiIntensity: 0.6, floodlightIntensity: 2.2 },
  twilight: { sunColor: 0x6f84c2, sunIntensity: 0.55, sunPos: [160, 42, -260], hemiSky: 0x2c3b64, hemiGround: 0x181c22, hemiIntensity: 0.45, floodlightIntensity: 4.5 },
  night: { sunColor: 0x8ea4d2, sunIntensity: 0.25, sunPos: [100, 180, 100], hemiSky: 0x172138, hemiGround: 0x0c0e14, hemiIntensity: 0.3, floodlightIntensity: 8.0 },
};

export class TrackLighting {
  private floodlights: THREE.PointLight[] = [];

  public attachFloodlights(scene: THREE.Scene, anchors: Array<[number, number, number]>, maxLights = 12): void {
    this.dispose(scene);
    const step = Math.max(1, Math.ceil(anchors.length / maxLights));
    for (let i = 0; i < anchors.length; i += step) {
      const [x, y, z] = anchors[i];
      const light = new THREE.PointLight(0xfff4e0, 0, 140, 1.5);
      light.position.set(x, y + 14, z);
      scene.add(light);
      this.floodlights.push(light);
    }
  }

  public apply(tod: TimeOfDay, sun?: THREE.DirectionalLight, hemi?: THREE.HemisphereLight): void {
    const p = PRESETS[tod];
    if (sun) {
      sun.color.setHex(p.sunColor);
      sun.intensity = p.sunIntensity;
      sun.position.set(...p.sunPos);
    }
    if (hemi) {
      hemi.color.setHex(p.hemiSky);
      hemi.groundColor.setHex(p.hemiGround);
      hemi.intensity = p.hemiIntensity;
    }
    for (const fl of this.floodlights) {
      fl.intensity = p.floodlightIntensity;
      fl.visible = p.floodlightIntensity > 0;
    }
  }

  public dispose(scene: THREE.Scene): void {
    for (const fl of this.floodlights) scene.remove(fl);
    this.floodlights = [];
  }
}
