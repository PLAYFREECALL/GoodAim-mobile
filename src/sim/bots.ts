import { hasLineOfSight, type HitTarget } from './hitscan';
import { ShotRandom } from './rng';
import { ENEMY_RANKS, FLASH_RULES } from './rulesets/drills';
import { TICK_DT } from './rulesets/movement';
import type { AABB, BotArchetype, EnemyRank, Vec3 } from './types';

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
  velZ: number;
  // Behavior timers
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
  respawnTimer: number;
}

export interface ActiveFlash {
  id: number;
  position: Vec3;
  velocity: Vec3;
  age: number;
  popAt: number;
  popped: boolean;
}

export interface BotStepEvents {
  playerDamaged: number;
  botFiredFrom?: Vec3;
  flashPopped?: {
    blindDuration: number;
    dodged: boolean;
    position: Vec3;
  };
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
    radius?: number;
    strafeSpeed?: number;
    strafeRange?: number;
    waypoints?: [number, number, number][];
  },
): ActiveBot {
  const rankCfg = ENEMY_RANKS[rank];
  return {
    id,
    alive: true,
    shape: archetype === 'orb' ? 'sphere' : 'humanoid',
    position: { ...spawn },
    spawnPos: { ...spawn },
    radius: options?.radius ?? (archetype === 'orb' ? 0.34 : 0.35),
    crouched: false,
    archetype,
    hp,
    maxHp: hp,
    armor,
    maxArmor: armor,
    yaw: 0,
    spawnedAt: now,
    velX: 0,
    velZ: 0,
    strafeDir: rng.next() < 0.5 ? -1 : 1,
    strafeTimer: rng.range(0.55, 1.45),
    strafePause: 0,
    strafeSpeed: options?.strafeSpeed ?? 4.6,
    strafeRange: options?.strafeRange ?? 3.2,
    peekWaypoints: options?.waypoints,
    peekIndex: 0,
    losTime: 0,
    reactionTarget: rng.range(rankCfg.reactionMin, rankCfg.reactionMax),
    fireTimer: 0,
    hitFlashTimer: 0,
    respawnTimer: 0,
  };
}

export function applyDamageToBot(
  bot: ActiveBot,
  damage: number,
  invincible = false,
): { dealt: number; killed: boolean } {
  bot.hitFlashTimer = 0.14;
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
): BotStepEvents {
  const events: BotStepEvents = { playerDamaged: 0 };
  const playerEye: Vec3 = {
    x: playerPos.x,
    y: playerPos.y + playerEyeHeight,
    z: playerPos.z,
  };
  const rankCfg = ENEMY_RANKS[rank];

  for (const bot of bots) {
    if (bot.hitFlashTimer > 0) bot.hitFlashTimer = Math.max(0, bot.hitFlashTimer - dt);
    if (!bot.alive) continue;

    // Face player
    const dx = playerPos.x - bot.position.x;
    const dz = playerPos.z - bot.position.z;
    const dist = Math.hypot(dx, dz);
    bot.yaw = Math.atan2(-dx, -dz);

    if (bot.archetype === 'strafe') {
      if (bot.strafePause > 0) {
        bot.strafePause -= dt;
        bot.velX *= Math.max(0, 1 - dt * 18);
        bot.velZ *= Math.max(0, 1 - dt * 18);
      } else {
        bot.strafeTimer -= dt;
        if (bot.strafeTimer <= 0) {
          bot.strafeDir = bot.strafeDir === 1 ? -1 : 1;
          bot.strafeTimer = rng.range(0.45, 1.35);
          // Occasional counter-strafe micro-pause like VALORANT ADAD
          if (rng.next() < 0.35) bot.strafePause = rng.range(0.08, 0.2);
        }
        const desiredX = bot.strafeDir * bot.strafeSpeed;
        bot.velX += (desiredX - bot.velX) * Math.min(1, dt * 14);
      }
      const nextX = bot.position.x + bot.velX * dt;
      if (Math.abs(nextX - bot.spawnPos.x) > bot.strafeRange) {
        bot.strafeDir = nextX > bot.spawnPos.x ? -1 : 1;
      } else {
        bot.position.x = nextX;
      }
    } else if (bot.archetype === 'peek' && bot.peekWaypoints && bot.peekWaypoints.length > 0) {
      const wp = bot.peekWaypoints[bot.peekIndex];
      const wx = wp[0] - bot.position.x;
      const wz = wp[2] - bot.position.z;
      const wDist = Math.hypot(wx, wz);
      if (wDist < 0.25) {
        bot.strafePause += dt;
        if (bot.strafePause > 0.45) {
          bot.strafePause = 0;
          bot.peekIndex = (bot.peekIndex + 1) % bot.peekWaypoints.length;
        }
      } else {
        const step = Math.min(wDist, bot.strafeSpeed * dt);
        bot.position.x += (wx / wDist) * step;
        bot.position.z += (wz / wDist) * step;
      }
    } else if (bot.archetype === 'rusher') {
      if (dist > 2.6) {
        const nx = dx / Math.max(0.001, dist);
        const nz = dz / Math.max(0.001, dist);
        const step = Math.min(dist - 2.4, 4.4 * dt);
        const candX = bot.position.x + nx * step;
        const candZ = bot.position.z + nz * step;
        // Simple block avoidance check
        let blocked = false;
        for (const w of walls) {
          if (w.collidable === false) continue;
          if (
            candX + 0.35 > w.minX &&
            candX - 0.35 < w.maxX &&
            candZ + 0.35 > w.minZ &&
            candZ - 0.35 < w.maxZ &&
            bot.position.y < w.maxY
          ) {
            blocked = true;
            break;
          }
        }
        if (!blocked) {
          bot.position.x = candX;
          bot.position.z = candZ;
        } else {
          // Sidestep around cover
          bot.position.x += -nz * 2.5 * dt * bot.strafeDir;
        }
      }
    }

    // Bot shooter AI when rank !== 'off' and humanoid
    if (rank !== 'off' && bot.shape === 'humanoid') {
      const botEye: Vec3 = { x: bot.position.x, y: bot.position.y + 1.55, z: bot.position.z };
      const canSee = dist < 65 && hasLineOfSight(botEye, playerEye, walls);
      if (canSee) {
        bot.losTime += dt;
        if (bot.losTime >= bot.reactionTarget) {
          bot.fireTimer -= dt;
          if (bot.fireTimer <= 0) {
            bot.fireTimer = rng.range(0.16, 0.28);
            events.botFiredFrom = botEye;
            // Probability of landing shot decreases with aimErrorDeg & distance
            const hitChance = Math.max(0.12, Math.min(0.85, 1.8 / Math.max(1.0, rankCfg.aimErrorDeg)));
            if (rng.next() < hitChance) {
              const isHead = rankCfg.heads && rng.next() < 0.2;
              const dmg = isHead ? 160 : 40;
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
