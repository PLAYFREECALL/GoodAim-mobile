import { ENEMY_RANKS, RANK_ORDER, REACTION_WINDOW_BY_RANK } from '@sim/rulesets/drills';
import { PLAYABLE_WEAPONS, WEAPON_SPECS } from '@sim/rulesets/weapons';
import type { RoundConfigOverride } from '@sim/round';
import type { EnemyRank, ScenarioEntry, TrainingCategory, WeaponId } from '@sim/types';
import type { SettingsStore } from '@state/settings';
import { nativeDevice } from '@input/nativeDevice';
import { isIosBrowserTab, isWebFullscreenSupported } from '@input/webFullscreen';
import { t } from './i18n';
import { ICONS } from './icons';

export interface LobbyCallbacks {
  onStartScenario: (entry: ScenarioEntry, override: RoundConfigOverride) => void;
  onStartPlaylist: (playlistId: string) => void;
  onOpenSettings: (initialTab?: 'basic' | 'hud' | 'audiovideo' | 'agents' | 'sensitivity' | 'crosshair' | 'packs') => void;
  onOpenHudEditor: () => void;
  onImportScenarioJson: (jsonText: string) => void;
  onToggleFullscreen?: () => void;
}

export class LobbyView {
  private root: HTMLElement;
  private store: SettingsStore;
  private scenarios: ScenarioEntry[];
  private callbacks: LobbyCallbacks;

  private activeCategory: TrainingCategory = 'shooting';
  private selectedId = 'shooting-practice';

  // Right-side training config state
  private killGoal = 0; // 0 = unlimited, 50, 100
  private botArmor: 0 | 25 | 50 = 0;
  private botMoving = false;
  private playerMovable = false;
  private rank: EnemyRank = 'off';
  private weapon: WeaponId = 'vandal';
  private headshotsOnly = false;

  constructor(
    root: HTMLElement,
    store: SettingsStore,
    scenarios: ScenarioEntry[],
    callbacks: LobbyCallbacks,
  ) {
    this.root = root;
    this.store = store;
    this.scenarios = scenarios;
    this.callbacks = callbacks;
    this.syncDefaultsFromSelected();
  }

  setScenarios(scenarios: ScenarioEntry[], selectId?: string): void {
    this.scenarios = scenarios;
    if (selectId) {
      const found = scenarios.find((s) => s.item.id === selectId);
      if (found) {
        this.activeCategory = found.item.category;
        this.selectedId = found.item.id;
        this.syncDefaultsFromSelected();
      }
    }
    this.render();
  }

  show(): void {
    this.root.classList.remove('hidden');
    this.render();
  }

  hide(): void {
    this.root.classList.add('hidden');
  }

  private getSelected(): ScenarioEntry {
    return (
      this.scenarios.find((s) => s.item.id === this.selectedId) ??
      this.scenarios.find((s) => s.item.category === this.activeCategory) ??
      this.scenarios[0]
    );
  }

  private syncDefaultsFromSelected(): void {
    const sel = this.getSelected();
    if (!sel) return;
    this.rank = sel.item.defaultRank;
    this.weapon = sel.scene.doc.rules.weapon;
    this.killGoal = sel.scene.doc.rules.targetKillGoal ?? 0;
    this.botArmor = sel.scene.doc.rules.botArmor ?? 0;
    this.botMoving = Boolean(sel.scene.doc.rules.botMoving);
    this.playerMovable = Boolean(sel.scene.doc.rules.playerMovable);
    this.headshotsOnly = Boolean(sel.scene.doc.rules.headshotsOnly);
  }

  private getModeRuleNote(entry: ScenarioEntry, lang: 'th' | 'en'): string {
    const rules = entry.scene.doc.rules;
    const isMovable = entry.item.configurablePractice ? this.playerMovable : rules.playerMovable;
    if (rules.reactionMode) {
      return lang === 'th'
        ? 'เงื่อนไข: ล็อกจุดยืน ดักมุมยิงทันทีเมื่อบอทโผล่ (ห้ามยิงก่อน)'
        : 'Rule: Fixed angle. Fire immediately on peek (no false starts).';
    }
    if (rules.requiredHitsToKill && rules.requiredHitsToKill > 1) {
      return lang === 'th'
        ? `เงื่อนไข: ล็อกการเดิน ฝึกยิงโดนครบ ${rules.requiredHitsToKill} นัดต่อตัวเพื่อคุมแรงดีด`
        : `Rule: Stationary. Land exactly ${rules.requiredHitsToKill} valid hits per bot.`;
    }
    if (rules.scoring === 'tracking') {
      return lang === 'th'
        ? 'เงื่อนไข: ล็อกจุดยืน ลากเป้าเกาะบอท ADAD ต่อเนื่อง'
        : 'Rule: Stationary. Track the ADAD target continuously.';
    }
    if (rules.antiFlash) {
      return lang === 'th'
        ? 'เงื่อนไข: เดินและหันหนีแฟลช >= 120° ก่อนแฟลชแตก แล้วสะบัดกลับยิง'
        : 'Rule: Move & turn >= 120° before flash pops, then re-peek.';
    }
    if (!isMovable) {
      return lang === 'th'
        ? 'เงื่อนไข: โฟกัส Aim ล้วน (ซ่อนปุ่มเดินเพื่อให้พื้นที่เล็งเต็มจอ)'
        : 'Rule: Aim-only lock (movement controls hidden for focus).';
    }
    return lang === 'th'
      ? 'เงื่อนไข: เดิน + หยุด Counter-Strafe ใน Deadzone เพื่อยิงแม่น 100% (+50 โบนัส)'
      : 'Rule: Move & counter-strafe into Deadzone for 100% accuracy (+50 bonus).';
  }

  render(): void {
    const settings = this.store.get();
    const lang = settings.basic.language;
    const selected = this.getSelected();
    const list = this.scenarios.filter((s) => s.item.category === this.activeCategory);

    const tabs: { id: TrainingCategory; label: string }[] = [
      { id: 'free', label: t(lang, 'tabFree') },
      { id: 'shooting', label: t(lang, 'tabShooting') },
      { id: 'agent', label: t(lang, 'tabAgent') },
      { id: 'skill', label: t(lang, 'tabSkill') },
      { id: 'attack_defense', label: t(lang, 'tabAtkDef') },
    ];

    this.root.innerHTML = `
      <div class="lobby-topbar">
        <div class="brand-cluster">
          <div class="brand-badge">${ICONS.logoEmblem}</div>
          <div>
            <div class="brand-title">GoodAim Valm</div>
            <div class="brand-sub">${t(lang, 'appSubtitle')}</div>
          </div>
        </div>
        <div class="lobby-actions">
          ${
            !nativeDevice.isNativeAndroid() && (isWebFullscreenSupported() || isIosBrowserTab())
              ? `<button class="btn-secondary btn-ico" data-act="fullscreen" title="Fullscreen">${ICONS.fullscreen}<span>${lang === 'th' ? 'เต็มจอ' : 'Full'}</span></button>`
              : ''
          }
          <button class="btn-secondary btn-ico" data-act="benchmark">${ICONS.benchmark}<span>${lang === 'th' ? 'วัดระดับ' : 'Benchmark'}</span></button>
          <button class="btn-secondary btn-ico btn-teal" data-act="packs">${ICONS.packDownload}<span>${t(lang, 'packsBtn')}</span></button>
          <button class="btn-secondary btn-ico" data-act="hud">${ICONS.hudGrid}<span>${lang === 'th' ? 'เลย์เอาต์' : 'HUD'}</span></button>
          <button class="btn-secondary btn-ico" data-act="crosshair">${ICONS.crosshair}<span>${t(lang, 'setCrosshair')}</span></button>
          <button class="btn-primary btn-ico" data-act="settings">${ICONS.settings}<span>${t(lang, 'settings')}</span></button>
          <input type="file" id="openvaim-file-input" accept=".json" class="hidden" />
        </div>
      </div>

      <div class="lobby-body">
        <nav class="lobby-tabs" aria-label="Training Modes">
          <div class="lobby-tabs-main">
            ${tabs
              .map(
                (tb) => `
              <button class="lobby-tab ${tb.id === this.activeCategory ? 'active' : ''}" data-cat="${tb.id}">
                ${tb.label}
              </button>`,
              )
              .join('')}
          </div>
          <div class="lobby-tabs-footer">
            <button class="rail-util-btn" data-act="playlist">${ICONS.playlist}<span>${lang === 'th' ? 'Playlist ซ้อม' : 'Warmup'}</span></button>
            <button class="rail-util-btn" data-act="import">${ICONS.importFile}<span>${lang === 'th' ? 'นำเข้า JSON' : 'Import JSON'}</span></button>
          </div>
        </nav>

        <section class="lobby-cards" aria-label="Scenario List">
          ${list
            .map((entry) => {
              const isSel = entry.item.id === selected.item.id;
              const best = this.store.getBestScore(entry.item.id, entry.item.defaultRank);
              const baseStats = this.store.getBaselineStats(entry.item.id, entry.item.defaultRank);
              const lastRun = baseStats.recent.length > 0 ? baseStats.recent[baseStats.recent.length - 1] : null;
              const title = lang === 'th' ? entry.item.nameTh : entry.item.name;
              const desc = lang === 'th' ? entry.item.descriptionTh : entry.item.description;
              const rules = entry.scene.doc.rules;
              const dur = rules.duration;
              const movable = entry.item.configurablePractice && isSel ? this.playerMovable : rules.playerMovable;
              const scoreLabel = rules.reactionMode
                ? baseStats.bestReactionMs > 0
                  ? `${lang === 'th' ? 'เร็วสุด' : 'Best'}: ${baseStats.bestReactionMs}ms`
                  : t(lang, 'noRecord')
                : `${t(lang, 'bestScore')}: ${best > 0 ? best.toLocaleString() : t(lang, 'noRecord')}`;
              return `
                <article class="drill-card ${isSel ? 'active' : ''}" data-scenario="${entry.item.id}">
                  <div class="drill-card-head">
                    <div class="drill-card-title">
                      <span>${title}</span>
                      ${
                        lastRun
                          ? `<span class="rank-chip" style="border-color:${ENEMY_RANKS[lastRun.grade].color};color:${ENEMY_RANKS[lastRun.grade].color};">${ENEMY_RANKS[lastRun.grade].label.toUpperCase()}</span>`
                          : ''
                      }
                    </div>
                    <div class="drill-card-score">${scoreLabel}</div>
                  </div>
                  <div class="drill-card-desc">${desc}</div>
                  <div class="drill-tags">
                    <span class="drill-tag ${movable ? 'mode-move' : 'mode-lock'}">${movable ? ICONS.moveArrows : ICONS.aimLock}<span>${movable ? (lang === 'th' ? 'เดิน + เล็ง' : 'MOVE + AIM') : (lang === 'th' ? 'AIM LOCK' : 'AIM LOCK')}</span></span>
                    <span class="drill-tag">${entry.item.mapId}</span>
                    <span class="drill-tag">${rules.reactionMode ? `${rules.reactionTrials ?? 15} ${lang === 'th' ? 'รอบ' : 'trials'}` : dur > 0 ? `${dur}s` : t(lang, 'unlimited')}</span>
                    <span class="drill-tag">${WEAPON_SPECS[rules.weapon].name}</span>
                    ${rules.reactionMode ? '<span class="drill-tag accent">REACTION</span>' : ''}
                    ${rules.requiredHitsToKill && rules.requiredHitsToKill > 1 ? `<span class="drill-tag accent">${rules.requiredHitsToKill}-SHOT</span>` : ''}
                    ${entry.item.subMode === 'micro' ? '<span class="drill-tag accent">MICRO</span>' : ''}
                    ${entry.item.subMode === 'benchmark' ? '<span class="drill-tag accent">BENCHMARK</span>' : ''}
                    ${rules.antiFlash ? '<span class="drill-tag accent">ANTI-FLASH</span>' : ''}
                    ${rules.scoring === 'tracking' ? '<span class="drill-tag accent">TRACKING</span>' : ''}
                  </div>
                </article>`;
            })
            .join('')}
        </section>

        <aside class="lobby-config" aria-label="Training Configuration">
          <div class="config-heading">${t(lang, 'trainingSettings')}</div>
          <div class="lobby-config-scroll">
          <div class="mode-rule-note">${this.getModeRuleNote(selected, lang)}</div>

          ${
            selected.item.configurablePractice
              ? `
            <div class="config-row">
              <div class="config-label"><span>${t(lang, 'killGoal')}</span></div>
              <div class="seg-group">
                ${[0, 50, 100]
                  .map(
                    (g) => `
                  <button class="seg-btn ${this.killGoal === g ? 'active' : ''}" data-goal="${g}">
                    ${g === 0 ? t(lang, 'unlimited') : g}
                  </button>`,
                  )
                  .join('')}
              </div>
            </div>

            <div class="config-row">
              <div class="config-label"><span>${t(lang, 'botArmor')}</span></div>
              <div class="seg-group">
                ${([0, 25, 50] as const)
                  .map(
                    (a) => `
                  <button class="seg-btn ${this.botArmor === a ? 'active' : ''}" data-armor="${a}">
                    ${a === 0 ? t(lang, 'off') : a}
                  </button>`,
                  )
                  .join('')}
              </div>
            </div>

            <div class="config-row">
              <div class="config-label"><span>${t(lang, 'botMove')}</span></div>
              <div class="seg-group">
                <button class="seg-btn ${this.botMoving ? 'active' : ''}" data-move="1">${t(lang, 'moving')}</button>
                <button class="seg-btn ${!this.botMoving ? 'active' : ''}" data-move="0">${t(lang, 'static')}</button>
              </div>
            </div>

            <div class="config-row">
              <div class="config-label"><span>${lang === 'th' ? 'การเคลื่อนที่ผู้เล่น' : 'Player Movement'}</span></div>
              <div class="seg-group">
                <button class="seg-btn ${!this.playerMovable ? 'active' : ''}" data-pmove="0">${lang === 'th' ? 'ล็อกจุดยืน' : 'Fixed'}</button>
                <button class="seg-btn ${this.playerMovable ? 'active' : ''}" data-pmove="1">${lang === 'th' ? 'เดินอิสระ' : 'Free'}</button>
              </div>
            </div>
          `
              : ''
          }

          ${
            selected.scene.doc.rules.reactionMode
              ? `
            <div class="config-row">
              <div class="config-label">
                <span>${lang === 'th' ? 'ระดับความไว (5 Tiers)' : 'Reaction Tier (5 Modes)'}</span>
                <span style="color:${ENEMY_RANKS[this.rank].color}">${Math.round((REACTION_WINDOW_BY_RANK[this.rank] ?? 0.55) * 1000)}ms</span>
              </div>
              <div class="seg-group">
                ${(
                  [
                    ['iron', '750'],
                    ['silver', '550'],
                    ['gold', '400'],
                    ['diamond', '300'],
                    ['radiant', '230'],
                  ] as [EnemyRank, string][]
                )
                  .map(
                    ([rk, msLbl]) => `
                  <button class="seg-btn ${this.rank === rk ? 'active' : ''}" data-react-rank="${rk}">
                    ${msLbl}
                  </button>`,
                  )
                  .join('')}
              </div>
            </div>
          `
              : `
            <div class="config-row">
              <div class="config-label">
                <span>${t(lang, 'enemyRank')}</span>
                <span style="color:${ENEMY_RANKS[this.rank].color}">${lang === 'th' ? ENEMY_RANKS[this.rank].labelTh : ENEMY_RANKS[this.rank].label}</span>
              </div>
              <select class="val-select" id="lobby-rank-select">
                ${RANK_ORDER.map(
                  (rk) => `<option value="${rk}" ${rk === this.rank ? 'selected' : ''}>${lang === 'th' ? ENEMY_RANKS[rk].labelTh : ENEMY_RANKS[rk].label}</option>`,
                ).join('')}
              </select>
            </div>
          `
          }

          <div class="config-row">
            <div class="config-label"><span>${t(lang, 'weapon')}</span></div>
            <select class="val-select" id="lobby-weapon-select">
              ${PLAYABLE_WEAPONS.map(
                (w) => `<option value="${w}" ${w === this.weapon ? 'selected' : ''}>${WEAPON_SPECS[w].name}</option>`,
              ).join('')}
            </select>
          </div>

          <div class="config-row config-checks">
            <button class="val-choice ${this.headshotsOnly ? 'active' : ''}" id="lobby-hs-toggle">
              <span class="val-diamond"></span>
              <span>${t(lang, 'headshotsOnly')}</span>
            </button>
            <button class="val-choice ${settings.basic.infiniteAmmo ? 'active' : ''}" id="lobby-inf-ammo">
              <span class="val-diamond"></span>
              <span>${lang === 'th' ? 'กระสุนไม่จำกัด' : 'Infinite Ammo'}</span>
            </button>
            <button class="val-choice ${settings.basic.recoilEnabled ? 'active' : ''}" id="lobby-recoil">
              <span class="val-diamond"></span>
              <span>${lang === 'th' ? 'แรงดีดปืน' : 'Recoil'}</span>
            </button>
            <button class="val-choice ${settings.basic.playerInvincible ? 'active' : ''}" id="lobby-god">
              <span class="val-diamond"></span>
              <span>${lang === 'th' ? 'อมตะ' : 'No Death'}</span>
            </button>
          </div>
          </div>

          <div class="start-wrap">
            <div class="sens-summary-line">
              <span>TOUCH ${settings.sensitivity.touch.overallPercent}%</span>
              <span>GYRO ${settings.sensitivity.gyro.mode.toUpperCase()} ${settings.sensitivity.gyro.overallPercent}%</span>
            </div>
            <button class="btn-primary start-cta" id="lobby-start-btn">${t(lang, 'startTraining')}</button>
          </div>
        </aside>
      </div>
    `;

    this.bindEvents(selected);
  }

  private bindEvents(selected: ScenarioEntry): void {
    this.root.querySelectorAll<HTMLButtonElement>('[data-cat]').forEach((btn) => {
      btn.onclick = () => {
        const cat = btn.dataset.cat as TrainingCategory;
        this.activeCategory = cat;
        const first = this.scenarios.find((s) => s.item.category === cat);
        if (first) {
          this.selectedId = first.item.id;
          this.syncDefaultsFromSelected();
        }
        this.render();
      };
    });

    this.root.querySelectorAll<HTMLElement>('[data-scenario]').forEach((card) => {
      card.onclick = () => {
        const id = card.dataset.scenario;
        if (id && id !== this.selectedId) {
          this.selectedId = id;
          this.syncDefaultsFromSelected();
          this.render();
        }
      };
    });

    this.root.querySelectorAll<HTMLButtonElement>('[data-goal]').forEach((btn) => {
      btn.onclick = () => {
        this.killGoal = Number(btn.dataset.goal);
        this.render();
      };
    });
    this.root.querySelectorAll<HTMLButtonElement>('[data-armor]').forEach((btn) => {
      btn.onclick = () => {
        this.botArmor = Number(btn.dataset.armor) as 0 | 25 | 50;
        this.render();
      };
    });
    this.root.querySelectorAll<HTMLButtonElement>('[data-move]').forEach((btn) => {
      btn.onclick = () => {
        this.botMoving = btn.dataset.move === '1';
        this.render();
      };
    });
    this.root.querySelectorAll<HTMLButtonElement>('[data-pmove]').forEach((btn) => {
      btn.onclick = () => {
        this.playerMovable = btn.dataset.pmove === '1';
        this.render();
      };
    });
    this.root.querySelectorAll<HTMLButtonElement>('[data-react-rank]').forEach((btn) => {
      btn.onclick = () => {
        this.rank = btn.dataset.reactRank as EnemyRank;
        this.render();
      };
    });

    const rankSel = this.root.querySelector<HTMLSelectElement>('#lobby-rank-select');
    if (rankSel) {
      rankSel.onchange = () => {
        this.rank = rankSel.value as EnemyRank;
        this.render();
      };
    }

    const wepSel = this.root.querySelector<HTMLSelectElement>('#lobby-weapon-select');
    if (wepSel) {
      wepSel.onchange = () => {
        this.weapon = wepSel.value as WeaponId;
      };
    }

    this.root.querySelector<HTMLButtonElement>('#lobby-hs-toggle')?.addEventListener('click', () => {
      this.headshotsOnly = !this.headshotsOnly;
      this.render();
    });
    this.root.querySelector<HTMLButtonElement>('#lobby-inf-ammo')?.addEventListener('click', () => {
      this.store.update((s) => (s.basic.infiniteAmmo = !s.basic.infiniteAmmo));
      this.render();
    });
    this.root.querySelector<HTMLButtonElement>('#lobby-recoil')?.addEventListener('click', () => {
      this.store.update((s) => (s.basic.recoilEnabled = !s.basic.recoilEnabled));
      this.render();
    });
    this.root.querySelector<HTMLButtonElement>('#lobby-god')?.addEventListener('click', () => {
      this.store.update((s) => (s.basic.playerInvincible = !s.basic.playerInvincible));
      this.render();
    });

    const startBtn = this.root.querySelector<HTMLButtonElement>('#lobby-start-btn');
    if (startBtn) {
      startBtn.onclick = () => {
        const basic = this.store.get().basic;
        this.callbacks.onStartScenario(selected, {
          rank: this.rank,
          weapon: this.weapon,
          targetKillGoal: this.killGoal,
          botArmor: this.botArmor,
          botMoving: this.botMoving,
          playerMovable: selected.item.configurablePractice ? this.playerMovable : selected.scene.doc.rules.playerMovable,
          headshotsOnly: this.headshotsOnly,
          infiniteAmmo: basic.infiniteAmmo,
          recoilEnabled: basic.recoilEnabled,
          playerInvincible: basic.playerInvincible,
        });
      };
    }

    const fileInput = this.root.querySelector<HTMLInputElement>('#openvaim-file-input');
    this.root.querySelectorAll<HTMLButtonElement>('[data-act]').forEach((btn) => {
      btn.onclick = () => {
        const act = btn.dataset.act;
        if (act === 'settings') this.callbacks.onOpenSettings('basic');
        else if (act === 'crosshair') this.callbacks.onOpenSettings('crosshair');
        else if (act === 'packs') this.callbacks.onOpenSettings('packs');
        else if (act === 'hud') this.callbacks.onOpenHudEditor();
        else if (act === 'playlist') this.callbacks.onStartPlaylist('warmup-daily');
        else if (act === 'benchmark') this.callbacks.onStartPlaylist('baseline-benchmark');
        else if (act === 'import') fileInput?.click();
        else if (act === 'fullscreen') this.callbacks.onToggleFullscreen?.();
      };
    });

    if (fileInput) {
      fileInput.onchange = async () => {
        const file = fileInput.files?.[0];
        if (!file) return;
        const text = await file.text();
        this.callbacks.onImportScenarioJson(text);
        fileInput.value = '';
      };
    }
  }
}
