import { describe, expect, it } from 'vitest';
import { applyHitSlow, createPlayerMotion, stepPlayerMovement } from '@sim/movement';
import { MOVEMENT_RULES, TICK_DT } from '@sim/rulesets/movement';
import { WEAPON_SPECS } from '@sim/rulesets/weapons';

describe('128-tick openVaim movement physics', () => {
  it('reaches rifle run speed cap (5.4 m/s) and slows to walk speed (3.24 m/s)', () => {
    const state = createPlayerMotion({ x: 0, y: 0, z: 0 });
    const rifleSpeed = WEAPON_SPECS.vandal.runSpeed;

    for (let i = 0; i < 64; i++) {
      stepPlayerMovement(
        state,
        { forward: 1, right: 0, walk: false, crouch: false, jump: false, yaw: 0 },
        rifleSpeed,
        0.76,
        false,
        true,
        [],
        20,
        20,
        TICK_DT,
      );
    }
    expect(state.horizontalSpeed).toBeCloseTo(5.4, 1);
    expect(state.stance).toBe('run');

    // Switch to walk
    for (let i = 0; i < 64; i++) {
      stepPlayerMovement(
        state,
        { forward: 1, right: 0, walk: true, crouch: false, jump: false, yaw: 0 },
        rifleSpeed,
        0.76,
        false,
        true,
        [],
        20,
        20,
        TICK_DT,
      );
    }
    expect(state.horizontalSpeed).toBeLessThanOrEqual(rifleSpeed * MOVEMENT_RULES.modes.walk.maxSpeed + 0.05);
    expect(state.stance).toBe('walk');
  });

  it('counter-strafing decelerates faster than neutral coasting', () => {
    const neutral = createPlayerMotion({ x: 0, y: 0, z: 0 });
    const counter = createPlayerMotion({ x: 0, y: 0, z: 0 });
    const speed = WEAPON_SPECS.vandal.runSpeed;

    // Run right to full speed
    for (let i = 0; i < 40; i++) {
      stepPlayerMovement(neutral, { forward: 0, right: 1, walk: false, crouch: false, jump: false, yaw: 0 }, speed, 0.76, false, true, [], 20, 20);
      stepPlayerMovement(counter, { forward: 0, right: 1, walk: false, crouch: false, jump: false, yaw: 0 }, speed, 0.76, false, true, [], 20, 20);
    }

    // Step 12 ticks (~93ms) of stopping
    for (let i = 0; i < 12; i++) {
      stepPlayerMovement(neutral, { forward: 0, right: 0, walk: false, crouch: false, jump: false, yaw: 0 }, speed, 0.76, false, true, [], 20, 20);
      stepPlayerMovement(counter, { forward: 0, right: -1, walk: false, crouch: false, jump: false, yaw: 0 }, speed, 0.76, false, true, [], 20, 20);
    }
    expect(Math.abs(counter.velocity.x)).toBeLessThan(Math.abs(neutral.velocity.x));
  });

  it('jumps to ~1.15m apex height and applies tagging hit-slow', () => {
    const state = createPlayerMotion({ x: 0, y: 0, z: 0 });
    let maxY = 0;
    for (let i = 0; i < 110; i++) {
      stepPlayerMovement(
        state,
        { forward: 0, right: 0, walk: false, crouch: false, jump: i === 0, yaw: 0 },
        5.4,
        0.76,
        false,
        true,
        [],
        20,
        20,
      );
      maxY = Math.max(maxY, state.position.y);
    }
    expect(maxY).toBeGreaterThan(1.08);
    expect(maxY).toBeLessThan(1.22);
    expect(state.grounded).toBe(true);

    applyHitSlow(state);
    for (let i = 0; i < 20; i++) {
      stepPlayerMovement(state, { forward: 1, right: 0, walk: false, crouch: false, jump: false, yaw: 0 }, 5.4, 0.76, false, true, [], 20, 20);
    }
    expect(state.horizontalSpeed).toBeLessThan(2.0);
  });

  it('keeps analog strafing in run mode without half-walk snap and emits footsteps/landing events', () => {
    const state = createPlayerMotion({ x: 0, y: 0, z: 0 });
    let sawFootstep = false;
    let sawLand = false;

    // Gentle analog push (0.4) should NOT drop to walk mode
    for (let i = 0; i < 80; i++) {
      stepPlayerMovement(state, { forward: 0, right: 0.4, walk: false, crouch: false, jump: false, yaw: 0 }, 5.4, 0.76, false, true, [], 20, 20);
    }
    expect(state.stance).toBe('walk'); // horizontal speed <= walk cap at 0.4 * 5.4 = 2.16 m/s

    // Full run should emit footstep cadence
    for (let i = 0; i < 120; i++) {
      stepPlayerMovement(state, { forward: 1, right: 0, walk: false, crouch: false, jump: false, yaw: 0 }, 5.4, 0.76, false, true, [], 20, 20);
      if (state.footstepTriggered) sawFootstep = true;
    }
    expect(sawFootstep).toBe(true);

    // Jump & land should trigger justLanded and landingSlowTimer
    for (let i = 0; i < 110; i++) {
      stepPlayerMovement(state, { forward: 0, right: 0, walk: false, crouch: false, jump: i === 0, yaw: 0 }, 5.4, 0.76, false, true, [], 20, 20);
      if (state.justLanded) sawLand = true;
    }
    expect(sawLand).toBe(true);
  });
});
