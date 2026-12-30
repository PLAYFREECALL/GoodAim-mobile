import type { WeaponId } from '@sim/types';

export interface RemoteAssetFile {
  /** Logical IndexedDB key, e.g. 'viewmodel/vandal.bin' or 'agent/jett.bin' */
  key: string;
  /** Path relative to the openVaim repository root */
  repoPath: string;
  /** Filename accepted during local file import */
  fileName: string;
  contentType: string;
  approxBytes: number;
}

export interface OpenVaimWeaponAssetSpec {
  weaponId: WeaponId;
  name: string;
  jsonKey: string;
  binKey: string;
  files: RemoteAssetFile[];
  totalBytes: number;
}

export interface OpenVaimAgentAssetSpec {
  id: string;
  name: string;
  verts: number;
  tris: number;
  layout: [number, number, number, number, number, number, number];
  binKey: string;
  albedoKey: string;
  ormKey: string;
  files: RemoteAssetFile[];
  totalBytes: number;
}

export type PlayableAgentId = 'jett' | 'reyna' | 'iso' | 'chamber' | 'neon' | 'raze';

export interface OpenVaimPlayerArmsSpec {
  agentId: PlayableAgentId;
  name: string;
  jsonKey: string;
  binKey: string;
  textureKey: string;
  gloveColor: string;
  cuffColor: string;
  files: RemoteAssetFile[];
  totalBytes: number;
}

export type AssetPackId = 'starter-weapons' | 'full-weapons' | 'bot-agents' | 'agent-arms';

export interface AssetPackDefinition {
  id: AssetPackId;
  name: string;
  nameTh: string;
  description: string;
  descriptionTh: string;
  weaponIds: WeaponId[];
  agentIds: string[];
  files: RemoteAssetFile[];
  totalBytes: number;
}

/**
 * Upstream openVaim (unkwsr/open-aim) CDN mirrors.
 * No third-party binaries are bundled in GoodAim Valm; players opt-in to download
 * or import packs locally into IndexedDB for offline play.
 */
export const DEFAULT_OPENVAIM_MIRRORS: readonly string[] = [
  'https://raw.githubusercontent.com/unkwsr/open-aim/main/',
  'https://cdn.jsdelivr.net/gh/unkwsr/open-aim@main/',
];

export const ARMS_TEXTURE_FILE: RemoteAssetFile = {
  key: 'viewmodel/arms.png',
  repoPath: 'base/aim-viewmodel/arms.png',
  fileName: 'arms.png',
  contentType: 'image/png',
  approxBytes: 345_077,
};

function makeWeaponSpec(
  weaponId: WeaponId,
  name: string,
  jsonRepoPath: string,
  binRepoPath: string,
  binBytes: number,
  textures: { name: string; repoPath: string; bytes: number }[],
): OpenVaimWeaponAssetSpec {
  const jsonKey = `viewmodel/${weaponId}.json`;
  const binKey = `viewmodel/${weaponId}.bin`;
  const files: RemoteAssetFile[] = [
    {
      key: jsonKey,
      repoPath: jsonRepoPath,
      fileName: jsonRepoPath.split('/').pop()!,
      contentType: 'application/json',
      approxBytes: 12_000,
    },
    {
      key: binKey,
      repoPath: binRepoPath,
      fileName: binRepoPath.split('/').pop()!,
      contentType: 'application/octet-stream',
      approxBytes: binBytes,
    },
    ...textures.map((t) => ({
      key: `viewmodel/${t.name}`,
      repoPath: t.repoPath,
      fileName: t.name,
      contentType: 'image/png',
      approxBytes: t.bytes,
    })),
  ];
  return {
    weaponId,
    name,
    jsonKey,
    binKey,
    files,
    totalBytes: files.reduce((acc, f) => acc + f.approxBytes, 0),
  };
}

export const OPENVAIM_WEAPONS: Record<WeaponId, OpenVaimWeaponAssetSpec> = {
  vandal: makeWeaponSpec(
    'vandal',
    'Vandal',
    'app/site/aim-viewmodel/default-vandal.json',
    'app/site/aim-viewmodel/default-vandal.bin',
    2_893_000,
    [
      {
        name: 'default-vandal-color.png',
        repoPath: 'app/site/aim-viewmodel/default-vandal-color.png',
        bytes: 1_122_000,
      },
      {
        name: 'default-vandal-material-1-color.png',
        repoPath: 'app/site/aim-viewmodel/default-vandal-material-1-color.png',
        bytes: 58_000,
      },
      {
        name: 'default-vandal-material-2-color.png',
        repoPath: 'app/site/aim-viewmodel/default-vandal-material-2-color.png',
        bytes: 78_000,
      },
    ],
  ),
  phantom: makeWeaponSpec(
    'phantom',
    'Phantom',
    'app/site/aim-viewmodel/phantom.json',
    'app/site/aim-viewmodel/phantom.bin',
    1_542_000,
    [
      {
        name: 'phantom.gun.png',
        repoPath: 'base/aim-viewmodel/phantom.gun.png',
        bytes: 209_000,
      },
      {
        name: 'silencer-s0.png',
        repoPath: 'app/site/aim-viewmodel/silencer-s0.png',
        bytes: 60_000,
      },
    ],
  ),
  guardian: makeWeaponSpec(
    'guardian',
    'Guardian',
    'base/aim-viewmodel/guardian.json',
    'base/aim-viewmodel/guardian.bin',
    1_461_000,
    [
      {
        name: 'guardian.gun.png',
        repoPath: 'base/aim-viewmodel/guardian.gun.png',
        bytes: 212_000,
      },
    ],
  ),
  bulldog: makeWeaponSpec(
    'bulldog',
    'Bulldog',
    'app/site/aim-viewmodel/bulldog.json',
    'app/site/aim-viewmodel/bulldog.bin',
    1_351_000,
    [
      {
        name: 'bulldog.gun.png',
        repoPath: 'app/site/aim-viewmodel/bulldog.gun.png',
        bytes: 158_000,
      },
    ],
  ),
  classic: makeWeaponSpec(
    'classic',
    'Classic',
    'base/aim-viewmodel/classic.json',
    'base/aim-viewmodel/classic.bin',
    1_063_392,
    [
      {
        name: 'classic.gun.png',
        repoPath: 'base/aim-viewmodel/classic.gun.png',
        bytes: 215_552,
      },
    ],
  ),
  ghost: makeWeaponSpec(
    'ghost',
    'Ghost',
    'base/aim-viewmodel/ghost.json',
    'base/aim-viewmodel/ghost.bin',
    1_241_000,
    [
      {
        name: 'ghost.gun.png',
        repoPath: 'base/aim-viewmodel/ghost.gun.png',
        bytes: 192_000,
      },
      {
        name: 'ghost.silencer.png',
        repoPath: 'base/aim-viewmodel/ghost.silencer.png',
        bytes: 47_000,
      },
    ],
  ),
  sheriff: makeWeaponSpec(
    'sheriff',
    'Sheriff',
    'base/aim-viewmodel/sheriff.json',
    'base/aim-viewmodel/sheriff.bin',
    1_315_000,
    [
      {
        name: 'sheriff.gun.png',
        repoPath: 'base/aim-viewmodel/sheriff.gun.png',
        bytes: 235_000,
      },
    ],
  ),
  spectre: makeWeaponSpec(
    'spectre',
    'Spectre',
    'app/site/aim-viewmodel/spectre.json',
    'app/site/aim-viewmodel/spectre.bin',
    1_450_000,
    [
      {
        name: 'spectre.gun.png',
        repoPath: 'app/site/aim-viewmodel/spectre.gun.png',
        bytes: 229_000,
      },
      {
        name: 'silencer-s0.png',
        repoPath: 'app/site/aim-viewmodel/silencer-s0.png',
        bytes: 60_000,
      },
    ],
  ),
  operator: makeWeaponSpec(
    'operator',
    'Operator',
    'base/aim-viewmodel/operator.json',
    'base/aim-viewmodel/operator.bin',
    1_911_000,
    [
      {
        name: 'operator.gun.png',
        repoPath: 'base/aim-viewmodel/operator.gun.png',
        bytes: 192_000,
      },
      {
        name: 'operator.scope.png',
        repoPath: 'base/aim-viewmodel/operator.scope.png',
        bytes: 163_000,
      },
    ],
  ),
  marshal: makeWeaponSpec(
    'marshal',
    'Marshal',
    'base/aim-viewmodel/marshal.json',
    'base/aim-viewmodel/marshal.bin',
    1_446_000,
    [
      {
        name: 'marshal.gun.png',
        repoPath: 'base/aim-viewmodel/marshal.gun.png',
        bytes: 187_000,
      },
      {
        name: 'marshal.scope.png',
        repoPath: 'base/aim-viewmodel/marshal.scope.png',
        bytes: 114_000,
      },
    ],
  ),
  melee: makeWeaponSpec(
    'melee',
    'Tactical Knife',
    'base/aim-viewmodel/knife.json',
    'base/aim-viewmodel/knife.bin',
    890_000,
    [
      {
        name: 'knife.gun.png',
        repoPath: 'base/aim-viewmodel/knife.gun.png',
        bytes: 120_000,
      },
    ],
  ),
};

function makeAgentSpec(
  id: string,
  name: string,
  verts: number,
  tris: number,
  bin: string,
  albedo: string,
  orm: string,
  layout: [number, number, number, number, number, number, number],
  totalBytes: number,
): OpenVaimAgentAssetSpec {
  const binKey = `agent/${id}.bin`;
  const albedoKey = `agent/${id}.albedo.jpg`;
  const ormKey = `agent/${id}.orm.jpg`;
  return {
    id,
    name,
    verts,
    tris,
    layout,
    binKey,
    albedoKey,
    ormKey,
    totalBytes,
    files: [
      {
        key: binKey,
        repoPath: `base/aim-agents/${bin}`,
        fileName: bin,
        contentType: 'application/octet-stream',
        approxBytes: Math.round(totalBytes * 0.45),
      },
      {
        key: albedoKey,
        repoPath: `base/aim-agents/${albedo}`,
        fileName: albedo,
        contentType: 'image/jpeg',
        approxBytes: Math.round(totalBytes * 0.32),
      },
      {
        key: ormKey,
        repoPath: `base/aim-agents/${orm}`,
        fileName: orm,
        contentType: 'image/jpeg',
        approxBytes: Math.round(totalBytes * 0.23),
      },
    ],
  };
}

export const OPENVAIM_AGENTS: Record<string, OpenVaimAgentAssetSpec> = {
  jett: makeAgentSpec('jett', 'Jett', 4398, 5189, 'jett.3d8952ce.bin', 'jett.3d8952ce.albedo.jpg', 'jett.3d8952ce.orm.jpg', [0, 26388, 39584, 57176, 74768, 92360, 123496], 299127),
  reyna: makeAgentSpec('reyna', 'Reyna', 4342, 5270, 'reyna.061164fd.bin', 'reyna.061164fd.albedo.jpg', 'reyna.061164fd.orm.jpg', [0, 26052, 39080, 56448, 73816, 91184, 122804], 302254),
  iso: makeAgentSpec('iso', 'Iso', 5765, 4997, 'iso.94425bfd.bin', 'iso.94425bfd.albedo.jpg', 'iso.94425bfd.orm.jpg', [0, 34592, 51888, 74948, 98008, 121068, 151052], 308373),
  chamber: makeAgentSpec('chamber', 'Chamber', 5090, 5135, 'chamber.7d80187b.bin', 'chamber.7d80187b.albedo.jpg', 'chamber.7d80187b.orm.jpg', [0, 30540, 45812, 66172, 86532, 106892, 137704], 292602),
  neon: makeAgentSpec('neon', 'Neon', 5839, 6923, 'neon.54468eaf.bin', 'neon.54468eaf.albedo.jpg', 'neon.54468eaf.orm.jpg', [0, 35036, 52556, 75912, 99268, 122624, 164164], 408026),
  raze: makeAgentSpec('raze', 'Raze', 5417, 4801, 'raze.669a1475.bin', 'raze.669a1475.albedo.jpg', 'raze.669a1475.orm.jpg', [0, 32504, 48756, 70424, 92092, 113760, 142568], 353399),
  clove: makeAgentSpec('clove', 'Clove', 5049, 5279, 'clove.9d145083.bin', 'clove.9d145083.albedo.jpg', 'clove.9d145083.orm.jpg', [0, 30296, 45444, 65640, 85836, 106032, 137708], 338559),
  omen: makeAgentSpec('omen', 'Omen', 8668, 4978, 'omen.52d6352c.bin', 'omen.52d6352c.albedo.jpg', 'omen.52d6352c.orm.jpg', [0, 52008, 78012, 112684, 147356, 182028, 211896], 335854),
  sage: makeAgentSpec('sage', 'Sage', 4434, 5362, 'sage.755473a8.bin', 'sage.755473a8.albedo.jpg', 'sage.755473a8.orm.jpg', [0, 26604, 39908, 57644, 75380, 93116, 125288], 268575),
  sova: makeAgentSpec('sova', 'Sova', 7758, 7498, 'sova.d9daf82c.bin', 'sova.d9daf82c.albedo.jpg', 'sova.d9daf82c.orm.jpg', [0, 46548, 69824, 100856, 131888, 162920, 207908], 545098),
  cypher: makeAgentSpec('cypher', 'Cypher', 3940, 4191, 'cypher.82ee292d.bin', 'cypher.82ee292d.albedo.jpg', 'cypher.82ee292d.orm.jpg', [0, 23640, 35460, 51220, 66980, 82740, 107888], 240045),
};

export const OPENVAIM_AGENT_IDS = Object.keys(OPENVAIM_AGENTS);

function makePlayerArmsSpec(
  agentId: PlayableAgentId,
  name: string,
  texFile: string,
  binBytes: number,
  texBytes: number,
  gloveColor: string,
  cuffColor: string,
): OpenVaimPlayerArmsSpec {
  const jsonKey = `arms/${agentId}.json`;
  const binKey = `arms/${agentId}.bin`;
  const textureKey = `viewmodel/${texFile}`;
  const files: RemoteAssetFile[] = [
    {
      key: jsonKey,
      repoPath: `app/site/aim-viewmodel/${agentId}-player-arms.json`,
      fileName: `${agentId}-player-arms.json`,
      contentType: 'application/json',
      approxBytes: 10_000,
    },
    {
      key: binKey,
      repoPath: `app/site/aim-viewmodel/${agentId}-player-arms.bin`,
      fileName: `${agentId}-player-arms.bin`,
      contentType: 'application/octet-stream',
      approxBytes: binBytes,
    },
    {
      key: textureKey,
      repoPath: `app/site/aim-viewmodel/${texFile}`,
      fileName: texFile,
      contentType: 'image/png',
      approxBytes: texBytes,
    },
  ];
  return {
    agentId,
    name,
    jsonKey,
    binKey,
    textureKey,
    gloveColor,
    cuffColor,
    files,
    totalBytes: files.reduce((s, f) => s + f.approxBytes, 0),
  };
}

export const OPENVAIM_PLAYER_ARMS: Record<PlayableAgentId, OpenVaimPlayerArmsSpec> = {
  jett: makePlayerArmsSpec('jett', 'Jett', 'blackmarket-butterfly-jett-arms.png', 549_816, 2_253_000, '#dbe8f4', '#38bdf8'),
  reyna: makePlayerArmsSpec('reyna', 'Reyna', 'reyna-player-arms.png', 325_520, 2_302_000, '#2a1638', '#c026d3'),
  iso: makePlayerArmsSpec('iso', 'Iso', 'iso-player-arms.png', 365_592, 1_869_000, '#1e1b38', '#8b5cf6'),
  chamber: makePlayerArmsSpec('chamber', 'Chamber', 'chamber-player-arms.png', 455_292, 2_743_000, '#1e293b', '#f59e0b'),
  neon: makePlayerArmsSpec('neon', 'Neon', 'neon-player-arms.png', 314_748, 2_420_000, '#172554', '#facc15'),
  raze: makePlayerArmsSpec('raze', 'Raze', 'raze-player-arms.png', 477_776, 2_540_000, '#3a241c', '#f97316'),
};

export const PLAYABLE_AGENT_IDS = Object.keys(OPENVAIM_PLAYER_ARMS) as PlayableAgentId[];

function dedupeFiles(files: RemoteAssetFile[]): RemoteAssetFile[] {
  const map = new Map<string, RemoteAssetFile>();
  for (const f of files) {
    if (!map.has(f.key)) map.set(f.key, f);
  }
  return Array.from(map.values());
}

const STARTER_WEAPON_IDS: WeaponId[] = ['vandal', 'phantom', 'classic', 'sheriff', 'melee'];
const EXTRA_WEAPON_IDS: WeaponId[] = ['guardian', 'bulldog', 'ghost', 'spectre', 'operator', 'marshal'];

const starterFiles = dedupeFiles([
  ARMS_TEXTURE_FILE,
  ...OPENVAIM_PLAYER_ARMS.jett.files,
  ...STARTER_WEAPON_IDS.flatMap((id) => OPENVAIM_WEAPONS[id].files),
]);

const extraFiles = dedupeFiles([
  ARMS_TEXTURE_FILE,
  ...EXTRA_WEAPON_IDS.flatMap((id) => OPENVAIM_WEAPONS[id].files),
]);

const botAgentFiles = dedupeFiles(
  OPENVAIM_AGENT_IDS.flatMap((id) => OPENVAIM_AGENTS[id].files),
);

const allAgentArmsFiles = dedupeFiles(
  PLAYABLE_AGENT_IDS.flatMap((id) => OPENVAIM_PLAYER_ARMS[id].files),
);

export const ASSET_PACKS: AssetPackDefinition[] = [
  {
    id: 'starter-weapons',
    name: 'Starter 1P Weapons + Jett Arms (5 Guns)',
    nameTh: 'แพ็กปืนหลัก 1P + มือ Jett (Vandal, Phantom, Classic, Sheriff, Knife)',
    description: 'Real 3D 1P weapon viewmodels, Jett hands, and firing/reload animations',
    descriptionTh: 'โมเดลปืน 3D มุมมองบุคคลที่ 1 + มือ Jett + แอนิเมชันยิง/รีโหลด/เดิน จาก openVaim',
    weaponIds: STARTER_WEAPON_IDS,
    agentIds: [],
    files: starterFiles,
    totalBytes: starterFiles.reduce((s, f) => s + f.approxBytes, 0),
  },
  {
    id: 'bot-agents',
    name: '3P Bot Agents Pack (11 Agents)',
    nameTh: 'แพ็กโมเดลบอทตัวละคร 3D (11 Agents)',
    description: 'Jett, Reyna, Iso, Chamber, Neon, Raze, Clove, Omen, Sage, Sova, Cypher',
    descriptionTh: 'Jett, Reyna, Iso, Chamber, Neon, Raze, Clove, Omen, Sage, Sova, Cypher พร้อม Texture PBR',
    weaponIds: [],
    agentIds: OPENVAIM_AGENT_IDS,
    files: botAgentFiles,
    totalBytes: botAgentFiles.reduce((s, f) => s + f.approxBytes, 0),
  },
  {
    id: 'agent-arms',
    name: '1P Agent Hands Pack (All 6 Agents)',
    nameTh: 'แพ็กมือ 1P ตัวละครครบ 6 ตัว (Jett, Reyna, Iso, Chamber, Neon, Raze)',
    description: 'Changes your first-person hands & sleeves to match the selected Agent',
    descriptionTh: 'เปลี่ยนโมเดลมือและแขนเสื้อ 1P ตามตัวละครที่เลือกในแท็บตัวละคร (หรือโหลดแยกทีละตัวได้)',
    weaponIds: [],
    agentIds: PLAYABLE_AGENT_IDS,
    files: allAgentArmsFiles,
    totalBytes: allAgentArmsFiles.reduce((s, f) => s + f.approxBytes, 0),
  },
  {
    id: 'full-weapons',
    name: 'Full Arsenal 1P Pack (+6 Guns)',
    nameTh: 'แพ็กปืนเสริมครบคลัง (+Guardian, Bulldog, Ghost, Spectre, Operator, Marshal)',
    description: 'Adds remaining 6 weapons with scopes & suppressors',
    descriptionTh: 'เพิ่มปืนอีก 6 กระบอกครบทุกหมวด พร้อมกล้องสไนเปอร์และปลอกเก็บเสียง',
    weaponIds: EXTRA_WEAPON_IDS,
    agentIds: [],
    files: extraFiles,
    totalBytes: extraFiles.reduce((s, f) => s + f.approxBytes, 0),
  },
];

export function getAssetPack(id: AssetPackId): AssetPackDefinition {
  return ASSET_PACKS.find((p) => p.id === id) ?? ASSET_PACKS[0];
}

/**
 * Maps any local openVaim filename (e.g. `default-vandal.bin`, `jett-player-arms.bin`, `jett.3d8952ce.albedo.jpg`, `arms.png`)
 * to its canonical IndexedDB storage key so local imports work cleanly.
 */
export function resolveLocalFileKey(rawName: string): { key: string; contentType: string } | null {
  const base = rawName.split(/[\\/]/).pop()?.trim();
  if (!base) return null;
  const lower = base.toLowerCase();

  if (lower === 'arms.png') {
    return { key: ARMS_TEXTURE_FILE.key, contentType: 'image/png' };
  }

  for (const arm of Object.values(OPENVAIM_PLAYER_ARMS)) {
    for (const f of arm.files) {
      if (f.fileName.toLowerCase() === lower) {
        return { key: f.key, contentType: f.contentType };
      }
    }
  }

  for (const w of Object.values(OPENVAIM_WEAPONS)) {
    for (const f of w.files) {
      if (f.fileName.toLowerCase() === lower) {
        return { key: f.key, contentType: f.contentType };
      }
    }
    // Also accept simplified filenames like `vandal.json`, `vandal.bin`, `melee.bin`
    if (lower === `${w.weaponId}.json`) return { key: w.jsonKey, contentType: 'application/json' };
    if (lower === `${w.weaponId}.bin`) return { key: w.binKey, contentType: 'application/octet-stream' };
  }

  for (const ag of Object.values(OPENVAIM_AGENTS)) {
    for (const f of ag.files) {
      if (f.fileName.toLowerCase() === lower) {
        return { key: f.key, contentType: f.contentType };
      }
    }
    if (lower === `${ag.id}.bin`) return { key: ag.binKey, contentType: 'application/octet-stream' };
    if (lower === `${ag.id}.albedo.jpg`) return { key: ag.albedoKey, contentType: 'image/jpeg' };
    if (lower === `${ag.id}.orm.jpg`) return { key: ag.ormKey, contentType: 'image/jpeg' };
  }

  return null;
}
