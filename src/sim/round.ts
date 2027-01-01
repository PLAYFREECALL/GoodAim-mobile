import { computeAdaptiveHint } from './adaptive';
import {
  applyDamageToBot,
  applyHitsToKillBot,
  createBot,
  stepBotsAndFlashes,
  type ActiveBot,
  type ActiveFlash,
} from './bots';
import { performHitscan, rayDirFromAngles, type HitscanResult } from './hitscan';
import { applyHitSlow, createPlayerMotion, stepPlayerMovement, type MovementInput, type PlayerMotionState } from './movement';
import { ShotRandom } from './rng';
import { computeKillScore, FLASH_RULES, REACTION_WINDOW_BY_RANK, SCORING_RULES } from './rulesets/drills';
import { MOVEMENT_RULES, TICK_DT } from './rulesets/movement';
import { computeWeaponDamage, WEAPON_SPECS } from './rulesets/weapons';
import {
  createWeaponState,
  cycleScopeZoom,
  getZoomMultiplier,
  startReload,
  stepWeapon,
  switchWeapon,
  toggleAds,
  type WeaponRuntimeState,
} from './weapons';
import type {
  AABB,
  BotArchetype,
  EnemyRank,
  ReplaySample,
  ReplayShotEvent,
  RoundResult,
  ScenarioEntry,
  ShotTelemetry,
  Vec3,
  WeaponId,
} from './types';

export interface RoundConfigOverride {
  rank?: EnemyRank;
  weapon?: WeaponId;
  targetKillGoal?: number; // 0 = unlimited, 50, 100
  botArmor?: 0 | 25 | 50;
  botMoving?: boolean;
  playerMovable?: boolean;
  duration?: number;
  headshotsOnly?: boolean;
  infiniteAmmo?: boolean;
  recoilEnabled?: boolean;
  playerInvincible?: boolean;
  rhythmBpm?: number;
  gyroTouchLock?: boolean;
  headScale?: number;
  customSeed?: number;
  dailyDateKey?: string;
}

export interface RoundCallbacks {
  onShot?: (shot: ShotTelemetry, hitscan: HitscanResult, muzzleOrigin: Vec3) => void;
  onBotKill?: (bot: ActiveBot, headshot: boolean, streak: number, deadzoneBonus: boolean) => void;
  onBotShot?: (from: Vec3, to: Vec3, hit: boolean) => void;
  onPlayerDamaged?: (hp: number, armor: number) => void;
  onFlashPop?: (blindDuration: number, dodged: boolean) => void;
  onFlashThrow?: (flash: ActiveFlash) => void;
  onReactionEvent?: (kind: 'hit' | 'miss' | 'early', ms: number) => void;
  onVanishMiss?: (escapedCount: number) => void;
  onRhythmBeat?: (beatIndex: number, accent: boolean) => void;
  onRhythmHit?: (onBeat: boolean) => void;
  onSpikeBeep?: (urgent: boolean) => void;
  onSpikeStateChange?: (state: 'active' | 'defusing' | 'defused' | 'defended' | 'detonated') => void;
  onDefuseEvent?: (kind: 'tap' | 'start' | 'half' | 'cancel', baitedCount: number) => void;
  onCourseCleared?: (runsCompleted: number) => void;
  onFootstep?: () => void;
  onLand?: () => void;
  onDeadzoneKill?: () => void;
  onRoundComplete?: (result: RoundResult) => void;
}

export class DrillRoundEngine {
  readonly entry: ScenarioEntry;
  readonly walls: AABB[] = [];
  readonly arenaHalfW: number;
  readonly arenaHalfD: number;

  readonly motion: PlayerMotionState;
  readonly weapon: WeaponRuntimeState;
  readonly bots: ActiveBot[] = [];
  readonly flashes: ActiveFlash[] = [];

  rank: EnemyRank;
  targetKillGoal: number;
  botArmor: 0 | 25 | 50;
  botMoving: boolean;
  readonly playerMovable: boolean;
  duration: number;
  headshotsOnly: boolean;
  infiniteAmmo: boolean;
  recoilEnabled: boolean;
  playerInvincible: boolean;
  readonly isReactionMode: boolean;
  readonly reactionWindowSec: number;
  readonly reactionTrialsTotal: number;
  readonly requiredHitsToKill: number;
  readonly isMissVanishMode: boolean;
  readonly missVanishMaxMisses: number;
  readonly isSpidershot: boolean;
  readonly isTargetSwitchMode: boolean;
  readonly rhythmBpm: number;
  readonly isGyroOnlyMode: boolean;
  gyroTouchLock: boolean;
  readonly spikeMode: 'retake' | 'defend' | null;
  readonly spikePosition: Vec3 | null;
  readonly headScale: number;
  readonly dailyDateKey?: string;
  readonly isClearCourse: boolean;
  readonly clearCourseTotalTargets: number;
  clearCourseRuns = 0;

  playerHp = 100;
  playerArmor = 50;
  damageFlashTimer = 0;
  yaw: number;
  pitch: number;

  elapsed = 0;
  tickCount = 0;
  paused = false;
  finished = false;
  blindTimer = 0;
  blindMax = 1.1;

  // Stats
  score = 0;
  kills = 0;
  deadzoneKills = 0;
  headshots = 0;
  hits = 0;
  shots = 0;
  killStreak = 0;
  flashesDodged = 0;
  flashesBlinded = 0;
  bestReactionMs = 0;
  lastReactionMs = 0;
  reactionMisses = 0;
  falseStarts = 0;
  reactionState: 'waiting' | 'active' | 'early' | 'hit' | 'miss' = 'waiting';
  reactionBannerTimer = 0;
  // Miss = Vanish state
  vanishMisses = 0;
  private consecutiveMisses = 0;
  // Aim Rhythm BPM state
  rhythmOnBeatHits = 0;
  rhythmTotalHits = 0;
  rhythmBeatIndex = 0;
  rhythmBeatPulse = 0; // 1 -> 0 visual pulse on every beat
  private rhythmBeatAccum = 0;
  // Spidershot state
  private spiderNextPhase: 'center' | 'outer' = 'center';
  // Target Switching bonus tracking
  private lastKillTime = -99;
  // Spike Retake / Defend state
  spikeTimer = 0;
  spikeDefuseProgress = 0; // 0..1
  spikeHalfDefused = false;
  spikeIsPlayerDefusing = false;
  spikeBaitedBots = 0;
  spikeBaitCooldown = 0;
  spikeState: 'none' | 'active' | 'defusing' | 'defused' | 'defended' | 'detonated' | 'failed' = 'none';
  private prevDefuseHeld = false;
  private spikeRemainingDefenders = 0;
  private spikeBeepAccum = 0;
  // Overshoot / Undershoot bias telemetry
  private recentYawVelocityDeg = 0;
  private overshootCount = 0;
  private undershootCount = 0;

  private recentMoveTimer = 0;
  private reactionWaitTimer = 0;
  private reactionSum = 0;
  private reactionCount = 0;
  private trackingHitsTicks = 0;
  private trackingTotalTicks = 0;

  readonly shotsLog: ShotTelemetry[] = [];
  readonly replaySamples: ReplaySample[] = [];
  readonly replayShots: ReplayShotEvent[] = [];

  private rng: ShotRandom;
  private nextBotId = 1;
  private nextFlashId = 1;
  private flashCooldown = 3.2;
  private spawnTimer = 0;
  private accumulator = 0;
  private callbacks: RoundCallbacks;

  constructor(entry: ScenarioEntry, override: RoundConfigOverride = {}, callbacks: RoundCallbacks = {}, seed = Date.now()) {
    this.entry = entry;
    this.callbacks = callbacks;

    const doc = entry.scene.doc;
    const effectiveSeed = override.customSeed ?? doc.rules.fixedSeed ?? seed;
    this.rng = new ShotRandom(effectiveSeed);

    const [arenaW, arenaD] = doc.environment.arenaSize ?? [30, 34];
    this.arenaHalfW = arenaW * 0.5;
    this.arenaHalfD = arenaD * 0.5;

    for (const b of doc.blocks) {
      const [px, py, pz] = b.position;
      const [sx, sy, sz] = b.size;
      this.walls.push({
        minX: px - sx * 0.5,
        maxX: px + sx * 0.5,
        minY: py - sy * 0.5,
        maxY: py + sy * 0.5,
        minZ: pz - sz * 0.5,
        maxZ: pz + sz * 0.5,
        color: b.color,
        collidable: b.collidable !== false,
        material: b.material ?? 'concrete',
      });
    }

    this.rank = override.rank ?? entry.item.defaultRank;
    this.targetKillGoal = override.targetKillGoal ?? doc.rules.targetKillGoal ?? 0;
    this.botArmor = override.botArmor ?? doc.rules.botArmor ?? 0;
    this.botMoving = override.botMoving ?? doc.rules.botMoving ?? false;
    this.playerMovable = override.playerMovable ?? doc.rules.playerMovable;
    this.duration = override.duration ?? doc.rules.duration;
    this.headshotsOnly = override.headshotsOnly ?? Boolean(doc.rules.headshotsOnly);
    this.infiniteAmmo = Boolean(override.infiniteAmmo);
    this.recoilEnabled = override.recoilEnabled !== false;
    this.playerInvincible = Boolean(override.playerInvincible);
    this.isReactionMode = Boolean(doc.rules.reactionMode);
    this.reactionWindowSec = REACTION_WINDOW_BY_RANK[this.rank] ?? 0.55;
    this.reactionTrialsTotal = doc.rules.reactionTrials ?? 15;
    this.requiredHitsToKill = doc.rules.requiredHitsToKill ?? 0;
    this.isMissVanishMode = Boolean(doc.rules.missVanish);
    this.missVanishMaxMisses = Math.max(1, doc.rules.missVanishMaxMisses ?? 1);
    this.isSpidershot = Boolean(doc.rules.spidershot);
    this.isTargetSwitchMode = Boolean(doc.rules.targetSwitchMode);
    this.rhythmBpm = override.rhythmBpm ?? doc.rules.rhythmBpm ?? 0;
    this.isGyroOnlyMode = Boolean(doc.rules.gyroOnlyMode);
    this.gyroTouchLock = override.gyroTouchLock ?? this.isGyroOnlyMode;
    this.spikeMode = doc.rules.spikeMode ?? null;
    this.spikePosition = doc.rules.spikePosition
      ? { x: doc.rules.spikePosition[0], y: doc.rules.spikePosition[1], z: doc.rules.spikePosition[2] }
      : this.spikeMode
        ? { x: 0, y: 0, z: -4.5 }
        : null;
    this.headScale = override.headScale ?? doc.rules.headScale ?? 1;
    this.dailyDateKey = override.dailyDateKey ?? doc.rules.dailyDateKey;
    this.isClearCourse = Boolean(doc.rules.clearCourse);
    this.clearCourseTotalTargets = this.isClearCourse ? doc.spawners.length : 0;

    if (this.spikeMode) {
      this.spikeTimer = doc.rules.spikeTimerSec ?? 45;
      this.spikeState = 'active';
      this.duration = 0; // Spike timer governs round completion
      if (this.spikeMode === 'retake') {
        this.spikeRemainingDefenders = Math.max(1, doc.spawners.length);
      }
    }

    const [sx, sy, sz] = doc.playerSpawn.position;
    this.motion = createPlayerMotion({ x: sx, y: sy, z: sz });
    this.yaw = doc.playerSpawn.yaw;
    this.pitch = doc.playerSpawn.pitch ?? 0;

    const initialWeapon = override.weapon ?? doc.rules.weapon ?? 'vandal';
    this.weapon = createWeaponState(initialWeapon);

    if (this.isReactionMode) {
      this.scheduleNextReactionSpawn();
    } else if (this.isSpidershot) {
      this.spawnSpidershotOrb();
    } else {
      this.spawnInitialBots();
    }
  }

  private scheduleNextReactionSpawn(): void {
    const [dMin, dMax] = this.entry.scene.doc.rules.reactionDelayRange ?? [0.95, 2.35];
    this.reactionWaitTimer = this.rng.range(dMin, dMax);
    if (this.reactionBannerTimer <= 0) {
      this.reactionState = 'waiting';
    }
  }

  getReactionTrialsCompleted(): number {
    return this.kills + this.reactionMisses;
  }

  getSpikeDefendersLeft(): number {
    return this.spikeMode === 'retake' ? this.spikeRemainingDefenders : 0;
  }

  getDistanceToSpike(): number {
    if (!this.spikePosition) return Infinity;
    return Math.hypot(
      this.motion.position.x - this.spikePosition.x,
      this.motion.position.z - this.spikePosition.z,
    );
  }

  isPlayerInSpikeRange(): boolean {
    if (this.spikeMode !== 'retake' || !this.spikePosition) return false;
    const dx = this.motion.position.x - this.spikePosition.x;
    const dy = Math.abs(this.motion.position.y - this.spikePosition.y);
    const dz = this.motion.position.z - this.spikePosition.z;
    return Math.hypot(dx, dz) <= 2.8 && dy <= 1.4;
  }

  private alertNearestDefendersToSpike(): number {
    if (!this.spikePosition) return 0;
    const alive = this.bots
      .filter((b) => b.alive && b.shape === 'humanoid')
      .map((b) => ({
        bot: b,
        dist: Math.hypot(
          b.position.x - this.spikePosition!.x,
          b.position.z - this.spikePosition!.z,
        ),
      }))
      .sort((a, b) => a.dist - b.dist);

    // Bait up to the 2 closest alive defenders so fake-defusing creates authentic 1v1 / trade peeks
    let count = 0;
    for (let i = 0; i < Math.min(2, alive.length); i++) {
      const target = alive[i].bot;
      target.baitTarget = { ...this.spikePosition };
      target.baitTimer = this.rng.range(3.2, 4.6);
      count++;
    }
    return count;
  }

  triggerTapDefuse(emitEvent = true): number {
    if (
      this.spikeMode !== 'retake' ||
      !this.isPlayerInSpikeRange() ||
      (this.spikeState !== 'active' && this.spikeState !== 'defusing') ||
      this.spikeBaitCooldown > 0
    ) {
      return 0;
    }
    this.spikeBaitCooldown = 0.7;
    const baited = this.alertNearestDefendersToSpike();
    if (emitEvent) {
      this.callbacks.onDefuseEvent?.('tap', baited);
    }
    return baited;
  }

  getNextCourseCallout(): string {
    if (!this.isClearCourse) return '';
    const alive = this.bots.find((b) => b.alive && b.callout);
    return alive?.callout ?? '';
  }

  setTrainingOptions(opts: { infiniteAmmo?: boolean; recoilEnabled?: boolean; playerInvincible?: boolean }): void {
    if (opts.infiniteAmmo !== undefined) this.infiniteAmmo = opts.infiniteAmmo;
    if (opts.recoilEnabled !== undefined) this.recoilEnabled = opts.recoilEnabled;
    if (opts.playerInvincible !== undefined) this.playerInvincible = opts.playerInvincible;
  }

  getEyePosition(): Vec3 {
    return {
      x: this.motion.position.x,
      y: this.motion.position.y + this.motion.eyeHeight,
      z: this.motion.position.z,
    };
  }

  getZoom(): number {
    return getZoomMultiplier(this.weapon);
  }

  isDeadzoneAccurate(): boolean {
    const spec = WEAPON_SPECS[this.weapon.weaponId];
    return this.motion.grounded && this.motion.horizontalSpeed <= spec.runSpeed * 0.28;
  }

  applyLookDelta(deltaYawDeg: number, deltaPitchDeg: number): void {
    const rad = Math.PI / 180;
    this.yaw -= deltaYawDeg * rad;
    const limit = MOVEMENT_RULES.look.pitchLimitDeg * rad;
    this.pitch = Math.max(-limit, Math.min(limit, this.pitch - deltaPitchDeg * rad));
    if (Math.abs(deltaYawDeg) > 0.02) {
      this.recentYawVelocityDeg = this.recentYawVelocityDeg * 0.6 + deltaYawDeg * 0.4;
    } else {
      this.recentYawVelocityDeg *= 0.82;
    }
  }

  setWeapon(weaponId: WeaponId): void {
    switchWeapon(this.weapon, weaponId);
  }

  toggleAds(cycle = false): number {
    return toggleAds(this.weapon, cycle);
  }

  cycleScope(): number {
    return cycleScopeZoom(this.weapon);
  }

  reload(): boolean {
    return startReload(this.weapon, true);
  }

  advanceFrame(frameSeconds: number, input: {
    forward: number;
    right: number;
    walk: boolean;
    crouch: boolean;
    jump: boolean;
    fire: boolean;
    defuse?: boolean;
    tapDefuse?: boolean;
  }): void {
    if (this.paused || this.finished) return;
    const clamped = Math.min(0.05, Math.max(0, frameSeconds));
    this.accumulator += clamped;
    while (this.accumulator >= TICK_DT) {
      this.stepTick(input);
      this.accumulator -= TICK_DT;
      if (this.finished) break;
    }
  }

  stepTick(input: {
    forward: number;
    right: number;
    walk: boolean;
    crouch: boolean;
    jump: boolean;
    fire: boolean;
    defuse?: boolean;
    tapDefuse?: boolean;
  }): void {
    if (this.paused || this.finished) return;
    this.tickCount++;
    this.elapsed += TICK_DT;

    if (this.blindTimer > 0) {
      this.blindTimer = Math.max(0, this.blindTimer - TICK_DT);
    }
    if (this.damageFlashTimer > 0) {
      this.damageFlashTimer = Math.max(0, this.damageFlashTimer - TICK_DT);
    }
    if (this.reactionBannerTimer > 0) {
      this.reactionBannerTimer = Math.max(0, this.reactionBannerTimer - TICK_DT);
      if (this.reactionBannerTimer === 0 && this.isReactionMode && this.bots.length === 0) {
        this.reactionState = 'waiting';
      }
    }

    // Aim Rhythm BPM metronome clock
    if (this.rhythmBpm > 0) {
      const beatInterval = 60 / this.rhythmBpm;
      this.rhythmBeatAccum += TICK_DT;
      if (this.rhythmBeatAccum >= beatInterval) {
        this.rhythmBeatAccum -= beatInterval;
        this.rhythmBeatIndex++;
        this.rhythmBeatPulse = 1.0;
        this.callbacks.onRhythmBeat?.(this.rhythmBeatIndex, this.rhythmBeatIndex % 4 === 1);
      } else if (this.rhythmBeatPulse > 0) {
        this.rhythmBeatPulse = Math.max(0, this.rhythmBeatPulse - TICK_DT * 4.2);
      }
    }

    // Tactical Spike Timer + Real Tap / Hold Defuse & 50% Half-Defuse Checkpoint
    let effectiveFire = input.fire;
    let lockMoveForDefuse = false;
    if (this.spikeBaitCooldown > 0) {
      this.spikeBaitCooldown = Math.max(0, this.spikeBaitCooldown - TICK_DT);
    }
    if (this.spikeMode && (this.spikeState === 'active' || this.spikeState === 'defusing')) {
      this.spikeTimer = Math.max(0, this.spikeTimer - TICK_DT);
      const beepPeriod =
        this.spikeTimer > 20 ? 1.0 : this.spikeTimer > 10 ? 0.5 : this.spikeTimer > 5 ? 0.25 : 0.125;
      this.spikeBeepAccum += TICK_DT;
      if (this.spikeBeepAccum >= beepPeriod) {
        this.spikeBeepAccum -= beepPeriod;
        this.callbacks.onSpikeBeep?.(this.spikeTimer <= 10);
      }

      if (this.spikeMode === 'retake') {
        const allDefendersCleared = this.spikeRemainingDefenders <= 0 && this.bots.length === 0;
        const inRange = this.isPlayerInSpikeRange();

        // Explicit TAP (Fake Defuse) button triggers noise alert immediately
        if (input.tapDefuse && inRange && !allDefendersCleared) {
          this.triggerTapDefuse(true);
        }

        const wantDefuse = Boolean(input.defuse) && inRange && !input.fire;
        const justStartedHold = wantDefuse && !this.prevDefuseHeld;
        this.prevDefuseHeld = wantDefuse;

        if (allDefendersCleared && this.spikeState === 'defusing') {
          // Fast auto-finish once all 5 defenders are eliminated
          this.spikeIsPlayerDefusing = false;
          this.spikeDefuseProgress = Math.min(1, this.spikeDefuseProgress + TICK_DT / 3.0);
        } else if (wantDefuse) {
          if (justStartedHold) {
            this.spikeIsPlayerDefusing = true;
            this.spikeState = 'defusing';
            this.spikeDefuseProgress = Math.max(
              this.spikeDefuseProgress,
              this.spikeHalfDefused ? 0.5 : 0,
            );
            const baited = !allDefendersCleared ? this.triggerTapDefuse(false) : 0;
            this.callbacks.onDefuseEvent?.('start', baited);
          }
          lockMoveForDefuse = true;
          effectiveFire = false;
          this.spikeDefuseProgress = Math.min(1, this.spikeDefuseProgress + TICK_DT / 7.0);
          if (!this.spikeHalfDefused && this.spikeDefuseProgress >= 0.5) {
            this.spikeHalfDefused = true;
            this.callbacks.onDefuseEvent?.('half', 0);
          }
        } else if (this.spikeIsPlayerDefusing) {
          // Released Hold, fired gun, or stepped out of Spike range -> snap back to 0% or 50% checkpoint!
          this.spikeIsPlayerDefusing = false;
          if (!allDefendersCleared) {
            this.spikeState = 'active';
            this.spikeDefuseProgress = this.spikeHalfDefused ? 0.5 : 0;
            this.callbacks.onDefuseEvent?.('cancel', 0);
          }
        }

        if (this.spikeDefuseProgress >= 1) {
          this.spikeIsPlayerDefusing = false;
          this.spikeState = 'defused';
          this.score += 3000;
          this.callbacks.onSpikeStateChange?.('defused');
          this.finishRound(false);
          return;
        }

        // Update live count of defenders actively peeking the defuse sound
        this.spikeBaitedBots = this.bots.filter((b) => b.alive && b.baitTimer > 0).length;
      }

      if (this.spikeTimer <= 0) {
        if (this.spikeMode === 'defend') {
          this.spikeState = 'defended';
          this.score += 3000;
          this.callbacks.onSpikeStateChange?.('defended');
          this.finishRound(false);
          return;
        } else {
          this.spikeState = 'detonated';
          this.callbacks.onSpikeStateChange?.('detonated');
          this.finishRound(false);
          return;
        }
      }
    }

    const doc = this.entry.scene.doc;
    const spec = WEAPON_SPECS[this.weapon.weaponId];
    const isAds = this.weapon.zoomIndex > 0;

    // 1. Player movement (locked while actively sticking Defuse)
    const moveInput: MovementInput = {
      forward: lockMoveForDefuse ? 0 : input.forward,
      right: lockMoveForDefuse ? 0 : input.right,
      walk: input.walk,
      crouch: input.crouch,
      jump: lockMoveForDefuse ? false : input.jump,
      yaw: this.yaw,
    };
    stepPlayerMovement(
      this.motion,
      moveInput,
      spec.runSpeed,
      spec.adsMoveFactor,
      isAds,
      this.playerMovable,
      this.walls,
      this.arenaHalfW,
      this.arenaHalfD,
      TICK_DT,
    );

    if (this.motion.footstepTriggered) {
      this.callbacks.onFootstep?.();
    }
    if (this.motion.justLanded) {
      this.callbacks.onLand?.();
    }
    if (this.motion.horizontalSpeed > 2.4) {
      this.recentMoveTimer = 0.65;
    } else if (this.recentMoveTimer > 0) {
      this.recentMoveTimer = Math.max(0, this.recentMoveTimer - TICK_DT);
    }

    // 2. Weapon firing & hitscan
    const infiniteAmmo =
      this.infiniteAmmo ||
      this.entry.item.subMode === 'free' ||
      this.entry.item.subMode === 'orb' ||
      this.entry.item.subMode === 'tracking' ||
      this.isSpidershot ||
      this.rhythmBpm > 0 ||
      this.isGyroOnlyMode ||
      doc.rules.scoring === 'tracking' ||
      this.isReactionMode;
    const fired = stepWeapon(
      this.weapon,
      this.motion,
      effectiveFire,
      this.rng,
      infiniteAmmo,
      TICK_DT,
      this.recoilEnabled,
    );

    if (fired) {
      this.shots++;
      const eye = this.getEyePosition();
      const rad = Math.PI / 180;
      const shotYaw = this.yaw - fired.yawOffsetDeg * rad;
      const shotPitch = Math.max(
        -1.55,
        Math.min(1.55, this.pitch + fired.pitchOffsetDeg * rad),
      );
      const dir = rayDirFromAngles(shotYaw, shotPitch);
      const hitscan = performHitscan(eye, dir, this.bots, this.walls);

      let damage = 0;
      let killed = false;
      let hitCounted = false;
      let onBeat: boolean | undefined;
      let aimBias: 'overshoot' | 'undershoot' | 'center' | undefined;

      // Reaction mode: firing before the bot appears counts as a False Start
      if (this.isReactionMode && this.bots.every((b) => !b.alive)) {
        this.falseStarts++;
        this.reactionState = 'early';
        this.reactionBannerTimer = 0.85;
        this.reactionWaitTimer = Math.max(this.reactionWaitTimer, 0.95);
        this.callbacks.onReactionEvent?.('early', 0);
      } else if (hitscan.hit && hitscan.targetId !== undefined && hitscan.zone !== undefined) {
        const bot = this.bots.find((b) => b.id === hitscan.targetId);
        if (bot && bot.alive) {
          const validZone = !this.headshotsOnly || hitscan.zone === 'head';
          if (validZone) {
            hitCounted = true;
            aimBias = 'center';
            this.consecutiveMisses = 0;
            this.hits++;

            if (this.rhythmBpm > 0) {
              this.rhythmTotalHits++;
              const beatInterval = 60 / this.rhythmBpm;
              const phase = this.rhythmBeatAccum / beatInterval;
              const distToBeat = Math.min(phase, 1 - phase);
              onBeat = distToBeat <= 0.28;
              if (onBeat) {
                this.rhythmOnBeatHits++;
                this.score += 350;
              }
              this.callbacks.onRhythmHit?.(onBeat);
            }

            const rawDmg = computeWeaponDamage(spec, hitscan.distance, hitscan.zone);
            const applyTagSlow =
              doc.rules.scoring !== 'tracking' &&
              !doc.rules.targetsInvincible &&
              !this.isTargetSwitchMode;
            const res =
              this.requiredHitsToKill > 1
                ? applyHitsToKillBot(bot, this.requiredHitsToKill, rawDmg, hitscan.zone)
                : this.isReactionMode
                  ? applyHitsToKillBot(bot, 1, rawDmg, hitscan.zone)
                  : applyDamageToBot(
                      bot,
                      rawDmg,
                      Boolean(doc.rules.targetsInvincible),
                      hitscan.zone,
                      applyTagSlow,
                    );
            damage = res.dealt;
            killed = res.killed;

            if (killed) {
              this.kills++;
              this.killStreak = (this.killStreak % 5) + 1;
              if (hitscan.zone === 'head') this.headshots++;
              const reactionSec = Math.max(0.05, this.elapsed - bot.spawnedAt);
              const reactionMs = Math.round(reactionSec * 1000);
              this.reactionSum += reactionSec;
              this.reactionCount++;
              this.lastReactionMs = reactionMs;
              this.bestReactionMs =
                this.bestReactionMs === 0 ? reactionMs : Math.min(this.bestReactionMs, reactionMs);
              this.score += computeKillScore(hitscan.zone, reactionSec);

              // Target Switching rapid-transition bonus
              if (this.isTargetSwitchMode && this.elapsed - this.lastKillTime <= 0.9) {
                this.score += 250;
              }
              this.lastKillTime = this.elapsed;

              const deadzoneBonus =
                this.playerMovable && this.recentMoveTimer > 0 && fired.movementErrorDeg <= 0.05;
              if (deadzoneBonus) {
                this.deadzoneKills++;
                this.score += 50;
                this.callbacks.onDeadzoneKill?.();
              }

              if (doc.rules.healOnKill) {
                this.playerHp = Math.min(100, this.playerHp + 35);
              }
              if (this.isReactionMode) {
                this.reactionState = 'hit';
                this.reactionBannerTimer = 0.9;
                this.callbacks.onReactionEvent?.('hit', reactionMs);
              }
              this.callbacks.onBotKill?.(bot, hitscan.zone === 'head', this.killStreak, deadzoneBonus);
              this.handleBotRespawn(bot);
            }
          }
        }
      }

      // Missed shot diagnostics: overshoot / undershoot & Miss = Vanish check
      if (!hitCounted) {
        aimBias = this.classifyMissBias(eye);
        if (aimBias === 'overshoot') this.overshootCount++;
        else if (aimBias === 'undershoot') this.undershootCount++;

        if (this.isMissVanishMode && this.bots.length > 0) {
          this.consecutiveMisses++;
          if (this.consecutiveMisses >= this.missVanishMaxMisses) {
            this.consecutiveMisses = 0;
            this.vanishMisses++;
            this.bots.splice(0, 1);
            this.spawnTimer = 0.42;
            this.callbacks.onVanishMiss?.(this.vanishMisses);
          }
        }
      }

      const telemetry: ShotTelemetry = {
        tick: this.tickCount,
        time: this.elapsed,
        movementErrorDeg: fired.movementErrorDeg,
        firingErrorDeg: fired.firingErrorDeg,
        totalErrorDeg: fired.totalErrorDeg,
        hit: hitCounted,
        zone: hitCounted ? hitscan.zone : undefined,
        damage,
        killed,
        onBeat,
        aimBias,
      };
      this.shotsLog.push(telemetry);
      this.replayShots.push({
        t: this.elapsed,
        px: this.motion.position.x,
        pz: this.motion.position.z,
        tx: hitscan.point.x,
        tz: hitscan.point.z,
        hit: hitCounted,
        headshot: hitCounted && hitscan.zone === 'head',
      });
      this.callbacks.onShot?.(telemetry, hitscan, eye);
    }

    // 3. Tracking mode passive/active crosshair-on-target scoring
    if (doc.rules.scoring === 'tracking') {
      this.trackingTotalTicks++;
      const eye = this.getEyePosition();
      const dir = rayDirFromAngles(this.yaw, this.pitch);
      const trackCheck = performHitscan(eye, dir, this.bots, this.walls);
      if (trackCheck.hit && trackCheck.zone) {
        const weight = trackCheck.zone === 'head' ? 1.0 : SCORING_RULES.trackingBody;
        this.trackingHitsTicks += weight;
        this.score = Math.round(
          (this.trackingHitsTicks / Math.max(1, this.trackingTotalTicks)) *
            SCORING_RULES.trackingPoints,
        );
      }
    }

    // 4. Bot AI & Flashes
    if (doc.rules.antiFlash) {
      this.flashCooldown -= TICK_DT;
      if (this.flashCooldown <= 0) {
        this.flashCooldown = this.rng.range(3.2, 5.4);
        this.spawnFlash();
      }
    }

    const botEvents = stepBotsAndFlashes(
      this.bots,
      this.flashes,
      this.motion.position,
      this.motion.eyeHeight,
      this.yaw,
      this.pitch,
      this.rank,
      this.walls,
      this.rng,
      TICK_DT,
      this.elapsed,
      this.isReactionMode,
    );

    for (const bs of botEvents.botShots) {
      this.callbacks.onBotShot?.(bs.from, bs.to, bs.hit);
    }

    if (botEvents.playerDamaged > 0) {
      this.damageFlashTimer = 0.28;
      if (!this.playerInvincible) {
        applyHitSlow(this.motion);
        let dmg = botEvents.playerDamaged;
        if (this.playerArmor > 0) {
          const absorb = Math.min(this.playerArmor, dmg * 0.66);
          this.playerArmor = Math.max(0, this.playerArmor - absorb);
          dmg -= absorb;
        }
        this.playerHp = Math.max(0, this.playerHp - dmg);
        this.callbacks.onPlayerDamaged?.(Math.ceil(this.playerHp), Math.ceil(this.playerArmor));
        if (this.playerHp <= 0) {
          if (doc.rules.playerDeath === 'endRound' && this.rank !== 'off') {
            if (this.spikeMode) this.spikeState = 'failed';
            this.finishRound(true);
            return;
          } else {
            this.playerHp = 100;
            this.playerArmor = 50;
          }
        }
      } else {
        this.callbacks.onPlayerDamaged?.(100, 50);
      }
    }

    if (botEvents.flashPopped) {
      if (botEvents.flashPopped.dodged) {
        this.flashesDodged++;
        this.score += 250;
      } else {
        this.flashesBlinded++;
        this.blindTimer = Math.max(this.blindTimer, botEvents.flashPopped.blindDuration);
        this.blindMax = Math.max(0.2, botEvents.flashPopped.blindDuration);
      }
      this.callbacks.onFlashPop?.(botEvents.flashPopped.blindDuration, botEvents.flashPopped.dodged);
    }

    // 5. Spawner refill (Reaction, Spidershot, Retake Spike, or continuous wave)
    if (this.isReactionMode) {
      for (let i = this.bots.length - 1; i >= 0; i--) {
        const b = this.bots[i];
        if (b.alive && this.elapsed - b.spawnedAt >= this.reactionWindowSec) {
          this.bots.splice(i, 1);
          this.reactionMisses++;
          this.reactionState = 'miss';
          this.lastReactionMs = Math.round(this.reactionWindowSec * 1000);
          this.reactionBannerTimer = 0.9;
          this.callbacks.onReactionEvent?.('miss', this.lastReactionMs);
          this.scheduleNextReactionSpawn();
        }
      }
      if (this.getReactionTrialsCompleted() >= this.reactionTrialsTotal) {
        this.finishRound(false);
        return;
      }
      if (this.bots.length === 0) {
        this.reactionWaitTimer -= TICK_DT;
        if (this.reactionWaitTimer <= 0) {
          this.spawnOneFromSpawners();
          this.reactionState = 'active';
        }
      }
    } else if (this.isSpidershot) {
      if (this.bots.length === 0) {
        this.spawnSpidershotOrb();
      }
    } else if (this.spikeMode === 'retake') {
      // Fixed site defenders: once all are eliminated, begin spike defuse countdown
      if (this.spikeRemainingDefenders <= 0 && this.bots.length === 0 && this.spikeState === 'active') {
        this.spikeState = 'defusing';
        this.callbacks.onSpikeStateChange?.('defusing');
      }
    } else if (this.isClearCourse) {
      // Structured Pre-Aim Clearing Course: never respawn behind the player mid-clear!
      if (this.bots.length === 0) {
        this.resetClearCourseWave();
      }
    } else {
      const maxAlive = doc.rules.maxAlive ?? Math.max(1, doc.spawners.length);
      const aliveCount = this.bots.filter((b) => b.alive).length;
      if (aliveCount < maxAlive) {
        this.spawnTimer -= TICK_DT;
        if (this.spawnTimer <= 0) {
          this.spawnTimer = doc.rules.spawnInterval ?? 0.25;
          this.spawnOneFromSpawners();
        }
      }
    }

    // 6. Replay sample every 13 ticks (~10 Hz matching openVaim `kSampleTicks = 13`)
    if (this.tickCount % 13 === 0) {
      this.replaySamples.push({
        t: this.elapsed,
        px: this.motion.position.x,
        pz: this.motion.position.z,
        yaw: this.yaw,
        bots: this.bots
          .filter((b) => b.alive)
          .map((b) => ({ id: b.id, x: b.position.x, z: b.position.z, alive: b.alive })),
      });
    }

    // 7. Completion checks
    if (this.targetKillGoal > 0 && this.kills >= this.targetKillGoal) {
      this.finishRound(false);
      return;
    }
    if (this.duration > 0 && this.elapsed >= this.duration) {
      this.finishRound(false);
    }
  }

  private classifyMissBias(eye: Vec3): 'overshoot' | 'undershoot' | 'center' {
    if (Math.abs(this.recentYawVelocityDeg) < 0.12 || this.bots.length === 0) return 'center';
    let bestErrDeg = 999;
    let signedErrDeg = 0;
    for (const bot of this.bots) {
      if (!bot.alive) continue;
      const dx = bot.position.x - eye.x;
      const dz = bot.position.z - eye.z;
      const targetYaw = Math.atan2(-dx, -dz);
      let diff = targetYaw - this.yaw;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      const deg = (diff * 180) / Math.PI;
      if (Math.abs(deg) < bestErrDeg) {
        bestErrDeg = Math.abs(deg);
        signedErrDeg = deg;
      }
    }
    if (bestErrDeg > 35 || bestErrDeg < 0.2) return 'center';
    // applyLookDelta subtracts deltaYawDeg from yaw, so moving right (+deltaYawDeg) decreases yaw.
    // Remaining target delta in look space is -signedErrDeg.
    const remainingLookSign = Math.sign(-signedErrDeg);
    const recentMoveSign = Math.sign(this.recentYawVelocityDeg);
    return remainingLookSign === recentMoveSign ? 'undershoot' : 'overshoot';
  }

  finishRound(playerDied = false): RoundResult {
    if (this.finished) return this.buildResult(playerDied);
    this.finished = true;
    const result = this.buildResult(playerDied);
    this.callbacks.onRoundComplete?.(result);
    return result;
  }

  private buildResult(playerDied: boolean): RoundResult {
    const accuracy = this.shots > 0 ? (this.hits / this.shots) * 100 : 0;
    const headshotPct = this.kills > 0 ? (this.headshots / this.kills) * 100 : 0;
    const avgReactionMs =
      this.reactionCount > 0 ? Math.round((this.reactionSum / this.reactionCount) * 1000) : 0;
    const biasTotal = this.overshootCount + this.undershootCount;
    const overshootPct = biasTotal >= 4 ? Math.round((this.overshootCount / biasTotal) * 100) : undefined;
    const undershootPct = biasTotal >= 4 ? Math.round((this.undershootCount / biasTotal) * 100) : undefined;
    const spikeOutcome =
      this.spikeState === 'defused' ||
      this.spikeState === 'defended' ||
      this.spikeState === 'detonated' ||
      this.spikeState === 'failed'
        ? this.spikeState
        : undefined;

    const result: RoundResult = {
      scenarioId: this.entry.item.id,
      scenarioName: this.entry.item.name,
      rank: this.rank,
      score: this.score,
      kills: this.kills,
      headshots: this.headshots,
      hits: this.hits,
      shots: this.shots,
      accuracy: +accuracy.toFixed(1),
      headshotPct: +headshotPct.toFixed(1),
      avgReactionMs,
      bestReactionMs: this.bestReactionMs,
      reactionMisses: this.reactionMisses,
      falseStarts: this.falseStarts,
      isReactionMode: this.isReactionMode,
      flashesDodged: this.flashesDodged,
      flashesBlinded: this.flashesBlinded,
      elapsedSeconds: +this.elapsed.toFixed(1),
      playerDied,
      vanishMisses: this.isMissVanishMode ? this.vanishMisses : undefined,
      rhythmBpm: this.rhythmBpm > 0 ? this.rhythmBpm : undefined,
      rhythmOnBeatHits: this.rhythmBpm > 0 ? this.rhythmOnBeatHits : undefined,
      rhythmTotalHits: this.rhythmBpm > 0 ? this.rhythmTotalHits : undefined,
      spikeOutcome,
      overshootPct,
      undershootPct,
      dailyDateKey: this.dailyDateKey,
      shotsLog: [...this.shotsLog],
      replay: {
        samples: [...this.replaySamples],
        shots: [...this.replayShots],
        arenaBounds: {
          minX: -this.arenaHalfW,
          maxX: this.arenaHalfW,
          minZ: -this.arenaHalfD,
          maxZ: this.arenaHalfD,
        },
      },
    };
    result.adaptiveHint = computeAdaptiveHint(result);
    return result;
  }

  private spawnInitialBots(): void {
    const doc = this.entry.scene.doc;
    const maxAlive = doc.rules.maxAlive ?? Math.min(doc.spawners.length, 6);
    for (let i = 0; i < maxAlive; i++) {
      this.spawnOneFromSpawners(i);
    }
  }

  private spawnSpidershotOrb(): void {
    const doc = this.entry.scene.doc;
    const template = doc.actors[0];
    const radius = template?.body.radius ?? 0.3;
    const isCenter = this.spiderNextPhase === 'center';
    this.spiderNextPhase = isCenter ? 'outer' : 'center';

    let x = 0;
    let y = 1.95;
    let z = -5.0;
    if (!isCenter) {
      const side = this.rng.next() < 0.5 ? -1 : 1;
      x = side * this.rng.range(1.6, 5.4);
      y = this.rng.range(0.95, 3.35);
      z = this.rng.range(-6.6, -4.4);
    }

    const bot = createBot(
      this.nextBotId++,
      { x, y, z },
      'orb',
      template?.hp ?? 50,
      0,
      this.elapsed,
      this.rank,
      this.rng,
      {
        shape: 'sphere',
        radius,
        headScale: this.headScale,
        orbRole: isCenter ? 'center' : 'outer',
      },
    );
    this.bots.push(bot);
  }

  private handleBotRespawn(deadBot: ActiveBot): void {
    // Remove dead bots to keep list clean
    const idx = this.bots.indexOf(deadBot);
    if (idx >= 0) this.bots.splice(idx, 1);
    if (this.isReactionMode) {
      if (this.getReactionTrialsCompleted() < this.reactionTrialsTotal) {
        this.scheduleNextReactionSpawn();
      }
      return;
    }
    if (this.isSpidershot) {
      this.spawnSpidershotOrb();
      return;
    }
    if (this.spikeMode === 'retake') {
      this.spikeRemainingDefenders = Math.max(0, this.spikeRemainingDefenders - 1);
      if (this.spikeRemainingDefenders <= 0 && this.bots.length === 0 && this.spikeState === 'active') {
        this.spikeState = 'defusing';
        this.callbacks.onSpikeStateChange?.('defusing');
      }
      return;
    }
    if (this.isClearCourse) {
      if (this.bots.length === 0) {
        this.resetClearCourseWave();
      }
      return;
    }
    const goalReached = this.targetKillGoal > 0 && this.kills >= this.targetKillGoal;
    if (!goalReached) {
      this.spawnOneFromSpawners();
    }
  }

  private resetClearCourseWave(): void {
    const doc = this.entry.scene.doc;
    this.clearCourseRuns++;
    this.score += 1500;
    this.playerHp = 100;
    this.playerArmor = 50;
    // Reset smoothly back to A-Main start position for the next Pre-Aim clear run
    const [sx, sy, sz] = doc.playerSpawn.position;
    this.motion.position.x = sx;
    this.motion.position.y = sy;
    this.motion.position.z = sz;
    this.motion.velocity.x = 0;
    this.motion.velocity.y = 0;
    this.motion.velocity.z = 0;
    this.motion.grounded = true;
    this.yaw = doc.playerSpawn.yaw;
    this.pitch = doc.playerSpawn.pitch ?? 0;
    this.weapon.ammo = WEAPON_SPECS[this.weapon.weaponId].magazine;
    this.weapon.reloading = false;
    this.weapon.reloadTimer = 0;
    this.callbacks.onCourseCleared?.(this.clearCourseRuns);
    this.spawnInitialBots();
  }

  private spawnOneFromSpawners(preferredIndex?: number): void {
    const doc = this.entry.scene.doc;
    if (doc.spawners.length === 0) return;

    // Pick a spawner
    const spawner =
      preferredIndex !== undefined && preferredIndex < doc.spawners.length
        ? doc.spawners[preferredIndex]
        : doc.spawners[this.rng.int(0, doc.spawners.length)];

    const template =
      doc.actors.find((a) => a.id === spawner.actorTemplateId) ?? doc.actors[0];
    if (!template) return;

    const [bx, by, bz] = spawner.position;
    let x = bx;
    let y = by;
    let z = bz;
    if (spawner.kind === 'area' && spawner.size) {
      x += this.rng.range(-spawner.size[0] * 0.5, spawner.size[0] * 0.5);
      y += this.rng.range(-spawner.size[1] * 0.5, spawner.size[1] * 0.5);
      z += this.rng.range(-spawner.size[2] * 0.5, spawner.size[2] * 0.5);
    }

    // Determine archetype
    let archetype: BotArchetype = template.body.shape === 'sphere' ? 'orb' : 'still';
    let strafeSpeed = 4.6;
    let strafeRange = 3.4;
    let verticalRange: number | undefined;
    let waypoints: [number, number, number][] | undefined;

    for (const beh of template.behaviors) {
      if (beh.kind === 'strafe') {
        archetype = 'strafe';
        if (beh.speed) strafeSpeed = beh.speed;
        if (beh.distance) strafeRange = beh.distance;
      } else if (beh.kind === 'duel') {
        archetype = 'duel';
        if (beh.speed) strafeSpeed = beh.speed;
        if (beh.distance) strafeRange = beh.distance;
      } else if (beh.kind === 'air') {
        archetype = 'air';
        if (beh.speed) strafeSpeed = beh.speed;
        if (beh.distance) strafeRange = beh.distance;
        if (beh.verticalRange) verticalRange = beh.verticalRange;
      } else if (beh.kind === 'circle') {
        archetype = 'circle';
        if (beh.speed) strafeSpeed = beh.speed;
        if (beh.distance) strafeRange = beh.distance;
        if (beh.verticalRange) verticalRange = beh.verticalRange;
      } else if (beh.kind === 'cross') {
        archetype = 'peek';
        if (beh.speed) strafeSpeed = beh.speed;
        waypoints = beh.waypoints;
      } else if (beh.kind === 'patrol') {
        archetype = 'rusher';
      }
    }
    if (this.botMoving && archetype === 'still') {
      archetype = 'strafe';
    }

    const orbRole: ActiveBot['orbRole'] =
      this.rhythmBpm > 0
        ? 'rhythm'
        : this.isGyroOnlyMode
          ? 'gyro'
          : archetype === 'air'
            ? 'air'
            : 'default';

    const armor = this.botArmor || template.armor || 0;
    const bot = createBot(
      this.nextBotId++,
      { x, y, z },
      archetype,
      template.hp,
      armor,
      this.elapsed,
      this.rank,
      this.rng,
      {
        shape: template.body.shape,
        radius: template.body.radius,
        headScale: template.body.headScale ?? this.headScale,
        strafeSpeed,
        strafeRange,
        verticalRange,
        orbRole,
        callout: spawner.callout,
        waypoints,
      },
    );
    this.bots.push(bot);
  }

  private spawnFlash(): void {
    const aliveBots = this.bots.filter((b) => b.alive);
    const origin: Vec3 =
      aliveBots.length > 0
        ? {
            x: aliveBots[0].position.x + this.rng.range(-1.5, 1.5),
            y: aliveBots[0].position.y + 1.65,
            z: aliveBots[0].position.z,
          }
        : {
            x: this.motion.position.x + this.rng.range(-4, 4),
            y: 2.0,
            z: this.motion.position.z - 9,
          };

    const targetX = this.motion.position.x + this.rng.range(-1.8, 1.8);
    const targetY = this.motion.position.y + 1.8;
    const targetZ = this.motion.position.z - 3.5;

    const flash: ActiveFlash = {
      id: this.nextFlashId++,
      position: origin,
      velocity: {
        x: (targetX - origin.x) / FLASH_RULES.popSeconds,
        y: (targetY - origin.y) / FLASH_RULES.popSeconds,
        z: (targetZ - origin.z) / FLASH_RULES.popSeconds,
      },
      age: 0,
      popAt: FLASH_RULES.popSeconds,
      popped: false,
    };
    this.flashes.push(flash);
    this.callbacks.onFlashThrow?.(flash);
  }
}
