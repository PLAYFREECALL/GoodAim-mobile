import {
  cloneHudLayout,
  decodeHudLayoutCode,
  encodeHudLayoutCode,
  HUD_LAYOUT_PRESETS,
  type HudControlId,
  type HudLayoutConfig,
  type HudLayoutPresetId,
} from '@input/hudLayout';
import type { SettingsStore } from '@state/settings';
import { t } from './i18n';

const CONTROL_BASE_DIM: Record<HudControlId, { w: number; h: number; rect?: boolean }> = {
  joystick: { w: 112, h: 112 },
  fireLeft: { w: 74, h: 74 },
  fireRight: { w: 78, h: 78 },
  ads: { w: 62, h: 62 },
  scopeZoom: { w: 50, h: 50 },
  jump: { w: 58, h: 58 },
  crouch: { w: 58, h: 58 },
  walk: { w: 52, h: 52 },
  reload: { w: 56, h: 56 },
  weaponBar: { w: 220, h: 42, rect: true },
  minimap: { w: 102, h: 102 },
  errorGraph: { w: 148, h: 52, rect: true },
};

/**
 * Interactive Custom HUD Layout Editor (matching VALORANT Mobile Screenshot 7)
 * Drag-and-drop every control with snap crosshairs, size/opacity sliders,
 * 1px D-pad nudge arrows, preset switching, and layout code export/import.
 */
export class HudEditorView {
  private root: HTMLElement;
  private store: SettingsStore;
  private onClose: () => void;
  private onToast: (msg: string) => void;

  private draft!: HudLayoutConfig;
  private selectedId: HudControlId = 'fireRight';

  constructor(
    root: HTMLElement,
    store: SettingsStore,
    onClose: () => void,
    onToast: (msg: string) => void,
  ) {
    this.root = root;
    this.store = store;
    this.onClose = onClose;
    this.onToast = onToast;
  }

  open(): void {
    this.draft = JSON.parse(JSON.stringify(this.store.get().hudLayout)) as HudLayoutConfig;
    this.root.classList.remove('hidden');
    this.render();
  }

  close(): void {
    this.root.classList.add('hidden');
    this.onClose();
  }

  private render(): void {
    const lang = this.store.get().basic.language;
    const ctrl = this.draft.controls[this.selectedId];

    this.root.innerHTML = `
      <div class="hud-editor-grid"></div>
      <div class="hud-snap-x" style="top:${ctrl.y * 100}%"></div>
      <div class="hud-snap-y" style="left:${ctrl.x * 100}%"></div>

      <div class="hud-inspector">
        <div class="hud-inspector-row">
          <select class="val-select" id="hud-preset-sel" style="max-width:190px;">
            ${(Object.keys(HUD_LAYOUT_PRESETS) as HudLayoutPresetId[])
              .map(
                (pid) =>
                  `<option value="${pid}" ${this.draft.presetId === pid ? 'selected' : ''}>${HUD_LAYOUT_PRESETS[pid].presetName}</option>`,
              )
              .join('')}
          </select>
          <div style="display:flex;gap:5px;">
            <button class="btn-secondary" id="hud-exit-btn">${t(lang, 'exit')}</button>
            <button class="btn-secondary" id="hud-reset-btn">${t(lang, 'resetDefault')}</button>
            <button class="btn-primary" id="hud-save-btn" style="padding:6px 12px;font-size:12px;">${t(lang, 'saveAndUse')}</button>
          </div>
        </div>

        <div class="hud-inspector-row" style="font-size:11px;color:var(--val-cyan);font-weight:700;">
          <span>${lang === 'th' ? ctrl.labelTh : ctrl.label} (${Math.round(ctrl.x * 100)}%, ${Math.round(ctrl.y * 100)}%)</span>
          <div class="hud-nudge-pad">
            <button class="val-step-btn" data-nudge="left">◄</button>
            <button class="val-step-btn" data-nudge="up">▲</button>
            <button class="val-step-btn" data-nudge="down">▼</button>
            <button class="val-step-btn" data-nudge="right">►</button>
          </div>
        </div>

        <div class="hud-inspector-row">
          <span style="font-size:11px;min-width:68px;">${lang === 'th' ? 'ขนาดปุ่ม' : 'Size'}</span>
          <div class="val-slider-row" style="flex:1;">
            <span class="val-slider-val" id="hud-size-val">${ctrl.size}%</span>
            <input type="range" class="val-range" id="hud-size-range" min="55" max="175" value="${ctrl.size}" />
          </div>
        </div>

        <div class="hud-inspector-row">
          <span style="font-size:11px;min-width:68px;">${lang === 'th' ? 'ความโปร่งใส' : 'Opacity'}</span>
          <div class="val-slider-row" style="flex:1;">
            <span class="val-slider-val" id="hud-opa-val">${ctrl.opacity}%</span>
            <input type="range" class="val-range" id="hud-opa-range" min="15" max="100" value="${ctrl.opacity}" />
          </div>
        </div>

        <div class="hud-inspector-row">
          <button class="btn-ghost" id="hud-export-code">${lang === 'th' ? 'คัดลอกโค้ดเลย์เอาต์' : 'Copy Layout Code'}</button>
          <button class="btn-ghost" id="hud-import-code">${lang === 'th' ? 'วางโค้ดเลย์เอาต์' : 'Import Layout Code'}</button>
        </div>
      </div>

      ${(Object.keys(this.draft.controls) as HudControlId[])
        .map((cid) => {
          const c = this.draft.controls[cid];
          const dim = CONTROL_BASE_DIM[cid];
          const scale = c.size / 100;
          return `
            <div
              class="hud-drag-item ${dim.rect ? 'rect' : ''} ${cid === this.selectedId ? 'selected' : ''}"
              data-ctrl="${cid}"
              style="
                left:${c.x * 100}%;
                top:${c.y * 100}%;
                width:${Math.round(dim.w * scale)}px;
                height:${Math.round(dim.h * scale)}px;
                opacity:${c.opacity / 100};
              "
            >
              <span>${lang === 'th' ? c.labelTh : c.label}</span>
            </div>`;
        })
        .join('')}
    `;

    this.bindEvents();
  }

  private bindEvents(): void {
    const lang = this.store.get().basic.language;

    const presetSel = this.root.querySelector<HTMLSelectElement>('#hud-preset-sel');
    if (presetSel) {
      presetSel.onchange = () => {
        const pid = presetSel.value as HudLayoutPresetId;
        const prevModes = {
          joystickMode: this.draft.joystickMode,
          leftFireMode: this.draft.leftFireMode,
          topLeftFireZone: this.draft.topLeftFireZone,
        };
        this.draft = { ...cloneHudLayout(pid), ...prevModes };
        this.render();
      };
    }

    const exitBtn = this.root.querySelector<HTMLButtonElement>('#hud-exit-btn');
    if (exitBtn) exitBtn.onclick = () => this.close();

    const resetBtn = this.root.querySelector<HTMLButtonElement>('#hud-reset-btn');
    if (resetBtn) {
      resetBtn.onclick = () => {
        this.draft = cloneHudLayout(this.draft.presetId);
        this.render();
      };
    }

    const saveBtn = this.root.querySelector<HTMLButtonElement>('#hud-save-btn');
    if (saveBtn) {
      saveBtn.onclick = () => {
        this.store.update((s) => {
          s.hudLayout = JSON.parse(JSON.stringify(this.draft)) as HudLayoutConfig;
        });
        this.onToast(lang === 'th' ? 'บันทึกเลย์เอาต์ปุ่มแล้ว' : 'HUD layout saved');
        this.close();
      };
    }

    const sizeRange = this.root.querySelector<HTMLInputElement>('#hud-size-range');
    if (sizeRange) {
      sizeRange.oninput = () => {
        this.draft.controls[this.selectedId].size = Number(sizeRange.value);
        this.render();
      };
    }

    const opaRange = this.root.querySelector<HTMLInputElement>('#hud-opa-range');
    if (opaRange) {
      opaRange.oninput = () => {
        this.draft.controls[this.selectedId].opacity = Number(opaRange.value);
        this.render();
      };
    }

    this.root.querySelectorAll<HTMLButtonElement>('[data-nudge]').forEach((btn) => {
      btn.onclick = () => {
        const c = this.draft.controls[this.selectedId];
        const step = 0.005;
        const dir = btn.dataset.nudge;
        if (dir === 'left') c.x = Math.max(0.05, c.x - step);
        if (dir === 'right') c.x = Math.min(0.95, c.x + step);
        if (dir === 'up') c.y = Math.max(0.07, c.y - step);
        if (dir === 'down') c.y = Math.min(0.93, c.y + step);
        this.render();
      };
    });

    const exportBtn = this.root.querySelector<HTMLButtonElement>('#hud-export-code');
    if (exportBtn) {
      exportBtn.onclick = async () => {
        const code = encodeHudLayoutCode(this.draft);
        try {
          await navigator.clipboard.writeText(code);
          this.onToast(lang === 'th' ? 'คัดลอกโค้ดเลย์เอาต์แล้ว' : 'Layout code copied');
        } catch {
          window.prompt('HUD Layout Code:', code);
        }
      };
    }

    const importBtn = this.root.querySelector<HTMLButtonElement>('#hud-import-code');
    if (importBtn) {
      importBtn.onclick = () => {
        const raw = window.prompt(lang === 'th' ? 'วางโค้ดเลย์เอาต์ (VALM-HUD-...):' : 'Paste Layout Code:');
        if (!raw) return;
        const decoded = decodeHudLayoutCode(raw);
        if (!decoded) {
          this.onToast(lang === 'th' ? 'โค้ดเลย์เอาต์ไม่ถูกต้อง' : 'Invalid layout code');
          return;
        }
        this.draft = decoded;
        this.render();
        this.onToast(lang === 'th' ? 'นำเข้าเลย์เอาต์สำเร็จ' : 'Layout imported');
      };
    }

    // Drag-and-drop every control button
    this.root.querySelectorAll<HTMLElement>('[data-ctrl]').forEach((el) => {
      const cid = el.dataset.ctrl as HudControlId;
      let dragging = false;
      let offsetX = 0;
      let offsetY = 0;

      el.onpointerdown = (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (this.selectedId !== cid) {
          this.selectedId = cid;
          this.render();
          // Re-acquire the re-rendered element only if needed on next drag
          return;
        }
        dragging = true;
        el.setPointerCapture(e.pointerId);
        const rect = el.getBoundingClientRect();
        offsetX = e.clientX - (rect.left + rect.width * 0.5);
        offsetY = e.clientY - (rect.top + rect.height * 0.5);
      };

      el.onpointermove = (e) => {
        if (!dragging) return;
        const nx = Math.max(0.05, Math.min(0.95, (e.clientX - offsetX) / window.innerWidth));
        const ny = Math.max(0.07, Math.min(0.93, (e.clientY - offsetY) / window.innerHeight));
        const c = this.draft.controls[cid];
        c.x = +nx.toFixed(4);
        c.y = +ny.toFixed(4);
        el.style.left = `${c.x * 100}%`;
        el.style.top = `${c.y * 100}%`;
        const snapX = this.root.querySelector<HTMLElement>('.hud-snap-x');
        const snapY = this.root.querySelector<HTMLElement>('.hud-snap-y');
        if (snapX) snapX.style.top = `${c.y * 100}%`;
        if (snapY) snapY.style.left = `${c.x * 100}%`;
      };

      el.onpointerup = (e) => {
        if (!dragging) return;
        dragging = false;
        el.releasePointerCapture(e.pointerId);
        this.render();
      };
    });
  }
}
