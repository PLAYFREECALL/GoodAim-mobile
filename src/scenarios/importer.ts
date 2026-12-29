import { WEAPON_SPECS } from '@sim/rulesets/weapons';
import type {
  ScenarioActorBehavior,
  ScenarioActorTemplate,
  ScenarioBlock,
  ScenarioDoc,
  ScenarioEntry,
  ScenarioSpawner,
  WeaponId,
} from '@sim/types';

/**
 * Parses an official openVaim `scenarios/*.json` (`schemaVersion: 2`) file
 * into a runnable GoodAim Valm ScenarioEntry.
 */
export function parseOpenVaimScenarioJson(rawText: string): ScenarioEntry {
  const parsed = JSON.parse(rawText) as {
    item?: Record<string, unknown>;
    scene?: { doc?: string | Record<string, unknown>; authorNickname?: string };
  };

  if (!parsed || typeof parsed !== 'object' || !parsed.scene || !parsed.scene.doc) {
    throw new Error('Invalid openVaim scenario JSON: missing scene.doc');
  }

  const rawDoc = (
    typeof parsed.scene.doc === 'string'
      ? JSON.parse(parsed.scene.doc)
      : parsed.scene.doc
  ) as Record<string, unknown>;

  const itemObj = parsed.item ?? {};
  const name = String(itemObj.name ?? (rawDoc.meta as Record<string, unknown>)?.name ?? 'Imported Scenario');
  const shareCode = String(itemObj.shareCode ?? `imp${Date.now().toString(16).slice(-8)}`);
  const rawType = String(itemObj.type ?? 'aim');
  const mapId = String(itemObj.mapId ?? 'boxyard');

  const rawBlocks = Array.isArray(rawDoc.blocks) ? rawDoc.blocks : [];
  const blocks: ScenarioBlock[] = [];
  for (const b of rawBlocks) {
    if (!b || typeof b !== 'object') continue;
    const obj = b as Record<string, unknown>;
    const pos = Array.isArray(obj.position) && obj.position.length === 3 ? obj.position.map(Number) : null;
    const size = Array.isArray(obj.size) && obj.size.length === 3 ? obj.size.map(Number) : null;
    if (!pos || !size) continue;
    blocks.push({
      position: [pos[0], pos[1], pos[2]],
      size: [Math.max(0.2, size[0]), Math.max(0.2, size[1]), Math.max(0.2, size[2])],
      color: typeof obj.color === 'string' ? obj.color : '#334155',
      collidable: obj.collidable !== false,
    });
  }

  const rawSpawn = (rawDoc.playerSpawn as Record<string, unknown>) ?? {};
  const spawnPos =
    Array.isArray(rawSpawn.position) && rawSpawn.position.length === 3
      ? ([Number(rawSpawn.position[0]), Number(rawSpawn.position[1]), Number(rawSpawn.position[2])] as [number, number, number])
      : ([0, 0, 10] as [number, number, number]);
  const spawnYaw = typeof rawSpawn.yaw === 'number' && Number.isFinite(rawSpawn.yaw) ? rawSpawn.yaw : 0;

  const rawActors = Array.isArray(rawDoc.actors) ? rawDoc.actors : [];
  const actors: ScenarioActorTemplate[] = [];
  for (const a of rawActors) {
    if (!a || typeof a !== 'object') continue;
    const obj = a as Record<string, unknown>;
    const body = (obj.body as Record<string, unknown>) ?? {};
    const behaviorsRaw = Array.isArray(obj.behaviors) ? obj.behaviors : [];
    const behaviors: ScenarioActorBehavior[] = [];
    for (const beh of behaviorsRaw) {
      if (!beh || typeof beh !== 'object') continue;
      const bObj = beh as Record<string, unknown>;
      const kind = String(bObj.kind ?? '');
      if (kind === 'strafe' || kind === 'cross' || kind === 'patrol' || kind === 'shooter' || kind === 'respawn') {
        behaviors.push({
          kind,
          speed: typeof bObj.speed === 'number' ? bObj.speed : undefined,
          distance: typeof bObj.distance === 'number' ? bObj.distance : undefined,
          counterStrafe: Boolean(bObj.counterStrafe),
        });
      }
    }
    actors.push({
      id: String(obj.id ?? `actor_${actors.length}`),
      hp: typeof obj.hp === 'number' && obj.hp > 0 ? obj.hp : 100,
      armor: typeof obj.armor === 'number' ? obj.armor : 25,
      body: {
        shape: body.shape === 'sphere' ? 'sphere' : 'humanoid',
        radius: typeof body.radius === 'number' ? body.radius : undefined,
      },
      behaviors,
    });
  }
  if (actors.length === 0) {
    actors.push({
      id: 'default_bot',
      hp: 100,
      armor: 25,
      body: { shape: 'humanoid' },
      behaviors: [{ kind: 'respawn', mode: 'reSpawner' }],
    });
  }

  const rawSpawners = Array.isArray(rawDoc.spawners) ? rawDoc.spawners : [];
  const spawners: ScenarioSpawner[] = [];
  for (const s of rawSpawners) {
    if (!s || typeof s !== 'object') continue;
    const obj = s as Record<string, unknown>;
    const pos = Array.isArray(obj.position) && obj.position.length === 3 ? obj.position.map(Number) : null;
    if (!pos) continue;
    const size = Array.isArray(obj.size) && obj.size.length === 3 ? (obj.size.map(Number) as [number, number, number]) : undefined;
    spawners.push({
      id: String(obj.id ?? `sp_${spawners.length}`),
      kind: obj.kind === 'area' ? 'area' : 'fixed',
      position: [pos[0], Math.max(0, pos[1]), pos[2]],
      size,
      actorTemplateId: String(obj.actorTemplateId ?? actors[0].id),
    });
  }
  // Fallback spawners if scenario used dispatchers/waves only
  if (spawners.length === 0) {
    spawners.push(
      { id: 'fb1', kind: 'area', position: [spawnPos[0] - 4, 0, spawnPos[2] - 10], size: [4, 0, 4], actorTemplateId: actors[0].id },
      { id: 'fb2', kind: 'area', position: [spawnPos[0] + 4, 0, spawnPos[2] - 10], size: [4, 0, 4], actorTemplateId: actors[0].id },
    );
  }

  const rawRules = (rawDoc.rules as Record<string, unknown>) ?? {};
  const rawWeapon = String(rawRules.weapon ?? 'vandal') as WeaponId;
  const weapon: WeaponId = rawWeapon in WEAPON_SPECS ? rawWeapon : 'vandal';

  // Compute bounding box around spawn + spawners so imported maps stay playable
  let maxExtent = 34;
  for (const sp of spawners) {
    maxExtent = Math.max(maxExtent, Math.abs(sp.position[0]) * 2 + 12, Math.abs(sp.position[2]) * 2 + 12);
  }
  maxExtent = Math.min(120, Math.max(28, maxExtent));

  const doc: ScenarioDoc = {
    schemaVersion: 2,
    meta: {
      name,
      description: String(itemObj.description ?? ''),
      mapTheme: mapId === 'ascent' ? 'ascent' : 'boxyard',
    },
    environment: {
      skyColor: '#1b273a',
      fogColor: '#141d2b',
      arenaSize: [maxExtent, maxExtent],
    },
    blocks,
    playerSpawn: { position: spawnPos, yaw: spawnYaw },
    spawners,
    actors,
    rules: {
      duration: typeof rawRules.duration === 'number' ? rawRules.duration : 60,
      scoring: rawRules.scoring === 'tracking' ? 'tracking' : 'clicking',
      weapon,
      playerMovable: rawRules.playerMovable !== false,
      playerDeath: rawRules.playerDeath === 'endRound' ? 'endRound' : 'respawn',
      targetsInvincible: Boolean(rawRules.targetsInvincible),
      antiFlash: rawType === 'flash',
      healOnKill: Boolean(rawRules.healOnKill),
      maxAlive: Math.min(5, Math.max(1, spawners.length)),
    },
  };

  return {
    item: {
      id: `imported-${shareCode}`,
      name,
      nameTh: `${name} (นำเข้า openVaim)`,
      description: String(itemObj.description ?? 'Imported from openVaim schemaVersion 2 JSON.'),
      descriptionTh: String(itemObj.description ?? 'ด่านที่นำเข้าจากไฟล์ openVaim schemaVersion 2'),
      category: rawType === 'flash' ? 'shooting' : doc.rules.scoring === 'tracking' ? 'skill' : 'attack_defense',
      subMode: rawType === 'flash' ? 'antiflash' : doc.rules.scoring === 'tracking' ? 'tracking' : 'preaim',
      type: rawType === 'flash' ? 'flash' : rawType === 'hold' ? 'hold' : 'aim',
      mapId,
      shareCode,
      defaultRank: 'off',
    },
    scene: {
      doc,
      authorNickname: parsed.scene.authorNickname ?? 'openVaim',
    },
  };
}
