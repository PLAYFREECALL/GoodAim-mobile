/**
 * Ultra-Low-Latency Mobile Gyroscope Driver
 *
 * Priority pipeline:
 * 1. Native Android 200-400Hz `window.NativeGyro` (SensorManager.TYPE_GYROSCOPE
 *    integrated in nanosecond precision inside NativeGyroBridge.java — zero lag/quantization).
 * 2. Generic Sensor API `new Gyroscope({ frequency: 60, referenceFrame: 'screen' })`
 *    with per-event timestamp integration.
 * 3. `DeviceMotionEvent.rotationRate` with true per-event integration (`rate * dt`),
 *    never overwriting or dropping frames between rAF ticks.
 */

export type GyroSource = 'native-android' | 'generic-sensor' | 'devicemotion' | 'none';

export interface GyroReading {
  yawDegPerSec: number;
  pitchDegPerSec: number;
  active: boolean;
  source: GyroSource;
}

export interface GyroDelta {
  deltaYawDeg: number;
  deltaPitchDeg: number;
  yawDegPerSec: number;
  pitchDegPerSec: number;
  samples: number;
  source: GyroSource;
}

interface NativeGyroApi {
  isAvailable(): boolean;
  start(): boolean;
  stop(): void;
  isRunning(): boolean;
  consume(): string;
  getSamplingHz?: () => number;
  isHighSamplingActive?: () => boolean;
}

interface GenericGyroSensor {
  x: number | null;
  y: number | null;
  z: number | null;
  timestamp: number | null;
  start(): void;
  stop(): void;
  addEventListener(type: string, listener: EventListenerOrEventListenerObject): void;
  removeEventListener(type: string, listener: EventListenerOrEventListenerObject): void;
}

declare global {
  interface Window {
    NativeGyro?: NativeGyroApi;
    Gyroscope?: new (options?: { frequency?: number; referenceFrame?: 'device' | 'screen' }) => GenericGyroSensor;
  }
}

const RAD_TO_DEG = 180 / Math.PI;

export class GyroManager {
  private running = false;
  private source: GyroSource = 'none';
  private genericSensor: GenericGyroSensor | null = null;
  private lastEventMs = 0;
  private hzWindowStartMs = 0;
  private hzWindowSamples = 0;
  private webMeasuredHz = 0;

  // Integrated physical rotation angles accumulated since last rAF consume()
  private accumYawDeg = 0;
  private accumPitchDeg = 0;
  private sampleCount = 0;
  private latestReading: GyroReading = {
    yawDegPerSec: 0,
    pitchDegPerSec: 0,
    active: false,
    source: 'none',
  };

  private onMotionBound: (ev: DeviceMotionEvent) => void;
  private onGenericReadingBound: () => void;

  constructor() {
    this.onMotionBound = this.handleDeviceMotion.bind(this);
    this.onGenericReadingBound = this.handleGenericReading.bind(this);
  }

  private getNativeBridge(): NativeGyroApi | null {
    if (typeof window === 'undefined') return null;
    const ng = window.NativeGyro;
    if (ng && typeof ng.isAvailable === 'function' && ng.isAvailable()) {
      return ng;
    }
    return null;
  }

  isSupported(): boolean {
    if (typeof window === 'undefined') return false;
    return (
      this.getNativeBridge() !== null ||
      typeof window.Gyroscope === 'function' ||
      'DeviceMotionEvent' in window
    );
  }

  isRunning(): boolean {
    return this.running;
  }

  getSource(): GyroSource {
    return this.source;
  }

  getSamplingHz(): number {
    if (!this.running) return 0;
    if (this.source === 'native-android') {
      const ng = this.getNativeBridge();
      if (ng && typeof ng.getSamplingHz === 'function') {
        try {
          return Number(ng.getSamplingHz()) || 0;
        } catch {
          return 0;
        }
      }
      return 200;
    }
    return this.webMeasuredHz;
  }

  isHighSamplingActive(): boolean {
    if (!this.running) return false;
    if (this.source === 'native-android') {
      const ng = this.getNativeBridge();
      if (ng && typeof ng.isHighSamplingActive === 'function') {
        try {
          return Boolean(ng.isHighSamplingActive());
        } catch {
          return true;
        }
      }
      return true;
    }
    return this.webMeasuredHz >= 100;
  }

  protected recordWebSampleTime(nowMs: number): void {
    if (this.hzWindowStartMs <= 0) {
      this.hzWindowStartMs = nowMs;
      this.hzWindowSamples = 0;
      return;
    }
    this.hzWindowSamples++;
    const span = nowMs - this.hzWindowStartMs;
    if (span >= 500) {
      this.webMeasuredHz = Math.round((this.hzWindowSamples * 1000) / span);
      this.hzWindowStartMs = nowMs;
      this.hzWindowSamples = 0;
    }
  }

  getLatestReading(): GyroReading {
    return { ...this.latestReading };
  }

  async enable(): Promise<boolean> {
    if (typeof window === 'undefined') return false;
    if (this.running) return true;

    this.accumYawDeg = 0;
    this.accumPitchDeg = 0;
    this.sampleCount = 0;
    this.lastEventMs = 0;

    // 1. Native Android 200-400Hz SensorManager bridge (best, zero-lag)
    const nativeGyro = this.getNativeBridge();
    if (nativeGyro) {
      try {
        if (nativeGyro.start()) {
          this.running = true;
          this.source = 'native-android';
          this.latestReading.source = 'native-android';
          return true;
        }
      } catch {
        // Fall through to Web APIs
      }
    }

    // 2. Generic Sensor API (`referenceFrame: 'screen'` auto-maps landscape axes!)
    if (typeof window.Gyroscope === 'function') {
      try {
        const sensor = new window.Gyroscope({ frequency: 60, referenceFrame: 'screen' });
        const started = await new Promise<boolean>((resolve) => {
          let settled = false;
          const finish = (ok: boolean) => {
            if (settled) return;
            settled = true;
            resolve(ok);
          };
          sensor.addEventListener('activate', () => finish(true));
          sensor.addEventListener('error', () => finish(false));
          sensor.addEventListener('reading', this.onGenericReadingBound);
          sensor.start();
          window.setTimeout(() => finish(true), 250);
        });
        if (started) {
          this.genericSensor = sensor;
          this.running = true;
          this.source = 'generic-sensor';
          this.latestReading.source = 'generic-sensor';
          return true;
        }
        sensor.stop();
      } catch {
        // Fall through to DeviceMotionEvent
      }
    }

    // 3. Fallback: DeviceMotionEvent (iOS Safari & older WebViews)
    if (!('DeviceMotionEvent' in window)) return false;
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

    window.addEventListener('devicemotion', this.onMotionBound, { passive: true });
    this.running = true;
    this.source = 'devicemotion';
    this.latestReading.source = 'devicemotion';
    return true;
  }

  disable(): void {
    if (!this.running) return;
    if (this.source === 'native-android') {
      this.getNativeBridge()?.stop();
    } else if (this.source === 'generic-sensor' && this.genericSensor) {
      this.genericSensor.removeEventListener('reading', this.onGenericReadingBound);
      try {
        this.genericSensor.stop();
      } catch {
        // ignore
      }
      this.genericSensor = null;
    } else if (this.source === 'devicemotion') {
      window.removeEventListener('devicemotion', this.onMotionBound);
    }

    this.running = false;
    this.source = 'none';
    this.accumYawDeg = 0;
    this.accumPitchDeg = 0;
    this.sampleCount = 0;
    this.lastEventMs = 0;
    this.hzWindowStartMs = 0;
    this.hzWindowSamples = 0;
    this.webMeasuredHz = 0;
    this.latestReading = { yawDegPerSec: 0, pitchDegPerSec: 0, active: false, source: 'none' };
  }

  /**
   * Consumes exact integrated rotation (in degrees) accumulated since the previous frame.
   */
  consumeDelta(): GyroDelta {
    if (!this.running) {
      return {
        deltaYawDeg: 0,
        deltaPitchDeg: 0,
        yawDegPerSec: 0,
        pitchDegPerSec: 0,
        samples: 0,
        source: 'none',
      };
    }

    if (this.source === 'native-android') {
      const ng = this.getNativeBridge();
      if (ng) {
        const raw = ng.consume();
        const parts = raw.split(',');
        const dy = Number(parts[0]) || 0;
        const dp = Number(parts[1]) || 0;
        const ry = Number(parts[2]) || 0;
        const rp = Number(parts[3]) || 0;
        const n = Number(parts[4]) || 0;
        this.latestReading = {
          yawDegPerSec: ry,
          pitchDegPerSec: rp,
          active: Math.abs(ry) + Math.abs(rp) > 0.15,
          source: 'native-android',
        };
        return {
          deltaYawDeg: dy,
          deltaPitchDeg: dp,
          yawDegPerSec: ry,
          pitchDegPerSec: rp,
          samples: n,
          source: 'native-android',
        };
      }
    }

    const out: GyroDelta = {
      deltaYawDeg: this.accumYawDeg,
      deltaPitchDeg: this.accumPitchDeg,
      yawDegPerSec: this.latestReading.yawDegPerSec,
      pitchDegPerSec: this.latestReading.pitchDegPerSec,
      samples: this.sampleCount,
      source: this.source,
    };
    this.accumYawDeg = 0;
    this.accumPitchDeg = 0;
    this.sampleCount = 0;
    return out;
  }

  private handleGenericReading(): void {
    const s = this.genericSensor;
    if (!s || s.x === null || s.y === null) return;
    const now = typeof s.timestamp === 'number' && s.timestamp > 0 ? s.timestamp : performance.now();
    this.recordWebSampleTime(performance.now());

    // Screen referenceFrame: +X right, +Y up, +Z toward user (rad/s)
    // Turn right => negative rotation around +Y; Look up => positive rotation around +X (needs negative deltaPitchDeg)
    const yawRateDeg = -s.y * RAD_TO_DEG;
    const pitchRateDeg = -s.x * RAD_TO_DEG;

    if (this.lastEventMs > 0) {
      const dt = (now - this.lastEventMs) / 1000;
      if (dt > 0 && dt < 0.08) {
        this.accumYawDeg += yawRateDeg * dt;
        this.accumPitchDeg += pitchRateDeg * dt;
        this.sampleCount++;
      }
    }
    this.lastEventMs = now;
    this.latestReading = {
      yawDegPerSec: yawRateDeg,
      pitchDegPerSec: pitchRateDeg,
      active: Math.abs(yawRateDeg) + Math.abs(pitchRateDeg) > 0.15,
      source: 'generic-sensor',
    };
  }

  private handleDeviceMotion(ev: DeviceMotionEvent): void {
    const r = ev.rotationRate;
    if (!r) return;
    const now = performance.now();
    this.recordWebSampleTime(now);

    // W3C rotationRate is in deg/s around device portrait axes: beta=X, gamma=Y, alpha=Z
    const bx = r.beta ?? 0;
    const gy = r.gamma ?? 0;

    const angle =
      typeof screen !== 'undefined' && screen.orientation
        ? screen.orientation.angle
        : 90;

    let yawRateDeg = 0;
    let pitchRateDeg = 0;
    if (angle === 90) {
      // Standard Landscape (top on LEFT)
      yawRateDeg = -bx;
      pitchRateDeg = -gy;
    } else if (angle === 270 || angle === -90) {
      // Reverse Landscape (top on RIGHT)
      yawRateDeg = bx;
      pitchRateDeg = gy;
    } else {
      // Portrait fallback
      yawRateDeg = -gy;
      pitchRateDeg = -bx;
    }

    // Properly integrate each event using actual inter-event dt!
    let dt = 0;
    if (this.lastEventMs > 0) {
      dt = (now - this.lastEventMs) / 1000;
    } else if (typeof ev.interval === 'number' && ev.interval > 0) {
      dt = ev.interval > 1 ? ev.interval / 1000 : ev.interval;
    }
    this.lastEventMs = now;

    if (dt > 0 && dt < 0.08) {
      this.accumYawDeg += yawRateDeg * dt;
      this.accumPitchDeg += pitchRateDeg * dt;
      this.sampleCount++;
    }

    this.latestReading = {
      yawDegPerSec: yawRateDeg,
      pitchDegPerSec: pitchRateDeg,
      active: Math.abs(yawRateDeg) + Math.abs(pitchRateDeg) > 0.15,
      source: 'devicemotion',
    };
  }
}
