import { describe, expect, it } from 'vitest';
import { BUILTIN_SCENARIOS, getScenarioById } from '@scenarios/builtin';
import { parseOpenVaimScenarioJson } from '@scenarios/importer';
import { DrillRoundEngine } from '@sim/round';
import { computeBenchmarkGrade } from '@sim/rulesets/drills';
import { SettingsStore } from '@state/settings';

const IDLE_INPUT = {
  forward: 0,
  right: 0,
  walk: false,
  crouch: false,
  jump: false,
  fire: false,
};

describe('Scenarios & openVaim schemaVersion 2 importer', () => {
  it('loads and steps all built-in scenarios without error', () => {
    expect(BUILTIN_SCENARIOS.length).toBeGreaterThanOrEqual(16);
    for (const entry of BUILTIN_SCENARIOS) {
      const round = new DrillRoundEngine(entry, {}, {}, 1234);
      if (entry.scene.doc.rules.reactionMode) {
        // Reaction drills hold before first peek, then spawn a bot within delay window
        expect(round.bots.length).toBe(0);
        let sawBot = false;
        for (let i = 0; i < 70; i++) {
          round.advanceFrame(0.05, IDLE_INPUT);
          if (round.bots.length > 0) {
            sawBot = true;
            break;
          }
        }
        expect(sawBot).toBe(true);
      } else {
        round.advanceFrame(0.05, IDLE_INPUT);
        expect(round.bots.length).toBeGreaterThan(0);
      }
    }
  });

  it('parses an authentic openVaim schemaVersion 2 JSON with stringified scene.doc', () => {
    const sample = JSON.stringify({
      item: {
        name: 'Ascent B Main Test',
        type: 'aim',
        mapId: 'ascent',
        shareCode: 'abcdef0123456789',
      },
      scene: {
        authorNickname: 'uncs',
        doc: JSON.stringify({
          schemaVersion: 2,
          meta: { name: 'Ascent B Main Test' },
          blocks: [{ position: [0, 1, -4], size: [2, 2, 2], color: '#334155' }],
          playerSpawn: { position: [0, 0, 8], yaw: 0 },
          spawners: [{ id: 's1', kind: 'fixed', position: [0, 0, -8], actorTemplateId: 'a1' }],
          actors: [{ id: 'a1', hp: 100, body: { shape: 'humanoid' }, behaviors: [{ kind: 'strafe', speed: 4.5 }] }],
          rules: { duration: 60, scoring: 'clicking', weapon: 'vandal', playerMovable: true },
        }),
      },
    });

    const entry = parseOpenVaimScenarioJson(sample);
    expect(entry.item.shareCode).toBe('abcdef0123456789');
    expect(entry.scene.doc.blocks.length).toBe(1);
    expect(entry.scene.doc.spawners.length).toBe(1);
    expect(entry.scene.doc.rules.weapon).toBe('vandal');
  });

  it('enforces 1.5s round-start grace period before Radiant bots can damage player and honors playerInvincible', () => {
    const ranked = BUILTIN_SCENARIOS.find((s) => s.item.id === 'shooting-ranked')!;
    const round = new DrillRoundEngine(ranked, { rank: 'radiant' }, {}, 777);

    // Simulate 1.2s (within 1.5s grace period) — player must take zero damage!
    for (let i = 0; i < 24; i++) {
      round.advanceFrame(0.05, IDLE_INPUT);
    }
    expect(round.playerHp).toBe(100);
    expect(round.playerArmor).toBe(50);
    expect(round.finished).toBe(false);

    // Invincible mode stays alive indefinitely even after 10 seconds under Radiant bots
    const godRound = new DrillRoundEngine(ranked, { rank: 'radiant', playerInvincible: true }, {}, 888);
    for (let i = 0; i < 200; i++) {
      godRound.advanceFrame(0.05, IDLE_INPUT);
    }
    expect(godRound.playerHp).toBe(100);
    expect(godRound.finished).toBe(false);
  });

  it('tracks False Starts, millisecond reaction hits, and misses in Reaction Speed Test', () => {
    const entry = getScenarioById('reaction-close')!;
    const events: string[] = [];
    const round = new DrillRoundEngine(
      entry,
      { rank: 'gold', recoilEnabled: false },
      { onReactionEvent: (k) => events.push(k) },
      42,
    );

    // Finish weapon equip animation (~0.5s) while still inside hold delay
    for (let i = 0; i < 12; i++) round.advanceFrame(0.05, IDLE_INPUT);

    // Fire early before bot spawns -> false start
    round.advanceFrame(0.05, { ...IDLE_INPUT, fire: true });
    expect(round.falseStarts).toBe(1);
    expect(events[0]).toBe('early');

    // Wait for bot to appear (release fire first)
    for (let i = 0; i < 80 && round.bots.length === 0; i++) {
      round.advanceFrame(0.05, IDLE_INPUT);
    }
    expect(round.bots.length).toBe(1);

    // Aim directly at bot's head & fire -> records reaction ms and eliminates bot
    const bot = round.bots[0];
    const eye = round.getEyePosition();
    const dx = bot.position.x - eye.x;
    const dz = bot.position.z - eye.z;
    const dy = bot.position.y + 1.66 - eye.y;
    round.yaw = Math.atan2(-dx, -dz);
    round.pitch = Math.atan2(dy, Math.hypot(dx, dz));
    round.advanceFrame(0.05, IDLE_INPUT);
    round.advanceFrame(0.05, { ...IDLE_INPUT, fire: true });

    expect(round.kills).toBe(1);
    expect(round.bestReactionMs).toBeGreaterThanOrEqual(50);
    expect(events).toContain('hit');
  });

  it('requires exactly 2 hits per bot in Double Shot (2-Tap Burst) drill', () => {
    const entry = getScenarioById('shooting-doubleshot')!;
    const round = new DrillRoundEngine(entry, { recoilEnabled: false }, {}, 99);
    expect(round.requiredHitsToKill).toBe(2);

    // Finish weapon equip animation
    for (let i = 0; i < 12; i++) round.advanceFrame(0.05, IDLE_INPUT);

    const bot = round.bots[0];
    const eye = round.getEyePosition();
    const dx = bot.position.x - eye.x;
    const dz = bot.position.z - eye.z;
    const dy = bot.position.y + 1.66 - eye.y;
    round.yaw = Math.atan2(-dx, -dz);
    round.pitch = Math.atan2(dy, Math.hypot(dx, dz));

    // Shot 1: headshot connects, but Double Shot keeps bot alive at 1/2 hits
    round.advanceFrame(0.02, { ...IDLE_INPUT, fire: true });
    expect(round.hits).toBe(1);
    expect(round.kills).toBe(0);
    expect(bot.hitsTaken).toBe(1);

    // Wait cooldown then fire Shot 2 -> kills bot
    for (let i = 0; i < 6; i++) round.advanceFrame(0.03, IDLE_INPUT);
    round.advanceFrame(0.02, { ...IDLE_INPUT, fire: true });
    expect(round.hits).toBe(2);
    expect(round.kills).toBe(1);
  });

  it('evaluates VALORANT Benchmark grades and tracks Personal Baseline delta', () => {
    const radReact = computeBenchmarkGrade({
      score: 18000,
      accuracy: 95,
      headshotPct: 90,
      avgReactionMs: 188,
      kills: 15,
      reactionMisses: 0,
      isReactionMode: true,
      elapsedSeconds: 30,
    });
    expect(radReact.tier).toBe('radiant');

    const ironBench = computeBenchmarkGrade({
      score: 4000,
      accuracy: 18,
      headshotPct: 10,
      avgReactionMs: 900,
      kills: 4,
      elapsedSeconds: 60,
    });
    expect(ironBench.tier).toBe('iron');

    const store = new SettingsStore();
    const run1 = store.recordRunHistory('skill-benchmark', 'off', {
      timestamp: 1000,
      score: 18000,
      kills: 16,
      accuracy: 50,
      headshotPct: 45,
      avgReactionMs: 420,
      bestReactionMs: 310,
      grade: 'gold',
      rating: 48,
    });
    expect(run1.totalRuns).toBe(1);
    expect(run1.baseline).toBeNull();

    const run2 = store.recordRunHistory('skill-benchmark', 'off', {
      timestamp: 2000,
      score: 26000,
      kills: 24,
      accuracy: 65,
      headshotPct: 60,
      avgReactionMs: 340,
      bestReactionMs: 255,
      grade: 'diamond',
      rating: 68,
    });
    expect(run2.totalRuns).toBe(2);
    expect(run2.baseline?.score).toBe(18000);
    expect(run2.bestScore).toBe(26000);
    expect(run2.bestReactionMs).toBe(255);
  });

  it('enforces stationary AIM LOCK vs movable drill rules and tracks bot velocities for rusher bots', () => {
    const stationaryIds = [
      'shooting-practice',
      'shooting-challenge',
      'orb-gridshot',
      'shooting-doubleshot',
      'shooting-micro-correction',
      'reaction-close',
      'reaction-long',
      'skill-tracking',
    ];
    for (const id of stationaryIds) {
      expect(getScenarioById(id)?.scene.doc.rules.playerMovable).toBe(false);
    }

    const movableIds = [
      'free-kingdom',
      'shooting-ranked',
      'shooting-antiflash',
      'agent-peek-drill',
      'skill-aimrush',
      'preaim-ascent-a',
      'hold-site-entry',
      'skill-benchmark',
    ];
    for (const id of movableIds) {
      expect(getScenarioById(id)?.scene.doc.rules.playerMovable).toBe(true);
    }

    // Verify Practice Mode supports overriding playerMovable: true
    const practice = getScenarioById('shooting-practice')!;
    const movablePractice = new DrillRoundEngine(practice, { playerMovable: true }, {}, 55);
    expect(movablePractice.playerMovable).toBe(true);

    // Verify rusher bots report non-zero velX/velZ while chasing player
    const rush = getScenarioById('skill-aimrush')!;
    const rushRound = new DrillRoundEngine(rush, { playerInvincible: true }, {}, 11);
    for (let i = 0; i < 6; i++) rushRound.advanceFrame(0.05, IDLE_INPUT);
    expect(rushRound.bots.some((b) => Math.hypot(b.velX, b.velZ) > 0.5)).toBe(true);
  });
});
