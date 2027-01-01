import './styles.css';

import { Capacitor } from '@capacitor/core';
import { ScreenOrientation } from '@capacitor/screen-orientation';
import { StatusBar } from '@capacitor/status-bar';
import { renderCrosshair } from '@crosshair/renderer';
import { UnifiedInputController } from '@input/controller';
import { HapticsEngine } from '@input/haptics';
import { nativeDevice } from '@input/nativeDevice';
import { enterWebFullscreen, isIosBrowserTab, toggleWebFullscreen } from '@input/webFullscreen';
import { SoundEngine } from '@render/audio';
import { Engine3D } from '@render/engine3d';
import { BUILTIN_SCENARIOS } from '@scenarios/builtin';
import { buildCustomScenario, type CustomDrillSpec } from '@scenarios/customBuilder';
import { buildDailyChallenge } from '@scenarios/dailyChallenge';
import { parseOpenVaimScenarioJson } from '@scenarios/importer';
import { DrillRoundEngine, type RoundConfigOverride } from '@sim/round';
import { computeBenchmarkGrade } from '@sim/rulesets/drills';
import { WEAPON_SPECS } from '@sim/rulesets/weapons';
import type { ScenarioEntry } from '@sim/types';
import { AssetPackStore } from '@state/assetPackStore';
import { SettingsStore, type PlaylistItem } from '@state/settings';
import { CustomDrillModalView } from '@ui/customDrillModal';
import { HudEditorView } from '@ui/hudEditor';
import { InGameHudView } from '@ui/ingameHud';
import { LobbyView } from '@ui/lobby';
import { ResultsView, type WarmupProgressInfo } from '@ui/resultsScreen';
import { SettingsModalView } from '@ui/settingsModal';

async function initNativeMobileChrome(): Promise<void> {
  if (!Capacitor.isNativePlatform()) return;
  try {
    // Note: Do NOT call ScreenOrientation.lock({ orientation: 'landscape' }) on Android,
    // because @capacitor/screen-orientation maps 'landscape' to SCREEN_ORIENTATION_LANDSCAPE
    // (single side only), overriding AndroidManifest's sensorLandscape and blocking 180° auto-rotation!
    if (Capacitor.getPlatform() !== 'android') {
      await ScreenOrientation.lock({ orientation: 'landscape' });
    }
    await StatusBar.hide();
  } catch {
    // Best-effort on native Android/iOS
  }
}

class GoodAimApp {
  private store = new SettingsStore();
  private packStore = new AssetPackStore();
  private importedScenarios: ScenarioEntry[] = [];
  private scenarios: ScenarioEntry[] = [];

  private gameCanvas = document.getElementById('game-canvas') as HTMLCanvasElement;
  private crosshairCanvas = document.getElementById('crosshair-canvas') as HTMLCanvasElement;
  private flashOverlay = document.getElementById('flash-overlay') as HTMLDivElement;
  private damageOverlay = document.getElementById('damage-overlay') as HTMLDivElement;
  private toastRoot = document.getElementById('toast-root') as HTMLDivElement;

  private engine3d = new Engine3D(this.gameCanvas, this.packStore);
  private sound = new SoundEngine(() => this.store.get().audioVideo);
  private haptics = new HapticsEngine(() => this.store.get().audioVideo.haptics);
  private input: UnifiedInputController;

  private lobbyView: LobbyView;
  private settingsView: SettingsModalView;
  private customBuilderView: CustomDrillModalView;
  private hudEditorView: HudEditorView;
  private hudView: InGameHudView;
  private resultsView: ResultsView;

  private activeRound: DrillRoundEngine | null = null;
  private lastScenario: ScenarioEntry = BUILTIN_SCENARIOS[0];
  private lastOverride: RoundConfigOverride = {};
  private playlistQueue: PlaylistItem[] = [];
  private activePlaylistId: string | null = null;
  private playlistTotalCount = 0;
  private playlistStageIndex = 0;

  private hitMarkerTimer = 0;
  private hitMarkerHeadshot = false;
  private lastFrameTime = performance.now();
  private fpsSmoothed = 60;
  private frameTimeSmoothedMs = 16.67;
  private returnToRoundAfterOverlay = false;

  constructor() {
    this.scenarios = this.buildScenarioCatalog();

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
          void enterWebFullscreen();
          this.clearPlaylistState();
          this.startRound(entry, override);
        },
        onStartDailyChallenge: () => this.startDailyChallenge(),
        onStartPlaylist: (playlistId) => this.startPlaylist(playlistId),
        onOpenCustomBuilder: (editId) => {
          const existing = editId
            ? this.store.get().customDrills?.find((d) => d.id === editId)
            : undefined;
          this.customBuilderView.open(existing);
        },
        onDeleteCustomDrill: (id) => this.deleteCustomDrill(id),
        onOpenSettings: (tab) => {
          this.returnToRoundAfterOverlay = false;
          this.settingsView.open(tab ?? 'basic');
        },
        onOpenHudEditor: () => {
          this.returnToRoundAfterOverlay = false;
          this.hudEditorView.open();
        },
        onImportScenarioJson: (text) => this.importScenario(text),
        onToggleFullscreen: () => this.handleToggleWebFullscreen(),
        onToast: (msg) => this.toast(msg),
      },
    );

    this.customBuilderView = new CustomDrillModalView(
      document.getElementById('custom-builder-root')!,
      this.store,
      {
        onSaveOnly: (spec) => this.saveCustomDrill(spec, false),
        onSaveAndPlay: (spec) => this.saveCustomDrill(spec, true),
        onToast: (msg) => this.toast(msg),
      },
    );

    this.settingsView = new SettingsModalView(
      document.getElementById('settings-root')!,
      this.store,
      this.input.gyro,
      this.packStore,
      {
        onClose: () => {
          this.applyRuntimeSettings(this.store.get());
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
        getRenderInfo: () => this.engine3d.getRenderResolutionInfo(),
        getWebGLContext: () => this.engine3d.getWebGLContext(),
        onTestHaptic: () => this.haptics.headshot(),
      },
    );

    this.packStore.subscribe(() => {
      this.engine3d.invalidateAssetPackCache();
    });
    void this.packStore.init().then(() => {
      this.applyRuntimeSettings(this.store.get());
    });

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
          if (this.activeRound?.reload()) {
            this.sound.playReload();
            this.haptics.reload();
          }
        },
        onRequestPointerLock: () => {
          this.sound.unlock();
          if (this.gameCanvas.requestPointerLock) {
            void this.gameCanvas.requestPointerLock();
          }
        },
        onHapticTap: () => this.haptics.tap(),
        onToggleFullscreen: () => this.handleToggleWebFullscreen(),
        onToggleGyroTouchLock: () => this.toggleGyroTouchLock(),
      },
    );

    this.resultsView = new ResultsView(
      document.getElementById('results-root')!,
      this.store,
      {
        onPlayAgain: () => this.startRound(this.lastScenario, this.lastOverride),
        onBackLobby: () => this.exitToLobby(),
        onNextPlaylistItem: () => this.advancePlaylist(),
        onPlayRecommended: (scenarioId) => this.startRecommendedScenario(scenarioId),
        onToast: (msg) => this.toast(msg),
      },
    );

    this.store.subscribe((s) => {
      this.applyRuntimeSettings(s);
      this.activeRound?.setTrainingOptions({
        infiniteAmmo: s.basic.infiniteAmmo,
        recoilEnabled: s.basic.recoilEnabled,
        playerInvincible: s.basic.playerInvincible,
      });
    });

    const syncViewport = () => this.engine3d.applySettings(this.store.get());
    window.addEventListener('resize', syncViewport);
    window.visualViewport?.addEventListener('resize', syncViewport);
    document.addEventListener('fullscreenchange', () => window.setTimeout(syncViewport, 50));
    document.addEventListener('webkitfullscreenchange', () => window.setTimeout(syncViewport, 50));
    window.addEventListener('orientationchange', () => {
      window.setTimeout(syncViewport, 120);
    });

    // Build initial lobby background arena (Kingdom Range) & sync native refresh rate
    this.applyRuntimeSettings(this.store.get());
    this.engine3d.buildArena(BUILTIN_SCENARIOS[0].scene.doc);
    this.lobbyView.show();

    void initNativeMobileChrome();
    requestAnimationFrame((now) => this.tick(now));
  }

  private buildScenarioCatalog(): ScenarioEntry[] {
    const savedCustom = (this.store.get().customDrills ?? []).map((spec) => buildCustomScenario(spec));
    return [...savedCustom, ...this.importedScenarios, ...BUILTIN_SCENARIOS];
  }

  private refreshScenarios(selectId?: string): void {
    this.scenarios = this.buildScenarioCatalog();
    this.lobbyView.setScenarios(this.scenarios, selectId);
  }

  private clearPlaylistState(): void {
    this.playlistQueue = [];
    this.activePlaylistId = null;
    this.playlistTotalCount = 0;
    this.playlistStageIndex = 0;
  }

  private saveCustomDrill(spec: CustomDrillSpec, startNow: boolean): void {
    this.store.saveCustomDrill(spec);
    this.refreshScenarios(spec.id);
    const isTh = this.store.get().basic.language === 'th';
    this.toast(isTh ? `บันทึกด่าน "${spec.name}" แล้ว!` : `Saved custom drill "${spec.name}"!`);
    if (startNow) {
      const entry = this.scenarios.find((s) => s.item.id === spec.id);
      if (entry) {
        void enterWebFullscreen();
        this.clearPlaylistState();
        this.startRound(entry, {});
      }
    }
  }

  private deleteCustomDrill(id: string): void {
    this.store.deleteCustomDrill(id);
    this.refreshScenarios();
    const isTh = this.store.get().basic.language === 'th';
    this.toast(isTh ? 'ลบด่านที่สร้างเองแล้ว' : 'Deleted custom drill');
  }

  private startDailyChallenge(): void {
    void enterWebFullscreen();
    this.clearPlaylistState();
    const daily = buildDailyChallenge(this.scenarios);
    const isTh = this.store.get().basic.language === 'th';
    this.toast(
      isTh
        ? `ภารกิจประจำวัน ${daily.dateKey} (${daily.seedLabel})`
        : `Daily Challenge ${daily.dateKey} (${daily.seedLabel})`,
    );
    this.startRound(daily.entry, {
      customSeed: daily.seed,
      dailyDateKey: daily.dateKey,
    });
  }

  private startRecommendedScenario(scenarioId: string): void {
    const entry = this.scenarios.find((s) => s.item.id === scenarioId);
    if (!entry) {
      this.exitToLobby();
      return;
    }
    this.clearPlaylistState();
    this.startRound(entry, {});
  }

  private toggleGyroTouchLock(): void {
    if (!this.activeRound || !this.activeRound.isGyroOnlyMode) return;
    this.activeRound.gyroTouchLock = !this.activeRound.gyroTouchLock;
    this.input.setTouchLookScale(this.activeRound.gyroTouchLock ? 0 : 0.15);
    const isTh = this.store.get().basic.language === 'th';
    this.toast(
      this.activeRound.gyroTouchLock
        ? isTh
          ? 'ล็อกการปัดนิ้ว — ใช้ Gyroscope ล้วน'
          : 'Touch look locked — Pure Gyro mode'
        : isTh
          ? 'เปิดปัดนิ้วช่วย 15% + Gyroscope'
          : 'Touch assist 15% + Gyroscope enabled',
    );
  }

  private handleToggleWebFullscreen(): void {
    if (isIosBrowserTab()) {
      this.toast(
        this.store.get().basic.language === 'th'
          ? 'บน iPhone/iPad: กดแชร์ (Share) → เพิ่มไปยังหน้าจอโฮม เพื่อเล่นเต็มจอ 100%'
          : 'On iOS Safari: tap Share → Add to Home Screen for 100% fullscreen',
      );
      return;
    }
    void toggleWebFullscreen().then(() => {
      window.setTimeout(() => this.engine3d.applySettings(this.store.get()), 60);
    });
  }

  private applyRuntimeSettings(s: ReturnType<SettingsStore['get']>): void {
    this.engine3d.applySettings(s);
    nativeDevice.setTargetRefreshRate(s.audioVideo.fpsLimit);
    if (nativeDevice.isSustainedPerformanceSupported()) {
      nativeDevice.setSustainedPerformanceMode(Boolean(s.audioVideo.sustainedPerformance));
    }
  }

  private startPlaylist(playlistId: string): void {
    void enterWebFullscreen();
    const pl = this.store.get().playlists.find((p) => p.id === playlistId);
    if (!pl || pl.items.length === 0) return;
    this.playlistQueue = [...pl.items];
    this.activePlaylistId = playlistId;
    this.playlistTotalCount = pl.items.length;
    this.playlistStageIndex = 0;
    this.toast(`Playlist: ${pl.name} (${pl.items.length} drills)`);
    this.advancePlaylist();
  }

  private advancePlaylist(): void {
    const next = this.playlistQueue.shift();
    if (!next) {
      this.clearPlaylistState();
      this.exitToLobby();
      return;
    }
    const entry = this.scenarios.find((s) => s.item.id === next.scenarioId);
    if (!entry) {
      this.advancePlaylist();
      return;
    }
    this.playlistStageIndex++;
    const b = this.store.get().basic;
    this.startRound(entry, {
      rank: next.rank,
      weapon: next.weapon,
      duration: next.duration,
      infiniteAmmo: b.infiniteAmmo,
      recoilEnabled: b.recoilEnabled,
      playerInvincible: b.playerInvincible,
    });
  }

  private importScenario(jsonText: string): void {
    try {
      const entry = parseOpenVaimScenarioJson(jsonText);
      const existingIdx = this.importedScenarios.findIndex((s) => s.item.id === entry.item.id);
      if (existingIdx >= 0) this.importedScenarios[existingIdx] = entry;
      else this.importedScenarios.unshift(entry);
      this.refreshScenarios(entry.item.id);
      this.toast(`Imported: ${entry.item.name}`);
    } catch (err) {
      this.toast(`Import failed: ${err instanceof Error ? err.message : 'Invalid JSON'}`);
    }
  }

  private startRound(entry: ScenarioEntry, override: RoundConfigOverride): void {
    this.sound.unlock();
    this.haptics.tap();
    const needsGyro =
      this.store.get().sensitivity.gyro.mode !== 'off' || Boolean(entry.scene.doc.rules.gyroOnlyMode);
    if (needsGyro) {
      void this.input.gyro.enable();
    }

    const b = this.store.get().basic;
    const mergedOverride: RoundConfigOverride = {
      infiniteAmmo: b.infiniteAmmo,
      recoilEnabled: b.recoilEnabled,
      playerInvincible: b.playerInvincible,
      ...override,
    };

    this.lastScenario = entry;
    this.lastOverride = mergedOverride;
    this.input.resetInputs();
    this.lobbyView.hide();
    this.resultsView.hide();
    this.damageOverlay.style.opacity = '0';

    this.engine3d.buildArena(entry.scene.doc);

    this.activeRound = new DrillRoundEngine(entry, mergedOverride, {
      onShot: (shot, hitscan, eye) => {
        const wid = this.activeRound?.weapon.weaponId ?? 'vandal';
        this.sound.playShot(wid);
        if (this.activeRound) {
          this.engine3d.spawnShotFx(
            this.activeRound,
            this.store.get(),
            eye,
            hitscan.point,
            Boolean(shot.hit && shot.zone === 'head'),
            this.store.get().basic.bulletTracers,
            shot.hit,
          );
        }
        if (shot.hit) {
          const isHs = shot.zone === 'head';
          this.hitMarkerTimer = 0.16;
          this.hitMarkerHeadshot = isHs;
          this.sound.playHit(isHs);
          if (isHs) this.haptics.headshot();
          else this.haptics.fire(wid);
        } else {
          this.haptics.fire(wid);
        }
      },
      onBotShot: (from, to) => {
        this.engine3d.spawnEnemyTracer(from, to);
        this.sound.playShot('ghost');
      },
      onBotKill: (bot, headshot, streak, deadzoneBonus) => {
        this.sound.playKill(streak, headshot);
        this.haptics.kill(headshot);
        this.engine3d.notifyBotKilled(bot.id);
        this.hudView.triggerKillBanner(streak, headshot, deadzoneBonus);
      },
      onDeadzoneKill: () => {
        this.hudView.triggerDeadzoneBadge();
      },
      onFootstep: () => {
        this.sound.playFootstep(true);
      },
      onLand: () => {
        this.sound.playLand();
        this.engine3d.triggerLandingDip();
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
      onReactionEvent: (kind, ms) => {
        const isTh = this.store.get().basic.language === 'th';
        if (kind === 'early') {
          this.toast(isTh ? 'ยิงเร็วไป! รอบอทโผล่ก่อน' : 'TOO EARLY! Wait for the peek');
        } else if (kind === 'miss') {
          this.toast(isTh ? `ช้าเกินเวลา (${ms}ms)` : `TOO SLOW (>${ms}ms)`);
        }
      },
      onVanishMiss: () => {
        this.sound.playVanishWhoosh();
        const isTh = this.store.get().basic.language === 'th';
        this.toast(isTh ? 'พลาด! บอทหลบหายไปแล้ว' : 'MISSED! Target vanished');
      },
      onRhythmBeat: (_idx, accent) => {
        this.sound.playMetronomeTick(accent);
      },
      onSpikeBeep: (urgent) => {
        this.sound.playSpikeBeep(urgent);
      },
      onSpikeStateChange: (state) => {
        const isTh = this.store.get().basic.language === 'th';
        if (state === 'defusing') {
          this.toast(isTh ? 'เคลียร์บอทหมดแล้ว! กำลังกู้ Spike...' : 'Site clear! Defusing Spike...');
        } else if (state === 'defused') {
          this.toast(isTh ? 'กู้ Spike สำเร็จ! +3,000' : 'SPIKE DEFUSED! +3,000');
        } else if (state === 'defended') {
          this.toast(isTh ? 'กัน Spike สำเร็จครบ 45 วิ! +3,000' : 'SPIKE DEFENDED! +3,000');
        } else if (state === 'detonated') {
          this.toast(isTh ? 'Spike ระเบิดแล้ว!' : 'SPIKE DETONATED!');
        }
        if (state === 'defused') {
          this.sound.playDefuseComplete();
          this.haptics.kill(true);
        }
      },
      onDefuseEvent: (kind, baitedCount) => {
        const isTh = this.store.get().basic.language === 'th';
        if (kind === 'tap') {
          this.sound.playDefuseStart();
          this.haptics.tap();
          this.toast(
            baitedCount > 0
              ? isTh
                ? `แตะหลอก! บอท ${baitedCount} ตัวกำลังพีคมาเช็กเสียง`
                : `FAKE DEFUSE! ${baitedCount} defender(s) baited`
              : isTh
                ? 'แตะ Spike หลอกเสียง!'
                : 'DEFUSE TAP!',
          );
        } else if (kind === 'start') {
          this.sound.playDefuseStart();
          this.haptics.tap();
        } else if (kind === 'half') {
          this.sound.playDefuseHalf();
          this.haptics.headshot();
          this.toast(isTh ? 'กู้ได้ครึ่งหลอดแล้ว! (50% Checkpoint)' : 'HALF DEFUSED! (50% Locked)');
        }
      },
      onCourseCleared: (runsCompleted) => {
        const isTh = this.store.get().basic.language === 'th';
        this.sound.playKill(5, true);
        this.haptics.kill(true);
        this.toast(
          isTh
            ? `เคลียร์ไซต์ A ครบทุกมุม! +1,500 (รอบที่ ${runsCompleted})`
            : `SITE A CLEARED! +1,500 (Run #${runsCompleted})`,
        );
      },
      onRoundComplete: (result) => {
        if (document.pointerLockElement) document.exitPointerLock();
        this.input.setTouchLookScale(1.0);
        const isNewBest = this.store.recordScore(result.scenarioId, result.rank, result.score);
        if (result.dailyDateKey) {
          this.store.recordDailyScore(result.dailyDateKey, result.score);
        }
        const grade = computeBenchmarkGrade(result);
        const baselineStats = this.store.recordRunHistory(result.scenarioId, result.rank, {
          timestamp: Date.now(),
          score: result.score,
          kills: result.kills,
          accuracy: result.accuracy,
          headshotPct: result.headshotPct,
          avgReactionMs: result.avgReactionMs,
          bestReactionMs: result.bestReactionMs,
          grade: grade.tier,
          rating: grade.rating,
        });
        if (result.playerDied && this.store.get().basic.autoRestartOnDeath) {
          this.startRound(this.lastScenario, this.lastOverride);
          return;
        }
        this.hudView.hide();
        this.flashOverlay.style.opacity = '0';
        this.damageOverlay.style.opacity = '0';
        this.clearCrosshair();

        const warmupProgress: WarmupProgressInfo | undefined =
          this.activePlaylistId === 'warmup-daily' && this.playlistTotalCount > 0
            ? {
                stageIndex: this.playlistStageIndex,
                totalStages: this.playlistTotalCount,
                readinessPct: Math.min(
                  100,
                  Math.round((this.playlistStageIndex / this.playlistTotalCount) * 100),
                ),
              }
            : undefined;

        this.resultsView.show(
          result,
          isNewBest,
          this.playlistQueue.length,
          baselineStats,
          warmupProgress,
        );
      },
    });

    // Apply Gyro-Only touch look attenuation/lock if active
    if (this.activeRound.isGyroOnlyMode) {
      this.input.setTouchLookScale(this.activeRound.gyroTouchLock ? 0 : 0.15);
    } else {
      this.input.setTouchLookScale(1.0);
    }

    const warmupBadge =
      this.activePlaylistId === 'warmup-daily' && this.playlistTotalCount > 0
        ? `WARMUP ${Math.round(((this.playlistStageIndex - 1) / this.playlistTotalCount) * 100)}% (${this.playlistStageIndex}/${this.playlistTotalCount})`
        : '';

    this.hudView.show(this.activeRound.weapon.weaponId, this.activeRound.playerMovable, warmupBadge);
  }

  private exitToLobby(): void {
    if (document.pointerLockElement) document.exitPointerLock();
    this.activeRound = null;
    this.clearPlaylistState();
    this.input.setTouchLookScale(1.0);
    this.input.resetInputs();
    this.hudView.hide();
    this.resultsView.hide();
    this.flashOverlay.style.opacity = '0';
    this.damageOverlay.style.opacity = '0';
    this.clearCrosshair();
    this.engine3d.buildArena(BUILTIN_SCENARIOS[0].scene.doc);
    this.lobbyView.show();
  }

  private handleQuickAction(action: 'ads' | 'scope' | 'reload' | 'pause' | 'slot1' | 'slot2' | 'slot3'): void {
    if (!this.activeRound) return;
    if (action === 'ads') this.activeRound.toggleAds(false);
    else if (action === 'scope') this.activeRound.cycleScope();
    else if (action === 'reload') {
      if (!this.activeRound.infiniteAmmo && this.activeRound.reload()) {
        this.sound.playReload();
        this.haptics.reload();
      }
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
    // Sub-millisecond VSync tolerance (-0.45ms) so 60/90/120Hz locks smoothly without skipping VSync beats
    if (minFrameMs > 0 && elapsedMs < minFrameMs - 0.45) {
      return;
    }

    const dt = Math.min(0.05, Math.max(0.001, elapsedMs / 1000));
    this.lastFrameTime = now;
    const clampedElapsedMs = Math.min(50, Math.max(1, elapsedMs));
    this.frameTimeSmoothedMs += (clampedElapsedMs - this.frameTimeSmoothedMs) * 0.12;
    this.fpsSmoothed += (1000 / clampedElapsedMs - this.fpsSmoothed) * 0.12;

    if (this.activeRound && !this.activeRound.finished) {
      if (!this.activeRound.paused) {
        const frameIn = this.input.pollFrame();
        this.activeRound.applyLookDelta(frameIn.deltaYawDeg, frameIn.deltaPitchDeg);
        this.activeRound.advanceFrame(dt, frameIn);
      }

      this.engine3d.renderFrame(this.activeRound, settings, dt);
      this.hudView.updateLive(this.activeRound, this.fpsSmoothed, this.frameTimeSmoothedMs);

      // Flash blind & red damage vignette overlays (dirty-checked to avoid compositor thrash)
      const blindAlpha =
        this.activeRound.blindTimer > 0
          ? Math.min(0.98, this.activeRound.blindTimer / Math.max(0.15, this.activeRound.blindMax))
          : 0;
      const blindStr = blindAlpha === 0 ? '0' : blindAlpha.toFixed(3);
      if (this.flashOverlay.style.opacity !== blindStr) {
        this.flashOverlay.style.opacity = blindStr;
      }

      const dmgAlpha =
        this.activeRound.damageFlashTimer > 0
          ? Math.min(0.85, (this.activeRound.damageFlashTimer / 0.28) * 0.85)
          : 0;
      const dmgStr = dmgAlpha === 0 ? '0' : dmgAlpha.toFixed(3);
      if (this.damageOverlay.style.opacity !== dmgStr) {
        this.damageOverlay.style.opacity = dmgStr;
      }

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
