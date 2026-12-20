import { Howl, Howler } from "howler";

export class SoundEngine {
  private ctx: AudioContext | null = null;
  private oscMain: OscillatorNode | null = null;
  private oscSub: OscillatorNode | null = null;
  private filter: BiquadFilterNode | null = null;
  private engineGain: GainNode | null = null;
  private oscErs: OscillatorNode | null = null;
  private oscErsHarm: OscillatorNode | null = null;
  private ersGain: GainNode | null = null;
  private engineProfile: string = "f1_v6_hybrid";
  private readonly clips = new Map<string, Howl>();
  public muted = false;

  public setEngineProfile(profile: string): void {
    this.engineProfile = profile;
    if (!this.oscMain || !this.oscSub) return;
    if (profile === "gt_v8" || profile === "rally_groupb_i5") {
      this.oscMain.type = "sawtooth";
      this.oscSub.type = "square";
    } else if (profile === "gt_flat6" || profile === "gt_v10") {
      this.oscMain.type = "sawtooth";
      this.oscSub.type = "triangle";
    } else {
      this.oscMain.type = "sawtooth";
      this.oscSub.type = "triangle";
    }
  }

  public unlock(): void {
    if (this.ctx) {
      if (this.ctx.state === "suspended") {
        void this.ctx.resume();
      }
      return;
    }

    const AudioCtx = window.AudioContext;
    if (!AudioCtx) return;

    this.ctx = new AudioCtx();
    this.oscMain = this.ctx.createOscillator();
    this.oscSub = this.ctx.createOscillator();
    this.filter = this.ctx.createBiquadFilter();
    this.engineGain = this.ctx.createGain();

    this.oscMain.type = "sawtooth";
    this.oscSub.type = "triangle";
    this.filter.type = "lowpass";
    this.filter.frequency.value = 650;
    this.engineGain.gain.value = 0;

    this.oscMain.connect(this.filter);
    this.oscSub.connect(this.filter);
    this.filter.connect(this.engineGain);
    this.engineGain.connect(this.ctx.destination);

    // Electric MGU-K / ERS motor whine oscillators
    this.oscErs = this.ctx.createOscillator();
    this.oscErsHarm = this.ctx.createOscillator();
    this.ersGain = this.ctx.createGain();
    this.oscErs.type = "sine";
    this.oscErsHarm.type = "triangle";
    this.ersGain.gain.value = 0;
    this.oscErs.connect(this.ersGain);
    this.oscErsHarm.connect(this.ersGain);
    this.ersGain.connect(this.ctx.destination);

    this.oscMain.start();
    this.oscSub.start();
    this.oscErs.start();
    this.oscErsHarm.start();
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    Howler.mute(muted);
    if (this.engineGain && this.ctx && muted) {
      this.engineGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.03);
    }
    if (this.ersGain && this.ctx && muted) {
      this.ersGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.03);
    }
  }

  public setMasterVolume(vol: number): void {
    const clamped = Math.max(0, Math.min(1, vol));
    Howler.volume(clamped);
  }

  public playClip(key: string, src: string, volume = 0.6, loop = false): void {
    if (this.muted) return;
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
    ersEnabled = true
  ): void {
    if (!this.ctx || !this.oscMain || !this.oscSub || !this.filter || !this.engineGain) return;
    const t = this.ctx.currentTime;

    if (this.muted || !active) {
      this.engineGain.gain.setTargetAtTime(0, t, 0.05);
      if (this.ersGain) this.ersGain.gain.setTargetAtTime(0, t, 0.05);
      return;
    }

    // Class-specific pitch, harmonic ratio, and turbo/hybrid whine curve
    let baseHz = 62;
    let spanHz = 145;
    let subRatio = 0.5;
    let filterBase = 380;
    let filterSpan = 950;
    let whineBoost = 0.004;
    if (this.engineProfile === "gt_v8") {
      baseHz = 44; spanHz = 92; subRatio = 0.5; filterBase = 260; filterSpan = 640; whineBoost = 0.001;
    } else if (this.engineProfile === "gt_flat6") {
      baseHz = 56; spanHz = 128; subRatio = 0.75; filterBase = 360; filterSpan = 820; whineBoost = 0.002;
    } else if (this.engineProfile === "gt_v10") {
      baseHz = 70; spanHz = 152; subRatio = 0.66; filterBase = 440; filterSpan = 1040; whineBoost = 0.002;
    } else if (this.engineProfile === "endurance_proto") {
      baseHz = 58; spanHz = 132; subRatio = 0.5; filterBase = 350; filterSpan = 880; whineBoost = 0.012;
    } else if (this.engineProfile === "rally_i4_turbo") {
      baseHz = 50; spanHz = 110; subRatio = 0.5; filterBase = 300; filterSpan = 760; whineBoost = 0.010;
    } else if (this.engineProfile === "rally_groupb_i5") {
      baseHz = 54; spanHz = 126; subRatio = 0.6; filterBase = 340; filterSpan = 900; whineBoost = 0.014;
    }

    const baseFreq = baseHz + rpmRatio * spanHz + (boosting ? 38 : 0);
    this.oscMain.frequency.setTargetAtTime(baseFreq, t, 0.03);
    this.oscSub.frequency.setTargetAtTime(baseFreq * subRatio, t, 0.03);
    this.filter.frequency.setTargetAtTime(filterBase + rpmRatio * filterSpan + (boosting ? 620 : 0), t, 0.04);

    const baseVol = Math.min(0.03 + (Math.abs(speed) / 90) * 0.05, 0.085);
    const vol = Math.min(baseVol * (boosting ? 1.38 : 1.0), 0.125);
    this.engineGain.gain.setTargetAtTime(vol, t, 0.04);

    if (this.oscErs && this.oscErsHarm && this.ersGain) {
      if (!ersEnabled && !this.engineProfile.startsWith("rally") && this.engineProfile !== "endurance_proto") {
        this.ersGain.gain.setTargetAtTime(0, t, 0.04);
      } else {
        const ersFreq = (this.engineProfile.startsWith("rally") ? 620 : 440) + rpmRatio * 880 + Math.abs(speed) * 4.2;
        this.oscErs.frequency.setTargetAtTime(ersFreq, t, 0.03);
        this.oscErsHarm.frequency.setTargetAtTime(ersFreq * 1.5, t, 0.03);
        const targetErsGain = ersEnabled && boosting ? 0.036 : Math.abs(speed) > 10 ? whineBoost : 0;
        this.ersGain.gain.setTargetAtTime(targetErsGain, t, 0.04);
      }
    }
  }

  public playBeep(freq: number, duration = 0.12, gainVal = 0.08): void {
    if (this.muted || !this.ctx) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(freq, t);
    g.gain.setValueAtTime(gainVal, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + duration);
    osc.connect(g);
    g.connect(this.ctx.destination);
    osc.start(t);
    osc.stop(t + duration);
  }

  public playImpact(intensity: number): void {
    if (this.muted || !this.ctx) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(110, t);
    osc.frequency.exponentialRampToValueAtTime(36, t + 0.16);
    g.gain.setValueAtTime(Math.min(0.14 * intensity + 0.04, 0.18), t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
    osc.connect(g);
    g.connect(this.ctx.destination);
    osc.start(t);
    osc.stop(t + 0.19);
  }

  public playPowerupPickup(): void {
    if (this.muted || !this.ctx) return;
    this.playBeep(587, 0.08, 0.08);
    setTimeout(() => this.playBeep(880, 0.12, 0.09), 65);
  }

  public playBoostBurst(): void {
    if (this.muted || !this.ctx) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = "sawtooth";
    osc.frequency.setValueAtTime(180, t);
    osc.frequency.exponentialRampToValueAtTime(520, t + 0.25);
    g.gain.setValueAtTime(0.09, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.28);
    osc.connect(g);
    g.connect(this.ctx.destination);
    osc.start(t);
    osc.stop(t + 0.29);
  }

  public playMissileLaunch(): void {
    if (this.muted || !this.ctx) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = "square";
    osc.frequency.setValueAtTime(640, t);
    osc.frequency.exponentialRampToValueAtTime(190, t + 0.22);
    g.gain.setValueAtTime(0.08, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.24);
    osc.connect(g);
    g.connect(this.ctx.destination);
    osc.start(t);
    osc.stop(t + 0.25);
  }

  public playShieldActivate(): void {
    if (this.muted || !this.ctx) return;
    this.playBeep(440, 0.14, 0.07);
    setTimeout(() => this.playBeep(660, 0.18, 0.08), 70);
  }

  public playShockwave(): void {
    if (this.muted || !this.ctx) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = "sawtooth";
    osc.frequency.setValueAtTime(280, t);
    osc.frequency.exponentialRampToValueAtTime(48, t + 0.34);
    g.gain.setValueAtTime(0.14, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.36);
    osc.connect(g);
    g.connect(this.ctx.destination);
    osc.start(t);
    osc.stop(t + 0.37);
  }

  public playUltimate(): void {
    if (this.muted || !this.ctx) return;
    this.playBeep(523, 0.1, 0.09);
    setTimeout(() => this.playBeep(659, 0.1, 0.09), 80);
    setTimeout(() => this.playBeep(784, 0.12, 0.1), 160);
    setTimeout(() => this.playBeep(1046, 0.24, 0.11), 240);
  }

  public playTireSqueal(intensity: number): void {
    if (this.muted || !this.ctx || this.ctx.state !== "running") return;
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
    osc.connect(filter).connect(gain).connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.17);
  }

  public playWheelGun(): void {
    if (this.muted || !this.ctx) return;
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
    g.connect(this.ctx.destination);
    osc.start(t);
    osc.stop(t + 0.2);
  }
}
