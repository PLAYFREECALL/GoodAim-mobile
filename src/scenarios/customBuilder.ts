import { WEAPON_SPECS } from '@sim/rulesets/weapons';
import type {
  EnemyRank,
  ScenarioActorBehavior,
  ScenarioBlock,
  ScenarioEntry,
  ScenarioSpawner,
  WeaponId,
} from '@sim/types';

export type CustomMovementKind = 'still' | 'strafe' | 'air' | 'circle' | 'peek' | 'duel';
export type CustomMapTheme = 'kingdom' | 'ascent' | 'boxyard' | 'tracking';

export interface CustomDrillSpec {
  id: string;
  name: string;
  mapTheme: CustomMapTheme;
  weapon: WeaponId;
  duration: number; // 15..180
  botCount: number; // 1..6
  targetShape: 'humanoid' | 'sphere';
  headScale: number; // 0.6..1.6
  movement: CustomMovementKind;
  botRank: EnemyRank;
  playerMovable: boolean;
  headshotsOnly: boolean;
  missVanish: boolean;
  rhythmBpm: number; // 0 or 90/120/140/160
  gyroOnly: boolean;
  scoring: 'clicking' | 'tracking';
}

export function createDefaultCustomDrillSpec(): CustomDrillSpec {
  return {
    id: `custom-${Date.now().toString(36)}`,
    name: 'My Custom Drill',
    mapTheme: 'kingdom',
    weapon: 'vandal',
    duration: 60,
    botCount: 3,
    targetShape: 'humanoid',
    headScale: 1.0,
    movement: 'strafe',
    botRank: 'off',
    playerMovable: false,
    headshotsOnly: false,
    missVanish: false,
    rhythmBpm: 0,
    gyroOnly: false,
    scoring: 'clicking',
  };
}

function defaultBlocksForTheme(theme: CustomMapTheme): ScenarioBlock[] {
  if (theme === 'ascent') {
    return [
      { position: [0, 1.4, -2.5], size: [1.4, 2.8, 1.4], color: '#475569', material: 'concrete' },
      { position: [-5.5, 1.6, -6.5], size: [2.2, 3.2, 1.2], color: '#334155', material: 'concrete' },
      { position: [5.5, 1.6, -6.5], size: [2.2, 3.2, 1.2], color: '#334155', material: 'concrete' },
    ];
  }
  if (theme === 'boxyard') {
    return [
      { position: [-3.5, 1.1, -5.0], size: [1.8, 2.2, 1.8], color: '#5c4b3b', material: 'wood' },
      { position: [3.5, 1.1, -5.0], size: [1.8, 2.2, 1.8], color: '#5c4b3b', material: 'wood' },
    ];
  }
  return [
    { position: [0, 0.5, 2.0], size: [14, 1.0, 0.5], color: '#2b394a', material: 'metal' },
  ];
}

export function buildCustomScenario(spec: CustomDrillSpec): ScenarioEntry {
  const count = Math.max(1, Math.min(6, Math.round(spec.botCount)));
  const headScale = Math.max(0.6, Math.min(1.6, Number(spec.headScale) || 1.0));
  const duration = Math.max(15, Math.min(180, Math.round(spec.duration)));
  const weapon: WeaponId = spec.weapon in WEAPON_SPECS ? spec.weapon : 'vandal';

  const behaviors: ScenarioActorBehavior[] = [{ kind: 'respawn', mode: 'reSpawner' }];
  if (spec.movement === 'strafe') {
    behaviors.push({ kind: 'strafe', speed: 5.2, distance: 3.4, counterStrafe: true });
  } else if (spec.movement === 'duel') {
    behaviors.push({ kind: 'duel', speed: 5.4, distance: 4.0, counterStrafe: true });
  } else if (spec.movement === 'air') {
    behaviors.push({ kind: 'air', speed: 4.2, distance: 4.5, verticalRange: 1.6 });
  } else if (spec.movement === 'circle') {
    behaviors.push({ kind: 'circle', speed: 2.8, distance: 2.6, verticalRange: 0.95 });
  } else if (spec.movement === 'peek') {
    behaviors.push({
      kind: 'cross',
      speed: 5.4,
      waypoints: [
        [-4.5, 0, -6.5],
        [4.5, 0, -6.5],
      ],
    });
  }

  const spawners: ScenarioSpawner[] = [];
  const isSphere = spec.targetShape === 'sphere' || spec.movement === 'air' || spec.movement === 'circle';
  for (let i = 0; i < count; i++) {
    const spread = count === 1 ? 0 : ((i / (count - 1)) - 0.5) * 9.5;
    spawners.push({
      id: `cs_${i}`,
      kind: spec.movement === 'circle' ? 'fixed' : 'area',
      position: [spread, isSphere ? 2.1 : 0, -6.5 - (i % 2) * 1.4],
      size: spec.movement === 'circle' ? undefined : [2.8, isSphere ? 1.4 : 0, 2.2],
      actorTemplateId: 'custom_actor',
    });
  }

  const safeName = spec.name.trim() || 'Custom Drill';
  const shareCode = encodeCustomDrillCode(spec);

  return {
    item: {
      id: spec.id,
      name: safeName,
      nameTh: `${safeName} (สร้างเอง)`,
      description: `Custom ${spec.movement.toUpperCase()} • ${count} targets • ${Math.round(headScale * 100)}% size • ${duration}s`,
      descriptionTh: `ด่านสร้างเอง ${spec.movement.toUpperCase()} • ${count} เป้า • ขนาดหัว ${Math.round(headScale * 100)}% • ${duration} วิ`,
      category: 'free',
      subMode: 'custom',
      type: 'aim',
      mapId: spec.mapTheme,
      shareCode,
      defaultRank: spec.botRank,
      isCustom: true,
    },
    scene: {
      authorNickname: 'Custom Builder',
      doc: {
        schemaVersion: 2,
        meta: {
          name: safeName,
          mapTheme: spec.mapTheme,
        },
        environment: {
          skyColor: '#132030',
          fogColor: '#0e1722',
          arenaSize: [28, 30],
        },
        blocks: defaultBlocksForTheme(spec.mapTheme),
        playerSpawn: { position: [0, 0, 5.5], yaw: 0 },
        spawners,
        actors: [
          {
            id: 'custom_actor',
            hp: spec.scoring === 'tracking' ? 9999 : isSphere ? 50 : 100,
            armor: 0,
            body: {
              shape: isSphere ? 'sphere' : 'humanoid',
              radius: isSphere ? 0.34 : 0.35,
              headScale,
            },
            behaviors,
          },
        ],
        rules: {
          duration,
          scoring: spec.scoring,
          weapon,
          playerMovable: spec.playerMovable,
          playerDeath: 'respawn',
          headshotsOnly: spec.headshotsOnly,
          targetsInvincible: spec.scoring === 'tracking',
          botMoving: spec.movement !== 'still',
          maxAlive: count,
          spawnInterval: 0.15,
          missVanish: spec.missVanish,
          missVanishMaxMisses: 1,
          rhythmBpm: spec.rhythmBpm > 0 ? spec.rhythmBpm : undefined,
          gyroOnlyMode: spec.gyroOnly,
          headScale,
        },
      },
    },
  };
}

/**
 * Compact URL-safe share code (`GA1:...`) so players can share custom drills in chat.
 */
export function encodeCustomDrillCode(spec: CustomDrillSpec): string {
  const payload = {
    n: spec.name.slice(0, 40),
    m: spec.mapTheme,
    w: spec.weapon,
    d: spec.duration,
    c: spec.botCount,
    sh: spec.targetShape,
    hs: Number(spec.headScale.toFixed(2)),
    mv: spec.movement,
    rk: spec.botRank,
    pm: spec.playerMovable ? 1 : 0,
    ho: spec.headshotsOnly ? 1 : 0,
    vn: spec.missVanish ? 1 : 0,
    bpm: spec.rhythmBpm,
    gy: spec.gyroOnly ? 1 : 0,
    sc: spec.scoring,
  };
  const json = JSON.stringify(payload);
  const b64 = btoa(unescape(encodeURIComponent(json)))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
  return `GA1:${b64}`;
}

export function decodeCustomDrillCode(rawCode: string): CustomDrillSpec {
  const trimmed = rawCode.trim();
  if (!trimmed.startsWith('GA1:')) {
    throw new Error('Invalid code prefix (expected GA1:...)');
  }
  const b64 = trimmed.slice(4).replace(/-/g, '+').replace(/_/g, '/');
  const padded = b64 + '='.repeat((4 - (b64.length % 4)) % 4);
  const json = decodeURIComponent(escape(atob(padded)));
  const p = JSON.parse(json) as Record<string, unknown>;

  const validThemes: CustomMapTheme[] = ['kingdom', 'ascent', 'boxyard', 'tracking'];
  const validMoves: CustomMovementKind[] = ['still', 'strafe', 'air', 'circle', 'peek', 'duel'];
  const theme = validThemes.includes(p.m as CustomMapTheme) ? (p.m as CustomMapTheme) : 'kingdom';
  const movement = validMoves.includes(p.mv as CustomMovementKind) ? (p.mv as CustomMovementKind) : 'strafe';
  const weapon = typeof p.w === 'string' && p.w in WEAPON_SPECS ? (p.w as WeaponId) : 'vandal';

  return {
    id: `custom-${Date.now().toString(36)}`,
    name: String(p.n ?? 'Shared Drill').slice(0, 40),
    mapTheme: theme,
    weapon,
    duration: Math.max(15, Math.min(180, Number(p.d) || 60)),
    botCount: Math.max(1, Math.min(6, Number(p.c) || 3)),
    targetShape: p.sh === 'sphere' ? 'sphere' : 'humanoid',
    headScale: Math.max(0.6, Math.min(1.6, Number(p.hs) || 1.0)),
    movement,
    botRank: (typeof p.rk === 'string' ? p.rk : 'off') as EnemyRank,
    playerMovable: Boolean(p.pm),
    headshotsOnly: Boolean(p.ho),
    missVanish: Boolean(p.vn),
    rhythmBpm: Number(p.bpm) || 0,
    gyroOnly: Boolean(p.gy),
    scoring: p.sc === 'tracking' ? 'tracking' : 'clicking',
  };
}
