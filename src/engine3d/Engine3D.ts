import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { InputManager } from "./InputManager";

export type GraphicsQuality = "low" | "medium" | "high";

export function detectMobileOrLowEnd(): boolean {
  if (typeof window === "undefined") return false;
  const isTouch =
    window.matchMedia?.("(hover: none) and (pointer: coarse)")?.matches ||
    "ontouchstart" in window ||
    (navigator.maxTouchPoints ?? 0) > 0;
  const smallViewport = Math.min(window.innerWidth, window.innerHeight) <= 520;
  const lowCores =
    typeof navigator.hardwareConcurrency === "number" &&
    navigator.hardwareConcurrency <= 4;
  const devMem = (navigator as Navigator & { deviceMemory?: number }).deviceMemory;
  const lowMem = typeof devMem === "number" && devMem <= 4;
  return (isTouch && smallViewport) || lowMem || (isTouch && lowCores);
}

export interface EngineConfig {
  skyColor?: number;
  fogNear?: number;
  fogFar?: number;
  fov?: number;
  shadowArea?: number;
}

export interface EnvironmentPreset {
  skyColor: number;
  fogNear: number;
  fogFar: number;
  hemiSkyColor: number;
  hemiGroundColor: number;
  hemiIntensity: number;
  sunColor: number;
  sunIntensity: number;
  sunPos?: [number, number, number];
  exposure?: number;
}

export interface Game3D {
  init(engine: Engine3D): void;
  update(dt: number, input: InputManager, engine: Engine3D): void;
}

export class Engine3D {
  public readonly renderer: THREE.WebGLRenderer;
  public readonly scene: THREE.Scene;
  public readonly camera: THREE.PerspectiveCamera;
  public readonly input: InputManager;
  public postProcessingEnabled = true;
  public graphicsQuality: GraphicsQuality = "high";
  public readonly isMobileDevice: boolean;
  public currentFps = 60;
  private readonly composer: EffectComposer;
  private readonly bloomPass: UnrealBloomPass;
  private readonly envTex: THREE.Texture;
  private readonly hemiLight: THREE.HemisphereLight;
  private readonly sunLight: THREE.DirectionalLight;

  private lastTime = 0;
  private rafId = 0;
  private game: Game3D | null = null;

  constructor(canvas: HTMLCanvasElement, config: EngineConfig = {}) {
    const skyColor = config.skyColor ?? 0x8bb6e6;
    const fogNear = config.fogNear ?? 90;
    const fogFar = config.fogFar ?? 320;
    const fov = config.fov ?? 62;
    const shadowArea = config.shadowArea ?? 230;

    this.isMobileDevice = detectMobileOrLowEnd();
    if (typeof document !== "undefined" && document.body && this.isMobileDevice) {
      document.body.dataset.mobile = "1";
    }
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: !this.isMobileDevice,
      powerPreference: this.isMobileDevice ? "default" : "high-performance",
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, this.isMobileDevice ? 0.8 : 2));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.shadowMap.enabled = !this.isMobileDevice;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.86;
    if (this.isMobileDevice) {
      this.graphicsQuality = "low";
    }
    try {
      const savedQ = localStorage.getItem("f1_graphics_quality");
      if (savedQ === "low" || savedQ === "medium" || savedQ === "high") {
        this.graphicsQuality = savedQ;
      }
    } catch {
      // ignore storage errors
    }
    this.setGraphicsQuality(this.graphicsQuality);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(skyColor);
    this.scene.fog = new THREE.Fog(skyColor, fogNear, fogFar);
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environment = this.envTex;
    this.scene.environmentIntensity = 0.65;
    pmrem.dispose();

    this.camera = new THREE.PerspectiveCamera(
      fov,
      window.innerWidth / window.innerHeight,
      0.3,
      1000
    );

    this.hemiLight = new THREE.HemisphereLight(0xdbeafe, 0x2d5a27, 0.58);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xfffbeb, 1.25);
    this.sunLight.position.set(120, 160, 90);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(2048, 2048);
    this.sunLight.shadow.camera.near = 10;
    this.sunLight.shadow.camera.far = 550;
    this.sunLight.shadow.camera.left = -shadowArea;
    this.sunLight.shadow.camera.right = shadowArea;
    this.sunLight.shadow.camera.top = shadowArea;
    this.sunLight.shadow.camera.bottom = -shadowArea;
    this.sunLight.shadow.bias = -0.0004;
    this.sunLight.shadow.normalBias = 0.04;
    this.scene.add(this.sunLight);

    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(window.innerWidth, window.innerHeight),
      0.18,
      0.35,
      0.94
    );
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(new OutputPass());

    this.input = new InputManager();
    window.addEventListener("resize", this.onResize);
  }

  public setEnvironment(env: EnvironmentPreset): void {
    this.scene.background = new THREE.Color(env.skyColor);
    this.scene.fog = new THREE.Fog(env.skyColor, env.fogNear, env.fogFar);
    this.hemiLight.color.setHex(env.hemiSkyColor);
    this.hemiLight.groundColor.setHex(env.hemiGroundColor);
    this.hemiLight.intensity = env.hemiIntensity * 0.76;
    this.sunLight.color.setHex(env.sunColor);
    this.sunLight.intensity = env.sunIntensity * 0.76;
    if (env.sunPos) {
      this.sunLight.position.set(env.sunPos[0], env.sunPos[1], env.sunPos[2]);
    }
    this.renderer.toneMappingExposure = (env.exposure ?? 1.0) * 0.82;
  }

  private onResize = (): void => {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    this.composer.setSize(w, h);
    this.bloomPass.setSize(w, h);
  };

  public setGraphicsQuality(quality: GraphicsQuality): void {
    this.graphicsQuality = quality;
    const dpr = typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1;
    if (quality === "low") {
      this.renderer.setPixelRatio(Math.min(dpr, this.isMobileDevice ? 1.0 : 0.9));
      this.renderer.shadowMap.enabled = false;
      if (this.sunLight) this.sunLight.castShadow = false;
      this.postProcessingEnabled = false;
    } else if (quality === "medium") {
      this.renderer.setPixelRatio(Math.min(dpr, this.isMobileDevice ? 1.25 : 1.25));
      this.renderer.shadowMap.enabled = !this.isMobileDevice;
      this.renderer.shadowMap.type = THREE.PCFShadowMap;
      if (this.sunLight) {
        this.sunLight.castShadow = !this.isMobileDevice;
        this.sunLight.shadow.mapSize.set(1024, 1024);
      }
      this.postProcessingEnabled = false;
    } else {
      this.renderer.setPixelRatio(Math.min(dpr, this.isMobileDevice ? 1.5 : 2));
      this.renderer.shadowMap.enabled = !this.isMobileDevice;
      this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      if (this.sunLight) {
        this.sunLight.castShadow = !this.isMobileDevice;
        this.sunLight.shadow.mapSize.set(this.isMobileDevice ? 1024 : 2048, this.isMobileDevice ? 1024 : 2048);
      }
      this.postProcessingEnabled = !this.isMobileDevice;
    }
    this.renderer.shadowMap.needsUpdate = true;
    if (typeof document !== "undefined" && document.body) {
      document.body.dataset.gfxPreset = quality;
    }
    try {
      if (typeof localStorage !== "undefined") {
        localStorage.setItem("f1_graphics_quality", quality);
      }
    } catch {
      // ignore storage errors
    }
  }

  public run(game: Game3D): void {
    this.game = game;
    this.game.init(this);
    this.lastTime = performance.now();
    this.rafId = requestAnimationFrame(this.loop);
  }

  private errorCount = 0;

  private loop = (now: number): void => {
    // Schedule first so a thrown error in one frame can never freeze the game for good.
    this.rafId = requestAnimationFrame(this.loop);
    const dt = Math.min(Math.max((now - this.lastTime) / 1000, 0.001), 0.05);
    this.lastTime = now;
    this.currentFps = this.currentFps * 0.92 + (1 / dt) * 0.08;

    try {
      if (this.game) {
        this.game.update(dt, this.input, this);
      }
    } catch (err) {
      // Log a bounded number of times to avoid flooding the console at 60 fps.
      if (this.errorCount++ < 5) console.error("[Engine3D] update error (frame skipped):", err);
    }

    this.input.endFrame();
    try {
      if (this.postProcessingEnabled) {
        this.composer.render();
      } else {
        this.renderer.render(this.scene, this.camera);
      }
    } catch (err) {
      if (this.errorCount++ < 5) console.error("[Engine3D] render error (frame skipped):", err);
    }
  };

  public dispose(): void {
    cancelAnimationFrame(this.rafId);
    window.removeEventListener("resize", this.onResize);
    this.input.dispose();
    this.envTex.dispose();
    this.composer.dispose();
    this.renderer.dispose();
  }
}
