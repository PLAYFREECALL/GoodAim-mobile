import type { WeaponId } from '@sim/types';

export type HapticsMode = 'off' | 'low' | 'high';

/**
 * Two-tier Tactical Combat Haptics Engine inspired by VALORANT Mobile (GameActivity + TGPA):
 * - Zero-latency UI tap (`View.performHapticFeedback`) for HUD controls
 * - Amplitude-sculpted weapon recoil, headshot double-tick, kill confirm, and reload lock
 * - Throttled per-shot cadence so full-auto spray feels crisp instead of muddy
 */
export class HapticsEngine {
  private getMode: () => HapticsMode;
  private lastFireMs = 0;

  constructor(getMode: () => HapticsMode) {
    this.getMode = getMode;
  }

  isSupported(): boolean {
    if (typeof window === 'undefined') return false;
    if (window.NativeDevice) {
      try {
        return Boolean(window.NativeDevice.isHapticsSupported());
      } catch {
        return false;
      }
    }
    return typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function';
  }

  hasAmplitudeControl(): boolean {
    if (typeof window === 'undefined' || !window.NativeDevice) return false;
    try {
      return Boolean(window.NativeDevice.hasAmplitudeControl());
    } catch {
      return false;
    }
  }

  private scaleAmp(amp: number, mode: HapticsMode): number {
    const mult = mode === 'low' ? 0.52 : 1.0;
    return Math.max(20, Math.min(255, Math.round(amp * mult)));
  }

  /** Crisp zero-latency tactile click for HUD buttons (ADS, Jump, Crouch, Walk, Weapon Switch). */
  tap(): void {
    const mode = this.getMode();
    if (mode === 'off') return;
    if (typeof window !== 'undefined' && window.NativeDevice) {
      try {
        if (mode === 'low') {
          window.NativeDevice.hapticPulse(6, 65);
        } else {
          window.NativeDevice.hapticTap();
        }
        return;
      } catch {
        // Fall through
      }
    }
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      try {
        navigator.vibrate(mode === 'low' ? 5 : 8);
      } catch {
        // Ignore blocked vibrate calls
      }
    }
  }

  /** Weapon-tailored physical recoil pulse with anti-mud throttle on full-auto spray. */
  fire(weaponId: WeaponId): void {
    const mode = this.getMode();
    if (mode === 'off') return;

    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (now - this.lastFireMs < 58) return;
    this.lastFireMs = now;

    let dur = 11;
    let amp = 155;
    if (weaponId === 'operator') {
      dur = 24;
      amp = 255;
    } else if (weaponId === 'marshal' || weaponId === 'sheriff' || weaponId === 'guardian') {
      dur = 16;
      amp = 220;
    } else if (weaponId === 'phantom' || weaponId === 'spectre' || weaponId === 'ghost') {
      dur = 8;
      amp = 115;
    } else if (weaponId === 'melee') {
      dur = 10;
      amp = 130;
    }

    const scaledAmp = this.scaleAmp(amp, mode);
    const scaledDur = mode === 'low' ? Math.max(6, Math.round(dur * 0.75)) : dur;

    if (typeof window !== 'undefined' && window.NativeDevice) {
      try {
        window.NativeDevice.hapticPulse(scaledDur, scaledAmp);
        return;
      } catch {
        // Fall through
      }
    }
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      try {
        navigator.vibrate(scaledDur);
      } catch {
        // Ignore
      }
    }
  }

  /** Sharp double-tick confirmation on Headshot dink. */
  headshot(): void {
    const mode = this.getMode();
    if (mode === 'off') return;
    this.lastFireMs = typeof performance !== 'undefined' ? performance.now() : Date.now();

    const a1 = this.scaleAmp(215, mode);
    const a2 = this.scaleAmp(255, mode);
    if (typeof window !== 'undefined' && window.NativeDevice) {
      try {
        window.NativeDevice.hapticDouble(9, a1, 18, 15, a2);
        return;
      } catch {
        // Fall through
      }
    }
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      try {
        navigator.vibrate([9, 18, 14]);
      } catch {
        // Ignore
      }
    }
  }

  /** Punchy confirmation pulse on Bot elimination (stronger on multi-kill streaks). */
  kill(headshot: boolean): void {
    if (headshot) {
      this.headshot();
      return;
    }
    const mode = this.getMode();
    if (mode === 'off') return;
    const amp = this.scaleAmp(190, mode);
    if (typeof window !== 'undefined' && window.NativeDevice) {
      try {
        window.NativeDevice.hapticPulse(16, amp);
        return;
      } catch {
        // Fall through
      }
    }
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      try {
        navigator.vibrate(15);
      } catch {
        // Ignore
      }
    }
  }

  /** Subtle mechanical magazine lock pulse on Reload. */
  reload(): void {
    const mode = this.getMode();
    if (mode === 'off') return;
    const amp = this.scaleAmp(105, mode);
    if (typeof window !== 'undefined' && window.NativeDevice) {
      try {
        window.NativeDevice.hapticDouble(7, amp, 32, 9, amp);
        return;
      } catch {
        // Fall through
      }
    }
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      try {
        navigator.vibrate([7, 30, 9]);
      } catch {
        // Ignore
      }
    }
  }
}
