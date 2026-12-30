/**
 * Typed TypeScript wrapper for Android `window.NativeDevice` (NativeDeviceBridge.java)
 * with clean cross-platform fallbacks for Web / iOS Safari / Desktop browsers.
 */

export interface SafeAreaInsets {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export type ThermalLevel = 'cool' | 'warm' | 'hot' | 'throttling';

interface NativeDeviceApi {
  getSupportedRefreshRates(): string;
  getCurrentRefreshRate(): number;
  setTargetRefreshRate(targetHz: number): boolean;
  getSafeInsetsJson(): string;
  isHapticsSupported(): boolean;
  hasAmplitudeControl(): boolean;
  hapticTap(): void;
  hapticPulse(durationMs: number, amplitude: number): void;
  hapticDouble(d1: number, a1: number, gapMs: number, d2: number, a2: number): void;
  isSustainedPerformanceSupported(): boolean;
  setSustainedPerformanceMode(enable: boolean): boolean;
  isSustainedPerformanceEnabled(): boolean;
  getThermalStatus(): number;
  savePngToGallery(base64Png: string, fileName: string): boolean;
}

declare global {
  interface Window {
    NativeDevice?: NativeDeviceApi;
  }
}

function getBridge(): NativeDeviceApi | null {
  if (typeof window === 'undefined') return null;
  return window.NativeDevice ?? null;
}

export const nativeDevice = {
  isNativeAndroid(): boolean {
    return getBridge() !== null;
  },

  getSupportedRefreshRates(): number[] {
    const b = getBridge();
    if (!b) return [60, 90, 120];
    try {
      const raw = b.getSupportedRefreshRates();
      const parsed = raw
        .split(',')
        .map((x) => Number(x.trim()))
        .filter((n) => Number.isFinite(n) && n >= 30);
      return parsed.length > 0 ? parsed : [60];
    } catch {
      return [60];
    }
  },

  getMaxSupportedRefreshRate(): number {
    const rates = this.getSupportedRefreshRates();
    return Math.max(60, ...rates);
  },

  getCurrentRefreshRate(): number {
    const b = getBridge();
    if (!b) return 0;
    try {
      return Math.round(b.getCurrentRefreshRate());
    } catch {
      return 60;
    }
  },

  setTargetRefreshRate(fpsLimit: number): void {
    const b = getBridge();
    if (!b) return;
    try {
      // 0 = unlock highest native Display.Mode refresh rate
      b.setTargetRefreshRate(fpsLimit <= 0 ? 0 : fpsLimit);
    } catch {
      // Ignore on older WebViews
    }
  },

  getSafeInsets(): SafeAreaInsets {
    const b = getBridge();
    if (!b) return { left: 0, top: 0, right: 0, bottom: 0 };
    try {
      const parsed = JSON.parse(b.getSafeInsetsJson()) as Partial<SafeAreaInsets>;
      return {
        left: Number(parsed.left) || 0,
        top: Number(parsed.top) || 0,
        right: Number(parsed.right) || 0,
        bottom: Number(parsed.bottom) || 0,
      };
    } catch {
      return { left: 0, top: 0, right: 0, bottom: 0 };
    }
  },

  isSustainedPerformanceSupported(): boolean {
    const b = getBridge();
    if (!b) return false;
    try {
      return Boolean(b.isSustainedPerformanceSupported());
    } catch {
      return false;
    }
  },

  setSustainedPerformanceMode(enable: boolean): boolean {
    const b = getBridge();
    if (!b) return false;
    try {
      return Boolean(b.setSustainedPerformanceMode(enable));
    } catch {
      return false;
    }
  },

  getThermalLevel(): ThermalLevel {
    const b = getBridge();
    if (!b) return 'cool';
    try {
      const code = Number(b.getThermalStatus()) || 0;
      // Android PowerManager.THERMAL_STATUS_*: 0=NONE, 1=LIGHT, 2=MODERATE, 3=SEVERE, 4+=CRITICAL
      if (code <= 0) return 'cool';
      if (code === 1) return 'warm';
      if (code === 2) return 'hot';
      return 'throttling';
    } catch {
      return 'cool';
    }
  },

  savePngToGallery(dataUrl: string, fileName: string): boolean {
    const b = getBridge();
    if (!b) return false;
    try {
      return Boolean(b.savePngToGallery(dataUrl, fileName));
    } catch {
      return false;
    }
  },
};
