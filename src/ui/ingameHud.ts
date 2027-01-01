import type { UnifiedInputController } from '@input/controller';
import { nativeDevice } from '@input/nativeDevice';
import { isIosBrowserTab, isWebFullscreenSupported } from '@input/webFullscreen';
import type { DrillRoundEngine } from '@sim/round';
import { PLAYABLE_WEAPONS, WEAPON_SPECS } from '@sim/rulesets/weapons';
import type { WeaponId } from '@sim/types';
import type { SettingsStore } from '@state/settings';
import { ICONS } from './icons';

export interface InGameHudCallbacks {
  onExit: () => void;
  onRestart: () => void;
  onOpenSettings: () => void;
  onWeaponChange: (w: WeaponId) => void;
  onAdsToggle: () => void;
  onScopeCycle: () => void;
  onReload: () => void;
  onRequestPointerLock: () => void;
  onHapticTap?: () => void;
  onToggleFullscreen?: () => void;
  onToggleGyroTouchLock?: () => void;
}

type PointerRole = 'joystick' | 'aim' | 'fireRight' | 'fireLeft' | 'jump' | 'crouch' | 'defuse';

/**
 * VALORANT Mobile Iconographic Multi-Touch In-Game HUD
 * - ZERO emojis — sharp inline SVG iconography throughout
 * - Automatically hides Joystick / Walk / Jump / Crouch on Stationary (`!playerMovable`) drills
 * - Non-linear crisp mobile joystick (14% deadzone, 52% full run ramp) with directional ring glow
 * - Live Counter-Strafe Deadzone accuracy pill, live FPS + ms telemetry & VALORANT-style Kill Banner
 * - Global `window` pointer tracking by pointerId + deferred `onUtilTap` for Android WebView reliability
 */
export class InGameHudView {
  private root: HTMLElement;
  private store: SettingsStore;
  private input: UnifiedInputController;
  private callbacks: InGameHudCallbacks;

  private active = false;
  private playerMovable = true;
  private warmupBadge = '';
  private weaponDrawerOpen = false;
  private primaryWeapon: WeaponId = 'vandal';
  private secondaryWeapon: WeaponId = 'classic';
  private killBannerTimer: number | null = null;
  private deadzoneFlashUntil = 0;
  private lastTelemetryUpdateMs = 0;
  private lastMinimapMs = 0;
  private lastErrorGraphMs = 0;
  private lastShotCount = -1;
  private lastAmmoKey = '';
  private lastHpText = '';
  private lastArmorText = '';
  private lastSpikeText = '';
  private lastRhythmText = '';
  private lastVanishText = '';
  private lastGyroText = '';
  private lastCourseText = '';
  private lastDefuseKey = '';

  private pointers = new Map<number, PointerRole>();
  private pendingUtilTap: { pointerId: number; el: HTMLElement; action: () => void } | null = null;
  private joyPointerId: number | null = null;
  private joyOriginX = 0;
  private joyOriginY = 0;

  private onWinPointerMoveBound: (e: PointerEvent) => void;
  private onWinPointerUpBound: (e: PointerEvent) => void;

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

    this.onWinPointerMoveBound = this.handleWindowPointerMove.bind(this);
    this.onWinPointerUpBound = this.handleWindowPointerUp.bind(this);
  }

  show(initialWeapon: WeaponId, movable = true, warmupBadge = ''): void {
    const spec = WEAPON_SPECS[initialWeapon];
    if (spec.slot === 'primary') this.primaryWeapon = initialWeapon;
    else if (spec.slot === 'secondary') this.secondaryWeapon = initialWeapon;
    this.playerMovable = movable;
    this.warmupBadge = warmupBadge;
    this.weaponDrawerOpen = false;
    this.active = true;
    this.lastAmmoKey = '';
    this.lastHpText = '';
    this.lastArmorText = '';
    this.lastSpikeText = '';
    this.lastRhythmText = '';
    this.lastVanishText = '';
    this.lastGyroText = '';
    this.lastCourseText = '';
    this.lastDefuseKey = '';
    this.lastShotCount = -1;
    this.clearPointers();
    this.root.classList.remove('hidden');
    window.addEventListener('pointermove', this.onWinPointerMoveBound, { passive: false });
    window.addEventListener('pointerup', this.onWinPointerUpBound, { passive: false });
    window.addEventListener('pointercancel', this.onWinPointerUpBound, { passive: false });
    this.renderLayout();
  }

  hide(): void {
    this.active = false;
    this.weaponDrawerOpen = false;
    if (this.killBannerTimer !== null) {
      window.clearTimeout(this.killBannerTimer);
      this.killBannerTimer = null;
    }
    this.clearPointers();
    window.removeEventListener('pointermove', this.onWinPointerMoveBound);
    window.removeEventListener('pointerup', this.onWinPointerUpBound);
    window.removeEventListener('pointercancel', this.onWinPointerUpBound);
    this.root.classList.add('hidden');
  }

  triggerKillBanner(streak: number, headshot: boolean, deadzoneBonus = false): void {
    const banner = this.root.querySelector<HTMLElement>('#hud-kill-banner');
    if (!banner) return;
    if (this.killBannerTimer !== null) {
      window.clearTimeout(this.killBannerTimer);
    }

    const showDz = deadzoneBonus || performance.now() < this.deadzoneFlashUntil;
    const pips = Array.from({ length: 5 }, (_, i) => {
      const lit = i < Math.max(1, Math.min(5, streak));
      return `<span class="kb-pip ${lit ? 'lit' : ''} ${headshot && lit ? 'hs' : ''}"></span>`;
    }).join('');

    banner.className = `hud-kill-banner ${headshot ? 'hs' : ''}`;
    banner.innerHTML = `
      <div class="kb-crest">
        <div class="kb-diamond">${headshot ? ICONS.headshotCrown : ICONS.skull}</div>
      </div>
      <div class="kb-pips">${pips}</div>
      ${showDz ? `<div class="kb-bonus">DEADZONE +50</div>` : ''}
    `;
    // Force animation restart for consecutive rapid kills
    void banner.offsetWidth;
    banner.classList.add('play');

    this.killBannerTimer = window.setTimeout(() => {
      banner.classList.add('hidden');
      banner.classList.remove('play');
      this.killBannerTimer = null;
    }, 1550);
  }

  triggerDeadzoneBadge(): void {
    this.deadzoneFlashUntil = performance.now() + 900;
  }

  private clearPointers(): void {
    this.pointers.clear();
    this.pendingUtilTap = null;
    this.joyPointerId = null;
    this.input.setJoystick(0, 0);
    this.input.setButtonState('fireLeft', false);
    this.input.setButtonState('fireRight', false);
    this.input.setButtonState('jump', false);
    this.input.setButtonState('crouch', false);
    this.input.setButtonState('defuse', false);
  }

  renderLayout(): void {
    const settings = this.store.get();
    const lang = settings.basic.language;
    const layout = settings.hudLayout;
    const c = layout.controls;
    const moveCls = this.playerMovable ? '' : 'hidden';

    const place = (id: keyof typeof c) => {
      const p = c[id];
      return `left:${p.x * 100}%;top:${p.y * 100}%;transform:translate(-50%,-50%) scale(${p.size / 100});opacity:${p.opacity / 100};`;
    };

    this.root.innerHTML = `
      <div class="aim-touch-layer" id="aim-touch-layer"></div>

      <div class="hud-top-center">
        ${this.warmupBadge ? `<div class="hud-stat-pill hud-warmup-pill" id="hud-warmup-pill">${this.warmupBadge}</div>` : ''}
        <div class="hud-stat-pill">SCORE <span id="hud-score">0</span></div>
        <div class="hud-stat-pill"><span id="hud-kills-label">KILLS</span> <span id="hud-kills">0</span></div>
        <div class="hud-stat-pill">TIME <span id="hud-time">00:00</span></div>
        ${
          this.playerMovable
            ? `<div class="hud-stat-pill hud-dz-pill accurate" id="hud-deadzone-pill"><span class="dz-dot"></span><span id="hud-deadzone-lbl">ACCURATE</span></div>`
            : `<div class="hud-stat-pill hud-lock-pill">${ICONS.aimLock}<span>AIM LOCK</span></div>`
        }
        <div class="hud-stat-pill hidden" id="hud-course-pill" style="color:#facc15;border-color:rgba(250,204,21,0.5);"><span id="hud-course-val">CLEAR 0/6</span></div>
        <div class="hud-stat-pill hidden" id="hud-spike-pill" style="color:var(--val-red);border-color:rgba(255,70,85,0.5);">${ICONS.spikeIcon}<span id="hud-spike-val">SPIKE 45.0s</span></div>
        <div class="hud-stat-pill hidden" id="hud-rhythm-pill" style="color:#c084fc;border-color:rgba(192,132,252,0.5);"><span class="rhythm-dot" id="hud-rhythm-dot"></span><span id="hud-rhythm-val">120 BPM</span></div>
        <div class="hud-stat-pill hidden" id="hud-vanish-pill" style="color:var(--val-gold);">ESCAPED <span id="hud-vanish-val">0</span></div>
        <div role="button" class="hud-stat-pill hidden hud-gyro-pill" id="hud-gyro-pill">${ICONS.gyroOrbit}<span id="hud-gyro-val">GYRO LOCK</span></div>
        <div class="hud-stat-pill hidden" id="hud-reaction-pill">RT <span id="hud-reaction-val">WAIT</span></div>
        <div class="hud-stat-pill hidden" id="hud-mode-pill" style="color:var(--val-cyan);">2-SHOT</div>
        <div class="hud-stat-pill hidden" id="hud-flash-pill">DODGE <span id="hud-dodge">0</span></div>
        <div class="hud-stat-pill hidden" id="hud-grace-pill" style="color:var(--val-gold);">READY</div>
        <div class="hud-stat-pill hud-fps-pill ${settings.basic.showFps ? '' : 'hidden'}" id="hud-fps-pill"><span id="hud-fps-top">60 FPS</span><small id="hud-frametime">16.7ms</small></div>
      </div>

      <div class="hud-top-right">
        ${
          !nativeDevice.isNativeAndroid() && (isWebFullscreenSupported() || isIosBrowserTab())
            ? `<div role="button" class="hud-util-btn" id="hud-btn-fullscreen" aria-label="Fullscreen">${ICONS.fullscreen}</div>`
            : ''
        }
        <div role="button" class="hud-util-btn" id="hud-btn-weapon" aria-label="Weapon">${ICONS.weaponRifle}<span>${lang === 'th' ? 'ปืน' : 'Gun'}</span></div>
        <div role="button" class="hud-util-btn" id="hud-btn-restart" aria-label="Restart">${ICONS.restart}<span>${lang === 'th' ? 'ใหม่' : 'Rst'}</span></div>
        <div role="button" class="hud-util-btn" id="hud-btn-settings" aria-label="Settings">${ICONS.settings}</div>
        <div role="button" class="hud-util-btn" id="hud-btn-exit" aria-label="Exit">${ICONS.exit}</div>
      </div>

      <div class="weapon-drawer hidden" id="weapon-drawer">
        ${PLAYABLE_WEAPONS.map(
          (wid) =>
            `<div role="button" class="btn-secondary" data-pick-weapon="${wid}" style="padding:7px 8px;text-align:left;">${WEAPON_SPECS[wid].name}</div>`,
        ).join('')}
      </div>

      <div class="hud-floating hud-minimap" style="${place('minimap')}">
        <canvas id="hud-minimap-canvas" width="108" height="108"></canvas>
      </div>

      ${
        settings.basic.errorGraphMode !== 'off'
          ? `
        <div class="hud-floating hud-error-graph" style="${place('errorGraph')}">
          <div class="hud-error-graph-title">
            <span>SHOT ERROR</span>
            <span id="hud-fps">60 FPS</span>
          </div>
          <canvas id="hud-error-canvas" width="140" height="36"></canvas>
        </div>
      `
          : ''
      }

      <div class="hud-floating hud-joystick-pad ${moveCls}" id="hud-joystick-pad" style="${place('joystick')}">
        <div class="hud-joystick" id="hud-joystick">
          <div class="hud-joy-arc" id="hud-joy-arc"></div>
          <div class="hud-joy-deadzone-ring"></div>
          <div class="hud-joy-knob" id="hud-joy-knob"></div>
        </div>
      </div>

      <div role="button" class="hud-floating hud-circle-btn fire-btn ${layout.leftFireMode === 'off' ? 'hidden' : ''}" id="hud-fire-left" style="${place('fireLeft')}" aria-label="Fire Left">
        ${ICONS.fireBullet}
      </div>

      <div role="button" class="hud-floating hud-circle-btn fire-btn" id="hud-fire-right" style="${place('fireRight')}" aria-label="Fire">
        ${ICONS.fireBullet}
      </div>

      <div role="button" class="hud-floating hud-circle-btn" id="hud-ads" style="${place('ads')}" aria-label="ADS">
        ${ICONS.adsScope}
      </div>

      <div role="button" class="hud-floating hud-circle-btn hidden" id="hud-scope-zoom" style="${place('scopeZoom')}" aria-label="Zoom">
        <span id="hud-zoom-label">2.5X</span>
      </div>

      <div role="button" class="hud-floating hud-circle-btn ${moveCls}" id="hud-jump" style="${place('jump')}" aria-label="Jump">
        ${ICONS.jumpArrow}
      </div>

      <div role="button" class="hud-floating hud-circle-btn ${moveCls}" id="hud-crouch" style="${place('crouch')}" aria-label="Crouch">
        ${ICONS.crouchMan}
      </div>

      <div role="button" class="hud-floating hud-circle-btn ${moveCls}" id="hud-walk" style="${place('walk')}" aria-label="Walk">
        ${ICONS.walkBoot}
      </div>

      <div role="button" class="hud-floating hud-circle-btn" id="hud-reload" style="${place('reload')}" aria-label="Reload">
        ${ICONS.reloadArrows}
      </div>

      <div class="hud-kill-banner hidden" id="hud-kill-banner" aria-hidden="true"></div>

      <div class="hud-defuse-panel hidden" id="hud-defuse-panel">
        <div class="hud-defuse-bait hidden" id="hud-defuse-bait"></div>
        <div class="hud-defuse-bar-wrap hidden" id="hud-defuse-bar-wrap">
          <div class="hud-defuse-fill" id="hud-defuse-fill"></div>
          <div class="hud-defuse-half-tick"></div>
          <div class="hud-defuse-label" id="hud-defuse-label">DEFUSING 0%</div>
        </div>
        <div class="hud-defuse-actions hidden" id="hud-defuse-actions">
          <div role="button" class="hud-defuse-btn" id="hud-defuse-hold" aria-label="Hold to Defuse">
            ${ICONS.spikeIcon}<span>${lang === 'th' ? 'กู้ SPIKE (ค้าง)' : 'DEFUSE (HOLD)'}</span>
          </div>
          <div role="button" class="hud-defuse-btn tap-btn" id="hud-defuse-tap" aria-label="Tap Fake Defuse">
            <span>${lang === 'th' ? 'TAP หลอกเสียง' : 'TAP FAKE'}</span>
          </div>
        </div>
        <div class="hud-defuse-dist hidden" id="hud-defuse-dist">SPIKE 0.0m</div>
      </div>

      <div class="hud-floating hud-weapon-bar" style="${place('weaponBar')}">
        <div class="hud-hp-box">
          <span class="hud-armor inline-ico">${ICONS.shield}<span id="hud-armor">50</span></span>
          <span class="inline-ico">${ICONS.heart}<span id="hud-hp">100</span></span>
        </div>
        <div class="hud-ammo" id="hud-ammo">25 <small>/ 75</small></div>
        <div role="button" class="hud-slot-btn" id="slot-primary">1</div>
        <div role="button" class="hud-slot-btn" id="slot-secondary">2</div>
        <div role="button" class="hud-slot-btn" id="slot-melee">3</div>
      </div>

      <div class="hud-pc-hint" id="hud-pc-hint">
        ${lang === 'th' ? 'คลิกกลางจอเพื่อล็อกเมาส์ | WASD เดิน | E กู้ Spike | R รีโหลด | ESC ตั้งค่า' : 'Click center for Mouse Lock | WASD Move | E Defuse | R Reload | ESC Settings'}
      </div>
    `;

    this.bindControls();
  }

  updateLive(round: DrillRoundEngine, fps: number, frameTimeMs?: number): void {
    const scoreEl = this.root.querySelector('#hud-score');
    if (scoreEl) scoreEl.textContent = round.score.toLocaleString();

    const killsLbl = this.root.querySelector('#hud-kills-label');
    const killsEl = this.root.querySelector('#hud-kills');
    if (round.isReactionMode) {
      if (killsLbl) killsLbl.textContent = 'TRIAL';
      if (killsEl) killsEl.textContent = `${round.getReactionTrialsCompleted()}/${round.reactionTrialsTotal}`;
    } else {
      if (killsLbl) killsLbl.textContent = 'KILLS';
      if (killsEl) {
        killsEl.textContent =
          round.targetKillGoal > 0 ? `${round.kills}/${round.targetKillGoal}` : String(round.kills);
      }
    }

    const timeEl = this.root.querySelector('#hud-time');
    if (timeEl) {
      const rem = round.duration > 0 ? Math.max(0, round.duration - round.elapsed) : round.elapsed;
      const mins = Math.floor(rem / 60);
      const secs = Math.floor(rem % 60);
      timeEl.textContent = `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
    }

    // Live Counter-Strafe Deadzone feedback
    const dzPill = this.root.querySelector<HTMLElement>('#hud-deadzone-pill');
    const dzLbl = this.root.querySelector<HTMLElement>('#hud-deadzone-lbl');
    if (dzPill && dzLbl) {
      const accurate = round.isDeadzoneAccurate();
      dzPill.classList.toggle('accurate', accurate);
      dzPill.classList.toggle('moving', !accurate);
      dzLbl.textContent = accurate ? 'DEADZONE' : 'MOVING';
    }

    const reactPill = this.root.querySelector<HTMLElement>('#hud-reaction-pill');
    const reactVal = this.root.querySelector<HTMLElement>('#hud-reaction-val');
    if (reactPill && reactVal) {
      reactPill.classList.toggle('hidden', !round.isReactionMode);
      if (round.isReactionMode) {
        if (round.reactionState === 'hit') {
          reactVal.textContent = `${round.lastReactionMs}ms`;
          reactVal.style.color = '#18e2b5';
        } else if (round.reactionState === 'early') {
          reactVal.textContent = 'EARLY';
          reactVal.style.color = '#f97316';
        } else if (round.reactionState === 'miss') {
          reactVal.textContent = `>${round.lastReactionMs}ms`;
          reactVal.style.color = '#ff4655';
        } else if (round.reactionState === 'active') {
          reactVal.textContent = 'FIRE';
          reactVal.style.color = '#facc15';
        } else {
          reactVal.textContent = `HOLD ${Math.round(round.reactionWindowSec * 1000)}ms`;
          reactVal.style.color = '#94a3b8';
        }
      }
    }

    const modePill = this.root.querySelector<HTMLElement>('#hud-mode-pill');
    if (modePill) {
      const showDouble = round.requiredHitsToKill > 1;
      modePill.classList.toggle('hidden', !showDouble);
      if (showDouble) modePill.textContent = `${round.requiredHitsToKill}-SHOT`;
    }

    const coursePill = this.root.querySelector<HTMLElement>('#hud-course-pill');
    if (coursePill) {
      const hasCourse = round.isClearCourse && round.clearCourseTotalTargets > 0;
      coursePill.classList.toggle('hidden', !hasCourse);
      if (hasCourse) {
        const aliveCount = round.bots.filter((b) => b.alive).length;
        const cleared = Math.max(0, round.clearCourseTotalTargets - aliveCount);
        const nextCallout = round.getNextCourseCallout();
        const cTxt = nextCallout
          ? `CLEAR ${cleared}/${round.clearCourseTotalTargets} • ${nextCallout}`
          : `CLEAR ${cleared}/${round.clearCourseTotalTargets}`;
        if (cTxt !== this.lastCourseText) {
          this.lastCourseText = cTxt;
          const cv = this.root.querySelector('#hud-course-val');
          if (cv) cv.textContent = cTxt;
        }
      }
    }

    const spikePill = this.root.querySelector<HTMLElement>('#hud-spike-pill');
    if (spikePill) {
      const hasSpike = round.spikeMode !== null;
      spikePill.classList.toggle('hidden', !hasSpike);
      if (hasSpike) {
        const halfTag = round.spikeHalfDefused ? ' • HALF' : '';
        const spikeTxt =
          round.spikeState === 'defusing'
            ? `DEFUSING ${Math.round(round.spikeDefuseProgress * 100)}%${halfTag}`
            : round.spikeMode === 'retake'
              ? `SPIKE ${round.spikeTimer.toFixed(1)}s • ${round.getSpikeDefendersLeft()} LEFT${halfTag}`
              : `DEFEND ${round.spikeTimer.toFixed(1)}s`;
        if (spikeTxt !== this.lastSpikeText) {
          this.lastSpikeText = spikeTxt;
          const sv = this.root.querySelector('#hud-spike-val');
          if (sv) sv.textContent = spikeTxt;
          spikePill.style.color = round.spikeState === 'defusing' ? '#18e2b5' : round.spikeTimer <= 10 ? '#ff4655' : '#facc15';
        }
      }
    }

    const defusePanel = this.root.querySelector<HTMLElement>('#hud-defuse-panel');
    if (defusePanel) {
      const showRetakePanel =
        round.spikeMode === 'retake' && (round.spikeState === 'active' || round.spikeState === 'defusing');
      defusePanel.classList.toggle('hidden', !showRetakePanel);
      if (showRetakePanel) {
        const inRange = round.isPlayerInSpikeRange();
        const dist = round.getDistanceToSpike();
        const pct = Math.round(round.spikeDefuseProgress * 100);
        const cleared = round.getSpikeDefendersLeft() <= 0 && round.bots.length === 0;
        const defuseKey = `${inRange ? 1 : 0}|${round.spikeState}|${round.spikeIsPlayerDefusing ? 1 : 0}|${round.spikeHalfDefused ? 1 : 0}|${pct}|${round.spikeBaitedBots}|${dist.toFixed(1)}|${cleared ? 1 : 0}`;
        if (defuseKey !== this.lastDefuseKey) {
          this.lastDefuseKey = defuseKey;
          const barWrap = this.root.querySelector<HTMLElement>('#hud-defuse-bar-wrap');
          const fill = this.root.querySelector<HTMLElement>('#hud-defuse-fill');
          const lbl = this.root.querySelector<HTMLElement>('#hud-defuse-label');
          const actions = this.root.querySelector<HTMLElement>('#hud-defuse-actions');
          const holdBtn = this.root.querySelector<HTMLElement>('#hud-defuse-hold');
          const tapBtn = this.root.querySelector<HTMLElement>('#hud-defuse-tap');
          const distEl = this.root.querySelector<HTMLElement>('#hud-defuse-dist');
          const baitEl = this.root.querySelector<HTMLElement>('#hud-defuse-bait');

          const showBar = round.spikeState === 'defusing' || round.spikeHalfDefused;
          barWrap?.classList.toggle('hidden', !showBar);
          if (fill) {
            fill.style.width = `${Math.max(0, Math.min(100, pct))}%`;
            fill.classList.toggle('half', round.spikeHalfDefused);
          }
          if (lbl) {
            lbl.textContent =
              round.spikeState === 'defusing'
                ? `DEFUSING ${pct}%${round.spikeHalfDefused ? ' (HALF)' : ''}`
                : `HALF LOCKED 50%`;
          }

          const showActions = inRange && !cleared;
          actions?.classList.toggle('hidden', !showActions);
          holdBtn?.classList.toggle('holding', round.spikeIsPlayerDefusing);
          tapBtn?.classList.toggle('hidden', cleared);

          if (distEl) {
            distEl.classList.toggle('hidden', inRange || cleared);
            if (!inRange && !cleared) {
              const isTh = this.store.get().basic.language === 'th';
              distEl.textContent = isTh ? `SPIKE ${dist.toFixed(1)}m (เข้าใกล้เพื่อกู้/Tap)` : `SPIKE ${dist.toFixed(1)}m`;
            }
          }

          if (baitEl) {
            baitEl.classList.toggle('hidden', round.spikeBaitedBots <= 0);
            if (round.spikeBaitedBots > 0) {
              const isTh = this.store.get().basic.language === 'th';
              baitEl.textContent = isTh
                ? `BAITED • บอท ${round.spikeBaitedBots} ตัวกำลังพีคเช็กเสียง`
                : `BAITED • ${round.spikeBaitedBots} DEFENDER(S) PEEKING`;
            }
          }
        }
      }
    }

    const rhythmPill = this.root.querySelector<HTMLElement>('#hud-rhythm-pill');
    if (rhythmPill) {
      const hasRhythm = round.rhythmBpm > 0;
      rhythmPill.classList.toggle('hidden', !hasRhythm);
      if (hasRhythm) {
        const pct =
          round.rhythmTotalHits > 0
            ? Math.round((round.rhythmOnBeatHits / round.rhythmTotalHits) * 100)
            : 0;
        const rTxt = `${round.rhythmBpm} BPM${round.rhythmTotalHits > 0 ? ` • ${pct}%` : ''}`;
        if (rTxt !== this.lastRhythmText) {
          this.lastRhythmText = rTxt;
          const rv = this.root.querySelector('#hud-rhythm-val');
          if (rv) rv.textContent = rTxt;
        }
        const dot = this.root.querySelector<HTMLElement>('#hud-rhythm-dot');
        if (dot) {
          const s = (0.85 + round.rhythmBeatPulse * 0.55).toFixed(2);
          dot.style.transform = `scale(${s})`;
          dot.style.opacity = (0.4 + round.rhythmBeatPulse * 0.6).toFixed(2);
        }
      }
    }

    const vanishPill = this.root.querySelector<HTMLElement>('#hud-vanish-pill');
    if (vanishPill) {
      vanishPill.classList.toggle('hidden', !round.isMissVanishMode);
      if (round.isMissVanishMode) {
        const vTxt = String(round.vanishMisses);
        if (vTxt !== this.lastVanishText) {
          this.lastVanishText = vTxt;
          const vv = this.root.querySelector('#hud-vanish-val');
          if (vv) vv.textContent = vTxt;
        }
      }
    }

    const gyroPill = this.root.querySelector<HTMLElement>('#hud-gyro-pill');
    if (gyroPill) {
      gyroPill.classList.toggle('hidden', !round.isGyroOnlyMode);
      if (round.isGyroOnlyMode) {
        const gTxt = round.gyroTouchLock ? 'GYRO LOCK (TAP)' : 'GYRO + TOUCH 15%';
        if (gTxt !== this.lastGyroText) {
          this.lastGyroText = gTxt;
          const gv = this.root.querySelector('#hud-gyro-val');
          if (gv) gv.textContent = gTxt;
          gyroPill.style.color = round.gyroTouchLock ? '#22d3ee' : '#facc15';
        }
      }
    }

    const flashPill = this.root.querySelector('#hud-flash-pill');
    if (flashPill) {
      flashPill.classList.toggle('hidden', !round.entry.scene.doc.rules.antiFlash);
      const dodgeEl = this.root.querySelector('#hud-dodge');
      if (dodgeEl) dodgeEl.textContent = String(round.flashesDodged);
    }

    const gracePill = this.root.querySelector('#hud-grace-pill');
    if (gracePill) {
      gracePill.classList.toggle('hidden', round.isReactionMode || round.rank === 'off' || round.elapsed >= 1.5);
    }

    const hpText = round.playerInvincible ? '∞' : String(Math.ceil(round.playerHp));
    if (hpText !== this.lastHpText) {
      this.lastHpText = hpText;
      const hpEl = this.root.querySelector('#hud-hp');
      if (hpEl) hpEl.textContent = hpText;
    }
    const armorText = round.playerInvincible ? '∞' : String(Math.ceil(round.playerArmor));
    if (armorText !== this.lastArmorText) {
      this.lastArmorText = armorText;
      const armorEl = this.root.querySelector('#hud-armor');
      if (armorEl) armorEl.textContent = armorText;
    }

    const spec = WEAPON_SPECS[round.weapon.weaponId];
    const ammoKey = round.weapon.reloading
      ? 'reload'
      : spec.slot === 'melee'
        ? 'knife'
        : `${round.weapon.ammo}|${round.infiniteAmmo ? 'i' : spec.reserve}`;
    if (ammoKey !== this.lastAmmoKey) {
      this.lastAmmoKey = ammoKey;
      const ammoEl = this.root.querySelector('#hud-ammo');
      if (ammoEl) {
        if (round.weapon.reloading) {
          ammoEl.innerHTML = `<span style="color:var(--val-gold);font-size:13px;">RELOAD</span>`;
        } else if (spec.slot === 'melee') {
          ammoEl.innerHTML = `<span style="font-size:13px;">KNIFE</span>`;
        } else if (round.infiniteAmmo) {
          ammoEl.innerHTML = `${round.weapon.ammo} <small style="color:var(--val-cyan);">∞</small>`;
        } else {
          ammoEl.innerHTML = `${round.weapon.ammo} <small>/ ${spec.reserve}</small>`;
        }
      }
    }

    // Left fire visibility for `adsOnly` mode
    const settings = this.store.get();
    const layout = settings.hudLayout;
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

    // Slot & toggle active states
    this.root.querySelector('#slot-primary')?.classList.toggle('active', spec.slot === 'primary');
    this.root.querySelector('#slot-secondary')?.classList.toggle('active', spec.slot === 'secondary');
    this.root.querySelector('#slot-melee')?.classList.toggle('active', spec.slot === 'melee');
    this.root.querySelector('#hud-walk')?.classList.toggle('active', this.input.isWalkToggled());
    this.root.querySelector('#hud-ads')?.classList.toggle('active', round.getZoom() > 1.01);

    // Live FPS + Frame-Time (ms) telemetry updated at ~5.5Hz for clean readability
    const fpsPill = this.root.querySelector<HTMLElement>('#hud-fps-pill');
    if (fpsPill) {
      fpsPill.classList.toggle('hidden', !settings.basic.showFps);
    }
    const nowMs = performance.now();
    if (nowMs - this.lastTelemetryUpdateMs >= 180) {
      this.lastTelemetryUpdateMs = nowMs;
      const roundedFps = Math.max(1, Math.round(fps));
      const ms = frameTimeMs ?? 1000 / Math.max(1, fps);
      const fpsEl = this.root.querySelector('#hud-fps');
      if (fpsEl) fpsEl.textContent = `${roundedFps} FPS`;
      const fpsTopEl = this.root.querySelector('#hud-fps-top');
      if (fpsTopEl) fpsTopEl.textContent = `${roundedFps} FPS`;
      const ftEl = this.root.querySelector('#hud-frametime');
      if (ftEl) ftEl.textContent = `${ms.toFixed(1)}ms`;
    }

    const pcHint = this.root.querySelector('#hud-pc-hint');
    if (pcHint) pcHint.classList.toggle('hidden', this.input.isPointerLocked());

    // Throttle 2D Canvas widgets to reduce CPU/compositor stalls during rapid fire
    if (nowMs - this.lastMinimapMs >= 50) {
      this.lastMinimapMs = nowMs;
      this.drawMinimap(round);
    }
    if (round.shotsLog.length !== this.lastShotCount || nowMs - this.lastErrorGraphMs >= 90) {
      this.lastShotCount = round.shotsLog.length;
      this.lastErrorGraphMs = nowMs;
      this.drawErrorGraph(round);
    }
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
    if (rotate) ctx.rotate(round.yaw);

    const px = round.motion.position.x;
    const pz = round.motion.position.z;

    for (const box of round.walls) {
      if (box.minY >= 3.0) continue; // Skip archway lintels & roof beams so doorways stay clearly open
      const bx = (box.minX - px) * scale;
      const bz = (box.minZ - pz) * scale;
      const bw = (box.maxX - box.minX) * scale;
      const bd = (box.maxZ - box.minZ) * scale;
      if (box.minY >= 2.0) {
        // Elevated platform (e.g. Ascent A-Heaven) rendered as subtle warm tint + border
        ctx.fillStyle = 'rgba(250, 204, 21, 0.12)';
        ctx.fillRect(bx, bz, bw, bd);
        ctx.strokeStyle = 'rgba(250, 204, 21, 0.4)';
        ctx.lineWidth = 1;
        ctx.strokeRect(bx, bz, bw, bd);
      } else {
        ctx.fillStyle = 'rgba(236, 232, 225, 0.28)';
        ctx.fillRect(bx, bz, bw, bd);
      }
    }

    ctx.fillStyle = '#ff4655';
    for (const bot of round.bots) {
      if (!bot.alive) continue;
      const bx = (bot.position.x - px) * scale;
      const bz = (bot.position.z - pz) * scale;
      ctx.beginPath();
      ctx.arc(bx, bz, 3.2, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.save();
    if (!rotate) ctx.rotate(-round.yaw);
    ctx.fillStyle = 'rgba(24, 226, 181, 0.2)';
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, 26, -Math.PI * 0.5 - 0.6, -Math.PI * 0.5 + 0.6);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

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

      ctx.fillStyle = '#f97316';
      ctx.fillRect(x, h - fireH, barW, fireH);
      if (moveH > 0.5) {
        ctx.fillStyle = '#38bdf8';
        ctx.fillRect(x, h - fireH - moveH, barW, moveH);
      }
    });
  }

  private handleWindowPointerMove(e: PointerEvent): void {
    if (!this.active) return;
    const role = this.pointers.get(e.pointerId);
    if (!role) return;
    e.preventDefault();

    if (role === 'joystick') {
      this.moveJoystick(e.clientX, e.clientY);
    } else if (role === 'aim' || role === 'fireRight') {
      this.input.moveAimPointer(e.pointerId, e.clientX, e.clientY);
    }
  }

  private handleWindowPointerUp(e: PointerEvent): void {
    if (!this.active) return;

    if (this.pendingUtilTap && this.pendingUtilTap.pointerId === e.pointerId) {
      const pending = this.pendingUtilTap;
      this.pendingUtilTap = null;
      if (e.type === 'pointerup') {
        const rect = pending.el.getBoundingClientRect();
        const pad = 12;
        const inside =
          e.clientX >= rect.left - pad &&
          e.clientX <= rect.right + pad &&
          e.clientY >= rect.top - pad &&
          e.clientY <= rect.bottom + pad;
        if (inside) {
          e.preventDefault();
          e.stopPropagation();
          this.callbacks.onHapticTap?.();
          window.setTimeout(pending.action, 0);
        }
      }
      return;
    }

    const role = this.pointers.get(e.pointerId);
    if (!role) return;
    this.pointers.delete(e.pointerId);

    if (role === 'joystick') {
      if (this.joyPointerId === e.pointerId) this.endJoystick();
    } else if (role === 'aim') {
      this.input.endAimPointer(e.pointerId);
    } else if (role === 'fireRight') {
      this.input.endAimPointer(e.pointerId);
      if (!this.hasPointerWithRole('fireRight')) {
        this.input.setButtonState('fireRight', false);
      }
    } else if (role === 'fireLeft') {
      if (!this.hasPointerWithRole('fireLeft')) {
        this.input.setButtonState('fireLeft', false);
      }
    } else if (role === 'jump') {
      if (!this.hasPointerWithRole('jump')) {
        this.input.setButtonState('jump', false);
      }
    } else if (role === 'crouch') {
      if (!this.hasPointerWithRole('crouch')) {
        this.input.setButtonState('crouch', false);
      }
    }
  }

  private hasPointerWithRole(role: PointerRole): boolean {
    for (const r of this.pointers.values()) {
      if (r === role) return true;
    }
    return false;
  }

  private bindControls(): void {
    const layout = this.store.get().hudLayout;

    // Immediate tap for in-game actions (never cancel active joystick!)
    const onTap = (sel: string, fn: () => void) => {
      const el = this.root.querySelector<HTMLElement>(sel);
      if (!el) return;
      el.onpointerdown = (e) => {
        e.preventDefault();
        e.stopPropagation();
        this.callbacks.onHapticTap?.();
        fn();
      };
    };

    // Deferred tap (fires after pointerup) for buttons that open/switch overlays
    const onUtilTap = (sel: string, fn: () => void) => {
      const el = this.root.querySelector<HTMLElement>(sel);
      if (!el) return;
      el.onpointerdown = (e) => {
        e.preventDefault();
        e.stopPropagation();
        this.pendingUtilTap = { pointerId: e.pointerId, el, action: fn };
      };
      el.ontouchend = (e) => {
        e.preventDefault();
      };
      el.onclick = (e) => {
        e.preventDefault();
        e.stopPropagation();
      };
    };

    onUtilTap('#hud-btn-exit', () => this.callbacks.onExit());
    onUtilTap('#hud-btn-restart', () => this.callbacks.onRestart());
    onUtilTap('#hud-btn-settings', () => this.callbacks.onOpenSettings());
    onUtilTap('#hud-btn-fullscreen', () => this.callbacks.onToggleFullscreen?.());
    onTap('#hud-gyro-pill', () => this.callbacks.onToggleGyroTouchLock?.());
    onTap('#hud-btn-weapon', () => {
      this.weaponDrawerOpen = !this.weaponDrawerOpen;
      this.root.querySelector('#weapon-drawer')?.classList.toggle('hidden', !this.weaponDrawerOpen);
    });

    this.root.querySelectorAll<HTMLElement>('[data-pick-weapon]').forEach((b) => {
      b.onpointerdown = (e) => {
        e.preventDefault();
        e.stopPropagation();
        this.callbacks.onHapticTap?.();
        const wid = b.dataset.pickWeapon as WeaponId;
        if (WEAPON_SPECS[wid].slot === 'primary') this.primaryWeapon = wid;
        else if (WEAPON_SPECS[wid].slot === 'secondary') this.secondaryWeapon = wid;
        this.weaponDrawerOpen = false;
        this.root.querySelector('#weapon-drawer')?.classList.add('hidden');
        this.callbacks.onWeaponChange(wid);
      };
    });

    onTap('#slot-primary', () => this.callbacks.onWeaponChange(this.primaryWeapon));
    onTap('#slot-secondary', () => this.callbacks.onWeaponChange(this.secondaryWeapon));
    onTap('#slot-melee', () => this.callbacks.onWeaponChange('melee'));
    onTap('#hud-walk', () => this.input.setButtonState('walkToggle', true));
    onTap('#hud-ads', () => this.callbacks.onAdsToggle());
    onTap('#hud-scope-zoom', () => this.callbacks.onScopeCycle());
    onTap('#hud-reload', () => this.callbacks.onReload());

    const aimLayer = this.root.querySelector<HTMLElement>('#aim-touch-layer');
    if (aimLayer) {
      aimLayer.onpointerdown = (e) => {
        if (e.pointerType === 'mouse') {
          this.callbacks.onRequestPointerLock();
          return;
        }
        e.preventDefault();
        if (
          layout.topLeftFireZone &&
          e.clientX < window.innerWidth * 0.28 &&
          e.clientY < window.innerHeight * 0.35
        ) {
          this.pointers.set(e.pointerId, 'fireLeft');
          this.input.setButtonState('fireLeft', true);
          return;
        }
        if (
          this.playerMovable &&
          layout.joystickMode !== 'fixed' &&
          this.joyPointerId === null &&
          e.clientX < window.innerWidth * 0.44
        ) {
          this.pointers.set(e.pointerId, 'joystick');
          this.startJoystick(e.pointerId, e.clientX, e.clientY, true);
          return;
        }
        this.pointers.set(e.pointerId, 'aim');
        this.input.beginAimPointer(e.pointerId, e.clientX, e.clientY, 'aim');
      };
    }

    const joyPad = this.root.querySelector<HTMLElement>('#hud-joystick-pad');
    if (joyPad && this.playerMovable) {
      joyPad.onpointerdown = (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (this.joyPointerId !== null) return;
        const rect = joyPad.getBoundingClientRect();
        this.pointers.set(e.pointerId, 'joystick');
        this.startJoystick(
          e.pointerId,
          rect.left + rect.width * 0.5,
          rect.top + rect.height * 0.5,
          false,
        );
        this.moveJoystick(e.clientX, e.clientY);
      };
    }

    const fireRight = this.root.querySelector<HTMLElement>('#hud-fire-right');
    if (fireRight) {
      fireRight.onpointerdown = (e) => {
        e.preventDefault();
        e.stopPropagation();
        this.pointers.set(e.pointerId, 'fireRight');
        this.input.setButtonState('fireRight', true);
        this.input.beginAimPointer(e.pointerId, e.clientX, e.clientY, 'fireAim');
      };
    }

    const bindHold = (sel: string, role: 'fireLeft' | 'jump' | 'crouch' | 'defuse') => {
      const el = this.root.querySelector<HTMLElement>(sel);
      if (!el) return;
      el.onpointerdown = (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (role !== 'fireLeft') this.callbacks.onHapticTap?.();
        this.pointers.set(e.pointerId, role);
        this.input.setButtonState(role, true);
      };
    };
    bindHold('#hud-fire-left', 'fireLeft');
    bindHold('#hud-defuse-hold', 'defuse');
    onTap('#hud-defuse-tap', () => this.input.triggerTapDefuse());
    if (this.playerMovable) {
      bindHold('#hud-jump', 'jump');
      bindHold('#hud-crouch', 'crouch');
    }
  }

  private startJoystick(pointerId: number, originX: number, originY: number, reposition: boolean): void {
    this.joyPointerId = pointerId;
    this.joyOriginX = originX;
    this.joyOriginY = originY;
    const joy = this.root.querySelector<HTMLElement>('#hud-joystick');
    joy?.classList.add('active');
    if (reposition) {
      const pad = this.root.querySelector<HTMLElement>('#hud-joystick-pad');
      if (pad) {
        const rootRect = this.root.getBoundingClientRect();
        pad.style.left = `${originX - rootRect.left}px`;
        pad.style.top = `${originY - rootRect.top}px`;
      }
    }
  }

  private moveJoystick(clientX: number, clientY: number): void {
    const maxR = 48;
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
    const arc = this.root.querySelector<HTMLElement>('#hud-joy-arc');
    if (arc) {
      const deg = (angle * 180) / Math.PI + 90;
      arc.style.transform = `rotate(${deg}deg)`;
      arc.style.opacity = norm >= 0.14 ? '1' : '0';
      arc.classList.toggle('full-run', norm >= 0.52);
    }

    // Rock-solid 14% resting deadzone
    if (norm < 0.14) {
      this.input.setJoystick(0, 0);
      return;
    }

    // Non-linear snappy ramp to 100% run speed past 52% deflection (zero mushy drift!)
    const mag = Math.min(1, 0.35 + ((norm - 0.14) / 0.38) * 0.65);
    const dirX = Math.cos(angle);
    const dirY = Math.sin(angle);
    this.input.setJoystick(dirX * mag, -dirY * mag);
  }

  private endJoystick(): void {
    this.joyPointerId = null;
    this.input.setJoystick(0, 0);
    const joy = this.root.querySelector<HTMLElement>('#hud-joystick');
    joy?.classList.remove('active');
    const arc = this.root.querySelector<HTMLElement>('#hud-joy-arc');
    if (arc) arc.style.opacity = '0';
    const knob = this.root.querySelector<HTMLElement>('#hud-joy-knob');
    if (knob) knob.style.transform = 'translate(-50%, -50%)';
    const c = this.store.get().hudLayout.controls.joystick;
    const pad = this.root.querySelector<HTMLElement>('#hud-joystick-pad');
    if (pad) {
      pad.style.left = `${c.x * 100}%`;
      pad.style.top = `${c.y * 100}%`;
    }
  }
}
