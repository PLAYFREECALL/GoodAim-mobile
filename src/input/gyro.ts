/**
 * Mobile Gyroscope Driver
 * Reads angular velocity via `DeviceMotionEvent.rotationRate` (with iOS 13+ permission
 * support) and maps axes automatically for Landscape-Primary & Landscape-Secondary.
 */

export interface GyroReading {
  yawDegPerSec: number;
  pitchDegPerSec: number;
  active: boolean;
}

export class GyroManager {
  private supported = typeof window !== 'undefined' && 'DeviceMotionEvent' in window;
  private running = false;
  private lastTimestamp = 0;
  private pendingYaw = 0;
  private pendingPitch = 0;
  private latestReading: GyroReading = { yawDegPerSec: 0, pitchDegPerSec: 0, active: false };
  private onMotionBound: (ev: DeviceMotionEvent) => void;

  constructor() {
    this.onMotionBound = this.handleDeviceMotion.bind(this);
  }

  isSupported(): boolean {
    return this.supported;
  }

  isRunning(): boolean {
    return this.running;
  }

  getLatestReading(): GyroReading {
    return { ...this.latestReading };
  }

  async enable(): Promise<boolean> {
    if (!this.supported) return false;
    if (this.running) return true;

    // iOS 13+ requires explicit permission gesture
    const dme = DeviceMotionEvent as unknown as {
      requestPermission?: () => Promise<'granted' | 'denied'>;
    };
    if (typeof dme.requestPermission === 'function') {
      try {
        const res = await dme.requestPermission();
        if (res !== 'granted') return false;
      } catch {
        return false;
      }
    }

    this.lastTimestamp = performance.now();
    window.addEventListener('devicemotion', this.onMotionBound, { passive: true });
    this.running = true;
    return true;
  }

  disable(): void {
    if (!this.running) return;
    window.removeEventListener('devicemotion', this.onMotionBound);
    this.running = false;
    this.pendingYaw = 0;
    this.pendingPitch = 0;
    this.latestReading = { yawDegPerSec: 0, pitchDegPerSec: 0, active: false };
  }

  consumeAccumulated(): { yawDegPerSec: number; pitchDegPerSec: number; dtSeconds: number } {
    const now = performance.now();
    const dt = Math.max(0.004, Math.min(0.05, (now - this.lastTimestamp) / 1000));
    this.lastTimestamp = now;
    const out = {
      yawDegPerSec: this.pendingYaw,
      pitchDegPerSec: this.pendingPitch,
      dtSeconds: dt,
    };
    this.pendingYaw = 0;
    this.pendingPitch = 0;
    return out;
  }

  private handleDeviceMotion(ev: DeviceMotionEvent): void {
    const r = ev.rotationRate;
    if (!r) return;
    const alpha = r.alpha ?? 0;
    const beta = r.beta ?? 0;
    const gamma = r.gamma ?? 0;

    // Map device axes to screen landscape orientation
    const angle =
      typeof screen !== 'undefined' && screen.orientation
        ? screen.orientation.angle
        : 90;

    let yawRate = 0;
    let pitchRate = 0;
    if (angle === 90) {
      // Landscape-primary (home button / USB on right)
      yawRate = -beta;
      pitchRate = -gamma;
    } else if (angle === 270 || angle === -90) {
      // Landscape-secondary (rotated opposite)
      yawRate = beta;
      pitchRate = gamma;
    } else {
      // Portrait fallback
      yawRate = -alpha;
      pitchRate = -beta;
    }

    this.pendingYaw = yawRate;
    this.pendingPitch = pitchRate;
    this.latestReading = {
      yawDegPerSec: yawRate,
      pitchDegPerSec: pitchRate,
      active: Math.abs(yawRate) + Math.abs(pitchRate) > 0.1,
    };
  }
}
