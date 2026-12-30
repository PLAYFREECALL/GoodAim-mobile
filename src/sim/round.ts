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
}

export interface RoundCallbacks {
  onShot?: (shot: ShotTelemetry, hitscan: HitscanResult, muzzleOrigin: Vec3) => void;
  onBotKill?: (bot: ActiveBot, headshot: boolean, streak: number, deadzoneBonus: boolean) => void;
  onBotShot?: (from: Vec3, to: Vec3, hit: boolean) => void;
  onPlayerDamaged?: (hp: number, armor: number) => void;
  onFlashPop?: (blindDuration: number, dodged: boolean) => void;
  onFlashThrow?: (flash: ActiveFlash) => void;
  onReactionEvent?: (kind: 'hit' | 'miss' | 'early', ms: number) => void;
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
    this.rng = new ShotRandom(seed);

    const doc = entry.scene.doc;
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

    const [sx, sy, sz] = doc.playerSpawn.position;
    this.motion = createPlayerMotion({ x: sx, y: sy, z: sz });
    this.yaw = doc.playerSpawn.yaw;
    this.pitch = doc.playerSpawn.pitch ?? 0;

    const initialWeapon = override.weapon ?? doc.rules.weapon ?? 'vandal';
    this.weapon = createWeaponState(initialWeapon);

    if (this.isReactionMode) {
      this.scheduleNextReactionSpawn();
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

    const doc = this.entry.scene.doc;
    const spec = WEAPON_SPECS[this.weapon.weaponId];
    const isAds = this.weapon.zoomIndex > 0;

    // 1. Player movement
    const moveInput: MovementInput = {
      forward: input.forward,
      right: input.right,
      walk: input.walk,
      crouch: input.crouch,
      jump: input.jump,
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
      this.isReactionMode;
    const fired = stepWeapon(
      this.weapon,
      this.motion,
      input.fire,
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
            this.hits++;
            const rawDmg = computeWeaponDamage(spec, hitscan.distance, hitscan.zone);
            const res =
              this.requiredHitsToKill > 1
                ? applyHitsToKillBot(bot, this.requiredHitsToKill, rawDmg, hitscan.zone)
                : this.isReactionMode
                  ? applyHitsToKillBot(bot, 1, rawDmg, hitscan.zone)
                  : applyDamageToBot(bot, rawDmg, Boolean(doc.rules.targetsInvincible), hitscan.zone);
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

    // 5. Spawner refill (Reaction mode randomized peek delay vs normal continuous wave)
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
    return {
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
  }

  private spawnInitialBots(): void {
    const doc = this.entry.scene.doc;
    const maxAlive = doc.rules.maxAlive ?? Math.min(doc.spawners.length, 6);
    for (let i = 0; i < maxAlive; i++) {
      this.spawnOneFromSpawners(i);
    }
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
    const goalReached = this.targetKillGoal > 0 && this.kills >= this.targetKillGoal;
    if (!goalReached) {
      this.spawnOneFromSpawners();
    }
  }

  private spawnOneFromSpawners(preferredIndex?: number): void {
    const doc = this.entry.scene.doc;
    if (doc.spawners.length === 0) return;

    // Pick a spawner not currently occupied too closely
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
    let waypoints: [number, number, number][] | undefined;

    for (const beh of template.behaviors) {
      if (beh.kind === 'strafe') {
        archetype = 'strafe';
        if (beh.speed) strafeSpeed = beh.speed;
        if (beh.distance) strafeRange = beh.distance;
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
        radius: template.body.radius,
        strafeSpeed,
        strafeRange,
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
