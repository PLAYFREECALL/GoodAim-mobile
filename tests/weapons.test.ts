import { describe, expect, it } from 'vitest';
import { createPlayerMotion } from '@sim/movement';
import { ShotRandom } from '@sim/rng';
import { computeWeaponDamage, WEAPON_SPECS } from '@sim/rulesets/weapons';
import { createWeaponState, cycleScopeZoom, getZoomMultiplier, stepWeapon, toggleAds } from '@sim/weapons';

describe('openVaim weapon ballistics, recoil & scope', () => {
  it('computes authentic Vandal and Phantom damage bands', () => {
    expect(computeWeaponDamage(WEAPON_SPECS.vandal, 35, 'head')).toBe(160);
    expect(computeWeaponDamage(WEAPON_SPECS.phantom, 15, 'head')).toBe(156);
    expect(computeWeaponDamage(WEAPON_SPECS.phantom, 30, 'head')).toBe(140);
    expect(computeWeaponDamage(WEAPON_SPECS.operator, 40, 'body')).toBe(150);
  });

  it('increases recoil & spread during Vandal spray and recovers when released', () => {
    const wep = createWeaponState('vandal');
    wep.equipTimer = 0;
    const motion = createPlayerMotion({ x: 0, y: 0, z: 0 });
    const rng = new ShotRandom(42);

    const shots = [];
    for (let i = 0; i < 80; i++) {
      const s = stepWeapon(wep, motion, true, rng, false);
      if (s) shots.push(s);
    }
    expect(shots.length).toBeGreaterThanOrEqual(6);
    expect(shots[shots.length - 1].firingErrorDeg).toBeGreaterThan(shots[0].firingErrorDeg);
    expect(wep.recoilPitchDeg).toBeGreaterThan(2.0);

    // Recover
    for (let i = 0; i < 80; i++) {
      stepWeapon(wep, motion, false, rng, false);
    }
    expect(wep.recoilPitchDeg).toBeLessThan(0.2);
  });

  it('Operator cycles 2.5x / 5.0x zoom and unscopes after shot', () => {
    const wep = createWeaponState('operator');
    wep.equipTimer = 0;
    const motion = createPlayerMotion({ x: 0, y: 0, z: 0 });
    const rng = new ShotRandom(7);

    expect(toggleAds(wep)).toBe(2.5);
    expect(cycleScopeZoom(wep)).toBe(5.0);
    expect(getZoomMultiplier(wep)).toBe(5.0);

    const shot = stepWeapon(wep, motion, true, rng, false);
    expect(shot).not.toBeNull();
    expect(getZoomMultiplier(wep)).toBe(1.0); // unscopeAfterShot
  });
});
