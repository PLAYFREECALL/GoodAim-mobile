import type { ScenarioEntry } from '@sim/types';

export interface DailyChallengeInfo {
  dateKey: string;
  seed: number;
  seedLabel: string;
  entry: ScenarioEntry;
}

/**
 * Computes YYYY-MM-DD in the user's local calendar so every player on the same day
 * gets the exact same fixed-seed Daily Challenge scenario (inspired by Aimflare).
 */
export function getLocalDateKey(date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function hashDateToSeed(dateKey: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < dateKey.length; i++) {
    h ^= dateKey.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return (h % 2147483000) + 1001;
}

const DAILY_POOL_IDS = [
  'shooting-micro-correction',
  'orb-spidershot',
  'orb-dynamic-pasu',
  'skill-switchtrack',
  'vanish-onechance',
  'rhythm-bpm-drill',
  'retake-spike-ascent',
  'duel-1v1-arena',
] as const;

export function buildDailyChallenge(
  scenarios: ScenarioEntry[],
  date = new Date(),
): DailyChallengeInfo {
  const dateKey = getLocalDateKey(date);
  const seed = hashDateToSeed(dateKey);
  const seedLabel = `SEED-${seed.toString(36).toUpperCase().slice(0, 6)}`;

  const poolId = DAILY_POOL_IDS[seed % DAILY_POOL_IDS.length];
  const base =
    scenarios.find((s) => s.item.id === poolId) ??
    scenarios.find((s) => s.item.id === 'shooting-challenge') ??
    scenarios[0];

  const clonedDoc = structuredClone(base.scene.doc);
  clonedDoc.rules.fixedSeed = seed;
  clonedDoc.rules.dailyDateKey = dateKey;
  if (!clonedDoc.rules.spikeMode && !clonedDoc.rules.reactionMode) {
    clonedDoc.rules.duration = 60;
  }

  const entry: ScenarioEntry = {
    item: {
      ...base.item,
      id: `daily-${dateKey}`,
      name: `Daily Challenge (${dateKey}) — ${base.item.name}`,
      nameTh: `ภารกิจประจำวัน (${dateKey}) — ${base.item.nameTh}`,
      description: `Fixed daily seed (${seedLabel}) — identical spawns & timing for everyone today.`,
      descriptionTh: `ด่านประจำวัน Seed คงที่ (${seedLabel}) จุดเกิดบอทเหมือนกันทุกคนตลอดวันนี้`,
      subMode: 'daily',
      shareCode: `daily-${dateKey}`,
    },
    scene: {
      doc: clonedDoc,
      authorNickname: 'GoodAim Daily',
    },
  };

  return {
    dateKey,
    seed,
    seedLabel,
    entry,
  };
}
