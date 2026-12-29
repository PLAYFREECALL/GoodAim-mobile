import { ENEMY_RANKS, RANK_ORDER } from '@sim/rulesets/drills';
import { PLAYABLE_WEAPONS, WEAPON_SPECS } from '@sim/rulesets/weapons';
import type { RoundConfigOverride } from '@sim/round';
import type { EnemyRank, ScenarioEntry, TrainingCategory, WeaponId } from '@sim/types';
import type { SettingsStore } from '@state/settings';
import { t } from './i18n';

export interface LobbyCallbacks {
  onStartScenario: (entry: ScenarioEntry, override: RoundConfigOverride) => void;
  onStartPlaylist: (playlistId: string) => void;
  onOpenSettings: (initialTab?: 'basic' | 'hud' | 'audiovideo' | 'agents' | 'sensitivity' | 'crosshair') => void;
  onOpenHudEditor: () => void;
  onImportScenarioJson: (jsonText: string) => void;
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
    this.headshotsOnly = Boolean(sel.scene.doc.rules.headshotsOnly);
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
          <div class="brand-badge">V</div>
          <div>
            <div class="brand-title">GoodAim Valm</div>
            <div class="brand-sub">${t(lang, 'appSubtitle')}</div>
          </div>
        </div>
        <div class="lobby-actions">
          <button class="btn-secondary" data-act="playlist">${t(lang, 'playlistWarmup')}</button>
          <button class="btn-secondary" data-act="import">${t(lang, 'importJson')}</button>
          <button class="btn-secondary" data-act="hud">${t(lang, 'hudLayoutBtn')}</button>
          <button class="btn-secondary" data-act="crosshair">${t(lang, 'setCrosshair')}</button>
          <button class="btn-secondary" data-act="sensitivity">${t(lang, 'setSensitivity')}</button>
          <button class="btn-primary" data-act="settings" style="padding:7px 14px;font-size:12px;">${t(lang, 'settings')}</button>
          <input type="file" id="openvaim-file-input" accept=".json" class="hidden" />
        </div>
      </div>

      <div class="lobby-body">
        <nav class="lobby-tabs" aria-label="Training Modes">
          ${tabs
            .map(
              (tb) => `
            <button class="lobby-tab ${tb.id === this.activeCategory ? 'active' : ''}" data-cat="${tb.id}">
              ${tb.label}
            </button>`,
            )
            .join('')}
        </nav>

        <section class="lobby-cards" aria-label="Scenario List">
          ${list
            .map((entry) => {
              const isSel = entry.item.id === selected.item.id;
              const best = this.store.getBestScore(entry.item.id, entry.item.defaultRank);
              const title = lang === 'th' ? entry.item.nameTh : entry.item.name;
              const desc = lang === 'th' ? entry.item.descriptionTh : entry.item.description;
              const dur = entry.scene.doc.rules.duration;
              return `
                <article class="drill-card ${isSel ? 'active' : ''}" data-scenario="${entry.item.id}">
                  <div class="drill-card-head">
                    <div class="drill-card-title">${title}</div>
                    <div class="drill-card-score">
                      ${t(lang, 'bestScore')}: ${best > 0 ? best.toLocaleString() : t(lang, 'noRecord')}
                    </div>
                  </div>
                  <div class="drill-card-desc">${desc}</div>
                  <div class="drill-tags">
                    <span class="drill-tag accent">${entry.item.mapId}</span>
                    <span class="drill-tag">${dur > 0 ? `${dur}s` : t(lang, 'unlimited')}</span>
                    <span class="drill-tag">${WEAPON_SPECS[entry.scene.doc.rules.weapon].name}</span>
                    ${entry.scene.doc.rules.antiFlash ? '<span class="drill-tag accent">ANTI-FLASH</span>' : ''}
                    ${entry.scene.doc.rules.scoring === 'tracking' ? '<span class="drill-tag accent">TRACKING</span>' : ''}
                  </div>
                </article>`;
            })
            .join('')}
        </section>

        <aside class="lobby-config" aria-label="Training Configuration">
          <div class="config-heading">${t(lang, 'trainingSettings')}</div>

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
          `
              : ''
          }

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

          <div class="config-row">
            <div class="config-label"><span>${t(lang, 'weapon')}</span></div>
            <select class="val-select" id="lobby-weapon-select">
              ${PLAYABLE_WEAPONS.map(
                (w) => `<option value="${w}" ${w === this.weapon ? 'selected' : ''}>${WEAPON_SPECS[w].name}</option>`,
              ).join('')}
            </select>
          </div>

          <div class="config-row">
            <button class="val-choice ${this.headshotsOnly ? 'active' : ''}" id="lobby-hs-toggle">
              <span class="val-diamond"></span>
              <span>${t(lang, 'headshotsOnly')}</span>
            </button>
          </div>

          <div class="start-wrap">
            <div style="font-size:10.5px;color:var(--text-muted);display:flex;justify-content:space-between;">
              <span>Touch: ${settings.sensitivity.touch.overallPercent}% (${settings.sensitivity.touch.rotationMode})</span>
              <span>Gyro: ${settings.sensitivity.gyro.mode.toUpperCase()} ${settings.sensitivity.gyro.overallPercent}%</span>
            </div>
            <button class="btn-primary" id="lobby-start-btn">${t(lang, 'startTraining')}</button>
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

    const hsBtn = this.root.querySelector<HTMLButtonElement>('#lobby-hs-toggle');
    if (hsBtn) {
      hsBtn.onclick = () => {
        this.headshotsOnly = !this.headshotsOnly;
        this.render();
      };
    }

    const startBtn = this.root.querySelector<HTMLButtonElement>('#lobby-start-btn');
    if (startBtn) {
      startBtn.onclick = () => {
        this.callbacks.onStartScenario(selected, {
          rank: this.rank,
          weapon: this.weapon,
          targetKillGoal: this.killGoal,
          botArmor: this.botArmor,
          botMoving: this.botMoving,
          headshotsOnly: this.headshotsOnly,
        });
      };
    }

    const fileInput = this.root.querySelector<HTMLInputElement>('#openvaim-file-input');
    this.root.querySelectorAll<HTMLButtonElement>('[data-act]').forEach((btn) => {
      btn.onclick = () => {
        const act = btn.dataset.act;
        if (act === 'settings') this.callbacks.onOpenSettings('basic');
        else if (act === 'sensitivity') this.callbacks.onOpenSettings('sensitivity');
        else if (act === 'crosshair') this.callbacks.onOpenSettings('crosshair');
        else if (act === 'hud') this.callbacks.onOpenHudEditor();
        else if (act === 'playlist') this.callbacks.onStartPlaylist('warmup-daily');
        else if (act === 'import') fileInput?.click();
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
