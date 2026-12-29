/**
 * VALORANT Mobile HUD Layout System & Custom Layout Editor Schema
 * Matches reference screenshots (2-Finger, 3-Finger, 4-Finger Claw "Skix")
 * with Joystick Modes (Fixed / Left-Half / Follow) & Left Fire Button Modes.
 */

export type JoystickMode = 'fixed' | 'leftHalf' | 'follow';
export type LeftFireMode = 'off' | 'always' | 'adsOnly';
export type HudLayoutPresetId = 'two-finger' | 'three-finger' | 'skix-claw';

export type HudControlId =
  | 'joystick'
  | 'fireRight'
  | 'fireLeft'
  | 'ads'
  | 'scopeZoom'
  | 'jump'
  | 'crouch'
  | 'walk'
  | 'reload'
  | 'weaponBar'
  | 'minimap'
  | 'errorGraph';

export interface HudControlPlacement {
  id: HudControlId;
  label: string;
  labelTh: string;
  x: number; // normalized 0.04..0.96 (center X)
  y: number; // normalized 0.06..0.94 (center Y)
  size: number; // 50..200 (%)
  opacity: number; // 10..100 (%)
  visible: boolean;
}

export interface HudLayoutConfig {
  presetId: HudLayoutPresetId;
  presetName: string;
  joystickMode: JoystickMode;
  leftFireMode: LeftFireMode;
  topLeftFireZone: boolean;
  controls: Record<HudControlId, HudControlPlacement>;
}

function makeControl(
  id: HudControlId,
  label: string,
  labelTh: string,
  x: number,
  y: number,
  size = 100,
  opacity = 80,
  visible = true,
): HudControlPlacement {
  return { id, label, labelTh, x, y, size, opacity, visible };
}

export const HUD_LAYOUT_PRESETS: Record<HudLayoutPresetId, HudLayoutConfig> = {
  'two-finger': {
    presetId: 'two-finger',
    presetName: '2-Finger Classic (二指布局)',
    joystickMode: 'fixed',
    leftFireMode: 'always',
    topLeftFireZone: false,
    controls: {
      joystick: makeControl('joystick', 'Joystick', 'จอยเดิน', 0.14, 0.76, 100, 75),
      fireLeft: makeControl('fireLeft', 'Left Fire', 'ยิงซ้าย', 0.12, 0.44, 100, 78),
      fireRight: makeControl('fireRight', 'Right Fire', 'ยิงขวา', 0.86, 0.72, 115, 85),
      ads: makeControl('ads', 'ADS / Scope', 'เล็ง / ซูม', 0.92, 0.48, 95, 80),
      scopeZoom: makeControl('scopeZoom', '2.5x / 5.0x', 'สลับซูม', 0.82, 0.48, 85, 85),
      jump: makeControl('jump', 'Jump', 'กระโดด', 0.93, 0.76, 90, 80),
      crouch: makeControl('crouch', 'Crouch', 'ย่อตัว', 0.78, 0.84, 90, 80),
      walk: makeControl('walk', 'Walk', 'เดินเงียบ', 0.25, 0.85, 85, 78),
      reload: makeControl('reload', 'Reload', 'รีโหลด', 0.73, 0.68, 88, 80),
      weaponBar: makeControl('weaponBar', 'Weapons', 'แถบอาวุธ', 0.5, 0.9, 100, 90),
      minimap: makeControl('minimap', 'Minimap', 'มินิแมพ', 0.11, 0.2, 100, 88),
      errorGraph: makeControl('errorGraph', 'Error Graph', 'กราฟ Error', 0.84, 0.16, 100, 85),
    },
  },
  'three-finger': {
    presetId: 'three-finger',
    presetName: '3-Finger Claw',
    joystickMode: 'fixed',
    leftFireMode: 'always',
    topLeftFireZone: true,
    controls: {
      joystick: makeControl('joystick', 'Joystick', 'จอยเดิน', 0.14, 0.76, 100, 75),
      fireLeft: makeControl('fireLeft', 'Left Fire', 'ยิงซ้าย (นิ้วชี้)', 0.14, 0.24, 120, 82),
      fireRight: makeControl('fireRight', 'Right Fire', 'ยิงขวา', 0.87, 0.72, 100, 70),
      ads: makeControl('ads', 'ADS / Scope', 'เล็ง / ซูม', 0.91, 0.45, 100, 82),
      scopeZoom: makeControl('scopeZoom', '2.5x / 5.0x', 'สลับซูม', 0.81, 0.45, 85, 85),
      jump: makeControl('jump', 'Jump', 'กระโดด', 0.93, 0.75, 92, 80),
      crouch: makeControl('crouch', 'Crouch', 'ย่อตัว', 0.79, 0.83, 95, 82),
      walk: makeControl('walk', 'Walk', 'เดินเงียบ', 0.27, 0.85, 85, 78),
      reload: makeControl('reload', 'Reload', 'รีโหลด', 0.74, 0.65, 88, 80),
      weaponBar: makeControl('weaponBar', 'Weapons', 'แถบอาวุธ', 0.5, 0.9, 100, 90),
      minimap: makeControl('minimap', 'Minimap', 'มินิแมพ', 0.31, 0.17, 92, 85),
      errorGraph: makeControl('errorGraph', 'Error Graph', 'กราฟ Error', 0.84, 0.16, 100, 85),
    },
  },
  'skix-claw': {
    presetId: 'skix-claw',
    presetName: 'Skix 4-Finger Claw',
    joystickMode: 'fixed',
    leftFireMode: 'always',
    topLeftFireZone: false,
    controls: {
      joystick: makeControl('joystick', 'Joystick', 'จอยเดิน', 0.18, 0.76, 100, 72),
      fireLeft: makeControl('fireLeft', 'Left Fire', 'ยิงซ้าย', 0.25, 0.28, 125, 82),
      fireRight: makeControl('fireRight', 'Right Fire', 'ยิงขวา', 0.84, 0.28, 125, 75),
      ads: makeControl('ads', 'ADS / Scope', 'เล็ง / ซูม', 0.92, 0.56, 100, 82),
      scopeZoom: makeControl('scopeZoom', '2.5x / 5.0x', 'สลับซูม', 0.24, 0.53, 88, 88),
      jump: makeControl('jump', 'Jump', 'กระโดด', 0.93, 0.76, 95, 82),
      crouch: makeControl('crouch', 'Crouch', 'ย่อตัว', 0.75, 0.55, 95, 78),
      walk: makeControl('walk', 'Walk', 'เดินเงียบ', 0.68, 0.85, 88, 82),
      reload: makeControl('reload', 'Reload', 'รีโหลด', 0.83, 0.76, 90, 80),
      weaponBar: makeControl('weaponBar', 'Weapons', 'แถบอาวุธ', 0.5, 0.9, 100, 90),
      minimap: makeControl('minimap', 'Minimap', 'มินิแมพ', 0.11, 0.21, 95, 88),
      errorGraph: makeControl('errorGraph', 'Error Graph', 'กราฟ Error', 0.74, 0.14, 95, 85),
    },
  },
};

export function cloneHudLayout(presetId: HudLayoutPresetId): HudLayoutConfig {
  return JSON.parse(JSON.stringify(HUD_LAYOUT_PRESETS[presetId])) as HudLayoutConfig;
}

export function encodeHudLayoutCode(layout: HudLayoutConfig): string {
  const payload = JSON.stringify(layout);
  return 'VALM-HUD-' + btoa(unescape(encodeURIComponent(payload)));
}

export function decodeHudLayoutCode(code: string): HudLayoutConfig | null {
  try {
    const trimmed = code.trim();
    const raw = trimmed.startsWith('VALM-HUD-') ? trimmed.slice(9) : trimmed;
    const json = decodeURIComponent(escape(atob(raw)));
    const parsed = JSON.parse(json) as HudLayoutConfig;
    if (!parsed || typeof parsed !== 'object' || !parsed.controls || !parsed.controls.joystick) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}
