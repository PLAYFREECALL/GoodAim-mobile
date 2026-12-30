import { decodeCrosshairCode, encodeCrosshairCode } from '@crosshair/codec';
import { renderCrosshair } from '@crosshair/renderer';
import {
  CROSSHAIR_PRESETS,
  VALORANT_CROSSHAIR_COLORS,
  type CrosshairLinesConfig,
  type CrosshairReticleConfig,
} from '@crosshair/types';
import type { GyroManager } from '@input/gyro';
import type { HapticsMode } from '@input/haptics';
import {
  cloneHudLayout,
  HUD_LAYOUT_PRESETS,
  type HudLayoutPresetId,
  type JoystickMode,
  type LeftFireMode,
} from '@input/hudLayout';
import { nativeDevice } from '@input/nativeDevice';
import {
  PRO_SENSITIVITY_PRESETS,
  TOUCH_PRESETS,
  type GyroMode,
  type RotationMode,
  type TouchPresetId,
} from '@input/sensitivity';
import { detectHardwareProfile } from '@render/hardwareTier';
import {
  ASSET_PACKS,
  OPENVAIM_AGENTS,
  OPENVAIM_PLAYER_ARMS,
  type AssetPackId,
  type PlayableAgentId,
} from '@render/openVaimCatalog';
import type { AssetPackStore, PackDownloadProgress } from '@state/assetPackStore';
import type {
  AppLanguage,
  AppSettings,
  ErrorGraphMode,
  FpsLimitOption,
  GraphicsQuality,
  HitSoundType,
  SettingsStore,
} from '@state/settings';
import { t } from './i18n';
import { ICONS } from './icons';

export type SettingsTabId = 'basic' | 'hud' | 'audiovideo' | 'agents' | 'sensitivity' | 'crosshair' | 'packs';

export interface SettingsModalCallbacks {
  onClose: () => void;
  onOpenHudEditor: () => void;
  onToast: (msg: string) => void;
  getRenderInfo?: () => { widthPx: number; heightPx: number; pixelRatio: number };
  getWebGLContext?: () => WebGLRenderingContext | WebGL2RenderingContext;
  onTestHaptic?: () => void;
}

export class SettingsModalView {
  private root: HTMLElement;
  private store: SettingsStore;
  private gyro: GyroManager;
  private packStore: AssetPackStore;
  private callbacks: SettingsModalCallbacks;

  private activeTab: SettingsTabId = 'sensitivity';
  private sensSubTab: 'touch' | 'gyro' = 'touch';
  private xhSubTab: 'primary' | 'ads' | 'sniper' = 'primary';
  private xhBackdrop: 'dark' | 'bright' | 'wall' | 'bot' = 'wall';
  private xhSimMove = false;
  private xhSimFire = false;
  private gyroPollTimer: number | null = null;
  private openedAt = 0;
  private activeDownload: PackDownloadProgress | null = null;

  constructor(
    root: HTMLElement,
    store: SettingsStore,
    gyro: GyroManager,
    packStore: AssetPackStore,
    callbacks: SettingsModalCallbacks,
  ) {
    this.root = root;
    this.store = store;
    this.gyro = gyro;
    this.packStore = packStore;
    this.callbacks = callbacks;
  }

  open(tab: SettingsTabId = 'sensitivity'): void {
    this.activeTab = tab;
    this.openedAt = performance.now();
    this.root.classList.remove('hidden');
    this.render();
    this.updateGyroReadout();
    this.startGyroReadoutPoll();
  }

  close(): void {
    this.stopGyroReadoutPoll();
    this.root.classList.add('hidden');
    this.callbacks.onClose();
  }

  private updateGyroReadout(): void {
    const el = this.root.querySelector<HTMLElement>('#gyro-live-readout');
    if (!el) return;
    const r = this.gyro.getLatestReading();
    const hz = this.gyro.getSamplingHz();
    const hiTag = this.gyro.isHighSamplingActive() ? ' • High-Sampling' : '';
    const hzSuffix = hz > 0 ? ` ${hz}Hz${hiTag}` : '';
    const srcLabel =
      r.source === 'native-android'
        ? `Native${hzSuffix || ' 400Hz'}`
        : r.source === 'generic-sensor'
          ? `Sensor API${hzSuffix}`
          : r.source === 'devicemotion'
            ? `DeviceMotion${hzSuffix}`
            : 'Idle';
    el.textContent = this.gyro.isRunning()
      ? `[${srcLabel}] Yaw: ${r.yawDegPerSec.toFixed(1)}°/s | Pitch: ${r.pitchDegPerSec.toFixed(1)}°/s`
      : this.gyro.isSupported()
        ? 'Ready (Tap Enable to calibrate)'
        : 'No Gyro sensor detected on this device';
  }

  private startGyroReadoutPoll(): void {
    this.stopGyroReadoutPoll();
    this.gyroPollTimer = window.setInterval(() => this.updateGyroReadout(), 80);
  }

  private stopGyroReadoutPoll(): void {
    if (this.gyroPollTimer !== null) {
      window.clearInterval(this.gyroPollTimer);
      this.gyroPollTimer = null;
    }
  }

  private renderSlider(
    id: string,
    val: number,
    min: number,
    max: number,
    step: number,
    suffix: string,
    recPct?: number,
    recLabel?: string,
  ): string {
    const recPos = recPct !== undefined ? ((recPct - min) / (max - min)) * 100 : null;
    return `
      <div class="val-slider-row" style="min-width:230px;">
        <span class="val-slider-val" id="${id}-val">${val}${suffix}</span>
        <button class="val-step-btn" data-step-target="${id}" data-step-delta="${-step}">-</button>
        <div class="val-range-wrap">
          ${recPos !== null ? `<span class="val-rec-tick" style="left:${recPos}%">${recLabel ?? 'Rec'}</span>` : ''}
          <input type="range" class="val-range" id="${id}" min="${min}" max="${max}" step="${step}" value="${val}" />
        </div>
        <button class="val-step-btn" data-step-target="${id}" data-step-delta="${step}">+</button>
      </div>
    `;
  }

  render(): void {
    const s = this.store.get();
    const lang = s.basic.language;

    const navItems: { id: SettingsTabId; label: string }[] = [
      { id: 'basic', label: t(lang, 'setBasic') },
      { id: 'hud', label: t(lang, 'setHud') },
      { id: 'audiovideo', label: t(lang, 'setAudioVideo') },
      { id: 'agents', label: t(lang, 'setAgents') },
      { id: 'sensitivity', label: t(lang, 'setSensitivity') },
      { id: 'crosshair', label: t(lang, 'setCrosshair') },
      { id: 'packs', label: `<span class="inline-ico">${ICONS.packDownload}<span>${t(lang, 'setPacks')}</span></span>` },
    ];

    this.root.innerHTML = `
      <div class="settings-topbar">
        <button class="settings-back" id="set-back-btn">&lsaquo; ${t(lang, 'settings')}</button>
        <div style="display:flex;gap:8px;align-items:center;">
          <button class="btn-secondary" id="set-reset-btn">${t(lang, 'resetDefault')}</button>
        </div>
      </div>

      <div class="settings-layout">
        <nav class="settings-nav">
          ${navItems
            .map(
              (n) => `
            <button class="settings-nav-btn ${n.id === this.activeTab ? 'active' : ''}" data-set-tab="${n.id}">
              ${n.label}
            </button>`,
            )
            .join('')}
        </nav>

        <section class="settings-content" id="settings-body">
          ${this.renderTabBody(s, lang)}
        </section>
      </div>
    `;

    this.bindEvents();
    if (this.activeTab === 'crosshair') {
      this.drawCrosshairPreview();
    } else if (this.activeTab === 'sensitivity' && this.sensSubTab === 'gyro') {
      this.updateGyroReadout();
    }
  }

  private renderTabBody(s: AppSettings, lang: AppLanguage): string {
    if (this.activeTab === 'basic') return this.renderBasicTab(s, lang);
    if (this.activeTab === 'hud') return this.renderHudTab(s, lang);
    if (this.activeTab === 'audiovideo') return this.renderAudioVideoTab(s, lang);
    if (this.activeTab === 'agents') return this.renderAgentsTab(s, lang);
    if (this.activeTab === 'sensitivity') return this.renderSensitivityTab(s, lang);
    if (this.activeTab === 'packs') return this.renderPacksTab(s, lang);
    return this.renderCrosshairTab(s, lang);
  }

  private renderBasicTab(s: AppSettings, lang: AppLanguage): string {
    const b = s.basic;
    return `
      <div class="section-bar">${lang === 'th' ? 'การตั้งค่าทั่วไป' : 'General'}</div>

      <div class="setting-row">
        <div class="setting-row-title">${lang === 'th' ? 'ภาษา (Language)' : 'Language'}</div>
        <div class="setting-controls">
          <button class="val-choice ${b.language === 'th' ? 'active' : ''}" data-basic-lang="th"><span class="val-diamond"></span>ไทย</button>
          <button class="val-choice ${b.language === 'en' ? 'active' : ''}" data-basic-lang="en"><span class="val-diamond"></span>English</button>
        </div>
      </div>

      <div class="setting-row">
        <div class="setting-row-title">${lang === 'th' ? 'สีขอบไฮไลต์ศัตรู (Enemy Highlight)' : 'Enemy Highlight Color'}</div>
        <div class="setting-controls">
          ${(
            [
              ['#ff1b00', lang === 'th' ? 'แดง' : 'Red'],
              ['#ff00e7', lang === 'th' ? 'ม่วง' : 'Purple'],
              ['#ffec03', lang === 'th' ? 'เหลือง' : 'Yellow'],
            ] as const
          )
            .map(
              ([hex, lbl]) => `
            <button class="val-choice ${b.enemyHighlightColor === hex ? 'active' : ''}" data-hl="${hex}">
              <span class="val-diamond"></span>
              <span style="color:${hex}">${lbl}</span>
            </button>`,
            )
            .join('')}
        </div>
      </div>

      <div class="setting-row">
        <div class="setting-row-title">${lang === 'th' ? 'มือที่ถืออาวุธ (Viewmodel Hand)' : 'Weapon Hand'}</div>
        <div class="setting-controls">
          <button class="val-choice ${b.weaponHand === 'right' ? 'active' : ''}" data-hand="right"><span class="val-diamond"></span>${lang === 'th' ? 'มือขวา' : 'Right'}</button>
          <button class="val-choice ${b.weaponHand === 'left' ? 'active' : ''}" data-hand="left"><span class="val-diamond"></span>${lang === 'th' ? 'มือซ้าย' : 'Left'}</button>
        </div>
      </div>

      <div class="section-bar">${lang === 'th' ? 'มุมมองกล้องและตำแหน่งปืน (FOV & Viewmodel)' : 'Camera FOV & Viewmodel Position'}</div>

      <div class="setting-row">
        <div>
          <div class="setting-row-title">${lang === 'th' ? 'ระยะมุมมองกล้อง (FOV)' : 'Field of View (FOV)'}</div>
          <div class="setting-row-sub">${lang === 'th' ? 'ค่ามาตรฐาน VALORANT = 103° (ปรับกว้างขึ้น/แคบลงได้ 80°–120°)' : 'VALORANT standard = 103° (adjustable 80°–120°)'}</div>
        </div>
        ${this.renderSlider('basic-fov', Math.round(b.fov ?? 103), 80, 120, 1, '°', 103, lang === 'th' ? '103°' : 'Std')}
      </div>

      <div class="setting-row">
        <div>
          <div class="setting-row-title">${lang === 'th' ? 'ระยะห่างปืนจากเป้า (ออกข้างซ้าย/ขวา)' : 'Weapon Distance from Crosshair (Side)'}</div>
          <div class="setting-row-sub">${lang === 'th' ? 'ปรับบวก (+) = ดันปืนออกห่างจากเป้ากลางจอ (รองรับทั้งมือขวาและมือซ้าย)' : 'Positive (+) pushes gun outward away from center crosshair'}</div>
        </div>
        ${this.renderSlider('basic-vm-x', Math.round(b.viewmodelOffsetX ?? 0), -10, 10, 1, '', 0, '0')}
      </div>

      <div class="setting-row">
        <div>
          <div class="setting-row-title">${lang === 'th' ? 'ระยะปืน ใกล้-ไกล (Depth)' : 'Weapon Depth (Near / Far)'}</div>
          <div class="setting-row-sub">${lang === 'th' ? 'ปรับบวก (+) = ดันปืนออกไปข้างหน้าไกลขึ้น | ลบ (-) = ดึงเข้าใกล้ตัว' : 'Positive (+) pushes weapon farther forward | Negative (-) pulls closer'}</div>
        </div>
        ${this.renderSlider('basic-vm-z', Math.round(b.viewmodelOffsetZ ?? 0), -10, 10, 1, '', 0, '0')}
      </div>

      <div class="setting-row">
        <div>
          <div class="setting-row-title">${lang === 'th' ? 'ความสูงปืน ขึ้น-ลง (Height)' : 'Weapon Height (Up / Down)'}</div>
          <div class="setting-row-sub">${lang === 'th' ? 'ปรับระดับความสูงของตัวปืนและแขนให้อยู่ในมุมที่ถนัด' : 'Raise (+) or lower (-) the 1P weapon viewmodel'}</div>
        </div>
        ${this.renderSlider('basic-vm-y', Math.round(b.viewmodelOffsetY ?? 0), -10, 10, 1, '', 0, '0')}
      </div>

      <div class="setting-row">
        <div class="setting-row-title">${lang === 'th' ? 'คืนค่ามุมมองและตำแหน่งปืนมาตรฐาน' : 'Reset FOV & Viewmodel Position'}</div>
        <button class="btn-secondary" id="basic-vm-reset">${lang === 'th' ? 'รีเซ็ต FOV & ปืน' : 'Reset FOV & Gun'}</button>
      </div>

      <div class="section-bar">${lang === 'th' ? 'ตัวช่วยและกติกาฝึกซ้อม' : 'Training Aids & Rules'}</div>

      <div class="setting-row">
        <div class="setting-row-title">${lang === 'th' ? 'กราฟ Shooting Error (สไตล์ openVaim/VALORANT)' : 'Shooting Error Graph'}</div>
        <div class="setting-controls">
          ${(['off', 'graph', 'numbers'] as ErrorGraphMode[])
            .map(
              (m) => `
            <button class="val-choice ${b.errorGraphMode === m ? 'active' : ''}" data-errgraph="${m}">
              <span class="val-diamond"></span>${m.toUpperCase()}
            </button>`,
            )
            .join('')}
        </div>
      </div>

      <div class="setting-row">
        <div>
          <div class="setting-row-title">${lang === 'th' ? 'กระสุนไม่จำกัด (ไม่ต้องรีโหลด)' : 'Infinite Ammo (No Reload)'}</div>
          <div class="setting-row-sub">${lang === 'th' ? 'ยิงต่อเนื่องได้ไม่จำกัดแม็ก ไม่ต้องกดรีโหลดระหว่างซ้อม' : 'Keep magazine full at all times without reloading'}</div>
        </div>
        <button class="val-choice ${b.infiniteAmmo ? 'active' : ''}" data-basic-toggle="infiniteAmmo">
          <span class="val-diamond"></span>${b.infiniteAmmo ? 'ON' : 'OFF'}
        </button>
      </div>

      <div class="setting-row">
        <div>
          <div class="setting-row-title">${lang === 'th' ? 'แรงดีดปืนและกระสุนกระจาย (Weapon Recoil)' : 'Weapon Recoil & Spread'}</div>
          <div class="setting-row-sub">${lang === 'th' ? 'เปิด = แรงดีดสไตล์ VALORANT แท้ | ปิด = ยิงตรงจุดกลาง 100% ไม่มีดีด' : 'ON = authentic VALORANT spray/recoil | OFF = zero recoil raw aim'}</div>
        </div>
        <button class="val-choice ${b.recoilEnabled ? 'active' : ''}" data-basic-toggle="recoilEnabled">
          <span class="val-diamond"></span>${b.recoilEnabled ? 'ON' : 'OFF'}
        </button>
      </div>

      <div class="setting-row">
        <div>
          <div class="setting-row-title">${lang === 'th' ? 'โหมดอมตะ (ไม่ตายเมื่อโดนบอทยิง)' : 'Invincible / No Death Mode'}</div>
          <div class="setting-row-sub">${lang === 'th' ? 'เปิดไว้หากต้องการซ้อมต่อเนื่องโดยไม่จบรอบเมื่อโดนบอทยิง' : 'Prevent round end from bot damage while practicing'}</div>
        </div>
        <button class="val-choice ${b.playerInvincible ? 'active' : ''}" data-basic-toggle="playerInvincible">
          <span class="val-diamond"></span>${b.playerInvincible ? 'ON' : 'OFF'}
        </button>
      </div>

      <div class="setting-row">
        <div>
          <div class="setting-row-title">${lang === 'th' ? 'Pre-Aim X-Ray (มองเห็นเงาบอททะลุกำแพง)' : 'Pre-Aim X-Ray Aid'}</div>
          <div class="setting-row-sub">${lang === 'th' ? 'จากฟีเจอร์ nextBotXray ของ openVaim สำหรับฝึกวางเป้าระดับหัวก่อนพีค' : 'Ported from openVaim nextBotXray for pre-aim training'}</div>
        </div>
        <button class="val-choice ${b.preAimXray ? 'active' : ''}" data-basic-toggle="preAimXray">
          <span class="val-diamond"></span>${b.preAimXray ? 'ON' : 'OFF'}
        </button>
      </div>

      <div class="setting-row">
        <div class="setting-row-title">${lang === 'th' ? 'เส้นกระสุน (Bullet Tracers)' : 'Bullet Tracers'}</div>
        <button class="val-choice ${b.bulletTracers ? 'active' : ''}" data-basic-toggle="bulletTracers">
          <span class="val-diamond"></span>${b.bulletTracers ? 'ON' : 'OFF'}
        </button>
      </div>

      <div class="setting-row">
        <div class="setting-row-title">${lang === 'th' ? 'มินิแมพหมุนตามทิศทาง (Rotate Minimap)' : 'Rotate Minimap'}</div>
        <button class="val-choice ${b.rotatingMinimap ? 'active' : ''}" data-basic-toggle="rotatingMinimap">
          <span class="val-diamond"></span>${b.rotatingMinimap ? 'ON' : 'OFF'}
        </button>
      </div>

      <div class="setting-row">
        <div class="setting-row-title">${lang === 'th' ? 'เริ่มรอบใหม่อัตโนมัติเมื่อตาย (Auto-Restart)' : 'Auto-Restart on Death'}</div>
        <button class="val-choice ${b.autoRestartOnDeath ? 'active' : ''}" data-basic-toggle="autoRestartOnDeath">
          <span class="val-diamond"></span>${b.autoRestartOnDeath ? 'ON' : 'OFF'}
        </button>
      </div>
    `;
  }

  private renderHudTab(s: AppSettings, lang: AppLanguage): string {
    const hud = s.hudLayout;
    const presets: HudLayoutPresetId[] = ['skix-claw', 'three-finger', 'two-finger'];
    return `
      <div class="section-bar">${lang === 'th' ? 'รูปแบบปุ่มควบคุม (Operation Layout)' : 'Operation Layout'}</div>
      <div class="hud-preset-grid">
        ${presets
          .map((pid) => {
            const p = HUD_LAYOUT_PRESETS[pid];
            const active = hud.presetId === pid;
            const dots = Object.values(p.controls)
              .filter((c) => c.id !== 'errorGraph' && c.id !== 'weaponBar')
              .map(
                (c) =>
                  `<span class="hud-mini-dot" style="left:${c.x * 100}%;top:${c.y * 100}%;background:${
                    c.id === 'fireLeft' || c.id === 'fireRight' ? '#ff4655' : 'rgba(255,255,255,0.7)'
                  }"></span>`,
              )
              .join('');
            return `
              <div class="hud-preset-card ${active ? 'active' : ''}" data-hud-preset="${pid}">
                <div style="font-size:12px;font-weight:800;color:#fff;">${p.presetName}</div>
                <div class="hud-preset-mini">${dots}</div>
                ${
                  active
                    ? `<button class="btn-primary" id="open-hud-editor-btn" style="padding:6px 10px;font-size:11px;">${t(lang, 'customizeLayout')}</button>`
                    : `<div style="font-size:10.5px;color:var(--text-muted);text-align:center;">${lang === 'th' ? 'แตะเพื่อเลือกใช้' : 'Tap to select'}</div>`
                }
              </div>`;
          })
          .join('')}
      </div>

      <div class="section-bar">${lang === 'th' ? 'ตั้งค่าปุ่มที่เกี่ยวข้อง' : 'Related Control Settings'}</div>

      <div class="setting-row">
        <div class="setting-row-title">${t(lang, 'joystickMode')}</div>
        <div class="setting-controls">
          ${(
            [
              ['fixed', t(lang, 'joyFixed')],
              ['leftHalf', t(lang, 'joyLeftHalf')],
              ['follow', t(lang, 'joyFollow')],
            ] as [JoystickMode, string][]
          )
            .map(
              ([m, lbl]) => `
            <button class="val-choice ${hud.joystickMode === m ? 'active' : ''}" data-joy-mode="${m}">
              <span class="val-diamond"></span>${lbl}
            </button>`,
            )
            .join('')}
        </div>
      </div>

      <div class="setting-row">
        <div class="setting-row-title">${t(lang, 'leftFireMode')}</div>
        <div class="setting-controls">
          ${(
            [
              ['off', t(lang, 'alwaysOff')],
              ['always', t(lang, 'alwaysOn')],
              ['adsOnly', t(lang, 'adsOnly')],
            ] as [LeftFireMode, string][]
          )
            .map(
              ([m, lbl]) => `
            <button class="val-choice ${hud.leftFireMode === m ? 'active' : ''}" data-lfire-mode="${m}">
              <span class="val-diamond"></span>${lbl}
            </button>`,
            )
            .join('')}
        </div>
      </div>

      <div class="setting-row">
        <div class="setting-row-title">${t(lang, 'topLeftFire')}</div>
        <button class="val-choice ${hud.topLeftFireZone ? 'active' : ''}" id="toggle-tl-fire">
          <span class="val-diamond"></span>${hud.topLeftFireZone ? 'ON' : 'OFF'}
        </button>
      </div>
    `;
  }

  private renderAudioVideoTab(s: AppSettings, lang: AppLanguage): string {
    const av = s.audioVideo;
    const hw = detectHardwareProfile(this.callbacks.getWebGLContext?.() ?? null);
    const resInfo = this.callbacks.getRenderInfo?.();
    const isAndroidNative = nativeDevice.isNativeAndroid();
    const curHz = isAndroidNative ? nativeDevice.getCurrentRefreshRate() : 0;
    const ratesTxt = isAndroidNative ? nativeDevice.getSupportedRefreshRates().join('/') + 'Hz' : `${hw.maxRefreshHz}Hz`;
    const thermal = nativeDevice.getThermalLevel();
    const thermalColor =
      thermal === 'cool'
        ? 'var(--val-cyan)'
        : thermal === 'warm'
          ? 'var(--val-gold)'
          : 'var(--val-red)';
    const sustainedSupported = nativeDevice.isSustainedPerformanceSupported();

    return `
      <div class="section-bar">${lang === 'th' ? 'กราฟิก เฟรมเรต และฮาร์ดแวร์ (Video & Performance)' : 'Video & Hardware Performance'}</div>

      <div class="hw-tier-card">
        <div style="min-width:220px;flex:1;">
          <div class="inline-ico" style="font-size:12px;font-weight:900;color:var(--val-cyan);">
            ${ICONS.cpuChip}
            <span>${hw.tierLabel}</span>
            ${isAndroidNative && curHz > 0 ? `<span class="pack-badge ok" style="margin-left:4px;">${curHz}Hz ACTIVE</span>` : ''}
            ${isAndroidNative ? `<span style="font-size:10px;color:${thermalColor};margin-left:4px;">• THERMAL: ${thermal.toUpperCase()}</span>` : ''}
          </div>
          <div style="font-size:11px;color:var(--text-muted);margin-top:3px;">
            GPU: <b style="color:var(--text-main);">${hw.gpuRenderer}</b> • ${hw.cpuCores} Threads${hw.deviceMemoryGb ? ` • ${hw.deviceMemoryGb}GB` : ''} • Display: ${ratesTxt}
          </div>
          ${
            resInfo
              ? `<div style="font-size:10.5px;color:var(--val-gold);margin-top:2px;" id="av-live-res-readout">
                  ${lang === 'th' ? 'ความละเอียดเรนเดอร์จริง' : 'Active Render Buffer'}: <b>${resInfo.widthPx}×${resInfo.heightPx}px</b> (${resInfo.pixelRatio}x DPR)
                </div>`
              : ''
          }
        </div>
        <button class="btn-primary btn-ico" id="av-auto-detect" style="padding:7px 12px;font-size:11px;">
          ${ICONS.bolt}<span>${lang === 'th' ? 'จูนอัตโนมัติตามสเปก' : 'Auto-Optimize'}</span>
        </button>
      </div>

      <div class="setting-row">
        <div>
          <div class="setting-row-title">${lang === 'th' ? 'คุณภาพกราฟิก (Graphics Quality)' : 'Graphics Quality'}</div>
          <div class="setting-row-sub">${lang === 'th' ? 'ปรับ DPR สูงสุด, Anisotropic Filtering, เงาใต้เท้าบอท, แสงปากกระบอก และจำนวนรอยกระสุนจริง' : 'Scales native DPR cap, Anisotropy, Contact Shadows, Muzzle Light & Bullet Decals'}</div>
        </div>
        <div class="setting-controls">
          ${(['low', 'medium', 'high', 'ultra'] as GraphicsQuality[])
            .map(
              (q) => `
            <button class="val-choice ${av.quality === q ? 'active' : ''}" data-av-qual="${q}">
              <span class="val-diamond"></span>${q.toUpperCase()}
            </button>`,
            )
            .join('')}
        </div>
      </div>

      <div class="setting-row">
        <div>
          <div class="setting-row-title">${lang === 'th' ? 'ปลดล็อกรีเฟรชเรต / จำกัดเฟรมเรต (Target FPS)' : 'Native Refresh Rate & FPS Limit'}</div>
          <div class="setting-row-sub">${lang === 'th' ? 'บน Android APK จะสั่งปลดล็อก Display Mode 90Hz / 120Hz / 144Hz ของจออัตโนมัติ' : 'Unlocks native 90Hz / 120Hz / 144Hz Display.Mode on Android APK'}</div>
        </div>
        <div class="setting-controls">
          ${([30, 60, 90, 120, 144, 0] as FpsLimitOption[])
            .map(
              (f) => `
            <button class="val-choice ${av.fpsLimit === f ? 'active' : ''}" data-av-fps="${f}">
              <span class="val-diamond"></span>${f === 0 ? 'MAX' : f}
            </button>`,
            )
            .join('')}
        </div>
      </div>

      <div class="setting-row">
        <div>
          <div class="setting-row-title">${lang === 'th' ? 'ความละเอียดภาพ 3D (Resolution Scale)' : '3D Resolution Scale'}</div>
          <div class="setting-row-sub">${lang === 'th' ? 'ลดเหลือ 65–80% บนมือถือรุ่นประหยัดหรือ Safari เพื่อดันเฟรมเรตนิ่งสนิท' : 'Lower to 65–80% on budget phones or mobile browsers for locked frame times'}</div>
        </div>
        ${this.renderSlider('av-res', Math.round(av.resolutionScale * 100), 50, 100, 5, '%', 95, 'Rec')}
      </div>

      <div class="setting-row">
        <div>
          <div class="setting-row-title">${lang === 'th' ? 'แสดงตัววัด FPS & Frame Time (ms) บน HUD' : 'Show Live FPS & Frame-Time (ms)'}</div>
          <div class="setting-row-sub">${lang === 'th' ? 'แสดงความนิ่งของเฟรมเรตจริงเป็น FPS และมิลลิวินาทีต่อเฟรมด้านบนจอ' : 'Displays real-time FPS and per-frame latency in milliseconds on top HUD'}</div>
        </div>
        <button class="val-choice ${s.basic.showFps ? 'active' : ''}" id="av-toggle-showfps">
          <span class="val-diamond"></span>${s.basic.showFps ? 'ON' : 'OFF'}
        </button>
      </div>

      <div class="setting-row">
        <div>
          <div class="setting-row-title">${lang === 'th' ? 'โหมดคุมความร้อนเฟรมเรตนิ่ง (Sustained Performance)' : 'Sustained Performance Mode'}</div>
          <div class="setting-row-sub">${
            sustainedSupported
              ? lang === 'th'
                ? 'เปิดใช้งาน Android Sustained Performance ป้องกัน CPU/GPU ดรอปความเร็วเมื่อเครื่องร้อน'
                : 'Locks steady Android CPU/GPU clocks to prevent thermal throttling spikes'
              : lang === 'th'
                ? 'ทำงานอัตโนมัติบน Android APK รุ่นที่ฮาร์ดแวร์รองรับ Sustained Mode'
                : 'Active on Android APK devices supporting Window.setSustainedPerformanceMode'
          }</div>
        </div>
        <button class="val-choice ${av.sustainedPerformance ? 'active' : ''}" id="av-toggle-sustained">
          <span class="val-diamond"></span>${av.sustainedPerformance ? 'ON' : 'OFF'}
        </button>
      </div>

      <div class="section-bar">${lang === 'th' ? 'ระบบสั่นตอบสนอง (Tactical Combat Haptics)' : 'Tactical Combat Haptics'}</div>

      <div class="setting-row">
        <div>
          <div class="setting-row-title">${lang === 'th' ? 'แรงสั่นตอนยิง / ยิงหัว / แตะปุ่ม HUD' : 'Combat & HUD Haptic Feedback'}</div>
          <div class="setting-row-sub">${lang === 'th' ? 'แยกน้ำหนักแรงสั่นตามชนิดปืน (Vandal / Operator / Phantom) และจังหวะสั่นคู่เมื่อ Headshot' : 'Weapon-weighted recoil pulse, double-tick headshot dink & zero-lag HUD clicks'}</div>
        </div>
        <div class="setting-controls">
          ${(['off', 'low', 'high'] as HapticsMode[])
            .map(
              (hm) => `
            <button class="val-choice ${(av.haptics ?? 'high') === hm ? 'active' : ''}" data-av-haptics="${hm}">
              <span class="val-diamond"></span>${hm.toUpperCase()}
            </button>`,
            )
            .join('')}
          <button class="btn-secondary btn-ico" id="av-test-haptic" style="padding:5px 10px;font-size:11px;">
            ${ICONS.bolt}<span>${lang === 'th' ? 'ทดสอบสั่น' : 'Test'}</span>
          </button>
        </div>
      </div>

      <div class="section-bar">${lang === 'th' ? 'เสียง (Audio)' : 'Audio'}</div>

      <div class="setting-row">
        <div class="setting-row-title">${lang === 'th' ? 'เสียงหลัก (Master)' : 'Master Volume'}</div>
        ${this.renderSlider('av-master', Math.round(av.masterVolume * 100), 0, 100, 5, '%')}
      </div>

      <div class="setting-row">
        <div class="setting-row-title">${lang === 'th' ? 'เสียงเอฟเฟกต์ปืน (SFX)' : 'Weapon SFX Volume'}</div>
        ${this.renderSlider('av-sfx', Math.round(av.sfxVolume * 100), 0, 100, 5, '%')}
      </div>

      <div class="setting-row">
        <div class="setting-row-title">${lang === 'th' ? 'เสียงยิงโดน / คิล (Hit Feedback)' : 'Hit / Kill Volume'}</div>
        ${this.renderSlider('av-hit', Math.round(av.hitVolume * 100), 0, 100, 5, '%')}
      </div>

      <div class="setting-row">
        <div class="setting-row-title">${lang === 'th' ? 'สไตล์เสียงยิงโดน (Hit Sound)' : 'Hit Sound Style'}</div>
        <div class="setting-controls">
          ${(['porphyr', 'crisp', 'synth'] as HitSoundType[])
            .map(
              (h) => `
            <button class="val-choice ${av.hitSound === h ? 'active' : ''}" data-av-hitsnd="${h}">
              <span class="val-diamond"></span>${h.toUpperCase()}
            </button>`,
            )
            .join('')}
        </div>
      </div>
    `;
  }

  private renderAgentsTab(s: AppSettings, lang: AppLanguage): string {
    const busy = this.packStore.isDownloading();
    const prog = this.activeDownload;
    const agents: { id: PlayableAgentId; name: string; role: string }[] = [
      { id: 'jett', name: 'Jett', role: 'Duelist — 1P Hands & Sleeves' },
      { id: 'reyna', name: 'Reyna', role: 'Duelist — 1P Hands & Sleeves' },
      { id: 'iso', name: 'Iso', role: 'Duelist — 1P Hands & Sleeves' },
      { id: 'chamber', name: 'Chamber', role: 'Sentinel — 1P Hands & Sleeves' },
      { id: 'neon', name: 'Neon', role: 'Duelist — 1P Hands & Sleeves' },
      { id: 'raze', name: 'Raze', role: 'Duelist — 1P Hands & Sleeves' },
    ];
    return `
      <div class="section-bar">${lang === 'th' ? 'เลือก Agent และมือมุมมองบุคคลที่ 1 (1P Agent Hands)' : 'Select Agent & 1P Hands'}</div>
      ${
        prog
          ? `
        <div class="pack-progress-card">
          <div class="pack-progress-head">
            <span>${lang === 'th' ? 'กำลังดาวน์โหลด' : 'Downloading'}: <b>${prog.currentFile}</b> (${prog.fileIndex}/${prog.totalFiles})</span>
            <span style="color:var(--val-cyan);font-weight:800;">${prog.percent}%</span>
          </div>
          <div class="pack-progress-track">
            <div class="pack-progress-fill" style="width:${prog.percent}%"></div>
          </div>
        </div>
      `
          : ''
      }
      ${agents
        .map((ag) => {
          const spec = OPENVAIM_PLAYER_ARMS[ag.id];
          const hasArms = this.packStore.hasAgentArms(ag.id);
          const mb = (spec.totalBytes / (1024 * 1024)).toFixed(1);
          const active = s.basic.selectedAgent === ag.id;
          return `
        <div class="setting-row" style="flex-wrap:wrap;gap:8px;">
          <div style="display:flex;align-items:center;gap:10px;">
            <span style="width:12px;height:12px;border-radius:50%;background:${spec.cuffColor};box-shadow:0 0 8px ${spec.cuffColor};flex-shrink:0;"></span>
            <div>
              <div class="setting-row-title">
                ${ag.name}
                <span class="pack-badge ${hasArms ? 'ok' : ''}" style="margin-left:6px;font-size:10px;">
                  ${
                    hasArms
                      ? lang === 'th'
                        ? 'มือ 3D พร้อม'
                        : '3D Ready'
                      : lang === 'th'
                        ? 'ยังไม่โหลดมือ 3D'
                        : 'Not Downloaded'
                  }
                </span>
              </div>
              <div class="setting-row-sub">${ag.role}</div>
            </div>
          </div>
          <div style="display:flex;gap:6px;align-items:center;">
            ${
              !hasArms
                ? `<button class="btn-secondary btn-ico" data-dl-agent-arms="${ag.id}" style="padding:6px 10px;font-size:11px;" ${busy ? 'disabled' : ''}>
                    ${ICONS.packDownload}<span>${lang === 'th' ? `โหลดมือ 3D (${mb} MB)` : `3D Hands (${mb} MB)`}</span>
                  </button>`
                : ''
            }
            <button class="val-choice ${active ? 'active' : ''}" data-agent="${ag.id}">
              <span class="val-diamond"></span>${active ? 'ACTIVE' : 'SELECT'}
            </button>
          </div>
        </div>`;
        })
        .join('')}
    `;
  }

  private renderSensitivityTab(s: AppSettings, lang: AppLanguage): string {
    const touch = s.sensitivity.touch;
    const gyro = s.sensitivity.gyro;

    return `
      <div class="subtabs-bar">
        <div class="subtabs">
          <button class="subtab ${this.sensSubTab === 'touch' ? 'active' : ''}" data-sens-sub="touch">${t(lang, 'touchTab')}</button>
          <button class="subtab ${this.sensSubTab === 'gyro' ? 'active' : ''}" data-sens-sub="gyro">${t(lang, 'gyroTab')}</button>
        </div>
        <select class="val-select" id="pro-sens-preset" style="max-width:210px;">
          <option value="">${t(lang, 'proPresets')}</option>
          ${PRO_SENSITIVITY_PRESETS.map((p) => `<option value="${p.id}">${p.name} (${p.tag})</option>`).join('')}
        </select>
      </div>

      ${
        this.sensSubTab === 'touch'
          ? `
        <div class="section-bar">${t(lang, 'generalSens')}</div>

        <div class="setting-row">
          <div class="setting-row-title">${t(lang, 'sensPreset')}</div>
          <div class="setting-controls">
            ${(
              [
                ['low', t(lang, 'low')],
                ['medium', t(lang, 'medium')],
                ['high', t(lang, 'high')],
                ['custom', t(lang, 'custom')],
              ] as [TouchPresetId, string][]
            )
              .map(
                ([pid, lbl]) => `
              <button class="val-choice ${touch.preset === pid ? 'active' : ''}" data-touch-preset="${pid}">
                <span class="val-diamond"></span>${lbl}
              </button>`,
              )
              .join('')}
          </div>
        </div>

        <div class="setting-row">
          <div>
            <div class="setting-row-title">${t(lang, 'rotationMode')}</div>
            <div class="setting-row-sub">${lang === 'th' ? 'Fixed = ระยะนิ้วคงที่แม่นยำ | Accel = ปัดไวหันไวขึ้น' : 'Fixed = linear distance | Acceleration = velocity boost'}</div>
          </div>
          <div class="setting-controls">
            <button class="val-choice ${touch.rotationMode === 'fixed' ? 'active' : ''}" data-rot-mode="fixed"><span class="val-diamond"></span>${t(lang, 'fixedSpeed')}</button>
            <button class="val-choice ${touch.rotationMode === 'acceleration' ? 'active' : ''}" data-rot-mode="acceleration"><span class="val-diamond"></span>${t(lang, 'speedAccel')}</button>
          </div>
        </div>

        ${
          touch.rotationMode === 'acceleration'
            ? `
          <div class="setting-row">
            <div class="setting-row-title">${lang === 'th' ? 'ความแรง Speed Acceleration' : 'Acceleration Strength'}</div>
            ${this.renderSlider('sens-accel', touch.accelerationStrength, 10, 200, 5, '%')}
          </div>
        `
            : ''
        }

        <div class="setting-row">
          <div>
            <div class="setting-row-title">${t(lang, 'turnAssist')}</div>
            <div class="setting-row-sub">${lang === 'th' ? 'ช่วยหันกล้องเร็วขึ้นเมื่อปัดกว้างต่อเนื่อง (เช่น หันหลบแฟลช 180°)' : 'Boosts wide continuous swipes for fast 180° turns'}</div>
          </div>
          <button class="val-choice ${touch.turnAssist ? 'active' : ''}" data-touch-toggle="turnAssist">
            <span class="val-diamond"></span>${touch.turnAssist ? 'ON' : 'OFF'}
          </button>
        </div>

        <div class="section-bar">${t(lang, 'touchSensTitle')}</div>

        <div class="setting-row">
          <div class="setting-row-title">${t(lang, 'oneKeyScale')}</div>
          ${this.renderSlider('sens-touch-overall', touch.overallPercent, 5, 200, 1, '%')}
        </div>

        <div class="setting-row">
          <div class="setting-row-title">${t(lang, 'firingUsesCamera')}</div>
          <button class="val-choice ${touch.firingUsesCameraSens ? 'active' : ''}" data-touch-toggle="firingUsesCameraSens">
            <span class="val-diamond"></span>${touch.firingUsesCameraSens ? 'ON' : 'OFF'}
          </button>
        </div>

        ${
          !touch.firingUsesCameraSens
            ? `
          <div class="setting-row">
            <div class="setting-row-title">${t(lang, 'firingSens')}</div>
            ${this.renderSlider('sens-touch-fire', touch.firingPercent, 5, 200, 1, '%')}
          </div>
        `
            : ''
        }

        <div class="setting-row">
          <div class="setting-row-title">${t(lang, 'verticalSens')}</div>
          ${this.renderSlider('sens-touch-y', touch.verticalRatioPercent, 20, 160, 1, '%')}
        </div>

        <div class="setting-row">
          <div class="setting-row-title">ADS (1.25x / 1.5x) / Sniper 2.5x / 5.0x</div>
          <div class="setting-controls">
            ${this.renderSlider('sens-touch-ads', Math.round(touch.adsMultiplier * 100), 20, 150, 5, '%')}
          </div>
        </div>

        <div class="setting-row">
          <div class="setting-row-title">${lang === 'th' ? 'ความไวเมาส์ PC (สำหรับทดสอบบนคอม)' : 'Desktop Mouse Sensitivity (PC Test)'}</div>
          ${this.renderSlider('sens-mouse', Math.round(s.sensitivity.mouseSens * 100), 5, 200, 1, '')}
        </div>
      `
          : `
        <div class="section-bar">${lang === 'th' ? 'ความไวไจโรสโคป (Gyroscope Sensitivity)' : 'Gyroscope Sensitivity'}</div>

        <div class="setting-row">
          <div class="setting-row-title">${t(lang, 'gyroMode')}</div>
          <div class="setting-controls">
            ${(
              [
                ['off', t(lang, 'off')],
                ['ads', t(lang, 'adsOnly')],
                ['always', t(lang, 'alwaysOn')],
              ] as [GyroMode, string][]
            )
              .map(
                ([m, lbl]) => `
              <button class="val-choice ${gyro.mode === m ? 'active' : ''}" data-gyro-mode="${m}">
                <span class="val-diamond"></span>${lbl}
              </button>`,
              )
              .join('')}
          </div>
        </div>

        <div class="setting-row">
          <div>
            <div class="setting-row-title">${t(lang, 'enableGyroTest')}</div>
            <div class="setting-row-sub" id="gyro-live-readout">Checking sensor...</div>
          </div>
          <button class="btn-secondary" id="gyro-enable-btn">${this.gyro.isRunning() ? 'ACTIVE' : t(lang, 'enableGyroTest')}</button>
        </div>

        <div class="setting-row">
          <div class="setting-row-title">${t(lang, 'invertGyroX')}</div>
          <button class="val-choice ${gyro.invertX ? 'active' : ''}" data-gyro-toggle="invertX">
            <span class="val-diamond"></span>${gyro.invertX ? 'ON' : 'OFF'}
          </button>
        </div>

        <div class="setting-row">
          <div class="setting-row-title">${t(lang, 'invertGyroY')}</div>
          <button class="val-choice ${gyro.invertY ? 'active' : ''}" data-gyro-toggle="invertY">
            <span class="val-diamond"></span>${gyro.invertY ? 'ON' : 'OFF'}
          </button>
        </div>

        <div class="setting-row">
          <div class="setting-row-title">${t(lang, 'oneKeyScale')}</div>
          ${this.renderSlider('sens-gyro-overall', gyro.overallPercent, 5, 200, 1, '%', 45, t(lang, 'recommended'))}
        </div>

        <div class="setting-row">
          <div class="setting-row-title">${t(lang, 'firingUsesGyro')}</div>
          <button class="val-choice ${gyro.firingUsesGyroSens ? 'active' : ''}" data-gyro-toggle="firingUsesGyroSens">
            <span class="val-diamond"></span>${gyro.firingUsesGyroSens ? 'ON' : 'OFF'}
          </button>
        </div>

        <div class="setting-row">
          <div class="setting-row-title">${t(lang, 'firingGyroSens')}</div>
          ${this.renderSlider('sens-gyro-fire', gyro.firingPercent, 5, 200, 1, '%', 38, t(lang, 'recommended'))}
        </div>

        <div class="setting-row">
          <div class="setting-row-title">${t(lang, 'verticalSens')}</div>
          ${this.renderSlider('sens-gyro-y', gyro.verticalRatioPercent, 20, 160, 1, '%')}
        </div>
      `
      }
    `;
  }

  private renderCrosshairTab(s: AppSettings, lang: AppLanguage): string {
    const profile = s.crosshair;
    const code = encodeCrosshairCode(profile);

    const activeReticle: CrosshairReticleConfig =
      this.xhSubTab === 'ads' && !profile.usePrimaryForAds ? profile.ads : profile.primary;

    const renderLinesBlock = (prefix: 'innerLines' | 'outerLines', title: string, lines: CrosshairLinesConfig, maxLen: number, maxOff: number) => `
      <div class="section-bar">${title}</div>
      <div class="setting-row">
        <div class="setting-row-title">${lang === 'th' ? 'แสดงเส้น' : 'Show Lines'}</div>
        <button class="val-choice ${lines.show ? 'active' : ''}" data-xh-line-bool="${prefix}:show"><span class="val-diamond"></span>${lines.show ? 'ON' : 'OFF'}</button>
      </div>
      ${
        lines.show
          ? `
        <div class="setting-row"><div class="setting-row-title">${lang === 'th' ? 'ความโปร่งใส (Opacity)' : 'Opacity'}</div>${this.renderSlider(`xh-${prefix}-opacity`, Math.round(lines.opacity * 100), 0, 100, 5, '%')}</div>
        <div class="setting-row"><div class="setting-row-title">${lang === 'th' ? 'ความยาว (Length)' : 'Length'}</div>${this.renderSlider(`xh-${prefix}-length`, lines.length, 0, maxLen, 1, '')}</div>
        <div class="setting-row"><div class="setting-row-title">${lang === 'th' ? 'ความหนา (Thickness)' : 'Thickness'}</div>${this.renderSlider(`xh-${prefix}-thickness`, lines.thickness, 1, 10, 1, '')}</div>
        <div class="setting-row"><div class="setting-row-title">${lang === 'th' ? 'ระยะห่างจากกลาง (Offset)' : 'Offset'}</div>${this.renderSlider(`xh-${prefix}-offset`, lines.offset, 0, maxOff, 1, '')}</div>
        <div class="setting-row">
          <div class="setting-row-title">${lang === 'th' ? 'ขยายตามการเคลื่อนที่ / การยิง' : 'Movement & Firing Error'}</div>
          <div class="setting-controls">
            <button class="val-choice ${lines.movementError ? 'active' : ''}" data-xh-line-bool="${prefix}:movementError"><span class="val-diamond"></span>Move Err</button>
            <button class="val-choice ${lines.firingError ? 'active' : ''}" data-xh-line-bool="${prefix}:firingError"><span class="val-diamond"></span>Fire Err</button>
          </div>
        </div>
      `
          : ''
      }
    `;

    return `
      <div class="subtabs-bar">
        <div class="subtabs">
          <button class="subtab ${this.xhSubTab === 'primary' ? 'active' : ''}" data-xh-sub="primary">${t(lang, 'xhPrimary')}</button>
          <button class="subtab ${this.xhSubTab === 'ads' ? 'active' : ''}" data-xh-sub="ads">${t(lang, 'xhAds')}</button>
          <button class="subtab ${this.xhSubTab === 'sniper' ? 'active' : ''}" data-xh-sub="sniper">${t(lang, 'xhSniper')}</button>
        </div>
        <select class="val-select" id="xh-preset-sel" style="max-width:190px;">
          <option value="">${lang === 'th' ? 'เลือก Preset เป้าเล็ง...' : 'Crosshair Presets...'}</option>
          ${CROSSHAIR_PRESETS.map((p) => `<option value="${p.id}">${p.name}</option>`).join('')}
        </select>
      </div>

      <div class="xh-preview-box">
        <div class="xh-canvas-wrap">
          <canvas id="xh-preview-canvas" width="220" height="136"></canvas>
        </div>
        <div style="display:flex;flex-direction:column;gap:8px;">
          <div style="display:flex;gap:5px;flex-wrap:wrap;">
            ${(['wall', 'dark', 'bright', 'bot'] as const)
              .map(
                (bg) =>
                  `<button class="btn-ghost ${this.xhBackdrop === bg ? 'active' : ''}" style="${this.xhBackdrop === bg ? 'border-color:var(--val-cyan);color:#fff;' : ''}" data-xh-bg="${bg}">${bg.toUpperCase()}</button>`,
              )
              .join('')}
            <button class="btn-ghost" style="${this.xhSimMove ? 'border-color:var(--val-red);color:#fff;' : ''}" id="xh-sim-move">${lang === 'th' ? 'จำลองเดิน' : 'Sim Move'}</button>
            <button class="btn-ghost" style="${this.xhSimFire ? 'border-color:var(--val-red);color:#fff;' : ''}" id="xh-sim-fire">${lang === 'th' ? 'จำลองยิง' : 'Sim Fire'}</button>
          </div>
          <div class="xh-code-row">
            <input type="text" class="xh-code-input" id="xh-code-input" value="${code}" placeholder="${t(lang, 'xhCodePlaceholder')}" />
            <button class="btn-secondary" id="xh-import-btn">${t(lang, 'importCode')}</button>
            <button class="btn-secondary" id="xh-copy-btn">${t(lang, 'copyCode')}</button>
          </div>
        </div>
      </div>

      ${
        this.xhSubTab === 'sniper'
          ? `
        <div class="section-bar">${lang === 'th' ? 'กล้องสไนเปอร์ (Sniper Scope)' : 'Sniper Scope'}</div>
        <div class="setting-row">
          <div class="setting-row-title">${lang === 'th' ? 'จุดกลางกล้อง (Center Dot)' : 'Center Dot'}</div>
          <button class="val-choice ${profile.sniper.showCenterDot ? 'active' : ''}" id="xh-sniper-dot"><span class="val-diamond"></span>${profile.sniper.showCenterDot ? 'ON' : 'OFF'}</button>
        </div>
        <div class="setting-row">
          <div class="setting-row-title">${lang === 'th' ? 'สีจุดกลาง' : 'Dot Color'}</div>
          <div class="color-swatches">
            ${VALORANT_CROSSHAIR_COLORS.map(
              (c) => `<button class="swatch-btn ${profile.sniper.colorIndex === c.index ? 'active' : ''}" style="background:${c.hex}" data-xh-sniper-color="${c.index}" title="${c.name}"></button>`,
            ).join('')}
          </div>
        </div>
        <div class="setting-row">
          <div class="setting-row-title">${lang === 'th' ? 'ขนาดจุดกลาง' : 'Dot Size'}</div>
          ${this.renderSlider('xh-sniper-size', Math.round(profile.sniper.centerDotSize * 10), 5, 40, 1, '')}
        </div>
        <div class="setting-row">
          <div class="setting-row-title">${lang === 'th' ? 'ความโปร่งใสจุดกลาง' : 'Dot Opacity'}</div>
          ${this.renderSlider('xh-sniper-opa', Math.round(profile.sniper.centerDotOpacity * 100), 10, 100, 5, '%')}
        </div>
      `
          : `
        ${
          this.xhSubTab === 'ads'
            ? `
          <div class="setting-row">
            <div class="setting-row-title">${lang === 'th' ? 'ใช้เป้าหลัก (Primary) ร่วมกับ ADS' : 'Use Primary Crosshair for ADS'}</div>
            <button class="val-choice ${profile.usePrimaryForAds ? 'active' : ''}" id="xh-use-primary-ads">
              <span class="val-diamond"></span>${profile.usePrimaryForAds ? 'ON' : 'OFF'}
            </button>
          </div>
        `
            : ''
        }

        <div class="section-bar">${lang === 'th' ? 'สี ขอบ และจุดกลาง' : 'Color, Outlines & Center Dot'}</div>
        <div class="setting-row">
          <div class="setting-row-title">${lang === 'th' ? 'สีเป้าเล็ง (VALORANT Colors)' : 'Crosshair Color'}</div>
          <div class="setting-controls">
            <div class="color-swatches">
              ${VALORANT_CROSSHAIR_COLORS.map(
                (c) => `<button class="swatch-btn ${activeReticle.colorIndex === c.index ? 'active' : ''}" style="background:${c.hex}" data-xh-color="${c.index}" title="${c.name}"></button>`,
              ).join('')}
            </div>
            <input type="color" id="xh-custom-hex" value="${activeReticle.customHex}" title="Custom Hex" />
          </div>
        </div>

        <div class="setting-row">
          <div class="setting-row-title">${lang === 'th' ? 'เส้นขอบดำ (Outlines)' : 'Outlines'}</div>
          <div class="setting-controls">
            <button class="val-choice ${activeReticle.outlines ? 'active' : ''}" data-xh-bool="outlines"><span class="val-diamond"></span>${activeReticle.outlines ? 'ON' : 'OFF'}</button>
            ${activeReticle.outlines ? this.renderSlider('xh-outline-thick', activeReticle.outlineThickness, 1, 6, 1, 'px') : ''}
          </div>
        </div>

        <div class="setting-row">
          <div class="setting-row-title">${lang === 'th' ? 'จุดกลาง (Center Dot)' : 'Center Dot'}</div>
          <div class="setting-controls">
            <button class="val-choice ${activeReticle.centerDot ? 'active' : ''}" data-xh-bool="centerDot"><span class="val-diamond"></span>${activeReticle.centerDot ? 'ON' : 'OFF'}</button>
            ${activeReticle.centerDot ? this.renderSlider('xh-dot-size', activeReticle.centerDotSize, 1, 6, 1, 'px') : ''}
          </div>
        </div>

        ${renderLinesBlock('innerLines', lang === 'th' ? 'เส้นด้านใน (Inner Lines)' : 'Inner Lines', activeReticle.innerLines, 20, 20)}
        ${renderLinesBlock('outerLines', lang === 'th' ? 'เส้นด้านนอก (Outer Lines)' : 'Outer Lines', activeReticle.outerLines, 10, 40)}
      `
      }
    `;
  }

  private renderPacksTab(s: AppSettings, lang: AppLanguage): string {
    const summary = this.packStore.getSummary();
    const busy = this.packStore.isDownloading();
    const prog = this.activeDownload;
    const usedMb = (summary.totalBytes / (1024 * 1024)).toFixed(1);
    const mirror = this.packStore.getCustomMirror();
    const starterAndBotsReady = summary.packInstalled['starter-weapons'] && summary.packInstalled['bot-agents'];

    return `
      <div class="section-bar">${lang === 'th' ? 'แพ็กโมเดล 3D และ Texture (openVaim Loader)' : '3D Model & Texture Packs (openVaim Loader)'}</div>

      <div class="setting-row">
        <div>
          <div class="setting-row-title">${lang === 'th' ? 'ใช้งานโมเดล 3D จากแพ็กที่ดาวน์โหลด' : 'Use Downloaded 3D Asset Pack'}</div>
          <div class="setting-row-sub">
            ${
              lang === 'th'
                ? `ติดตั้งแล้ว: ปืน ${summary.installedWeapons.length}/11 กระบอก | มือ Agent ${summary.installedAgentArms.length}/6 ตัว | บอท ${summary.installedAgents.length}/11 ตัว (${usedMb} MB ในเครื่อง)`
                : `Installed: ${summary.installedWeapons.length}/11 weapons | ${summary.installedAgentArms.length}/6 hands | ${summary.installedAgents.length}/11 bots (${usedMb} MB offline)`
            }
          </div>
        </div>
        <button class="val-choice ${s.basic.useAssetPack ? 'active' : ''}" id="pack-toggle-use">
          <span class="val-diamond"></span>${s.basic.useAssetPack ? 'ON' : 'OFF'}
        </button>
      </div>

      <div class="setting-row">
        <div>
          <div class="setting-row-title">${lang === 'th' ? 'ตัวละครบอท 3D (Bot Agent Skin)' : '3D Bot Agent Skin'}</div>
          <div class="setting-row-sub">${lang === 'th' ? 'เลือกตัวละครที่ต้องการให้บอทใช้ (ต้องดาวน์โหลดแพ็กบอทก่อน)' : 'Select agent model for bots (requires Bot Agents Pack)'}</div>
        </div>
        <select class="val-select" id="pack-bot-skin" style="max-width:190px;">
          <option value="random" ${s.basic.botAgentSkin === 'random' ? 'selected' : ''}>${lang === 'th' ? 'สุ่มทุกตัว (Random)' : 'Random Agents'}</option>
          ${Object.values(OPENVAIM_AGENTS)
            .map(
              (ag) =>
                `<option value="${ag.id}" ${s.basic.botAgentSkin === ag.id ? 'selected' : ''}>${ag.name}${
                  summary.installedAgents.includes(ag.id) ? ' (OK)' : ''
                }</option>`,
            )
            .join('')}
        </select>
      </div>

      <div class="setting-row" style="flex-wrap:wrap;gap:8px;">
        <div>
          <div class="setting-row-title">${lang === 'th' ? 'ดาวน์โหลดด่วนในคลิกเดียว (แนะนำ)' : '1-Tap Quick Download (Recommended)'}</div>
          <div class="setting-row-sub">${lang === 'th' ? 'โหลดแพ็กปืนหลัก 5 กระบอก + มือ Jett 1P + โมเดลบอท 11 ตัว (~15.0 MB) เก็บไว้เล่นออฟไลน์ได้ทันที' : 'Downloads Starter Weapons + Jett 1P Hands + 11 Bot Agents (~15.0 MB) cached offline'}</div>
        </div>
        <div style="display:flex;gap:6px;flex-wrap:wrap;">
          <button class="btn-primary btn-ico" id="pack-dl-recommended" style="padding:7px 14px;font-size:12px;" ${busy ? 'disabled' : ''}>
            ${
              busy
                ? lang === 'th'
                  ? 'กำลังดาวน์โหลด...'
                  : 'Downloading...'
                : starterAndBotsReady
                  ? `${ICONS.check}<span>${lang === 'th' ? 'ติดตั้งชุดแนะนำครบแล้ว' : 'Recommended Ready'}</span>`
                  : `${ICONS.packDownload}<span>${lang === 'th' ? 'ดาวน์โหลดชุดแนะนำ (~15.0 MB)' : 'Download Recommended (~15.0 MB)'}</span>`
            }
          </button>
          <button class="btn-secondary btn-ico" id="pack-import-local-btn" ${busy ? 'disabled' : ''}>
            ${ICONS.folder}<span>${lang === 'th' ? 'นำเข้าไฟล์จากเครื่อง' : 'Import Local Files'}</span>
          </button>
          <input type="file" id="pack-local-file-input" multiple accept=".goodaimpack,.bin,.json,.png,.jpg,.jpeg" class="hidden" />
        </div>
      </div>

      ${
        prog
          ? `
        <div class="pack-progress-card">
          <div class="pack-progress-head">
            <span>${lang === 'th' ? 'กำลังดาวน์โหลด' : 'Downloading'}: <b>${prog.currentFile}</b> (${prog.fileIndex}/${prog.totalFiles})</span>
            <span style="color:var(--val-cyan);font-weight:800;">${prog.percent}%</span>
          </div>
          <div class="pack-progress-track">
            <div class="pack-progress-fill" style="width:${prog.percent}%"></div>
          </div>
        </div>
      `
          : ''
      }

      <div class="section-bar">${lang === 'th' ? 'เลือกดาวน์โหลดแยกตามแพ็ก (เก็บถาวรในเครื่อง)' : 'Available Model Packs (Cached Offline)'}</div>

      <div class="pack-list">
        ${ASSET_PACKS.map((pk) => {
          const installed = summary.packInstalled[pk.id];
          const mb = (pk.totalBytes / (1024 * 1024)).toFixed(1);
          const isThisBusy = busy === pk.id;
          return `
            <div class="pack-card ${installed ? 'installed' : ''}">
              <div style="flex:1;min-width:180px;">
                <div class="pack-card-title">
                  <span>${lang === 'th' ? pk.nameTh : pk.name}</span>
                  <span class="pack-badge ${installed ? 'ok' : ''}">${
                    installed
                      ? lang === 'th'
                        ? 'ติดตั้งแล้ว'
                        : 'Installed'
                      : `${mb} MB`
                  }</span>
                </div>
                <div class="setting-row-sub">${lang === 'th' ? pk.descriptionTh : pk.description}</div>
              </div>
              <div style="display:flex;gap:6px;align-items:center;">
                <button class="${installed ? 'btn-secondary' : 'btn-primary'} btn-ico" data-pack-dl="${pk.id}" style="padding:6px 12px;font-size:11.5px;" ${busy ? 'disabled' : ''}>
                  ${
                    isThisBusy
                      ? `${prog?.percent ?? 0}%`
                      : installed
                        ? lang === 'th'
                          ? 'ตรวจซ้ำ/อัปเดต'
                          : 'Re-verify'
                        : `${ICONS.packDownload}<span>${lang === 'th' ? `ดาวน์โหลด (${mb} MB)` : `Download (${mb} MB)`}</span>`
                  }
                </button>
                ${
                  installed
                    ? `<button class="btn-ghost" data-pack-del="${pk.id}" ${busy ? 'disabled' : ''}>${lang === 'th' ? 'ลบ' : 'Remove'}</button>`
                    : ''
                }
              </div>
            </div>
          `;
        }).join('')}
      </div>

      <div class="section-bar">${lang === 'th' ? 'แหล่งดาวน์โหลด & จัดการแคช' : 'Source Mirror & Storage'}</div>
      <div class="setting-row" style="flex-wrap:wrap;gap:8px;">
        <div style="flex:1;min-width:200px;">
          <div class="setting-row-title">${lang === 'th' ? 'Custom Mirror URL (ไม่บังคับ)' : 'Custom Mirror URL (Optional)'}</div>
          <div class="setting-row-sub">${lang === 'th' ? 'ค่าเริ่มต้นโหลดตรงจาก GitHub openVaim (unkwsr/open-aim) + jsDelivr อัตโนมัติ' : 'Defaults to public openVaim GitHub + jsDelivr CDN fallback'}</div>
        </div>
        <div style="display:flex;gap:6px;align-items:center;flex:1;min-width:220px;">
          <input type="text" class="xh-code-input" id="pack-mirror-input" value="${mirror}" placeholder="https://raw.githubusercontent.com/unkwsr/open-aim/main/" />
          <button class="btn-secondary" id="pack-mirror-save">${lang === 'th' ? 'บันทึก' : 'Save'}</button>
          <button class="btn-ghost" id="pack-clear-all" ${summary.totalBytes === 0 || busy ? 'disabled' : ''}>${lang === 'th' ? 'ล้างแคช' : 'Clear Cache'}</button>
        </div>
      </div>
    `;
  }

  private drawCrosshairPreview(): void {
    const canvas = this.root.querySelector<HTMLCanvasElement>('#xh-preview-canvas');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = 220;
    const h = 136;
    canvas.width = w * dpr;
    canvas.height = h * dpr;

    // Draw crosshair onto an offscreen canvas, then composite over backdrop
    const off = document.createElement('canvas');
    off.width = w * dpr;
    off.height = h * dpr;
    Object.defineProperty(off, 'clientWidth', { value: w });
    Object.defineProperty(off, 'clientHeight', { value: h });

    renderCrosshair(off, {
      profile: this.store.get().crosshair,
      mode: this.xhSubTab,
      movementErrorDeg: this.xhSimMove ? 2.4 : 0,
      firingErrorDeg: this.xhSimFire ? 2.2 : 0,
      scale: 1.25,
    });

    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (this.xhBackdrop === 'dark') {
      ctx.fillStyle = '#0c121a';
      ctx.fillRect(0, 0, w, h);
    } else if (this.xhBackdrop === 'bright') {
      ctx.fillStyle = '#d9e3f0';
      ctx.fillRect(0, 0, w, h);
    } else if (this.xhBackdrop === 'wall') {
      const g = ctx.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0, '#c68a5c');
      g.addColorStop(1, '#7c5338');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
    } else {
      ctx.fillStyle = '#1d293a';
      ctx.fillRect(0, 0, w, h);
      // Simple bot head target silhouette centered
      ctx.fillStyle = '#2d3b4d';
      ctx.fillRect(w * 0.5 - 22, h * 0.5 + 14, 44, 52);
      ctx.fillStyle = '#dce6f2';
      ctx.strokeStyle = this.store.get().basic.enemyHighlightColor;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(w * 0.5, h * 0.5, 13, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    ctx.drawImage(off, 0, 0, w, h);
    ctx.restore();
  }

  private bindEvents(): void {
    const lang = this.store.get().basic.language;

    const backBtn = this.root.querySelector<HTMLButtonElement>('#set-back-btn');
    if (backBtn) {
      backBtn.onclick = () => {
        if (performance.now() - this.openedAt < 350) return;
        this.close();
      };
    }

    const resetBtn = this.root.querySelector<HTMLButtonElement>('#set-reset-btn');
    if (resetBtn) {
      resetBtn.onclick = () => {
        if (performance.now() - this.openedAt < 350) return;
        if (window.confirm(lang === 'th' ? 'คืนค่าการตั้งค่าทั้งหมดเป็นค่าเริ่มต้น?' : 'Reset all settings to default?')) {
          this.store.resetAll();
          this.render();
          this.callbacks.onToast(lang === 'th' ? 'คืนค่าเริ่มต้นแล้ว' : 'Settings reset');
        }
      };
    }

    this.root.querySelectorAll<HTMLButtonElement>('[data-set-tab]').forEach((btn) => {
      btn.onclick = () => {
        this.activeTab = btn.dataset.setTab as SettingsTabId;
        this.render();
      };
    });

    // Step buttons (- / +) for every slider
    this.root.querySelectorAll<HTMLButtonElement>('[data-step-target]').forEach((btn) => {
      btn.onclick = () => {
        const targetId = btn.dataset.stepTarget!;
        const delta = Number(btn.dataset.stepDelta);
        const input = this.root.querySelector<HTMLInputElement>(`#${targetId}`);
        if (!input) return;
        const next = Math.max(Number(input.min), Math.min(Number(input.max), Number(input.value) + delta));
        input.value = String(next);
        input.dispatchEvent(new Event('input', { bubbles: true }));
      };
    });

    // Basic tab bindings
    this.root.querySelectorAll<HTMLButtonElement>('[data-basic-lang]').forEach((b) => {
      b.onclick = () => {
        this.store.update((s) => {
          s.basic.language = b.dataset.basicLang as AppLanguage;
        });
        this.render();
      };
    });
    this.root.querySelectorAll<HTMLButtonElement>('[data-hl]').forEach((b) => {
      b.onclick = () => {
        this.store.update((s) => {
          s.basic.enemyHighlightColor = b.dataset.hl as '#ff1b00' | '#ff00e7' | '#ffec03';
        });
        this.render();
      };
    });
    this.root.querySelectorAll<HTMLButtonElement>('[data-hand]').forEach((b) => {
      b.onclick = () => {
        this.store.update((s) => {
          s.basic.weaponHand = b.dataset.hand as 'right' | 'left';
        });
        this.render();
      };
    });
    this.bindSlider('basic-fov', '°', (v) =>
      this.store.update((s) => {
        s.basic.fov = v;
      }),
    );
    this.bindSlider('basic-vm-x', '', (v) =>
      this.store.update((s) => {
        s.basic.viewmodelOffsetX = v;
      }),
    );
    this.bindSlider('basic-vm-z', '', (v) =>
      this.store.update((s) => {
        s.basic.viewmodelOffsetZ = v;
      }),
    );
    this.bindSlider('basic-vm-y', '', (v) =>
      this.store.update((s) => {
        s.basic.viewmodelOffsetY = v;
      }),
    );
    const vmResetBtn = this.root.querySelector<HTMLButtonElement>('#basic-vm-reset');
    if (vmResetBtn) {
      vmResetBtn.onclick = () => {
        this.store.update((s) => {
          s.basic.fov = 103;
          s.basic.viewmodelOffsetX = 0;
          s.basic.viewmodelOffsetY = 0;
          s.basic.viewmodelOffsetZ = 0;
        });
        this.render();
        this.callbacks.onToast(
          lang === 'th' ? 'คืนค่า FOV 103° และตำแหน่งปืนมาตรฐานแล้ว' : 'Reset FOV to 103° & default weapon position',
        );
      };
    }
    this.root.querySelectorAll<HTMLButtonElement>('[data-errgraph]').forEach((b) => {
      b.onclick = () => {
        this.store.update((s) => {
          s.basic.errorGraphMode = b.dataset.errgraph as ErrorGraphMode;
        });
        this.render();
      };
    });
    this.root.querySelectorAll<HTMLButtonElement>('[data-basic-toggle]').forEach((b) => {
      b.onclick = () => {
        const key = b.dataset.basicToggle as
          | 'preAimXray'
          | 'bulletTracers'
          | 'rotatingMinimap'
          | 'autoRestartOnDeath'
          | 'infiniteAmmo'
          | 'recoilEnabled'
          | 'playerInvincible';
        this.store.update((s) => {
          s.basic[key] = !s.basic[key];
        });
        this.render();
      };
    });

    // HUD tab bindings
    this.root.querySelectorAll<HTMLElement>('[data-hud-preset]').forEach((card) => {
      card.onclick = (e) => {
        if ((e.target as HTMLElement).id === 'open-hud-editor-btn') return;
        const pid = card.dataset.hudPreset as HudLayoutPresetId;
        this.store.update((s) => {
          const prev = s.hudLayout;
          s.hudLayout = {
            ...cloneHudLayout(pid),
            joystickMode: prev.joystickMode,
            leftFireMode: prev.leftFireMode,
            topLeftFireZone: prev.topLeftFireZone,
          };
        });
        this.render();
      };
    });
    const openEditorBtn = this.root.querySelector<HTMLButtonElement>('#open-hud-editor-btn');
    if (openEditorBtn) {
      openEditorBtn.onclick = () => {
        this.close();
        this.callbacks.onOpenHudEditor();
      };
    }
    this.root.querySelectorAll<HTMLButtonElement>('[data-joy-mode]').forEach((b) => {
      b.onclick = () => {
        this.store.update((s) => {
          s.hudLayout.joystickMode = b.dataset.joyMode as JoystickMode;
        });
        this.render();
      };
    });
    this.root.querySelectorAll<HTMLButtonElement>('[data-lfire-mode]').forEach((b) => {
      b.onclick = () => {
        this.store.update((s) => {
          s.hudLayout.leftFireMode = b.dataset.lfireMode as LeftFireMode;
        });
        this.render();
      };
    });
    const tlFire = this.root.querySelector<HTMLButtonElement>('#toggle-tl-fire');
    if (tlFire) {
      tlFire.onclick = () => {
        this.store.update((s) => {
          s.hudLayout.topLeftFireZone = !s.hudLayout.topLeftFireZone;
        });
        this.render();
      };
    }

    // Audio/Video bindings
    this.root.querySelectorAll<HTMLButtonElement>('[data-av-qual]').forEach((b) => {
      b.onclick = () => {
        this.store.update((s) => {
          s.audioVideo.quality = b.dataset.avQual as GraphicsQuality;
        });
        this.render();
      };
    });
    this.root.querySelectorAll<HTMLButtonElement>('[data-av-fps]').forEach((b) => {
      b.onclick = () => {
        this.store.update((s) => {
          s.audioVideo.fpsLimit = Number(b.dataset.avFps) as FpsLimitOption;
        });
        this.render();
      };
    });
    const autoDetect = this.root.querySelector<HTMLButtonElement>('#av-auto-detect');
    if (autoDetect) {
      autoDetect.onclick = () => {
        const hw = detectHardwareProfile(this.callbacks.getWebGLContext?.() ?? null);
        this.store.update((s) => {
          s.audioVideo.quality = hw.recommendedQuality;
          s.audioVideo.resolutionScale = hw.recommendedResolutionScale;
          s.audioVideo.fpsLimit = hw.recommendedFpsLimit;
        });
        this.render();
        const fpsTxt = hw.recommendedFpsLimit === 0 ? 'MAX' : `${hw.recommendedFpsLimit}`;
        this.callbacks.onToast(
          lang === 'th'
            ? `${hw.tierLabel}: ${hw.recommendedQuality.toUpperCase()} • ${Math.round(hw.recommendedResolutionScale * 100)}% • ${fpsTxt} FPS`
            : `${hw.tierLabel}: ${hw.recommendedQuality.toUpperCase()} • ${Math.round(hw.recommendedResolutionScale * 100)}% • ${fpsTxt} FPS`,
        );
      };
    }
    const showFpsBtn = this.root.querySelector<HTMLButtonElement>('#av-toggle-showfps');
    if (showFpsBtn) {
      showFpsBtn.onclick = () => {
        this.store.update((s) => {
          s.basic.showFps = !s.basic.showFps;
        });
        this.render();
      };
    }
    const sustainedBtn = this.root.querySelector<HTMLButtonElement>('#av-toggle-sustained');
    if (sustainedBtn) {
      sustainedBtn.onclick = () => {
        this.store.update((s) => {
          s.audioVideo.sustainedPerformance = !s.audioVideo.sustainedPerformance;
        });
        this.render();
      };
    }
    this.root.querySelectorAll<HTMLButtonElement>('[data-av-haptics]').forEach((b) => {
      b.onclick = () => {
        const mode = b.dataset.avHaptics as HapticsMode;
        this.store.update((s) => {
          s.audioVideo.haptics = mode;
        });
        this.render();
        if (mode !== 'off') this.callbacks.onTestHaptic?.();
      };
    });
    const testHaptic = this.root.querySelector<HTMLButtonElement>('#av-test-haptic');
    if (testHaptic) {
      testHaptic.onclick = () => this.callbacks.onTestHaptic?.();
    }
    this.root.querySelectorAll<HTMLButtonElement>('[data-av-hitsnd]').forEach((b) => {
      b.onclick = () => {
        this.store.update((s) => {
          s.audioVideo.hitSound = b.dataset.avHitsnd as HitSoundType;
        });
        this.render();
      };
    });
    this.bindSlider('av-res', '%', (v) => {
      this.store.update((s) => (s.audioVideo.resolutionScale = v / 100));
      requestAnimationFrame(() => {
        const info = this.callbacks.getRenderInfo?.();
        const el = this.root.querySelector<HTMLElement>('#av-live-res-readout b');
        if (info && el) el.textContent = `${info.widthPx}×${info.heightPx}px`;
      });
    });
    this.bindSlider('av-master', '%', (v) => this.store.update((s) => (s.audioVideo.masterVolume = v / 100)));
    this.bindSlider('av-sfx', '%', (v) => this.store.update((s) => (s.audioVideo.sfxVolume = v / 100)));
    this.bindSlider('av-hit', '%', (v) => this.store.update((s) => (s.audioVideo.hitVolume = v / 100)));

    // Agents bindings
    this.root.querySelectorAll<HTMLButtonElement>('[data-agent]').forEach((b) => {
      b.onclick = () => {
        const agId = b.dataset.agent as PlayableAgentId;
        this.store.update((s) => {
          s.basic.selectedAgent = agId;
        });
        this.render();
        if (this.store.get().basic.useAssetPack && !this.packStore.hasAgentArms(agId)) {
          this.callbacks.onToast(
            lang === 'th'
              ? `เลือก ${OPENVAIM_PLAYER_ARMS[agId].name} แล้ว — กด "โหลดมือ 3D" เพื่อแสดงมือจริง`
              : `Selected ${OPENVAIM_PLAYER_ARMS[agId].name} — tap "3D Hands" to load custom hands`,
          );
        }
      };
    });
    this.root.querySelectorAll<HTMLButtonElement>('[data-dl-agent-arms]').forEach((b) => {
      b.onclick = async () => {
        const agId = b.dataset.dlAgentArms as PlayableAgentId;
        try {
          await this.packStore.downloadAgentArms(agId, (p) => {
            this.activeDownload = p;
            this.render();
          });
          this.activeDownload = null;
          this.store.update((s) => {
            s.basic.selectedAgent = agId;
            s.basic.useAssetPack = true;
          });
          this.render();
          this.callbacks.onToast(
            lang === 'th'
              ? `ติดตั้งมือ 3D ของ ${OPENVAIM_PLAYER_ARMS[agId].name} สำเร็จ!`
              : `${OPENVAIM_PLAYER_ARMS[agId].name} 1P 3D Hands installed!`,
          );
        } catch (err) {
          this.activeDownload = null;
          this.render();
          this.callbacks.onToast(
            `${lang === 'th' ? 'ดาวน์โหลดไม่สำเร็จ' : 'Download failed'}: ${err instanceof Error ? err.message : 'Error'}`,
          );
        }
      };
    });

    // Sensitivity bindings
    this.root.querySelectorAll<HTMLButtonElement>('[data-sens-sub]').forEach((b) => {
      b.onclick = () => {
        this.sensSubTab = b.dataset.sensSub as 'touch' | 'gyro';
        this.render();
      };
    });
    const proSel = this.root.querySelector<HTMLSelectElement>('#pro-sens-preset');
    if (proSel) {
      proSel.onchange = () => {
        const preset = PRO_SENSITIVITY_PRESETS.find((p) => p.id === proSel.value);
        if (!preset) return;
        this.store.update((s) => {
          Object.assign(s.sensitivity.touch, preset.touch);
          Object.assign(s.sensitivity.gyro, preset.gyro);
        });
        this.render();
        this.callbacks.onToast(`${preset.name}`);
      };
    }
    this.root.querySelectorAll<HTMLButtonElement>('[data-touch-preset]').forEach((b) => {
      b.onclick = () => {
        const pid = b.dataset.touchPreset as TouchPresetId;
        this.store.update((s) => {
          if (pid === 'custom') s.sensitivity.touch.preset = 'custom';
          else Object.assign(s.sensitivity.touch, TOUCH_PRESETS[pid]);
        });
        this.render();
      };
    });
    this.root.querySelectorAll<HTMLButtonElement>('[data-rot-mode]').forEach((b) => {
      b.onclick = () => {
        this.store.update((s) => {
          s.sensitivity.touch.rotationMode = b.dataset.rotMode as RotationMode;
          s.sensitivity.touch.preset = 'custom';
        });
        this.render();
      };
    });
    this.root.querySelectorAll<HTMLButtonElement>('[data-touch-toggle]').forEach((b) => {
      b.onclick = () => {
        const k = b.dataset.touchToggle as 'turnAssist' | 'firingUsesCameraSens';
        this.store.update((s) => {
          s.sensitivity.touch[k] = !s.sensitivity.touch[k];
          s.sensitivity.touch.preset = 'custom';
        });
        this.render();
      };
    });
    this.bindSlider('sens-accel', '%', (v) =>
      this.store.update((s) => {
        s.sensitivity.touch.accelerationStrength = v;
        s.sensitivity.touch.preset = 'custom';
      }),
    );
    this.bindSlider('sens-touch-overall', '%', (v) =>
      this.store.update((s) => {
        s.sensitivity.touch.overallPercent = v;
        s.sensitivity.touch.preset = 'custom';
      }),
    );
    this.bindSlider('sens-touch-fire', '%', (v) =>
      this.store.update((s) => {
        s.sensitivity.touch.firingPercent = v;
      }),
    );
    this.bindSlider('sens-touch-y', '%', (v) =>
      this.store.update((s) => {
        s.sensitivity.touch.verticalRatioPercent = v;
      }),
    );
    this.bindSlider('sens-touch-ads', '%', (v) =>
      this.store.update((s) => {
        s.sensitivity.touch.adsMultiplier = v / 100;
      }),
    );
    this.bindSlider('sens-mouse', '', (v) =>
      this.store.update((s) => {
        s.sensitivity.mouseSens = v / 100;
      }),
    );

    // Gyro bindings
    this.root.querySelectorAll<HTMLButtonElement>('[data-gyro-mode]').forEach((b) => {
      b.onclick = async () => {
        const m = b.dataset.gyroMode as GyroMode;
        this.store.update((s) => {
          s.sensitivity.gyro.mode = m;
        });
        if (m !== 'off') await this.gyro.enable();
        else this.gyro.disable();
        this.render();
      };
    });
    const gyroEnable = this.root.querySelector<HTMLButtonElement>('#gyro-enable-btn');
    if (gyroEnable) {
      gyroEnable.onclick = async () => {
        const ok = await this.gyro.enable();
        this.callbacks.onToast(
          ok
            ? lang === 'th'
              ? 'เปิดใช้งานเซนเซอร์ Gyroscope แล้ว'
              : 'Gyroscope enabled'
            : lang === 'th'
              ? 'อุปกรณ์นี้ไม่รองรับหรือยังไม่อนุญาต Gyroscope'
              : 'Gyroscope unavailable/denied',
        );
        this.render();
      };
    }
    this.root.querySelectorAll<HTMLButtonElement>('[data-gyro-toggle]').forEach((b) => {
      b.onclick = () => {
        const k = b.dataset.gyroToggle as 'invertX' | 'invertY' | 'firingUsesGyroSens';
        this.store.update((s) => {
          s.sensitivity.gyro[k] = !s.sensitivity.gyro[k];
        });
        this.render();
      };
    });
    this.bindSlider('sens-gyro-overall', '%', (v) =>
      this.store.update((s) => (s.sensitivity.gyro.overallPercent = v)),
    );
    this.bindSlider('sens-gyro-fire', '%', (v) =>
      this.store.update((s) => (s.sensitivity.gyro.firingPercent = v)),
    );
    this.bindSlider('sens-gyro-y', '%', (v) =>
      this.store.update((s) => (s.sensitivity.gyro.verticalRatioPercent = v)),
    );

    // Crosshair bindings
    this.root.querySelectorAll<HTMLButtonElement>('[data-xh-sub]').forEach((b) => {
      b.onclick = () => {
        this.xhSubTab = b.dataset.xhSub as 'primary' | 'ads' | 'sniper';
        this.render();
      };
    });
    this.root.querySelectorAll<HTMLButtonElement>('[data-xh-bg]').forEach((b) => {
      b.onclick = () => {
        this.xhBackdrop = b.dataset.xhBg as 'dark' | 'bright' | 'wall' | 'bot';
        this.render();
      };
    });
    const simMove = this.root.querySelector<HTMLButtonElement>('#xh-sim-move');
    if (simMove) {
      simMove.onclick = () => {
        this.xhSimMove = !this.xhSimMove;
        this.render();
      };
    }
    const simFire = this.root.querySelector<HTMLButtonElement>('#xh-sim-fire');
    if (simFire) {
      simFire.onclick = () => {
        this.xhSimFire = !this.xhSimFire;
        this.render();
      };
    }
    const xhPresetSel = this.root.querySelector<HTMLSelectElement>('#xh-preset-sel');
    if (xhPresetSel) {
      xhPresetSel.onchange = () => {
        const p = CROSSHAIR_PRESETS.find((x) => x.id === xhPresetSel.value);
        if (!p) return;
        const decoded = decodeCrosshairCode(p.code);
        if (!decoded) return;
        this.store.update((s) => {
          s.crosshair = decoded;
        });
        this.render();
        this.callbacks.onToast(`${p.name}`);
      };
    }
    const xhImportBtn = this.root.querySelector<HTMLButtonElement>('#xh-import-btn');
    if (xhImportBtn) {
      xhImportBtn.onclick = () => {
        const inp = this.root.querySelector<HTMLInputElement>('#xh-code-input');
        if (!inp) return;
        const decoded = decodeCrosshairCode(inp.value);
        if (!decoded) {
          this.callbacks.onToast(lang === 'th' ? 'โค้ดเป้าเล็ง VALORANT ไม่ถูกต้อง' : 'Invalid VALORANT crosshair code');
          return;
        }
        this.store.update((s) => {
          s.crosshair = decoded;
        });
        this.render();
        this.callbacks.onToast(lang === 'th' ? 'นำเข้าเป้าเล็งสำเร็จ!' : 'Crosshair imported!');
      };
    }
    const xhCopyBtn = this.root.querySelector<HTMLButtonElement>('#xh-copy-btn');
    if (xhCopyBtn) {
      xhCopyBtn.onclick = async () => {
        const code = encodeCrosshairCode(this.store.get().crosshair);
        try {
          await navigator.clipboard.writeText(code);
          this.callbacks.onToast(lang === 'th' ? 'คัดลอกโค้ดเป้าเล็งแล้ว' : 'Crosshair code copied');
        } catch {
          window.prompt('VALORANT Crosshair Code:', code);
        }
      };
    }

    const mutateReticle = (fn: (r: CrosshairReticleConfig) => void) => {
      this.store.update((s) => {
        const target =
          this.xhSubTab === 'ads' && !s.crosshair.usePrimaryForAds
            ? s.crosshair.ads
            : s.crosshair.primary;
        fn(target);
      });
      this.drawCrosshairPreview();
      const inp = this.root.querySelector<HTMLInputElement>('#xh-code-input');
      if (inp) inp.value = encodeCrosshairCode(this.store.get().crosshair);
    };

    const usePrimAds = this.root.querySelector<HTMLButtonElement>('#xh-use-primary-ads');
    if (usePrimAds) {
      usePrimAds.onclick = () => {
        this.store.update((s) => {
          s.crosshair.usePrimaryForAds = !s.crosshair.usePrimaryForAds;
        });
        this.render();
      };
    }

    this.root.querySelectorAll<HTMLButtonElement>('[data-xh-color]').forEach((b) => {
      b.onclick = () => {
        mutateReticle((r) => (r.colorIndex = Number(b.dataset.xhColor)));
        this.render();
      };
    });
    const customHex = this.root.querySelector<HTMLInputElement>('#xh-custom-hex');
    if (customHex) {
      customHex.oninput = () => {
        mutateReticle((r) => {
          r.colorIndex = 8;
          r.customHex = customHex.value;
        });
      };
    }
    this.root.querySelectorAll<HTMLButtonElement>('[data-xh-bool]').forEach((b) => {
      b.onclick = () => {
        const k = b.dataset.xhBool as 'outlines' | 'centerDot';
        mutateReticle((r) => (r[k] = !r[k]));
        this.render();
      };
    });
    this.bindSlider('xh-outline-thick', 'px', (v) => mutateReticle((r) => (r.outlineThickness = v)));
    this.bindSlider('xh-dot-size', 'px', (v) => mutateReticle((r) => (r.centerDotSize = v)));

    this.root.querySelectorAll<HTMLButtonElement>('[data-xh-line-bool]').forEach((b) => {
      b.onclick = () => {
        const [group, field] = b.dataset.xhLineBool!.split(':') as [
          'innerLines' | 'outerLines',
          'show' | 'movementError' | 'firingError',
        ];
        mutateReticle((r) => {
          r[group][field] = !r[group][field];
        });
        this.render();
      };
    });

    for (const prefix of ['innerLines', 'outerLines'] as const) {
      this.bindSlider(`xh-${prefix}-opacity`, '%', (v) =>
        mutateReticle((r) => (r[prefix].opacity = v / 100)),
      );
      this.bindSlider(`xh-${prefix}-length`, '', (v) =>
        mutateReticle((r) => (r[prefix].length = v)),
      );
      this.bindSlider(`xh-${prefix}-thickness`, '', (v) =>
        mutateReticle((r) => (r[prefix].thickness = v)),
      );
      this.bindSlider(`xh-${prefix}-offset`, '', (v) =>
        mutateReticle((r) => (r[prefix].offset = v)),
      );
    }

    // Sniper crosshair bindings
    const snDot = this.root.querySelector<HTMLButtonElement>('#xh-sniper-dot');
    if (snDot) {
      snDot.onclick = () => {
        this.store.update((s) => (s.crosshair.sniper.showCenterDot = !s.crosshair.sniper.showCenterDot));
        this.render();
      };
    }
    this.root.querySelectorAll<HTMLButtonElement>('[data-xh-sniper-color]').forEach((b) => {
      b.onclick = () => {
        this.store.update((s) => (s.crosshair.sniper.colorIndex = Number(b.dataset.xhSniperColor)));
        this.render();
      };
    });
    this.bindSlider('xh-sniper-size', '', (v) => {
      this.store.update((s) => (s.crosshair.sniper.centerDotSize = v / 10));
      this.drawCrosshairPreview();
    });
    this.bindSlider('xh-sniper-opa', '%', (v) => {
      this.store.update((s) => (s.crosshair.sniper.centerDotOpacity = v / 100));
      this.drawCrosshairPreview();
    });

    // 3D Model Packs tab bindings
    const packToggle = this.root.querySelector<HTMLButtonElement>('#pack-toggle-use');
    if (packToggle) {
      packToggle.onclick = () => {
        this.store.update((s) => (s.basic.useAssetPack = !s.basic.useAssetPack));
        this.render();
      };
    }

    const botSkinSel = this.root.querySelector<HTMLSelectElement>('#pack-bot-skin');
    if (botSkinSel) {
      botSkinSel.onchange = () => {
        this.store.update((s) => {
          s.basic.botAgentSkin = botSkinSel.value as AppSettings['basic']['botAgentSkin'];
        });
      };
    }

    const runDownload = async (packIds: AssetPackId[]) => {
      try {
        for (const pid of packIds) {
          await this.packStore.downloadPack(pid, (p) => {
            this.activeDownload = p;
            this.render();
          });
        }
        this.activeDownload = null;
        this.store.update((s) => {
          s.basic.useAssetPack = true;
        });
        this.render();
        this.callbacks.onToast(
          lang === 'th' ? 'ดาวน์โหลดแพ็กโมเดล 3D สำเร็จ! พร้อมใช้งานทันที' : '3D Model Pack downloaded & ready!',
        );
      } catch (err) {
        this.activeDownload = null;
        this.render();
        this.callbacks.onToast(
          `${lang === 'th' ? 'ดาวน์โหลดไม่สำเร็จ' : 'Download failed'}: ${err instanceof Error ? err.message : 'Error'}`,
        );
      }
    };

    const recBtn = this.root.querySelector<HTMLButtonElement>('#pack-dl-recommended');
    if (recBtn) {
      recBtn.onclick = () => {
        void runDownload(['starter-weapons', 'bot-agents']);
      };
    }

    this.root.querySelectorAll<HTMLButtonElement>('[data-pack-dl]').forEach((b) => {
      b.onclick = () => {
        const pid = b.dataset.packDl as AssetPackId;
        void runDownload([pid]);
      };
    });

    this.root.querySelectorAll<HTMLButtonElement>('[data-pack-del]').forEach((b) => {
      b.onclick = async () => {
        const pid = b.dataset.packDel as AssetPackId;
        await this.packStore.deletePack(pid);
        this.render();
        this.callbacks.onToast(lang === 'th' ? 'ลบแพ็กเรียบร้อย' : 'Pack removed');
      };
    });

    const localBtn = this.root.querySelector<HTMLButtonElement>('#pack-import-local-btn');
    const localInput = this.root.querySelector<HTMLInputElement>('#pack-local-file-input');
    if (localBtn && localInput) {
      localBtn.onclick = () => localInput.click();
      localInput.onchange = async () => {
        if (!localInput.files || localInput.files.length === 0) return;
        try {
          const res = await this.packStore.importLocalFiles(localInput.files);
          this.store.update((s) => {
            s.basic.useAssetPack = true;
          });
          this.render();
          this.callbacks.onToast(
            lang === 'th'
              ? `นำเข้าสำเร็จ ${res.imported} ไฟล์${res.skipped > 0 ? ` (ข้าม ${res.skipped})` : ''}`
              : `Imported ${res.imported} file(s)${res.skipped > 0 ? ` (skipped ${res.skipped})` : ''}`,
          );
        } catch (err) {
          this.callbacks.onToast(
            `${lang === 'th' ? 'นำเข้าไฟล์ไม่สำเร็จ' : 'Import failed'}: ${err instanceof Error ? err.message : 'Error'}`,
          );
        } finally {
          localInput.value = '';
        }
      };
    }

    const mirrorSave = this.root.querySelector<HTMLButtonElement>('#pack-mirror-save');
    const mirrorInput = this.root.querySelector<HTMLInputElement>('#pack-mirror-input');
    if (mirrorSave && mirrorInput) {
      mirrorSave.onclick = () => {
        this.packStore.setCustomMirror(mirrorInput.value);
        this.callbacks.onToast(lang === 'th' ? 'บันทึก Mirror URL แล้ว' : 'Mirror URL saved');
      };
    }

    const clearAll = this.root.querySelector<HTMLButtonElement>('#pack-clear-all');
    if (clearAll) {
      clearAll.onclick = async () => {
        await this.packStore.clearAll();
        this.render();
        this.callbacks.onToast(lang === 'th' ? 'ล้างแคชแพ็กโมเดลทั้งหมดแล้ว' : 'Cleared all cached packs');
      };
    }
  }

  private bindSlider(id: string, suffix: string, onChange: (val: number) => void): void {
    const input = this.root.querySelector<HTMLInputElement>(`#${id}`);
    const valEl = this.root.querySelector<HTMLElement>(`#${id}-val`);
    if (!input) return;
    input.oninput = () => {
      const v = Number(input.value);
      if (valEl) valEl.textContent = `${v}${suffix}`;
      onChange(v);
    };
  }
}
