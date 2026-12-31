import { describe, expect, it } from 'vitest';
import { applyDamageToBot, createBot, stepBotsAndFlashes } from '@sim/bots';
import { ShotRandom } from '@sim/rng';
import { MOVEMENT_RULES, TICK_DT } from '@sim/rulesets/movement';

describe('128-tick VALORANT bot movement & tagging', () => {
  it('accelerates smoothly using shared 128-tick physics and slows when tagged', () => {
    const rng = new ShotRandom(123);
    const bot = createBot(1, { x: 0, y: 0, z: -12 }, 'strafe', 150, 0, 0, 'off', rng, {
      strafeSpeed: 5.4,
      strafeRange: 5,
    });
    bot.strafePattern = 'wide';
    bot.patternTimer = 5;
    bot.strafeTimer = 5;
    bot.strafePause = 0;
    bot.strafeDir = 1;

    // Step 0.5s (64 ticks at 128Hz) to reach full run speed
    for (let i = 0; i < 64; i++) {
      stepBotsAndFlashes([bot], [], { x: 0, y: 0, z: 0 }, 1.75, 0, 0, 'off', [], rng, TICK_DT, 10, true);
    }
    const untaggedSpeed = Math.hypot(bot.velX, bot.velZ);
    expect(untaggedSpeed).toBeGreaterThan(4.8);
    expect(untaggedSpeed).toBeLessThanOrEqual(5.45);

    // Apply non-lethal body tag — bot must visibly slow down (VALORANT tagging!)
    applyDamageToBot(bot, 40, false, 'body');
    expect(bot.hitSlowTimer).toBeCloseTo(MOVEMENT_RULES.hitSlow.duration, 2);
    for (let i = 0; i < 40; i++) {
      stepBotsAndFlashes([bot], [], { x: 0, y: 0, z: 0 }, 1.75, 0, 0, 'off', [], rng, TICK_DT, 10, true);
    }
    const taggedSpeed = Math.hypot(bot.velX, bot.velZ);
    expect(taggedSpeed).toBeLessThan(untaggedSpeed * 0.45);
  });

  it('strafes perpendicular to player line-of-sight instead of locked world-X', () => {
    const rng = new ShotRandom(42);
    // Bot positioned diagonally at (10, 0, -10) -> LOS is diagonal, so perpendicular strafe MUST move along BOTH X and Z
    const bot = createBot(1, { x: 10, y: 0, z: -10 }, 'strafe', 150, 0, 0, 'off', rng, {
      strafeSpeed: 5.4,
      strafeRange: 5,
    });
    bot.strafePattern = 'wide';
    bot.patternTimer = 5;
    bot.strafeTimer = 5;
    bot.strafePause = 0;
    bot.strafeDir = 1;

    for (let i = 0; i < 40; i++) {
      stepBotsAndFlashes([bot], [], { x: 0, y: 0, z: 0 }, 1.75, 0, 0, 'off', [], rng, TICK_DT, 10, true);
    }
    expect(Math.abs(bot.velX)).toBeGreaterThan(2.0);
    expect(Math.abs(bot.velZ)).toBeGreaterThan(2.0);
  });

  it('stops cleanly inside walls and respects crouch speed / hitbox flag', () => {
    const rng = new ShotRandom(7);
    const bot = createBot(1, { x: 0, y: 0, z: -10 }, 'strafe', 150, 0, 0, 'off', rng, {
      strafeSpeed: 5.4,
      strafeRange: 6,
    });
    bot.strafePattern = 'wide';
    bot.patternTimer = 5;
    bot.strafeTimer = 5;
    bot.strafePause = 0;
    bot.strafeDir = 1;
    bot.crouchTarget = true;

    const wall = { minX: 0.7, maxX: 2.0, minY: 0, maxY: 3, minZ: -12, maxZ: -8, collidable: true };
    for (let i = 0; i < 80; i++) {
      stepBotsAndFlashes([bot], [], { x: 0, y: 0, z: 0 }, 1.75, 0, 0, 'off', [wall], rng, TICK_DT, 10, true);
    }
    expect(bot.crouched).toBe(true);
    expect(bot.crouchRatio).toBeGreaterThan(0.95);
    expect(bot.position.x + bot.radius).toBeLessThanOrEqual(wall.minX + 0.05);
  });

  it('does not apply hit-slow tagging on tracking or invincible bots', () => {
    const rng = new ShotRandom(99);
    const bot = createBot(1, { x: 0, y: 0, z: -8 }, 'strafe', 99999, 0, 0, 'off', rng, {
      strafeSpeed: 5.4,
      strafeRange: 5,
    });
    bot.strafePattern = 'wide';
    bot.patternTimer = 5;
    bot.strafeTimer = 5;
    bot.strafePause = 0;
    bot.strafeDir = 1;

    for (let i = 0; i < 64; i++) {
      stepBotsAndFlashes([bot], [], { x: 0, y: 0, z: 0 }, 1.75, 0, 0, 'off', [], rng, TICK_DT, 10, true);
    }
    const beforeSpeed = Math.hypot(bot.velX, bot.velZ);

    // Invincible tracking bot shot -> hitSlowTimer MUST remain 0 and speed must NOT drop
    applyDamageToBot(bot, 40, true, 'body', false);
    expect(bot.hitSlowTimer).toBe(0);
    for (let i = 0; i < 20; i++) {
      stepBotsAndFlashes([bot], [], { x: 0, y: 0, z: 0 }, 1.75, 0, 0, 'off', [], rng, TICK_DT, 10, true);
    }
    const afterSpeed = Math.hypot(bot.velX, bot.velZ);
    expect(afterSpeed).toBeGreaterThan(beforeSpeed * 0.92);
  });
});
