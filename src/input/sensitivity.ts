/**
 * Authentic VALORANT Mobile (CN) Touch & Gyroscope Sensitivity System
 * Modeled directly from reference screenshots:
 * - Touch: Preset (Low/Mid/High/Custom), Rotation Mode (Fixed Speed / Speed Accel),
 *   Turn Assist, One-Key Unified Scaling, Firing Uses Camera Sens, Y-Axis %, Scope Mults
 * - Gyro: Mode (Off / ADS Only / Always On), Invert X/Y, One-Key Unified Scaling,
 *   Firing Uses Gyro Sens, Separate Firing Gyro Sens, Gyro Y-Axis %, Scope Mults
 */

export type TouchPresetId = 'low' | 'medium' | 'high' | 'custom';
export type RotationMode = 'fixed' | 'acceleration';
export type GyroMode = 'off' | 'ads' | 'always';

export interface TouchSensitivityConfig {
  preset: TouchPresetId;
  rotationMode: RotationMode;
  accelerationStrength: number; // 0..200% (used when rotationMode === 'acceleration')
  turnAssist: boolean;
  unifiedScaling: boolean;
  overallPercent: number; // 1..300 (default 44% per screenshot)
  firingUsesCameraSens: boolean;
  firingPercent: number; // 1..300 (used when firingUsesCameraSens === false)
  verticalRatioPercent: number; // 10..200 (default 80% per screenshot)
  adsMultiplier: number; // 0.2..2.5 (1.25x / 1.5x)
  scope25xMultiplier: number; // 0.2..2.5
  scope50xMultiplier: number; // 0.2..2.5
}

export interface GyroSensitivityConfig {
  mode: GyroMode;
  invertX: boolean;
  invertY: boolean;
  unifiedScaling: boolean;
  overallPercent: number; // 1..300 (default 35% per screenshot; recommended = 45%)
  firingUsesGyroSens: boolean;
  firingPercent: number; // 1..300 (default 27% per screenshot)
  verticalRatioPercent: number; // 10..200 (default 66% per screenshot)
  adsMultiplier: number;
  scope25xMultiplier: number;
  scope50xMultiplier: number;
}

export interface SensitivitySettings {
  touch: TouchSensitivityConfig;
  gyro: GyroSensitivityConfig;
  mouseSens: number; // Desktop test fallback (VALORANT PC scale, e.g. 0.35)
}

export const TOUCH_PRESETS: Record<Exclude<TouchPresetId, 'custom'>, Partial<TouchSensitivityConfig>> = {
  low: {
    preset: 'low',
    overallPercent: 30,
    firingPercent: 28,
    verticalRatioPercent: 75,
    rotationMode: 'fixed',
    turnAssist: false,
  },
  medium: {
    preset: 'medium',
    overallPercent: 44,
    firingPercent: 44,
    verticalRatioPercent: 80,
    rotationMode: 'fixed',
    turnAssist: true,
  },
  high: {
    preset: 'high',
    overallPercent: 68,
    firingPercent: 62,
    verticalRatioPercent: 85,
    rotationMode: 'acceleration',
    accelerationStrength: 85,
    turnAssist: true,
  },
};

export interface ProSensitivityPreset {
  id: string;
  name: string;
  tag: string;
  touch: Partial<TouchSensitivityConfig>;
  gyro: Partial<GyroSensitivityConfig>;
}

export const PRO_SENSITIVITY_PRESETS: ProSensitivityPreset[] = [
  {
    id: 'valm-default',
    name: 'VALORANT Mobile Balanced',
    tag: 'Fixed + Always Gyro',
    touch: {
      preset: 'custom',
      rotationMode: 'fixed',
      turnAssist: true,
      overallPercent: 44,
      firingUsesCameraSens: true,
      firingPercent: 44,
      verticalRatioPercent: 80,
    },
    gyro: {
      mode: 'always',
      overallPercent: 35,
      firingUsesGyroSens: false,
      firingPercent: 27,
      verticalRatioPercent: 66,
    },
  },
  {
    id: 'skix-claw',
    name: 'Skix 4-Finger Precision',
    tag: 'Low Touch + High Gyro',
    touch: {
      preset: 'custom',
      rotationMode: 'fixed',
      turnAssist: true,
      overallPercent: 38,
      firingUsesCameraSens: false,
      firingPercent: 32,
      verticalRatioPercent: 75,
    },
    gyro: {
      mode: 'always',
      overallPercent: 52,
      firingUsesGyroSens: false,
      firingPercent: 40,
      verticalRatioPercent: 72,
    },
  },
  {
    id: 'thumb-accel',
    name: '2-Finger Speed Flick',
    tag: 'Speed Accel + ADS Gyro',
    touch: {
      preset: 'custom',
      rotationMode: 'acceleration',
      accelerationStrength: 100,
      turnAssist: true,
      overallPercent: 56,
      firingUsesCameraSens: true,
      firingPercent: 56,
      verticalRatioPercent: 82,
    },
    gyro: {
      mode: 'ads',
      overallPercent: 42,
      firingUsesGyroSens: true,
      firingPercent: 42,
      verticalRatioPercent: 70,
    },
  },
];

export function createDefaultSensitivity(): SensitivitySettings {
  return {
    touch: {
      preset: 'custom',
      rotationMode: 'fixed',
      accelerationStrength: 80,
      turnAssist: true,
      unifiedScaling: true,
      overallPercent: 44,
      firingUsesCameraSens: true,
      firingPercent: 44,
      verticalRatioPercent: 80,
      adsMultiplier: 0.85,
      scope25xMultiplier: 0.65,
      scope50xMultiplier: 0.45,
    },
    gyro: {
      mode: 'always',
      invertX: false,
      invertY: false,
      unifiedScaling: true,
      overallPercent: 35,
      firingUsesGyroSens: false,
      firingPercent: 27,
      verticalRatioPercent: 66,
      adsMultiplier: 0.85,
      scope25xMultiplier: 0.65,
      scope50xMultiplier: 0.45,
    },
    mouseSens: 0.35,
  };
}

export function getScopeMultiplier(
  cfg: { adsMultiplier: number; scope25xMultiplier: number; scope50xMultiplier: number },
  zoom: number,
): number {
  if (zoom <= 1.01) return 1.0;
  if (zoom >= 4.5) return cfg.scope50xMultiplier;
  if (zoom >= 2.2) return cfg.scope25xMultiplier;
  return cfg.adsMultiplier;
}

export interface TouchDeltaInput {
  deltaX: number; // CSS pixels
  deltaY: number; // CSS pixels
  dtSeconds: number; // elapsed time since previous sample
  viewportWidth: number;
  firing: boolean;
  zoom: number;
  continuousSwipePx?: number; // accumulated horizontal swipe distance for Turn Assist
}

export interface LookDeltaDeg {
  yawDeg: number;
  pitchDeg: number;
}

/**
 * Computes camera look delta (degrees) from touch swipe movement using
 * VALORANT Mobile's authentic Fixed Speed vs Speed Acceleration & Turn Assist formulas.
 */
export function computeTouchLookDelta(
  cfg: TouchSensitivityConfig,
  input: TouchDeltaInput,
): LookDeltaDeg {
  const safeDt = Math.max(0.002, Math.min(0.1, input.dtSeconds));
  const safeWidth = Math.max(320, input.viewportWidth);

  // Normalize movement to viewport width: at 100% sens, swiping across half the screen = ~180°
  const normX = input.deltaX / safeWidth;
  const normY = input.deltaY / safeWidth;
  const baseDegFullWidth = 360;

  const activePercent =
    input.firing && !cfg.firingUsesCameraSens ? cfg.firingPercent : cfg.overallPercent;
  const sensScale = Math.max(0.01, activePercent / 100);
  const scopeScale = getScopeMultiplier(cfg, input.zoom);

  let speedMult = 1.0;
  if (cfg.rotationMode === 'acceleration') {
    const pxPerSec = Math.hypot(input.deltaX, input.deltaY) / safeDt;
    // Normalized swipe speed: slow tracking (<250 px/s) stays ~0.85x, fast flick (>1400 px/s) boosts up to 1.0 + strength
    const speedRatio = Math.max(0, Math.min(1, (pxPerSec - 220) / 1300));
    const smoothCurve = speedRatio * speedRatio * (3 - 2 * speedRatio);
    const maxBoost = (cfg.accelerationStrength / 100) * 1.15;
    speedMult = 0.85 + smoothCurve * (0.15 + maxBoost);
  }

  // Turn Assist: assists fast wide 180-degree turns (e.g. dodging Anti-Flash)
  let assistMult = 1.0;
  if (cfg.turnAssist) {
    const swipeDist = input.continuousSwipePx ?? Math.abs(input.deltaX);
    if (swipeDist > safeWidth * 0.18) {
      const extra = Math.min(1, (swipeDist - safeWidth * 0.18) / (safeWidth * 0.25));
      assistMult = 1.0 + extra * 0.38;
    }
  }

  const verticalRatio = Math.max(0.1, cfg.verticalRatioPercent / 100);
  const yawDeg = normX * baseDegFullWidth * sensScale * scopeScale * speedMult * assistMult;
  const pitchDeg = normY * baseDegFullWidth * sensScale * scopeScale * speedMult * verticalRatio;

  return { yawDeg, pitchDeg };
}

export interface GyroSampleInput {
  /** Pre-integrated physical rotation in degrees (preferred — zero frame-rate mismatch) */
  deltaYawDeg?: number;
  deltaPitchDeg?: number;
  /** Legacy rate-based input (used if deltaYawDeg/deltaPitchDeg not supplied) */
  rotYawDegPerSec?: number;
  rotPitchDegPerSec?: number;
  dtSeconds?: number;
  firing: boolean;
  zoom: number;
}

/**
 * Computes camera look delta (degrees) from gyroscope physical rotation using
 * VALORANT Mobile's authentic Gyroscope settings (Off / ADS Only / Always,
 * Separate Firing Gyro Sens, Invert X/Y, and Gyro Y-Axis %).
 */
export function computeGyroLookDelta(
  cfg: GyroSensitivityConfig,
  input: GyroSampleInput,
): LookDeltaDeg {
  if (cfg.mode === 'off') return { yawDeg: 0, pitchDeg: 0 };
  if (cfg.mode === 'ads' && input.zoom <= 1.01) return { yawDeg: 0, pitchDeg: 0 };

  const activePercent =
    input.firing && !cfg.firingUsesGyroSens ? cfg.firingPercent : cfg.overallPercent;

  // At 35% (VALORANT Mobile default), 1° physical tilt ≈ 1.05° in-game; at 100% ≈ 3.0°
  const gyroGain = (activePercent / 100) * 3.0;
  const scopeScale = getScopeMultiplier(cfg, input.zoom);
  const verticalRatio = Math.max(0.1, cfg.verticalRatioPercent / 100);

  let baseYawDeg: number;
  let basePitchDeg: number;
  if (input.deltaYawDeg !== undefined && input.deltaPitchDeg !== undefined) {
    // Sub-threshold stationary sensor drift filter (0.004°/frame — imperceptible, zero stickiness)
    baseYawDeg = Math.abs(input.deltaYawDeg) < 0.004 ? 0 : input.deltaYawDeg;
    basePitchDeg = Math.abs(input.deltaPitchDeg) < 0.004 ? 0 : input.deltaPitchDeg;
  } else {
    const safeDt = Math.max(0.001, Math.min(0.05, input.dtSeconds ?? 0.016));
    const rawYaw = Math.abs(input.rotYawDegPerSec ?? 0) < 0.2 ? 0 : (input.rotYawDegPerSec ?? 0);
    const rawPitch = Math.abs(input.rotPitchDegPerSec ?? 0) < 0.2 ? 0 : (input.rotPitchDegPerSec ?? 0);
    baseYawDeg = rawYaw * safeDt;
    basePitchDeg = rawPitch * safeDt;
  }

  const signX = cfg.invertX ? -1 : 1;
  const signY = cfg.invertY ? -1 : 1;

  return {
    yawDeg: baseYawDeg * gyroGain * scopeScale * signX,
    pitchDeg: basePitchDeg * gyroGain * scopeScale * verticalRatio * signY,
  };
}
