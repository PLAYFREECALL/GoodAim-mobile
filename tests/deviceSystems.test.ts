import { afterEach, describe, expect, it, vi } from 'vitest';
import { HapticsEngine, type HapticsMode } from '@input/haptics';
import { nativeDevice } from '@input/nativeDevice';
import { detectHardwareProfile } from '@render/hardwareTier';

function fakeGl(renderer: string): WebGLRenderingContext {
  return {
    RENDERER: 0x1f01,
    getExtension: () => ({ UNMASKED_RENDERER_WEBGL: 0x9246 }),
    getParameter: () => renderer,
  } as unknown as WebGLRenderingContext;
}

function makeBridge() {
  return {
    getSupportedRefreshRates: vi.fn(() => '60.0, 90.0,120.0,144'),
    getCurrentRefreshRate: vi.fn(() => 119.88),
    setTargetRefreshRate: vi.fn(() => true),
    getSafeInsetsJson: vi.fn(() => '{"left":0,"top":0,"right":0,"bottom":0}'),
    isHapticsSupported: vi.fn(() => true),
    hasAmplitudeControl: vi.fn(() => true),
    hapticTap: vi.fn(),
    hapticPulse: vi.fn(),
    hapticDouble: vi.fn(),
    isSustainedPerformanceSupported: vi.fn(() => true),
    setSustainedPerformanceMode: vi.fn(() => true),
    isSustainedPerformanceEnabled: vi.fn(() => false),
    getThermalStatus: vi.fn(() => 0),
    savePngToGallery: vi.fn(() => true),
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('Hardware tier classifier', () => {
  it('classifies flagship GPUs as Tier 1 / ULTRA', () => {
    vi.stubGlobal('navigator', { hardwareConcurrency: 8, deviceMemory: 12 });
    const p = detectHardwareProfile(fakeGl('Adreno (TM) 750'));
    expect(p.tier).toBe(1);
    expect(p.recommendedQuality).toBe('ultra');
    expect(p.recommendedResolutionScale).toBe(1);
  });

  it('classifies upper-mid GPUs as Tier 2 / HIGH', () => {
    vi.stubGlobal('navigator', { hardwareConcurrency: 8, deviceMemory: 8 });
    const p = detectHardwareProfile(fakeGl('Adreno (TM) 660'));
    expect(p.tier).toBe(2);
    expect(p.recommendedQuality).toBe('high');
  });

  it('classifies budget GPUs / low RAM as Tier 4 / LOW', () => {
    vi.stubGlobal('navigator', { hardwareConcurrency: 8, deviceMemory: 4 });
    expect(detectHardwareProfile(fakeGl('Mali-G52 MC2')).tier).toBe(4);
    vi.stubGlobal('navigator', { hardwareConcurrency: 8, deviceMemory: 2 });
    const p = detectHardwareProfile(fakeGl('Adreno (TM) 750'));
    expect(p.tier).toBe(4);
    expect(p.recommendedQuality).toBe('low');
  });

  it('never recommends an FPS above the display max refresh rate', () => {
    vi.stubGlobal('navigator', { hardwareConcurrency: 8, deviceMemory: 8 });
    const p = detectHardwareProfile(fakeGl('Adreno (TM) 660'));
    // Web fallback supported rates = [60, 90, 120]
    expect(p.recommendedFpsLimit).toBeLessThanOrEqual(120);
  });
});

describe('Native device bridge wrapper', () => {
  it('falls back cleanly without a native bridge', () => {
    vi.stubGlobal('window', {});
    expect(nativeDevice.isNativeAndroid()).toBe(false);
    expect(nativeDevice.getCurrentRefreshRate()).toBe(0);
    expect(() => nativeDevice.setTargetRefreshRate(120)).not.toThrow();
  });

  it('parses refresh rates and delegates to the Android bridge', () => {
    const bridge = makeBridge();
    vi.stubGlobal('window', { NativeDevice: bridge });
    expect(nativeDevice.isNativeAndroid()).toBe(true);
    expect(nativeDevice.getSupportedRefreshRates()).toEqual([60, 90, 120, 144]);
    expect(nativeDevice.getMaxSupportedRefreshRate()).toBe(144);
    expect(nativeDevice.getCurrentRefreshRate()).toBe(120);
    nativeDevice.setTargetRefreshRate(120);
    expect(bridge.setTargetRefreshRate).toHaveBeenCalled();
  });
});

describe('Tactical haptics engine', () => {
  function setup(mode: HapticsMode) {
    const bridge = makeBridge();
    vi.stubGlobal('window', { NativeDevice: bridge });
    let m = mode;
    const engine = new HapticsEngine(() => m);
    return { bridge, engine, setMode: (x: HapticsMode) => (m = x) };
  }

  it('does nothing when OFF', () => {
    const { bridge, engine } = setup('off');
    engine.tap();
    engine.fire('vandal');
    engine.kill(true);
    engine.reload();
    expect(bridge.hapticTap).not.toHaveBeenCalled();
    expect(bridge.hapticPulse).not.toHaveBeenCalled();
    expect(bridge.hapticDouble).not.toHaveBeenCalled();
  });

  it('throttles full-auto fire pulses to >= 58ms apart', () => {
    const { bridge, engine } = setup('high');
    let t = 1000;
    vi.stubGlobal('performance', { now: () => t });
    engine.fire('vandal');
    t += 20;
    engine.fire('vandal');
    t += 20;
    engine.fire('vandal');
    expect(bridge.hapticPulse).toHaveBeenCalledTimes(1);
    t += 60;
    engine.fire('vandal');
    expect(bridge.hapticPulse).toHaveBeenCalledTimes(2);
  });

  it('weights Operator heavier than Phantom and LOW weaker than HIGH', () => {
    const { bridge, engine, setMode } = setup('high');
    let t = 0;
    vi.stubGlobal('performance', { now: () => t });
    t = 100;
    engine.fire('operator');
    t = 300;
    engine.fire('phantom');
    const [opDur, opAmp] = bridge.hapticPulse.mock.calls[0];
    const [phDur, phAmp] = bridge.hapticPulse.mock.calls[1];
    expect(opDur).toBeGreaterThan(phDur);
    expect(opAmp).toBeGreaterThan(phAmp);
    setMode('low');
    t = 500;
    engine.fire('operator');
    const [, lowAmp] = bridge.hapticPulse.mock.calls[2];
    expect(lowAmp).toBeLessThan(opAmp);
  });

  it('uses a double-tick for headshots', () => {
    const { bridge, engine } = setup('high');
    engine.headshot();
    expect(bridge.hapticDouble).toHaveBeenCalledTimes(1);
  });
});
