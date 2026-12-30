import { ShotRandom } from './rng';
import { MOVEMENT_RULES, TICK_DT } from './rulesets/movement';
import { WEAPON_SPECS, type WeaponSpec } from './rulesets/weapons';
import type { PlayerMotionState } from './movement';
import type { WeaponId } from './types';

export interface WeaponRuntimeState {
  weaponId: WeaponId;
  ammo: number;
  reserve: number;
  reloading: boolean;
  reloadTimer: number;
  equipTimer: number;
  fireCooldown: number;
  zoomIndex: number; // 0 = hip, 1 = zoomLevels[0], 2 = zoomLevels[1]
  // Recoil & spread
  sprayProgress: number; // effective bullet count in current spray
  tapBank: number;
  recoilPitchDeg: number; // current view/shot pitch kick
  recoilYawDeg: number; // current shot horizontal offset
  yawSign: 1 | -1;
  movementErrorDeg: number;
  firingErrorDeg: number;
  totalSpreadDeg: number;
  prevTriggerDown: boolean;
}

export interface FiredShot {
  weaponId: WeaponId;
  yawOffsetDeg: number;
  pitchOffsetDeg: number;
  movementErrorDeg: number;
  firingErrorDeg: number;
  totalErrorDeg: number;
  ads: boolean;
}

export function createWeaponState(weaponId: WeaponId): WeaponRuntimeState {
  const spec = WEAPON_SPECS[weaponId];
  return {
    weaponId,
    ammo: spec.magazine,
    reserve: spec.reserve,
    reloading: false,
    reloadTimer: 0,
    equipTimer: 0.25,
    fireCooldown: 0,
    zoomIndex: 0,
    sprayProgress: 0,
    tapBank: 0,
    recoilPitchDeg: 0,
    recoilYawDeg: 0,
    yawSign: 1,
    movementErrorDeg: 0,
    firingErrorDeg: 0,
    totalSpreadDeg: spec.firstShotSpreadHip,
    prevTriggerDown: false,
  };
}

export function switchWeapon(state: WeaponRuntimeState, nextWeapon: WeaponId): void {
  if (state.weaponId === nextWeapon) return;
  const spec = WEAPON_SPECS[nextWeapon];
  state.weaponId = nextWeapon;
  state.ammo = spec.magazine;
  state.reserve = spec.reserve;
  state.reloading = false;
  state.reloadTimer = 0;
  state.equipTimer = Math.min(0.45, spec.drawSeconds * 0.5);
  state.fireCooldown = 0;
  state.zoomIndex = 0;
  state.sprayProgress = 0;
  state.tapBank = 0;
  state.recoilPitchDeg = 0;
  state.recoilYawDeg = 0;
}

export function getZoomMultiplier(state: WeaponRuntimeState): number {
  if (state.zoomIndex <= 0) return 1.0;
  const spec = WEAPON_SPECS[state.weaponId];
  return spec.zoomLevels[Math.min(state.zoomIndex - 1, spec.zoomLevels.length - 1)] ?? 1.0;
}

export function toggleAds(state: WeaponRuntimeState, cycleZoom = false): number {
  const spec = WEAPON_SPECS[state.weaponId];
  if (spec.zoomLevels.length === 0 || state.reloading) {
    state.zoomIndex = 0;
    return 1.0;
  }
  if (cycleZoom) {
    state.zoomIndex = (state.zoomIndex + 1) % (spec.zoomLevels.length + 1);
  } else {
    state.zoomIndex = state.zoomIndex === 0 ? 1 : 0;
  }
  return getZoomMultiplier(state);
}

export function cycleScopeZoom(state: WeaponRuntimeState): number {
  const spec = WEAPON_SPECS[state.weaponId];
  if (spec.zoomLevels.length <= 1) return toggleAds(state, false);
  if (state.zoomIndex === 0) state.zoomIndex = 1;
  else if (state.zoomIndex === 1) state.zoomIndex = 2;
  else state.zoomIndex = 1;
  return getZoomMultiplier(state);
}

export function startReload(state: WeaponRuntimeState, infiniteReserve = true): boolean {
  const spec = WEAPON_SPECS[state.weaponId];
  if (spec.magazine <= 0 || state.reloading || state.ammo >= spec.magazine) return false;
  if (!infiniteReserve && state.reserve <= 0) return false;
  state.reloading = true;
  state.reloadTimer = spec.reloadSeconds;
  state.zoomIndex = 0;
  return true;
}

export function computeMovementErrorDeg(motion: PlayerMotionState, spec: WeaponSpec): number {
  if (!motion.grounded) return spec.airErrorDeg;
  const walkThreshold = spec.runSpeed * 0.28; // Deadzone accuracy window (~1.5 m/s on rifle)
  if (motion.horizontalSpeed <= walkThreshold) return 0;
  const norm = Math.min(
    1,
    (motion.horizontalSpeed - walkThreshold) / Math.max(0.1, spec.runSpeed - walkThreshold),
  );
  // Steep ramp similar to VALORANT movement inaccuracy curve
  const curved = norm * norm * (3 - 2 * norm);
  return spec.movementErrorMaxDeg * curved;
}

export function stepWeapon(
  state: WeaponRuntimeState,
  motion: PlayerMotionState,
  triggerDown: boolean,
  rng: ShotRandom,
  infiniteAmmo = false,
  dt = TICK_DT,
  recoilEnabled = true,
): FiredShot | null {
  const spec = WEAPON_SPECS[state.weaponId];

  // Timers
  if (state.equipTimer > 0) state.equipTimer = Math.max(0, state.equipTimer - dt);
  if (state.fireCooldown > 0) state.fireCooldown = Math.max(0, state.fireCooldown - dt);

  if (infiniteAmmo && spec.magazine > 0) {
    state.reloading = false;
    state.reloadTimer = 0;
    state.ammo = spec.magazine;
  } else if (state.reloading) {
    state.reloadTimer -= dt;
    if (state.reloadTimer <= 0) {
      state.reloading = false;
      state.reloadTimer = 0;
      state.ammo = spec.magazine;
    }
  }

  // Movement error: instant deadzone reset (authentic VALORANT counter-strafing)
  const targetMoveErr = recoilEnabled ? computeMovementErrorDeg(motion, spec) : 0;
  if (targetMoveErr <= 0.001) {
    state.movementErrorDeg = 0;
  } else {
    state.movementErrorDeg += (targetMoveErr - state.movementErrorDeg) * Math.min(1, dt * 38);
  }

  // Recover spray & recoil when not actively firing (or reset immediately if recoil disabled)
  if (!recoilEnabled) {
    state.sprayProgress = 0;
    state.tapBank = 0;
    state.recoilPitchDeg = 0;
    state.recoilYawDeg = 0;
  } else {
    const recoverRate = dt / Math.max(0.1, spec.recoverySeconds);
    if (state.fireCooldown <= 0 || !triggerDown) {
      state.sprayProgress = Math.max(0, state.sprayProgress - recoverRate * 6.5);
      state.tapBank = Math.max(0, state.tapBank - dt / Math.max(0.1, spec.tapResetSeconds));
      state.recoilPitchDeg = Math.max(
        0,
        state.recoilPitchDeg - (spec.recoilPitchMax / Math.max(0.12, spec.recoverySeconds)) * dt,
      );
      state.recoilYawDeg *= Math.max(0, 1 - dt * 10);
    }
  }

  const isAds = state.zoomIndex > 0;
  const baseSpread = isAds ? spec.firstShotSpreadAds : spec.firstShotSpreadHip;
  const crouchMult = motion.crouchRatio > 0.5 ? spec.crouchSpreadMult : 1.0;

  if (!recoilEnabled) {
    state.firingErrorDeg = 0;
    state.totalSpreadDeg = 0;
  } else {
    const sprayRatio = Math.min(1, state.sprayProgress / 9.0);
    state.firingErrorDeg =
      (baseSpread + (spec.maxSpraySpread - baseSpread) * sprayRatio * sprayRatio) * crouchMult;
    state.totalSpreadDeg = state.firingErrorDeg + state.movementErrorDeg;
  }

  // Check fire condition
  const justPressed = triggerDown && !state.prevTriggerDown;
  const wantsFire = spec.automatic ? triggerDown : justPressed;
  state.prevTriggerDown = triggerDown;

  if (
    !wantsFire ||
    state.equipTimer > 0 ||
    state.reloading ||
    state.fireCooldown > 0 ||
    spec.slot === 'melee'
  ) {
    return null;
  }

  if (!infiniteAmmo && state.ammo <= 0) {
    startReload(state, true);
    return null;
  }

  // Fire bullet!
  if (!infiniteAmmo) {
    state.ammo = Math.max(0, state.ammo - 1);
  }
  const rof = isAds ? spec.fireRateAds : spec.fireRateHip;
  state.fireCooldown = 1 / rof;

  // Powered cone spread (openVaim `powered_cone`) — pinpoint 0° when recoil is disabled
  let shotYawDeg = 0;
  let shotPitchDeg = 0;
  if (recoilEnabled) {
    const u = rng.next();
    const angle = rng.next() * Math.PI * 2;
    const radiusDeg = Math.pow(u, 0.72) * state.totalSpreadDeg;
    const spreadYaw = Math.cos(angle) * radiusDeg;
    const spreadPitch = Math.sin(angle) * radiusDeg;

    shotYawDeg = state.recoilYawDeg + spreadYaw;
    shotPitchDeg = state.recoilPitchDeg + spreadPitch;
  }

  const result: FiredShot = {
    weaponId: state.weaponId,
    yawOffsetDeg: shotYawDeg,
    pitchOffsetDeg: shotPitchDeg,
    movementErrorDeg: state.movementErrorDeg,
    firingErrorDeg: state.firingErrorDeg,
    totalErrorDeg: state.totalSpreadDeg,
    ads: isAds,
  };

  // Advance recoil & spray for next shot (only when recoilEnabled)
  if (recoilEnabled) {
    const effectiveShot = state.sprayProgress + state.tapBank;
    state.sprayProgress = Math.min(12, state.sprayProgress + 1.0);
    state.tapBank = Math.min(2.5, state.tapBank + 0.35);

    const adsRecoilScale = isAds ? 0.82 : 1.0;
    const crouchRecoilScale = motion.crouchRatio > 0.5 ? 0.85 : 1.0;
    const pitchKick =
      spec.recoilPitchPerShot *
      adsRecoilScale *
      crouchRecoilScale *
      Math.max(0.25, 1 - state.recoilPitchDeg / Math.max(0.5, spec.recoilPitchMax));
    state.recoilPitchDeg = Math.min(spec.recoilPitchMax, state.recoilPitchDeg + pitchKick);

    if (effectiveShot >= spec.protectedShots) {
      if (rng.next() < spec.switchChance) {
        state.yawSign = state.yawSign === 1 ? -1 : 1;
      }
      const yawStep =
        (spec.recoilYawMax / 3.5) * adsRecoilScale * crouchRecoilScale * (0.65 + 0.35 * rng.next());
      state.recoilYawDeg = Math.max(
        -spec.recoilYawMax,
        Math.min(spec.recoilYawMax, state.recoilYawDeg + state.yawSign * yawStep),
      );
    }
  }

  if (spec.unscopeAfterShot && state.zoomIndex > 0) {
    state.zoomIndex = 0;
  }

  if (state.ammo === 0 && !infiniteAmmo) {
    startReload(state, true);
  }

  void MOVEMENT_RULES.walkSpeedEpsilon;

  return result;
}
