/**
 * Original audio identity, synthesized in real time with the Web Audio API.
 * No external samples are used: city bed, rain, wind, engine, tyres, footsteps,
 * impacts, horn, UI ticks, thunder and an adaptive ambient score.
 */
import { clamp } from '../core/Utils';

export type MusicState = 'menu' | 'explore' | 'tension' | 'pause' | 'none';

interface Volumes {
  master: number;
  music: number;
  sfx: number;
  ambience: number;
}

const CHORDS: number[][] = [
  [110, 130.81, 164.81, 220], // A minor
  [87.31, 130.81, 174.61, 220], // F major
  [130.81, 164.81, 196.0, 261.63], // C major
  [98, 146.83, 196.0, 246.94], // G major
  [110, 138.59, 164.81, 207.65], // A minor add9
];

export class AudioSystem {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private ambienceGain: GainNode | null = null;
  private engineGain: GainNode | null = null;
  private engineOsc: OscillatorNode | null = null;
  private engineSub: OscillatorNode | null = null;
  private tyreGain: GainNode | null = null;
  private windGain: GainNode | null = null;
  private rainGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private volumes: Volumes = { master: 0.8, music: 0.55, sfx: 0.8, ambience: 0.7 };
  private initialized = false;
  private musicState: MusicState = 'none';
  private musicTimer = 0;
  private chordIndex = 0;
  private nextChordAt = 0;
  private footstepCooldown = 0;
  private indoors = false;

  get ready(): boolean {
    return this.initialized;
  }

  /** Must be called from a user gesture. */
  async init(): Promise<void> {
    if (this.initialized) {
      await this.resume();
      return;
    }
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return;
    try {
      this.ctx = new Ctor();
    } catch {
      return;
    }
    const ctx = this.ctx;
    this.masterGain = ctx.createGain();
    this.masterGain.gain.value = this.volumes.master;
    this.masterGain.connect(ctx.destination);
    this.musicGain = ctx.createGain();
    this.musicGain.gain.value = this.volumes.music * 0.5;
    this.musicGain.connect(this.masterGain);
    this.sfxGain = ctx.createGain();
    this.sfxGain.gain.value = this.volumes.sfx;
    this.sfxGain.connect(this.masterGain);
    this.ambienceGain = ctx.createGain();
    this.ambienceGain.gain.value = this.volumes.ambience;
    this.ambienceGain.connect(this.masterGain);

    // Shared noise buffer for beds and impacts.
    const length = ctx.sampleRate * 2;
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let last = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      last = (last + 0.02 * white) / 1.02;
      data[i] = last * 3.2;
    }
    this.noiseBuffer = buffer;

    this.startCityBed();
    this.startRain();
    this.startWind();
    this.startEngine();
    this.initialized = true;
    this.nextChordAt = ctx.currentTime + 0.5;
    await this.resume();
  }

  async resume(): Promise<void> {
    if (this.ctx && this.ctx.state === 'suspended') {
      try {
        await this.ctx.resume();
      } catch {
        /* ignored */
      }
    }
  }

  suspend(): void {
    if (this.ctx && this.ctx.state === 'running') {
      void this.ctx.suspend();
    }
  }

  setVolumes(v: Volumes): void {
    this.volumes = v;
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.masterGain?.gain.setTargetAtTime(v.master, t, 0.05);
    this.musicGain?.gain.setTargetAtTime(v.music * 0.5, t, 0.05);
    this.sfxGain?.gain.setTargetAtTime(v.sfx, t, 0.05);
    this.ambienceGain?.gain.setTargetAtTime(v.ambience, t, 0.05);
  }

  setMusicState(state: MusicState): void {
    if (state === this.musicState) return;
    this.musicState = state;
    if (this.ctx) this.nextChordAt = this.ctx.currentTime + 0.1;
  }

  setIndoors(indoors: boolean): void {
    this.indoors = indoors;
    if (!this.ctx || !this.ambienceGain) return;
    const t = this.ctx.currentTime;
    this.ambienceGain.gain.setTargetAtTime((this.indoors ? 0.35 : 1) * this.volumes.ambience, t, 0.4);
  }

  private startCityBed(): void {
    const ctx = this.ctx!;
    if (!this.noiseBuffer) return;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 420;
    filter.Q.value = 0.6;
    const gain = ctx.createGain();
    gain.gain.value = 0.16;
    // Slow breathing of the city.
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.07;
    const lfoGain = ctx.createGain();
    lfoGain.gain.value = 0.05;
    lfo.connect(lfoGain).connect(gain.gain);
    src.connect(filter).connect(gain).connect(this.ambienceGain!);
    src.start();
    lfo.start();
  }

  private startRain(): void {
    const ctx = this.ctx!;
    if (!this.noiseBuffer) return;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.value = 1800;
    this.rainGain = ctx.createGain();
    this.rainGain.gain.value = 0;
    src.connect(filter).connect(this.rainGain).connect(this.ambienceGain!);
    src.start();
  }

  private startWind(): void {
    const ctx = this.ctx!;
    if (!this.noiseBuffer) return;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 700;
    filter.Q.value = 0.5;
    this.windGain = ctx.createGain();
    this.windGain.gain.value = 0.02;
    src.connect(filter).connect(this.windGain).connect(this.ambienceGain!);
    src.start();
  }

  private startEngine(): void {
    const ctx = this.ctx!;
    this.engineGain = ctx.createGain();
    this.engineGain.gain.value = 0;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 700;
    filter.Q.value = 2;
    this.engineGain.connect(filter).connect(this.sfxGain!);

    this.engineOsc = ctx.createOscillator();
    this.engineOsc.type = 'sawtooth';
    this.engineOsc.frequency.value = 60;
    const oscGain = ctx.createGain();
    oscGain.gain.value = 0.35;
    this.engineOsc.connect(oscGain).connect(this.engineGain);
    this.engineOsc.start();

    this.engineSub = ctx.createOscillator();
    this.engineSub.type = 'square';
    this.engineSub.frequency.value = 30;
    const subGain = ctx.createGain();
    subGain.gain.value = 0.2;
    this.engineSub.connect(subGain).connect(this.engineGain);
    this.engineSub.start();

    if (this.noiseBuffer) {
      const tyreSrc = ctx.createBufferSource();
      tyreSrc.buffer = this.noiseBuffer;
      tyreSrc.loop = true;
      const tyreFilter = ctx.createBiquadFilter();
      tyreFilter.type = 'lowpass';
      tyreFilter.frequency.value = 900;
      this.tyreGain = ctx.createGain();
      this.tyreGain.gain.value = 0;
      tyreSrc.connect(tyreFilter).connect(this.tyreGain).connect(this.sfxGain!);
      tyreSrc.start();
    }
  }

  update(
    dt: number,
    state: {
      inVehicle: boolean;
      throttle: number;
      speed: number;
      rpm: number;
      rain: number;
      wind: number;
      night: number;
      music: MusicState;
      paused: boolean;
    },
  ): void {
    if (!this.ctx || !this.initialized) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    this.footstepCooldown = Math.max(0, this.footstepCooldown - dt);

    const engineOn = state.inVehicle && !state.paused;
    this.engineGain?.gain.setTargetAtTime(engineOn ? 0.18 + state.throttle * 0.22 : 0, t, 0.12);
    if (this.engineOsc && this.engineSub) {
      const rpmFreq = 42 + (state.rpm / 6800) * 110;
      this.engineOsc.frequency.setTargetAtTime(rpmFreq, t, 0.08);
      this.engineSub.frequency.setTargetAtTime(rpmFreq * 0.5, t, 0.08);
    }
    this.tyreGain?.gain.setTargetAtTime(engineOn ? clamp(state.speed / 55, 0, 1) * 0.12 : 0, t, 0.15);
    this.rainGain?.gain.setTargetAtTime(clamp(state.rain, 0, 1) * 0.22, t, 1.2);
    this.windGain?.gain.setTargetAtTime(0.015 + state.wind * 0.09, t, 1.5);

    this.setMusicState(state.music);
    if (state.paused) return;

    // Adaptive score.
    this.musicTimer += dt;
    if (this.musicState !== 'none' && t >= this.nextChordAt) {
      this.playChord(this.chordIndex++, t);
      const tempo = this.musicState === 'tension' ? 7 : this.musicState === 'menu' ? 11 : 9.5;
      this.nextChordAt = t + tempo;
    }
    if (state.night > 0.6 && Math.random() < dt * 0.02) this.distantSiren();
  }

  private playChord(index: number, when: number): void {
    if (!this.ctx || !this.musicGain) return;
    const chord = CHORDS[index % CHORDS.length];
    const ctx = this.ctx;
    const isTension = this.musicState === 'tension';
    chord.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      osc.type = i === 0 ? 'sine' : 'triangle';
      osc.frequency.value = freq * (i === 0 ? 1 : 1);
      const gain = ctx.createGain();
      const peak = (isTension ? 0.06 : 0.075) / (i + 1.2);
      gain.gain.setValueAtTime(0, when);
      gain.gain.linearRampToValueAtTime(peak, when + 1.6);
      gain.gain.exponentialRampToValueAtTime(0.0001, when + 8.5);
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = isTension ? 700 : 1100;
      const detune = ctx.createOscillator();
      detune.frequency.value = 0.12 + i * 0.03;
      const detuneGain = ctx.createGain();
      detuneGain.gain.value = 2.5;
      detune.connect(detuneGain).connect(osc.frequency);
      osc.connect(filter).connect(gain).connect(this.musicGain!);
      osc.start(when);
      detune.start(when);
      osc.stop(when + 9);
      detune.stop(when + 9);
    });
    // Soft bass pulse.
    const bass = ctx.createOscillator();
    bass.type = 'sine';
    bass.frequency.value = chord[0] / 2;
    const bassGain = ctx.createGain();
    bassGain.gain.setValueAtTime(0, when);
    bassGain.gain.linearRampToValueAtTime(0.09, when + 0.05);
    bassGain.gain.exponentialRampToValueAtTime(0.0001, when + 2.4);
    bass.connect(bassGain).connect(this.musicGain);
    bass.start(when);
    bass.stop(when + 2.5);
  }

  // ---- One-shot effects --------------------------------------------------
  private burst(duration: number, freq: number, gainValue: number, type: BiquadFilterType = 'lowpass', when = 0): void {
    if (!this.ctx || !this.sfxGain || !this.noiseBuffer) return;
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.playbackRate.value = 0.8 + Math.random() * 0.4;
    const filter = ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = freq;
    const gain = ctx.createGain();
    const t = ctx.currentTime + when;
    gain.gain.setValueAtTime(gainValue, t);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + duration);
    src.connect(filter).connect(gain).connect(this.sfxGain);
    src.start(t);
    src.stop(t + duration + 0.05);
  }

  private tone(freq: number, duration: number, gainValue: number, type: OscillatorType = 'sine', when = 0, slideTo?: number): void {
    if (!this.ctx || !this.sfxGain) return;
    const ctx = this.ctx;
    const osc = ctx.createOscillator();
    osc.type = type;
    const t = ctx.currentTime + when;
    osc.frequency.setValueAtTime(freq, t);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t + duration);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0, t);
    gain.gain.linearRampToValueAtTime(gainValue, t + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + duration);
    osc.connect(gain).connect(this.sfxGain);
    osc.start(t);
    osc.stop(t + duration + 0.02);
  }

  footstep(intensity: number): void {
    if (this.footstepCooldown > 0) return;
    this.footstepCooldown = 0.08;
    this.burst(0.11, 900 + intensity * 400, 0.09 + intensity * 0.06, 'lowpass');
    this.tone(70 + Math.random() * 20, 0.09, 0.035);
  }

  land(impact: number): void {
    this.burst(0.2, 380, 0.12 + impact * 0.2);
    this.tone(58, 0.18, 0.1 + impact * 0.12, 'sine', 0, 40);
  }

  vehicleImpact(strength: number): void {
    const s = clamp(strength / 20, 0.15, 1);
    this.burst(0.28, 1200, 0.18 * s, 'bandpass');
    this.tone(48, 0.3, 0.2 * s, 'sine', 0, 30);
  }

  horn(): void {
    this.tone(392, 0.4, 0.08, 'sawtooth');
    this.tone(494, 0.4, 0.06, 'sawtooth');
  }

  uiClick(): void {
    this.tone(1200, 0.05, 0.035, 'triangle');
  }

  uiConfirm(): void {
    this.tone(660, 0.08, 0.05, 'triangle');
    this.tone(990, 0.12, 0.04, 'triangle', 0.06);
  }

  notifySuccess(): void {
    this.tone(523.25, 0.16, 0.05, 'sine');
    this.tone(783.99, 0.22, 0.045, 'sine', 0.1);
  }

  notifyWarn(): void {
    this.tone(220, 0.2, 0.05, 'square');
    this.tone(174.61, 0.26, 0.04, 'square', 0.12);
  }

  pickup(): void {
    this.tone(880, 0.09, 0.04, 'triangle');
    this.tone(1320, 0.14, 0.03, 'triangle', 0.07);
  }

  missionComplete(): void {
    const notes = [392, 523.25, 659.25, 783.99];
    notes.forEach((n, i) => this.tone(n, 0.5, 0.05, 'sine', i * 0.13));
  }

  door(): void {
    this.burst(0.16, 600, 0.07);
    this.tone(130, 0.15, 0.04, 'sine');
  }

  thunder(strength: number): void {
    this.burst(1.6, 240, 0.25 * strength, 'lowpass');
    this.tone(42, 1.4, 0.12 * strength, 'sine', 0, 28);
  }

  private distantSiren(): void {
    const ctx = this.ctx;
    if (!ctx || !this.sfxGain) return;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(620, t);
    osc.frequency.linearRampToValueAtTime(820, t + 1.4);
    osc.frequency.linearRampToValueAtTime(620, t + 2.8);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0, t);
    gain.gain.linearRampToValueAtTime(0.012, t + 0.5);
    gain.gain.linearRampToValueAtTime(0, t + 2.9);
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 1200;
    osc.connect(filter).connect(gain).connect(this.sfxGain);
    osc.start(t);
    osc.stop(t + 3);
  }

  dispose(): void {
    try {
      this.engineOsc?.stop();
      this.engineSub?.stop();
      void this.ctx?.close();
    } catch {
      /* ignored */
    }
    this.initialized = false;
    this.ctx = null;
  }
}
