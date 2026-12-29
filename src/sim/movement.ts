import { MOVEMENT_RULES, TICK_DT } from './rulesets/movement';
import type { AABB, Stance, Vec3 } from './types';

export interface MovementInput {
  forward: number; // -1..1
  right: number; // -1..1
  walk: boolean;
  crouch: boolean;
  jump: boolean;
  yaw: number; // radians
}

export interface PlayerMotionState {
  position: Vec3;
  velocity: Vec3;
  grounded: boolean;
  crouchRatio: number; // 0 = standing, 1 = crouched
  hitSlowTimer: number;
  eyeHeight: number;
  horizontalSpeed: number;
  stance: Stance;
  prevJumpPressed: boolean;
}

export function createPlayerMotion(spawn: Vec3): PlayerMotionState {
  return {
    position: { ...spawn },
    velocity: { x: 0, y: 0, z: 0 },
    grounded: true,
    crouchRatio: 0,
    hitSlowTimer: 0,
    eyeHeight: MOVEMENT_RULES.eye.stand,
    horizontalSpeed: 0,
    stance: 'walk',
    prevJumpPressed: false,
  };
}

export function applyHitSlow(state: PlayerMotionState): void {
  state.hitSlowTimer = MOVEMENT_RULES.hitSlow.duration;
}

export function stepPlayerMovement(
  state: PlayerMotionState,
  input: MovementInput,
  weaponRunSpeed: number,
  adsMoveFactor: number,
  isAds: boolean,
  movable: boolean,
  colliders: AABB[],
  arenaHalfW: number,
  arenaHalfD: number,
  dt = TICK_DT,
): void {
  // Smooth crouch transition (0.275s)
  const crouchRate = dt / MOVEMENT_RULES.crouch.transitionSeconds;
  if (input.crouch) {
    state.crouchRatio = Math.min(1, state.crouchRatio + crouchRate);
  } else {
    state.crouchRatio = Math.max(0, state.crouchRatio - crouchRate);
  }
  state.eyeHeight =
    MOVEMENT_RULES.eye.stand +
    (MOVEMENT_RULES.eye.crouch - MOVEMENT_RULES.eye.stand) * state.crouchRatio;

  if (!movable) {
    state.velocity.x = 0;
    state.velocity.y = 0;
    state.velocity.z = 0;
    state.horizontalSpeed = 0;
    state.stance = state.crouchRatio > 0.5 ? 'crouch' : 'walk';
    return;
  }

  // Hit-slow (tagging) timer advances only while grounded (openVaim tag-cap-only-v1)
  if (state.grounded && state.hitSlowTimer > 0) {
    state.hitSlowTimer = Math.max(0, state.hitSlowTimer - dt);
  }

  // Compute wish direction in world XZ from yaw (0 = -Z forward, right = +X)
  const fwdX = -Math.sin(input.yaw);
  const fwdZ = -Math.cos(input.yaw);
  const rightX = Math.cos(input.yaw);
  const rightZ = -Math.sin(input.yaw);

  let wishX = fwdX * input.forward + rightX * input.right;
  let wishZ = fwdZ * input.forward + rightZ * input.right;
  const wishMag = Math.hypot(wishX, wishZ);
  const moving = wishMag > 0.05;
  if (wishMag > 1e-5) {
    const clampedMag = Math.min(1, wishMag);
    wishX = (wishX / wishMag) * clampedMag;
    wishZ = (wishZ / wishMag) * clampedMag;
  } else {
    wishX = 0;
    wishZ = 0;
  }

  // Determine stance mode
  const isCrouching = state.crouchRatio > 0.45;
  const modeKey: Stance = !state.grounded
    ? 'air'
    : isCrouching
      ? 'crouch'
      : input.walk || wishMag < 0.55
        ? 'walk'
        : 'run';
  const mode = MOVEMENT_RULES.modes[modeKey];

  let speedCap = weaponRunSpeed * mode.maxSpeed;
  if (isAds) speedCap *= adsMoveFactor;
  if (state.hitSlowTimer > 0) {
    speedCap *= MOVEMENT_RULES.hitSlow.speedFactor;
  }

  if (state.grounded) {
    // Ground velocity with friction + braking + counter-strafe acceleration
    const vx = state.velocity.x;
    const vz = state.velocity.z;
    const speed = Math.hypot(vx, vz);

    if (speed > 1e-5) {
      const friction = MOVEMENT_RULES.base.friction * mode.friction;
      const minFriction = MOVEMENT_RULES.base.frictionMin * mode.frictionMin;
      let drag = Math.max(friction * speed, minFriction);
      if (!moving) {
        drag += MOVEMENT_RULES.base.braking * mode.braking;
      }
      const drop = drag * dt;
      const newSpeed = Math.max(0, speed - drop);
      const scale = newSpeed / speed;
      state.velocity.x *= scale;
      state.velocity.z *= scale;
    }

    if (moving) {
      const accel = MOVEMENT_RULES.base.accel * mode.accel;
      const wishDirX = wishX / Math.max(1e-5, Math.hypot(wishX, wishZ));
      const wishDirZ = wishZ / Math.max(1e-5, Math.hypot(wishX, wishZ));
      const targetSpeed = speedCap * Math.min(1, wishMag);
      const currentAlong = state.velocity.x * wishDirX + state.velocity.z * wishDirZ;
      const addSpeed = targetSpeed - currentAlong;
      if (addSpeed > 0) {
        const accelSpeed = Math.min(accel * dt, addSpeed);
        state.velocity.x += wishDirX * accelSpeed;
        state.velocity.z += wishDirZ * accelSpeed;
      }
    }

    // Clamp excess above speedCap via aboveMaxDecay
    const postSpeed = Math.hypot(state.velocity.x, state.velocity.z);
    if (postSpeed > speedCap && postSpeed > 1e-5) {
      const reduced = Math.max(speedCap, postSpeed - MOVEMENT_RULES.aboveMaxDecay * dt);
      const ratio = reduced / postSpeed;
      state.velocity.x *= ratio;
      state.velocity.z *= ratio;
    }

    // Jump trigger on rising edge
    if (input.jump && !state.prevJumpPressed) {
      state.velocity.y = MOVEMENT_RULES.jump.launchSpeed;
      state.grounded = false;
    }
  } else {
    // Air velocity (openVaim Quake-like air control)
    if (moving) {
      const wishLen = Math.hypot(wishX, wishZ);
      const wishDirX = wishX / wishLen;
      const wishDirZ = wishZ / wishLen;
      const speed = Math.hypot(state.velocity.x, state.velocity.z);
      const control =
        speed < MOVEMENT_RULES.jump.airBoostThreshold
          ? MOVEMENT_RULES.jump.airControl * MOVEMENT_RULES.jump.airBoostMult
          : MOVEMENT_RULES.jump.airControl;
      const dot = state.velocity.x * wishDirX + state.velocity.z * wishDirZ;
      const gain = Math.max(MOVEMENT_RULES.jump.airSpeedLimit - dot, 0);
      const accelStep = Math.min(
        MOVEMENT_RULES.base.accel * MOVEMENT_RULES.modes.air.accel * control * dt,
        gain,
      );
      state.velocity.x += wishDirX * accelStep;
      state.velocity.z += wishDirZ * accelStep;
    }

    // Gravity
    state.velocity.y -= MOVEMENT_RULES.jump.gravity * dt;
  }

  state.prevJumpPressed = input.jump;

  // Integrate XZ with AABB pushout
  const r = MOVEMENT_RULES.capsule.radius;
  state.position.x += state.velocity.x * dt;
  state.position.z += state.velocity.z * dt;
  state.position.y += state.velocity.y * dt;

  // Floor collision (y = 0)
  if (state.position.y <= 0) {
    state.position.y = 0;
    state.velocity.y = 0;
    state.grounded = true;
  }

  // Arena boundary clamp
  const boundX = Math.max(2, arenaHalfW - r);
  const boundZ = Math.max(2, arenaHalfD - r);
  if (state.position.x < -boundX) {
    state.position.x = -boundX;
    state.velocity.x = Math.max(0, state.velocity.x);
  } else if (state.position.x > boundX) {
    state.position.x = boundX;
    state.velocity.x = Math.min(0, state.velocity.x);
  }
  if (state.position.z < -boundZ) {
    state.position.z = -boundZ;
    state.velocity.z = Math.max(0, state.velocity.z);
  } else if (state.position.z > boundZ) {
    state.position.z = boundZ;
    state.velocity.z = Math.min(0, state.velocity.z);
  }

  // Block colliders (depentrate capsule cylinder vs AABB)
  for (const box of colliders) {
    if (box.collidable === false) continue;
    const playerTop = state.position.y + MOVEMENT_RULES.capsule.height;
    if (playerTop <= box.minY || state.position.y >= box.maxY) continue;

    // Step-up or stand on top of box
    if (
      state.position.x + r > box.minX &&
      state.position.x - r < box.maxX &&
      state.position.z + r > box.minZ &&
      state.position.z - r < box.maxZ
    ) {
      if (state.velocity.y <= 0 && box.maxY - state.position.y <= MOVEMENT_RULES.capsule.stepHeight) {
        state.position.y = box.maxY;
        state.velocity.y = 0;
        state.grounded = true;
        continue;
      }
      // Push out along shallowest XZ overlap
      const penLeft = state.position.x + r - box.minX;
      const penRight = box.maxX - (state.position.x - r);
      const penBack = state.position.z + r - box.minZ;
      const penFront = box.maxZ - (state.position.z - r);
      const minPen = Math.min(penLeft, penRight, penBack, penFront);
      if (minPen === penLeft) {
        state.position.x -= penLeft;
        state.velocity.x = Math.min(0, state.velocity.x);
      } else if (minPen === penRight) {
        state.position.x += penRight;
        state.velocity.x = Math.max(0, state.velocity.x);
      } else if (minPen === penBack) {
        state.position.z -= penBack;
        state.velocity.z = Math.min(0, state.velocity.z);
      } else {
        state.position.z += penFront;
        state.velocity.z = Math.max(0, state.velocity.z);
      }
    }
  }

  // Final horizontal speed & accuracy stance
  state.horizontalSpeed = Math.hypot(state.velocity.x, state.velocity.z);
  const walkSpeedCap = weaponRunSpeed * MOVEMENT_RULES.modes.walk.maxSpeed;
  if (!state.grounded) {
    state.stance = 'air';
  } else if (state.crouchRatio > 0.5) {
    state.stance = 'crouch';
  } else if (state.horizontalSpeed <= walkSpeedCap + MOVEMENT_RULES.walkSpeedEpsilon) {
    state.stance = 'walk';
  } else {
    state.stance = 'run';
  }
}
