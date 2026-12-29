import {
  createDefaultCrosshairProfile,
  createDefaultReticle,
  type CrosshairProfile,
  type CrosshairReticleConfig,
} from './types';

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function fmt(n: number): string {
  return String(+n.toFixed(3));
}

function hexToRgba8(hex: string): string {
  const clean = hex.replace('#', '').trim();
  if (/^[0-9a-fA-F]{6}$/.test(clean)) return clean.toLowerCase() + 'ff';
  return '00ffffff';
}

function rgba8ToHex(val: string): string {
  const clean = val.replace('#', '').trim();
  if (/^[0-9a-fA-F]{6,8}$/.test(clean)) return '#' + clean.slice(0, 6).toLowerCase();
  return '#00ffff';
}

function encodeReticle(tag: 'P' | 'A', r: CrosshairReticleConfig, out: string[]): void {
  out.push(tag);
  if (r.colorIndex === 8) {
    out.push('c', '8', 'b', '1', 'u', hexToRgba8(r.customHex));
  } else {
    out.push('c', String(clamp(Math.round(r.colorIndex), 0, 7)));
  }
  out.push('h', r.outlines ? '1' : '0');
  if (r.outlines) {
    out.push('t', fmt(clamp(r.outlineThickness, 1, 6)));
    out.push('o', fmt(clamp(r.outlineOpacity, 0, 1)));
  }
  out.push('d', r.centerDot ? '1' : '0');
  if (r.centerDot) {
    out.push('z', fmt(clamp(r.centerDotSize, 1, 6)));
    out.push('a', fmt(clamp(r.centerDotOpacity, 0, 1)));
  }
  if (tag === 'P') {
    out.push('f', r.fadeWithFiringError ? '1' : '0');
  }

  const pairs: ['0' | '1', CrosshairReticleConfig['innerLines'], number, number][] = [
    ['0', r.innerLines, 20, 20],
    ['1', r.outerLines, 10, 40],
  ];
  for (const [prefix, lines, maxLen, maxOff] of pairs) {
    out.push(prefix + 'b', lines.show ? '1' : '0');
    if (lines.show) {
      out.push(prefix + 't', fmt(clamp(lines.thickness, 1, 10)));
      out.push(prefix + 'l', fmt(clamp(lines.length, 0, maxLen)));
      if (lines.allowVertScaling) {
        out.push(prefix + 'g', '1');
        out.push(prefix + 'v', fmt(clamp(lines.lengthVertical, 0, maxLen)));
      }
      out.push(prefix + 'o', fmt(clamp(lines.offset, 0, maxOff)));
      out.push(prefix + 'a', fmt(clamp(lines.opacity, 0, 1)));
      out.push(prefix + 'm', lines.movementError ? '1' : '0');
      if (lines.movementError) out.push(prefix + 's', fmt(clamp(lines.movementErrorScale, 0, 3)));
      out.push(prefix + 'f', lines.firingError ? '1' : '0');
      if (lines.firingError) out.push(prefix + 'e', fmt(clamp(lines.firingErrorScale, 0, 3)));
    }
  }
}

/**
 * Encodes a CrosshairProfile into the official VALORANT & openVaim `;`-delimited code format.
 */
export function encodeCrosshairCode(profile: CrosshairProfile): string {
  const out: string[] = ['0'];
  if (!profile.usePrimaryForAds) {
    out.push('p', '0', 's', '1');
  }
  encodeReticle('P', profile.primary, out);
  if (!profile.usePrimaryForAds) {
    encodeReticle('A', profile.ads, out);
  }
  out.push('S');
  if (profile.sniper.colorIndex === 8) {
    out.push('c', '8', 'b', '1', 't', hexToRgba8(profile.sniper.customHex));
  } else {
    out.push('c', String(clamp(Math.round(profile.sniper.colorIndex), 0, 7)));
  }
  out.push('d', profile.sniper.showCenterDot ? '1' : '0');
  out.push('s', fmt(clamp(profile.sniper.centerDotSize, 0, 4)));
  out.push('o', fmt(clamp(profile.sniper.centerDotOpacity, 0, 1)));
  return out.join(';');
}

/**
 * Decodes an official VALORANT or openVaim crosshair code (`0;P;...;A;...;S;...`).
 */
export function decodeCrosshairCode(code: string): CrosshairProfile | null {
  const raw = code.trim();
  if (!raw) return null;
  const tokens = raw.split(';').map((t) => t.trim()).filter(Boolean);
  if (tokens.length < 2 || tokens[0] !== '0') return null;

  const profile = createDefaultCrosshairProfile();
  // Start with VALORANT implicit defaults for a fresh imported code
  profile.primary = createDefaultReticle();
  profile.primary.colorIndex = 0; // VALORANT defaults to white if `c` omitted
  profile.primary.outlines = true;
  profile.primary.outlineThickness = 1;
  profile.primary.outlineOpacity = 0.5;
  profile.primary.innerLines.show = true;
  profile.primary.innerLines.length = 6;
  profile.primary.innerLines.thickness = 2;
  profile.primary.innerLines.offset = 3;
  profile.primary.innerLines.opacity = 0.8;
  profile.primary.outerLines.show = true;
  profile.primary.outerLines.length = 2;
  profile.primary.outerLines.thickness = 2;
  profile.primary.outerLines.offset = 10;
  profile.primary.outerLines.opacity = 0.35;

  let section: 'root' | 'P' | 'A' | 'S' = 'root';
  let hasAdsSection = false;
  let i = 1;

  while (i < tokens.length) {
    const key = tokens[i];
    if (key === 'P' || key === 'A' || key === 'S') {
      section = key;
      if (key === 'A') {
        hasAdsSection = true;
        profile.ads = JSON.parse(JSON.stringify(profile.primary)) as CrosshairReticleConfig;
      }
      i++;
      continue;
    }

    const val = tokens[i + 1];
    if (val === undefined) break;
    const num = Number(val);
    const boolVal = val === '1';

    if (section === 'root') {
      if (key === 'p') profile.usePrimaryForAds = boolVal;
    } else if (section === 'P' || section === 'A') {
      const target = section === 'P' ? profile.primary : profile.ads;
      switch (key) {
        case 'c':
          if (Number.isFinite(num)) target.colorIndex = clamp(Math.round(num), 0, 8);
          break;
        case 'u':
          target.customHex = rgba8ToHex(val);
          target.colorIndex = 8;
          break;
        case 'h':
          target.outlines = boolVal;
          break;
        case 't':
          if (Number.isFinite(num)) target.outlineThickness = clamp(num, 1, 6);
          break;
        case 'o':
          if (Number.isFinite(num)) target.outlineOpacity = clamp(num, 0, 1);
          break;
        case 'd':
          target.centerDot = boolVal;
          break;
        case 'z':
          if (Number.isFinite(num)) target.centerDotSize = clamp(num, 1, 6);
          break;
        case 'a':
          if (Number.isFinite(num)) target.centerDotOpacity = clamp(num, 0, 1);
          break;
        case 'f':
          target.fadeWithFiringError = boolVal;
          break;
        default: {
          if (key.length === 2 && (key[0] === '0' || key[0] === '1')) {
            const lines = key[0] === '0' ? target.innerLines : target.outerLines;
            const maxLen = key[0] === '0' ? 20 : 10;
            const maxOff = key[0] === '0' ? 20 : 40;
            switch (key[1]) {
              case 'b':
                lines.show = boolVal;
                break;
              case 't':
                if (Number.isFinite(num)) lines.thickness = clamp(num, 1, 10);
                break;
              case 'l':
                if (Number.isFinite(num)) lines.length = clamp(num, 0, maxLen);
                break;
              case 'v':
                if (Number.isFinite(num)) lines.lengthVertical = clamp(num, 0, maxLen);
                break;
              case 'g':
                lines.allowVertScaling = boolVal;
                break;
              case 'o':
                if (Number.isFinite(num)) lines.offset = clamp(num, 0, maxOff);
                break;
              case 'a':
                if (Number.isFinite(num)) lines.opacity = clamp(num, 0, 1);
                break;
              case 'm':
                lines.movementError = boolVal;
                break;
              case 'f':
                lines.firingError = boolVal;
                break;
              case 's':
                if (Number.isFinite(num)) lines.movementErrorScale = clamp(num, 0, 3);
                break;
              case 'e':
                if (Number.isFinite(num)) lines.firingErrorScale = clamp(num, 0, 3);
                break;
            }
          }
          break;
        }
      }
    } else if (section === 'S') {
      switch (key) {
        case 'c':
          if (Number.isFinite(num)) profile.sniper.colorIndex = clamp(Math.round(num), 0, 8);
          break;
        case 't':
          profile.sniper.customHex = rgba8ToHex(val);
          profile.sniper.colorIndex = 8;
          break;
        case 'd':
          profile.sniper.showCenterDot = boolVal;
          break;
        case 's':
          if (Number.isFinite(num)) profile.sniper.centerDotSize = clamp(num, 0, 4);
          break;
        case 'o':
          if (Number.isFinite(num)) profile.sniper.centerDotOpacity = clamp(num, 0, 1);
          break;
      }
    }
    i += 2;
  }

  if (!hasAdsSection && profile.usePrimaryForAds) {
    profile.ads = JSON.parse(JSON.stringify(profile.primary)) as CrosshairReticleConfig;
  }

  return profile;
}
