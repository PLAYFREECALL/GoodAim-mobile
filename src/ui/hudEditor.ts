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
 * Butter-Smooth Custom HUD Layout Editor (zero DOM rebuild during select/drag!).
 * Touching ANY control selects AND immediately drags it on the very first touch,
 * tracked via window pointer listeners with magnetic center/grid snap & movable inspector bar.
 */
export class HudEditorView {
  private root: HTMLElement;
  private store: SettingsStore;
  private onClose: () => void;
  private onToast: (msg: string) => void;

  private draft!: HudLayoutConfig;
  private selectedId: HudControlId = 'fireRight';
  private inspectorAtBottom = false;

  // Live drag state (never triggers innerHTML rebuild!)
  private draggingId: HudControlId | null = null;
  private dragPointerId: number | null = null;
  private dragOffsetX = 0;
  private dragOffsetY = 0;

  private onWinMoveBound: (e: PointerEvent) => void;
  private onWinUpBound: (e: PointerEvent) => void;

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

    this.onWinMoveBound = this.handleWinMove.bind(this);
    this.onWinUpBound = this.handleWinUp.bind(this);
  }

  open(): void {
    this.draft = JSON.parse(JSON.stringify(this.store.get().hudLayout)) as HudLayoutConfig;
    this.draggingId = null;
    this.dragPointerId = null;
    this.root.classList.remove('hidden');
    window.addEventListener('pointermove', this.onWinMoveBound, { passive: false });
    window.addEventListener('pointerup', this.onWinUpBound, { passive: false });
    window.addEventListener('pointercancel', this.onWinUpBound, { passive: false });
    this.buildDom();
  }

  close(): void {
    this.draggingId = null;
    this.dragPointerId = null;
    window.removeEventListener('pointermove', this.onWinMoveBound);
    window.removeEventListener('pointerup', this.onWinUpBound);
    window.removeEventListener('pointercancel', this.onWinUpBound);
    this.root.classList.add('hidden');
    this.onClose();
  }

  private buildDom(): void {
    const lang = this.store.get().basic.language;

    this.root.innerHTML = `
      <div class="hud-editor-grid"></div>
      <div class="hud-snap-x" id="hud-snap-x"></div>
      <div class="hud-snap-y" id="hud-snap-y"></div>

      <div class="hud-inspector ${this.inspectorAtBottom ? 'at-bottom' : ''}" id="hud-inspector">
        <div class="hud-inspector-row">
          <select class="val-select" id="hud-preset-sel" style="max-width:175px;">
            ${(Object.keys(HUD_LAYOUT_PRESETS) as HudLayoutPresetId[])
              .map(
                (pid) =>
                  `<option value="${pid}" ${this.draft.presetId === pid ? 'selected' : ''}>${HUD_LAYOUT_PRESETS[pid].presetName}</option>`,
              )
              .join('')}
          </select>
          <div style="display:flex;gap:4px;">
            <button class="btn-ghost" id="hud-dock-btn" title="Move bar">${this.inspectorAtBottom ? '▲' : '▼'}</button>
            <button class="btn-secondary" id="hud-exit-btn">${t(lang, 'exit')}</button>
            <button class="btn-secondary" id="hud-reset-btn">${t(lang, 'resetDefault')}</button>
            <button class="btn-primary" id="hud-save-btn" style="padding:6px 10px;font-size:11px;">${t(lang, 'saveAndUse')}</button>
          </div>
        </div>

        <div class="hud-inspector-row" style="font-size:11px;color:var(--val-cyan);font-weight:700;">
          <span id="hud-selected-label"></span>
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
            <span class="val-slider-val" id="hud-size-val">100%</span>
            <input type="range" class="val-range" id="hud-size-range" min="55" max="175" value="100" />
          </div>
        </div>

        <div class="hud-inspector-row">
          <span style="font-size:11px;min-width:68px;">${lang === 'th' ? 'ความโปร่งใส' : 'Opacity'}</span>
          <div class="val-slider-row" style="flex:1;">
            <span class="val-slider-val" id="hud-opa-val">80%</span>
            <input type="range" class="val-range" id="hud-opa-range" min="15" max="100" value="80" />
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
          return `
            <div
              class="hud-drag-item ${dim.rect ? 'rect' : ''}"
              id="hud-node-${cid}"
              data-ctrl="${cid}"
            >
              <span>${lang === 'th' ? c.labelTh : c.label}</span>
            </div>`;
        })
        .join('')}
    `;

    this.bindEvents();
    this.syncAllNodesAndInspector();
  }

  private syncControlNode(cid: HudControlId): void {
    const el = this.root.querySelector<HTMLElement>(`#hud-node-${cid}`);
    if (!el) return;
    const c = this.draft.controls[cid];
    const dim = CONTROL_BASE_DIM[cid];
    const scale = c.size / 100;
    el.style.left = `${c.x * 100}%`;
    el.style.top = `${c.y * 100}%`;
    el.style.width = `${Math.round(dim.w * scale)}px`;
    el.style.height = `${Math.round(dim.h * scale)}px`;
    el.style.opacity = String(c.opacity / 100);
    el.classList.toggle('selected', cid === this.selectedId);
  }

  private syncInspector(): void {
    const lang = this.store.get().basic.language;
    const c = this.draft.controls[this.selectedId];
    const lbl = this.root.querySelector<HTMLElement>('#hud-selected-label');
    if (lbl) {
      lbl.textContent = `${lang === 'th' ? c.labelTh : c.label} (${Math.round(c.x * 100)}%, ${Math.round(c.y * 100)}%)`;
    }
    const snapX = this.root.querySelector<HTMLElement>('#hud-snap-x');
    const snapY = this.root.querySelector<HTMLElement>('#hud-snap-y');
    if (snapX) snapX.style.top = `${c.y * 100}%`;
    if (snapY) snapY.style.left = `${c.x * 100}%`;

    const sizeRange = this.root.querySelector<HTMLInputElement>('#hud-size-range');
    const sizeVal = this.root.querySelector<HTMLElement>('#hud-size-val');
    if (sizeRange) sizeRange.value = String(c.size);
    if (sizeVal) sizeVal.textContent = `${c.size}%`;

    const opaRange = this.root.querySelector<HTMLInputElement>('#hud-opa-range');
    const opaVal = this.root.querySelector<HTMLElement>('#hud-opa-val');
    if (opaRange) opaRange.value = String(c.opacity);
    if (opaVal) opaVal.textContent = `${c.opacity}%`;
  }

  private syncAllNodesAndInspector(): void {
    for (const cid of Object.keys(this.draft.controls) as HudControlId[]) {
      this.syncControlNode(cid);
    }
    this.syncInspector();
  }

  private handleWinMove(e: PointerEvent): void {
    if (!this.draggingId || e.pointerId !== this.dragPointerId) return;
    e.preventDefault();

    let nx = (e.clientX - this.dragOffsetX) / Math.max(1, window.innerWidth);
    let ny = (e.clientY - this.dragOffsetY) / Math.max(1, window.innerHeight);
    nx = Math.max(0.04, Math.min(0.96, nx));
    ny = Math.max(0.06, Math.min(0.94, ny));

    // Gentle magnetic snap to center lines (50%)
    if (Math.abs(nx - 0.5) < 0.012) nx = 0.5;
    if (Math.abs(ny - 0.5) < 0.015) ny = 0.5;

    const c = this.draft.controls[this.draggingId];
    c.x = +nx.toFixed(4);
    c.y = +ny.toFixed(4);

    this.syncControlNode(this.draggingId);
    this.syncInspector();
  }

  private handleWinUp(e: PointerEvent): void {
    if (e.pointerId !== this.dragPointerId) return;
    this.draggingId = null;
    this.dragPointerId = null;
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
        this.syncAllNodesAndInspector();
      };
    }

    const dockBtn = this.root.querySelector<HTMLButtonElement>('#hud-dock-btn');
    if (dockBtn) {
      dockBtn.onclick = () => {
        this.inspectorAtBottom = !this.inspectorAtBottom;
        const panel = this.root.querySelector<HTMLElement>('#hud-inspector');
        panel?.classList.toggle('at-bottom', this.inspectorAtBottom);
        dockBtn.textContent = this.inspectorAtBottom ? '▲' : '▼';
      };
    }

    const exitBtn = this.root.querySelector<HTMLButtonElement>('#hud-exit-btn');
    if (exitBtn) exitBtn.onclick = () => this.close();

    const resetBtn = this.root.querySelector<HTMLButtonElement>('#hud-reset-btn');
    if (resetBtn) {
      resetBtn.onclick = () => {
        this.draft = cloneHudLayout(this.draft.presetId);
        this.syncAllNodesAndInspector();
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
        this.syncControlNode(this.selectedId);
        this.syncInspector();
      };
    }

    const opaRange = this.root.querySelector<HTMLInputElement>('#hud-opa-range');
    if (opaRange) {
      opaRange.oninput = () => {
        this.draft.controls[this.selectedId].opacity = Number(opaRange.value);
        this.syncControlNode(this.selectedId);
        this.syncInspector();
      };
    }

    this.root.querySelectorAll<HTMLButtonElement>('[data-nudge]').forEach((btn) => {
      btn.onclick = () => {
        const c = this.draft.controls[this.selectedId];
        const step = 0.004;
        const dir = btn.dataset.nudge;
        if (dir === 'left') c.x = Math.max(0.04, c.x - step);
        if (dir === 'right') c.x = Math.min(0.96, c.x + step);
        if (dir === 'up') c.y = Math.max(0.06, c.y - step);
        if (dir === 'down') c.y = Math.min(0.94, c.y + step);
        this.syncControlNode(this.selectedId);
        this.syncInspector();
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
        const raw = window.prompt(
          lang === 'th' ? 'วางโค้ดเลย์เอาต์ (VALM-HUD-...):' : 'Paste Layout Code:',
        );
        if (!raw) return;
        const decoded = decodeHudLayoutCode(raw);
        if (!decoded) {
          this.onToast(lang === 'th' ? 'โค้ดเลย์เอาต์ไม่ถูกต้อง' : 'Invalid layout code');
          return;
        }
        this.draft = decoded;
        this.syncAllNodesAndInspector();
        this.onToast(lang === 'th' ? 'นำเข้าเลย์เอาต์สำเร็จ' : 'Layout imported');
      };
    }

    // Smooth single-touch select + immediate drag on EVERY control node!
    this.root.querySelectorAll<HTMLElement>('[data-ctrl]').forEach((el) => {
      const cid = el.dataset.ctrl as HudControlId;
      el.onpointerdown = (e) => {
        e.preventDefault();
        e.stopPropagation();

        const prevId = this.selectedId;
        this.selectedId = cid;
        if (prevId !== cid) this.syncControlNode(prevId);
        this.syncControlNode(cid);
        this.syncInspector();

        const rect = el.getBoundingClientRect();
        this.draggingId = cid;
        this.dragPointerId = e.pointerId;
        this.dragOffsetX = e.clientX - (rect.left + rect.width * 0.5);
        this.dragOffsetY = e.clientY - (rect.top + rect.height * 0.5);
      };
    });
  }
}
