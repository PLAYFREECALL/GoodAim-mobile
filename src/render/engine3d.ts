import * as THREE from 'three';
import type { ActiveBot } from '@sim/bots';
import type { DrillRoundEngine } from '@sim/round';
import { WEAPON_SPECS } from '@sim/rulesets/weapons';
import type { ScenarioDoc, Vec3, WeaponId } from '@sim/types';
import type { AssetPackStore } from '@state/assetPackStore';
import type { AppSettings } from '@state/settings';
import {
  OPENVAIM_AGENTS,
  OPENVAIM_PLAYER_ARMS,
  OPENVAIM_WEAPONS,
  type PlayableAgentId,
} from './openVaimCatalog';
import {
  animateDeathCollapse,
  animateProceduralBot,
  animateSkinnedAgent,
  createArticulatedProceduralBot,
  createSkinnedAgentRigInstance,
  type ArticulatedProceduralRig,
  type BotAnimState,
  type SkinnedAgentRigInstance,
} from './botAnimator';
import {
  loadOpenVaimAgent,
  loadOpenVaimViewmodel,
  type LoadedOpenVaimAgent,
  type LoadedOpenVaimViewmodel,
} from './openVaimLoader';

interface TracerVisual {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  start: THREE.Vector3;
  dir: THREE.Vector3;
  totalDist: number;
  streakLen: number;
  thickness: number;
  life: number;
  maxLife: number;
  active: boolean;
}

interface SparkVisual {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  vel: THREE.Vector3;
  life: number;
  maxLife: number;
  active: boolean;
}

interface ImpactFlashVisual {
  sprite: THREE.Sprite;
  mat: THREE.SpriteMaterial;
  ring: THREE.Mesh;
  ringMat: THREE.MeshBasicMaterial;
  hasRing: boolean;
  life: number;
  maxLife: number;
  headshot: boolean;
  active: boolean;
}

interface MuzzleSmokeVisual {
  sprite: THREE.Sprite;
  mat: THREE.SpriteMaterial;
  vel: THREE.Vector3;
  life: number;
  maxLife: number;
  startScale: number;
  active: boolean;
}

interface BotMeshBundle {
  group: THREE.Group;
  xrayGroup: THREE.Group;
  haloMesh: THREE.Object3D | null;
  shadowDisc: THREE.Mesh | null;
  headMat: THREE.MeshStandardMaterial;
  bodyMat: THREE.MeshStandardMaterial;
  outlineMat: THREE.MeshBasicMaterial;
  xrayMat: THREE.MeshBasicMaterial;
  skinnedRig: SkinnedAgentRigInstance | null;
  procRig: ArticulatedProceduralRig | null;
  animState: BotAnimState;
  shape: 'humanoid' | 'sphere';
  agentKey: string;
}

interface DyingBotEntry {
  bundle: BotMeshBundle;
  age: number;
  duration: number;
}

const UP_VEC = new THREE.Vector3(0, 1, 0);

function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 128;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(size / 2, size / 2, 4, size / 2, size / 2, size / 2);
  g.addColorStop(0, 'rgba(0, 0, 0, 0.58)');
  g.addColorStop(0.45, 'rgba(0, 0, 0, 0.28)');
  g.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  return new THREE.CanvasTexture(c);
}

function createBulletDecalTexture(): THREE.CanvasTexture {
  const size = 64;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(size / 2, size / 2, 2, size / 2, size / 2, size / 2);
  g.addColorStop(0, 'rgba(10, 12, 16, 0.96)');
  g.addColorStop(0.32, 'rgba(32, 34, 38, 0.85)');
  g.addColorStop(0.65, 'rgba(85, 88, 92, 0.35)');
  g.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  return new THREE.CanvasTexture(c);
}

function createFloorTileTexture(theme: 'kingdom' | 'ascent' | 'boxyard' | 'tracking'): THREE.CanvasTexture {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;

  const base =
    theme === 'ascent'
      ? '#9b8f7d'
      : theme === 'boxyard'
        ? '#39424e'
        : theme === 'tracking'
          ? '#2c3543'
          : '#313a46';
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, size, size);

  if (theme === 'ascent') {
    // Warm Venetian limestone paver blocks (staggered stone tiles)
    const rows = 4;
    const cols = 4;
    const rowH = size / rows;
    const colW = size / cols;
    for (let r = 0; r < rows; r++) {
      const offset = r % 2 === 1 ? colW * 0.5 : 0;
      for (let col = -1; col <= cols; col++) {
        const shade = ((r * 7 + col * 13) & 3) * 4 - 6;
        ctx.fillStyle = `rgb(${156 + shade}, ${144 + shade}, ${126 + shade})`;
        ctx.fillRect(col * colW + offset + 2, r * rowH + 2, colW - 4, rowH - 4);
      }
    }
    for (let i = 0; i < 550; i++) {
      const x = Math.random() * size;
      const y = Math.random() * size;
      const alpha = Math.random() * 0.05;
      ctx.fillStyle = i % 2 === 0 ? `rgba(255,248,232,${alpha})` : `rgba(60,48,34,${alpha * 1.3})`;
      ctx.fillRect(x, y, 2 + Math.random() * 4, 2);
    }
    ctx.strokeStyle = 'rgba(72, 58, 44, 0.32)';
    ctx.lineWidth = 2;
    for (let r = 0; r <= rows; r++) {
      ctx.beginPath();
      ctx.moveTo(0, r * rowH);
      ctx.lineTo(size, r * rowH);
      ctx.stroke();
    }
  } else {
    // Subtle architectural brushed concrete grain
    for (let i = 0; i < 650; i++) {
      const x = Math.random() * size;
      const y = Math.random() * size;
      const alpha = Math.random() * 0.045;
      ctx.fillStyle = i % 2 === 0 ? `rgba(255,255,255,${alpha})` : `rgba(0,0,0,${alpha * 1.4})`;
      ctx.fillRect(x, y, 2 + Math.random() * 4, 2);
    }

    // Tile seams
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.24)';
    ctx.lineWidth = 2;
    ctx.strokeRect(1, 1, size - 2, size - 2);
    ctx.beginPath();
    ctx.moveTo(size / 2, 0);
    ctx.lineTo(size / 2, size);
    ctx.moveTo(0, size / 2);
    ctx.lineTo(size, size / 2);
    ctx.stroke();

    // Inner subtle highlight bevel
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.045)';
    ctx.lineWidth = 1;
    ctx.strokeRect(3, 3, size / 2 - 6, size / 2 - 6);
    ctx.strokeRect(size / 2 + 3, size / 2 + 3, size / 2 - 6, size / 2 - 6);

    // Corner bolts / tactical ticks for Kingdom
    if (theme === 'kingdom') {
      ctx.fillStyle = 'rgba(255, 70, 85, 0.16)';
      ctx.fillRect(size / 2 - 6, size / 2 - 1, 12, 2);
      ctx.fillRect(size / 2 - 1, size / 2 - 6, 2, 12);
    }
  }

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createWallPanelTexture(baseHex: string, accentHex: string): THREE.CanvasTexture {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;

  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, size, size);

  // Micro grain so walls read tactile instead of flat solid color
  for (let i = 0; i < 420; i++) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.03)' : 'rgba(0,0,0,0.045)';
    ctx.fillRect(x, y, 4, 2);
  }

  // Horizontal panel seams & vertical ribs
  ctx.strokeStyle = 'rgba(0, 0, 0, 0.25)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(0, size * 0.35);
  ctx.lineTo(size, size * 0.35);
  ctx.moveTo(0, size * 0.72);
  ctx.lineTo(size, size * 0.72);
  ctx.moveTo(size * 0.5, 0);
  ctx.lineTo(size * 0.5, size);
  ctx.stroke();

  // Subtle recessed light trim along lower-mid architectural band
  ctx.fillStyle = accentHex;
  ctx.globalAlpha = 0.08;
  ctx.fillRect(0, size * 0.72, size, 8);
  ctx.globalAlpha = 1;

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createWoodCrateTexture(): THREE.CanvasTexture {
  const size = 128;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#8b6844';
  ctx.fillRect(0, 0, size, size);
  for (let y = 0; y < size; y += 16) {
    ctx.fillStyle = y % 32 === 0 ? 'rgba(255,255,255,0.04)' : 'rgba(0,0,0,0.06)';
    ctx.fillRect(0, y, size, 16);
    ctx.fillStyle = 'rgba(0,0,0,0.22)';
    ctx.fillRect(0, y, size, 2);
  }
  ctx.strokeStyle = 'rgba(38, 25, 14, 0.5)';
  ctx.lineWidth = 10;
  ctx.strokeRect(5, 5, size - 10, size - 10);
  ctx.beginPath();
  ctx.moveTo(8, 8);
  ctx.lineTo(size - 8, size - 8);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createSoftGlowTexture(): THREE.CanvasTexture {
  const size = 64;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0, 'rgba(255, 255, 255, 1)');
  g.addColorStop(0.28, 'rgba(255, 245, 220, 0.72)');
  g.addColorStop(0.65, 'rgba(255, 180, 90, 0.2)');
  g.addColorStop(1, 'rgba(255, 120, 40, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createMuzzleStarTexture(): THREE.CanvasTexture {
  const size = 128;
  const cx = size / 2;
  const cy = size / 2;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, size, size);
  ctx.globalCompositeOperation = 'lighter';

  // Soft outer warm amber bloom (zero hard edges)
  const halo = ctx.createRadialGradient(cx, cy, 1, cx, cy, cx * 0.88);
  halo.addColorStop(0, 'rgba(255, 255, 245, 1)');
  halo.addColorStop(0.18, 'rgba(255, 232, 160, 0.92)');
  halo.addColorStop(0.45, 'rgba(255, 150, 45, 0.45)');
  halo.addColorStop(1, 'rgba(255, 80, 0, 0)');
  ctx.fillStyle = halo;
  ctx.fillRect(0, 0, size, size);

  // 6 organic feathered tactical flame petals
  const petalCount = 6;
  for (let i = 0; i < petalCount; i++) {
    const angle = (i / petalCount) * Math.PI * 2 + (i % 2 === 0 ? 0.08 : -0.08);
    const len = cx * (i % 2 === 0 ? 0.92 : 0.72);
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(angle);
    ctx.scale(1.0, 0.16);
    const pg = ctx.createRadialGradient(len * 0.36, 0, 1, len * 0.42, 0, len * 0.56);
    pg.addColorStop(0, 'rgba(255, 255, 248, 0.98)');
    pg.addColorStop(0.35, 'rgba(255, 205, 95, 0.72)');
    pg.addColorStop(0.75, 'rgba(255, 120, 25, 0.24)');
    pg.addColorStop(1, 'rgba(255, 70, 0, 0)');
    ctx.fillStyle = pg;
    ctx.beginPath();
    ctx.arc(len * 0.42, 0, len * 0.56, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createMuzzleJetTexture(): THREE.CanvasTexture {
  const size = 128;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, size, size);

  // Smooth horizontal teardrop plume oriented left (barrel tip u=0) -> right (tip u=1)
  ctx.save();
  ctx.translate(0, size / 2);
  ctx.scale(1.0, 0.36);
  const g = ctx.createRadialGradient(size * 0.32, 0, 2, size * 0.42, 0, size * 0.55);
  g.addColorStop(0, 'rgba(255, 255, 250, 1)');
  g.addColorStop(0.32, 'rgba(255, 222, 125, 0.88)');
  g.addColorStop(0.68, 'rgba(255, 130, 35, 0.35)');
  g.addColorStop(1, 'rgba(255, 70, 0, 0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(size * 0.42, 0, size * 0.55, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Mobile-tuned Three.js WebGL2 3D Engine for GoodAim Valm.
 * Renders textured Kingdom/Ascent/Boxyard arenas, 22-bone skinned openVaim 3P Agent bots
 * with rifle hold, stride, breathing, directional hit-flinch, and death collapse,
 * plus 1P viewmodels, camera punch, shockwave rings, and pooled wall decals.
 */
export class Engine3D {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene: THREE.Scene;
  readonly camera: THREE.PerspectiveCamera;

  private arenaGroup = new THREE.Group();
  private botGroup = new THREE.Group();
  private fxGroup = new THREE.Group();
  private viewmodelRoot = new THREE.Group();
  private packedViewmodelRoot = new THREE.Group();
  private weaponMeshGroup = new THREE.Group();
  private weaponPartsGroup = new THREE.Group();
  private proceduralMuzzleMarker = new THREE.Object3D();
  private muzzleAnchor = new THREE.Group();
  private muzzleStarSprite: THREE.Sprite;
  private muzzleJetGroup = new THREE.Group();
  private muzzleJetMat: THREE.MeshBasicMaterial;
  private muzzleLight: THREE.PointLight;

  private softGlowTex: THREE.CanvasTexture;
  private muzzleStarTex: THREE.CanvasTexture;
  private muzzleJetTex: THREE.CanvasTexture;
  private contactShadowTex: THREE.CanvasTexture;
  private bulletDecalTex: THREE.CanvasTexture;
  private woodCrateTex: THREE.CanvasTexture;

  private packStore: AssetPackStore | null;
  private loadedViewmodels = new Map<WeaponId, LoadedOpenVaimViewmodel>();
  private loadingViewmodels = new Set<WeaponId>();
  private activePackedWeaponId: WeaponId | null = null;
  private loadedAgents = new Map<string, LoadedOpenVaimAgent>();
  private loadingAgents = new Set<string>();
  private useAssetPack = true;
  private botAgentSkin = 'random';
  private selectedAgent: PlayableAgentId = 'jett';
  private tmpMuzzleWorld = new THREE.Vector3();
  private tmpShotEnd = new THREE.Vector3();
  private tmpShotEye = new THREE.Vector3();
  private tmpShotStart = new THREE.Vector3();
  private tmpShotDelta = new THREE.Vector3();
  private tmpToCam = new THREE.Vector3();
  private tmpAliveIds = new Set<number>();
  private tmpAnimInput = {
    dt: 0,
    velX: 0,
    velZ: 0,
    accelX: 0,
    accelZ: 0,
    crouchRatio: 0,
    yaw: 0,
    hitFlashTimer: 0,
    lastHitZone: undefined as 'head' | 'body' | 'legs' | undefined,
  };

  private botMeshes = new Map<number, BotMeshBundle>();
  private dyingBots: DyingBotEntry[] = [];
  private flashMeshes = new Map<number, THREE.Mesh>();
  private flashOrbMat = new THREE.MeshBasicMaterial({ color: '#fff799' });

  // Fixed zero-allocation FX pools (stay attached to fxGroup permanently; toggled via visible)
  private tracerPool: TracerVisual[] = [];
  private sparkPool: SparkVisual[] = [];
  private impactPool: ImpactFlashVisual[] = [];
  private smokePool: MuzzleSmokeVisual[] = [];
  private decalPool: THREE.Mesh[] = [];
  private decalWriteIdx = 0;
  private decalMat!: THREE.MeshBasicMaterial;
  private tracerCursor = 0;
  private sparkCursor = 0;
  private impactCursor = 0;
  private smokeCursor = 0;

  private currentWeaponVisual: WeaponId | null = null;
  private muzzleFlashTimer = 0;
  private muzzleFlashMax = 0.06;
  private muzzleFlashScale = 1;
  private meleeSwingTimer = 0;
  private adsSmooth = 0;
  private viewKickZ = 0;
  private viewKickPitch = 0;
  private viewKickRoll = 0;
  private camPunchPitch = 0;
  private camPunchRoll = 0;
  private camFovKick = 0;
  private landDipOffset = 0;
  private bobPhase = 0;
  private lastHighlightColor = '#ff1b00';

  // Shared geometries
  private shadowGeo = new THREE.PlaneGeometry(0.86, 0.86);
  private decalGeo = new THREE.CircleGeometry(0.036, 10);
  private ringGeo = new THREE.RingGeometry(0.11, 0.16, 20);
  private orbGeo = new THREE.SphereGeometry(0.36, 20, 16);
  private flashGeo = new THREE.SphereGeometry(0.22, 12, 10);
  private tracerGeo = new THREE.CylinderGeometry(1, 0.35, 1, 6, 1, true);
  private sparkGeo = new THREE.BoxGeometry(0.014, 0.014, 0.085);

  constructor(canvas: HTMLCanvasElement, packStore?: AssetPackStore) {
    this.packStore = packStore ?? null;
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: 'high-performance',
      alpha: false,
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#182334');
    this.scene.fog = new THREE.Fog('#141d2b', 22, 72);

    this.camera = new THREE.PerspectiveCamera(71, 16 / 9, 0.08, 140);
    this.camera.rotation.order = 'YXZ';
    this.scene.add(this.camera);

    // Lighting (mobile-friendly bright hemisphere + directional sun + fill)
    const hemi = new THREE.HemisphereLight('#e2eeff', '#687c96', 1.65);
    this.scene.add(hemi);

    const sun = new THREE.DirectionalLight('#fff6e8', 1.45);
    sun.position.set(14, 24, 16);
    this.scene.add(sun);

    const fill = new THREE.DirectionalLight('#8ec5ff', 0.8);
    fill.position.set(-16, 12, -14);
    this.scene.add(fill);

    this.scene.add(this.arenaGroup);
    this.scene.add(this.botGroup);
    this.scene.add(this.fxGroup);

    // Procedural additive glow & surface detail textures (zero extra download)
    this.softGlowTex = createSoftGlowTexture();
    this.muzzleStarTex = createMuzzleStarTexture();
    this.muzzleJetTex = createMuzzleJetTexture();
    this.contactShadowTex = createContactShadowTexture();
    this.bulletDecalTex = createBulletDecalTexture();
    this.woodCrateTex = createWoodCrateTexture();
    this.shadowGeo.rotateX(-Math.PI / 2);

    // Attach procedural 1P viewmodel root + openVaim packed viewmodel root + camera-space muzzle VFX
    this.viewmodelRoot.position.set(0.22, -0.22, -0.44);
    this.weaponMeshGroup.add(this.weaponPartsGroup);
    this.weaponMeshGroup.add(this.proceduralMuzzleMarker);
    this.viewmodelRoot.add(this.weaponMeshGroup);

    const starMat = new THREE.SpriteMaterial({
      map: this.muzzleStarTex,
      color: '#ffdca8',
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.muzzleStarSprite = new THREE.Sprite(starMat);
    this.muzzleStarSprite.scale.set(0.32, 0.32, 1);
    this.muzzleAnchor.add(this.muzzleStarSprite);

    this.muzzleJetMat = new THREE.MeshBasicMaterial({
      map: this.muzzleJetTex,
      color: '#ffcf80',
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const jetLen = 0.34;
    const jetGeo = new THREE.PlaneGeometry(jetLen, 0.18);
    // Align plane so u=0 is at barrel tip (z=0) and extends forward along -Z
    jetGeo.translate(jetLen * 0.45, 0, 0);
    jetGeo.rotateY(Math.PI / 2);
    for (let i = 0; i < 2; i++) {
      const plane = new THREE.Mesh(jetGeo, this.muzzleJetMat);
      plane.rotation.z = (i * Math.PI) / 2;
      this.muzzleJetGroup.add(plane);
    }
    this.muzzleAnchor.add(this.muzzleJetGroup);

    // Keep muzzleLight permanently visible as a direct child of camera (intensity=0 when idle)
    // so Three.js NEVER recompiles shaders for NUM_POINT_LIGHTS changes when firing starts!
    this.muzzleLight = new THREE.PointLight('#ffb85c', 0, 3.2, 2);
    this.muzzleAnchor.visible = false;

    this.packedViewmodelRoot.visible = false;
    const vmKeyLight = new THREE.PointLight('#fff4e4', 1.3, 2.4, 1.5);
    vmKeyLight.position.set(0.35, 0.45, 0.25);
    this.camera.add(vmKeyLight);
    this.camera.add(this.muzzleLight);
    this.camera.add(this.viewmodelRoot);
    this.camera.add(this.packedViewmodelRoot);
    this.camera.add(this.muzzleAnchor);

    this.initFxPools();
    this.resize(1);
    this.renderer.compile(this.scene, this.camera);
  }

  private initFxPools(): void {
    // 24 volumetric tracers
    for (let i = 0; i < 24; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: '#ffe399',
        transparent: true,
        opacity: 0.95,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(this.tracerGeo, mat);
      mesh.visible = false;
      mesh.frustumCulled = false;
      this.fxGroup.add(mesh);
      this.tracerPool.push({
        mesh,
        mat,
        start: new THREE.Vector3(),
        dir: new THREE.Vector3(0, 0, -1),
        totalDist: 1,
        streakLen: 1,
        thickness: 0.014,
        life: 0,
        maxLife: 0.1,
        active: false,
      });
    }

    // 80 kinetic sparks
    for (let i = 0; i < 80; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: '#ffd87a',
        transparent: true,
        opacity: 0.95,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(this.sparkGeo, mat);
      mesh.visible = false;
      mesh.frustumCulled = false;
      this.fxGroup.add(mesh);
      this.sparkPool.push({
        mesh,
        mat,
        vel: new THREE.Vector3(),
        life: 0,
        maxLife: 0.18,
        active: false,
      });
    }

    // 18 impact flashes + expanding shockwave rings
    for (let i = 0; i < 18; i++) {
      const mat = new THREE.SpriteMaterial({
        map: this.softGlowTex,
        color: '#ffea9c',
        transparent: true,
        opacity: 0.9,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const sprite = new THREE.Sprite(mat);
      sprite.visible = false;
      sprite.frustumCulled = false;
      this.fxGroup.add(sprite);

      const ringMat = new THREE.MeshBasicMaterial({
        color: '#ffe299',
        transparent: true,
        opacity: 0.85,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const ring = new THREE.Mesh(this.ringGeo, ringMat);
      ring.visible = false;
      ring.frustumCulled = false;
      this.fxGroup.add(ring);

      this.impactPool.push({
        sprite,
        mat,
        ring,
        ringMat,
        hasRing: false,
        life: 0,
        maxLife: 0.18,
        headshot: false,
        active: false,
      });
    }

    // 24 barrel smoke / wall dust puffs
    for (let i = 0; i < 24; i++) {
      const mat = new THREE.SpriteMaterial({
        map: this.softGlowTex,
        color: '#94a3b8',
        transparent: true,
        opacity: 0.22,
        depthWrite: false,
      });
      const sprite = new THREE.Sprite(mat);
      sprite.visible = false;
      sprite.frustumCulled = false;
      this.fxGroup.add(sprite);
      this.smokePool.push({
        sprite,
        mat,
        vel: new THREE.Vector3(),
        life: 0,
        maxLife: 0.26,
        startScale: 0.085,
        active: false,
      });
    }

    // 64 wall bullet decals sharing ONE single material (ring buffer)
    this.decalMat = new THREE.MeshBasicMaterial({
      map: this.bulletDecalTex,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    });
    for (let i = 0; i < 64; i++) {
      const decal = new THREE.Mesh(this.decalGeo, this.decalMat);
      decal.visible = false;
      this.fxGroup.add(decal);
      this.decalPool.push(decal);
    }
  }

  invalidateAssetPackCache(): void {
    for (const vm of this.loadedViewmodels.values()) vm.dispose();
    this.loadedViewmodels.clear();
    this.loadingViewmodels.clear();
    this.clearGroup(this.packedViewmodelRoot);
    this.activePackedWeaponId = null;

    for (const ag of this.loadedAgents.values()) ag.dispose();
    this.loadedAgents.clear();
    this.loadingAgents.clear();
    this.rebuildBotVisuals();
    this.preloadInstalledAgents();
  }

  private rebuildBotVisuals(): void {
    for (const bundle of this.botMeshes.values()) {
      this.botGroup.remove(bundle.group);
      this.botGroup.remove(bundle.xrayGroup);
    }
    this.botMeshes.clear();
  }

  private preloadInstalledAgents(): void {
    if (!this.packStore || !this.useAssetPack) return;
    const ids = this.packStore.getInstalledAgentIds();
    for (const id of ids) {
      if (this.loadedAgents.has(id) || this.loadingAgents.has(id)) continue;
      const spec = OPENVAIM_AGENTS[id];
      if (!spec) continue;
      this.loadingAgents.add(id);
      void loadOpenVaimAgent(spec, this.packStore)
        .then((loaded) => {
          this.loadingAgents.delete(id);
          if (loaded) {
            this.loadedAgents.set(id, loaded);
            this.rebuildBotVisuals();
          }
        })
        .catch(() => {
          this.loadingAgents.delete(id);
        });
    }
  }

  private ensurePackedWeaponLoaded(weaponId: WeaponId): LoadedOpenVaimViewmodel | null {
    if (!this.packStore || !this.useAssetPack) return null;
    const existing = this.loadedViewmodels.get(weaponId);
    if (existing) return existing;
    if (!this.packStore.hasWeapon(weaponId) || this.loadingViewmodels.has(weaponId)) return null;

    const spec = OPENVAIM_WEAPONS[weaponId];
    const targetAgent = this.selectedAgent;
    this.loadingViewmodels.add(weaponId);
    void loadOpenVaimViewmodel(spec, this.packStore, targetAgent)
      .then((loaded) => {
        this.loadingViewmodels.delete(weaponId);
        if (loaded) {
          if (targetAgent !== this.selectedAgent) {
            loaded.dispose();
            return;
          }
          this.loadedViewmodels.set(weaponId, loaded);
        }
      })
      .catch(() => {
        this.loadingViewmodels.delete(weaponId);
      });
    return null;
  }

  resize(resolutionScale = 0.95, quality: 'low' | 'medium' | 'high' | 'ultra' = this.qualityTier): void {
    const vv = typeof window !== 'undefined' ? window.visualViewport : null;
    const w = Math.max(1, Math.round(vv?.width ?? window.innerWidth));
    const h = Math.max(1, Math.round(vv?.height ?? window.innerHeight));
    const maxDpr =
      quality === 'low'
        ? 1.25
        : quality === 'medium'
          ? 1.65
          : quality === 'high'
            ? 2.0
            : 2.75;
    const rawDpr = Math.min(maxDpr, window.devicePixelRatio || 1);
    const effDpr = Math.max(0.5, rawDpr * Math.max(0.5, Math.min(1, resolutionScale)));
    this.renderer.setPixelRatio(effDpr);
    this.renderer.setSize(w, h, true);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  getRenderResolutionInfo(): { widthPx: number; heightPx: number; pixelRatio: number } {
    const vv = typeof window !== 'undefined' ? window.visualViewport : null;
    const pr = this.renderer.getPixelRatio();
    const w = Math.round(Math.max(1, vv?.width ?? window.innerWidth) * pr);
    const h = Math.round(Math.max(1, vv?.height ?? window.innerHeight) * pr);
    return { widthPx: w, heightPx: h, pixelRatio: Number(pr.toFixed(2)) };
  }

  getWebGLContext(): WebGLRenderingContext | WebGL2RenderingContext {
    return this.renderer.getContext();
  }

  private qualityTier: 'low' | 'medium' | 'high' | 'ultra' = 'high';
  private maxDecalCount = 40;
  private contactShadowsEnabled = true;
  private smokeAndDustEnabled = true;
  private muzzleLightEnabled = true;
  private sparkCountMult = 1.0;

  private getTargetAnisotropy(): number {
    const hwMax = Math.max(1, this.renderer.capabilities.getMaxAnisotropy());
    if (this.qualityTier === 'low') return 1;
    if (this.qualityTier === 'medium') return Math.min(2, hwMax);
    if (this.qualityTier === 'high') return Math.min(4, hwMax);
    return Math.min(8, hwMax);
  }

  applySettings(settings: AppSettings): void {
    const prevQuality = this.qualityTier;
    this.qualityTier = settings.audioVideo.quality;
    this.maxDecalCount =
      this.qualityTier === 'low'
        ? 8
        : this.qualityTier === 'medium'
          ? 20
          : this.qualityTier === 'high'
            ? 40
            : 64;
    this.contactShadowsEnabled = this.qualityTier !== 'low';
    this.smokeAndDustEnabled = this.qualityTier !== 'low';
    this.muzzleLightEnabled = this.qualityTier !== 'low';
    this.sparkCountMult =
      this.qualityTier === 'low'
        ? 0.4
        : this.qualityTier === 'medium'
          ? 0.7
          : this.qualityTier === 'high'
            ? 1.0
            : 1.35;

    this.resize(settings.audioVideo.resolutionScale, this.qualityTier);
    this.lastHighlightColor = settings.basic.enemyHighlightColor;

    // Hide pooled decals beyond active quality cap (zero dispose / reallocation)
    for (let i = 0; i < this.decalPool.length; i++) {
      if (i >= this.maxDecalCount) this.decalPool[i].visible = false;
    }
    if (this.decalWriteIdx >= this.maxDecalCount) this.decalWriteIdx = 0;

    // Apply anisotropy to shared crate texture & toggle live contact shadows
    if (prevQuality !== this.qualityTier) {
      this.woodCrateTex.anisotropy = this.getTargetAnisotropy();
      this.woodCrateTex.needsUpdate = true;
    }

    const agentChanged = this.selectedAgent !== settings.basic.selectedAgent;
    if (agentChanged) {
      this.selectedAgent = settings.basic.selectedAgent;
      for (const vm of this.loadedViewmodels.values()) vm.dispose();
      this.loadedViewmodels.clear();
      this.loadingViewmodels.clear();
      this.clearGroup(this.packedViewmodelRoot);
      this.activePackedWeaponId = null;
      this.currentWeaponVisual = null;
    }

    const packChanged =
      this.useAssetPack !== settings.basic.useAssetPack ||
      this.botAgentSkin !== settings.basic.botAgentSkin;
    this.useAssetPack = settings.basic.useAssetPack;
    this.botAgentSkin = settings.basic.botAgentSkin;
    if (this.useAssetPack) {
      this.preloadInstalledAgents();
    }
    if (packChanged) {
      this.rebuildBotVisuals();
    }

    // Update existing bot outlines & contact shadow visibility live
    for (const bundle of this.botMeshes.values()) {
      if (bundle.shadowDisc) {
        bundle.shadowDisc.visible = this.contactShadowsEnabled;
      }
      if (bundle.shape === 'humanoid') {
        bundle.outlineMat.color.set(this.lastHighlightColor);
        bundle.xrayMat.color.set(this.lastHighlightColor);
      }
    }
  }

  buildArena(doc: ScenarioDoc): void {
    // Clear old arena & bots
    this.clearGroup(this.arenaGroup);
    this.clearBotsAndFx();

    const theme = doc.meta.mapTheme ?? 'kingdom';
    const sky = doc.environment.skyColor ?? '#182230';
    const fog = doc.environment.fogColor ?? '#121a25';
    this.scene.background = new THREE.Color(sky);
    this.scene.fog = new THREE.Fog(fog, 22, 76);

    const [w, d] = doc.environment.arenaSize ?? [30, 34];

    // Textured architectural tile floor with quality-scaled anisotropic filtering
    const aniso = this.getTargetAnisotropy();
    const floorTex = createFloorTileTexture(theme);
    floorTex.anisotropy = aniso;
    floorTex.repeat.set(Math.max(4, Math.round(w / 3.2)), Math.max(4, Math.round(d / 3.2)));
    const floorMat = new THREE.MeshStandardMaterial({
      map: floorTex,
      roughness: theme === 'kingdom' ? 0.72 : 0.85,
      metalness: theme === 'kingdom' ? 0.14 : 0.06,
    });
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(w, d), floorMat);
    floor.rotation.x = -Math.PI / 2;
    this.arenaGroup.add(floor);

    // Subtle distance lane stripes (range aesthetic for non-Ascent ranges)
    if (theme !== 'ascent') {
      const laneMat = new THREE.MeshBasicMaterial({
        color: '#94a3b8',
        transparent: true,
        opacity: 0.16,
      });
      for (const zMark of [-8, -3, 2, 7]) {
        if (Math.abs(zMark) < d * 0.45) {
          const stripe = new THREE.Mesh(new THREE.PlaneGeometry(w - 2, 0.08), laneMat);
          stripe.rotation.x = -Math.PI / 2;
          stripe.position.set(0, 0.012, zMark);
          this.arenaGroup.add(stripe);
        }
      }
    }

    // Tactical planted Spike beacon visual when in Retake / Defend Spike modes
    if (doc.rules.spikeMode) {
      const [spX, spY, spZ] = doc.rules.spikePosition ?? [0, 0, -4.5];
      const spikeGroup = new THREE.Group();
      spikeGroup.position.set(spX, spY, spZ);
      const baseMesh = new THREE.Mesh(
        new THREE.CylinderGeometry(0.18, 0.24, 0.52, 8),
        new THREE.MeshStandardMaterial({ color: '#1e293b', metalness: 0.7, roughness: 0.3 }),
      );
      baseMesh.position.y = 0.26;
      spikeGroup.add(baseMesh);
      const coreMesh = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.14, 0),
        new THREE.MeshStandardMaterial({
          color: '#ff4655',
          emissive: '#ff4655',
          emissiveIntensity: 1.4,
          roughness: 0.2,
        }),
      );
      coreMesh.position.y = 0.64;
      spikeGroup.add(coreMesh);
      const ringMesh = new THREE.Mesh(
        new THREE.RingGeometry(0.42, 0.52, 24),
        new THREE.MeshBasicMaterial({
          color: '#ff4655',
          side: THREE.DoubleSide,
          transparent: true,
          opacity: 0.65,
        }),
      );
      ringMesh.rotation.x = -Math.PI / 2;
      ringMesh.position.y = 0.02;
      spikeGroup.add(ringMesh);
      this.arenaGroup.add(spikeGroup);
    }

    // Perimeter walls with textured concrete/architectural paneling
    const wallH = 5.4;
    const wallHex = theme === 'ascent' ? '#d1ad86' : theme === 'boxyard' ? '#3d4a5c' : '#3a4759';
    const accentHex = theme === 'ascent' ? '#f3e5cc' : '#ff4655';
    const wallTex = createWallPanelTexture(wallHex, accentHex);
    wallTex.anisotropy = aniso;
    wallTex.repeat.set(Math.max(3, Math.round(w / 5)), 1);
    const wallMat = new THREE.MeshStandardMaterial({
      map: wallTex,
      roughness: 0.84,
      metalness: theme === 'kingdom' ? 0.16 : 0.06,
    });
    const trimMat = new THREE.MeshBasicMaterial({
      color: theme === 'ascent' ? '#f0dfc2' : '#e04856',
      transparent: true,
      opacity: 0.78,
    });

    const perimeter: [number, number, number, number, number, number][] = [
      [0, wallH * 0.5, -d * 0.5, w, wallH, 0.6],
      [0, wallH * 0.5, d * 0.5, w, wallH, 0.6],
      [-w * 0.5, wallH * 0.5, 0, 0.6, wallH, d],
      [w * 0.5, wallH * 0.5, 0, 0.6, wallH, d],
    ];
    for (const [x, y, z, sx, sy, sz] of perimeter) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), wallMat);
      m.position.set(x, y, z);
      this.arenaGroup.add(m);
    }

    // VALORANT head-height reference line (1.66m) around the back wall (non-Ascent ranges)
    if (theme !== 'ascent') {
      const headLine = new THREE.Mesh(new THREE.BoxGeometry(w - 0.8, 0.04, 0.06), trimMat);
      headLine.position.set(0, 1.66, -d * 0.5 + 0.34);
      this.arenaGroup.add(headLine);
    }

    // Venetian Ascent architectural polish: terracotta roof ledges, A-Site paint markings & Garden tree
    if (theme === 'ascent') {
      const roofMat = new THREE.MeshStandardMaterial({ color: '#b35c3e', roughness: 0.86, metalness: 0.04 });
      const corniceMat = new THREE.MeshStandardMaterial({ color: '#efe0c4', roughness: 0.8, metalness: 0.04 });
      const roofCaps: [number, number, number, number, number, number][] = [
        [0, wallH + 0.16, -d * 0.5, w + 0.4, 0.34, 1.05],
        [0, wallH + 0.16, d * 0.5, w + 0.4, 0.34, 1.05],
        [-w * 0.5, wallH + 0.16, 0, 1.05, 0.34, d + 0.4],
        [w * 0.5, wallH + 0.16, 0, 1.05, 0.34, d + 0.4],
      ];
      for (const [x, y, z, sx, sy, sz] of roofCaps) {
        const cap = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), roofMat);
        cap.position.set(x, y, z);
        this.arenaGroup.add(cap);
      }
      // Subtle Venetian cream horizontal molding band along perimeter walls
      const moldingCaps: [number, number, number, number, number, number][] = [
        [0, 3.15, -d * 0.5 + 0.33, w - 0.6, 0.14, 0.1],
        [0, 3.15, d * 0.5 - 0.33, w - 0.6, 0.14, 0.1],
        [-w * 0.5 + 0.33, 3.15, 0, 0.1, 0.14, d - 0.6],
        [w * 0.5 - 0.33, 3.15, 0, 0.1, 0.14, d - 0.6],
      ];
      for (const [x, y, z, sx, sy, sz] of moldingCaps) {
        const band = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), corniceMat);
        band.position.set(x, y, z);
        this.arenaGroup.add(band);
      }

      // Full Ascent A-Site specific landmarks (Plant boundary, 'A' floor stencil, Garden olive tree)
      if (w >= 34 && d >= 38) {
        const plantLineMat = new THREE.MeshBasicMaterial({
          color: '#e5ded0',
          transparent: true,
          opacity: 0.52,
        });
        const plantRedMat = new THREE.MeshBasicMaterial({
          color: '#ff4655',
          transparent: true,
          opacity: 0.55,
        });
        // A-Site plant zone border: X: -7.5 .. +6.5, Z: -7.8 .. +4.6
        const borders: [number, number, number, number, boolean][] = [
          [-0.5, -7.8, 14.0, 0.1, false],
          [-0.5, 4.6, 14.0, 0.1, false],
          [-7.5, -1.6, 0.1, 12.4, false],
          [6.5, -1.6, 0.1, 12.4, false],
          [-0.5, -7.65, 13.7, 0.06, true],
          [-0.5, 4.45, 13.7, 0.06, true],
        ];
        for (const [bx, bz, bw, bd, isRed] of borders) {
          const line = new THREE.Mesh(new THREE.PlaneGeometry(bw, bd), isRed ? plantRedMat : plantLineMat);
          line.rotation.x = -Math.PI / 2;
          line.position.set(bx, 0.015, bz);
          this.arenaGroup.add(line);
        }

        // Crisp painted 'A' Site floor stencil between Generator and Dice
        const aCanvas = document.createElement('canvas');
        aCanvas.width = 128;
        aCanvas.height = 128;
        const actx = aCanvas.getContext('2d')!;
        actx.clearRect(0, 0, 128, 128);
        actx.strokeStyle = 'rgba(255, 70, 85, 0.65)';
        actx.lineWidth = 6;
        actx.strokeRect(10, 10, 108, 108);
        actx.fillStyle = 'rgba(246, 240, 228, 0.78)';
        actx.font = 'bold 84px sans-serif';
        actx.textAlign = 'center';
        actx.textBaseline = 'middle';
        actx.fillText('A', 64, 68);
        const aTex = new THREE.CanvasTexture(aCanvas);
        aTex.colorSpace = THREE.SRGBColorSpace;
        const aDecal = new THREE.Mesh(
          new THREE.PlaneGeometry(2.3, 2.3),
          new THREE.MeshBasicMaterial({ map: aTex, transparent: true, depthWrite: false }),
        );
        aDecal.rotation.x = -Math.PI / 2;
        aDecal.position.set(-1.1, 0.018, -2.0);
        this.arenaGroup.add(aDecal);

        // Iconic Venetian Tree & Stone Planter inside A-Tree / Garden (visible through Tree Doorway)
        const treeGroup = new THREE.Group();
        treeGroup.position.set(14.8, 0, 0.6);
        const planter = new THREE.Mesh(
          new THREE.CylinderGeometry(1.15, 1.25, 0.55, 8),
          corniceMat,
        );
        planter.position.y = 0.275;
        const soil = new THREE.Mesh(
          new THREE.CylinderGeometry(0.96, 0.96, 0.08, 8),
          new THREE.MeshStandardMaterial({ color: '#4d3b2b', roughness: 0.95 }),
        );
        soil.position.y = 0.54;
        const trunk = new THREE.Mesh(
          new THREE.CylinderGeometry(0.18, 0.28, 2.6, 7),
          new THREE.MeshStandardMaterial({ color: '#5c412d', roughness: 0.92 }),
        );
        trunk.position.y = 1.8;
        const foliageMat = new THREE.MeshStandardMaterial({ color: '#486e41', roughness: 0.88 });
        const foliageLightMat = new THREE.MeshStandardMaterial({ color: '#5b824e', roughness: 0.85 });
        const crown1 = new THREE.Mesh(new THREE.DodecahedronGeometry(1.45, 0), foliageMat);
        crown1.position.set(0, 3.6, 0);
        const crown2 = new THREE.Mesh(new THREE.DodecahedronGeometry(1.1, 0), foliageLightMat);
        crown2.position.set(-0.7, 3.2, 0.5);
        const crown3 = new THREE.Mesh(new THREE.DodecahedronGeometry(1.05, 0), foliageLightMat);
        crown3.position.set(0.65, 3.3, -0.45);
        treeGroup.add(planter, soil, trunk, crown1, crown2, crown3);
        this.arenaGroup.add(treeGroup);
      }
    }

    // Kingdom architectural overhead rafters + softer skylight fixtures
    if (theme === 'kingdom') {
      const beamMat = new THREE.MeshStandardMaterial({ color: '#242e3b', roughness: 0.6, metalness: 0.42 });
      const glowMat = new THREE.MeshBasicMaterial({
        color: '#dbeafe',
        transparent: true,
        opacity: 0.68,
      });
      for (let bz = -d * 0.36; bz <= d * 0.3; bz += 7) {
        const rafter = new THREE.Mesh(new THREE.BoxGeometry(w - 0.6, 0.28, 0.42), beamMat);
        rafter.position.set(0, wallH - 0.2, bz);
        this.arenaGroup.add(rafter);
        for (const lx of [-5.5, 0, 5.5]) {
          const panel = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.06, 0.32), glowMat);
          panel.position.set(lx, wallH - 0.36, bz);
          this.arenaGroup.add(panel);
        }
      }
      // Subtle wall pilasters for spatial depth parallax when strafing
      for (let pz = -d * 0.35; pz <= d * 0.35; pz += 6) {
        for (const side of [-1, 1]) {
          const pilaster = new THREE.Mesh(new THREE.BoxGeometry(0.45, wallH, 0.55), beamMat);
          pilaster.position.set(side * (w * 0.5 - 0.48), wallH * 0.5, pz);
          this.arenaGroup.add(pilaster);
        }
      }
    }

    // Neutral light multiplicative detail texture so b.color never double-darkens to black!
    const detailTex = createWallPanelTexture('#e2e7ee', '#ffffff');
    detailTex.anisotropy = aniso;
    const liftTarget = new THREE.Color('#6f8096');
    const radianiteTrimMat = new THREE.MeshBasicMaterial({ color: '#2ee6c5', transparent: true, opacity: 0.72 });
    const genWarnMat = new THREE.MeshBasicMaterial({ color: '#eab308', transparent: true, opacity: 0.82 });
    for (const b of doc.blocks) {
      const [px, py, pz] = b.position;
      const [sx, sy, sz] = b.size;
      const blockColor =
        theme === 'kingdom' || theme === 'tracking'
          ? new THREE.Color(b.color ?? '#475569').lerp(liftTarget, 0.32)
          : new THREE.Color(b.color ?? '#475569');
      const mat =
        b.material === 'wood'
          ? new THREE.MeshStandardMaterial({
              map: this.woodCrateTex,
              color: b.color ?? '#c8a378',
              roughness: 0.88,
              metalness: 0.04,
            })
          : new THREE.MeshStandardMaterial({
              map: detailTex,
              color: blockColor,
              roughness: b.material === 'metal' ? 0.46 : 0.78,
              metalness: b.material === 'metal' ? 0.34 : 0.08,
            });
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), mat);
      mesh.position.set(px, py, pz);
      this.arenaGroup.add(mesh);

      // Subtle tactical top bevel accent on Kingdom cover blocks
      if (theme === 'kingdom' && sy >= 1.2 && sy <= 2.4) {
        const accent = new THREE.Mesh(
          new THREE.BoxGeometry(sx + 0.04, 0.05, sz + 0.04),
          trimMat,
        );
        accent.position.set(px, py + sy * 0.5 - 0.06, pz);
        this.arenaGroup.add(accent);
      } else if (theme === 'ascent' && b.material === 'metal') {
        const hexLower = (b.color ?? '').toLowerCase();
        if (hexLower === '#1d6f63' || hexLower === '#278274') {
          // Radianite crate glowing cyan framing bands (Dice, Switch, Rafters box)
          const band = new THREE.Mesh(
            new THREE.BoxGeometry(sx + 0.04, 0.07, sz + 0.04),
            radianiteTrimMat,
          );
          band.position.set(px, py + sy * 0.5 - 0.14, pz);
          this.arenaGroup.add(band);
        } else if (hexLower === '#647488' || hexLower === '#3b4654') {
          // Generator industrial warning band
          const warn = new THREE.Mesh(
            new THREE.BoxGeometry(sx + 0.04, 0.08, sz + 0.04),
            genWarnMat,
          );
          warn.position.set(px, py - sy * 0.5 + 0.32, pz);
          this.arenaGroup.add(warn);
        }
      }
    }
  }

  private buildWeaponViewmodel(weaponId: WeaponId): void {
    this.clearGroup(this.weaponPartsGroup);
    const spec = WEAPON_SPECS[weaponId];

    const gunMat = new THREE.MeshStandardMaterial({
      color: spec.color,
      roughness: 0.4,
      metalness: 0.58,
    });
    const darkMetalMat = new THREE.MeshStandardMaterial({
      color: '#19212c',
      roughness: 0.35,
      metalness: 0.72,
    });
    const accentMat = new THREE.MeshStandardMaterial({
      color: '#ff4655',
      roughness: 0.35,
      metalness: 0.3,
    });
    const agentArms = OPENVAIM_PLAYER_ARMS[this.selectedAgent];
    const gloveMat = new THREE.MeshStandardMaterial({
      color: agentArms?.gloveColor ?? '#1f2b36',
      roughness: 0.78,
    });
    const cuffMat = new THREE.MeshStandardMaterial({
      color: agentArms?.cuffColor ?? '#18e2b5',
      roughness: 0.4,
    });

    if (weaponId === 'melee') {
      const handle = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.032, 0.11), gloveMat);
      handle.position.set(0, 0, -0.04);
      const blade = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.042, 0.28), gunMat);
      blade.position.set(0, 0.018, -0.2);
      const edge = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.01, 0.26), accentMat);
      edge.position.set(0, 0.038, -0.2);
      this.weaponPartsGroup.add(handle, blade, edge);
      this.proceduralMuzzleMarker.position.set(0, 0.02, -0.35);
    } else {
      const isPistol = spec.slot === 'secondary';
      const isSniper = weaponId === 'operator' || weaponId === 'marshal';
      const isSuppressed = weaponId === 'phantom' || weaponId === 'spectre' || weaponId === 'ghost';
      const bodyLen = isPistol ? 0.24 : isSniper ? 0.68 : weaponId === 'spectre' ? 0.38 : 0.48;
      const bodyH = isPistol ? 0.072 : 0.088;
      const bodyW = isPistol ? 0.04 : 0.056;

      // Receiver
      const receiver = new THREE.Mesh(new THREE.BoxGeometry(bodyW, bodyH, bodyLen), gunMat);
      receiver.position.set(0, 0, -bodyLen * 0.35);
      this.weaponPartsGroup.add(receiver);

      // Barrel + muzzle tip / suppressor
      const barrelLen = isSniper ? 0.42 : isPistol ? 0.1 : 0.22;
      const barrelStartZ = -bodyLen * 0.85;
      const barrelCenterZ = barrelStartZ - barrelLen * 0.35;
      const barrel = new THREE.Mesh(
        new THREE.CylinderGeometry(0.011, 0.013, barrelLen, 10),
        darkMetalMat,
      );
      barrel.rotation.x = Math.PI / 2;
      barrel.position.set(0, 0.012, barrelCenterZ);
      this.weaponPartsGroup.add(barrel);

      let muzzleTipZ = barrelStartZ - barrelLen * 0.85;
      if (isSuppressed) {
        const suppLen = isPistol ? 0.14 : 0.18;
        const suppressor = new THREE.Mesh(
          new THREE.CylinderGeometry(0.019, 0.019, suppLen, 12),
          darkMetalMat,
        );
        suppressor.rotation.x = Math.PI / 2;
        suppressor.position.set(0, 0.012, muzzleTipZ - suppLen * 0.35);
        this.weaponPartsGroup.add(suppressor);
        muzzleTipZ -= suppLen * 0.85;
      } else {
        const brake = new THREE.Mesh(
          new THREE.CylinderGeometry(0.016, 0.015, 0.045, 10),
          darkMetalMat,
        );
        brake.rotation.x = Math.PI / 2;
        brake.position.set(0, 0.012, muzzleTipZ);
        this.weaponPartsGroup.add(brake);
        muzzleTipZ -= 0.028;
      }

      // Magazine
      if (!isPistol) {
        const mag = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.12, 0.065), darkMetalMat);
        mag.position.set(0, -0.08, -0.15);
        mag.rotation.x = 0.2;
        this.weaponPartsGroup.add(mag);
      }

      // Sight / Scope
      if (isSniper) {
        const scope = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.022, 0.24, 12), darkMetalMat);
        scope.rotation.x = Math.PI / 2;
        scope.position.set(0, 0.075, -0.16);
        this.weaponPartsGroup.add(scope);
      } else {
        const sight = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.022, 0.065), accentMat);
        sight.position.set(0, 0.054, -0.08);
        this.weaponPartsGroup.add(sight);
      }

      // Forearm / tactical glove hint
      const hand = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.075, 0.16), gloveMat);
      hand.position.set(-0.04, -0.06, -0.18);
      const cuff = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.08, 0.022), cuffMat);
      cuff.position.set(-0.04, -0.06, -0.1);
      this.weaponPartsGroup.add(hand, cuff);

      // Anchor VFX right at the actual front opening of the barrel/suppressor
      this.proceduralMuzzleMarker.position.set(0, 0.012, muzzleTipZ - 0.015);
    }

    this.currentWeaponVisual = weaponId;
  }

  private pickLoadedAgentForBot(botId: number): LoadedOpenVaimAgent | null {
    if (!this.useAssetPack || this.loadedAgents.size === 0) return null;
    if (this.botAgentSkin !== 'random') {
      const exact = this.loadedAgents.get(this.botAgentSkin);
      if (exact) return exact;
    }
    const keys = Array.from(this.loadedAgents.keys());
    return this.loadedAgents.get(keys[Math.abs(botId) % keys.length]) ?? null;
  }

  triggerLandingDip(): void {
    this.landDipOffset = -0.058;
  }

  private disposeBotBundle(bundle: BotMeshBundle): void {
    this.botGroup.remove(bundle.group);
    this.botGroup.remove(bundle.xrayGroup);
    bundle.skinnedRig?.dispose();
    bundle.headMat.dispose();
    if (bundle.bodyMat !== bundle.headMat) bundle.bodyMat.dispose();
    bundle.outlineMat.dispose();
    bundle.xrayMat.dispose();
  }

  notifyBotKilled(botId: number): void {
    const bundle = this.botMeshes.get(botId);
    if (!bundle) return;
    this.botMeshes.delete(botId);
    this.botGroup.remove(bundle.xrayGroup);
    if (bundle.shape === 'sphere') {
      this.disposeBotBundle(bundle);
      return;
    }
    if (bundle.haloMesh) bundle.haloMesh.visible = false;
    bundle.headMat.emissive.set('#ff4655');
    bundle.headMat.emissiveIntensity = 0.65;
    this.dyingBots.push({ bundle, age: 0, duration: 0.48 });
  }

  private makeContactShadow(): THREE.Mesh {
    const mat = new THREE.MeshBasicMaterial({
      map: this.contactShadowTex,
      transparent: true,
      depthWrite: false,
      opacity: 0.85,
    });
    const m = new THREE.Mesh(this.shadowGeo, mat);
    m.position.set(0, 0.016, 0);
    return m;
  }

  private createBotVisual(bot: ActiveBot): BotMeshBundle {
    const group = new THREE.Group();
    const xrayGroup = new THREE.Group();
    const animState: BotAnimState = {
      age: 0,
      seed: ((bot.id * 1.6180339) % 1) * Math.PI * 2,
      stridePhase: ((bot.id * 0.71) % 1) * Math.PI * 2,
      moveBlend: 0,
      flinchTimer: 0,
      flinchZone: 'body',
    };

    const outlineMat = new THREE.MeshBasicMaterial({
      color: this.lastHighlightColor,
      side: THREE.BackSide,
    });
    const xrayMat = new THREE.MeshBasicMaterial({
      color: this.lastHighlightColor,
      transparent: true,
      opacity: 0.34,
      depthTest: false,
      depthWrite: false,
    });

    if (bot.shape === 'sphere') {
      const palette: Record<string, [string, string]> = {
        center: ['#18e2b5', '#0d9488'],
        outer: ['#facc15', '#f59e0b'],
        air: ['#fb923c', '#ea580c'],
        gyro: ['#22d3ee', '#0284c7'],
        rhythm: ['#c084fc', '#9333ea'],
        default: ['#facc15', '#f59e0b'],
      };
      const [baseHex, emHex] = palette[bot.orbRole ?? 'default'] ?? palette.default;
      const headMat = new THREE.MeshStandardMaterial({
        color: baseHex,
        emissive: emHex,
        emissiveIntensity: 0.55,
        roughness: 0.25,
        metalness: 0.1,
      });
      const sphere = new THREE.Mesh(this.orbGeo, headMat);
      const scale = Math.max(0.35, (bot.radius * (bot.headScale ?? 1)) / 0.36);
      sphere.scale.setScalar(scale);
      group.add(sphere);
      return {
        group,
        xrayGroup,
        haloMesh: null,
        shadowDisc: null,
        headMat,
        bodyMat: headMat,
        outlineMat,
        xrayMat,
        skinnedRig: null,
        procRig: null,
        animState,
        shape: 'sphere',
        agentKey: 'sphere',
      };
    }

    const shadowDisc = this.makeContactShadow();
    shadowDisc.visible = this.contactShadowsEnabled;
    group.add(shadowDisc);

    // Use real animated 22-bone skinned 3D openVaim Agent if downloaded & enabled
    const packedAgent = this.pickLoadedAgentForBot(bot.id);
    if (packedAgent) {
      const agentMat = new THREE.MeshStandardMaterial({
        map: packedAgent.albedoTex,
        aoMap: packedAgent.ormTex ?? undefined,
        roughnessMap: packedAgent.ormTex ?? undefined,
        metalnessMap: packedAgent.ormTex ?? undefined,
        roughness: 0.76,
        metalness: 0.14,
        emissive: new THREE.Color('#000000'),
        emissiveIntensity: 0,
      });

      if (packedAgent.rig) {
        const skinnedRig = createSkinnedAgentRigInstance(packedAgent.rig);
        group.add(skinnedRig.rootBone);

        const bodyMesh = new THREE.SkinnedMesh(packedAgent.geometry, agentMat);
        bodyMesh.frustumCulled = false;
        group.add(bodyMesh);
        bodyMesh.bind(skinnedRig.skeleton, new THREE.Matrix4());

        const haloMesh = new THREE.SkinnedMesh(packedAgent.geometry, outlineMat);
        haloMesh.frustumCulled = false;
        haloMesh.scale.set(1.028, 1.012, 1.028);
        group.add(haloMesh);
        haloMesh.bind(skinnedRig.skeleton, new THREE.Matrix4());

        const xrayMesh = new THREE.SkinnedMesh(packedAgent.geometry, xrayMat);
        xrayMesh.frustumCulled = false;
        xrayGroup.add(xrayMesh);
        xrayMesh.bind(skinnedRig.skeleton, new THREE.Matrix4());
        xrayGroup.renderOrder = 1;
        group.renderOrder = 2;

        // Apply initial combat stance immediately so frame 0 is never A-pose
        animateSkinnedAgent(skinnedRig, animState, {
          dt: 0,
          velX: bot.velX,
          velZ: bot.velZ,
          yaw: bot.yaw,
          hitFlashTimer: 0,
        });

        return {
          group,
          xrayGroup,
          haloMesh,
          shadowDisc,
          headMat: agentMat,
          bodyMat: agentMat,
          outlineMat,
          xrayMat,
          skinnedRig,
          procRig: null,
          animState,
          shape: 'humanoid',
          agentKey: packedAgent.id,
        };
      }

      // Fallback static mesh if a custom agent binary lacks inverse-bind table
      const bodyMesh = new THREE.Mesh(packedAgent.geometry, agentMat);
      const haloMesh = new THREE.Mesh(packedAgent.geometry, outlineMat);
      haloMesh.scale.set(1.03, 1.012, 1.03);
      group.add(bodyMesh, haloMesh);
      const xrayMesh = new THREE.Mesh(packedAgent.geometry, xrayMat);
      xrayGroup.add(xrayMesh);
      xrayGroup.renderOrder = 1;
      group.renderOrder = 2;

      return {
        group,
        xrayGroup,
        haloMesh,
        shadowDisc,
        headMat: agentMat,
        bodyMat: agentMat,
        outlineMat,
        xrayMat,
        skinnedRig: null,
        procRig: null,
        animState,
        shape: 'humanoid',
        agentKey: packedAgent.id,
      };
    }

    // Articulated humanoid procedural bot (zero downloaded assets needed)
    const headMat = new THREE.MeshStandardMaterial({
      color: '#dce6f2',
      emissive: '#1e3a5f',
      emissiveIntensity: 0.25,
      roughness: 0.35,
      metalness: 0.4,
    });
    const bodyMat = new THREE.MeshStandardMaterial({
      color: '#2b394a',
      roughness: 0.55,
      metalness: 0.3,
    });
    const procRig = createArticulatedProceduralBot(headMat, bodyMat, outlineMat, xrayMat);
    group.add(procRig.root);
    xrayGroup.add(procRig.xrayPelvis);
    xrayGroup.renderOrder = 1;
    group.renderOrder = 2;

    animateProceduralBot(procRig, animState, {
      dt: 0,
      velX: bot.velX,
      velZ: bot.velZ,
      yaw: bot.yaw,
      hitFlashTimer: 0,
    });

    return {
      group,
      xrayGroup,
      haloMesh: null,
      shadowDisc,
      headMat,
      bodyMat,
      outlineMat,
      xrayMat,
      skinnedRig: null,
      procRig,
      animState,
      shape: 'humanoid',
      agentKey: 'procedural',
    };
  }

  private syncCameraAndViewmodel(round: DrillRoundEngine, settings: AppSettings, dt: number): boolean {
    if (dt > 0) {
      this.camPunchPitch *= Math.max(0, 1 - dt * 26);
      this.camPunchRoll *= Math.max(0, 1 - dt * 24);
      this.camFovKick *= Math.max(0, 1 - dt * 22);
      this.landDipOffset *= Math.max(0, 1 - dt * 16);
    }

    const eye = round.getEyePosition();
    const moveFactor = Math.min(1, round.motion.horizontalSpeed / 5.4);
    const camBobY =
      round.motion.grounded && round.motion.horizontalSpeed > 0.6
        ? Math.abs(Math.sin(this.bobPhase)) * (round.motion.stance === 'walk' ? 0.005 : 0.015) * moveFactor
        : 0;
    this.camera.position.set(eye.x, eye.y + this.landDipOffset - camBobY * 0.6, eye.z);

    const recoilPitchRad = round.recoilEnabled
      ? (round.weapon.recoilPitchDeg * 0.45 * Math.PI) / 180
      : 0;
    this.camera.rotation.y = round.yaw;
    this.camera.rotation.x = Math.max(
      -1.55,
      Math.min(1.55, round.pitch + recoilPitchRad + this.camPunchPitch),
    );
    this.camera.rotation.z = this.camPunchRoll;

    const zoom = round.getZoom();
    // Convert horizontal FOV (80°–120°, VALORANT default 103°) to vertical FOV for current aspect
    const hFovDeg = Math.max(80, Math.min(120, settings.basic.fov || 103));
    const hFovRad = (hFovDeg * Math.PI) / 180;
    const baseVFovDeg =
      (2 * Math.atan(Math.tan(hFovRad * 0.5) / Math.max(0.5, this.camera.aspect)) * 180) / Math.PI;
    const targetFov = baseVFovDeg / Math.max(1, zoom) + this.camFovKick;
    if (dt > 0 && Math.abs(this.camera.fov - targetFov) > 0.04) {
      this.camera.fov += (targetFov - this.camera.fov) * Math.min(1, dt * 20);
      this.camera.updateProjectionMatrix();
    } else if (dt === 0 && Math.abs(this.camera.fov - targetFov) > 0.1) {
      this.camera.fov = targetFov;
      this.camera.updateProjectionMatrix();
    }

    const weaponId = round.weapon.weaponId;
    if (this.currentWeaponVisual !== weaponId) {
      this.buildWeaponViewmodel(weaponId);
    }
    const spec = WEAPON_SPECS[weaponId];
    const isSniperScoped = zoom >= 2.2 && (spec.id === 'operator' || spec.id === 'marshal');
    const handSign = settings.basic.weaponHand === 'left' ? -1 : 1;
    const targetAds = zoom > 1.01 ? 1 : 0;

    if (dt > 0) {
      this.viewKickZ *= Math.max(0, 1 - dt * 18);
      this.viewKickPitch *= Math.max(0, 1 - dt * 16);
      this.viewKickRoll *= Math.max(0, 1 - dt * 16);
      this.adsSmooth += (targetAds - this.adsSmooth) * Math.min(1, dt * 18);
      if (this.meleeSwingTimer > 0) {
        this.meleeSwingTimer = Math.max(0, this.meleeSwingTimer - dt);
      }
      if (round.motion.horizontalSpeed > 0.5 && round.motion.grounded) {
        this.bobPhase += dt * (round.motion.stance === 'walk' ? 6.5 : 10.5);
      }
    } else {
      this.adsSmooth = targetAds;
    }

    // User viewmodel offsets: positive X shifts gun outward away from crosshair in both hands,
    // positive Z pushes gun farther forward (-Z), positive Y raises gun (+Y).
    const hipWeight = 1 - this.adsSmooth;
    const vmOffX = (settings.basic.viewmodelOffsetX ?? 0) * 0.014 * handSign * hipWeight;
    const vmOffY = (settings.basic.viewmodelOffsetY ?? 0) * 0.01 * hipWeight;
    const vmOffZ = -(settings.basic.viewmodelOffsetZ ?? 0) * 0.016 * hipWeight;

    // Check if an openVaim 1P viewmodel is installed & enabled for this weapon
    const packedVm = this.ensurePackedWeaponLoaded(weaponId);
    if (packedVm && !isSniperScoped) {
      if (this.activePackedWeaponId !== weaponId) {
        this.clearGroup(this.packedViewmodelRoot);
        this.packedViewmodelRoot.add(packedVm.root);
        this.activePackedWeaponId = weaponId;
      }
      this.viewmodelRoot.visible = false;
      this.packedViewmodelRoot.visible = true;

      if (dt > 0) {
        const reloadProgress = round.weapon.reloading
          ? Math.max(0, Math.min(1, 1 - round.weapon.reloadTimer / Math.max(0.1, spec.reloadSeconds)))
          : 0;
        packedVm.update({
          dt,
          moveSpeed: round.motion.horizontalSpeed,
          grounded: round.motion.grounded,
          reloading: round.weapon.reloading,
          reloadProgress,
          ads: zoom > 1.01,
        });
      }

      this.packedViewmodelRoot.position.set(vmOffX, vmOffY, this.viewKickZ * 0.4 + vmOffZ);
      this.packedViewmodelRoot.rotation.set(this.viewKickPitch * 0.25, 0, this.viewKickRoll * 0.5 * handSign);
      this.packedViewmodelRoot.scale.set(handSign, 1, 1);

      this.camera.updateMatrixWorld(true);
      if (packedVm.muzzleBone) {
        packedVm.muzzleBone.getWorldPosition(this.tmpMuzzleWorld);
        this.camera.worldToLocal(this.tmpMuzzleWorld);
        const isSuppressed = weaponId === 'phantom' || weaponId === 'spectre' || weaponId === 'ghost';
        this.muzzleAnchor.position.set(
          this.tmpMuzzleWorld.x,
          this.tmpMuzzleWorld.y,
          this.tmpMuzzleWorld.z - (isSuppressed ? 0.14 : 0.02),
        );
        this.muzzleLight.position.copy(this.muzzleAnchor.position);
      }
      this.camera.updateMatrixWorld(true);
      return isSniperScoped;
    }

    // Fallback: procedural 1P viewmodel
    this.packedViewmodelRoot.visible = false;
    this.viewmodelRoot.visible = !isSniperScoped;

    const bobX = Math.cos(this.bobPhase) * 0.008 * Math.min(1, round.motion.horizontalSpeed / 5);
    const bobY = Math.abs(Math.sin(this.bobPhase)) * 0.01 * Math.min(1, round.motion.horizontalSpeed / 5);
    const reloadDip = round.weapon.reloading ? -0.14 : 0;

    let swingX = 0;
    let swingZ = 0;
    let swingYaw = 0;
    let swingRoll = 0;
    if (spec.id === 'melee' && this.meleeSwingTimer > 0) {
      const p = 1 - this.meleeSwingTimer / 0.22;
      const arc = Math.sin(p * Math.PI);
      swingX = -0.16 * arc;
      swingZ = -0.12 * arc;
      swingYaw = 0.85 * arc;
      swingRoll = 0.7 * arc;
    }

    const baseX = THREE.MathUtils.lerp(0.22, 0.02, this.adsSmooth);
    const baseY = THREE.MathUtils.lerp(-0.22, -0.15, this.adsSmooth);
    this.viewmodelRoot.position.set(
      (baseX + swingX) * handSign + bobX + vmOffX,
      baseY - bobY + reloadDip + vmOffY,
      -0.44 + this.viewKickZ + swingZ + vmOffZ,
    );
    this.viewmodelRoot.rotation.set(
      this.viewKickPitch + (round.weapon.reloading ? -0.35 : 0),
      swingYaw * handSign,
      (this.viewKickRoll + swingRoll) * handSign,
    );
    this.viewmodelRoot.scale.x = handSign;

    this.camera.updateMatrixWorld(true);
    this.proceduralMuzzleMarker.getWorldPosition(this.tmpMuzzleWorld);
    this.camera.worldToLocal(this.tmpMuzzleWorld);
    this.muzzleAnchor.position.copy(this.tmpMuzzleWorld);
    this.muzzleLight.position.copy(this.tmpMuzzleWorld);
    this.camera.updateMatrixWorld(true);
    return isSniperScoped;
  }

  private updateTracerSegment(tr: TracerVisual, t: number): void {
    const headDist = Math.min(tr.totalDist, tr.streakLen * 0.25 + t * (tr.totalDist + tr.streakLen * 0.35));
    const tailDist = Math.max(0, headDist - tr.streakLen);
    const segLen = Math.max(0.06, headDist - tailDist);
    const midDist = (headDist + tailDist) * 0.5;

    tr.mesh.position.copy(tr.start).addScaledVector(tr.dir, midDist);
    tr.mesh.scale.set(tr.thickness, segLen, tr.thickness);
    tr.mat.opacity = Math.min(1, (1 - t * t) * 1.1);
  }

  private addTracer(start: THREE.Vector3, end: THREE.Vector3, colorHex: string, thickness: number, maxLife: number): void {
    this.tmpShotDelta.subVectors(end, start);
    const totalDist = this.tmpShotDelta.length();
    if (totalDist < 0.25 || this.tracerPool.length === 0) return;

    const tr = this.tracerPool[this.tracerCursor];
    this.tracerCursor = (this.tracerCursor + 1) % this.tracerPool.length;

    tr.dir.copy(this.tmpShotDelta).divideScalar(totalDist);
    tr.start.copy(start);
    tr.totalDist = totalDist;
    tr.streakLen = Math.min(totalDist, Math.max(1.8, totalDist * 0.42));
    tr.thickness = thickness;
    tr.life = maxLife;
    tr.maxLife = maxLife;
    tr.active = true;

    tr.mat.color.set(colorHex);
    tr.mat.opacity = 0.95;
    tr.mesh.quaternion.setFromUnitVectors(UP_VEC, tr.dir);
    tr.mesh.visible = true;
    this.updateTracerSegment(tr, 0);
  }

  private acquireSmoke(
    pos: THREE.Vector3,
    colorHex: string,
    startScale: number,
    opacity: number,
    vx: number,
    vy: number,
    vz: number,
    maxLife: number,
  ): void {
    if (this.smokePool.length === 0) return;
    const sm = this.smokePool[this.smokeCursor];
    this.smokeCursor = (this.smokeCursor + 1) % this.smokePool.length;

    sm.mat.color.set(colorHex);
    sm.mat.opacity = opacity;
    sm.sprite.position.copy(pos);
    sm.sprite.scale.set(startScale, startScale, 1);
    sm.sprite.visible = true;
    sm.vel.set(vx, vy, vz);
    sm.startScale = startScale;
    sm.life = maxLife;
    sm.maxLife = maxLife;
    sm.active = true;
  }

  spawnShotFx(
    round: DrillRoundEngine,
    settings: AppSettings,
    eye: Vec3,
    to: Vec3,
    headshot: boolean,
    showTracer: boolean,
    didHit = false,
  ): void {
    const weaponId = round.weapon.weaponId;
    const recoilKick = round.recoilEnabled;

    // Trigger real skeletal fire animation if openVaim 1P viewmodel is active
    const packedVm = this.useAssetPack ? this.loadedViewmodels.get(weaponId) : undefined;
    packedVm?.triggerFire();

    if (weaponId === 'melee') {
      this.meleeSwingTimer = 0.22;
      this.muzzleFlashTimer = 0;
      this.muzzleAnchor.visible = false;
      this.muzzleLight.intensity = 0;
      if (didHit) {
        this.spawnImpactBurst(to, headshot, true, eye);
      }
      return;
    }

    // Use already-synced muzzleAnchor position (syncCameraAndViewmodel runs every frame)
    const isSniperScoped = this.syncCameraAndViewmodel(round, settings, 0);
    this.muzzleAnchor.getWorldPosition(this.tmpMuzzleWorld);
    this.muzzleLight.position.copy(this.muzzleAnchor.position);

    const isSuppressed = weaponId === 'phantom' || weaponId === 'spectre' || weaponId === 'ghost';
    const isHeavy =
      weaponId === 'operator' ||
      weaponId === 'marshal' ||
      weaponId === 'guardian' ||
      weaponId === 'sheriff';
    const adsScale = this.adsSmooth > 0.5 ? 0.68 : 1;

    if (recoilKick) {
      this.viewKickZ = Math.min(0.11, this.viewKickZ + (isHeavy ? 0.068 : 0.048));
      this.viewKickPitch = Math.min(0.16, this.viewKickPitch + (isHeavy ? 0.075 : 0.056));
      this.viewKickRoll = (Math.random() - 0.5) * (isHeavy ? 0.048 : 0.036);
      this.camPunchPitch = Math.min(0.032, this.camPunchPitch + (isHeavy ? 0.013 : 0.007));
      this.camPunchRoll = (Math.random() - 0.5) * (isHeavy ? 0.008 : 0.0045);
      this.camFovKick = Math.min(1.8, this.camFovKick + (isHeavy ? 0.95 : 0.42));
    } else {
      this.viewKickZ = Math.min(0.045, this.viewKickZ + 0.022);
      this.viewKickRoll = (Math.random() - 0.5) * 0.016;
      this.camPunchPitch = Math.min(0.014, this.camPunchPitch + 0.0038);
      this.camFovKick = Math.min(0.85, this.camFovKick + 0.24);
    }

    this.muzzleFlashMax = isSuppressed ? 0.05 : 0.072;
    this.muzzleFlashTimer = this.muzzleFlashMax;
    this.muzzleFlashScale = (isSuppressed ? 0.62 : isHeavy ? 1.35 : 1.05) * adsScale;

    // Randomize organic rotation & tint per shot so flash never looks repetitive or polygonal
    (this.muzzleStarSprite.material as THREE.SpriteMaterial).rotation = Math.random() * Math.PI * 2;
    (this.muzzleStarSprite.material as THREE.SpriteMaterial).color.set(
      isSuppressed ? '#a8ecff' : '#ffe09c',
    );
    this.muzzleJetMat.color.set(isSuppressed ? '#7dd3fc' : '#ffc96e');
    this.muzzleJetGroup.rotation.z = Math.random() * Math.PI;
    this.muzzleLight.color.set(isSuppressed ? '#7dd3fc' : '#ffb454');
    this.muzzleLight.intensity = this.muzzleLightEnabled ? (isSuppressed ? 0.95 : 3.2) * adsScale : 0;
    this.muzzleAnchor.visible = !isSniperScoped;

    // Pooled rising barrel smoke wisp after firing (skipped on Low quality)
    if (!isSniperScoped && this.smokeAndDustEnabled) {
      this.acquireSmoke(
        this.tmpMuzzleWorld,
        '#94a3b8',
        isSuppressed ? 0.055 : 0.085,
        0.22,
        (Math.random() - 0.5) * 0.14,
        0.34,
        (Math.random() - 0.5) * 0.14,
        0.26,
      );
    }

    if (showTracer) {
      this.tmpShotEnd.set(to.x, to.y, to.z);
      this.tmpShotEye.set(eye.x, eye.y, eye.z);
      const eyeDist = this.tmpShotEye.distanceTo(this.tmpShotEnd);

      // Start tracer directly from the gun barrel tip (or slightly ahead of eye on point-blank wall shots)
      if (!isSniperScoped && eyeDist > 1.25) {
        this.tmpShotStart.copy(this.tmpMuzzleWorld);
      } else {
        this.tmpShotStart.copy(this.tmpShotEye).lerp(this.tmpShotEnd, 0.2);
        this.tmpShotStart.y -= 0.09;
      }

      const dist = this.tmpShotStart.distanceTo(this.tmpShotEnd);
      const duration = Math.max(0.065, Math.min(0.115, dist / 155));
      const color = headshot ? '#ff4655' : isSuppressed ? '#bae6fd' : '#ffe399';
      const thickness = headshot ? 0.019 : isHeavy ? 0.017 : 0.014;
      this.addTracer(this.tmpShotStart, this.tmpShotEnd, color, thickness, duration);
    }

    this.spawnImpactBurst(to, headshot, didHit, eye);
  }

  private spawnWallDecal(to: Vec3, eye: Vec3): void {
    if (this.maxDecalCount <= 0 || this.decalPool.length === 0) return;
    this.tmpToCam.set(eye.x - to.x, eye.y - to.y, eye.z - to.z);
    if (this.tmpToCam.lengthSq() < 0.01) return;
    this.tmpToCam.normalize();

    const decal = this.decalPool[this.decalWriteIdx];
    this.decalWriteIdx = (this.decalWriteIdx + 1) % Math.min(this.maxDecalCount, this.decalPool.length);
    decal.position.set(to.x, to.y, to.z).addScaledVector(this.tmpToCam, 0.018);
    decal.lookAt(eye.x, eye.y, eye.z);
    decal.visible = true;
  }

  private spawnImpactBurst(to: Vec3, headshot: boolean, didHit: boolean, eye: Vec3): void {
    this.tmpShotEnd.set(to.x, to.y, to.z);

    if (!didHit) {
      this.spawnWallDecal(to, eye);
      if (this.smokeAndDustEnabled) {
        this.acquireSmoke(
          this.tmpShotEnd,
          '#b8c4d4',
          0.18,
          0.42,
          (Math.random() - 0.5) * 0.4,
          0.65,
          (Math.random() - 0.5) * 0.4,
          0.28,
        );
      }
    }

    const life = headshot ? 0.28 : 0.18;

    // Pooled impact flash sprite + expanding shockwave ring
    if (this.impactPool.length > 0) {
      const imp = this.impactPool[this.impactCursor];
      this.impactCursor = (this.impactCursor + 1) % this.impactPool.length;
      imp.mat.color.set(headshot ? '#ff3b4f' : didHit ? '#ffea9c' : '#d6e2f0');
      imp.mat.opacity = didHit ? 0.96 : 0.62;
      imp.sprite.position.copy(this.tmpShotEnd);
      const baseScale = headshot ? 0.52 : didHit ? 0.28 : 0.16;
      imp.sprite.scale.set(baseScale, baseScale, 1);
      imp.sprite.visible = true;

      imp.hasRing = didHit;
      if (didHit) {
        imp.ringMat.color.set(headshot ? '#ff4655' : '#ffe299');
        imp.ringMat.opacity = headshot ? 0.92 : 0.6;
        imp.ring.position.copy(this.tmpShotEnd);
        imp.ring.lookAt(eye.x, eye.y, eye.z);
        imp.ring.scale.setScalar(headshot ? 0.55 : 0.35);
        imp.ring.visible = true;
      } else {
        imp.ring.visible = false;
      }
      imp.life = life;
      imp.maxLife = life;
      imp.headshot = headshot;
      imp.active = true;
    }

    // Pooled kinetic sparks
    const baseSparks = headshot ? 10 : didHit ? 6 : 3;
    const sparkCount = Math.max(1, Math.round(baseSparks * this.sparkCountMult));
    const speedMult = headshot ? 6.2 : 4.2;
    for (let i = 0; i < sparkCount; i++) {
      if (this.sparkPool.length === 0) break;
      const sp = this.sparkPool[this.sparkCursor];
      this.sparkCursor = (this.sparkCursor + 1) % this.sparkPool.length;
      sp.mat.color.set(
        headshot ? (i % 2 === 0 ? '#ff4655' : '#ffe09c') : didHit ? '#ffd87a' : '#cbd5e1',
      );
      sp.mat.opacity = 0.95;
      sp.mesh.position.copy(this.tmpShotEnd);
      sp.vel.set(
        (Math.random() - 0.5) * speedMult,
        Math.random() * (headshot ? 3.8 : 2.6) + 0.6,
        (Math.random() - 0.5) * speedMult,
      );
      sp.mesh.lookAt(
        this.tmpShotEnd.x + sp.vel.x,
        this.tmpShotEnd.y + sp.vel.y,
        this.tmpShotEnd.z + sp.vel.z,
      );
      sp.mesh.visible = true;
      sp.life = life;
      sp.maxLife = life;
      sp.active = true;
    }
  }

  spawnEnemyTracer(from: Vec3, to: Vec3): void {
    this.tmpShotStart.set(from.x, from.y, from.z);
    this.tmpShotEnd.set(to.x, to.y, to.z);
    this.addTracer(this.tmpShotStart, this.tmpShotEnd, '#ff3344', 0.011, 0.14);
  }

  renderFrame(round: DrillRoundEngine, settings: AppSettings, dt: number): void {
    const isSniperScoped = this.syncCameraAndViewmodel(round, settings, dt);

    if (this.muzzleFlashTimer > 0 && !isSniperScoped) {
      this.muzzleFlashTimer = Math.max(0, this.muzzleFlashTimer - dt);
      const ratio = this.muzzleFlashTimer / Math.max(0.001, this.muzzleFlashMax);
      const pulse = Math.pow(ratio, 0.65);
      const sc = this.muzzleFlashScale * (0.55 + 0.55 * pulse);

      this.muzzleAnchor.visible = true;
      this.muzzleStarSprite.scale.set(0.32 * sc, 0.32 * sc, 1);
      (this.muzzleStarSprite.material as THREE.SpriteMaterial).opacity = Math.min(1, ratio * 1.4);
      this.muzzleJetGroup.scale.set(sc, sc, sc * (0.7 + 0.45 * pulse));
      this.muzzleJetMat.opacity = ratio * 0.95;
      this.muzzleLight.intensity = this.muzzleLightEnabled ? 2.9 * ratio : 0;
    } else {
      this.muzzleAnchor.visible = false;
      this.muzzleLight.intensity = 0;
    }

    // Sync & animate live bots (zero per-frame Set/object allocations)
    const aliveIds = this.tmpAliveIds;
    aliveIds.clear();
    const showXray = settings.basic.preAimXray;
    for (const bot of round.bots) {
      if (!bot.alive) continue;
      aliveIds.add(bot.id);
      let bundle = this.botMeshes.get(bot.id);
      if (!bundle) {
        bundle = this.createBotVisual(bot);
        this.botMeshes.set(bot.id, bundle);
        this.botGroup.add(bundle.group);
        this.botGroup.add(bundle.xrayGroup);
      }
      bundle.group.position.set(bot.position.x, bot.position.y, bot.position.z);
      bundle.group.rotation.y = bot.yaw;
      bundle.xrayGroup.position.copy(bundle.group.position);
      bundle.xrayGroup.rotation.copy(bundle.group.rotation);
      bundle.xrayGroup.visible = showXray && bundle.shape === 'humanoid';

      if (bundle.shape === 'humanoid') {
        const ai = this.tmpAnimInput;
        ai.dt = dt;
        ai.velX = bot.velX;
        ai.velZ = bot.velZ;
        ai.accelX = bot.accelX;
        ai.accelZ = bot.accelZ;
        ai.crouchRatio = bot.crouchRatio;
        ai.yaw = bot.yaw;
        ai.hitFlashTimer = bot.hitFlashTimer;
        ai.lastHitZone = bot.lastHitZone;
        if (bundle.skinnedRig) {
          animateSkinnedAgent(bundle.skinnedRig, bundle.animState, ai);
        } else if (bundle.procRig) {
          animateProceduralBot(bundle.procRig, bundle.animState, ai);
        }
      }

      if (bot.hitFlashTimer > 0) {
        bundle.headMat.emissive.set('#ff4655');
        bundle.headMat.emissiveIntensity = 0.8;
      } else if (bundle.shape === 'sphere' && round.rhythmBpm > 0) {
        bundle.headMat.emissive.set('#a855f7');
        bundle.headMat.emissiveIntensity = 0.45 + round.rhythmBeatPulse * 0.95;
      } else if (bundle.shape === 'humanoid') {
        if (bundle.agentKey === 'procedural') {
          bundle.headMat.emissive.set('#1e3a5f');
          bundle.headMat.emissiveIntensity = 0.25;
        } else {
          bundle.headMat.emissive.set('#000000');
          bundle.headMat.emissiveIntensity = 0;
        }
      }
    }

    // Remove disappeared bots (e.g. reaction miss timeout) cleanly
    for (const [id, bundle] of this.botMeshes.entries()) {
      if (!aliveIds.has(id)) {
        this.disposeBotBundle(bundle);
        this.botMeshes.delete(id);
      }
    }

    // Step death collapse animations
    for (let i = this.dyingBots.length - 1; i >= 0; i--) {
      const entry = this.dyingBots[i];
      entry.age += dt;
      const progress = Math.min(1, entry.age / entry.duration);
      animateDeathCollapse(
        entry.bundle.skinnedRig,
        entry.bundle.procRig,
        entry.bundle.headMat,
        progress,
        entry.bundle.animState.seed,
      );
      if (progress >= 1) {
        this.disposeBotBundle(entry.bundle);
        this.dyingBots.splice(i, 1);
      }
    }

    // Sync active flash orbs (shared material)
    aliveIds.clear();
    for (const flash of round.flashes) {
      if (flash.popped) continue;
      aliveIds.add(flash.id);
      let mesh = this.flashMeshes.get(flash.id);
      if (!mesh) {
        mesh = new THREE.Mesh(this.flashGeo, this.flashOrbMat);
        this.flashMeshes.set(flash.id, mesh);
        this.fxGroup.add(mesh);
      }
      mesh.position.set(flash.position.x, flash.position.y, flash.position.z);
      mesh.scale.setScalar(1 + Math.sin(flash.age * 28) * 0.25);
    }
    for (const [id, mesh] of this.flashMeshes.entries()) {
      if (!aliveIds.has(id)) {
        this.fxGroup.remove(mesh);
        this.flashMeshes.delete(id);
      }
    }

    // Step pooled volumetric tracers
    for (let i = 0; i < this.tracerPool.length; i++) {
      const tr = this.tracerPool[i];
      if (!tr.active) continue;
      tr.life -= dt;
      if (tr.life <= 0) {
        tr.active = false;
        tr.mesh.visible = false;
      } else {
        this.updateTracerSegment(tr, 1 - tr.life / tr.maxLife);
      }
    }

    // Step pooled impact flashes & shockwave rings
    for (let i = 0; i < this.impactPool.length; i++) {
      const imp = this.impactPool[i];
      if (!imp.active) continue;
      imp.life -= dt;
      if (imp.life <= 0) {
        imp.active = false;
        imp.sprite.visible = false;
        imp.ring.visible = false;
      } else {
        const ratio = imp.life / imp.maxLife;
        const progress = 1 - ratio;
        imp.mat.opacity = ratio * ratio;
        const sc = (imp.headshot ? 0.52 : 0.28) * (0.4 + 0.8 * ratio);
        imp.sprite.scale.set(sc, sc, 1);
        if (imp.hasRing) {
          const rScale = (imp.headshot ? 0.6 : 0.35) + progress * (imp.headshot ? 2.1 : 1.1);
          imp.ring.scale.setScalar(rScale);
          imp.ringMat.opacity = ratio * 0.9;
        }
      }
    }

    // Step pooled sparks
    for (let i = 0; i < this.sparkPool.length; i++) {
      const sp = this.sparkPool[i];
      if (!sp.active) continue;
      sp.life -= dt;
      if (sp.life <= 0) {
        sp.active = false;
        sp.mesh.visible = false;
      } else {
        sp.vel.y -= 9.5 * dt;
        sp.mesh.position.addScaledVector(sp.vel, dt);
        sp.mat.opacity = sp.life / sp.maxLife;
      }
    }

    // Step pooled muzzle smoke / wall dust puffs
    for (let i = 0; i < this.smokePool.length; i++) {
      const sm = this.smokePool[i];
      if (!sm.active) continue;
      sm.life -= dt;
      if (sm.life <= 0) {
        sm.active = false;
        sm.sprite.visible = false;
      } else {
        const t = 1 - sm.life / sm.maxLife;
        sm.sprite.position.addScaledVector(sm.vel, dt);
        const sc = sm.startScale * (1 + t * 2.2);
        sm.sprite.scale.set(sc, sc, 1);
        sm.mat.opacity = (1 - t) * 0.22;
      }
    }

    this.renderer.render(this.scene, this.camera);
  }

  renderLobbyBackdrop(t: number): void {
    this.viewmodelRoot.visible = false;
    this.packedViewmodelRoot.visible = false;
    this.muzzleAnchor.visible = false;
    this.muzzleLight.intensity = 0;
    this.camera.rotation.z = 0;
    this.camera.position.set(Math.sin(t * 0.16) * 5.5, 2.9, 10.5 + Math.cos(t * 0.12) * 1.5);
    this.camera.lookAt(0, 1.6, -4);
    this.renderer.render(this.scene, this.camera);
  }

  private clearBotsAndFx(): void {
    for (const bundle of this.botMeshes.values()) {
      this.disposeBotBundle(bundle);
    }
    this.botMeshes.clear();
    for (const d of this.dyingBots) {
      this.disposeBotBundle(d.bundle);
    }
    this.dyingBots = [];
    for (const mesh of this.flashMeshes.values()) {
      this.fxGroup.remove(mesh);
    }
    this.flashMeshes.clear();
    for (const tr of this.tracerPool) {
      tr.active = false;
      tr.mesh.visible = false;
    }
    for (const imp of this.impactPool) {
      imp.active = false;
      imp.sprite.visible = false;
      imp.ring.visible = false;
    }
    for (const sp of this.sparkPool) {
      sp.active = false;
      sp.mesh.visible = false;
    }
    for (const sm of this.smokePool) {
      sm.active = false;
      sm.sprite.visible = false;
    }
    for (const d of this.decalPool) {
      d.visible = false;
    }
    this.decalWriteIdx = 0;
  }

  private clearGroup(group: THREE.Group): void {
    while (group.children.length > 0) {
      group.remove(group.children[0]);
    }
  }
}
