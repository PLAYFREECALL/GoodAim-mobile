import { describe, expect, it } from 'vitest';
import { decodeCrosshairCode, encodeCrosshairCode } from '@crosshair/codec';
import { CROSSHAIR_PRESETS, createDefaultCrosshairProfile } from '@crosshair/types';

describe('VALORANT Crosshair Code Codec (0;P;...;A;...;S;...)', () => {
  it('round-trips a full Primary + ADS + Sniper crosshair profile', () => {
    const profile = createDefaultCrosshairProfile();
    profile.usePrimaryForAds = false;
    profile.primary.colorIndex = 8;
    profile.primary.customHex = '#18e2b5';
    profile.primary.centerDot = true;
    profile.primary.centerDotSize = 3;
    profile.primary.innerLines.length = 5;
    profile.primary.innerLines.offset = 3;
    profile.primary.innerLines.movementError = true;
    profile.ads.colorIndex = 4; // Yellow
    profile.sniper.centerDotSize = 2;

    const encoded = encodeCrosshairCode(profile);
    expect(encoded.startsWith('0;')).toBe(true);
    expect(encoded).toContain(';P;');
    expect(encoded).toContain(';A;');
    expect(encoded).toContain(';S;');

    const decoded = decodeCrosshairCode(encoded);
    expect(decoded).not.toBeNull();
    expect(decoded!.usePrimaryForAds).toBe(false);
    expect(decoded!.primary.colorIndex).toBe(8);
    expect(decoded!.primary.customHex).toBe('#18e2b5');
    expect(decoded!.primary.centerDot).toBe(true);
    expect(decoded!.primary.innerLines.length).toBe(5);
    expect(decoded!.primary.innerLines.movementError).toBe(true);
    expect(decoded!.ads.colorIndex).toBe(4);
    expect(decoded!.sniper.centerDotSize).toBe(2);
  });

  it('decodes all built-in pro VALORANT crosshair codes cleanly', () => {
    for (const preset of CROSSHAIR_PRESETS) {
      const parsed = decodeCrosshairCode(preset.code);
      expect(parsed).not.toBeNull();
    }
    expect(decodeCrosshairCode('invalid-string')).toBeNull();
  });
});
