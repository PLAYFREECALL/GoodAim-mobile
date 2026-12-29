import type { WeaponId } from '@sim/types';
import type { AudioVideoSettings } from '@state/settings';

/**
 * Low-latency Web Audio procedural tactical sound engine.
 * Synthesizes distinct weapon shots, crisp/porphyr hitmarkers,
 * escalating 1-5 VALORANT kill chimes, reloads, and flashbang cues.
 */
export class SoundEngine {
  private ctx: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private getSettings: () => AudioVideoSettings;

  constructor(getSettings: () => AudioVideoSettings) {
    this.getSettings = getSettings;
  }

  unlock(): void {
    if (typeof window === 'undefined') return;
    if (!this.ctx) {
      const AC =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.noiseBuffer = this.createNoiseBuffer(this.ctx);
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
  }

  private getGain(kind: 'sfx' | 'hit'): number {
    const s = this.getSettings();
    const base = kind === 'hit' ? s.hitVolume : s.sfxVolume;
    return Math.max(0, Math.min(1, s.masterVolume * base));
  }

  private createNoiseBuffer(ctx: AudioContext): AudioBuffer {
    const len = Math.floor(ctx.sampleRate * 0.5);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buf;
  }

  playShot(weaponId: WeaponId): void {
    if (!this.ctx || !this.noiseBuffer) return;
    const vol = this.getGain('sfx');
    if (vol <= 0.005) return;

    const now = this.ctx.currentTime;
    const isSuppressed = weaponId === 'phantom' || weaponId === 'ghost' || weaponId === 'spectre';
    const isSniper = weaponId === 'operator' || weaponId === 'marshal';
    const isHeavy = weaponId === 'vandal' || weaponId === 'sheriff' || weaponId === 'guardian';

    // Noise burst (gun crack)
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = isSuppressed ? 'bandpass' : 'lowpass';
    filter.frequency.setValueAtTime(isSuppressed ? 1650 : isSniper ? 900 : isHeavy ? 1400 : 1800, now);
    filter.frequency.exponentialRampToValueAtTime(220, now + (isSniper ? 0.28 : 0.11));

    const gain = this.ctx.createGain();
    const peak = vol * (isSniper ? 0.72 : isSuppressed ? 0.34 : 0.52);
    gain.gain.setValueAtTime(peak, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + (isSniper ? 0.32 : isSuppressed ? 0.09 : 0.14));

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.ctx.destination);
    src.start(now);
    src.stop(now + (isSniper ? 0.34 : 0.16));

    // Low punch oscillator
    const osc = this.ctx.createOscillator();
    osc.type = isSuppressed ? 'sine' : 'triangle';
    const startHz = isSniper ? 140 : isHeavy ? 190 : 250;
    osc.frequency.setValueAtTime(startHz, now);
    osc.frequency.exponentialRampToValueAtTime(42, now + (isSniper ? 0.2 : 0.075));

    const oscGain = this.ctx.createGain();
    oscGain.gain.setValueAtTime(peak * 0.75, now);
    oscGain.gain.exponentialRampToValueAtTime(0.001, now + (isSniper ? 0.22 : 0.085));

    osc.connect(oscGain);
    oscGain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + (isSniper ? 0.24 : 0.09));
  }

  playHit(headshot: boolean): void {
    if (!this.ctx) return;
    const vol = this.getGain('hit');
    if (vol <= 0.005) return;

    const style = this.getSettings().hitSound;
    const now = this.ctx.currentTime;

    const osc = this.ctx.createOscillator();
    osc.type = style === 'synth' ? 'square' : style === 'porphyr' ? 'triangle' : 'sine';
    const f0 = headshot ? (style === 'porphyr' ? 1680 : 1950) : 780;
    const f1 = headshot ? 940 : 420;
    osc.frequency.setValueAtTime(f0, now);
    osc.frequency.exponentialRampToValueAtTime(f1, now + 0.055);

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(vol * (headshot ? 0.45 : 0.28), now);
    g.gain.exponentialRampToValueAtTime(0.001, now + (headshot ? 0.09 : 0.055));

    osc.connect(g);
    g.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.1);
  }

  playKill(streak: number, headshot: boolean): void {
    if (!this.ctx) return;
    const vol = this.getGain('hit');
    if (vol <= 0.005) return;

    // Escalating pentatonic VALORANT-like kill banner chord (1..5)
    const freqs = [440, 523.25, 587.33, 659.25, 783.99];
    const baseFreq = freqs[Math.max(0, Math.min(4, streak - 1))];
    const now = this.ctx.currentTime;

    const notes = headshot ? [baseFreq, baseFreq * 1.5] : [baseFreq];
    for (let i = 0; i < notes.length; i++) {
      const osc = this.ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(notes[i], now + i * 0.025);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(vol * 0.36, now + i * 0.025);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.28 + i * 0.04);
      osc.connect(g);
      g.connect(this.ctx.destination);
      osc.start(now + i * 0.025);
      osc.stop(now + 0.34);
    }
  }

  playFlashThrow(): void {
    if (!this.ctx) return;
    const vol = this.getGain('sfx');
    if (vol <= 0.005) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(620, now);
    osc.frequency.exponentialRampToValueAtTime(1450, now + 0.28);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(vol * 0.24, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.32);
    osc.connect(g);
    g.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.34);
  }

  playFlashPop(dodged: boolean): void {
    if (!this.ctx) return;
    const vol = this.getGain('sfx');
    if (vol <= 0.005) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(dodged ? 880 : 3200, now);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(vol * (dodged ? 0.16 : 0.32), now);
    g.gain.exponentialRampToValueAtTime(0.001, now + (dodged ? 0.12 : 0.65));
    osc.connect(g);
    g.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + (dodged ? 0.14 : 0.7));
  }

  playReload(): void {
    if (!this.ctx) return;
    const vol = this.getGain('sfx');
    if (vol <= 0.005) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'square';
    osc.frequency.setValueAtTime(340, now);
    osc.frequency.setValueAtTime(520, now + 0.07);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(vol * 0.16, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
    osc.connect(g);
    g.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.15);
  }
}
