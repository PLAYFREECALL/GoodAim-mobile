import {
  createDefaultCustomDrillSpec,
  decodeCustomDrillCode,
  encodeCustomDrillCode,
  type CustomDrillSpec,
  type CustomMapTheme,
  type CustomMovementKind,
} from '@scenarios/customBuilder';
import { ENEMY_RANKS, RANK_ORDER } from '@sim/rulesets/drills';
import { PLAYABLE_WEAPONS, WEAPON_SPECS } from '@sim/rulesets/weapons';
import type { EnemyRank, WeaponId } from '@sim/types';
import type { SettingsStore } from '@state/settings';
import { ICONS } from './icons';

export interface CustomDrillModalCallbacks {
  onSaveAndPlay: (spec: CustomDrillSpec) => void;
  onSaveOnly: (spec: CustomDrillSpec) => void;
  onToast: (msg: string) => void;
}

/**
 * Mobile-friendly Custom Drill Builder Modal (inspired by Aim Champ & KovaaK's):
 * Configure map theme, target count, head/orb scale, movement pattern, BPM,
 * Miss=Vanish, Gyro-Only, and share/import via compact `GA1:...` codes.
 */
export class CustomDrillModalView {
  private root: HTMLElement;
  private store: SettingsStore;
  private callbacks: CustomDrillModalCallbacks;
  private draft: CustomDrillSpec = createDefaultCustomDrillSpec();

  constructor(root: HTMLElement, store: SettingsStore, callbacks: CustomDrillModalCallbacks) {
    this.root = root;
    this.store = store;
    this.callbacks = callbacks;
  }

  open(existing?: CustomDrillSpec): void {
    this.draft = existing ? { ...existing } : createDefaultCustomDrillSpec();
    this.root.classList.remove('hidden');
    this.render();
  }

  close(): void {
    this.root.classList.add('hidden');
  }

  private render(): void {
    const lang = this.store.get().basic.language;
    const isTh = lang === 'th';
    const d = this.draft;
    const shareCode = encodeCustomDrillCode(d);

    const themes: [CustomMapTheme, string][] = [
      ['kingdom', 'Kingdom'],
      ['ascent', 'Ascent'],
      ['boxyard', 'Boxyard'],
      ['tracking', 'Track Arena'],
    ];
    const moves: [CustomMovementKind, string][] = [
      ['still', isTh ? 'ยืนนิ่ง' : 'Static'],
      ['strafe', 'ADAD Strafe'],
      ['duel', '1v1 Duel'],
      ['peek', 'Peek Lane'],
      ['air', 'Air / Pasu'],
      ['circle', 'Circle Orbit'],
    ];

    this.root.innerHTML = `
      <div class="custom-builder-backdrop">
        <div class="custom-builder-card">
          <div class="cb-head">
            <div class="cb-title">${ICONS.builderSliders}<span>${isTh ? 'สร้างด่านฝึกเอง (Custom Drill Builder)' : 'Custom Drill Builder'}</span></div>
            <button class="btn-secondary" id="cb-close">${isTh ? 'ปิด' : 'Close'}</button>
          </div>

          <div class="cb-body">
            <div class="cb-grid">
              <div class="cb-field">
                <label>${isTh ? 'ชื่อด่าน' : 'Drill Name'}</label>
                <input type="text" id="cb-name" class="val-select" maxlength="40" value="${d.name.replace(/"/g, '&quot;')}" />
              </div>

              <div class="cb-field">
                <label>${isTh ? 'ธีมแผนที่' : 'Map Theme'}</label>
                <select id="cb-theme" class="val-select">
                  ${themes.map(([v, lbl]) => `<option value="${v}" ${d.mapTheme === v ? 'selected' : ''}>${lbl}</option>`).join('')}
                </select>
              </div>

              <div class="cb-field">
                <label>${isTh ? 'อาวุธเริ่มต้น' : 'Weapon'}</label>
                <select id="cb-weapon" class="val-select">
                  ${PLAYABLE_WEAPONS.map((w) => `<option value="${w}" ${d.weapon === w ? 'selected' : ''}>${WEAPON_SPECS[w].name}</option>`).join('')}
                </select>
              </div>

              <div class="cb-field">
                <label>${isTh ? 'รูปแบบเป้า' : 'Target Shape'}</label>
                <div class="seg-group">
                  <button class="seg-btn ${d.targetShape === 'humanoid' ? 'active' : ''}" data-cb-shape="humanoid">${isTh ? 'บอทคน' : 'Bot'}</button>
                  <button class="seg-btn ${d.targetShape === 'sphere' ? 'active' : ''}" data-cb-shape="sphere">${isTh ? 'ลูกบอล Orb' : 'Orb'}</button>
                </div>
              </div>

              <div class="cb-field">
                <label>${isTh ? 'การเคลื่อนที่ของเป้า' : 'Target Movement'}</label>
                <select id="cb-move" class="val-select">
                  ${moves.map(([v, lbl]) => `<option value="${v}" ${d.movement === v ? 'selected' : ''}>${lbl}</option>`).join('')}
                </select>
              </div>

              <div class="cb-field">
                <label>${isTh ? 'ระดับบอทยิงสวน' : 'Bot Combat Rank'}</label>
                <select id="cb-rank" class="val-select">
                  ${RANK_ORDER.map((rk) => `<option value="${rk}" ${d.botRank === rk ? 'selected' : ''}>${isTh ? ENEMY_RANKS[rk].labelTh : ENEMY_RANKS[rk].label}</option>`).join('')}
                </select>
              </div>

              <div class="cb-field">
                <label>${isTh ? 'จำนวนเป้าพร้อมกัน' : 'Bot Count'}: <b id="cb-count-val">${d.botCount}</b></label>
                <input type="range" id="cb-count" class="val-range" min="1" max="6" step="1" value="${d.botCount}" />
              </div>

              <div class="cb-field">
                <label>${isTh ? 'ขนาดหัว / เป้า' : 'Head / Orb Size'}: <b id="cb-size-val">${Math.round(d.headScale * 100)}%</b></label>
                <input type="range" id="cb-size" class="val-range" min="0.6" max="1.6" step="0.1" value="${d.headScale}" />
              </div>

              <div class="cb-field">
                <label>${isTh ? 'เวลาฝึก (วินาที)' : 'Duration (sec)'}: <b id="cb-dur-val">${d.duration}s</b></label>
                <input type="range" id="cb-dur" class="val-range" min="15" max="120" step="15" value="${d.duration}" />
              </div>

              <div class="cb-field">
                <label>${isTh ? 'จังหวะ BPM (Aim Rhythm)' : 'Rhythm BPM'}</label>
                <div class="seg-group">
                  ${[0, 90, 120, 140, 160]
                    .map(
                      (bpm) =>
                        `<button class="seg-btn ${d.rhythmBpm === bpm ? 'active' : ''}" data-cb-bpm="${bpm}">${bpm === 0 ? 'OFF' : bpm}</button>`,
                    )
                    .join('')}
                </div>
              </div>
            </div>

            <div class="cb-toggles">
              <button class="val-choice ${d.playerMovable ? 'active' : ''}" data-cb-toggle="playerMovable">
                <span class="val-diamond"></span><span>${isTh ? 'เดินได้ (Counter-Strafe)' : 'Player Movable'}</span>
              </button>
              <button class="val-choice ${d.headshotsOnly ? 'active' : ''}" data-cb-toggle="headshotsOnly">
                <span class="val-diamond"></span><span>${isTh ? 'ยิงหัวเท่านั้น' : 'Headshots Only'}</span>
              </button>
              <button class="val-choice ${d.missVanish ? 'active' : ''}" data-cb-toggle="missVanish">
                <span class="val-diamond"></span><span>${isTh ? 'พลาดแล้วหาย (Miss=Vanish)' : 'Miss = Vanish'}</span>
              </button>
              <button class="val-choice ${d.gyroOnly ? 'active' : ''}" data-cb-toggle="gyroOnly">
                <span class="val-diamond"></span><span>${isTh ? 'ไจโรล้วน (Gyro Lock)' : 'Gyro-Only Lock'}</span>
              </button>
              <button class="val-choice ${d.scoring === 'tracking' ? 'active' : ''}" data-cb-toggle="tracking">
                <span class="val-diamond"></span><span>${isTh ? 'นับคะแนน Tracking' : 'Tracking Scoring'}</span>
              </button>
            </div>

            <div class="cb-share-box">
              <div style="font-size:11px;color:var(--text-muted);margin-bottom:4px;">
                ${isTh ? 'แชร์ / นำเข้าโค้ดด่าน (GA1:...)' : 'Share / Import Drill Code (GA1:...)'}
              </div>
              <div style="display:flex;gap:6px;flex-wrap:wrap;">
                <input type="text" id="cb-code-input" class="val-select" style="flex:1;min-width:160px;font-family:monospace;font-size:11px;" value="${shareCode}" />
                <button class="btn-secondary btn-ico" id="cb-copy-code">${ICONS.copyCode}<span>${isTh ? 'คัดลอก' : 'Copy'}</span></button>
                <button class="btn-secondary" id="cb-import-code">${isTh ? 'นำเข้าโค้ด' : 'Import Code'}</button>
              </div>
            </div>
          </div>

          <div class="cb-foot">
            <button class="btn-secondary" id="cb-save-only">${isTh ? 'บันทึกเข้าคลัง' : 'Save Preset'}</button>
            <button class="btn-primary" id="cb-save-play">${isTh ? 'บันทึก & เริ่มฝึกเลย' : 'Save & Start Drill'}</button>
          </div>
        </div>
      </div>
    `;

    this.bindEvents();
  }

  private bindEvents(): void {
    const isTh = this.store.get().basic.language === 'th';
    this.root.querySelector('#cb-close')?.addEventListener('click', () => this.close());

    const nameEl = this.root.querySelector<HTMLInputElement>('#cb-name');
    nameEl?.addEventListener('input', () => {
      this.draft.name = nameEl.value;
      this.syncShareCodeInput();
    });

    const themeEl = this.root.querySelector<HTMLSelectElement>('#cb-theme');
    themeEl?.addEventListener('change', () => {
      this.draft.mapTheme = themeEl.value as CustomMapTheme;
      this.syncShareCodeInput();
    });

    const wepEl = this.root.querySelector<HTMLSelectElement>('#cb-weapon');
    wepEl?.addEventListener('change', () => {
      this.draft.weapon = wepEl.value as WeaponId;
      this.syncShareCodeInput();
    });

    const moveEl = this.root.querySelector<HTMLSelectElement>('#cb-move');
    moveEl?.addEventListener('change', () => {
      this.draft.movement = moveEl.value as CustomMovementKind;
      this.syncShareCodeInput();
    });

    const rankEl = this.root.querySelector<HTMLSelectElement>('#cb-rank');
    rankEl?.addEventListener('change', () => {
      this.draft.botRank = rankEl.value as EnemyRank;
      this.syncShareCodeInput();
    });

    const countEl = this.root.querySelector<HTMLInputElement>('#cb-count');
    countEl?.addEventListener('input', () => {
      this.draft.botCount = Number(countEl.value);
      const lbl = this.root.querySelector('#cb-count-val');
      if (lbl) lbl.textContent = String(this.draft.botCount);
      this.syncShareCodeInput();
    });

    const sizeEl = this.root.querySelector<HTMLInputElement>('#cb-size');
    sizeEl?.addEventListener('input', () => {
      this.draft.headScale = Number(sizeEl.value);
      const lbl = this.root.querySelector('#cb-size-val');
      if (lbl) lbl.textContent = `${Math.round(this.draft.headScale * 100)}%`;
      this.syncShareCodeInput();
    });

    const durEl = this.root.querySelector<HTMLInputElement>('#cb-dur');
    durEl?.addEventListener('input', () => {
      this.draft.duration = Number(durEl.value);
      const lbl = this.root.querySelector('#cb-dur-val');
      if (lbl) lbl.textContent = `${this.draft.duration}s`;
      this.syncShareCodeInput();
    });

    this.root.querySelectorAll<HTMLButtonElement>('[data-cb-shape]').forEach((btn) => {
      btn.onclick = () => {
        this.draft.targetShape = btn.dataset.cbShape === 'sphere' ? 'sphere' : 'humanoid';
        this.render();
      };
    });

    this.root.querySelectorAll<HTMLButtonElement>('[data-cb-bpm]').forEach((btn) => {
      btn.onclick = () => {
        this.draft.rhythmBpm = Number(btn.dataset.cbBpm);
        this.render();
      };
    });

    this.root.querySelectorAll<HTMLButtonElement>('[data-cb-toggle]').forEach((btn) => {
      btn.onclick = () => {
        const key = btn.dataset.cbToggle;
        if (key === 'playerMovable') this.draft.playerMovable = !this.draft.playerMovable;
        else if (key === 'headshotsOnly') this.draft.headshotsOnly = !this.draft.headshotsOnly;
        else if (key === 'missVanish') this.draft.missVanish = !this.draft.missVanish;
        else if (key === 'gyroOnly') this.draft.gyroOnly = !this.draft.gyroOnly;
        else if (key === 'tracking') {
          this.draft.scoring = this.draft.scoring === 'tracking' ? 'clicking' : 'tracking';
        }
        this.render();
      };
    });

    this.root.querySelector('#cb-copy-code')?.addEventListener('click', () => {
      const code = encodeCustomDrillCode(this.draft);
      void navigator.clipboard?.writeText(code);
      this.callbacks.onToast(isTh ? 'คัดลอกโค้ดด่านแล้ว! ส่งให้เพื่อนวางได้เลย' : 'Copied drill share code!');
    });

    this.root.querySelector('#cb-import-code')?.addEventListener('click', () => {
      const input = this.root.querySelector<HTMLInputElement>('#cb-code-input');
      if (!input) return;
      try {
        this.draft = decodeCustomDrillCode(input.value);
        this.render();
        this.callbacks.onToast(isTh ? `นำเข้าด่าน "${this.draft.name}" สำเร็จ!` : `Imported "${this.draft.name}"!`);
      } catch {
        this.callbacks.onToast(isTh ? 'โค้ดด่านไม่ถูกต้อง (ต้องขึ้นต้นด้วย GA1:)' : 'Invalid GA1 share code');
      }
    });

    this.root.querySelector('#cb-save-only')?.addEventListener('click', () => {
      const spec = { ...this.draft, name: this.draft.name.trim() || 'Custom Drill' };
      this.close();
      this.callbacks.onSaveOnly(spec);
    });

    this.root.querySelector('#cb-save-play')?.addEventListener('click', () => {
      const spec = { ...this.draft, name: this.draft.name.trim() || 'Custom Drill' };
      this.close();
      this.callbacks.onSaveAndPlay(spec);
    });
  }

  private syncShareCodeInput(): void {
    const input = this.root.querySelector<HTMLInputElement>('#cb-code-input');
    if (input) input.value = encodeCustomDrillCode(this.draft);
  }
}
