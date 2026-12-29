import { createDefaultCrosshairProfile, type CrosshairProfile } from '@crosshair/types';
import { cloneHudLayout, type HudLayoutConfig } from '@input/hudLayout';
import { createDefaultSensitivity, type SensitivitySettings } from '@input/sensitivity';
import type { EnemyRank, WeaponId } from '@sim/types';

export type AppLanguage = 'th' | 'en';
export type GraphicsQuality = 'low' | 'medium' | 'high';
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
  autoRestartOnDeath: boolean;
  autoRestartOnWin: boolean;
  showFps: boolean;
  selectedAgent: 'jett' | 'reyna' | 'iso' | 'chamber' | 'neon' | 'raze';
}

export interface AudioVideoSettings {
  quality: GraphicsQuality;
  fpsLimit: 30 | 60 | 90 | 120 | 0; // 0 = unlimited
  resolutionScale: number; // 0.6..1.0
  masterVolume: number; // 0..1
  sfxVolume: number; // 0..1
  hitVolume: number; // 0..1
  hitSound: HitSoundType;
}

export interface PlaylistItem {
  scenarioId: string;
  rank: EnemyRank;
  weapon: WeaponId;
}

export interface SavedPlaylist {
  id: string;
  name: string;
  items: PlaylistItem[];
}

export interface AppSettings {
  version: number;
  basic: BasicSettings;
  audioVideo: AudioVideoSettings;
  sensitivity: SensitivitySettings;
  crosshair: CrosshairProfile;
  hudLayout: HudLayoutConfig;
  bestScores: Record<string, number>; // key: `${scenarioId}:${rank}`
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
      autoRestartOnDeath: false,
      autoRestartOnWin: false,
      showFps: true,
      selectedAgent: 'jett',
    },
    audioVideo: {
      quality: 'medium',
      fpsLimit: 120,
      resolutionScale: 0.9,
      masterVolume: 0.75,
      sfxVolume: 0.8,
      hitVolume: 0.9,
      hitSound: 'porphyr',
    },
    sensitivity: createDefaultSensitivity(),
    crosshair: createDefaultCrosshairProfile(),
    hudLayout: cloneHudLayout('skix-claw'),
    bestScores: {},
    playlists: [
      {
        id: 'warmup-daily',
        name: 'Daily VALORANT Mobile Warmup',
        items: [
          { scenarioId: 'orb-gridshot', rank: 'off', weapon: 'vandal' },
          { scenarioId: 'shooting-practice', rank: 'off', weapon: 'vandal' },
          { scenarioId: 'shooting-antiflash', rank: 'gold', weapon: 'vandal' },
          { scenarioId: 'preaim-ascent-a', rank: 'platinum', weapon: 'vandal' },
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

  getBestScore(scenarioId: string, rank: EnemyRank): number {
    return this.data.bestScores[`${scenarioId}:${rank}`] ?? 0;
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
