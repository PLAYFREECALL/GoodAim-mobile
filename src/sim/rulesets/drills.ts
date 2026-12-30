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

/**
 * 5-tier Reaction Speed windows (inspired by OKIAIMX reaction trainer), mapped cleanly onto VALORANT ranks.
 * Tier 1 Easy (750ms) -> Tier 2 Normal (550ms) -> Tier 3 Hard (400ms) -> Tier 4 Expert (300ms) -> Tier 5 Pro (230ms).
 */
export const REACTION_WINDOW_BY_RANK: Record<EnemyRank, number> = {
  off: 1.2,
  iron: 0.75,
  bronze: 0.75,
  silver: 0.55,
  gold: 0.4,
  platinum: 0.4,
  diamond: 0.3,
  ascendant: 0.3,
  immortal: 0.23,
  radiant: 0.23,
};

export type BenchmarkTier = Exclude<EnemyRank, 'off'>;

export interface BenchmarkGrade {
  tier: BenchmarkTier;
  label: string;
  color: string;
  rating: number; // 0..100 normalized skill index
}

export function computeBenchmarkGrade(input: {
  score: number;
  accuracy: number;
  headshotPct: number;
  avgReactionMs: number;
  kills: number;
  reactionMisses?: number;
  isReactionMode?: boolean;
  elapsedSeconds: number;
}): BenchmarkGrade {
  let rating = 0;

  if (input.isReactionMode) {
    const totalTrials = Math.max(1, input.kills + (input.reactionMisses ?? 0));
    const hitRate = input.kills / totalTrials;
    const ms = input.avgReactionMs > 0 ? input.avgReactionMs : 999;
    // Map 170ms -> 100 pts, 650ms -> 10 pts, weighted by trial hit rate
    const speedPts = Math.max(0, Math.min(100, ((680 - ms) / (680 - 175)) * 100));
    rating = Math.round(speedPts * 0.72 + hitRate * 100 * 0.28);
  } else {
    const mins = Math.max(0.25, input.elapsedSeconds / 60);
    const spm = input.score / mins;
    // Typical 60s range scores: ~8k Iron, ~20k Gold, ~35k Diamond, ~50k+ Radiant
    const scorePts = Math.max(0, Math.min(100, (spm / 52000) * 100));
    const accPts = Math.max(0, Math.min(100, input.accuracy * 1.15));
    const hsPts = Math.max(0, Math.min(100, input.headshotPct));
    rating = Math.round(scorePts * 0.52 + accPts * 0.28 + hsPts * 0.2);
  }

  let tier: BenchmarkTier = 'iron';
  if (rating >= 92) tier = 'radiant';
  else if (rating >= 84) tier = 'immortal';
  else if (rating >= 75) tier = 'ascendant';
  else if (rating >= 66) tier = 'diamond';
  else if (rating >= 56) tier = 'platinum';
  else if (rating >= 46) tier = 'gold';
  else if (rating >= 34) tier = 'silver';
  else if (rating >= 22) tier = 'bronze';

  return {
    tier,
    label: ENEMY_RANKS[tier].label.toUpperCase(),
    color: ENEMY_RANKS[tier].color,
    rating,
  };
}
