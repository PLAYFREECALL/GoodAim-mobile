export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface AABB {
  minX: number;
  minY: number;
  minZ: number;
  maxX: number;
  maxY: number;
  maxZ: number;
  color?: string;
  collidable?: boolean;
  material?: 'concrete' | 'wood' | 'metal' | 'glass' | 'accent';
}

export type WeaponId =
  | 'vandal'
  | 'phantom'
  | 'guardian'
  | 'bulldog'
  | 'classic'
  | 'ghost'
  | 'sheriff'
  | 'operator'
  | 'marshal'
  | 'spectre'
  | 'melee';

export type EnemyRank =
  | 'off'
  | 'iron'
  | 'bronze'
  | 'silver'
  | 'gold'
  | 'platinum'
  | 'diamond'
  | 'ascendant'
  | 'immortal'
  | 'radiant';

export type HitZone = 'head' | 'body' | 'legs';

export type Stance = 'walk' | 'run' | 'air' | 'crouch';

export type BotArchetype = 'still' | 'strafe' | 'peek' | 'rusher' | 'orb';

export type TrainingCategory = 'free' | 'shooting' | 'agent' | 'skill' | 'attack_defense';

export interface ScenarioBlock {
  shape?: 'box' | 'ramp' | 'pillar' | 'wall';
  position: [number, number, number];
  size: [number, number, number];
  rotationY?: number;
  color?: string;
  collidable?: boolean;
  material?: 'concrete' | 'wood' | 'metal' | 'glass' | 'accent';
}

export interface ScenarioSpawner {
  id: string;
  kind: 'fixed' | 'area';
  position: [number, number, number];
  size?: [number, number, number];
  actorTemplateId: string;
  faceTarget?: boolean;
  maxAlive?: number;
}

export interface ScenarioActorBehavior {
  kind: 'respawn' | 'shooter' | 'strafe' | 'cross' | 'patrol' | 'flash';
  mode?: 'never' | 'reSpawner' | 'inPlace';
  delay?: number;
  speed?: number;
  distance?: number;
  counterStrafe?: boolean;
  waypoints?: [number, number, number][];
  flashInterval?: number;
}

export interface ScenarioActorTemplate {
  id: string;
  hp: number;
  armor?: number;
  body: {
    shape: 'humanoid' | 'sphere';
    radius?: number;
    weapon?: WeaponId;
    look?: string;
  };
  behaviors: ScenarioActorBehavior[];
}

export interface ScenarioRules {
  duration: number; // seconds, 0 = unlimited
  scoring: 'clicking' | 'tracking';
  weapon: WeaponId;
  playerMovable: boolean;
  fireMode?: 'hold' | 'tap';
  playerDeath?: 'endRound' | 'respawn';
  headshotsOnly?: boolean;
  targetsInvincible?: boolean;
  targetKillGoal?: number; // 0 = unlimited, 50, 100
  botArmor?: 0 | 25 | 50;
  botMoving?: boolean;
  antiFlash?: boolean;
  maxAlive?: number;
  spawnInterval?: number;
  healOnKill?: boolean;
  /** OKIAIMX-style reaction speed test: randomized peek delay + millisecond timing window */
  reactionMode?: boolean;
  reactionDelayRange?: [number, number];
  reactionTrials?: number;
  /** Double Shot / multi-hit burst mode: requires exact N valid hits to eliminate each bot */
  requiredHitsToKill?: number;
}

export interface ScenarioDoc {
  schemaVersion: 2;
  meta: {
    name: string;
    description?: string;
    mapTheme?: 'kingdom' | 'ascent' | 'boxyard' | 'tracking';
  };
  environment: {
    skyColor?: string;
    fogColor?: string;
    arenaSize?: [number, number]; // width x depth
  };
  blocks: ScenarioBlock[];
  playerSpawn: {
    position: [number, number, number];
    yaw: number; // radians
    pitch?: number;
  };
  spawners: ScenarioSpawner[];
  actors: ScenarioActorTemplate[];
  rules: ScenarioRules;
}

export interface ScenarioItem {
  id: string;
  name: string;
  nameTh: string;
  description: string;
  descriptionTh: string;
  category: TrainingCategory;
  subMode:
    | 'free'
    | 'practice'
    | 'challenge'
    | 'ranked'
    | 'antiflash'
    | 'orb'
    | 'tracking'
    | 'aimrush'
    | 'preaim'
    | 'retake'
    | 'hold'
    | 'reaction'
    | 'doubleshot'
    | 'micro'
    | 'benchmark';
  type: 'aim' | 'hold' | 'basic' | 'flash' | 'moment';
  mapId: string;
  shareCode: string;
  defaultRank: EnemyRank;
  configurablePractice?: boolean;
}

export interface ScenarioEntry {
  item: ScenarioItem;
  scene: {
    doc: ScenarioDoc;
    authorNickname?: string;
  };
}

export interface ShotTelemetry {
  tick: number;
  time: number;
  movementErrorDeg: number;
  firingErrorDeg: number;
  totalErrorDeg: number;
  hit: boolean;
  zone?: HitZone;
  damage: number;
  killed: boolean;
}

export interface ReplaySample {
  t: number;
  px: number;
  pz: number;
  yaw: number;
  bots: { id: number; x: number; z: number; alive: boolean }[];
}

export interface ReplayShotEvent {
  t: number;
  px: number;
  pz: number;
  tx: number;
  tz: number;
  hit: boolean;
  headshot: boolean;
}

export interface RoundResult {
  scenarioId: string;
  scenarioName: string;
  rank: EnemyRank;
  score: number;
  kills: number;
  headshots: number;
  hits: number;
  shots: number;
  accuracy: number; // 0..100
  headshotPct: number; // 0..100
  avgReactionMs: number;
  bestReactionMs: number;
  reactionMisses: number;
  falseStarts: number;
  isReactionMode: boolean;
  flashesDodged: number;
  flashesBlinded: number;
  elapsedSeconds: number;
  playerDied: boolean;
  shotsLog: ShotTelemetry[];
  replay: {
    samples: ReplaySample[];
    shots: ReplayShotEvent[];
    arenaBounds: { minX: number; maxX: number; minZ: number; maxZ: number };
  };
}
