import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { InputManager } from "./InputManager";

export type GraphicsQuality = "low" | "medium" | "high";
export type FrameCapMode = "auto" | "60" | "120";

export interface EnginePerfStats {
  fps: number;
  avgFps: number;
  frameTimeMs: number;
  drawCalls: number;
  dpr: number;
  targetFps: number;
  lodScale: number;
}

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
  public postProcessingEnabled = false;
  public graphicsQuality: GraphicsQuality = "medium";
  public readonly isMobileDevice: boolean;
  public currentFps = 60;
  public frameCapMode: FrameCapMode = "auto";
  public lodScale = 1.0;
  private readonly composer: EffectComposer;
  private readonly bloomPass: UnrealBloomPass;
  private readonly envTex: THREE.Texture;
  private readonly hemiLight: THREE.HemisphereLight;
  private readonly sunLight: THREE.DirectionalLight;
  private readonly defaultShadowArea: number;
  private baseDprCap = 1.5;
  private adaptiveDprOffset = 0;
  private detectedRefreshHz = 60;
  private refreshSamples: number[] = [];
  private fpsRing: number[] = [];
  private lowFpsAccum = 0;
  private highFpsAccum = 0;
  private isPausedOrMenu = true;
  private lastPacedTime = 0;
  private resizeTimer: ReturnType<typeof setTimeout> | null = null;
  private lastShadowUpdate = 0;

  private lastTime = 0;
  private rafId = 0;
  private game: Game3D | null = null;

  constructor(canvas: HTMLCanvasElement, config: EngineConfig = {}) {
    const skyColor = config.skyColor ?? 0x8bb6e6;
    const fogNear = config.fogNear ?? 90;
    const fogFar = config.fogFar ?? 320;
    const fov = config.fov ?? 62;
    const shadowArea = config.shadowArea ?? 230;
    this.defaultShadowArea = shadowArea;

    this.isMobileDevice = detectMobileOrLowEnd();
    if (typeof document !== "undefined" && document.body && this.isMobileDevice) {
      document.body.dataset.mobile = "1";
    }
    const nativeDpr = typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1;
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: !this.isMobileDevice || nativeDpr < 1.25,
      powerPreference: "high-performance",
    });
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = this.isMobileDevice ? THREE.BasicShadowMap : THREE.PCFShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.86;

    try {
      const savedQ = localStorage.getItem("f1_graphics_quality");
      if (savedQ === "low" || savedQ === "medium" || savedQ === "high") {
        this.graphicsQuality = savedQ;
      }
      const savedCap = localStorage.getItem("f1_frame_cap");
      if (savedCap === "auto" || savedCap === "60" || savedCap === "120") {
        this.frameCapMode = savedCap;
      }
    } catch {
      // ignore storage errors
    }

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
    this.sunLight.shadow.mapSize.set(1024, 1024);
    this.sunLight.shadow.camera.near = 10;
    this.sunLight.shadow.camera.far = 360;
    this.sunLight.shadow.camera.left = -72;
    this.sunLight.shadow.camera.right = 72;
    this.sunLight.shadow.camera.top = 72;
    this.sunLight.shadow.camera.bottom = -72;
    this.sunLight.shadow.bias = -0.0005;
    this.sunLight.shadow.normalBias = 0.04;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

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

    this.setGraphicsQuality(this.graphicsQuality);

    this.input = new InputManager();
    window.addEventListener("resize", this.onResize);
    window.addEventListener("orientationchange", this.onOrientationChange);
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

  private onOrientationChange = (): void => {
    this.onResize();
    if (this.resizeTimer) clearTimeout(this.resizeTimer);
    this.resizeTimer = setTimeout(() => this.onResize(), 120);
  };

  private onResize = (): void => {
    const w = Math.max(1, window.innerWidth);
    const h = Math.max(1, window.innerHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    this.composer.setSize(w, h);
    this.bloomPass.setSize(w, h);
    if (this.resizeTimer) clearTimeout(this.resizeTimer);
    this.resizeTimer = setTimeout(() => {
      const rw = Math.max(1, window.innerWidth);
      const rh = Math.max(1, window.innerHeight);
      this.camera.aspect = rw / rh;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(rw, rh);
      this.composer.setSize(rw, rh);
      this.bloomPass.setSize(rw, rh);
    }, 120);
  };

  public setFrameCapMode(mode: FrameCapMode): void {
    this.frameCapMode = mode;
    this.lowFpsAccum = 0;
    this.highFpsAccum = 0;
    try {
      if (typeof localStorage !== "undefined") {
        localStorage.setItem("f1_frame_cap", mode);
      }
    } catch {
      // ignore storage errors
    }
  }

  public getFrameCapMode(): FrameCapMode {
    return this.frameCapMode;
  }

  public setPausedState(pausedOrMenu: boolean): void {
    this.isPausedOrMenu = pausedOrMenu;
    if (pausedOrMenu) {
      this.lowFpsAccum = 0;
      this.highFpsAccum = 0;
    }
  }

  public prewarmScene(): void {
    try {
      this.renderer.compile(this.scene, this.camera);
    } catch {
      // ignore WebGL compile edge cases on older drivers
    }
  }

  public updateShadowTarget(x: number, y: number, z: number): void {
    if (!this.sunLight.castShadow || this.graphicsQuality !== "medium") return;
    const now = performance.now();
    if (now - this.lastShadowUpdate < 80) return;
    this.lastShadowUpdate = now;
    this.sunLight.target.position.set(x, y, z);
    this.sunLight.position.set(x + 60, y + 95, z + 45);
    this.sunLight.target.updateMatrixWorld();
  }

  public getTargetFps(): number {
    return this.frameCapMode === "auto" ? this.detectedRefreshHz : Number(this.frameCapMode);
  }

  public getPerfStats(): EnginePerfStats {
    const avg =
      this.fpsRing.length > 0
        ? this.fpsRing.reduce((a, b) => a + b, 0) / this.fpsRing.length
        : this.currentFps;
    return {
      fps: Math.round(this.currentFps),
      avgFps: Math.round(avg),
      frameTimeMs: avg > 0 ? Number((1000 / avg).toFixed(1)) : 16.7,
      drawCalls: this.renderer.info.render.calls,
      dpr: Number(this.renderer.getPixelRatio().toFixed(2)),
      targetFps: this.getTargetFps(),
      lodScale: this.lodScale,
    };
  }

  private applyEffectiveDpr(): void {
    const dprFloor = this.isMobileDevice ? 0.85 : 1.0;
    const target = Math.max(dprFloor, Math.min(this.baseDprCap, this.baseDprCap + this.adaptiveDprOffset));
    if (Math.abs(this.renderer.getPixelRatio() - target) >= 0.04) {
      this.renderer.setPixelRatio(target);
      this.renderer.setSize(window.innerWidth, window.innerHeight);
    }
  }

  public setGraphicsQuality(quality: GraphicsQuality): void {
    this.graphicsQuality = quality;
    const dpr = typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1;
    this.adaptiveDprOffset = 0;
    this.lowFpsAccum = 0;
    this.highFpsAccum = 0;

    if (quality === "low") {
      this.baseDprCap = Math.min(dpr, this.isMobileDevice ? 1.0 : 0.9);
      this.renderer.setPixelRatio(this.baseDprCap);
      this.renderer.shadowMap.enabled = false;
      this.sunLight.castShadow = false;
      this.postProcessingEnabled = false;
      this.lodScale = 0.72;
    } else if (quality === "medium") {
      // Calibrated universal default: DPR capped 1.0–1.5 (never 3× Retina), single 1024 shadow tracking player
      this.baseDprCap = Math.min(dpr, this.isMobileDevice ? 1.25 : 1.5);
      this.renderer.setPixelRatio(this.baseDprCap);
      this.renderer.shadowMap.enabled = true;
      this.renderer.shadowMap.type = this.isMobileDevice ? THREE.BasicShadowMap : THREE.PCFShadowMap;
      this.sunLight.castShadow = true;
      this.sunLight.shadow.mapSize.set(1024, 1024);
      this.sunLight.shadow.camera.left = -72;
      this.sunLight.shadow.camera.right = 72;
      this.sunLight.shadow.camera.top = 72;
      this.sunLight.shadow.camera.bottom = -72;
      this.sunLight.shadow.camera.far = 320;
      this.sunLight.shadow.camera.updateProjectionMatrix();
      this.postProcessingEnabled = false;
      this.lodScale = this.isMobileDevice ? 0.85 : 1.0;
    } else {
      this.baseDprCap = Math.min(dpr, this.isMobileDevice ? 1.5 : 2.0);
      this.renderer.setPixelRatio(this.baseDprCap);
      this.renderer.shadowMap.enabled = !this.isMobileDevice;
      this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      this.sunLight.castShadow = !this.isMobileDevice;
      this.sunLight.shadow.mapSize.set(this.isMobileDevice ? 1024 : 2048, this.isMobileDevice ? 1024 : 2048);
      this.sunLight.shadow.camera.left = -this.defaultShadowArea;
      this.sunLight.shadow.camera.right = this.defaultShadowArea;
      this.sunLight.shadow.camera.top = this.defaultShadowArea;
      this.sunLight.shadow.camera.bottom = -this.defaultShadowArea;
      this.sunLight.shadow.camera.far = 550;
      this.sunLight.shadow.camera.updateProjectionMatrix();
      this.postProcessingEnabled = !this.isMobileDevice;
      this.lodScale = 1.0;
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
    const now = performance.now();
    this.lastTime = now;
    this.lastPacedTime = now;
    this.rafId = requestAnimationFrame(this.loop);
  }

  private errorCount = 0;

  private loop = (now: number): void => {
    // Schedule first so a thrown error in one frame can never freeze the game for good.
    this.rafId = requestAnimationFrame(this.loop);
    if (document.hidden) {
      this.lastTime = now;
      return;
    }
    // Optional 60 FPS cap pacing on 120Hz ProMotion / high-refresh displays
    if (this.frameCapMode === "60" && now - this.lastPacedTime < 15.6) {
      return;
    }
    this.lastPacedTime = now;

    const rawDt = (now - this.lastTime) / 1000;
    const dt = Math.min(Math.max(rawDt, 0.001), 0.05);
    this.lastTime = now;
    const instFps = 1 / dt;
    this.currentFps = this.currentFps * 0.9 + instFps * 0.1;

    // Adaptive refresh tier detection & rolling 30-frame FPS governor (active gameplay only)
    if (!this.isPausedOrMenu && rawDt > 0.001 && rawDt < 0.08) {
      if (this.refreshSamples.length < 60) {
        this.refreshSamples.push(rawDt);
        if (this.refreshSamples.length === 60) {
          const sorted = [...this.refreshSamples].sort((a, b) => a - b);
          const median = sorted[30];
          this.detectedRefreshHz = median < 0.011 ? 120 : 60;
        }
      }
      this.fpsRing.push(instFps);
      if (this.fpsRing.length > 30) this.fpsRing.shift();

      if (this.fpsRing.length >= 24) {
        const avgFps = this.fpsRing.reduce((a, b) => a + b, 0) / this.fpsRing.length;
        const target = this.getTargetFps();
        if (avgFps < target * 0.90) {
          this.lowFpsAccum += dt;
          this.highFpsAccum = 0;
          if (this.lowFpsAccum >= 2.0) {
            this.lowFpsAccum = 0;
            const minOffset = (this.isMobileDevice ? 0.85 : 1.0) - this.baseDprCap;
            if (this.adaptiveDprOffset > minOffset) {
              this.adaptiveDprOffset = Math.max(minOffset, Number((this.adaptiveDprOffset - 0.1).toFixed(2)));
              this.applyEffectiveDpr();
            }
            this.lodScale = Math.max(0.72, this.lodScale - 0.1);
          }
        } else if (avgFps >= target * 0.97) {
          this.highFpsAccum += dt;
          this.lowFpsAccum = 0;
          if (this.highFpsAccum >= 5.0 && this.adaptiveDprOffset < 0) {
            this.highFpsAccum = 0;
            this.adaptiveDprOffset = Math.min(0, Number((this.adaptiveDprOffset + 0.1).toFixed(2)));
            this.applyEffectiveDpr();
            this.lodScale = Math.min(1.0, this.lodScale + 0.1);
          }
        } else {
          this.lowFpsAccum = Math.max(0, this.lowFpsAccum - dt * 0.5);
          this.highFpsAccum = 0;
        }
      }
    }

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
    if (this.resizeTimer) clearTimeout(this.resizeTimer);
    window.removeEventListener("resize", this.onResize);
    window.removeEventListener("orientationchange", this.onOrientationChange);
    this.input.dispose();
    this.envTex.dispose();
    this.composer.dispose();
    this.renderer.dispose();
  }
}
