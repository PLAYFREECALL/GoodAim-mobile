export interface CrosshairLinesConfig {
  show: boolean;
  opacity: number; // 0..1
  length: number; // 0..20 (outer: 0..10)
  lengthVertical: number; // 0..20
  allowVertScaling: boolean;
  thickness: number; // 1..10
  offset: number; // 0..20 (outer: 0..40)
  movementError: boolean;
  movementErrorScale: number; // 0..3
  firingError: boolean;
  firingErrorScale: number; // 0..3
}

export interface CrosshairReticleConfig {
  colorIndex: number; // 0..7 preset, 8 = custom hex
  customHex: string; // e.g. "#00ffff"
  outlines: boolean;
  outlineOpacity: number; // 0..1
  outlineThickness: number; // 1..6
  centerDot: boolean;
  centerDotOpacity: number; // 0..1
  centerDotSize: number; // 1..6
  fadeWithFiringError: boolean;
  innerLines: CrosshairLinesConfig;
  outerLines: CrosshairLinesConfig;
}

export interface SniperCrosshairConfig {
  showCenterDot: boolean;
  colorIndex: number; // 0..7 or 8 custom
  customHex: string;
  centerDotSize: number; // 0..4
  centerDotOpacity: number; // 0..1
}

export interface CrosshairProfile {
  usePrimaryForAds: boolean;
  primary: CrosshairReticleConfig;
  ads: CrosshairReticleConfig;
  sniper: SniperCrosshairConfig;
}

export const VALORANT_CROSSHAIR_COLORS: { index: number; name: string; hex: string }[] = [
  { index: 0, name: 'White', hex: '#ffffff' },
  { index: 1, name: 'Green', hex: '#00ff00' },
  { index: 2, name: 'Yellow Green', hex: '#7fff00' },
  { index: 3, name: 'Green Yellow', hex: '#dfff00' },
  { index: 4, name: 'Yellow', hex: '#ffff00' },
  { index: 5, name: 'Cyan', hex: '#00ffff' },
  { index: 6, name: 'Pink', hex: '#ff00ff' },
  { index: 7, name: 'Red', hex: '#ff0000' },
];

export function resolveCrosshairColor(colorIndex: number, customHex: string): string {
  if (colorIndex === 8) {
    return /^#[0-9a-fA-F]{6}$/.test(customHex) ? customHex : '#00ffff';
  }
  return VALORANT_CROSSHAIR_COLORS[colorIndex]?.hex ?? '#00ffff';
}

export function createDefaultReticle(): CrosshairReticleConfig {
  return {
    colorIndex: 5, // Cyan
    customHex: '#00ffff',
    outlines: true,
    outlineOpacity: 0.7,
    outlineThickness: 1,
    centerDot: false,
    centerDotOpacity: 1,
    centerDotSize: 2,
    fadeWithFiringError: false,
    innerLines: {
      show: true,
      opacity: 1,
      length: 4,
      lengthVertical: 4,
      allowVertScaling: false,
      thickness: 2,
      offset: 2,
      movementError: false,
      movementErrorScale: 1,
      firingError: false,
      firingErrorScale: 1,
    },
    outerLines: {
      show: false,
      opacity: 0.45,
      length: 2,
      lengthVertical: 2,
      allowVertScaling: false,
      thickness: 2,
      offset: 10,
      movementError: true,
      movementErrorScale: 1,
      firingError: true,
      firingErrorScale: 1,
    },
  };
}

export function createDefaultCrosshairProfile(): CrosshairProfile {
  return {
    usePrimaryForAds: true,
    primary: createDefaultReticle(),
    ads: {
      ...createDefaultReticle(),
      centerDot: true,
      centerDotSize: 2,
      innerLines: {
        ...createDefaultReticle().innerLines,
        length: 3,
        offset: 2,
      },
    },
    sniper: {
      showCenterDot: true,
      colorIndex: 7, // Red
      customHex: '#ff2a3c',
      centerDotSize: 1.5,
      centerDotOpacity: 0.95,
    },
  };
}

export interface CrosshairPreset {
  id: string;
  name: string;
  code: string;
}

export const CROSSHAIR_PRESETS: CrosshairPreset[] = [
  {
    id: 'tenz-cyan',
    name: 'Cyan Classic (1-4-2-2)',
    code: '0;P;c;5;h;0;0l;4;0o;2;0a;1;0f;0;1b;0',
  },
  {
    id: 'pro-dot',
    name: 'Pro Center Dot',
    code: '0;P;c;5;h;1;t;1;o;0.8;d;1;z;3;a;1;0b;0;1b;0',
  },
  {
    id: 'white-outlined',
    name: 'White Outlined (1-3-2-2)',
    code: '0;P;c;0;h;1;t;1;o;0.85;0l;3;0t;2;0o;2;0a;1;0f;0;1b;0',
  },
  {
    id: 'green-dynamic',
    name: 'Dynamic Error (Move + Fire)',
    code: '0;P;c;1;h;1;t;1;o;0.7;0l;4;0t;2;0o;2;0a;1;0m;1;0f;1;1b;1;1l;3;1t;2;1o;8;1a;0.5;1m;1;1f;1',
  },
  {
    id: 'red-tiny',
    name: 'Red Micro Cross',
    code: '0;P;c;7;h;0;0l;2;0t;2;0o;1;0a;1;0f;0;1b;0',
  },
];
