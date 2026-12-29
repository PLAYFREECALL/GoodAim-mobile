import type { EnemyRank } from '../types';

export interface RankProfile {
  id: EnemyRank;
  label: string;
  labelTh: string;
  reactionMin: number; // seconds
  reactionMax: number;
  aimErrorDeg: number;
  heads: boolean;
  color: string;
}

/**
 * Ported directly from openVaim `native/data/rulesets/upstream-drills.json`.
 */
export const ENEMY_RANKS: Record<EnemyRank, RankProfile> = {
  off: {
    id: 'off',
    label: 'Off (Passive)',
    labelTh: 'ปิด (บอทไม่ยิงสวน)',
    reactionMin: 99,
    reactionMax: 99,
    aimErrorDeg: 90,
    heads: false,
    color: '#6b7888',
  },
  iron: {
    id: 'iron',
    label: 'Iron',
    labelTh: 'Iron',
    reactionMin: 0.9,
    reactionMax: 1.1,
    aimErrorDeg: 9.0,
    heads: false,
    color: '#808080',
  },
  bronze: {
    id: 'bronze',
    label: 'Bronze',
    labelTh: 'Bronze',
    reactionMin: 0.75,
    reactionMax: 0.9,
    aimErrorDeg: 7.0,
    heads: false,
    color: '#a87544',
  },
  silver: {
    id: 'silver',
    label: 'Silver',
    labelTh: 'Silver',
    reactionMin: 0.6,
    reactionMax: 0.75,
    aimErrorDeg: 5.5,
    heads: false,
    color: '#c4cdd6',
  },
  gold: {
    id: 'gold',
    label: 'Gold',
    labelTh: 'Gold',
    reactionMin: 0.5,
    reactionMax: 0.62,
    aimErrorDeg: 4.5,
    heads: false,
    color: '#eab308',
  },
  platinum: {
    id: 'platinum',
    label: 'Platinum',
    labelTh: 'Platinum',
    reactionMin: 0.42,
    reactionMax: 0.52,
    aimErrorDeg: 3.5,
    heads: true,
    color: '#22d3ee',
  },
  diamond: {
    id: 'diamond',
    label: 'Diamond',
    labelTh: 'Diamond',
    reactionMin: 0.34,
    reactionMax: 0.44,
    aimErrorDeg: 2.8,
    heads: true,
    color: '#c084fc',
  },
  ascendant: {
    id: 'ascendant',
    label: 'Ascendant',
    labelTh: 'Ascendant',
    reactionMin: 0.28,
    reactionMax: 0.36,
    aimErrorDeg: 2.2,
    heads: true,
    color: '#10b981',
  },
  immortal: {
    id: 'immortal',
    label: 'Immortal',
    labelTh: 'Immortal',
    reactionMin: 0.22,
    reactionMax: 0.3,
    aimErrorDeg: 1.6,
    heads: true,
    color: '#f43f5e',
  },
  radiant: {
    id: 'radiant',
    label: 'Radiant',
    labelTh: 'Radiant',
    reactionMin: 0.17,
    reactionMax: 0.23,
    aimErrorDeg: 1.1,
    heads: true,
    color: '#fef08a',
  },
};

export const RANK_ORDER: EnemyRank[] = [
  'off',
  'iron',
  'bronze',
  'silver',
  'gold',
  'platinum',
  'diamond',
  'ascendant',
  'immortal',
  'radiant',
];

export const SCORING_RULES = {
  killPoints: {
    head: 1000,
    body: 600,
    legs: 300,
  },
  reactionBonus: 300,
  quickReaction: 0.3,
  slowReaction: 1.5,
  trackingPoints: 36000,
  trackingBody: 0.5,
} as const;

/**
 * Ported from openVaim `drill_flash.cpp` / `upstream-drills.json`
 */
export const FLASH_RULES = {
  popSeconds: 0.6,
  maxBlindSeconds: 1.1,
  minAffectedSeconds: 0.075,
  turnAwayDegrees: 120,
  fullBlindDegrees: 55,
  speed: 14.0,
} as const;

export function computeKillScore(zone: 'head' | 'body' | 'legs', reactionSec: number): number {
  const base = SCORING_RULES.killPoints[zone];
  const clamped = Math.max(
    SCORING_RULES.quickReaction,
    Math.min(SCORING_RULES.slowReaction, reactionSec),
  );
  const ratio =
    1 -
    (clamped - SCORING_RULES.quickReaction) /
      (SCORING_RULES.slowReaction - SCORING_RULES.quickReaction);
  return Math.round(base + SCORING_RULES.reactionBonus * ratio);
}
