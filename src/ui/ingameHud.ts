import type { UnifiedInputController } from '@input/controller';
import type { DrillRoundEngine } from '@sim/round';
import { PLAYABLE_WEAPONS, WEAPON_SPECS } from '@sim/rulesets/weapons';
import type { WeaponId } from '@sim/types';
import type { SettingsStore } from '@state/settings';
import { t } from './i18n';

export interface InGameHudCallbacks {
  onExit: () => void;
  onRestart: () => void;
  onOpenSettings: () => void;
  onWeaponChange: (w: WeaponId) => void;
  onAdsToggle: () => void;
  onScopeCycle: () => void;
  onReload: () => void;
  onRequestPointerLock: () => void;
}

/**
 * Authentic VALORANT Mobile In-Game HUD (Screenshots 1 & 6)
 * Features multi-touch claw controls, drag-to-aim Right Fire, 3 Joystick modes,
 * rotating circular minimap, live Shooting Error Graph, and quick weapon drawer.
 */
export class InGameHudView {
  private root: HTMLElement;
  private store: SettingsStore;
  private input: UnifiedInputController;
  private callbacks: InGameHudCallbacks;

  private weaponDrawerOpen = false;
  private primaryWeapon: WeaponId = 'vandal';
  private secondaryWeapon: WeaponId = 'classic';
  private joyPointerId: number | null = null;
  private joyOriginX = 0;
  private joyOriginY = 0;

  constructor(
    root: HTMLElement,
    store: SettingsStore,
    input: UnifiedInputController,
    callbacks: InGameHudCallbacks,
  ) {
    this.root = root;
    this.store = store;
    this.input = input;
    this.callbacks = callbacks;
  }

  show(initialWeapon: WeaponId): void {
    const spec = WEAPON_SPECS[initialWeapon];
    if (spec.slot === 'primary') this.primaryWeapon = initialWeapon;
    else if (spec.slot === 'secondary') this.secondaryWeapon = initialWeapon;
    this.weaponDrawerOpen = false;
    this.root.classList.remove('hidden');
    this.renderLayout();
  }

  hide(): void {
    this.root.classList.add('hidden');
    this.weaponDrawerOpen = false;
  }

  renderLayout(): void {
    const settings = this.store.get();
    const lang = settings.basic.language;
    const layout = settings.hudLayout;
    const c = layout.controls;

    const place = (id: keyof typeof c) => {
      const p = c[id];
      return `left:${p.x * 100}%;top:${p.y * 100}%;transform:translate(-50%,-50%) scale(${p.size / 100});opacity:${p.opacity / 100};`;
    };

    this.root.innerHTML = `
      <div class="aim-touch-layer" id="aim-touch-layer"></div>

      <div class="hud-top-center">
        <div class="hud-stat-pill">SCORE <span id="hud-score">0</span></div>
        <div class="hud-stat-pill">KILLS <span id="hud-kills">0</span></div>
        <div class="hud-stat-pill">TIME <span id="hud-time">00:00</span></div>
        <div class="hud-stat-pill hidden" id="hud-flash-pill">DODGE <span id="hud-dodge">0</span></div>
      </div>

      <div class="hud-top-right">
        <button class="hud-util-btn" id="hud-btn-weapon">${lang === 'th' ? 'เปลี่ยนปืน' : 'Weapon'}</button>
        <button class="hud-util-btn" id="hud-btn-restart">${t(lang, 'restart')}</button>
        <button class="hud-util-btn" id="hud-btn-settings">${t(lang, 'settings')}</button>
        <button class="hud-util-btn" id="hud-btn-exit">${t(lang, 'exit')}</button>
      </div>

      ${
        this.weaponDrawerOpen
          ? `
        <div class="weapon-drawer" id="weapon-drawer">
          ${PLAYABLE_WEAPONS.map(
            (wid) =>
              `<button class="btn-secondary" data-pick-weapon="${wid}" style="padding:7px 8px;text-align:left;">${WEAPON_SPECS[wid].name}</button>`,
          ).join('')}
        </div>
      `
          : ''
      }

      <div class="hud-floating hud-minimap" style="${place('minimap')}">
        <canvas id="hud-minimap-canvas" width="108" height="108"></canvas>
      </div>

      ${
        settings.basic.errorGraphMode !== 'off'
          ? `
        <div class="hud-floating hud-error-graph" style="${place('errorGraph')}">
          <div class="hud-error-graph-title">
            <span>SHOOTING ERROR</span>
            <span id="hud-fps">120 FPS</span>
          </div>
          <canvas id="hud-error-canvas" width="140" height="36"></canvas>
        </div>
      `
          : ''
      }

      <div class="hud-floating hud-joystick" id="hud-joystick" style="${place('joystick')}">
        <div class="hud-joy-knob" id="hud-joy-knob"></div>
      </div>

      <button class="hud-floating hud-circle-btn fire-btn ${layout.leftFireMode === 'off' ? 'hidden' : ''}" id="hud-fire-left" style="${place('fireLeft')}">
        <span>FIRE L</span>
      </button>

      <button class="hud-floating hud-circle-btn fire-btn" id="hud-fire-right" style="${place('fireRight')}">
        <span>FIRE</span>
      </button>

      <button class="hud-floating hud-circle-btn" id="hud-ads" style="${place('ads')}">
        <span>ADS</span>
      </button>

      <button class="hud-floating hud-circle-btn hidden" id="hud-scope-zoom" style="${place('scopeZoom')}">
        <span id="hud-zoom-label">2.5X</span>
      </button>

      <button class="hud-floating hud-circle-btn" id="hud-jump" style="${place('jump')}">
        <span>JUMP</span>
      </button>

      <button class="hud-floating hud-circle-btn" id="hud-crouch" style="${place('crouch')}">
        <span>CROUCH</span>
      </button>

      <button class="hud-floating hud-circle-btn" id="hud-walk" style="${place('walk')}">
        <span>WALK</span>
      </button>

      <button class="hud-floating hud-circle-btn" id="hud-reload" style="${place('reload')}">
        <span>R</span>
      </button>

      <div class="hud-floating hud-weapon-bar" style="${place('weaponBar')}">
        <div class="hud-hp-box">
          <span class="hud-armor">🛡 <span id="hud-armor">50</span></span>
          <span>❤ <span id="hud-hp">100</span></span>
        </div>
        <div class="hud-ammo" id="hud-ammo">25 <small>/ 75</small></div>
        <button class="hud-slot-btn" id="slot-primary">1</button>
        <button class="hud-slot-btn" id="slot-secondary">2</button>
        <button class="hud-slot-btn" id="slot-melee">3</button>
      </div>

      <div class="hud-pc-hint" id="hud-pc-hint">
        ${lang === 'th' ? 'มือถือ: ลากจอเล็ง + ปุ่มยิง | PC: คลิกกลางจอเพื่อล็อกเมาส์ (WASD/Shift/Ctrl/R/Esc)' : 'Mobile: Drag to aim + claw buttons | PC: Click center for Mouse Lock (WASD/R/Esc)'}
      </div>
    `;

    this.bindControls();
  }

  updateLive(round: DrillRoundEngine, fps: number): void {
    const scoreEl = this.root.querySelector('#hud-score');
    if (scoreEl) scoreEl.textContent = round.score.toLocaleString();

    const killsEl = this.root.querySelector('#hud-kills');
    if (killsEl) {
      killsEl.textContent =
        round.targetKillGoal > 0 ? `${round.kills}/${round.targetKillGoal}` : String(round.kills);
    }

    const timeEl = this.root.querySelector('#hud-time');
    if (timeEl) {
      const rem = round.duration > 0 ? Math.max(0, round.duration - round.elapsed) : round.elapsed;
      const mins = Math.floor(rem / 60);
      const secs = Math.floor(rem % 60);
      timeEl.textContent = `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
    }

    const flashPill = this.root.querySelector('#hud-flash-pill');
    if (flashPill) {
      flashPill.classList.toggle('hidden', !round.entry.scene.doc.rules.antiFlash);
      const dodgeEl = this.root.querySelector('#hud-dodge');
      if (dodgeEl) dodgeEl.textContent = String(round.flashesDodged);
    }

    const hpEl = this.root.querySelector('#hud-hp');
    if (hpEl) hpEl.textContent = String(Math.ceil(round.playerHp));
    const armorEl = this.root.querySelector('#hud-armor');
    if (armorEl) armorEl.textContent = String(Math.ceil(round.playerArmor));

    const spec = WEAPON_SPECS[round.weapon.weaponId];
    const ammoEl = this.root.querySelector('#hud-ammo');
    if (ammoEl) {
      ammoEl.innerHTML = round.weapon.reloading
        ? `<span style="color:var(--val-gold);font-size:13px;">RELOAD</span>`
        : spec.slot === 'melee'
          ? `<span style="font-size:13px;">KNIFE</span>`
          : `${round.weapon.ammo} <small>/ ${spec.reserve}</small>`;
    }

    // Left fire visibility for `adsOnly` mode
    const layout = this.store.get().hudLayout;
    const fireLeft = this.root.querySelector<HTMLElement>('#hud-fire-left');
    if (fireLeft && layout.leftFireMode === 'adsOnly') {
      fireLeft.classList.toggle('hidden', round.getZoom() <= 1.01);
    }

    // Scope 2.5x / 5.0x button visibility for multi-zoom snipers
    const scopeBtn = this.root.querySelector<HTMLElement>('#hud-scope-zoom');
    if (scopeBtn) {
      const hasMultiZoom = spec.zoomLevels.length > 1;
      scopeBtn.classList.toggle('hidden', !hasMultiZoom);
      const zl = this.root.querySelector('#hud-zoom-label');
      if (zl) zl.textContent = `${round.getZoom() >= 4.5 ? '5.0X' : '2.5X'}`;
    }

    // Slot active states
    this.root.querySelector('#slot-primary')?.classList.toggle('active', spec.slot === 'primary');
    this.root.querySelector('#slot-secondary')?.classList.toggle('active', spec.slot === 'secondary');
    this.root.querySelector('#slot-melee')?.classList.toggle('active', spec.slot === 'melee');
    this.root.querySelector('#hud-walk')?.classList.toggle('active', this.input.isWalkToggled());
    this.root.querySelector('#hud-ads')?.classList.toggle('active', round.getZoom() > 1.01);

    const fpsEl = this.root.querySelector('#hud-fps');
    if (fpsEl) fpsEl.textContent = `${Math.round(fps)} FPS`;

    const pcHint = this.root.querySelector('#hud-pc-hint');
    if (pcHint) pcHint.classList.toggle('hidden', this.input.isPointerLocked());

    this.drawMinimap(round);
    this.drawErrorGraph(round);
  }

  private drawMinimap(round: DrillRoundEngine): void {
    const canvas = this.root.querySelector<HTMLCanvasElement>('#hud-minimap-canvas');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    const cx = w * 0.5;
    const cy = h * 0.5;
    const scale = w / Math.max(round.arenaHalfW * 2.2, round.arenaHalfD * 2.2);
    const rotate = this.store.get().basic.rotatingMinimap;

    ctx.clearRect(0, 0, w, h);
    ctx.save();
    ctx.translate(cx, cy);
    if (rotate) {
      ctx.rotate(round.yaw);
    }

    const px = round.motion.position.x;
    const pz = round.motion.position.z;

    // Arena walls
    ctx.fillStyle = 'rgba(236, 232, 225, 0.25)';
    for (const box of round.walls) {
      const bx = (box.minX - px) * scale;
      const bz = (box.minZ - pz) * scale;
      const bw = (box.maxX - box.minX) * scale;
      const bd = (box.maxZ - box.minZ) * scale;
      ctx.fillRect(bx, bz, bw, bd);
    }

    // Bots
    ctx.fillStyle = '#ff4655';
    for (const bot of round.bots) {
      if (!bot.alive) continue;
      const bx = (bot.position.x - px) * scale;
      const bz = (bot.position.z - pz) * scale;
      ctx.beginPath();
      ctx.arc(bx, bz, 3.2, 0, Math.PI * 2);
      ctx.fill();
    }

    // Player FOV cone
    ctx.save();
    if (!rotate) ctx.rotate(-round.yaw);
    ctx.fillStyle = 'rgba(24, 226, 181, 0.2)';
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, 26, -Math.PI * 0.5 - 0.6, -Math.PI * 0.5 + 0.6);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    // Player dot
    ctx.fillStyle = '#18e2b5';
    ctx.beginPath();
    ctx.arc(0, 0, 3.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  private drawErrorGraph(round: DrillRoundEngine): void {
    const mode = this.store.get().basic.errorGraphMode;
    if (mode === 'off') return;
    const canvas = this.root.querySelector<HTMLCanvasElement>('#hud-error-canvas');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    // Baseline
    ctx.fillStyle = 'rgba(255,255,255,0.08)';
    ctx.fillRect(0, h - 1, w, 1);

    const recent = round.shotsLog.slice(-28);
    if (mode === 'numbers') {
      const last = recent[recent.length - 1];
      ctx.fillStyle = '#ece8e1';
      ctx.font = 'bold 11px ui-monospace, monospace';
      ctx.fillText(
        last
          ? `M:${last.movementErrorDeg.toFixed(1)}° F:${last.firingErrorDeg.toFixed(1)}°`
          : 'M:0.0° F:0.0°',
        4,
        22,
      );
      return;
    }

    const barW = Math.max(3, Math.floor(w / 28) - 1);
    recent.forEach((shot, idx) => {
      const x = idx * (barW + 1);
      const fireH = Math.min(h, (shot.firingErrorDeg / 5.5) * h);
      const moveH = Math.min(h - fireH, (shot.movementErrorDeg / 5.5) * h);

      // Firing error (orange) at bottom, movement error (blue) stacked on top — VALORANT convention
      ctx.fillStyle = '#f97316';
      ctx.fillRect(x, h - fireH, barW, fireH);
      if (moveH > 0.5) {
        ctx.fillStyle = '#38bdf8';
        ctx.fillRect(x, h - fireH - moveH, barW, moveH);
      }
    });
  }

  private bindControls(): void {
    const layout = this.store.get().hudLayout;

    // Top-right utilities
    this.root.querySelector('#hud-btn-exit')?.addEventListener('click', () => this.callbacks.onExit());
    this.root.querySelector('#hud-btn-restart')?.addEventListener('click', () => this.callbacks.onRestart());
    this.root.querySelector('#hud-btn-settings')?.addEventListener('click', () => this.callbacks.onOpenSettings());
    this.root.querySelector('#hud-btn-weapon')?.addEventListener('click', () => {
      this.weaponDrawerOpen = !this.weaponDrawerOpen;
      this.renderLayout();
    });
    this.root.querySelectorAll<HTMLButtonElement>('[data-pick-weapon]').forEach((b) => {
      b.onclick = () => {
        const wid = b.dataset.pickWeapon as WeaponId;
        if (WEAPON_SPECS[wid].slot === 'primary') this.primaryWeapon = wid;
        else if (WEAPON_SPECS[wid].slot === 'secondary') this.secondaryWeapon = wid;
        this.weaponDrawerOpen = false;
        this.callbacks.onWeaponChange(wid);
        this.renderLayout();
      };
    });

    // Weapon slots
    this.root.querySelector('#slot-primary')?.addEventListener('click', () => this.callbacks.onWeaponChange(this.primaryWeapon));
    this.root.querySelector('#slot-secondary')?.addEventListener('click', () => this.callbacks.onWeaponChange(this.secondaryWeapon));
    this.root.querySelector('#slot-melee')?.addEventListener('click', () => this.callbacks.onWeaponChange('melee'));

    // Full-screen touch aim layer (also handles Left-Half joystick mode & Desktop pointer lock)
    const aimLayer = this.root.querySelector<HTMLElement>('#aim-touch-layer');
    if (aimLayer) {
      aimLayer.onpointerdown = (e) => {
        if (e.pointerType === 'mouse') {
          this.callbacks.onRequestPointerLock();
          return;
        }
        // Top-Left Fire Zone if enabled
        if (layout.topLeftFireZone && e.clientX < window.innerWidth * 0.28 && e.clientY < window.innerHeight * 0.35) {
          this.input.setButtonState('fireLeft', true);
          aimLayer.setPointerCapture(e.pointerId);
          aimLayer.dataset.tlFirePtr = String(e.pointerId);
          return;
        }
        // Left-Half or Follow joystick mode when touching left half
        if (
          layout.joystickMode !== 'fixed' &&
          this.joyPointerId === null &&
          e.clientX < window.innerWidth * 0.45
        ) {
          this.startJoystick(e.pointerId, e.clientX, e.clientY, true);
          aimLayer.setPointerCapture(e.pointerId);
          return;
        }
        this.input.beginAimPointer(e.pointerId, e.clientX, e.clientY, 'aim');
        aimLayer.setPointerCapture(e.pointerId);
      };

      aimLayer.onpointermove = (e) => {
        if (e.pointerType === 'mouse') return;
        if (this.joyPointerId === e.pointerId) {
          this.moveJoystick(e.clientX, e.clientY);
          return;
        }
        this.input.moveAimPointer(e.pointerId, e.clientX, e.clientY);
      };

      const endAim = (e: PointerEvent) => {
        if (aimLayer.dataset.tlFirePtr === String(e.pointerId)) {
          delete aimLayer.dataset.tlFirePtr;
          this.input.setButtonState('fireLeft', false);
        }
        if (this.joyPointerId === e.pointerId) {
          this.endJoystick();
        }
        this.input.endAimPointer(e.pointerId);
      };
      aimLayer.onpointerup = endAim;
      aimLayer.onpointercancel = endAim;
    }

    // Dedicated Virtual Joystick element
    const joyEl = this.root.querySelector<HTMLElement>('#hud-joystick');
    if (joyEl) {
      joyEl.onpointerdown = (e) => {
        e.stopPropagation();
        e.preventDefault();
        const rect = joyEl.getBoundingClientRect();
        this.startJoystick(e.pointerId, rect.left + rect.width * 0.5, rect.top + rect.height * 0.5, false);
        this.moveJoystick(e.clientX, e.clientY);
        joyEl.setPointerCapture(e.pointerId);
      };
      joyEl.onpointermove = (e) => {
        if (this.joyPointerId !== e.pointerId) return;
        this.moveJoystick(e.clientX, e.clientY);
      };
      const endJoy = (e: PointerEvent) => {
        if (this.joyPointerId === e.pointerId) this.endJoystick();
      };
      joyEl.onpointerup = endJoy;
      joyEl.onpointercancel = endJoy;
    }

    // Right Fire Button — supports Drag-to-Aim while holding!
    const fireRight = this.root.querySelector<HTMLElement>('#hud-fire-right');
    if (fireRight) {
      fireRight.onpointerdown = (e) => {
        e.stopPropagation();
        e.preventDefault();
        this.input.setButtonState('fireRight', true);
        this.input.beginAimPointer(e.pointerId, e.clientX, e.clientY, 'fireAim');
        fireRight.setPointerCapture(e.pointerId);
      };
      fireRight.onpointermove = (e) => {
        this.input.moveAimPointer(e.pointerId, e.clientX, e.clientY);
      };
      const endFR = (e: PointerEvent) => {
        this.input.setButtonState('fireRight', false);
        this.input.endAimPointer(e.pointerId);
      };
      fireRight.onpointerup = endFR;
      fireRight.onpointercancel = endFR;
    }

    // Left Fire Button (steady non-drag fire for claw index finger)
    const bindHoldBtn = (sel: string, btn: 'fireLeft' | 'jump' | 'crouch') => {
      const el = this.root.querySelector<HTMLElement>(sel);
      if (!el) return;
      el.onpointerdown = (e) => {
        e.stopPropagation();
        e.preventDefault();
        this.input.setButtonState(btn, true);
        el.setPointerCapture(e.pointerId);
      };
      const end = () => this.input.setButtonState(btn, false);
      el.onpointerup = end;
      el.onpointercancel = end;
    };
    bindHoldBtn('#hud-fire-left', 'fireLeft');
    bindHoldBtn('#hud-jump', 'jump');
    bindHoldBtn('#hud-crouch', 'crouch');

    this.root.querySelector('#hud-walk')?.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      this.input.setButtonState('walkToggle', true);
    });
    this.root.querySelector('#hud-ads')?.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      this.callbacks.onAdsToggle();
    });
    this.root.querySelector('#hud-scope-zoom')?.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      this.callbacks.onScopeCycle();
    });
    this.root.querySelector('#hud-reload')?.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      this.callbacks.onReload();
    });
  }

  private startJoystick(pointerId: number, originX: number, originY: number, reposition: boolean): void {
    this.joyPointerId = pointerId;
    this.joyOriginX = originX;
    this.joyOriginY = originY;
    if (reposition) {
      const joyEl = this.root.querySelector<HTMLElement>('#hud-joystick');
      if (joyEl) {
        joyEl.style.left = `${originX}px`;
        joyEl.style.top = `${originY}px`;
      }
    }
  }

  private moveJoystick(clientX: number, clientY: number): void {
    const maxR = 46;
    const dx = clientX - this.joyOriginX;
    const dy = clientY - this.joyOriginY;
    const dist = Math.hypot(dx, dy);
    const clamped = Math.min(maxR, dist);
    const angle = Math.atan2(dy, dx);
    const kx = Math.cos(angle) * clamped;
    const ky = Math.sin(angle) * clamped;

    const knob = this.root.querySelector<HTMLElement>('#hud-joy-knob');
    if (knob) {
      knob.style.transform = `translate(calc(-50% + ${kx}px), calc(-50% + ${ky}px))`;
    }

    const norm = clamped / maxR;
    const right = (kx / maxR);
    const forward = -(ky / maxR);
    // Inner 52% ring auto-walks (like VALORANT Mobile joystick walk zone)
    const autoWalk = norm > 0.12 && norm < 0.52;
    this.input.setJoystick(right, forward, autoWalk);
  }

  private endJoystick(): void {
    this.joyPointerId = null;
    this.input.setJoystick(0, 0, false);
    const knob = this.root.querySelector<HTMLElement>('#hud-joy-knob');
    if (knob) knob.style.transform = 'translate(-50%, -50%)';
    // Snap joystick back to layout slot if it moved in follow/leftHalf mode
    const c = this.store.get().hudLayout.controls.joystick;
    const joyEl = this.root.querySelector<HTMLElement>('#hud-joystick');
    if (joyEl) {
      joyEl.style.left = `${c.x * 100}%`;
      joyEl.style.top = `${c.y * 100}%`;
    }
  }
}
