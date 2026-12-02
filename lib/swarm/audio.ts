// Web Audio synthesizer — zero audio files. Muted by default; silently no-ops when
// AudioContext is unavailable or blocked.

type AudioCtor = typeof AudioContext;

const PENTA = [293.66, 369.99, 440.0, 554.37, 587.33]; // D4 F#4 A4 C#5 D5

export class SwarmAudio {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  private chordStep = 0;
  muted = true;

  setMuted(m: boolean): void {
    this.muted = m;
    if (!m) this.ensure();
    if (this.ctx && this.ctx.state === 'suspended' && !m) void this.ctx.resume().catch(() => undefined);
  }

  private ensure(): AudioContext | null {
    if (this.ctx) return this.ctx;
    try {
      const w = window as unknown as { AudioContext?: AudioCtor; webkitAudioContext?: AudioCtor };
      const Ctor = w.AudioContext ?? w.webkitAudioContext;
      if (!Ctor) return null;
      this.ctx = new Ctor();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.22;
      this.master.connect(this.ctx.destination);
      const len = Math.floor(this.ctx.sampleRate * 0.25);
      this.noise = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const data = this.noise.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    } catch {
      this.ctx = null;
    }
    return this.ctx;
  }

  private live(): AudioContext | null {
    if (this.muted) return null;
    const ctx = this.ensure();
    return ctx && this.master ? ctx : null;
  }

  private tone(type: OscillatorType, freq: number, durMs: number, gain = 0.6, delayMs = 0): void {
    const ctx = this.live();
    if (!ctx || !this.master) return;
    try {
      const t0 = ctx.currentTime + delayMs / 1000;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = type;
      osc.frequency.value = freq;
      g.gain.setValueAtTime(gain, t0);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + durMs / 1000);
      osc.connect(g).connect(this.master);
      osc.start(t0);
      osc.stop(t0 + durMs / 1000 + 0.02);
    } catch {
      /* ignore */
    }
  }

  private burst(durMs: number, freq: number, gain = 0.5, sweepTo?: number): void {
    const ctx = this.live();
    if (!ctx || !this.master || !this.noise) return;
    try {
      const t0 = ctx.currentTime;
      const src = ctx.createBufferSource();
      src.buffer = this.noise;
      const f = ctx.createBiquadFilter();
      f.type = 'bandpass';
      f.Q.value = 1.4;
      f.frequency.setValueAtTime(freq, t0);
      if (sweepTo) f.frequency.exponentialRampToValueAtTime(sweepTo, t0 + durMs / 1000);
      const g = ctx.createGain();
      g.gain.setValueAtTime(gain, t0);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + durMs / 1000);
      src.connect(f).connect(g).connect(this.master);
      src.start(t0, Math.random() * 0.1);
      src.stop(t0 + durMs / 1000 + 0.01);
    } catch {
      /* ignore */
    }
  }

  rectClick(): void { this.tone('sine', 180, 40, 0.7); }
  rectDone(): void { this.tone('square', 320, 25, 0.25); }
  keyTick(): void { this.burst(2, 4000 * (1 + (Math.random() - 0.5) * 0.3), 0.5); }
  keySpace(): void { this.burst(8, 1200, 0.45); }
  keyChord(): void {
    this.tone('sine', PENTA[this.chordStep % PENTA.length], 160, 0.35);
    this.chordStep++;
  }
  guideSnap(): void { this.tone('sine', 800, 15, 0.6); }
  penTap(): void { this.burst(3, 2000, 0.5); }
  copyWhoosh(): void { this.burst(120, 200, 0.35, 800); }
  finale(): void {
    // D major (D4 + F#4 + A4) — D root to match the PowerShell blue.
    this.tone('sine', 293.66, 900, 0.3);
    this.tone('sine', 369.99, 900, 0.25, 30);
    this.tone('sine', 440.0, 900, 0.22, 60);
  }

  destroy(): void {
    const ctx = this.ctx;
    this.ctx = null;
    this.master = null;
    if (ctx) void ctx.close().catch(() => undefined);
  }
}
