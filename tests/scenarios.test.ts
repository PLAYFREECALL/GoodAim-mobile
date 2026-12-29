import { describe, expect, it } from 'vitest';
import { BUILTIN_SCENARIOS } from '@scenarios/builtin';
import { parseOpenVaimScenarioJson } from '@scenarios/importer';
import { DrillRoundEngine } from '@sim/round';

describe('Scenarios & openVaim schemaVersion 2 importer', () => {
  it('loads and steps all built-in scenarios without error', () => {
    expect(BUILTIN_SCENARIOS.length).toBeGreaterThanOrEqual(10);
    for (const entry of BUILTIN_SCENARIOS) {
      const round = new DrillRoundEngine(entry, {}, {}, 1234);
      round.advanceFrame(0.05, {
        forward: 0,
        right: 0,
        walk: false,
        crouch: false,
        jump: false,
        fire: false,
      });
      expect(round.bots.length).toBeGreaterThan(0);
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
});
