export class SoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private engineOsc1: OscillatorNode | null = null;
  private engineOsc2: OscillatorNode | null = null;
  private turboOsc: OscillatorNode | null = null;
  private engineFilter: BiquadFilterNode | null = null;
  private engineGain: GainNode | null = null;
  private turboGain: GainNode | null = null;

  private skidSource: AudioBufferSourceNode | null = null;
  private skidFilter: BiquadFilterNode | null = null;
  private skidGain: GainNode | null = null;

  private nitroSource: AudioBufferSourceNode | null = null;
  private nitroGain: GainNode | null = null;

  private sirenOsc: OscillatorNode | null = null;
  private sirenGain: GainNode | null = null;
  private sirenPhase = 0;

  private noiseBuffer: AudioBuffer | null = null;
  private initialized = false;
  private muted = false;
  private lastGear = 1;

  public unlock(): void {
    if (this.initialized) {
      if (this.ctx && this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return;
    }

    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    try {
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : 0.52;
      this.masterGain.connect(this.ctx.destination);

      // Shared white noise buffer
      const bufSize = this.ctx.sampleRate * 2;
      this.noiseBuffer = this.ctx.createBuffer(1, bufSize, this.ctx.sampleRate);
      const data = this.noiseBuffer.getChannelData(0);
      for (let i = 0; i < bufSize; i++) {
        data[i] = Math.random() * 2 - 1;
      }

      // Deep layered engine growl
      this.engineFilter = this.ctx.createBiquadFilter();
      this.engineFilter.type = 'lowpass';
      this.engineFilter.frequency.value = 300;
      this.engineFilter.Q.value = 2.4;

      this.engineGain = this.ctx.createGain();
      this.engineGain.gain.value = 0.0;

      this.engineOsc1 = this.ctx.createOscillator();
      this.engineOsc1.type = 'sawtooth';
      this.engineOsc1.frequency.value = 55;

      this.engineOsc2 = this.ctx.createOscillator();
      this.engineOsc2.type = 'square';
      this.engineOsc2.frequency.value = 27.5;

      const subGain = this.ctx.createGain();
      subGain.gain.value = 0.45;

      this.engineOsc1.connect(this.engineFilter);
      this.engineOsc2.connect(subGain);
      subGain.connect(this.engineFilter);
      this.engineFilter.connect(this.engineGain);
      this.engineGain.connect(this.masterGain);

      this.engineOsc1.start();
      this.engineOsc2.start();

      // Turbo / supercharger whine
      this.turboOsc = this.ctx.createOscillator();
      this.turboOsc.type = 'sine';
      this.turboOsc.frequency.value = 600;
      this.turboGain = this.ctx.createGain();
      this.turboGain.gain.value = 0;
      this.turboOsc.connect(this.turboGain);
      this.turboGain.connect(this.masterGain);
      this.turboOsc.start();

      // Tire skid loop
      this.skidSource = this.ctx.createBufferSource();
      this.skidSource.buffer = this.noiseBuffer;
      this.skidSource.loop = true;

      this.skidFilter = this.ctx.createBiquadFilter();
      this.skidFilter.type = 'bandpass';
      this.skidFilter.frequency.value = 1650;
      this.skidFilter.Q.value = 7.0;

      this.skidGain = this.ctx.createGain();
      this.skidGain.gain.value = 0;

      this.skidSource.connect(this.skidFilter);
      this.skidFilter.connect(this.skidGain);
      this.skidGain.connect(this.masterGain);
      this.skidSource.start();

      // Nitro jet roar
      this.nitroSource = this.ctx.createBufferSource();
      this.nitroSource.buffer = this.noiseBuffer;
      this.nitroSource.loop = true;

      const nitroFilter = this.ctx.createBiquadFilter();
      nitroFilter.type = 'bandpass';
      nitroFilter.frequency.value = 540;
      nitroFilter.Q.value = 0.85;

      this.nitroGain = this.ctx.createGain();
      this.nitroGain.gain.value = 0;

      this.nitroSource.connect(nitroFilter);
      nitroFilter.connect(this.nitroGain);
      this.nitroGain.connect(this.masterGain);
      this.nitroSource.start();

      // Police siren
      this.sirenOsc = this.ctx.createOscillator();
      this.sirenOsc.type = 'sawtooth';
      this.sirenOsc.frequency.value = 660;

      const sirenFilter = this.ctx.createBiquadFilter();
      sirenFilter.type = 'bandpass';
      sirenFilter.frequency.value = 1150;
      sirenFilter.Q.value = 2.0;

      this.sirenGain = this.ctx.createGain();
      this.sirenGain.gain.value = 0;

      this.sirenOsc.connect(sirenFilter);
      sirenFilter.connect(this.sirenGain);
      this.sirenGain.connect(this.masterGain);
      this.sirenOsc.start();

      this.initialized = true;
    } catch {
      // Ignore Web Audio errors on restricted devices
    }
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : 0.52, this.ctx.currentTime, 0.04);
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public update(
    dt: number,
    speedNorm: number,
    rpmNorm: number,
    gearNum: number,
    throttle: boolean,
    isNitro: boolean,
    skidIntensity: number,
    timeScale: number,
    engineBaseFreq: number,
    engineAlive: boolean,
    sirenActive: boolean,
  ): void {
    if (!this.initialized || !this.ctx || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const pitchScale = 0.42 + timeScale * 0.58;

    // Subtle exhaust pop on upshift
    if (engineAlive && throttle && gearNum > this.lastGear && speedNorm > 0.16) {
      this.playShiftPop(timeScale);
    }
    this.lastGear = gearNum;

    if (this.engineOsc1 && this.engineOsc2 && this.engineFilter && this.engineGain) {
      if (engineAlive) {
        const freq = engineBaseFreq * (0.72 + rpmNorm * 2.15 + (isNitro ? 0.3 : 0)) * pitchScale;
        this.engineOsc1.frequency.setTargetAtTime(freq, now, 0.045);
        this.engineOsc2.frequency.setTargetAtTime(freq * 0.5, now, 0.045);
        this.engineFilter.frequency.setTargetAtTime((240 + rpmNorm * 1380 + (throttle ? 260 : 0)) * pitchScale, now, 0.05);
        this.engineGain.gain.setTargetAtTime(0.065 + rpmNorm * 0.085 + (throttle ? 0.025 : 0), now, 0.06);
      } else {
        this.engineGain.gain.setTargetAtTime(0, now, 0.08);
      }
    }

    if (this.turboOsc && this.turboGain) {
      const turboAmt = engineAlive && (isNitro || rpmNorm > 0.58) ? (isNitro ? 0.055 : (rpmNorm - 0.58) * 0.07) : 0;
      this.turboGain.gain.setTargetAtTime(turboAmt, now, 0.06);
      this.turboOsc.frequency.setTargetAtTime((780 + speedNorm * 1450 + (isNitro ? 420 : 0)) * pitchScale, now, 0.05);
    }

    if (this.skidGain && this.skidFilter) {
      const target = Math.min(0.24, skidIntensity * 0.22);
      this.skidGain.gain.setTargetAtTime(target, now, 0.035);
      this.skidFilter.frequency.setTargetAtTime((1420 + speedNorm * 520) * pitchScale, now, 0.04);
    }

    if (this.nitroGain) {
      this.nitroGain.gain.setTargetAtTime(isNitro && engineAlive ? 0.24 : 0, now, 0.045);
    }

    if (this.sirenOsc && this.sirenGain) {
      if (sirenActive && engineAlive) {
        this.sirenPhase += dt * 2.25 * timeScale;
        const wail = 0.5 + 0.5 * Math.sin(this.sirenPhase * Math.PI * 2);
        this.sirenOsc.frequency.setTargetAtTime((600 + wail * 580) * pitchScale, now, 0.03);
        this.sirenGain.gain.setTargetAtTime(0.11, now, 0.04);
      } else {
        this.sirenGain.gain.setTargetAtTime(0, now, 0.08);
      }
    }
  }

  private playShiftPop(timeScale: number): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer || this.muted) return;
    const now = this.ctx.currentTime;
    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 650 * (0.5 + timeScale * 0.5);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.14, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
    noise.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    noise.start(now);
    noise.stop(now + 0.12);
  }

  public playBoostPad(): void {
    if (!this.initialized || !this.ctx || !this.masterGain || this.muted) return;
    if (this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(220, now);
    osc.frequency.exponentialRampToValueAtTime(980, now + 0.34);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.16, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.38);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.4);
  }

  public playComboChime(combo: number): void {
    if (!this.initialized || !this.ctx || !this.masterGain || this.muted) return;
    if (this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    const base = 440 * Math.pow(1.12, Math.min(8, combo));
    osc.frequency.setValueAtTime(base, now);
    osc.frequency.exponentialRampToValueAtTime(base * 1.25, now + 0.12);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.1, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.24);
  }

  public playCrash(intensity: number, timeScale: number): void {
    if (!this.initialized || !this.ctx || !this.masterGain || !this.noiseBuffer || this.muted) return;
    if (this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const amt = Math.min(1, Math.max(0.12, intensity));
    const pitchScale = 0.42 + timeScale * 0.58;
    const dur = Math.min(0.85, (0.24 + amt * 0.46) / Math.max(0.32, timeScale));

    // Metallic crunch burst
    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime((480 + amt * 680) * pitchScale, now);
    filter.frequency.exponentialRampToValueAtTime(110 * pitchScale, now + dur);
    filter.Q.value = 1.4;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.5 * amt, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + dur);
    noise.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    noise.start(now);
    noise.stop(now + dur);

    // Metallic ring clang
    const clang = this.ctx.createOscillator();
    clang.type = 'square';
    clang.frequency.setValueAtTime((280 + Math.random() * 140) * pitchScale, now);
    clang.frequency.exponentialRampToValueAtTime(95 * pitchScale, now + 0.18);
    const clangGain = this.ctx.createGain();
    clangGain.gain.setValueAtTime(0.16 * amt, now);
    clangGain.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
    clang.connect(clangGain);
    clangGain.connect(this.masterGain);
    clang.start(now);
    clang.stop(now + 0.22);

    // Sub-bass punch
    const thud = this.ctx.createOscillator();
    thud.type = 'sine';
    thud.frequency.setValueAtTime((135 + amt * 45) * pitchScale, now);
    thud.frequency.exponentialRampToValueAtTime(24 * pitchScale, now + 0.32);
    const thudGain = this.ctx.createGain();
    thudGain.gain.setValueAtTime(0.62 * amt, now);
    thudGain.gain.exponentialRampToValueAtTime(0.001, now + 0.34);
    thud.connect(thudGain);
    thudGain.connect(this.masterGain);
    thud.start(now);
    thud.stop(now + 0.36);
  }

  public playGlassShatter(timeScale: number): void {
    if (!this.initialized || !this.ctx || !this.masterGain || this.muted) return;
    if (this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const pitchScale = 0.52 + timeScale * 0.48;
    for (let i = 0; i < 8; i++) {
      const osc = this.ctx.createOscillator();
      osc.type = 'triangle';
      const delay = i * 0.018;
      osc.frequency.setValueAtTime((2200 + Math.random() * 3200) * pitchScale, now + delay);
      osc.frequency.exponentialRampToValueAtTime(850 * pitchScale, now + delay + 0.14);
      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.08, now + delay);
      gain.gain.exponentialRampToValueAtTime(0.001, now + delay + 0.16);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(now + delay);
      osc.stop(now + delay + 0.18);
    }
  }

  public playExplosion(timeScale: number): void {
    if (!this.initialized || !this.ctx || !this.masterGain || !this.noiseBuffer || this.muted) return;
    if (this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const pitchScale = 0.46 + timeScale * 0.54;
    const dur = 1.6 / Math.max(0.38, timeScale);

    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(1100 * pitchScale, now);
    filter.frequency.exponentialRampToValueAtTime(55 * pitchScale, now + dur);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(1.0, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + dur);
    noise.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    noise.start(now);
    noise.stop(now + dur);

    const boom = this.ctx.createOscillator();
    boom.type = 'sine';
    boom.frequency.setValueAtTime(110 * pitchScale, now);
    boom.frequency.exponentialRampToValueAtTime(16, now + 1.0);
    const boomGain = this.ctx.createGain();
    boomGain.gain.setValueAtTime(0.95, now);
    boomGain.gain.exponentialRampToValueAtTime(0.001, now + 1.05);
    boom.connect(boomGain);
    boomGain.connect(this.masterGain);
    boom.start(now);
    boom.stop(now + 1.08);
  }

  public playUiClick(): void {
    if (!this.initialized || !this.ctx || !this.masterGain || this.muted) return;
    if (this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(760, now);
    osc.frequency.exponentialRampToValueAtTime(1160, now + 0.055);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.08, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.07);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.08);
  }

  public playPressThud(): void {
    this.playCrash(0.62, 0.65);
  }

  public dispose(): void {
    if (this.ctx) {
      this.ctx.close().catch(() => {});
      this.ctx = null;
    }
    this.initialized = false;
  }
}
