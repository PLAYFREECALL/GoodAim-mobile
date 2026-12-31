import type { AdaptiveHint, EnemyRank, RoundResult, WeaponId } from './types';

export interface WarmupStage {
  scenarioId: string;
  rank: EnemyRank;
  weapon: WeaponId;
  duration: number;
  labelTh: string;
  labelEn: string;
}

/**
 * Full Warm-Up Flow (0% -> 25% -> 50% -> 75% -> 100% Readiness),
 * inspired by AimX's guided pre-match warm-up pipeline.
 */
export const FULL_WARMUP_STAGES: WarmupStage[] = [
  {
    scenarioId: 'reaction-close',
    rank: 'gold',
    weapon: 'vandal',
    duration: 30,
    labelTh: '1/4 ปลุกปฏิกิริยา (Reaction)',
    labelEn: '1/4 Reaction Wakeup',
  },
  {
    scenarioId: 'shooting-micro-correction',
    rank: 'off',
    weapon: 'vandal',
    duration: 30,
    labelTh: '2/4 ปรับเป้าระยะสั้น (Micro)',
    labelEn: '2/4 Micro Precision',
  },
  {
    scenarioId: 'skill-tracking',
    rank: 'off',
    weapon: 'phantom',
    duration: 30,
    labelTh: '3/4 ลากเป้านิ่ง (Tracking)',
    labelEn: '3/4 Smooth Tracking',
  },
  {
    scenarioId: 'preaim-ascent-a',
    rank: 'platinum',
    weapon: 'vandal',
    duration: 45,
    labelTh: '4/4 เคลียร์มุมจริง (Pre-Aim)',
    labelEn: '4/4 Tactical Pre-Aim',
  },
];

/**
 * AimX / Aiming.Pro style Adaptive Coach:
 * Diagnoses overshoot/undershoot bias, accuracy, headshot ratio, reaction speed,
 * and movement errors from a completed round, then recommends the next weakness-fixing drill.
 */
export function computeAdaptiveHint(result: RoundResult): AdaptiveHint {
  const overshoot = result.overshootPct ?? 0;
  const undershoot = result.undershootPct ?? 0;
  const moveErrShots = result.shotsLog.filter((s) => s.movementErrorDeg > 0.35).length;
  const moveErrRate = result.shotsLog.length > 0 ? moveErrShots / result.shotsLog.length : 0;

  // 1. Movement / Counter-Strafe Discipline issue
  if (moveErrRate >= 0.35 && result.shots >= 10) {
    return {
      weakness: 'movement',
      recommendedScenarioId: 'duel-1v1-arena',
      titleTh: '1v1 Arena (ฝึกหยุดยิง ADAD)',
      titleEn: '1v1 Arena (Counter-Strafe Duel)',
      reasonTh: `ยิงขณะยังเคลื่อนที่ ${Math.round(moveErrRate * 100)}% แนะนำฝึกหยุดใน Deadzone ก่อนลั่นไก`,
      reasonEn: `${Math.round(moveErrRate * 100)}% shots fired while moving — drill counter-strafe deadzone stops.`,
    };
  }

  // 2. Overshoot bias (flicking past targets -> train Micro Correction or Gyro Micro)
  if (result.accuracy < 62 && overshoot >= 58 && result.shots >= 12) {
    return {
      weakness: 'overshoot',
      recommendedScenarioId: 'shooting-micro-correction',
      titleTh: 'Micro Correction (ลดอาการลากเลยเป้า)',
      titleEn: 'Micro Correction (Fix Overshoot)',
      reasonTh: `พบอาการลากเลยเป้า (Overshoot ${overshoot}%) แนะนำฝึกหยุดเป้าและปรับละเอียด หรือลด Sens ลงเล็กน้อย`,
      reasonEn: `Overshoot bias detected (${overshoot}% of misses) — train micro-stops or nudge sensitivity down.`,
    };
  }

  // 3. Undershoot bias (stopping short -> train Spidershot wide flicks)
  if (result.accuracy < 62 && undershoot >= 58 && result.shots >= 12) {
    return {
      weakness: 'undershoot',
      recommendedScenarioId: 'orb-spidershot',
      titleTh: 'Spidershot (แก้ลากไม่ถึงเป้า)',
      titleEn: 'Spidershot (Fix Undershoot)',
      reasonTh: `พบอาการลากไม่ถึงเป้า (Undershoot ${undershoot}%) แนะนำฝึกสะบัดระยะกว้างแล้วดึงกลับกลาง`,
      reasonEn: `Undershoot bias detected (${undershoot}% of misses) — practice wider center-to-edge flicks.`,
    };
  }

  // 4. Low overall accuracy -> Miss = Vanish or Aim Rhythm
  if (result.accuracy < 45 && result.shots >= 10) {
    return {
      weakness: 'accuracy',
      recommendedScenarioId: 'vanish-onechance',
      titleTh: 'Miss = Vanish (เน้นนัดแรกชัวร์)',
      titleEn: 'Miss = Vanish (First-Bullet Discipline)',
      reasonTh: `ความแม่นยำ ${result.accuracy}% แนะนำฝึกชะลอมือแล้วเล็งให้ชัวร์ก่อนกดยิงนัดแรก`,
      reasonEn: `Accuracy was ${result.accuracy}% — build first-bullet discipline where misses punish immediately.`,
    };
  }

  // 5. Low headshot rate on humanoid drills -> Micro Correction / Double Shot
  if (!result.isReactionMode && result.kills >= 6 && result.headshotPct < 38) {
    return {
      weakness: 'headshot',
      recommendedScenarioId: 'shooting-doubleshot',
      titleTh: 'Double Shot (ฝึกเล็งระดับหัว 2 นัด)',
      titleEn: 'Double Shot (Head-Level Burst)',
      reasonTh: `อัตรา Headshot ${result.headshotPct}% แนะนำฝึกคุมระดับเป้าที่ความสูงศีรษะ`,
      reasonEn: `Headshot rate was ${result.headshotPct}% — reinforce head-level crosshair placement.`,
    };
  }

  // 6. Slow reaction / acquisition speed -> Reaction Close or Aim Rhythm
  if (result.avgReactionMs > 520 && result.kills >= 5) {
    return {
      weakness: 'speed',
      recommendedScenarioId: 'rhythm-bpm-drill',
      titleTh: 'Aim Rhythm (เร่งจังหวะยิงตาม BPM)',
      titleEn: 'Aim Rhythm (BPM Cadence)',
      reasonTh: `ความไวเฉลี่ย ${result.avgReactionMs}ms แนะนำฝึกยิงคุมจังหวะ 120 BPM เพื่อเพิ่มความสม่ำเสมอ`,
      reasonEn: `Average acquisition was ${result.avgReactionMs}ms — build faster cadence with 120 BPM rhythm drill.`,
    };
  }

  // 7. Strong baseline -> push advanced dynamic/switchtrack or tactical retake
  const nextPick =
    result.scenarioId === 'skill-switchtrack'
      ? {
          id: 'orb-dynamic-pasu',
          th: 'Dynamic Clicking (เป้าลอย/เด้ง Pasu)',
          en: 'Dynamic Clicking (Pasu / B180)',
        }
      : result.scenarioId === 'orb-dynamic-pasu'
        ? {
            id: 'retake-spike-ascent',
            th: 'Retake Spike (จำลองกู้ระเบิดจริง)',
            en: 'Retake Spike (Live Site Clear)',
          }
        : {
            id: 'skill-switchtrack',
            th: 'Target Switching (Switchtrack)',
            en: 'Target Switching (Switchtrack)',
          };

  return {
    weakness: 'balanced',
    recommendedScenarioId: nextPick.id,
    titleTh: nextPick.th,
    titleEn: nextPick.en,
    reasonTh: 'ฟอร์มสมดุลและแม่นยำดีมาก! พร้อมขยับไปด่านขั้นสูงต่อได้เลย',
    reasonEn: 'Strong balanced form! Step up to a higher-intensity transfer drill next.',
  };
}
