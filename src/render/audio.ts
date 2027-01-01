import type { WeaponId } from '@sim/types';
import type { AudioVideoSettings } from '@state/settings';

/**
 * Low-latency Web Audio tactical sound engine with DynamicsCompressor mastering.
 * Synthesizes 4-layer firearm transients, metallic headshot dinks, escalating 1-5
 * VALORANT-style kill stingers, reloads, flashbangs, and grounded footsteps/landings.
 */
export class SoundEngine {
  private ctx: AudioContext | null = null;
  private masterBus: AudioNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private footLeft = true;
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

      const comp = this.ctx.createDynamicsCompressor();
      comp.threshold.value = -10;
      comp.knee.value = 12;
      comp.ratio.value = 4;
      comp.attack.value = 0.002;
      comp.release.value = 0.08;
      comp.connect(this.ctx.destination);
      this.masterBus = comp;
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
  }

  private get out(): AudioNode | null {
    return this.masterBus ?? this.ctx?.destination ?? null;
  }

  private getGain(kind: 'sfx' | 'hit'): number {
    const s = this.getSettings();
    const base = kind === 'hit' ? s.hitVolume : s.sfxVolume;
    return Math.max(0, Math.min(1, s.masterVolume * base));
  }

  private createNoiseBuffer(ctx: AudioContext): AudioBuffer {
    const len = Math.floor(ctx.sampleRate * 0.6);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buf;
  }

  playShot(weaponId: WeaponId): void {
    if (!this.ctx || !this.noiseBuffer || !this.out) return;
    const vol = this.getGain('sfx');
    if (vol <= 0.005) return;

    const now = this.ctx.currentTime;
    const jitter = 0.965 + Math.random() * 0.07; // ±3.5% organic pitch variation
    const isSuppressed = weaponId === 'phantom' || weaponId === 'ghost' || weaponId === 'spectre';
    const isSniper = weaponId === 'operator' || weaponId === 'marshal';
    const isHeavy = weaponId === 'vandal' || weaponId === 'sheriff' || weaponId === 'guardian';
    const peak = vol * (isSniper ? 0.78 : isSuppressed ? 0.42 : isHeavy ? 0.62 : 0.48);

    // Layer 1: Crisp mechanical crack transient (0-20ms)
    const crack = this.ctx.createBufferSource();
    crack.buffer = this.noiseBuffer;
    const crackFilter = this.ctx.createBiquadFilter();
    crackFilter.type = 'highpass';
    crackFilter.frequency.setValueAtTime((isSuppressed ? 3200 : 2400) * jitter, now);
    const crackGain = this.ctx.createGain();
    crackGain.gain.setValueAtTime(peak * (isSuppressed ? 0.42 : 0.7), now);
    crackGain.gain.exponentialRampToValueAtTime(0.001, now + (isSuppressed ? 0.016 : 0.022));
    crack.connect(crackFilter).connect(crackGain).connect(this.out);
    crack.start(now);
    crack.stop(now + 0.028);

    // Layer 2: Sculpted gunshot body bark
    const body = this.ctx.createBufferSource();
    body.buffer = this.noiseBuffer;
    const bodyFilter = this.ctx.createBiquadFilter();
    bodyFilter.type = isSuppressed ? 'bandpass' : 'lowpass';
    const bodyStartHz = (isSuppressed ? 2150 : isSniper ? 740 : isHeavy ? 1220 : 1680) * jitter;
    bodyFilter.frequency.setValueAtTime(bodyStartHz, now);
    bodyFilter.frequency.exponentialRampToValueAtTime(isSniper ? 140 : 240, now + (isSniper ? 0.3 : 0.12));
    if (isSuppressed) bodyFilter.Q.value = 1.6;
    const bodyGain = this.ctx.createGain();
    bodyGain.gain.setValueAtTime(peak * (isSuppressed ? 0.65 : 0.85), now);
    bodyGain.gain.exponentialRampToValueAtTime(0.001, now + (isSniper ? 0.36 : isSuppressed ? 0.075 : 0.145));
    body.connect(bodyFilter).connect(bodyGain).connect(this.out);
    body.start(now);
    body.stop(now + (isSniper ? 0.38 : 0.165));

    // Layer 3: Sub-bass punch / recoil weight
    const punch = this.ctx.createOscillator();
    punch.type = isSuppressed ? 'sine' : 'triangle';
    const fStart = (isSniper ? 132 : isHeavy ? 192 : 240) * jitter;
    punch.frequency.setValueAtTime(fStart, now);
    punch.frequency.exponentialRampToValueAtTime(isSniper ? 34 : 42, now + (isSniper ? 0.22 : 0.078));
    const punchGain = this.ctx.createGain();
    punchGain.gain.setValueAtTime(peak * (isSuppressed ? 0.55 : 0.82), now);
    punchGain.gain.exponentialRampToValueAtTime(0.001, now + (isSniper ? 0.24 : 0.088));
    punch.connect(punchGain).connect(this.out);
    punch.start(now);
    punch.stop(now + (isSniper ? 0.26 : 0.095));

    // Layer 4: Subtle bolt clack + Kingdom Range arena room tail
    if (!isSuppressed) {
      const bolt = this.ctx.createOscillator();
      bolt.type = 'triangle';
      bolt.frequency.setValueAtTime(3400 * jitter, now + 0.022);
      bolt.frequency.exponentialRampToValueAtTime(1400, now + 0.042);
      const boltGain = this.ctx.createGain();
      boltGain.gain.setValueAtTime(0.001, now);
      boltGain.gain.setValueAtTime(peak * 0.16, now + 0.022);
      boltGain.gain.exponentialRampToValueAtTime(0.001, now + 0.046);
      bolt.connect(boltGain).connect(this.out);
      bolt.start(now + 0.02);
      bolt.stop(now + 0.05);

      const tail = this.ctx.createBufferSource();
      tail.buffer = this.noiseBuffer;
      const tailFilter = this.ctx.createBiquadFilter();
      tailFilter.type = 'lowpass';
      tailFilter.frequency.setValueAtTime(480, now);
      const tailGain = this.ctx.createGain();
      tailGain.gain.setValueAtTime(peak * 0.14, now + 0.02);
      tailGain.gain.exponentialRampToValueAtTime(0.001, now + (isSniper ? 0.48 : 0.24));
      tail.connect(tailFilter).connect(tailGain).connect(this.out);
      tail.start(now + 0.02);
      tail.stop(now + (isSniper ? 0.5 : 0.26));
    }
  }

  playHit(headshot: boolean): void {
    if (!this.ctx || !this.out) return;
    const vol = this.getGain('hit');
    if (vol <= 0.005) return;

    const style = this.getSettings().hitSound;
    const now = this.ctx.currentTime;

    if (headshot) {
      // Crisp 2-layer metallic dink + crunch
      const fBase = style === 'porphyr' ? 2050 : style === 'synth' ? 2480 : 2340;
      const bell = this.ctx.createOscillator();
      bell.type = style === 'synth' ? 'square' : 'triangle';
      bell.frequency.setValueAtTime(fBase, now);
      bell.frequency.exponentialRampToValueAtTime(fBase * 0.54, now + 0.068);
      const bellGain = this.ctx.createGain();
      bellGain.gain.setValueAtTime(vol * 0.44, now);
      bellGain.gain.exponentialRampToValueAtTime(0.001, now + 0.092);
      bell.connect(bellGain).connect(this.out);
      bell.start(now);
      bell.stop(now + 0.1);

      const ping = this.ctx.createOscillator();
      ping.type = 'sine';
      ping.frequency.setValueAtTime(fBase * 1.5, now);
      ping.frequency.exponentialRampToValueAtTime(fBase * 1.38, now + 0.05);
      const pingGain = this.ctx.createGain();
      pingGain.gain.setValueAtTime(vol * 0.26, now);
      pingGain.gain.exponentialRampToValueAtTime(0.001, now + 0.068);
      ping.connect(pingGain).connect(this.out);
      ping.start(now);
      ping.stop(now + 0.075);

      if (this.noiseBuffer) {
        const crunch = this.ctx.createBufferSource();
        crunch.buffer = this.noiseBuffer;
        const hp = this.ctx.createBiquadFilter();
        hp.type = 'highpass';
        hp.frequency.setValueAtTime(3600, now);
        const cg = this.ctx.createGain();
        cg.gain.setValueAtTime(vol * 0.34, now);
        cg.gain.exponentialRampToValueAtTime(0.001, now + 0.022);
        crunch.connect(hp).connect(cg).connect(this.out);
        crunch.start(now);
        crunch.stop(now + 0.026);
      }
      return;
    }

    // Body kevlar punch
    const thud = this.ctx.createOscillator();
    thud.type = style === 'synth' ? 'square' : 'triangle';
    thud.frequency.setValueAtTime(520, now);
    thud.frequency.exponentialRampToValueAtTime(195, now + 0.052);
    const tg = this.ctx.createGain();
    tg.gain.setValueAtTime(vol * 0.32, now);
    tg.gain.exponentialRampToValueAtTime(0.001, now + 0.06);
    thud.connect(tg).connect(this.out);
    thud.start(now);
    thud.stop(now + 0.065);

    if (this.noiseBuffer) {
      const snap = this.ctx.createBufferSource();
      snap.buffer = this.noiseBuffer;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(1600, now);
      bp.Q.value = 1.4;
      const sg = this.ctx.createGain();
      sg.gain.setValueAtTime(vol * 0.2, now);
      sg.gain.exponentialRampToValueAtTime(0.001, now + 0.03);
      snap.connect(bp).connect(sg).connect(this.out);
      snap.start(now);
      snap.stop(now + 0.035);
    }
  }

  playKill(streak: number, headshot: boolean): void {
    if (!this.ctx || !this.out) return;
    const vol = this.getGain('hit');
    if (vol <= 0.005) return;

    // Escalating pentatonic VALORANT-like kill banner chord (1..5) + sub impact
    const freqs = [440, 523.25, 587.33, 659.25, 783.99];
    const baseFreq = freqs[Math.max(0, Math.min(4, streak - 1))];
    const now = this.ctx.currentTime;

    const sub = this.ctx.createOscillator();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(140, now);
    sub.frequency.exponentialRampToValueAtTime(48, now + 0.14);
    const subGain = this.ctx.createGain();
    subGain.gain.setValueAtTime(vol * 0.34, now);
    subGain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    sub.connect(subGain).connect(this.out);
    sub.start(now);
    sub.stop(now + 0.2);

    const notes = headshot ? [baseFreq, baseFreq * 1.5, baseFreq * 2] : [baseFreq, baseFreq * 1.5];
    for (let i = 0; i < notes.length; i++) {
      const osc = this.ctx.createOscillator();
      osc.type = i === 2 ? 'sine' : 'triangle';
      const t0 = now + i * 0.022;
      osc.frequency.setValueAtTime(notes[i], t0);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(vol * (i === 2 ? 0.22 : 0.32), t0);
      g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.3 + i * 0.06);
      osc.connect(g).connect(this.out);
      osc.start(t0);
      osc.stop(t0 + 0.42);
    }
  }

  playFootstep(running = true): void {
    if (!this.ctx || !this.noiseBuffer || !this.out) return;
    const vol = this.getGain('sfx');
    if (vol <= 0.005) return;

    const now = this.ctx.currentTime;
    const alt = this.footLeft ? 0.94 : 1.07;
    this.footLeft = !this.footLeft;

    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(380 * alt, now);
    bp.Q.value = 1.2;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(vol * (running ? 0.18 : 0.09), now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.048);
    src.connect(bp).connect(g).connect(this.out);
    src.start(now);
    src.stop(now + 0.055);

    const heel = this.ctx.createOscillator();
    heel.type = 'sine';
    heel.frequency.setValueAtTime(118 * alt, now);
    heel.frequency.exponentialRampToValueAtTime(52, now + 0.04);
    const hg = this.ctx.createGain();
    hg.gain.setValueAtTime(vol * (running ? 0.15 : 0.07), now);
    hg.gain.exponentialRampToValueAtTime(0.001, now + 0.045);
    heel.connect(hg).connect(this.out);
    heel.start(now);
    heel.stop(now + 0.05);
  }

  playLand(): void {
    if (!this.ctx || !this.noiseBuffer || !this.out) return;
    const vol = this.getGain('sfx');
    if (vol <= 0.005) return;

    const now = this.ctx.currentTime;
    const thud = this.ctx.createOscillator();
    thud.type = 'sine';
    thud.frequency.setValueAtTime(125, now);
    thud.frequency.exponentialRampToValueAtTime(38, now + 0.095);
    const tg = this.ctx.createGain();
    tg.gain.setValueAtTime(vol * 0.34, now);
    tg.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
    thud.connect(tg).connect(this.out);
    thud.start(now);
    thud.stop(now + 0.12);

    const grit = this.ctx.createBufferSource();
    grit.buffer = this.noiseBuffer;
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(750, now);
    const gg = this.ctx.createGain();
    gg.gain.setValueAtTime(vol * 0.16, now);
    gg.gain.exponentialRampToValueAtTime(0.001, now + 0.07);
    grit.connect(lp).connect(gg).connect(this.out);
    grit.start(now);
    grit.stop(now + 0.08);
  }

  playFlashThrow(): void {
    if (!this.ctx || !this.out) return;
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
    osc.connect(g).connect(this.out);
    osc.start(now);
    osc.stop(now + 0.34);
  }

  playFlashPop(dodged: boolean): void {
    if (!this.ctx || !this.out) return;
    const vol = this.getGain('sfx');
    if (vol <= 0.005) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(dodged ? 880 : 3200, now);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(vol * (dodged ? 0.16 : 0.32), now);
    g.gain.exponentialRampToValueAtTime(0.001, now + (dodged ? 0.12 : 0.65));
    osc.connect(g).connect(this.out);
    osc.start(now);
    osc.stop(now + (dodged ? 0.14 : 0.7));
  }

  playReload(): void {
    if (!this.ctx || !this.out) return;
    const vol = this.getGain('sfx');
    if (vol <= 0.005) return;
    const now = this.ctx.currentTime;
    // Two-stage tactical mag click
    for (const [offset, f] of [
      [0, 380],
      [0.08, 620],
    ] as const) {
      const osc = this.ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f, now + offset);
      osc.frequency.exponentialRampToValueAtTime(f * 0.6, now + offset + 0.05);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(vol * 0.2, now + offset);
      g.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.06);
      osc.connect(g).connect(this.out);
      osc.start(now + offset);
      osc.stop(now + offset + 0.065);
    }
  }

  playMetronomeTick(accent: boolean): void {
    if (!this.ctx || !this.out) return;
    const vol = this.getGain('sfx');
    if (vol <= 0.005) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(accent ? 1320 : 880, now);
    osc.frequency.exponentialRampToValueAtTime(accent ? 660 : 440, now + 0.032);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(vol * (accent ? 0.3 : 0.19), now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.038);
    osc.connect(g).connect(this.out);
    osc.start(now);
    osc.stop(now + 0.042);
  }

  playSpikeBeep(urgent: boolean): void {
    if (!this.ctx || !this.out) return;
    const vol = this.getGain('sfx');
    if (vol <= 0.005) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(urgent ? 1680 : 1120, now);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(vol * (urgent ? 0.24 : 0.15), now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.065);
    osc.connect(g).connect(this.out);
    osc.start(now);
    osc.stop(now + 0.072);
  }

  playDefuseStart(): void {
    if (!this.ctx || !this.out) return;
    const vol = this.getGain('sfx');
    if (vol <= 0.005) return;
    const now = this.ctx.currentTime;
    // Iconic ascending tactical defuse-kit activation chime (audible bait cue)
    for (const [offset, freq, dur] of [
      [0, 660, 0.06],
      [0.055, 990, 0.08],
      [0.115, 1320, 0.11],
    ] as const) {
      const osc = this.ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now + offset);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(vol * 0.26, now + offset);
      g.gain.exponentialRampToValueAtTime(0.001, now + offset + dur);
      osc.connect(g).connect(this.out);
      osc.start(now + offset);
      osc.stop(now + offset + dur + 0.01);
    }
  }

  playDefuseHalf(): void {
    if (!this.ctx || !this.out) return;
    const vol = this.getGain('sfx');
    if (vol <= 0.005) return;
    const now = this.ctx.currentTime;
    // Distinct metallic lock-in chime for 50% Spike checkpoint
    for (const [offset, freq] of [
      [0, 880],
      [0.07, 1318.5],
    ] as const) {
      const osc = this.ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + offset);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(vol * 0.3, now + offset);
      g.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.16);
      osc.connect(g).connect(this.out);
      osc.start(now + offset);
      osc.stop(now + offset + 0.18);
    }
  }

  playDefuseComplete(): void {
    if (!this.ctx || !this.out) return;
    const vol = this.getGain('sfx');
    if (vol <= 0.005) return;
    const now = this.ctx.currentTime;
    for (const [offset, freq] of [
      [0, 587.33],
      [0.06, 880],
      [0.12, 1174.66],
    ] as const) {
      const osc = this.ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now + offset);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(vol * 0.28, now + offset);
      g.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.35);
      osc.connect(g).connect(this.out);
      osc.start(now + offset);
      osc.stop(now + offset + 0.38);
    }
  }

  playVanishWhoosh(): void {
    if (!this.ctx || !this.out) return;
    const vol = this.getGain('sfx');
    if (vol <= 0.005) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(520, now);
    osc.frequency.exponentialRampToValueAtTime(140, now + 0.14);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(vol * 0.22, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    osc.connect(g).connect(this.out);
    osc.start(now);
    osc.stop(now + 0.17);
  }
}
