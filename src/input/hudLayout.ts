/**
 * VALORANT Mobile HUD Layout System & Custom Layout Editor Schema
 * Re-tuned ergonomics with zero button overlap on 16:9 - 20:9 mobile landscape screens.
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
      minimap: makeControl('minimap', 'Minimap', 'มินิแมพ', 0.085, 0.2, 92, 88),
      errorGraph: makeControl('errorGraph', 'Error Graph', 'กราฟ Error', 0.255, 0.19, 92, 82),
      fireLeft: makeControl('fireLeft', 'Left Fire', 'ยิงซ้าย', 0.11, 0.45, 95, 78),
      joystick: makeControl('joystick', 'Joystick', 'จอยเดิน', 0.135, 0.74, 100, 75),
      walk: makeControl('walk', 'Walk', 'เดินช้า', 0.265, 0.82, 85, 80),
      weaponBar: makeControl('weaponBar', 'Weapons', 'แถบอาวุธ', 0.5, 0.9, 96, 90),
      crouch: makeControl('crouch', 'Crouch', 'ย่อตัว', 0.74, 0.83, 88, 80),
      reload: makeControl('reload', 'Reload', 'รีโหลด', 0.75, 0.62, 86, 80),
      fireRight: makeControl('fireRight', 'Right Fire', 'ยิงขวา', 0.855, 0.74, 112, 84),
      ads: makeControl('ads', 'ADS / Scope', 'เล็ง / ซูม', 0.92, 0.48, 92, 82),
      scopeZoom: makeControl('scopeZoom', '2.5x / 5.0x', 'สลับซูม', 0.82, 0.45, 82, 85),
      jump: makeControl('jump', 'Jump', 'กระโดด', 0.935, 0.74, 86, 80),
    },
  },
  'three-finger': {
    presetId: 'three-finger',
    presetName: '3-Finger Claw',
    joystickMode: 'fixed',
    leftFireMode: 'always',
    topLeftFireZone: false,
    controls: {
      minimap: makeControl('minimap', 'Minimap', 'มินิแมพ', 0.275, 0.19, 88, 86),
      errorGraph: makeControl('errorGraph', 'Error Graph', 'กราฟ Error', 0.74, 0.18, 92, 82),
      fireLeft: makeControl('fireLeft', 'Left Fire', 'ยิงซ้าย (นิ้วชี้)', 0.115, 0.25, 115, 82),
      joystick: makeControl('joystick', 'Joystick', 'จอยเดิน', 0.135, 0.74, 100, 75),
      walk: makeControl('walk', 'Walk', 'เดินช้า', 0.265, 0.82, 85, 80),
      weaponBar: makeControl('weaponBar', 'Weapons', 'แถบอาวุธ', 0.5, 0.9, 96, 90),
      crouch: makeControl('crouch', 'Crouch', 'ย่อตัว', 0.75, 0.83, 90, 82),
      reload: makeControl('reload', 'Reload', 'รีโหลด', 0.75, 0.62, 86, 80),
      fireRight: makeControl('fireRight', 'Right Fire', 'ยิงขวา', 0.86, 0.72, 100, 74),
      ads: makeControl('ads', 'ADS / Scope', 'เล็ง / ซูม', 0.915, 0.44, 95, 82),
      scopeZoom: makeControl('scopeZoom', '2.5x / 5.0x', 'สลับซูม', 0.815, 0.43, 82, 85),
      jump: makeControl('jump', 'Jump', 'กระโดด', 0.935, 0.74, 88, 80),
    },
  },
  'skix-claw': {
    presetId: 'skix-claw',
    presetName: 'Skix 4-Finger Claw',
    joystickMode: 'fixed',
    leftFireMode: 'always',
    topLeftFireZone: false,
    controls: {
      minimap: makeControl('minimap', 'Minimap', 'มินิแมพ', 0.085, 0.21, 90, 88),
      errorGraph: makeControl('errorGraph', 'Error Graph', 'กราฟ Error', 0.26, 0.14, 90, 82),
      fireLeft: makeControl('fireLeft', 'Left Fire', 'ยิงซ้าย', 0.215, 0.34, 112, 82),
      scopeZoom: makeControl('scopeZoom', '2.5x / 5.0x', 'สลับซูม', 0.26, 0.56, 84, 86),
      joystick: makeControl('joystick', 'Joystick', 'จอยเดิน', 0.135, 0.74, 100, 74),
      walk: makeControl('walk', 'Walk', 'เดินช้า', 0.275, 0.83, 84, 82),
      weaponBar: makeControl('weaponBar', 'Weapons', 'แถบอาวุธ', 0.5, 0.9, 96, 90),
      fireRight: makeControl('fireRight', 'Right Fire', 'ยิงขวา', 0.85, 0.32, 114, 80),
      crouch: makeControl('crouch', 'Crouch', 'ย่อตัว', 0.74, 0.62, 90, 80),
      reload: makeControl('reload', 'Reload', 'รีโหลด', 0.76, 0.83, 88, 80),
      ads: makeControl('ads', 'ADS / Scope', 'เล็ง / ซูม', 0.92, 0.57, 94, 82),
      jump: makeControl('jump', 'Jump', 'กระโดด', 0.92, 0.8, 90, 82),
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
