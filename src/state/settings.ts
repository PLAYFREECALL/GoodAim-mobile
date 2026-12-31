import { createDefaultCrosshairProfile, type CrosshairProfile } from '@crosshair/types';
import type { HapticsMode } from '@input/haptics';
import { cloneHudLayout, type HudLayoutConfig } from '@input/hudLayout';
import { createDefaultSensitivity, type SensitivitySettings } from '@input/sensitivity';
import type { CustomDrillSpec } from '@scenarios/customBuilder';
import type { BenchmarkTier } from '@sim/rulesets/drills';
import type { EnemyRank, WeaponId } from '@sim/types';

export type AppLanguage = 'th' | 'en';
export type GraphicsQuality = 'low' | 'medium' | 'high' | 'ultra';
export type FpsLimitOption = 30 | 60 | 90 | 120 | 144 | 0;
export type ErrorGraphMode = 'off' | 'graph' | 'numbers';
export type HitSoundType = 'porphyr' | 'synth' | 'crisp';

export interface BasicSettings {
  language: AppLanguage;
  enemyHighlightColor: '#ff1b00' | '#ff00e7' | '#ffec03';
  weaponHand: 'right' | 'left';
  bulletTracers: boolean;
  rotatingMinimap: boolean;
  errorGraphMode: ErrorGraphMode;
  preAimXray: boolean;
  infiniteAmmo: boolean;
  recoilEnabled: boolean;
  playerInvincible: boolean;
  autoRestartOnDeath: boolean;
  autoRestartOnWin: boolean;
  showFps: boolean;
  selectedAgent: 'jett' | 'reyna' | 'iso' | 'chamber' | 'neon' | 'raze';
  useAssetPack: boolean;
  botAgentSkin: 'random' | 'jett' | 'reyna' | 'iso' | 'chamber' | 'neon' | 'raze' | 'clove' | 'omen' | 'sage' | 'sova' | 'cypher';
  fov: number; // Horizontal FOV in degrees (80..120, default 103 like VALORANT)
  viewmodelOffsetX: number; // -10..+10 (+ pushes gun outward away from crosshair)
  viewmodelOffsetY: number; // -10..+10 (+ raises gun, - lowers gun)
  viewmodelOffsetZ: number; // -10..+10 (+ pushes gun farther forward, - pulls closer)
}

export interface AudioVideoSettings {
  quality: GraphicsQuality;
  fpsLimit: FpsLimitOption; // 0 = Native Max / Unlimited
  resolutionScale: number; // 0.5..1.0
  sustainedPerformance: boolean;
  haptics: HapticsMode;
  masterVolume: number; // 0..1
  sfxVolume: number; // 0..1
  hitVolume: number; // 0..1
  hitSound: HitSoundType;
}

export interface PlaylistItem {
  scenarioId: string;
  rank: EnemyRank;
  weapon: WeaponId;
  duration?: number;
}

export interface SavedPlaylist {
  id: string;
  name: string;
  items: PlaylistItem[];
}

export interface DrillRunRecord {
  timestamp: number;
  score: number;
  kills: number;
  accuracy: number;
  headshotPct: number;
  avgReactionMs: number;
  bestReactionMs: number;
  grade: BenchmarkTier;
  rating: number;
}

export interface ScenarioBaselineStats {
  baseline: DrillRunRecord | null;
  previous: DrillRunRecord | null;
  bestScore: number;
  bestReactionMs: number;
  recent: DrillRunRecord[];
  totalRuns: number;
}

export interface AppSettings {
  version: number;
  basic: BasicSettings;
  audioVideo: AudioVideoSettings;
  sensitivity: SensitivitySettings;
  crosshair: CrosshairProfile;
  hudLayout: HudLayoutConfig;
  bestScores: Record<string, number>; // key: `${scenarioId}:${rank}`
  drillHistory: Record<string, DrillRunRecord[]>; // key: `${scenarioId}:${rank}`
  dailyBestScores: Record<string, number>; // key: YYYY-MM-DD
  customDrills: CustomDrillSpec[];
  playlists: SavedPlaylist[];
}

const STORAGE_KEY = 'goodaim-valm-settings-v1';

export function createDefaultSettings(): AppSettings {
  return {
    version: 1,
    basic: {
      language: 'th',
      enemyHighlightColor: '#ff1b00',
      weaponHand: 'right',
      bulletTracers: true,
      rotatingMinimap: true,
      errorGraphMode: 'graph',
      preAimXray: false,
      infiniteAmmo: false,
      recoilEnabled: true,
      playerInvincible: false,
      autoRestartOnDeath: false,
      autoRestartOnWin: false,
      showFps: true,
      selectedAgent: 'jett',
      useAssetPack: true,
      botAgentSkin: 'random',
      fov: 103,
      viewmodelOffsetX: 0,
      viewmodelOffsetY: 0,
      viewmodelOffsetZ: 0,
    },
    audioVideo: {
      quality: 'high',
      fpsLimit: 0,
      resolutionScale: 0.95,
      sustainedPerformance: false,
      haptics: 'high',
      masterVolume: 0.75,
      sfxVolume: 0.8,
      hitVolume: 0.9,
      hitSound: 'porphyr',
    },
    sensitivity: createDefaultSensitivity(),
    crosshair: createDefaultCrosshairProfile(),
    hudLayout: cloneHudLayout('skix-claw'),
    bestScores: {},
    drillHistory: {},
    dailyBestScores: {},
    customDrills: [],
    playlists: [
      {
        id: 'warmup-daily',
        name: 'Full Warm-Up Flow (0% → 100%)',
        items: [
          { scenarioId: 'reaction-close', rank: 'gold', weapon: 'vandal', duration: 30 },
          { scenarioId: 'shooting-micro-correction', rank: 'off', weapon: 'vandal', duration: 30 },
          { scenarioId: 'skill-tracking', rank: 'off', weapon: 'phantom', duration: 30 },
          { scenarioId: 'preaim-ascent-a', rank: 'platinum', weapon: 'vandal', duration: 45 },
        ],
      },
      {
        id: 'baseline-benchmark',
        name: 'Baseline & Benchmark Routine (4 Drills)',
        items: [
          { scenarioId: 'shooting-micro-correction', rank: 'off', weapon: 'vandal' },
          { scenarioId: 'shooting-doubleshot', rank: 'off', weapon: 'vandal' },
          { scenarioId: 'reaction-close', rank: 'gold', weapon: 'vandal' },
          { scenarioId: 'skill-benchmark', rank: 'off', weapon: 'vandal' },
        ],
      },
    ],
  };
}

function deepMerge<T extends Record<string, unknown>>(base: T, patch: Record<string, unknown>): T {
  const out: Record<string, unknown> = { ...base };
  for (const [k, v] of Object.entries(patch)) {
    if (
      v &&
      typeof v === 'object' &&
      !Array.isArray(v) &&
      base[k] &&
      typeof base[k] === 'object' &&
      !Array.isArray(base[k])
    ) {
      out[k] = deepMerge(base[k] as Record<string, unknown>, v as Record<string, unknown>);
    } else if (v !== undefined) {
      out[k] = v;
    }
  }
  return out as T;
}

export class SettingsStore {
  private data: AppSettings;
  private listeners = new Set<(settings: AppSettings) => void>();

  constructor() {
    this.data = this.load();
  }

  get(): AppSettings {
    return this.data;
  }

  update(mutator: (draft: AppSettings) => void): void {
    mutator(this.data);
    this.save();
    for (const fn of this.listeners) fn(this.data);
  }

  subscribe(fn: (settings: AppSettings) => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  recordScore(scenarioId: string, rank: EnemyRank, score: number): boolean {
    const key = `${scenarioId}:${rank}`;
    const prev = this.data.bestScores[key] ?? 0;
    if (score > prev) {
      this.data.bestScores[key] = score;
      this.save();
      for (const fn of this.listeners) fn(this.data);
      return true;
    }
    return false;
  }

  recordRunHistory(scenarioId: string, rank: EnemyRank, run: DrillRunRecord): ScenarioBaselineStats {
    const key = `${scenarioId}:${rank}`;
    if (!this.data.drillHistory) this.data.drillHistory = {};
    const list = this.data.drillHistory[key] ? [...this.data.drillHistory[key]] : [];
    const baseline = list.length > 0 ? list[0] : null;
    const previous = list.length > 0 ? list[list.length - 1] : null;
    list.push(run);
    // Always preserve index 0 (initial baseline) + most recent 11 runs
    if (list.length > 12) {
      const trimmed = [list[0], ...list.slice(list.length - 11)];
      this.data.drillHistory[key] = trimmed;
    } else {
      this.data.drillHistory[key] = list;
    }
    this.save();
    for (const fn of this.listeners) fn(this.data);
    return this.computeBaselineStats(key, baseline, previous);
  }

  getBaselineStats(scenarioId: string, rank: EnemyRank): ScenarioBaselineStats {
    const key = `${scenarioId}:${rank}`;
    const list = this.data.drillHistory?.[key] ?? [];
    const baseline = list.length > 0 ? list[0] : null;
    const previous = list.length > 1 ? list[list.length - 2] : null;
    return this.computeBaselineStats(key, baseline, previous);
  }

  private computeBaselineStats(
    key: string,
    baseline: DrillRunRecord | null,
    previous: DrillRunRecord | null,
  ): ScenarioBaselineStats {
    const list = this.data.drillHistory?.[key] ?? [];
    let bestScore = this.data.bestScores[key] ?? 0;
    let bestReactionMs = 0;
    for (const r of list) {
      if (r.score > bestScore) bestScore = r.score;
      const ms = r.bestReactionMs > 0 ? r.bestReactionMs : r.avgReactionMs;
      if (ms > 0 && (bestReactionMs === 0 || ms < bestReactionMs)) {
        bestReactionMs = ms;
      }
    }
    return {
      baseline,
      previous,
      bestScore,
      bestReactionMs,
      recent: list.slice(-8),
      totalRuns: list.length,
    };
  }

  getBestScore(scenarioId: string, rank: EnemyRank): number {
    return this.data.bestScores[`${scenarioId}:${rank}`] ?? 0;
  }

  recordDailyScore(dateKey: string, score: number): boolean {
    if (!this.data.dailyBestScores) this.data.dailyBestScores = {};
    const prev = this.data.dailyBestScores[dateKey] ?? 0;
    if (score > prev) {
      this.data.dailyBestScores[dateKey] = score;
      this.save();
      for (const fn of this.listeners) fn(this.data);
      return true;
    }
    return false;
  }

  getDailyBestScore(dateKey: string): number {
    return this.data.dailyBestScores?.[dateKey] ?? 0;
  }

  saveCustomDrill(spec: CustomDrillSpec): void {
    if (!this.data.customDrills) this.data.customDrills = [];
    const idx = this.data.customDrills.findIndex((d) => d.id === spec.id);
    if (idx >= 0) this.data.customDrills[idx] = spec;
    else this.data.customDrills.unshift(spec);
    this.save();
    for (const fn of this.listeners) fn(this.data);
  }

  deleteCustomDrill(id: string): void {
    if (!this.data.customDrills) return;
    this.data.customDrills = this.data.customDrills.filter((d) => d.id !== id);
    this.save();
    for (const fn of this.listeners) fn(this.data);
  }

  resetAll(): void {
    this.data = createDefaultSettings();
    this.save();
    for (const fn of this.listeners) fn(this.data);
  }

  private load(): AppSettings {
    const defaults = createDefaultSettings();
    if (typeof localStorage === 'undefined') return defaults;
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return defaults;
      const parsed = JSON.parse(raw) as Record<string, unknown>;
      return deepMerge(defaults as unknown as Record<string, unknown>, parsed) as unknown as AppSettings;
    } catch {
      return defaults;
    }
  }

  private save(): void {
    if (typeof localStorage === 'undefined') return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.data));
    } catch {
      // Ignore quota errors
    }
  }
}
