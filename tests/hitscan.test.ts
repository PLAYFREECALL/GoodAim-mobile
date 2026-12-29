import { describe, expect, it } from 'vitest';
import { performHitscan, rayDirFromAngles, type HitTarget } from '@sim/hitscan';

describe('openVaim hitscan & Headshot Priority', () => {
  const bot: HitTarget = {
    id: 1,
    alive: true,
    shape: 'humanoid',
    position: { x: 0, y: 0, z: -10 },
    radius: 0.35,
  };

  it('registers headshot on eye-level center aim and respects wall occlusion', () => {
    const origin = { x: 0, y: 1.66, z: 0 };
    const dir = rayDirFromAngles(0, 0);
    const res = performHitscan(origin, dir, [bot], []);
    expect(res.hit).toBe(true);
    expect(res.zone).toBe('head');
    expect(res.targetId).toBe(1);

    // Put a wall in front of bot
    const wall = { minX: -2, maxX: 2, minY: 0, maxY: 3, minZ: -5.5, maxZ: -4.5 };
    const blocked = performHitscan(origin, dir, [bot], [wall]);
    expect(blocked.hit).toBe(false);
    expect(blocked.blockedByWall).toBe(true);
  });

  it('applies Headshot Priority when ray grazes both chest and head', () => {
    // Shoot slightly upward through neck/head region
    const origin = { x: 0, y: 1.48, z: 0 };
    const dir = rayDirFromAngles(0, 0.012);
    const res = performHitscan(origin, dir, [bot], []);
    expect(res.hit).toBe(true);
    expect(res.zone).toBe('head');
  });

  it('hits floating orb spheres cleanly', () => {
    const orb: HitTarget = {
      id: 2,
      alive: true,
      shape: 'sphere',
      position: { x: 0, y: 2.0, z: -8 },
      radius: 0.36,
    };
    const res = performHitscan({ x: 0, y: 2.0, z: 0 }, rayDirFromAngles(0, 0), [orb], []);
    expect(res.hit).toBe(true);
    expect(res.zone).toBe('head');
  });
});
