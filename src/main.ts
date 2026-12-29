import './styles.css';

import { Capacitor } from '@capacitor/core';
import { ScreenOrientation } from '@capacitor/screen-orientation';
import { StatusBar } from '@capacitor/status-bar';
import { renderCrosshair } from '@crosshair/renderer';
import { UnifiedInputController } from '@input/controller';
import { SoundEngine } from '@render/audio';
import { Engine3D } from '@render/engine3d';
import { BUILTIN_SCENARIOS } from '@scenarios/builtin';
import { parseOpenVaimScenarioJson } from '@scenarios/importer';
import { DrillRoundEngine, type RoundConfigOverride } from '@sim/round';
import { WEAPON_SPECS } from '@sim/rulesets/weapons';
import type { ScenarioEntry } from '@sim/types';
import { SettingsStore, type PlaylistItem } from '@state/settings';
import { HudEditorView } from '@ui/hudEditor';
import { InGameHudView } from '@ui/ingameHud';
import { LobbyView } from '@ui/lobby';
import { ResultsView } from '@ui/resultsScreen';
import { SettingsModalView } from '@ui/settingsModal';

async function initNativeMobileChrome(): Promise<void> {
  if (!Capacitor.isNativePlatform()) return;
  try {
    await ScreenOrientation.lock({ orientation: 'landscape' });
    await StatusBar.hide();
  } catch {
    // Best-effort on native Android/iOS
  }
}

class GoodAimApp {
  private store = new SettingsStore();
  private scenarios: ScenarioEntry[] = [...BUILTIN_SCENARIOS];

  private gameCanvas = document.getElementById('game-canvas') as HTMLCanvasElement;
  private crosshairCanvas = document.getElementById('crosshair-canvas') as HTMLCanvasElement;
  private flashOverlay = document.getElementById('flash-overlay') as HTMLDivElement;
  private toastRoot = document.getElementById('toast-root') as HTMLDivElement;

  private engine3d = new Engine3D(this.gameCanvas);
  private sound = new SoundEngine(() => this.store.get().audioVideo);
  private input: UnifiedInputController;

  private lobbyView: LobbyView;
  private settingsView: SettingsModalView;
  private hudEditorView: HudEditorView;
  private hudView: InGameHudView;
  private resultsView: ResultsView;

  private activeRound: DrillRoundEngine | null = null;
  private lastScenario: ScenarioEntry = BUILTIN_SCENARIOS[0];
  private lastOverride: RoundConfigOverride = {};
  private playlistQueue: PlaylistItem[] = [];

  private hitMarkerTimer = 0;
  private hitMarkerHeadshot = false;
  private lastFrameTime = performance.now();
  private fpsSmoothed = 60;
  private returnToRoundAfterOverlay = false;

  constructor() {
    this.input = new UnifiedInputController(
      () => this.store.get().sensitivity,
      () => this.activeRound?.getZoom() ?? 1.0,
      (action) => this.handleQuickAction(action),
    );
    this.input.attach();

    this.lobbyView = new LobbyView(
      document.getElementById('lobby-root')!,
      this.store,
      this.scenarios,
      {
        onStartScenario: (entry, override) => {
          this.playlistQueue = [];
          this.startRound(entry, override);
        },
        onStartPlaylist: (playlistId) => this.startPlaylist(playlistId),
        onOpenSettings: (tab) => {
          this.returnToRoundAfterOverlay = false;
          this.settingsView.open(tab ?? 'basic');
        },
        onOpenHudEditor: () => {
          this.returnToRoundAfterOverlay = false;
          this.hudEditorView.open();
        },
        onImportScenarioJson: (text) => this.importScenario(text),
      },
    );

    this.settingsView = new SettingsModalView(
      document.getElementById('settings-root')!,
      this.store,
      this.input.gyro,
      {
        onClose: () => {
          this.engine3d.applySettings(this.store.get());
          if (this.returnToRoundAfterOverlay && this.activeRound) {
            this.activeRound.paused = false;
            this.hudView.renderLayout();
          } else if (!this.activeRound) {
            this.lobbyView.render();
          }
        },
        onOpenHudEditor: () => {
          this.hudEditorView.open();
        },
        onToast: (msg) => this.toast(msg),
      },
    );

    this.hudEditorView = new HudEditorView(
      document.getElementById('hud-editor-root')!,
      this.store,
      () => {
        if (this.returnToRoundAfterOverlay && this.activeRound) {
          this.activeRound.paused = false;
          this.hudView.renderLayout();
        }
      },
      (msg) => this.toast(msg),
    );

    this.hudView = new InGameHudView(
      document.getElementById('ingame-hud')!,
      this.store,
      this.input,
      {
        onExit: () => this.exitToLobby(),
        onRestart: () => this.startRound(this.lastScenario, this.lastOverride),
        onOpenSettings: () => {
          if (this.activeRound) {
            this.activeRound.paused = true;
            this.returnToRoundAfterOverlay = true;
            if (document.pointerLockElement) document.exitPointerLock();
            this.settingsView.open('sensitivity');
          }
        },
        onWeaponChange: (wid) => {
          this.activeRound?.setWeapon(wid);
        },
        onAdsToggle: () => {
          this.activeRound?.toggleAds(false);
        },
        onScopeCycle: () => {
          this.activeRound?.cycleScope();
        },
        onReload: () => {
          if (this.activeRound?.reload()) this.sound.playReload();
        },
        onRequestPointerLock: () => {
          this.sound.unlock();
          if (this.gameCanvas.requestPointerLock) {
            void this.gameCanvas.requestPointerLock();
          }
        },
      },
    );

    this.resultsView = new ResultsView(
      document.getElementById('results-root')!,
      this.store,
      {
        onPlayAgain: () => this.startRound(this.lastScenario, this.lastOverride),
        onBackLobby: () => this.exitToLobby(),
        onNextPlaylistItem: () => this.advancePlaylist(),
      },
    );

    this.store.subscribe((s) => {
      this.engine3d.applySettings(s);
    });

    window.addEventListener('resize', () => this.engine3d.applySettings(this.store.get()));

    // Build initial lobby background arena (Kingdom Range)
    this.engine3d.applySettings(this.store.get());
    this.engine3d.buildArena(BUILTIN_SCENARIOS[0].scene.doc);
    this.lobbyView.show();

    void initNativeMobileChrome();
    requestAnimationFrame((now) => this.tick(now));
  }

  private startPlaylist(playlistId: string): void {
    const pl = this.store.get().playlists.find((p) => p.id === playlistId);
    if (!pl || pl.items.length === 0) return;
    this.playlistQueue = [...pl.items];
    this.toast(`Playlist: ${pl.name} (${pl.items.length} drills)`);
    this.advancePlaylist();
  }

  private advancePlaylist(): void {
    const next = this.playlistQueue.shift();
    if (!next) {
      this.exitToLobby();
      return;
    }
    const entry = this.scenarios.find((s) => s.item.id === next.scenarioId);
    if (!entry) {
      this.advancePlaylist();
      return;
    }
    this.startRound(entry, { rank: next.rank, weapon: next.weapon });
  }

  private importScenario(jsonText: string): void {
    try {
      const entry = parseOpenVaimScenarioJson(jsonText);
      const existingIdx = this.scenarios.findIndex((s) => s.item.id === entry.item.id);
      if (existingIdx >= 0) this.scenarios[existingIdx] = entry;
      else this.scenarios.unshift(entry);
      this.lobbyView.setScenarios(this.scenarios, entry.item.id);
      this.toast(`Imported: ${entry.item.name}`);
    } catch (err) {
      this.toast(`Import failed: ${err instanceof Error ? err.message : 'Invalid JSON'}`);
    }
  }

  private startRound(entry: ScenarioEntry, override: RoundConfigOverride): void {
    this.sound.unlock();
    if (this.store.get().sensitivity.gyro.mode !== 'off') {
      void this.input.gyro.enable();
    }

    this.lastScenario = entry;
    this.lastOverride = override;
    this.input.resetInputs();
    this.lobbyView.hide();
    this.resultsView.hide();

    this.engine3d.buildArena(entry.scene.doc);

    this.activeRound = new DrillRoundEngine(entry, override, {
      onShot: (shot, hitscan, eye) => {
        this.sound.playShot(this.activeRound?.weapon.weaponId ?? 'vandal');
        this.engine3d.spawnShotFx(
          eye,
          hitscan.point,
          Boolean(shot.hit && shot.zone === 'head'),
          this.store.get().basic.bulletTracers,
        );
        if (shot.hit) {
          this.hitMarkerTimer = 0.14;
          this.hitMarkerHeadshot = shot.zone === 'head';
          this.sound.playHit(shot.zone === 'head');
        }
      },
      onBotKill: (_bot, headshot, streak) => {
        this.sound.playKill(streak, headshot);
      },
      onFlashThrow: () => {
        this.sound.playFlashThrow();
      },
      onFlashPop: (_dur, dodged) => {
        this.sound.playFlashPop(dodged);
        if (dodged) {
          this.toast(this.store.get().basic.language === 'th' ? 'หลบแฟลชสำเร็จ! +250' : 'FLASH DODGED! +250');
        }
      },
      onRoundComplete: (result) => {
        if (document.pointerLockElement) document.exitPointerLock();
        const isNewBest = this.store.recordScore(result.scenarioId, result.rank, result.score);
        if (result.playerDied && this.store.get().basic.autoRestartOnDeath) {
          this.startRound(this.lastScenario, this.lastOverride);
          return;
        }
        this.hudView.hide();
        this.flashOverlay.style.opacity = '0';
        this.clearCrosshair();
        this.resultsView.show(result, isNewBest, this.playlistQueue.length);
      },
    });

    this.hudView.show(this.activeRound.weapon.weaponId);
  }

  private exitToLobby(): void {
    if (document.pointerLockElement) document.exitPointerLock();
    this.activeRound = null;
    this.playlistQueue = [];
    this.input.resetInputs();
    this.hudView.hide();
    this.resultsView.hide();
    this.flashOverlay.style.opacity = '0';
    this.clearCrosshair();
    this.engine3d.buildArena(BUILTIN_SCENARIOS[0].scene.doc);
    this.lobbyView.show();
  }

  private handleQuickAction(action: 'ads' | 'scope' | 'reload' | 'pause' | 'slot1' | 'slot2' | 'slot3'): void {
    if (!this.activeRound) return;
    if (action === 'ads') this.activeRound.toggleAds(false);
    else if (action === 'scope') this.activeRound.cycleScope();
    else if (action === 'reload') {
      if (this.activeRound.reload()) this.sound.playReload();
    } else if (action === 'slot1') this.activeRound.setWeapon(this.lastOverride.weapon ?? this.lastScenario.scene.doc.rules.weapon);
    else if (action === 'slot2') this.activeRound.setWeapon('classic');
    else if (action === 'slot3') this.activeRound.setWeapon('melee');
    else if (action === 'pause') {
      this.activeRound.paused = true;
      this.returnToRoundAfterOverlay = true;
      this.settingsView.open('sensitivity');
    }
  }

  private clearCrosshair(): void {
    const ctx = this.crosshairCanvas.getContext('2d');
    ctx?.clearRect(0, 0, this.crosshairCanvas.width, this.crosshairCanvas.height);
  }

  private toast(msg: string): void {
    const el = document.createElement('div');
    el.className = 'toast-msg';
    el.textContent = msg;
    this.toastRoot.appendChild(el);
    window.setTimeout(() => el.remove(), 2200);
  }

  private tick(now: number): void {
    requestAnimationFrame((t) => this.tick(t));

    const settings = this.store.get();
    const minFrameMs = settings.audioVideo.fpsLimit > 0 ? 1000 / settings.audioVideo.fpsLimit : 0;
    const elapsedMs = now - this.lastFrameTime;
    if (minFrameMs > 0 && elapsedMs < minFrameMs * 0.92) {
      return;
    }

    const dt = Math.min(0.05, Math.max(0.001, elapsedMs / 1000));
    this.lastFrameTime = now;
    this.fpsSmoothed += (1 / dt - this.fpsSmoothed) * 0.1;

    if (this.activeRound && !this.activeRound.finished) {
      if (!this.activeRound.paused) {
        const frameIn = this.input.pollFrame();
        this.activeRound.applyLookDelta(frameIn.deltaYawDeg, frameIn.deltaPitchDeg);
        this.activeRound.advanceFrame(dt, frameIn);
      }

      this.engine3d.renderFrame(this.activeRound, settings, dt);
      this.hudView.updateLive(this.activeRound, this.fpsSmoothed);

      // Flash blind overlay
      const blindAlpha =
        this.activeRound.blindTimer > 0
          ? Math.min(0.98, this.activeRound.blindTimer / Math.max(0.15, this.activeRound.blindMax))
          : 0;
      this.flashOverlay.style.opacity = String(blindAlpha);

      // Dynamic Crosshair / Sniper Scope
      if (this.hitMarkerTimer > 0) this.hitMarkerTimer = Math.max(0, this.hitMarkerTimer - dt);
      const zoom = this.activeRound.getZoom();
      const spec = WEAPON_SPECS[this.activeRound.weapon.weaponId];
      const mode: 'primary' | 'ads' | 'sniper' =
        zoom >= 2.2 && (spec.id === 'operator' || spec.id === 'marshal')
          ? 'sniper'
          : zoom > 1.01
            ? 'ads'
            : 'primary';

      renderCrosshair(this.crosshairCanvas, {
        profile: settings.crosshair,
        mode,
        movementErrorDeg: this.activeRound.weapon.movementErrorDeg,
        firingErrorDeg: this.activeRound.weapon.firingErrorDeg,
        hitMarkerTimer: this.hitMarkerTimer,
        hitMarkerHeadshot: this.hitMarkerHeadshot,
      });
    } else {
      this.engine3d.renderLobbyBackdrop(now / 1000);
    }
  }
}

new GoodAimApp();
