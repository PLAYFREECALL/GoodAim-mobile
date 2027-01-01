import { hasLineOfSight, type HitTarget } from './hitscan';
import { ShotRandom } from './rng';
import { ENEMY_RANKS, FLASH_RULES } from './rulesets/drills';
import { MOVEMENT_RULES, TICK_DT } from './rulesets/movement';
import type { AABB, BotArchetype, EnemyRank, HitZone, Vec3 } from './types';

export type BotStrafePattern = 'adad' | 'jiggle' | 'wide' | 'hold';

export interface ActiveBot extends HitTarget {
  archetype: BotArchetype;
  hp: number;
  maxHp: number;
  armor: number;
  maxArmor: number;
  yaw: number;
  spawnPos: Vec3;
  spawnedAt: number;
  velX: number;
  velY: number;
  velZ: number;
  accelX: number;
  accelZ: number;
  // Grounded 128-tick combat movement state
  hitSlowTimer: number;
  crouchRatio: number;
  crouchTarget: boolean;
  // Air / Circle 3D trajectory state (Pasu, Air Tracking, Gyro Circle)
  airPhase: number;
  airFreqY: number;
  airAmpY: number;
  airBaseY: number;
  orbRole?: 'default' | 'center' | 'outer' | 'air' | 'gyro' | 'rhythm';
  callout?: string;
  // Behavior timers
  strafePattern: BotStrafePattern;
  patternTimer: number;
  strafeDir: 1 | -1;
  strafeTimer: number;
  strafePause: number;
  strafeSpeed: number;
  strafeRange: number;
  peekWaypoints?: [number, number, number][];
  peekIndex: number;
  // Shooter AI (Iron -> Radiant)
  losTime: number;
  reactionTarget: number;
  fireTimer: number;
  hitFlashTimer: number;
  lastHitZone?: HitZone;
  lastHitTime?: number;
  respawnTimer: number;
  hitsTaken: number;
  // Tactical defuse sound bait state (Retake fake-defuse peek)
  baitTimer: number;
  baitTarget: Vec3 | null;
}

export interface ActiveFlash {
  id: number;
  position: Vec3;
  velocity: Vec3;
  age: number;
  popAt: number;
  popped: boolean;
}

export interface BotShotEvent {
  from: Vec3;
  to: Vec3;
  hit: boolean;
}

export interface BotStepEvents {
  playerDamaged: number;
  botShots: BotShotEvent[];
  flashPopped?: {
    blindDuration: number;
    dodged: boolean;
    position: Vec3;
  };
}

export const ROUND_START_GRACE_SEC = 1.5;

function pickNextStrafePattern(rng: ShotRandom, rank: EnemyRank): BotStrafePattern {
  const r = rng.next();
  if (rank === 'immortal' || rank === 'radiant') {
    if (r < 0.34) return 'jiggle';
    if (r < 0.68) return 'adad';
    if (r < 0.9) return 'wide';
    return 'hold';
  }
  if (r < 0.22) return 'jiggle';
  if (r < 0.62) return 'adad';
  if (r < 0.85) return 'wide';
  return 'hold';
}

export function createBot(
  id: number,
  spawn: Vec3,
  archetype: BotArchetype,
  hp: number,
  armor: number,
  now: number,
  rank: EnemyRank,
  rng: ShotRandom,
  options?: {
    shape?: 'humanoid' | 'sphere';
    radius?: number;
    headScale?: number;
    strafeSpeed?: number;
    strafeRange?: number;
    verticalRange?: number;
    orbRole?: ActiveBot['orbRole'];
    callout?: string;
    waypoints?: [number, number, number][];
  },
): ActiveBot {
  const rankCfg = ENEMY_RANKS[rank];
  const initialPattern = pickNextStrafePattern(rng, rank);
  const shape: 'humanoid' | 'sphere' =
    options?.shape ?? (archetype === 'orb' || archetype === 'air' || archetype === 'circle' ? 'sphere' : 'humanoid');
  const defaultRadius = shape === 'sphere' ? 0.34 : 0.35;
  return {
    id,
    alive: true,
    shape,
    position: { ...spawn },
    spawnPos: { ...spawn },
    radius: options?.radius ?? defaultRadius,
    headScale: options?.headScale ?? 1,
    crouched: false,
    archetype,
    hp,
    maxHp: hp,
    armor,
    maxArmor: armor,
    yaw: 0,
    spawnedAt: now,
    velX: 0,
    velY: archetype === 'air' ? rng.range(2.2, 3.8) : 0,
    velZ: 0,
    accelX: 0,
    accelZ: 0,
    hitSlowTimer: 0,
    crouchRatio: 0,
    crouchTarget: false,
    airPhase: rng.range(0, Math.PI * 2),
    airFreqY: rng.range(1.3, 2.2),
    airAmpY: options?.verticalRange ?? (archetype === 'air' ? 1.45 : archetype === 'circle' ? 0.85 : 0),
    airBaseY: spawn.y,
    orbRole: options?.orbRole ?? 'default',
    callout: options?.callout,
    strafePattern: initialPattern,
    patternTimer: initialPattern === 'hold' ? rng.range(0.24, 0.45) : rng.range(1.1, 2.4),
    strafeDir: rng.next() < 0.5 ? -1 : 1,
    strafeTimer: initialPattern === 'jiggle' ? rng.range(0.15, 0.24) : rng.range(0.32, 0.72),
    strafePause: 0,
    strafeSpeed: options?.strafeSpeed ?? 5.4,
    strafeRange: options?.strafeRange ?? 3.2,
    peekWaypoints: options?.waypoints,
    peekIndex: 0,
    losTime: 0,
    // Add slight per-bot stagger so multiple bots never volley-kill on the exact same tick
    reactionTarget: rng.range(rankCfg.reactionMin, rankCfg.reactionMax) + rng.range(0.12, 0.45),
    fireTimer: 0,
    hitFlashTimer: 0,
    respawnTimer: 0,
    hitsTaken: 0,
    baitTimer: 0,
    baitTarget: null,
  };
}

export function applyDamageToBot(
  bot: ActiveBot,
  damage: number,
  invincible = false,
  zone?: HitZone,
  applyTagSlow = true,
): { dealt: number; killed: boolean } {
  bot.hitFlashTimer = 0.16;
  bot.lastHitZone = zone;
  bot.hitsTaken++;
  // Authentic VALORANT tagging (hit-slow) when struck — disabled on tracking/invincible drills
  if (applyTagSlow && !invincible) {
    bot.hitSlowTimer = MOVEMENT_RULES.hitSlow.duration;
  }
  if (invincible) {
    return { dealt: damage, killed: false };
  }
  // VALORANT armor absorbs 66% of incoming damage
  let remaining = damage;
  if (bot.armor > 0) {
    const armorAbsorb = Math.min(bot.armor, remaining * 0.66);
    bot.armor = Math.max(0, bot.armor - armorAbsorb);
    remaining -= armorAbsorb;
  }
  bot.hp = Math.max(0, bot.hp - remaining);
  const killed = bot.hp <= 0;
  if (killed) {
    bot.alive = false;
  }
  return { dealt: Math.round(damage), killed };
}

/**
 * Exact hit-count elimination for Double Shot (2-tap burst) training drills.
 */
export function applyHitsToKillBot(
  bot: ActiveBot,
  requiredHits: number,
  displayDamage: number,
  zone?: HitZone,
): { dealt: number; killed: boolean } {
  bot.hitFlashTimer = 0.16;
  bot.lastHitZone = zone;
  bot.hitsTaken++;
  bot.hitSlowTimer = MOVEMENT_RULES.hitSlow.duration;
  const killed = bot.hitsTaken >= Math.max(1, requiredHits);
  if (killed) {
    bot.hp = 0;
    bot.alive = false;
  } else {
    bot.hp = Math.max(1, Math.round(bot.maxHp * (1 - bot.hitsTaken / requiredHits)));
  }
  return { dealt: Math.round(displayDamage), killed };
}

function isBotBlocked(x: number, z: number, y: number, radius: number, walls: AABB[]): boolean {
  const botTop = y + 1.8;
  for (let i = 0; i < walls.length; i++) {
    const w = walls[i];
    if (w.collidable === false) continue;
    if (
      x + radius > w.minX &&
      x - radius < w.maxX &&
      z + radius > w.minZ &&
      z - radius < w.maxZ &&
      y < w.maxY - 0.01 &&
      botTop > w.minY + 0.01
    ) {
      return true;
    }
  }
  return false;
}

/**
 * Shared 128-tick VALORANT horizontal acceleration / friction / braking physics for bots.
 * Keeps bot strafes, counter-strafe stops, tagging slow, and crouch transitions physically
 * identical to real player movement.
 */
function stepBotPhysics(
  bot: ActiveBot,
  wishX: number,
  wishZ: number,
  maxSpeedBase: number,
  walls: AABB[],
  dt: number,
): boolean {
  const prevVelX = bot.velX;
  const prevVelZ = bot.velZ;

  // Smooth crouch transition (0.275s) synced to hitbox
  const crouchRate = dt / MOVEMENT_RULES.crouch.transitionSeconds;
  if (bot.crouchTarget) {
    bot.crouchRatio = Math.min(1, bot.crouchRatio + crouchRate);
  } else {
    bot.crouchRatio = Math.max(0, bot.crouchRatio - crouchRate);
  }
  bot.crouched = bot.crouchRatio > 0.45;

  // Tagging (hit-slow) decay
  if (bot.hitSlowTimer > 0) {
    bot.hitSlowTimer = Math.max(0, bot.hitSlowTimer - dt);
  }

  const mode = bot.crouched ? MOVEMENT_RULES.modes.crouch : MOVEMENT_RULES.modes.run;
  const slowFactor = bot.hitSlowTimer > 0 ? MOVEMENT_RULES.hitSlow.speedFactor : 1.0;
  const maxSpeed = maxSpeedBase * mode.maxSpeed * slowFactor;

  const wishMag = Math.hypot(wishX, wishZ);
  const hasWish = wishMag > 0.05;
  let dirX = 0;
  let dirZ = 0;
  if (hasWish) {
    dirX = wishX / wishMag;
    dirZ = wishZ / wishMag;
  }

  const speed = Math.hypot(bot.velX, bot.velZ);
  const frictionRate = MOVEMENT_RULES.base.friction * mode.friction;
  const frictionMin = MOVEMENT_RULES.base.frictionMin * mode.frictionMin;
  const brakingRate = MOVEMENT_RULES.base.braking * mode.braking;
  const accelRate = MOVEMENT_RULES.base.accel * mode.accel;

  if (speed > 1e-4) {
    // Check whether bot is stopping or actively counter-strafing opposite to velocity
    const dot = hasWish ? (bot.velX * dirX + bot.velZ * dirZ) / speed : 0;
    const decelBase = Math.max(speed * frictionRate, frictionMin);
    const drop = (!hasWish || dot < -0.15 ? decelBase + brakingRate : decelBase * (1 - Math.max(0, dot))) * dt;
    const nextSpeed = Math.max(0, speed - drop);
    const scale = nextSpeed / speed;
    bot.velX *= scale;
    bot.velZ *= scale;
  } else {
    bot.velX = 0;
    bot.velZ = 0;
  }

  if (hasWish && maxSpeed > 0.01) {
    const clampedWish = Math.min(1, wishMag);
    const targetSpeed = maxSpeed * clampedWish;
    const currentAlongWish = bot.velX * dirX + bot.velZ * dirZ;
    const addSpeed = targetSpeed - currentAlongWish;
    if (addSpeed > 0) {
      const accelStep = Math.min(addSpeed, accelRate * dt);
      bot.velX += dirX * accelStep;
      bot.velZ += dirZ * accelStep;
    }
    const postSpeed = Math.hypot(bot.velX, bot.velZ);
    if (postSpeed > targetSpeed && postSpeed > 1e-4) {
      const decay = Math.max(targetSpeed, postSpeed - MOVEMENT_RULES.aboveMaxDecay * dt);
      const s = decay / postSpeed;
      bot.velX *= s;
      bot.velZ *= s;
    }
  }

  // Record acceleration vector (for inertia lean & braking knee dip in BotAnimator)
  if (dt > 1e-5) {
    const invDt = 1 / dt;
    const rawAx = (bot.velX - prevVelX) * invDt;
    const rawAz = (bot.velZ - prevVelZ) * invDt;
    const smooth = Math.min(1, dt * 18);
    bot.accelX += (rawAx - bot.accelX) * smooth;
    bot.accelZ += (rawAz - bot.accelZ) * smooth;
  }

  // Separate-axis wall sliding collision
  const r = bot.radius || 0.35;
  let blocked = false;
  const candX = bot.position.x + bot.velX * dt;
  if (!isBotBlocked(candX, bot.position.z, bot.position.y, r, walls)) {
    bot.position.x = candX;
  } else {
    bot.velX = 0;
    blocked = true;
  }
  const candZ = bot.position.z + bot.velZ * dt;
  if (!isBotBlocked(bot.position.x, candZ, bot.position.y, r, walls)) {
    bot.position.z = candZ;
  } else {
    bot.velZ = 0;
    blocked = true;
  }
  return blocked;
}

export function stepBotsAndFlashes(
  bots: ActiveBot[],
  flashes: ActiveFlash[],
  playerPos: Vec3,
  playerEyeHeight: number,
  playerYaw: number,
  playerPitch: number,
  rank: EnemyRank,
  walls: AABB[],
  rng: ShotRandom,
  dt = TICK_DT,
  elapsedSeconds = 10,
  disableBotShooting = false,
): BotStepEvents {
  const events: BotStepEvents = { playerDamaged: 0, botShots: [] };
  const playerEye: Vec3 = {
    x: playerPos.x,
    y: playerPos.y + playerEyeHeight,
    z: playerPos.z,
  };
  const rankCfg = ENEMY_RANKS[rank];
  const canBotsEngage = !disableBotShooting && elapsedSeconds >= ROUND_START_GRACE_SEC;
  let shootersThisTick = 0;
  const isHighRank = rank === 'immortal' || rank === 'radiant';

  for (const bot of bots) {
    if (bot.hitFlashTimer > 0) bot.hitFlashTimer = Math.max(0, bot.hitFlashTimer - dt);
    if (!bot.alive) continue;

    // Face player
    const dx = playerPos.x - bot.position.x;
    const dz = playerPos.z - bot.position.z;
    const dist = Math.hypot(dx, dz);
    bot.yaw = Math.atan2(-dx, -dz);

    // Perpendicular strafe basis relative to LOS toward player
    const invDist = dist > 0.001 ? 1 / dist : 0;
    const fwdX = dx * invDist;
    const fwdZ = dz * invDist;
    const perpX = -fwdZ; // Bot's right vector relative to player
    const perpZ = fwdX;

    let wishX = 0;
    let wishZ = 0;

    if (bot.baitTimer > 0 && bot.baitTarget && bot.shape === 'humanoid') {
      bot.baitTimer = Math.max(0, bot.baitTimer - dt);
      bot.crouchTarget = false;
      const bx = bot.baitTarget.x - bot.position.x;
      const bz = bot.baitTarget.z - bot.position.z;
      const bDist = Math.hypot(bx, bz);
      if (bDist > 2.2) {
        const bInv = 1 / bDist;
        wishX = bx * bInv;
        wishZ = bz * bInv;
        const blocked = stepBotPhysics(bot, wishX, wishZ, Math.min(5.4, Math.max(4.6, bot.strafeSpeed)), walls, dt);
        if (blocked) {
          // Smooth wall slide sidestep around Dice/Gen/Tree pillars while checking defuse
          stepBotPhysics(bot, -wishZ * bot.strafeDir, wishX * bot.strafeDir, 4.4, walls, dt);
        }
      } else {
        // Hold crisp counter-strafe stop near Spike to challenge the defuser
        stepBotPhysics(bot, 0, 0, bot.strafeSpeed, walls, dt);
      }
      if (bot.baitTimer <= 0) {
        bot.baitTarget = null;
      }
    } else if (bot.archetype === 'strafe' || bot.archetype === 'duel') {
      bot.patternTimer -= dt;
      if (bot.patternTimer <= 0) {
        bot.strafePattern = pickNextStrafePattern(rng, rank);
        // 1v1 Duel favors crisp ADAD and jiggle bursts with realistic shooting stops
        if (bot.archetype === 'duel' && bot.strafePattern === 'hold' && rng.next() < 0.5) {
          bot.strafePattern = 'adad';
        }
        bot.patternTimer =
          bot.strafePattern === 'jiggle'
            ? rng.range(0.65, 1.25)
            : bot.strafePattern === 'wide'
              ? rng.range(0.95, 1.55)
              : bot.strafePattern === 'hold'
                ? rng.range(0.24, 0.45)
                : rng.range(0.95, 1.9);
        bot.crouchTarget = bot.strafePattern === 'hold' && (isHighRank || bot.archetype === 'duel') && rng.next() < 0.45;
      }

      if (bot.strafePause > 0) {
        bot.strafePause -= dt;
        // Counter-strafe deadzone stop: wish = 0 engages real braking friction
        wishX = 0;
        wishZ = 0;
      } else if (bot.strafePattern === 'hold') {
        wishX = 0;
        wishZ = 0;
      } else {
        bot.strafeTimer -= dt;
        if (bot.strafeTimer <= 0) {
          bot.strafeDir = bot.strafeDir === 1 ? -1 : 1;
          if (bot.strafePattern === 'jiggle') {
            bot.strafeTimer = rng.range(0.14, 0.22);
          } else if (bot.strafePattern === 'wide') {
            bot.strafeTimer = rng.range(0.48, 0.85);
            bot.strafePause = rng.range(0.12, 0.24);
          } else {
            // ADAD burst-strafe with crisp micro counter-strafe stop
            bot.strafeTimer = rng.range(0.26, 0.54);
            if (rng.next() < 0.52) bot.strafePause = rng.range(0.08, 0.16);
          }
          bot.crouchTarget = false;
        }
        wishX = perpX * bot.strafeDir;
        wishZ = perpZ * bot.strafeDir;
      }

      // Soft tether to spawnPos along the perpendicular axis so bots stay on their angle
      const offX = bot.position.x - bot.spawnPos.x;
      const offZ = bot.position.z - bot.spawnPos.z;
      const offPerp = offX * perpX + offZ * perpZ;
      if (Math.abs(offPerp) > bot.strafeRange) {
        bot.strafeDir = offPerp > 0 ? -1 : 1;
        wishX = perpX * bot.strafeDir;
        wishZ = perpZ * bot.strafeDir;
      }

      const blocked = stepBotPhysics(bot, wishX, wishZ, bot.strafeSpeed, walls, dt);
      if (blocked) {
        bot.strafeDir = bot.strafeDir === 1 ? -1 : 1;
        bot.strafeTimer = rng.range(0.25, 0.5);
      }
    } else if (bot.archetype === 'air') {
      // Dynamic Clicking (Pasu / B180) & 360° Vertical Air Tracking:
      // Smooth arcing horizontal + ballistic bouncing vertical motion
      bot.strafeTimer -= dt;
      if (bot.strafeTimer <= 0) {
        bot.strafeDir = bot.strafeDir === 1 ? -1 : 1;
        bot.strafeTimer = rng.range(0.65, 1.55);
      }
      bot.airPhase += dt * bot.airFreqY;

      const speedX = bot.strafeSpeed;
      const targetVx = bot.strafeDir * speedX;
      bot.velX += (targetVx - bot.velX) * Math.min(1, dt * 5.5);
      const nextX = bot.position.x + bot.velX * dt;
      if (Math.abs(nextX - bot.spawnPos.x) > bot.strafeRange) {
        bot.strafeDir = nextX > bot.spawnPos.x ? -1 : 1;
        bot.velX = bot.strafeDir * speedX * 0.7;
      } else {
        bot.position.x = nextX;
      }

      // Gentle depth breathing so targets curve naturally in 3D space
      bot.position.z = bot.spawnPos.z + Math.sin(bot.airPhase * 0.55) * Math.min(1.4, bot.strafeRange * 0.25);

      // Ballistic bounce + smooth lift between floor ceiling bounds
      const minY = Math.max(0.85, bot.airBaseY - bot.airAmpY * 0.7);
      const maxY = Math.min(5.2, bot.airBaseY + bot.airAmpY);
      bot.velY -= 6.8 * dt; // lighter air-track gravity for readable arcs
      bot.position.y += bot.velY * dt;
      if (bot.position.y <= minY) {
        bot.position.y = minY;
        bot.velY = rng.range(3.2, 4.9);
      } else if (bot.position.y >= maxY) {
        bot.position.y = maxY;
        bot.velY = -Math.abs(bot.velY) * 0.55;
      }
    } else if (bot.archetype === 'circle') {
      // Smooth continuous Lissajous / orbital path for Gyro Micro-Adjust & Circle Tracking
      bot.airPhase += dt * Math.max(0.6, bot.strafeSpeed * 0.35);
      const rx = bot.strafeRange;
      const ry = Math.max(0.55, bot.airAmpY);
      const prevX = bot.position.x;
      const prevZ = bot.position.z;
      bot.position.x = bot.spawnPos.x + Math.cos(bot.airPhase) * rx;
      bot.position.y = Math.max(0.95, bot.airBaseY + Math.sin(bot.airPhase * 1.5) * ry);
      bot.position.z = bot.spawnPos.z + Math.sin(bot.airPhase * 0.5) * (rx * 0.22);
      bot.velX = (bot.position.x - prevX) / Math.max(1e-4, dt);
      bot.velZ = (bot.position.z - prevZ) / Math.max(1e-4, dt);
    } else if (bot.archetype === 'peek' && bot.peekWaypoints && bot.peekWaypoints.length > 0) {
      bot.crouchTarget = false;
      const wp = bot.peekWaypoints[bot.peekIndex];
      const wx = wp[0] - bot.position.x;
      const wz = wp[2] - bot.position.z;
      const wDist = Math.hypot(wx, wz);
      if (wDist < 0.28) {
        bot.strafePause += dt;
        const holdTime = isHighRank ? 0.34 : 0.48;
        if (bot.strafePause > holdTime) {
          bot.strafePause = 0;
          bot.peekIndex = (bot.peekIndex + 1) % bot.peekWaypoints.length;
        }
      } else {
        // Taper wish slightly inside final 0.5m for crisp counter-strafe stop at corner
        const arriveScale = wDist < 0.5 ? wDist / 0.5 : 1.0;
        wishX = (wx / wDist) * arriveScale;
        wishZ = (wz / wDist) * arriveScale;
      }
      stepBotPhysics(bot, wishX, wishZ, bot.strafeSpeed, walls, dt);
    } else if (bot.archetype === 'rusher') {
      bot.crouchTarget = false;
      if (dist > 2.6) {
        wishX = fwdX;
        wishZ = fwdZ;
        const blocked = stepBotPhysics(bot, wishX, wishZ, Math.min(5.2, bot.strafeSpeed), walls, dt);
        if (blocked) {
          stepBotPhysics(bot, perpX * bot.strafeDir, perpZ * bot.strafeDir, 4.2, walls, dt);
        }
      } else {
        stepBotPhysics(bot, 0, 0, bot.strafeSpeed, walls, dt);
      }
    } else {
      bot.crouchTarget = false;
      stepBotPhysics(bot, 0, 0, bot.strafeSpeed, walls, dt);
    }

    // Bot shooter AI when rank !== 'off', humanoid, and past round-start grace period
    if (rank !== 'off' && bot.shape === 'humanoid' && canBotsEngage) {
      const botEye: Vec3 = {
        x: bot.position.x,
        y: bot.position.y + (bot.crouched ? 1.18 : 1.55),
        z: bot.position.z,
      };
      const canSee = dist < 65 && hasLineOfSight(botEye, playerEye, walls);
      if (canSee) {
        bot.losTime += dt;
        if (bot.losTime >= bot.reactionTarget && shootersThisTick < 1) {
          bot.fireTimer -= dt;
          if (bot.fireTimer <= 0) {
            shootersThisTick++;
            // Realistic mobile-fair burst interval (0.36–0.62s) + brief counter-strafe stop while firing
            bot.fireTimer = rng.range(0.36, 0.62);
            if (bot.archetype === 'strafe') {
              bot.strafePause = Math.max(bot.strafePause, rng.range(0.08, 0.14));
              if (isHighRank && rng.next() < 0.25) bot.crouchTarget = true;
            }
            const hitChance = Math.max(
              0.08,
              Math.min(0.65, 1.35 / Math.max(1.2, rankCfg.aimErrorDeg)),
            );
            const hit = rng.next() < hitChance;
            const aimSpread = hit ? 0.15 : 1.1;
            const shotTarget: Vec3 = {
              x: playerEye.x + rng.range(-aimSpread, aimSpread),
              y: playerEye.y - 0.25 + rng.range(-0.3, 0.25),
              z: playerEye.z + rng.range(-aimSpread, aimSpread),
            };
            events.botShots.push({ from: botEye, to: shotTarget, hit });

            if (hit) {
              const isHead = rankCfg.heads && rng.next() < (isHighRank ? 0.22 : 0.12);
              // Fair mobile TTK: never random 160-dmg 1-tap from full HP/Armor on first bullet
              const dmg = isHead ? (isHighRank ? 110 : 70) : isHighRank ? 38 : 28;
              events.playerDamaged += dmg;
            }
          }
        }
      } else {
        bot.losTime = Math.max(0, bot.losTime - dt * 2);
      }
    }
  }

  // Step active flashes (Phoenix curveball style)
  for (const flash of flashes) {
    if (flash.popped) continue;
    flash.age += dt;
    flash.position.x += flash.velocity.x * dt;
    flash.position.y += flash.velocity.y * dt;
    flash.position.z += flash.velocity.z * dt;
    if (flash.age >= flash.popAt) {
      flash.popped = true;
      const toFlashX = flash.position.x - playerEye.x;
      const toFlashY = flash.position.y - playerEye.y;
      const toFlashZ = flash.position.z - playerEye.z;
      const toLen = Math.max(1e-4, Math.hypot(toFlashX, toFlashY, toFlashZ));
      const lookX = -Math.sin(playerYaw) * Math.cos(playerPitch);
      const lookY = Math.sin(playerPitch);
      const lookZ = -Math.cos(playerYaw) * Math.cos(playerPitch);
      const dot = Math.max(
        -1,
        Math.min(1, (toFlashX * lookX + toFlashY * lookY + toFlashZ * lookZ) / toLen),
      );
      const angleDeg = (Math.acos(dot) * 180) / Math.PI;
      const los = hasLineOfSight(playerEye, flash.position, walls);

      if (!los || angleDeg >= FLASH_RULES.turnAwayDegrees) {
        events.flashPopped = {
          blindDuration: 0,
          dodged: true,
          position: { ...flash.position },
        };
      } else {
        const severity =
          angleDeg <= FLASH_RULES.fullBlindDegrees
            ? 1.0
            : 1 -
              (angleDeg - FLASH_RULES.fullBlindDegrees) /
                (FLASH_RULES.turnAwayDegrees - FLASH_RULES.fullBlindDegrees);
        const blindDuration =
          FLASH_RULES.minAffectedSeconds +
          (FLASH_RULES.maxBlindSeconds - FLASH_RULES.minAffectedSeconds) * Math.max(0, severity);
        events.flashPopped = {
          blindDuration,
          dodged: severity < 0.25,
          position: { ...flash.position },
        };
      }
    }
  }

  return events;
}
