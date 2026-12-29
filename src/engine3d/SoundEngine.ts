import { Howl, Howler } from "howler";

export type F1EngineSoundMode = "v6_hybrid" | "v8";

const F1_ENGINE_STORAGE_KEY = "f1_engine_sound_mode";

export class SoundEngine {
  private ctx: AudioContext | null = null;
  private limiter: DynamicsCompressorNode | null = null;
  private masterGain: GainNode | null = null;
  private masterVolume = 1.0;
  private pauseTimer: ReturnType<typeof setTimeout> | null = null;
  private audioPaused = false;

  private oscMain: OscillatorNode | null = null;
  private oscSub: OscillatorNode | null = null;
  private oscHarm: OscillatorNode | null = null;
  private filter: BiquadFilterNode | null = null;
  private harmFilter: BiquadFilterNode | null = null;
  private engineGain: GainNode | null = null;
  private harmGain: GainNode | null = null;
  private oscErs: OscillatorNode | null = null;
  private oscErsHarm: OscillatorNode | null = null;
  private ersGain: GainNode | null = null;
  private engineProfile: string = "f1_v6_hybrid";
  private readonly clips = new Map<string, Howl>();
  public muted = false;
  public lightweightMode = false;
  public f1EngineMode: F1EngineSoundMode = "v6_hybrid";

  constructor() {
    try {
      const saved =
        typeof localStorage !== "undefined" ? localStorage.getItem(F1_ENGINE_STORAGE_KEY) : null;
      if (saved === "v8" || saved === "v6_hybrid") {
        this.f1EngineMode = saved;
      }
    } catch {
      // Ignore storage access errors in headless/sandbox environments
    }
    if (typeof window !== "undefined") {
      const onFirstGesture = () => {
        this.unlock();
        if (this.ctx && !this.audioPaused && this.ctx.state === "suspended") {
          void this.ctx.resume();
        }
      };
      window.addEventListener("pointerdown", onFirstGesture, { passive: true });
      window.addEventListener("touchstart", onFirstGesture, { passive: true });
    }
  }

  public setF1EngineMode(mode: F1EngineSoundMode): void {
    this.f1EngineMode = mode;
    try {
      if (typeof localStorage !== "undefined") {
        localStorage.setItem(F1_ENGINE_STORAGE_KEY, mode);
      }
    } catch {
      // Ignore storage errors
    }
    if (this.engineProfile === "f1_v6_hybrid" || this.engineProfile === "f1_v8") {
      this.setEngineProfile(mode === "v8" ? "f1_v8" : "f1_v6_hybrid");
    }
  }

  public setLightweightMode(enabled: boolean): void {
    this.lightweightMode = enabled;
    if (this.harmGain && this.ctx && enabled) {
      this.harmGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.03);
    }
  }

  public setEngineProfile(profile: string): void {
    this.engineProfile = profile;
    if (!this.oscMain || !this.oscSub) return;
    if (profile === "f1_v8") {
      // Iconic naturally aspirated 2.4L F1 V8 (~18,000 RPM scream)
      this.oscMain.type = "sawtooth";
      this.oscSub.type = "sawtooth";
      if (this.oscHarm) this.oscHarm.type = "square";
    } else if (profile === "nascar_v8") {
      // Deep, raw pushrod V8 stock car thunder
      this.oscMain.type = "sawtooth";
      this.oscSub.type = "square";
      if (this.oscHarm) this.oscHarm.type = "sawtooth";
    } else if (profile === "f2_v6_turbo") {
      // Crisp, raspy high-revving V6 junior formula
      this.oscMain.type = "sawtooth";
      this.oscSub.type = "triangle";
      if (this.oscHarm) this.oscHarm.type = "sawtooth";
    } else if (profile === "formula_e_ev") {
      // Pure electric dual-motor inverter whine
      this.oscMain.type = "sine";
      this.oscSub.type = "triangle";
      if (this.oscHarm) this.oscHarm.type = "sine";
    } else if (profile === "gt_v8") {
      // Deep, muscular Motorsport V8
      this.oscMain.type = "sawtooth";
      this.oscSub.type = "square";
      if (this.oscHarm) this.oscHarm.type = "sawtooth";
    } else if (profile === "rally_groupb_i5") {
      this.oscMain.type = "sawtooth";
      this.oscSub.type = "square";
      if (this.oscHarm) this.oscHarm.type = "triangle";
    } else {
      // Modern F1 1.6L V6 Turbo Hybrid & others
      this.oscMain.type = "sawtooth";
      this.oscSub.type = "triangle";
      if (this.oscHarm) this.oscHarm.type = "sawtooth";
    }
  }

  private outputNode(): AudioNode | null {
    return this.limiter ?? this.masterGain ?? this.ctx?.destination ?? null;
  }

  public unlock(): void {
    if (this.ctx) {
      if (!this.audioPaused && this.ctx.state === "suspended") {
        void this.ctx.resume();
      }
      return;
    }

    const AudioCtx = window.AudioContext;
    if (!AudioCtx) return;

    this.ctx = new AudioCtx();
    // Soft-clipping DynamicsCompressor limiter -> masterGain -> destination
    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.value = this.muted || this.audioPaused ? 0 : this.masterVolume;

    this.limiter = this.ctx.createDynamicsCompressor();
    this.limiter.threshold.value = -10;
    this.limiter.knee.value = 18;
    this.limiter.ratio.value = 8;
    this.limiter.attack.value = 0.003;
    this.limiter.release.value = 0.08;

    this.limiter.connect(this.masterGain);
    this.masterGain.connect(this.ctx.destination);

    this.oscMain = this.ctx.createOscillator();
    this.oscSub = this.ctx.createOscillator();
    this.filter = this.ctx.createBiquadFilter();
    this.engineGain = this.ctx.createGain();

    this.oscMain.type = "sawtooth";
    this.oscSub.type = "triangle";
    this.filter.type = "lowpass";
    this.filter.frequency.value = 650;
    this.filter.Q.value = 1.4;
    this.engineGain.gain.value = 0;

    this.oscMain.connect(this.filter);
    this.oscSub.connect(this.filter);
    this.filter.connect(this.engineGain);
    this.engineGain.connect(this.limiter);

    // Metallic harmonic overtone / resonance layer (auto-muted in mobile lightweight mode)
    this.oscHarm = this.ctx.createOscillator();
    this.harmFilter = this.ctx.createBiquadFilter();
    this.harmGain = this.ctx.createGain();
    this.oscHarm.type = "sawtooth";
    this.harmFilter.type = "bandpass";
    this.harmFilter.frequency.value = 1200;
    this.harmFilter.Q.value = 2.6;
    this.harmGain.gain.value = 0;
    this.oscHarm.connect(this.harmFilter);
    this.harmFilter.connect(this.harmGain);
    this.harmGain.connect(this.limiter);

    // Electric MGU-K / ERS / Turbo spool & regen harvest whine layer
    this.oscErs = this.ctx.createOscillator();
    this.oscErsHarm = this.ctx.createOscillator();
    this.ersGain = this.ctx.createGain();
    this.oscErs.type = "sine";
    this.oscErsHarm.type = "triangle";
    this.ersGain.gain.value = 0;
    this.oscErs.connect(this.ersGain);
    this.oscErsHarm.connect(this.ersGain);
    this.ersGain.connect(this.limiter);

    this.oscMain.start();
    this.oscSub.start();
    this.oscHarm.start();
    this.oscErs.start();
    this.oscErsHarm.start();
    this.setEngineProfile(this.engineProfile);
  }

  /** Smoothly ramp master gain down (~50ms) and suspend AudioContext on ESC Pause / tab blur. */
  public pauseAudio(): void {
    this.audioPaused = true;
    if (this.pauseTimer !== null) {
      clearTimeout(this.pauseTimer);
      this.pauseTimer = null;
    }
    this.clips.forEach((h) => {
      try {
        if (h.playing()) h.pause();
      } catch {
        // Ignore clip pause error
      }
    });
    if (!this.ctx || !this.masterGain) return;
    const t = this.ctx.currentTime;
    this.masterGain.gain.cancelScheduledValues(t);
    this.masterGain.gain.setValueAtTime(Math.max(0.0001, this.masterGain.gain.value), t);
    this.masterGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.05);
    this.engineGain?.gain.setTargetAtTime(0, t, 0.015);
    this.harmGain?.gain.setTargetAtTime(0, t, 0.015);
    this.ersGain?.gain.setTargetAtTime(0, t, 0.015);
    this.pauseTimer = setTimeout(() => {
      this.pauseTimer = null;
      if (this.audioPaused && this.ctx && this.ctx.state === "running") {
        void this.ctx.suspend().catch(() => {});
      }
    }, 60);
  }

  /** Smoothly resume AudioContext and fade master gain back in (~60ms). */
  public resumeAudio(): void {
    this.audioPaused = false;
    if (this.pauseTimer !== null) {
      clearTimeout(this.pauseTimer);
      this.pauseTimer = null;
    }
    if (!this.ctx || !this.masterGain) return;
    if (this.ctx.state === "suspended") {
      void this.ctx.resume().catch(() => {});
    }
    const target = this.muted ? 0.0001 : Math.max(0.0001, this.masterVolume);
    const t = this.ctx.currentTime;
    this.masterGain.gain.cancelScheduledValues(t);
    this.masterGain.gain.setValueAtTime(0.0001, t);
    if (!this.muted) {
      this.masterGain.gain.exponentialRampToValueAtTime(target, t + 0.06);
    } else {
      this.masterGain.gain.setValueAtTime(0, t + 0.01);
    }
  }

  /** Hard-stop all looping session sounds cleanly on Restart / Exit to Menu. */
  public stopAll(): void {
    this.clips.forEach((h) => {
      try {
        h.stop();
      } catch {
        // Ignore clip stop error
      }
    });
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.engineGain?.gain.cancelScheduledValues(t);
    this.engineGain?.gain.setTargetAtTime(0, t, 0.012);
    this.harmGain?.gain.cancelScheduledValues(t);
    this.harmGain?.gain.setTargetAtTime(0, t, 0.012);
    this.ersGain?.gain.cancelScheduledValues(t);
    this.ersGain?.gain.setTargetAtTime(0, t, 0.012);
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    Howler.mute(muted);
    if (!this.ctx || !this.masterGain) return;
    const t = this.ctx.currentTime;
    this.masterGain.gain.cancelScheduledValues(t);
    if (muted) {
      this.masterGain.gain.setTargetAtTime(0, t, 0.025);
      this.engineGain?.gain.setTargetAtTime(0, t, 0.025);
      this.harmGain?.gain.setTargetAtTime(0, t, 0.025);
      this.ersGain?.gain.setTargetAtTime(0, t, 0.025);
    } else if (!this.audioPaused) {
      this.masterGain.gain.setTargetAtTime(this.masterVolume, t, 0.035);
    }
  }

  public setMasterVolume(vol: number): void {
    const clamped = Math.max(0, Math.min(1, vol));
    this.masterVolume = clamped;
    Howler.volume(clamped);
    if (this.ctx && this.masterGain && !this.muted && !this.audioPaused) {
      this.masterGain.gain.setTargetAtTime(clamped, this.ctx.currentTime, 0.03);
    }
  }

  public playClip(key: string, src: string, volume = 0.6, loop = false): void {
    if (this.muted || this.audioPaused) return;
    let howl = this.clips.get(key);
    if (!howl) {
      howl = new Howl({ src: [src], volume, loop });
      this.clips.set(key, howl);
    } else {
      howl.volume(volume);
      howl.loop(loop);
    }
    howl.play();
  }

  public updateEngine(
    rpmRatio: number,
    speed: number,
    active: boolean,
    boosting: boolean,
    ersEnabled = true,
    braking = false
  ): void {
    if (!this.ctx || !this.oscMain || !this.oscSub || !this.filter || !this.engineGain) return;
    const t = this.ctx.currentTime;

    if (this.muted || this.audioPaused || !active) {
      this.engineGain.gain.setTargetAtTime(0, t, 0.045);
      this.harmGain?.gain.setTargetAtTime(0, t, 0.045);
      this.ersGain?.gain.setTargetAtTime(0, t, 0.045);
      return;
    }

    const r = Math.max(0, Math.min(1.15, rpmRatio));
    const absSpd = Math.abs(speed);

    // Authentic class-specific pitch, harmonic ratio, and turbo/hybrid whine curve
    let baseHz = 76; // F1 1.6L V6 Turbo Hybrid (~12,500-13,000 RPM)
    let spanHz = 204;
    let subRatio = 0.5;
    let harmRatio = 2.0;
    let harmLevel = 0.02;
    let filterBase = 520;
    let filterSpan = 1650;
    let whineBase = 620;
    let whineSpan = 1280;
    let whineIdle = 0.008;
    let whineBoost = 0.042;
    let allowsHybridWhine = true;

    if (this.engineProfile === "f1_v8") {
      // Classic naturally aspirated 2.4L F1 V8 (~18,000 RPM piercing scream, zero electric whine)
      baseHz = 96; spanHz = 258; subRatio = 0.5; harmRatio = 2.0; harmLevel = 0.032;
      filterBase = 760; filterSpan = 2400; whineBase = 0; whineSpan = 0;
      whineIdle = 0; whineBoost = 0;
      allowsHybridWhine = false;
    } else if (this.engineProfile === "nascar_v8") {
      // Deep pushrod V8 growl, loud low-end chop, zero hybrid whine
      baseHz = 34; spanHz = 78; subRatio = 0.5; harmRatio = 1.5; harmLevel = 0.024;
      filterBase = 190; filterSpan = 620; whineBase = 0; whineSpan = 0;
      whineIdle = 0; whineBoost = 0;
      allowsHybridWhine = false;
    } else if (this.engineProfile === "f2_v6_turbo") {
      // High-revving V6 + crisp turbo whistle
      baseHz = 68; spanHz = 186; subRatio = 0.5; harmRatio = 2.0; harmLevel = 0.024;
      filterBase = 480; filterSpan = 1480; whineBase = 720; whineSpan = 1320;
      whineIdle = 0.006; whineBoost = 0.028;
      allowsHybridWhine = true;
    } else if (this.engineProfile === "formula_e_ev") {
      // Futuristic electric inverter whine; mute combustion oscillators
      baseHz = 0; spanHz = 0; subRatio = 1.0; harmRatio = 2.0; harmLevel = 0.0;
      filterBase = 2400; filterSpan = 3600; whineBase = 420; whineSpan = 2200;
      whineIdle = 0.026; whineBoost = 0.056;
      allowsHybridWhine = true;
    } else if (this.engineProfile === "gt_v8") {
      // Deep, muscular Motorsport V8 (throaty rumble + aggressive mid-range roar)
      baseHz = 38; spanHz = 88; subRatio = 0.5; harmRatio = 1.5; harmLevel = 0.017;
      filterBase = 210; filterSpan = 680; whineBase = 340; whineSpan = 380;
      whineIdle = 0; whineBoost = 0.004;
      allowsHybridWhine = false;
    } else if (this.engineProfile === "gt_flat6") {
      baseHz = 54; spanHz = 136; subRatio = 0.75; harmRatio = 2.0; harmLevel = 0.019;
      filterBase = 340; filterSpan = 960; whineBase = 480; whineSpan = 620;
      whineIdle = 0.001; whineBoost = 0.008;
    } else if (this.engineProfile === "gt_v10") {
      baseHz = 68; spanHz = 162; subRatio = 0.66; harmRatio = 2.5; harmLevel = 0.022;
      filterBase = 430; filterSpan = 1280; whineBase = 540; whineSpan = 680;
      whineIdle = 0.001; whineBoost = 0.008;
    } else if (this.engineProfile === "endurance_proto") {
      baseHz = 52; spanHz = 126; subRatio = 0.5; harmRatio = 1.75; harmLevel = 0.016;
      filterBase = 320; filterSpan = 940; whineBase = 520; whineSpan = 1180;
      whineIdle = 0.014; whineBoost = 0.04;
    } else if (this.engineProfile === "rally_i4_turbo") {
      baseHz = 48; spanHz = 118; subRatio = 0.5; harmRatio = 2.0; harmLevel = 0.015;
      filterBase = 290; filterSpan = 820; whineBase = 740; whineSpan = 1100;
      whineIdle = 0.011; whineBoost = 0.032;
    } else if (this.engineProfile === "rally_groupb_i5") {
      baseHz = 52; spanHz = 132; subRatio = 0.6; harmRatio = 2.5; harmLevel = 0.02;
      filterBase = 330; filterSpan = 960; whineBase = 780; whineSpan = 1200;
      whineIdle = 0.014; whineBoost = 0.038;
    }

    const boostPitch = boosting
      ? this.engineProfile === "f1_v8"
        ? 38
        : this.engineProfile === "f1_v6_hybrid"
          ? 44
          : 24
      : 0;
    const isEv = this.engineProfile === "formula_e_ev";
    const baseFreq = isEv ? 60 : baseHz + r * spanHz + boostPitch;
    this.oscMain.frequency.setTargetAtTime(baseFreq, t, 0.024);
    this.oscSub.frequency.setTargetAtTime(baseFreq * subRatio, t, 0.024);
    this.filter.frequency.setTargetAtTime(filterBase + r * filterSpan + (boosting ? 720 : 0), t, 0.032);

    const baseVol = isEv ? 0 : Math.min(0.03 + (absSpd / 90) * 0.056, 0.095);
    const vol = Math.min(baseVol * (boosting ? 1.3 : 1.0) * (braking ? 0.88 : 1.0), 0.125);
    this.engineGain.gain.setTargetAtTime(vol, t, 0.035);

    // Metallic overtone layer (skipped in mobile lightweight mode for zero CPU crackling)
    if (this.oscHarm && this.harmFilter && this.harmGain) {
      if (this.lightweightMode) {
        this.harmGain.gain.setTargetAtTime(0, t, 0.05);
      } else {
        this.oscHarm.frequency.setTargetAtTime(baseFreq * harmRatio, t, 0.026);
        this.harmFilter.frequency.setTargetAtTime(filterBase * 2 + r * filterSpan * 1.4, t, 0.036);
        this.harmGain.gain.setTargetAtTime(
          harmLevel * (0.35 + 0.65 * r) * (boosting ? 1.25 : 1),
          t,
          0.038
        );
      }
    }

    // Electric ERS / MGU-K Hybrid / Turbo spool & regen harvest whine layer
    if (this.oscErs && this.oscErsHarm && this.ersGain) {
      const hasWhine =
        allowsHybridWhine &&
        (ersEnabled ||
          this.engineProfile === "formula_e_ev" ||
          this.engineProfile === "f2_v6_turbo" ||
          this.engineProfile === "endurance_proto" ||
          this.engineProfile.startsWith("rally"));
      if (!hasWhine) {
        this.ersGain.gain.setTargetAtTime(0, t, 0.04);
      } else {
        // Descending regen harvest whine under braking on F1 V6 Hybrid, Hypercar & Formula E
        const regenActive =
          braking &&
          absSpd > 10 &&
          (this.engineProfile === "f1_v6_hybrid" ||
            this.engineProfile === "endurance_proto" ||
            this.engineProfile === "formula_e_ev");
        const ersFreq = regenActive
          ? Math.max(380, whineBase * 0.85 + r * whineSpan * 0.72)
          : whineBase + r * whineSpan + absSpd * 3.8;
        this.oscErs.frequency.setTargetAtTime(ersFreq, t, regenActive ? 0.05 : 0.028);
        this.oscErsHarm.frequency.setTargetAtTime(ersFreq * (regenActive ? 1.25 : 1.5), t, 0.03);
        const targetErsGain = boosting
          ? whineBoost
          : regenActive
            ? 0.022
            : absSpd > 8
              ? whineIdle * (0.4 + 0.6 * r)
              : this.engineProfile === "endurance_proto" && absSpd > 1
                ? 0.012
                : 0;
        this.ersGain.gain.setTargetAtTime(targetErsGain, t, 0.04);
      }
    }
  }

  /** Crisp metallic ignition cut on upshift/downshift (especially F1 & Hypercar) */
  public playShiftCut(): void {
    if (this.muted || this.audioPaused || !this.ctx || !this.engineGain) return;
    const t = this.ctx.currentTime;
    this.engineGain.gain.cancelScheduledValues(t);
    this.engineGain.gain.setValueAtTime(this.engineProfile === "f1_v8" ? 0.025 : 0.015, t);
    this.engineGain.gain.linearRampToValueAtTime(0.08, t + (this.engineProfile === "f1_v8" ? 0.032 : 0.045));
  }

  /** Rally WRC turbo wastegate flutter ("stututu") on throttle lift-off */
  public playTurboFlutter(): void {
    const out = this.outputNode();
    if (this.muted || this.audioPaused || !this.ctx || !out || this.lightweightMode) return;
    const t = this.ctx.currentTime;
    for (let i = 0; i < 4; i++) {
      const delay = i * 0.055;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(1450 - i * 210, t + delay);
      osc.frequency.exponentialRampToValueAtTime(620 - i * 90, t + delay + 0.048);
      g.gain.setValueAtTime(0.032 - i * 0.006, t + delay);
      g.gain.exponentialRampToValueAtTime(0.0008, t + delay + 0.05);
      osc.connect(g).connect(out);
      osc.start(t + delay);
      osc.stop(t + delay + 0.052);
    }
  }

  /** Anti-lag exhaust pop / bang on downshift (Rally & GT3/Endurance/V8) */
  public playExhaustPop(intensity = 0.8): void {
    const out = this.outputNode();
    if (this.muted || this.audioPaused || !this.ctx || !out) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = "square";
    osc.frequency.setValueAtTime(125 + Math.random() * 55, t);
    osc.frequency.exponentialRampToValueAtTime(34, t + 0.085);
    g.gain.setValueAtTime(Math.min(0.09, 0.045 * intensity), t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.09);
    osc.connect(g).connect(out);
    osc.start(t);
    osc.stop(t + 0.095);
  }

  public playBeep(freq: number, duration = 0.12, gainVal = 0.08): void {
    const out = this.outputNode();
    if (this.muted || this.audioPaused || !this.ctx || !out) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(freq, t);
    g.gain.setValueAtTime(gainVal, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + duration);
    osc.connect(g);
    g.connect(out);
    osc.start(t);
    osc.stop(t + duration);
  }

  public playImpact(intensity: number): void {
    const out = this.outputNode();
    if (this.muted || this.audioPaused || !this.ctx || !out) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(110, t);
    osc.frequency.exponentialRampToValueAtTime(36, t + 0.16);
    g.gain.setValueAtTime(Math.min(0.14 * intensity + 0.04, 0.18), t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
    osc.connect(g);
    g.connect(out);
    osc.start(t);
    osc.stop(t + 0.19);
  }

  public playPowerupPickup(): void {
    if (this.muted || this.audioPaused || !this.ctx) return;
    this.playBeep(587, 0.08, 0.08);
    setTimeout(() => this.playBeep(880, 0.12, 0.09), 65);
  }

  public playBoostBurst(): void {
    const out = this.outputNode();
    if (this.muted || this.audioPaused || !this.ctx || !out) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = "sawtooth";
    osc.frequency.setValueAtTime(180, t);
    osc.frequency.exponentialRampToValueAtTime(520, t + 0.25);
    g.gain.setValueAtTime(0.09, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.28);
    osc.connect(g);
    g.connect(out);
    osc.start(t);
    osc.stop(t + 0.29);
  }

  public playMissileLaunch(): void {
    const out = this.outputNode();
    if (this.muted || this.audioPaused || !this.ctx || !out) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = "square";
    osc.frequency.setValueAtTime(640, t);
    osc.frequency.exponentialRampToValueAtTime(190, t + 0.22);
    g.gain.setValueAtTime(0.08, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.24);
    osc.connect(g);
    g.connect(out);
    osc.start(t);
    osc.stop(t + 0.25);
  }

  public playShieldActivate(): void {
    if (this.muted || this.audioPaused || !this.ctx) return;
    this.playBeep(440, 0.14, 0.07);
    setTimeout(() => this.playBeep(660, 0.18, 0.08), 70);
  }

  public playShockwave(): void {
    const out = this.outputNode();
    if (this.muted || this.audioPaused || !this.ctx || !out) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = "sawtooth";
    osc.frequency.setValueAtTime(280, t);
    osc.frequency.exponentialRampToValueAtTime(48, t + 0.34);
    g.gain.setValueAtTime(0.14, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.36);
    osc.connect(g);
    g.connect(out);
    osc.start(t);
    osc.stop(t + 0.37);
  }

  public playUltimate(): void {
    if (this.muted || this.audioPaused || !this.ctx) return;
    this.playBeep(523, 0.1, 0.09);
    setTimeout(() => this.playBeep(659, 0.1, 0.09), 80);
    setTimeout(() => this.playBeep(784, 0.12, 0.1), 160);
    setTimeout(() => this.playBeep(1046, 0.24, 0.11), 240);
  }

  public playTireSqueal(intensity: number): void {
    const out = this.outputNode();
    if (this.muted || this.audioPaused || !this.ctx || !out || this.ctx.state !== "running") return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();
    osc.type = "sawtooth";
    osc.frequency.setValueAtTime(680 + intensity * 260, now);
    filter.type = "bandpass";
    filter.frequency.setValueAtTime(1150, now);
    filter.Q.setValueAtTime(4.5, now);
    const vol = Math.min(0.055, 0.015 + intensity * 0.04);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(vol, now + 0.03);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.16);
    osc.connect(filter).connect(gain).connect(out);
    osc.start(now);
    osc.stop(now + 0.17);
  }

  public playWheelGun(): void {
    const out = this.outputNode();
    if (this.muted || this.audioPaused || !this.ctx || !out) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = "sawtooth";
    osc.frequency.setValueAtTime(780, t);
    osc.frequency.linearRampToValueAtTime(1320, t + 0.08);
    osc.frequency.linearRampToValueAtTime(640, t + 0.18);
    g.gain.setValueAtTime(0.075, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.19);
    osc.connect(g);
    g.connect(out);
    osc.start(t);
    osc.stop(t + 0.2);
  }

  /** Classic F1 Team Radio open/close squelch beep (zero click, through soft limiter). */
  public playRadioBeep(opening: boolean): void {
    const out = this.outputNode();
    if (this.muted || this.audioPaused || !this.ctx || !out) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = "sine";
    if (opening) {
      osc.frequency.setValueAtTime(980, t);
      osc.frequency.setValueAtTime(1320, t + 0.045);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.065, t + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0008, t + 0.105);
      osc.connect(g).connect(out);
      osc.start(t);
      osc.stop(t + 0.11);
    } else {
      osc.frequency.setValueAtTime(1120, t);
      osc.frequency.exponentialRampToValueAtTime(740, t + 0.075);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.05, t + 0.006);
      g.gain.exponentialRampToValueAtTime(0.0008, t + 0.08);
      osc.connect(g).connect(out);
      osc.start(t);
      osc.stop(t + 0.085);
    }
  }

  /** Punchy Web Audio synth cues for Mario Kart PLUS (all routed through masterGain/ESC mute). */
  public playFusionCue(): void {
    const out = this.outputNode();
    if (this.muted || this.audioPaused || !this.ctx || !out) return;
    const t = this.ctx.currentTime;
    for (const [freq, delay] of [[330, 0], [495, 0.06], [660, 0.12], [990, 0.18]] as const) {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = "sawtooth";
      osc.frequency.setValueAtTime(freq, t + delay);
      osc.frequency.exponentialRampToValueAtTime(freq * 1.45, t + delay + 0.18);
      g.gain.setValueAtTime(0.0001, t + delay);
      g.gain.linearRampToValueAtTime(0.08, t + delay + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0008, t + delay + 0.28);
      osc.connect(g).connect(out);
      osc.start(t + delay);
      osc.stop(t + delay + 0.3);
    }
  }

  public playChaosBannerCue(): void {
    const out = this.outputNode();
    if (this.muted || this.audioPaused || !this.ctx || !out) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(520, t);
    osc.frequency.linearRampToValueAtTime(880, t + 0.12);
    osc.frequency.linearRampToValueAtTime(1040, t + 0.26);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.09, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0008, t + 0.34);
    osc.connect(g).connect(out);
    osc.start(t);
    osc.stop(t + 0.36);
  }

  public playBountyClaimedCue(): void {
    const out = this.outputNode();
    if (this.muted || this.audioPaused || !this.ctx || !out) return;
    const t = this.ctx.currentTime;
    for (const [f, d] of [[587, 0], [880, 0.07], [1174, 0.14]] as const) {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = "square";
      osc.frequency.setValueAtTime(f, t + d);
      g.gain.setValueAtTime(0.0001, t + d);
      g.gain.linearRampToValueAtTime(0.06, t + d + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0008, t + d + 0.22);
      osc.connect(g).connect(out);
      osc.start(t + d);
      osc.stop(t + d + 0.24);
    }
  }

  public playReviveSurgeCue(): void {
    const out = this.outputNode();
    if (this.muted || this.audioPaused || !this.ctx || !out) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = "sawtooth";
    osc.frequency.setValueAtTime(220, t);
    osc.frequency.exponentialRampToValueAtTime(880, t + 0.38);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.09, t + 0.03);
    g.gain.exponentialRampToValueAtTime(0.0008, t + 0.44);
    osc.connect(g).connect(out);
    osc.start(t);
    osc.stop(t + 0.46);
  }

  public playApexFeverCue(): void {
    const out = this.outputNode();
    if (this.muted || this.audioPaused || !this.ctx || !out) return;
    const t = this.ctx.currentTime;
    for (const [f, d] of [[440, 0], [554, 0.06], [659, 0.12], [880, 0.18], [1108, 0.24]] as const) {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = "sawtooth";
      osc.frequency.setValueAtTime(f, t + d);
      g.gain.setValueAtTime(0.0001, t + d);
      g.gain.linearRampToValueAtTime(0.07, t + d + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0008, t + d + 0.32);
      osc.connect(g).connect(out);
      osc.start(t + d);
      osc.stop(t + d + 0.35);
    }
  }

  /** Crisp pneumatic F1 wheel-gun zip routed through masterGain/limiter (silenced automatically on ESC pause). */
  public playWheelGunZip(): void {
    const out = this.outputNode();
    if (this.muted || this.audioPaused || !this.ctx || !out) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = "sawtooth";
    osc.frequency.setValueAtTime(640, t);
    osc.frequency.exponentialRampToValueAtTime(1480, t + 0.08);
    osc.frequency.exponentialRampToValueAtTime(920, t + 0.16);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.065, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0008, t + 0.17);
    osc.connect(g).connect(out);
    osc.start(t);
    osc.stop(t + 0.19);
  }

  /** Metallic hydraulic jack lift/drop clunk. */
  public playJackClunk(up: boolean): void {
    const out = this.outputNode();
    if (this.muted || this.audioPaused || !this.ctx || !out) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(up ? 130 : 190, t);
    osc.frequency.exponentialRampToValueAtTime(up ? 240 : 68, t + 0.09);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.08, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0008, t + 0.12);
    osc.connect(g).connect(out);
    osc.start(t);
    osc.stop(t + 0.14);
  }

  /** Crisp F1 green-light pit release beep. */
  public playPitReleaseCue(): void {
    const out = this.outputNode();
    if (this.muted || this.audioPaused || !this.ctx || !out) return;
    const t = this.ctx.currentTime;
    for (const [f, d] of [[880, 0], [1174, 0.07]] as const) {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(f, t + d);
      g.gain.setValueAtTime(0.0001, t + d);
      g.gain.linearRampToValueAtTime(0.075, t + d + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0008, t + d + 0.18);
      osc.connect(g).connect(out);
      osc.start(t + d);
      osc.stop(t + d + 0.2);
    }
  }
}
