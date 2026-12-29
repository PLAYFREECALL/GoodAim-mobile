import { decodeCrosshairCode, encodeCrosshairCode } from '@crosshair/codec';
import { renderCrosshair } from '@crosshair/renderer';
import {
  CROSSHAIR_PRESETS,
  VALORANT_CROSSHAIR_COLORS,
  type CrosshairLinesConfig,
  type CrosshairReticleConfig,
} from '@crosshair/types';
import type { GyroManager } from '@input/gyro';
import {
  cloneHudLayout,
  HUD_LAYOUT_PRESETS,
  type HudLayoutPresetId,
  type JoystickMode,
  type LeftFireMode,
} from '@input/hudLayout';
import {
  PRO_SENSITIVITY_PRESETS,
  TOUCH_PRESETS,
  type GyroMode,
  type RotationMode,
  type TouchPresetId,
} from '@input/sensitivity';
import type {
  AppLanguage,
  AppSettings,
  ErrorGraphMode,
  GraphicsQuality,
  HitSoundType,
  SettingsStore,
} from '@state/settings';
import { t } from './i18n';

export type SettingsTabId = 'basic' | 'hud' | 'audiovideo' | 'agents' | 'sensitivity' | 'crosshair';

export interface SettingsModalCallbacks {
  onClose: () => void;
  onOpenHudEditor: () => void;
  onToast: (msg: string) => void;
}

export class SettingsModalView {
  private root: HTMLElement;
  private store: SettingsStore;
  private gyro: GyroManager;
  private callbacks: SettingsModalCallbacks;

  private activeTab: SettingsTabId = 'sensitivity';
  private sensSubTab: 'touch' | 'gyro' = 'touch';
  private xhSubTab: 'primary' | 'ads' | 'sniper' = 'primary';
  private xhBackdrop: 'dark' | 'bright' | 'wall' | 'bot' = 'wall';
  private xhSimMove = false;
  private xhSimFire = false;
  private gyroPollTimer: number | null = null;

  constructor(
    root: HTMLElement,
    store: SettingsStore,
    gyro: GyroManager,
    callbacks: SettingsModalCallbacks,
  ) {
    this.root = root;
    this.store = store;
    this.gyro = gyro;
    this.callbacks = callbacks;
  }

  open(tab: SettingsTabId = 'sensitivity'): void {
    this.activeTab = tab;
    this.root.classList.remove('hidden');
    this.render();
    this.startGyroReadoutPoll();
  }

  close(): void {
    this.stopGyroReadoutPoll();
    this.root.classList.add('hidden');
    this.callbacks.onClose();
  }

  private startGyroReadoutPoll(): void {
    this.stopGyroReadoutPoll();
    this.gyroPollTimer = window.setInterval(() => {
      const el = this.root.querySelector<HTMLElement>('#gyro-live-readout');
      if (!el) return;
      const r = this.gyro.getLatestReading();
      el.textContent = this.gyro.isRunning()
        ? `Yaw: ${r.yawDegPerSec.toFixed(1)}°/s | Pitch: ${r.pitchDegPerSec.toFixed(1)}°/s`
        : this.gyro.isSupported()
          ? 'Ready (Tap Enable to calibrate)'
          : 'No Gyro sensor detected on this device';
    }, 100);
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
    ];

    this.root.innerHTML = `
      <div class="settings-topbar">
        <button class="settings-back" id="set-back-btn">❮ ${t(lang, 'settings')}</button>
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
    }
  }

  private renderTabBody(s: AppSettings, lang: AppLanguage): string {
    if (this.activeTab === 'basic') return this.renderBasicTab(s, lang);
    if (this.activeTab === 'hud') return this.renderHudTab(s, lang);
    if (this.activeTab === 'audiovideo') return this.renderAudioVideoTab(s, lang);
    if (this.activeTab === 'agents') return this.renderAgentsTab(s, lang);
    if (this.activeTab === 'sensitivity') return this.renderSensitivityTab(s, lang);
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
    return `
      <div class="section-bar">${lang === 'th' ? 'กราฟิกและเฟรมเรต' : 'Video & Performance'}</div>

      <div class="setting-row">
        <div class="setting-row-title">${lang === 'th' ? 'คุณภาพกราฟิก' : 'Graphics Quality'}</div>
        <div class="setting-controls">
          ${(['low', 'medium', 'high'] as GraphicsQuality[])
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
        <div class="setting-row-title">${lang === 'th' ? 'จำกัดเฟรมเรต (FPS Limit)' : 'FPS Limit'}</div>
        <div class="setting-controls">
          ${([30, 60, 90, 120, 0] as const)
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
        <div class="setting-row-title">${lang === 'th' ? 'ความละเอียดภาพ (Resolution Scale)' : 'Resolution Scale'}</div>
        ${this.renderSlider('av-res', Math.round(av.resolutionScale * 100), 60, 100, 5, '%')}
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
    const agents: { id: AppSettings['basic']['selectedAgent']; name: string; role: string }[] = [
      { id: 'jett', name: 'Jett', role: 'Duelist — Dash / Updraft (Phase 2)' },
      { id: 'reyna', name: 'Reyna', role: 'Duelist — Devour / Dismiss (Phase 2)' },
      { id: 'iso', name: 'Iso', role: 'Duelist — Double Tap Shield (Phase 2)' },
      { id: 'chamber', name: 'Chamber', role: 'Sentinel — Headhunter / Tour de Force (Phase 2)' },
      { id: 'neon', name: 'Neon', role: 'Duelist — High Gear / Slide (Phase 2)' },
      { id: 'raze', name: 'Raze', role: 'Duelist — Blast Pack (Phase 2)' },
    ];
    return `
      <div class="section-bar">${lang === 'th' ? 'เลือก Agent ฝึกซ้อม' : 'Training Agent'}</div>
      ${agents
        .map(
          (ag) => `
        <div class="setting-row">
          <div>
            <div class="setting-row-title">${ag.name}</div>
            <div class="setting-row-sub">${ag.role}</div>
          </div>
          <button class="val-choice ${s.basic.selectedAgent === ag.id ? 'active' : ''}" data-agent="${ag.id}">
            <span class="val-diamond"></span>${s.basic.selectedAgent === ag.id ? 'ACTIVE' : 'SELECT'}
          </button>
        </div>`,
        )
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
          <option value="">☁ ${t(lang, 'proPresets')}</option>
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
          <button class="btn-secondary" id="gyro-enable-btn">${this.gyro.isRunning() ? 'ACTIVE ✓' : t(lang, 'enableGyroTest')}</button>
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
    if (backBtn) backBtn.onclick = () => this.close();

    const resetBtn = this.root.querySelector<HTMLButtonElement>('#set-reset-btn');
    if (resetBtn) {
      resetBtn.onclick = () => {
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
        const key = b.dataset.basicToggle as 'preAimXray' | 'bulletTracers' | 'rotatingMinimap' | 'autoRestartOnDeath';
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
          s.audioVideo.fpsLimit = Number(b.dataset.avFps) as 30 | 60 | 90 | 120 | 0;
        });
        this.render();
      };
    });
    this.root.querySelectorAll<HTMLButtonElement>('[data-av-hitsnd]').forEach((b) => {
      b.onclick = () => {
        this.store.update((s) => {
          s.audioVideo.hitSound = b.dataset.avHitsnd as HitSoundType;
        });
        this.render();
      };
    });
    this.bindSlider('av-res', '%', (v) => this.store.update((s) => (s.audioVideo.resolutionScale = v / 100)));
    this.bindSlider('av-master', '%', (v) => this.store.update((s) => (s.audioVideo.masterVolume = v / 100)));
    this.bindSlider('av-sfx', '%', (v) => this.store.update((s) => (s.audioVideo.sfxVolume = v / 100)));
    this.bindSlider('av-hit', '%', (v) => this.store.update((s) => (s.audioVideo.hitVolume = v / 100)));

    // Agents bindings
    this.root.querySelectorAll<HTMLButtonElement>('[data-agent]').forEach((b) => {
      b.onclick = () => {
        this.store.update((s) => {
          s.basic.selectedAgent = b.dataset.agent as AppSettings['basic']['selectedAgent'];
        });
        this.render();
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
