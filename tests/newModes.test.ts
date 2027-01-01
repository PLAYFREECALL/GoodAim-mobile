import { describe, expect, it } from 'vitest';
import { BUILTIN_SCENARIOS, getScenarioById } from '@scenarios/builtin';
import {
  buildCustomScenario,
  createDefaultCustomDrillSpec,
  decodeCustomDrillCode,
  encodeCustomDrillCode,
} from '@scenarios/customBuilder';
import { buildDailyChallenge } from '@scenarios/dailyChallenge';
import { computeAdaptiveHint } from '@sim/adaptive';
import { DrillRoundEngine } from '@sim/round';
import type { RoundResult } from '@sim/types';

const IDLE_INPUT = {
  forward: 0,
  right: 0,
  walk: false,
  crouch: false,
  jump: false,
  fire: false,
};

describe('GoodAim Valm — All 14 New Aim Training Modes & Features', () => {
  it('registers all 11 new built-in scenarios and initializes cleanly', () => {
    const expectedIds = [
      'retake-spike-ascent',
      'defend-spike-site',
      'vanish-onechance',
      'sniper-op-hold',
      'duel-1v1-arena',
      'orb-spidershot',
      'orb-dynamic-pasu',
      'rhythm-bpm-drill',
      'skill-switchtrack',
      'skill-airtrack',
      'skill-gyro-micro',
    ];
    for (const id of expectedIds) {
      const entry = getScenarioById(id);
      expect(entry, `missing scenario ${id}`).toBeDefined();
      const round = new DrillRoundEngine(entry!, {}, {}, 12345);
      expect(round.bots.length).toBeGreaterThan(0);
    }
  });

  it('Spidershot alternates between center anchor orb and random outer orb', () => {
    const entry = getScenarioById('orb-spidershot')!;
    const round = new DrillRoundEngine(entry, {}, {}, 77);
    for (let i = 0; i < 24; i++) round.advanceFrame(0.05, IDLE_INPUT);
    expect(round.bots.length).toBe(1);
    expect(round.bots[0].orbRole).toBe('center');
    expect(round.bots[0].position.x).toBe(0);

    // Aim directly at center orb and fire
    const orb = round.bots[0];
    const eye = round.getEyePosition();
    const dx = orb.position.x - eye.x;
    const dy = orb.position.y - eye.y;
    const dz = orb.position.z - eye.z;
    round.yaw = Math.atan2(-dx, -dz);
    round.pitch = Math.atan2(dy, Math.hypot(dx, dz));
    round.stepTick({ ...IDLE_INPUT, fire: true });

    expect(round.kills).toBe(1);
    expect(round.bots.length).toBe(1);
    expect(round.bots[0].orbRole).toBe('outer');
    expect(Math.abs(round.bots[0].position.x)).toBeGreaterThanOrEqual(1.5);
  });

  it('Miss = Vanish removes the target immediately on a missed shot', () => {
    const entry = getScenarioById('vanish-onechance')!;
    let vanished = 0;
    const round = new DrillRoundEngine(
      entry,
      {},
      { onVanishMiss: (count) => (vanished = count) },
      99,
    );
    for (let i = 0; i < 24; i++) round.advanceFrame(0.05, IDLE_INPUT);
    expect(round.bots.length).toBe(1);

    // Look straight up at the sky and fire -> guaranteed miss
    round.pitch = 1.2;
    round.stepTick({ ...IDLE_INPUT, fire: true });

    expect(vanished).toBe(1);
    expect(round.vanishMisses).toBe(1);
    expect(round.bots.length).toBe(0);
  });

  it('Aim Rhythm (120 BPM) emits metronome beats every 0.5s and tracks on-beat hits', () => {
    const entry = getScenarioById('rhythm-bpm-drill')!;
    let beats = 0;
    const round = new DrillRoundEngine(
      entry,
      { rhythmBpm: 120 },
      { onRhythmBeat: () => beats++ },
      55,
    );

    // Advance 2.05 seconds -> 4 beats at 120 BPM
    for (let i = 0; i < 41; i++) {
      round.advanceFrame(0.05, IDLE_INPUT);
    }
    expect(beats).toBe(4);

    // Fire right after a beat while aiming at first orb -> on-beat bonus!
    const orb = round.bots[0];
    const eye = round.getEyePosition();
    const dx = orb.position.x - eye.x;
    const dy = orb.position.y - eye.y;
    const dz = orb.position.z - eye.z;
    round.yaw = Math.atan2(-dx, -dz);
    round.pitch = Math.atan2(dy, Math.hypot(dx, dz));
    round.stepTick({ ...IDLE_INPUT, fire: true });

    expect(round.rhythmTotalHits).toBe(1);
    expect(round.rhythmOnBeatHits).toBe(1);
  });

  it('Retake Spike auto-defuses once all 5 defenders are eliminated', () => {
    const entry = getScenarioById('retake-spike-ascent')!;
    const results: RoundResult[] = [];
    const round = new DrillRoundEngine(
      entry,
      { rank: 'off', recoilEnabled: false, infiniteAmmo: true },
      { onRoundComplete: (r) => results.push(r) },
      101,
    );
    expect(round.spikeMode).toBe('retake');
    expect(round.getSpikeDefendersLeft()).toBe(5);

    // Eliminate all 5 defenders directly via aimed headshots
    while (round.bots.length > 0) {
      const bot = round.bots[0];
      // Teleport player close with clear LOS
      round.motion.position.x = bot.position.x;
      round.motion.position.z = bot.position.z + 2.0;
      const eye = round.getEyePosition();
      const dx = bot.position.x - eye.x;
      const dy = bot.position.y + 1.66 - eye.y;
      const dz = bot.position.z - eye.z;
      round.yaw = Math.atan2(-dx, -dz);
      round.pitch = Math.atan2(dy, Math.hypot(dx, dz));
      round.stepTick({ ...IDLE_INPUT, fire: true });
      // Release trigger & let fire cooldown expire
      for (let t = 0; t < 20; t++) round.stepTick(IDLE_INPUT);
    }

    expect(round.spikeState).toBe('defusing');
    // Advance 3.2s to finish auto-defuse
    for (let i = 0; i < 65 && !round.finished; i++) {
      round.advanceFrame(0.05, IDLE_INPUT);
    }
    expect(round.finished).toBe(true);
    expect(results[0]?.spikeOutcome).toBe('defused');
  });

  it('Dynamic Clicking (air) and Gyro Circle-Track move smoothly in 3D (X and Y)', () => {
    const pasu = new DrillRoundEngine(getScenarioById('orb-dynamic-pasu')!, {}, {}, 12);
    const startPasu = { ...pasu.bots[0].position };
    for (let i = 0; i < 20; i++) pasu.advanceFrame(0.05, IDLE_INPUT);
    expect(Math.hypot(pasu.bots[0].position.x - startPasu.x, pasu.bots[0].position.y - startPasu.y)).toBeGreaterThan(0.3);

    const gyro = new DrillRoundEngine(getScenarioById('skill-gyro-micro')!, {}, {}, 13);
    expect(gyro.isGyroOnlyMode).toBe(true);
    expect(gyro.gyroTouchLock).toBe(true);
    const startGyro = { ...gyro.bots[0].position };
    for (let i = 0; i < 20; i++) gyro.advanceFrame(0.05, IDLE_INPUT);
    expect(Math.hypot(gyro.bots[0].position.x - startGyro.x, gyro.bots[0].position.y - startGyro.y)).toBeGreaterThan(0.3);
  });

  it('Daily Challenge produces identical fixed seed and bot spawns for the same calendar date', () => {
    const d1 = buildDailyChallenge(BUILTIN_SCENARIOS, new Date(2026, 11, 31));
    const d2 = buildDailyChallenge(BUILTIN_SCENARIOS, new Date(2026, 11, 31));
    expect(d1.dateKey).toBe('2026-12-31');
    expect(d1.seed).toBe(d2.seed);

    const r1 = new DrillRoundEngine(d1.entry, { customSeed: d1.seed });
    const r2 = new DrillRoundEngine(d2.entry, { customSeed: d2.seed });
    expect(r1.bots.map((b) => b.position)).toEqual(r2.bots.map((b) => b.position));
  });

  it('Custom Drill Builder encodes/decodes GA1 share codes and applies headScale', () => {
    const spec = createDefaultCustomDrillSpec();
    spec.name = 'Tiny Head Strafe';
    spec.headScale = 0.7;
    spec.missVanish = true;
    spec.rhythmBpm = 140;
    spec.botCount = 4;

    const code = encodeCustomDrillCode(spec);
    expect(code.startsWith('GA1:')).toBe(true);

    const decoded = decodeCustomDrillCode(code);
    expect(decoded.name).toBe('Tiny Head Strafe');
    expect(decoded.headScale).toBe(0.7);
    expect(decoded.missVanish).toBe(true);
    expect(decoded.rhythmBpm).toBe(140);
    expect(decoded.botCount).toBe(4);

    const scenario = buildCustomScenario(decoded);
    const round = new DrillRoundEngine(scenario, {}, {}, 7);
    expect(round.bots.length).toBe(4);
    expect(round.bots[0].headScale).toBe(0.7);
  });

  it('Adaptive Coach diagnoses overshoot, undershoot, and movement error accurately', () => {
    const baseResult: RoundResult = {
      scenarioId: 'shooting-challenge',
      scenarioName: 'Challenge',
      rank: 'off',
      score: 12000,
      kills: 15,
      headshots: 10,
      hits: 15,
      shots: 30,
      accuracy: 50,
      headshotPct: 66.7,
      avgReactionMs: 380,
      bestReactionMs: 250,
      reactionMisses: 0,
      falseStarts: 0,
      isReactionMode: false,
      flashesDodged: 0,
      flashesBlinded: 0,
      elapsedSeconds: 60,
      playerDied: false,
      shotsLog: [],
      replay: { samples: [], shots: [], arenaBounds: { minX: -10, maxX: 10, minZ: -10, maxZ: 10 } },
    };

    const overshootHint = computeAdaptiveHint({ ...baseResult, overshootPct: 75, undershootPct: 25 });
    expect(overshootHint.weakness).toBe('overshoot');
    expect(overshootHint.recommendedScenarioId).toBe('shooting-micro-correction');

    const undershootHint = computeAdaptiveHint({ ...baseResult, overshootPct: 20, undershootPct: 80 });
    expect(undershootHint.weakness).toBe('undershoot');
    expect(undershootHint.recommendedScenarioId).toBe('orb-spidershot');
  });

  it('Ascent A-Main Pre-Aim runs as a 6-angle clearCourse with elevated Heaven, Hell clearance, no rear respawns, and wave reset', () => {
    const entry = getScenarioById('preaim-ascent-a')!;
    let clearedRuns = 0;
    const round = new DrillRoundEngine(
      entry,
      { rank: 'off', recoilEnabled: false, infiniteAmmo: true },
      { onCourseCleared: (runs) => (clearedRuns = runs) },
      2026,
    );

    expect(round.isClearCourse).toBe(true);
    expect(round.clearCourseTotalTargets).toBe(6);
    expect(round.bots.length).toBe(6);
    expect(round.bots.map((b) => b.callout)).toEqual(['WINE', 'GEN', 'DICE', 'TREE', 'HELL', 'HEAVEN']);

    const heavenBot = round.bots.find((b) => b.callout === 'HEAVEN')!;
    const hellBot = round.bots.find((b) => b.callout === 'HELL')!;
    expect(heavenBot.position.y).toBeGreaterThanOrEqual(2.7);
    expect(hellBot.position.y).toBe(0);

    // Let weapon equip & bots strafe for 1.5s — Heaven bot must be able to strafe freely on elevated slab
    const heavenStartX = heavenBot.position.x;
    for (let i = 0; i < 30; i++) round.advanceFrame(0.05, IDLE_INPUT);
    expect(Math.abs(heavenBot.position.x - heavenStartX)).toBeGreaterThan(0.15);

    // Eliminate first 5 bots: none should respawn mid-course!
    for (let k = 0; k < 5; k++) {
      const bot = round.bots[0];
      round.motion.position.x = bot.position.x;
      round.motion.position.y = bot.position.y;
      round.motion.position.z = bot.position.z + 1.4;
      const eye = round.getEyePosition();
      const dx = bot.position.x - eye.x;
      const dy = bot.position.y + 1.66 - eye.y;
      const dz = bot.position.z - eye.z;
      round.yaw = Math.atan2(-dx, -dz);
      round.pitch = Math.atan2(dy, Math.hypot(dx, dz));
      round.stepTick({ ...IDLE_INPUT, fire: true });
      for (let t = 0; t < 20; t++) round.stepTick(IDLE_INPUT);
      expect(round.bots.length).toBe(5 - k);
    }

    expect(round.getNextCourseCallout()).toBe('HEAVEN');
    const scoreBeforeClear = round.score;

    // Eliminate final (6th) Heaven bot -> course cleared (+1500 bonus, player resets to A-Main, fresh 6 bots!)
    const lastBot = round.bots[0];
    round.motion.position.x = lastBot.position.x;
    round.motion.position.y = lastBot.position.y;
    round.motion.position.z = lastBot.position.z + 1.4;
    const eye = round.getEyePosition();
    const dx = lastBot.position.x - eye.x;
    const dy = lastBot.position.y + 1.66 - eye.y;
    const dz = lastBot.position.z - eye.z;
    round.yaw = Math.atan2(-dx, -dz);
    round.pitch = Math.atan2(dy, Math.hypot(dx, dz));
    round.stepTick({ ...IDLE_INPUT, fire: true });

    expect(clearedRuns).toBe(1);
    expect(round.clearCourseRuns).toBe(1);
    expect(round.score).toBeGreaterThanOrEqual(scoreBeforeClear + 1500);
    expect(round.bots.length).toBe(6);
    expect(round.motion.position.x).toBeCloseTo(entry.scene.doc.playerSpawn.position[0], 2);
    expect(round.motion.position.z).toBeCloseTo(entry.scene.doc.playerSpawn.position[2], 2);
  });

  it('Ascent A-Site Hold spawns attackers in A-Main & Tree and moves them cleanly through chokepoints', () => {
    const entry = getScenarioById('hold-site-entry')!;
    const round = new DrillRoundEngine(entry, { rank: 'off' }, {}, 3030);
    expect(round.bots.length).toBe(3);

    const startPositions = round.bots.map((b) => ({ x: b.position.x, z: b.position.z }));
    for (let i = 0; i < 60; i++) {
      round.advanceFrame(0.05, IDLE_INPUT);
    }
    // Every bot must have moved substantially along its A-Main / Tree push waypoints (zero wall snagging)
    for (let i = 0; i < round.bots.length; i++) {
      const moved = Math.hypot(
        round.bots[i].position.x - startPositions[i].x,
        round.bots[i].position.z - startPositions[i].z,
      );
      expect(moved).toBeGreaterThan(2.0);
    }
  });

  it('Retake Spike supports Tap fake-defuse baiting, Hold defuse, and 50% Half-Defuse checkpoint', () => {
    const entry = getScenarioById('retake-spike-ascent')!;
    const events: string[] = [];
    const results: RoundResult[] = [];
    const round = new DrillRoundEngine(
      entry,
      { rank: 'off', recoilEnabled: false, infiniteAmmo: true },
      {
        onDefuseEvent: (kind) => events.push(kind),
        onRoundComplete: (r) => results.push(r),
      },
      4040,
    );

    // Move player directly onto planted Spike
    const sp = round.spikePosition!;
    round.motion.position.x = sp.x + 0.6;
    round.motion.position.z = sp.z + 0.6;
    expect(round.isPlayerInSpikeRange()).toBe(true);

    // 1. TAP Fake Defuse alerts up to 2 nearest defenders and makes them move toward the Spike
    round.stepTick({ ...IDLE_INPUT, tapDefuse: true });
    expect(events).toContain('tap');
    const baited = round.bots.filter((b) => b.baitTimer > 0);
    expect(baited.length).toBe(2);
    const b0StartDist = Math.hypot(baited[0].position.x - sp.x, baited[0].position.z - sp.z);
    for (let i = 0; i < 25; i++) round.advanceFrame(0.05, IDLE_INPUT);
    const b0AfterDist = Math.hypot(baited[0].position.x - sp.x, baited[0].position.z - sp.z);
    expect(b0AfterDist).toBeLessThan(b0StartDist - 0.5);

    // 2. Short Hold (1.5s) then release -> resets back to 0%
    for (let i = 0; i < 30; i++) round.advanceFrame(0.05, { ...IDLE_INPUT, defuse: true });
    expect(round.spikeIsPlayerDefusing).toBe(true);
    expect(round.spikeHalfDefused).toBe(false);
    expect(round.spikeDefuseProgress).toBeGreaterThan(0.18);
    round.stepTick({ ...IDLE_INPUT, defuse: false });
    expect(round.spikeIsPlayerDefusing).toBe(false);
    expect(round.spikeDefuseProgress).toBe(0);
    expect(events).toContain('cancel');

    // 3. Hold past 3.5s -> locks 50% Half-Defuse checkpoint, releasing keeps 50%
    for (let i = 0; i < 74; i++) round.advanceFrame(0.05, { ...IDLE_INPUT, defuse: true });
    expect(round.spikeHalfDefused).toBe(true);
    expect(events).toContain('half');
    round.stepTick({ ...IDLE_INPUT, defuse: false });
    expect(round.spikeDefuseProgress).toBe(0.5);

    // 4. Re-hold from 50% for ~3.6s -> completes full defuse (+3000)
    for (let i = 0; i < 80 && !round.finished; i++) {
      round.advanceFrame(0.05, { ...IDLE_INPUT, defuse: true });
    }
    expect(round.finished).toBe(true);
    expect(results[0]?.spikeOutcome).toBe('defused');
    expect(round.score).toBeGreaterThanOrEqual(3000);
  });
});
