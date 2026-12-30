import { describe, expect, it } from 'vitest';
import {
  computeGyroLookDelta,
  computeTouchLookDelta,
  createDefaultSensitivity,
} from '@input/sensitivity';

describe('VALORANT Mobile Touch & Gyroscope Sensitivity Engine', () => {
  it('Fixed Speed is linear with swipe distance while Speed Acceleration boosts fast flicks', () => {
    const sens = createDefaultSensitivity();
    sens.touch.turnAssist = false;
    sens.touch.rotationMode = 'fixed';

    const slowFixed = computeTouchLookDelta(sens.touch, {
      deltaX: 50,
      deltaY: 0,
      dtSeconds: 0.2,
      viewportWidth: 900,
      firing: false,
      zoom: 1,
    });
    const fastFixed = computeTouchLookDelta(sens.touch, {
      deltaX: 50,
      deltaY: 0,
      dtSeconds: 0.02,
      viewportWidth: 900,
      firing: false,
      zoom: 1,
    });
    expect(slowFixed.yawDeg).toBeCloseTo(fastFixed.yawDeg, 5);

    sens.touch.rotationMode = 'acceleration';
    sens.touch.accelerationStrength = 120;
    const slowAccel = computeTouchLookDelta(sens.touch, {
      deltaX: 50,
      deltaY: 0,
      dtSeconds: 0.25,
      viewportWidth: 900,
      firing: false,
      zoom: 1,
    });
    const fastAccel = computeTouchLookDelta(sens.touch, {
      deltaX: 50,
      deltaY: 0,
      dtSeconds: 0.02,
      viewportWidth: 900,
      firing: false,
      zoom: 1,
    });
    expect(fastAccel.yawDeg).toBeGreaterThan(slowAccel.yawDeg * 1.4);
  });

  it('applies Vertical Y-Axis %, Separate Firing Sens, and Turn Assist accurately', () => {
    const sens = createDefaultSensitivity();
    sens.touch.turnAssist = false;
    sens.touch.verticalRatioPercent = 50;
    const equalSwipe = computeTouchLookDelta(sens.touch, {
      deltaX: 40,
      deltaY: 40,
      dtSeconds: 0.016,
      viewportWidth: 800,
      firing: false,
      zoom: 1,
    });
    expect(equalSwipe.pitchDeg).toBeCloseTo(equalSwipe.yawDeg * 0.5, 4);

    sens.touch.firingUsesCameraSens = false;
    sens.touch.overallPercent = 60;
    sens.touch.firingPercent = 30;
    const hip = computeTouchLookDelta(sens.touch, {
      deltaX: 40,
      deltaY: 0,
      dtSeconds: 0.016,
      viewportWidth: 800,
      firing: false,
      zoom: 1,
    });
    const firing = computeTouchLookDelta(sens.touch, {
      deltaX: 40,
      deltaY: 0,
      dtSeconds: 0.016,
      viewportWidth: 800,
      firing: true,
      zoom: 1,
    });
    expect(firing.yawDeg).toBeCloseTo(hip.yawDeg * 0.5, 4);
  });

  it('enforces Gyroscope Off / ADS Only / Always, Invert X/Y, and Separate Firing Gyro Sens', () => {
    const sens = createDefaultSensitivity();

    sens.gyro.mode = 'off';
    expect(
      computeGyroLookDelta(sens.gyro, {
        rotYawDegPerSec: 60,
        rotPitchDegPerSec: 30,
        dtSeconds: 0.016,
        firing: false,
        zoom: 1,
      }).yawDeg,
    ).toBe(0);

    sens.gyro.mode = 'ads';
    expect(
      computeGyroLookDelta(sens.gyro, {
        rotYawDegPerSec: 60,
        rotPitchDegPerSec: 0,
        dtSeconds: 0.016,
        firing: false,
        zoom: 1,
      }).yawDeg,
    ).toBe(0);
    expect(
      computeGyroLookDelta(sens.gyro, {
        rotYawDegPerSec: 60,
        rotPitchDegPerSec: 0,
        dtSeconds: 0.016,
        firing: false,
        zoom: 1.25,
      }).yawDeg,
    ).toBeGreaterThan(0);

    sens.gyro.mode = 'always';
    sens.gyro.overallPercent = 50;
    sens.gyro.firingUsesGyroSens = false;
    sens.gyro.firingPercent = 25;
    sens.gyro.invertX = true;

    const normal = computeGyroLookDelta(sens.gyro, {
      rotYawDegPerSec: 40,
      rotPitchDegPerSec: 0,
      dtSeconds: 0.02,
      firing: false,
      zoom: 1,
    });
    const firing = computeGyroLookDelta(sens.gyro, {
      rotYawDegPerSec: 40,
      rotPitchDegPerSec: 0,
      dtSeconds: 0.02,
      firing: true,
      zoom: 1,
    });
    expect(normal.yawDeg).toBeLessThan(0); // inverted X
    expect(firing.yawDeg).toBeCloseTo(normal.yawDeg * 0.5, 4);

    // Pre-integrated native Android 400Hz delta mode
    sens.gyro.invertX = false;
    sens.gyro.overallPercent = 50; // 50% * 3.0 = 1.5x gain
    sens.gyro.verticalRatioPercent = 60;
    const integrated = computeGyroLookDelta(sens.gyro, {
      deltaYawDeg: 2.0,
      deltaPitchDeg: -2.0,
      firing: false,
      zoom: 1,
    });
    expect(integrated.yawDeg).toBeCloseTo(3.0, 4);
    expect(integrated.pitchDeg).toBeCloseTo(-1.8, 4);
  });
});
