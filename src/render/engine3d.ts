import * as THREE from 'three';
import type { ActiveBot } from '@sim/bots';
import type { DrillRoundEngine } from '@sim/round';
import { WEAPON_SPECS } from '@sim/rulesets/weapons';
import type { ScenarioDoc, Vec3, WeaponId } from '@sim/types';
import type { AppSettings } from '@state/settings';

interface TracerVisual {
  line: THREE.Line;
  life: number;
  maxLife: number;
}

interface ImpactVisual {
  mesh: THREE.Mesh;
  life: number;
  maxLife: number;
}

interface BotMeshBundle {
  group: THREE.Group;
  xrayGroup: THREE.Group;
  headMat: THREE.MeshStandardMaterial;
  bodyMat: THREE.MeshStandardMaterial;
  outlineMat: THREE.MeshBasicMaterial;
  xrayMat: THREE.MeshBasicMaterial;
  shape: 'humanoid' | 'sphere';
}

/**
 * Mobile-tuned Three.js WebGL2 3D Engine for GoodAim Valm.
 * Renders Kingdom/Ascent/Boxyard arenas, humanoid hitbox-accurate bots with
 * enemy highlight colors + Pre-Aim X-Ray, 1P viewmodels, tracers, and flash orbs.
 */
export class Engine3D {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene: THREE.Scene;
  readonly camera: THREE.PerspectiveCamera;

  private arenaGroup = new THREE.Group();
  private botGroup = new THREE.Group();
  private fxGroup = new THREE.Group();
  private viewmodelRoot = new THREE.Group();
  private weaponMeshGroup = new THREE.Group();
  private muzzleFlashMesh: THREE.Mesh;

  private botMeshes = new Map<number, BotMeshBundle>();
  private flashMeshes = new Map<number, THREE.Mesh>();
  private tracers: TracerVisual[] = [];
  private impacts: ImpactVisual[] = [];

  private currentWeaponVisual: WeaponId | null = null;
  private muzzleFlashTimer = 0;
  private viewKickZ = 0;
  private viewKickPitch = 0;
  private bobPhase = 0;
  private lastHighlightColor = '#ff1b00';

  // Shared geometries
  private headGeo = new THREE.SphereGeometry(0.165, 16, 14);
  private headHaloGeo = new THREE.SphereGeometry(0.195, 14, 12);
  private torsoGeo = new THREE.BoxGeometry(0.46, 0.72, 0.3);
  private torsoHaloGeo = new THREE.BoxGeometry(0.51, 0.77, 0.35);
  private legGeo = new THREE.BoxGeometry(0.17, 0.78, 0.19);
  private armGeo = new THREE.BoxGeometry(0.13, 0.62, 0.14);
  private orbGeo = new THREE.SphereGeometry(0.36, 20, 16);
  private flashGeo = new THREE.SphereGeometry(0.22, 12, 10);
  private impactGeo = new THREE.SphereGeometry(0.06, 8, 8);

  constructor(canvas: HTMLCanvasElement) {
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
    const hemi = new THREE.HemisphereLight('#d6e8ff', '#4b5b73', 1.45);
    this.scene.add(hemi);

    const sun = new THREE.DirectionalLight('#fff6e8', 1.35);
    sun.position.set(14, 24, 16);
    this.scene.add(sun);

    const fill = new THREE.DirectionalLight('#8ec5ff', 0.72);
    fill.position.set(-16, 12, -14);
    this.scene.add(fill);

    this.scene.add(this.arenaGroup);
    this.scene.add(this.botGroup);
    this.scene.add(this.fxGroup);

    // Attach 1P viewmodel root to camera
    this.viewmodelRoot.position.set(0.22, -0.22, -0.45);
    this.viewmodelRoot.add(this.weaponMeshGroup);

    const flashMat = new THREE.MeshBasicMaterial({
      color: '#ffdd88',
      transparent: true,
      opacity: 0.9,
      depthTest: false,
    });
    this.muzzleFlashMesh = new THREE.Mesh(new THREE.OctahedronGeometry(0.08, 0), flashMat);
    this.muzzleFlashMesh.visible = false;
    this.viewmodelRoot.add(this.muzzleFlashMesh);
    this.camera.add(this.viewmodelRoot);

    this.resize(1);
  }

  resize(resolutionScale = 0.9): void {
    const w = Math.max(1, window.innerWidth);
    const h = Math.max(1, window.innerHeight);
    const dpr = Math.min(2, (window.devicePixelRatio || 1) * resolutionScale);
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  applySettings(settings: AppSettings): void {
    const scale =
      settings.audioVideo.quality === 'low'
        ? Math.min(0.75, settings.audioVideo.resolutionScale)
        : settings.audioVideo.quality === 'medium'
          ? Math.min(0.9, settings.audioVideo.resolutionScale)
          : settings.audioVideo.resolutionScale;
    this.resize(scale);
    this.lastHighlightColor = settings.basic.enemyHighlightColor;

    // Update existing bot outlines
    for (const bundle of this.botMeshes.values()) {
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
    const sky = doc.environment.skyColor ?? '#1b2638';
    const fog = doc.environment.fogColor ?? '#141d2b';
    this.scene.background = new THREE.Color(sky);
    this.scene.fog = new THREE.Fog(fog, 22, 76);

    const [w, d] = doc.environment.arenaSize ?? [30, 34];

    // Tactical grid floor
    const floorColor = theme === 'ascent' ? '#6d6962' : theme === 'boxyard' ? '#3a424e' : '#323c4a';
    const floorMat = new THREE.MeshStandardMaterial({
      color: floorColor,
      roughness: 0.85,
      metalness: 0.08,
    });
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(w, d), floorMat);
    floor.rotation.x = -Math.PI / 2;
    this.arenaGroup.add(floor);

    const grid = new THREE.GridHelper(
      Math.max(w, d),
      Math.round(Math.max(w, d) / 2),
      theme === 'kingdom' ? '#ff4655' : '#4a5a70',
      '#243040',
    );
    grid.position.y = 0.01;
    (grid.material as THREE.Material).transparent = true;
    (grid.material as THREE.Material).opacity = 0.3;
    this.arenaGroup.add(grid);

    // Perimeter walls
    const wallH = 5.2;
    const wallColor = theme === 'ascent' ? '#b97e54' : theme === 'boxyard' ? '#2c3645' : '#253042';
    const wallMat = new THREE.MeshStandardMaterial({ color: wallColor, roughness: 0.88, metalness: 0.1 });
    const trimMat = new THREE.MeshBasicMaterial({
      color: theme === 'ascent' ? '#e8d5b7' : '#ff4655',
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

    // VALORANT head-height reference line (1.66m) around the back wall
    const headLine = new THREE.Mesh(new THREE.BoxGeometry(w - 0.8, 0.055, 0.08), trimMat);
    headLine.position.set(0, 1.66, -d * 0.5 + 0.34);
    this.arenaGroup.add(headLine);

    // Kingdom ceiling light strips for authentic Range look
    if (theme === 'kingdom') {
      const stripMat = new THREE.MeshBasicMaterial({ color: '#9be7ff' });
      for (const lx of [-6, 0, 6]) {
        const strip = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.08, d * 0.65), stripMat);
        strip.position.set(lx, 5.1, -1);
        this.arenaGroup.add(strip);
      }
    }

    // Scenario blocks
    for (const b of doc.blocks) {
      const [px, py, pz] = b.position;
      const [sx, sy, sz] = b.size;
      const mat = new THREE.MeshStandardMaterial({
        color: b.color ?? '#354152',
        roughness: b.material === 'metal' ? 0.45 : 0.82,
        metalness: b.material === 'metal' ? 0.35 : 0.05,
      });
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), mat);
      mesh.position.set(px, py, pz);
      this.arenaGroup.add(mesh);

      // Subtle tactical top accent trim on Kingdom cover blocks
      if (theme === 'kingdom' && sy >= 1.2 && sy <= 2.4) {
        const accent = new THREE.Mesh(
          new THREE.BoxGeometry(sx + 0.04, 0.06, sz + 0.04),
          trimMat,
        );
        accent.position.set(px, py + sy * 0.5 - 0.08, pz);
        this.arenaGroup.add(accent);
      }
    }
  }

  private buildWeaponViewmodel(weaponId: WeaponId): void {
    this.clearGroup(this.weaponMeshGroup);
    const spec = WEAPON_SPECS[weaponId];

    const gunMat = new THREE.MeshStandardMaterial({
      color: spec.color,
      roughness: 0.42,
      metalness: 0.55,
    });
    const accentMat = new THREE.MeshStandardMaterial({
      color: '#ff4655',
      roughness: 0.35,
      metalness: 0.3,
    });
    const gloveMat = new THREE.MeshStandardMaterial({
      color: '#1f2b36',
      roughness: 0.78,
    });
    const cuffMat = new THREE.MeshStandardMaterial({
      color: '#18e2b5',
      roughness: 0.4,
    });

    if (weaponId === 'melee') {
      const blade = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.045, 0.32), gunMat);
      blade.position.set(0, 0.02, -0.14);
      const edge = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.012, 0.3), accentMat);
      edge.position.set(0, 0.042, -0.14);
      this.weaponMeshGroup.add(blade, edge);
    } else {
      const isPistol = spec.slot === 'secondary';
      const isSniper = weaponId === 'operator' || weaponId === 'marshal';
      const bodyLen = isPistol ? 0.24 : isSniper ? 0.68 : 0.48;
      const bodyH = isPistol ? 0.075 : 0.09;
      const bodyW = isPistol ? 0.042 : 0.056;

      // Receiver
      const receiver = new THREE.Mesh(new THREE.BoxGeometry(bodyW, bodyH, bodyLen), gunMat);
      receiver.position.set(0, 0, -bodyLen * 0.35);
      this.weaponMeshGroup.add(receiver);

      // Barrel
      const barrelLen = isSniper ? 0.42 : isPistol ? 0.09 : 0.22;
      const barrel = new THREE.Mesh(
        new THREE.CylinderGeometry(0.012, 0.014, barrelLen, 8),
        gunMat,
      );
      barrel.rotation.x = Math.PI / 2;
      barrel.position.set(0, 0.012, -bodyLen * 0.85 - barrelLen * 0.35);
      this.weaponMeshGroup.add(barrel);

      // Magazine
      if (!isPistol) {
        const mag = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.12, 0.065), gunMat);
        mag.position.set(0, -0.08, -0.15);
        mag.rotation.x = 0.2;
        this.weaponMeshGroup.add(mag);
      }

      // Sight / Scope
      if (isSniper) {
        const scope = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.022, 0.24, 12), gunMat);
        scope.rotation.x = Math.PI / 2;
        scope.position.set(0, 0.075, -0.16);
        this.weaponMeshGroup.add(scope);
      } else {
        const sight = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.024, 0.07), accentMat);
        sight.position.set(0, 0.055, -0.08);
        this.weaponMeshGroup.add(sight);
      }

      // Forearm / tactical glove hint (like VALORANT Mobile Screenshot 1)
      const hand = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.075, 0.16), gloveMat);
      hand.position.set(-0.04, -0.06, -0.18);
      const cuff = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.08, 0.022), cuffMat);
      cuff.position.set(-0.04, -0.06, -0.1);
      this.weaponMeshGroup.add(hand, cuff);

      this.muzzleFlashMesh.position.set(0, 0.015, -bodyLen * 0.85 - barrelLen * 0.85);
    }

    this.currentWeaponVisual = weaponId;
  }

  private createBotVisual(bot: ActiveBot): BotMeshBundle {
    const group = new THREE.Group();
    const xrayGroup = new THREE.Group();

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
      const headMat = new THREE.MeshStandardMaterial({
        color: '#facc15',
        emissive: '#f59e0b',
        emissiveIntensity: 0.55,
        roughness: 0.25,
        metalness: 0.1,
      });
      const bodyMat = headMat;
      const sphere = new THREE.Mesh(this.orbGeo, headMat);
      group.add(sphere);
      return { group, xrayGroup, headMat, bodyMat, outlineMat, xrayMat, shape: 'sphere' };
    }

    // Humanoid tactical training bot (accurate head=1.66m, torso, arms, legs)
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
    const visorMat = new THREE.MeshBasicMaterial({ color: '#38bdf8' });

    const head = new THREE.Mesh(this.headGeo, headMat);
    head.position.set(0, 1.66, 0);
    const headHalo = new THREE.Mesh(this.headHaloGeo, outlineMat);
    headHalo.position.set(0, 1.66, 0);
    const visor = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.06, 0.08), visorMat);
    visor.position.set(0, 1.67, 0.13);

    const torso = new THREE.Mesh(this.torsoGeo, bodyMat);
    torso.position.set(0, 1.14, 0);
    const torsoHalo = new THREE.Mesh(this.torsoHaloGeo, outlineMat);
    torsoHalo.position.set(0, 1.14, 0);

    const leftLeg = new THREE.Mesh(this.legGeo, bodyMat);
    leftLeg.position.set(-0.12, 0.39, 0);
    const rightLeg = new THREE.Mesh(this.legGeo, bodyMat);
    rightLeg.position.set(0.12, 0.39, 0);

    const leftArm = new THREE.Mesh(this.armGeo, bodyMat);
    leftArm.position.set(-0.31, 1.16, 0);
    const rightArm = new THREE.Mesh(this.armGeo, bodyMat);
    rightArm.position.set(0.31, 1.16, 0);

    group.add(head, headHalo, visor, torso, torsoHalo, leftLeg, rightLeg, leftArm, rightArm);

    // X-ray silhouette twin (like openVaim nextBotXray)
    const xHead = new THREE.Mesh(this.headGeo, xrayMat);
    xHead.position.set(0, 1.66, 0);
    const xTorso = new THREE.Mesh(this.torsoGeo, xrayMat);
    xTorso.position.set(0, 1.14, 0);
    xrayGroup.add(xHead, xTorso);
    xrayGroup.renderOrder = 1;
    group.renderOrder = 2;

    return { group, xrayGroup, headMat, bodyMat, outlineMat, xrayMat, shape: 'humanoid' };
  }

  spawnShotFx(from: Vec3, to: Vec3, headshot: boolean, showTracer: boolean): void {
    this.muzzleFlashTimer = 0.045;
    this.viewKickZ = Math.min(0.09, this.viewKickZ + 0.045);
    this.viewKickPitch = Math.min(0.14, this.viewKickPitch + 0.055);

    if (showTracer) {
      const start = new THREE.Vector3(from.x, from.y - 0.08, from.z);
      const end = new THREE.Vector3(to.x, to.y, to.z);
      const geo = new THREE.BufferGeometry().setFromPoints([start, end]);
      const mat = new THREE.LineBasicMaterial({
        color: headshot ? '#ff4655' : '#ffe49e',
        transparent: true,
        opacity: 0.85,
      });
      const line = new THREE.Line(geo, mat);
      this.fxGroup.add(line);
      this.tracers.push({ line, life: 0.08, maxLife: 0.08 });
    }

    const impMat = new THREE.MeshBasicMaterial({
      color: headshot ? '#ff3b4f' : '#ffcf6e',
      transparent: true,
      opacity: 0.95,
    });
    const imp = new THREE.Mesh(this.impactGeo, impMat);
    imp.position.set(to.x, to.y, to.z);
    if (headshot) imp.scale.setScalar(2.1);
    this.fxGroup.add(imp);
    this.impacts.push({ mesh: imp, life: headshot ? 0.24 : 0.14, maxLife: headshot ? 0.24 : 0.14 });
  }

  renderFrame(round: DrillRoundEngine, settings: AppSettings, dt: number): void {
    // Sync camera position, look angles & FOV zoom
    const eye = round.getEyePosition();
    this.camera.position.set(eye.x, eye.y, eye.z);
    const recoilPitchRad = (round.weapon.recoilPitchDeg * 0.45 * Math.PI) / 180;
    this.camera.rotation.y = round.yaw;
    this.camera.rotation.x = Math.max(-1.55, Math.min(1.55, round.pitch + recoilPitchRad));

    const zoom = round.getZoom();
    // Base vertical FOV (~71° corresponds to ~103° horizontal on 16:9)
    const targetFov = 71 / Math.max(1, zoom);
    if (Math.abs(this.camera.fov - targetFov) > 0.1) {
      this.camera.fov += (targetFov - this.camera.fov) * Math.min(1, dt * 18);
      this.camera.updateProjectionMatrix();
    }

    // Sync 1P viewmodel
    if (this.currentWeaponVisual !== round.weapon.weaponId) {
      this.buildWeaponViewmodel(round.weapon.weaponId);
    }
    const spec = WEAPON_SPECS[round.weapon.weaponId];
    const isSniperScoped = zoom >= 2.2 && (spec.id === 'operator' || spec.id === 'marshal');
    this.viewmodelRoot.visible = !isSniperScoped;

    const handSign = settings.basic.weaponHand === 'left' ? -1 : 1;
    this.viewKickZ *= Math.max(0, 1 - dt * 18);
    this.viewKickPitch *= Math.max(0, 1 - dt * 16);
    if (round.motion.horizontalSpeed > 0.5 && round.motion.grounded) {
      this.bobPhase += dt * (round.motion.stance === 'walk' ? 6.5 : 10.5);
    }
    const bobX = Math.cos(this.bobPhase) * 0.008 * Math.min(1, round.motion.horizontalSpeed / 5);
    const bobY = Math.abs(Math.sin(this.bobPhase)) * 0.01 * Math.min(1, round.motion.horizontalSpeed / 5);
    const adsLerp = zoom > 1.01 ? 1 : 0;
    const reloadDip = round.weapon.reloading ? -0.14 : 0;

    this.viewmodelRoot.position.set(
      (adsLerp ? 0.02 : 0.22) * handSign + bobX,
      (adsLerp ? -0.15 : -0.22) - bobY + reloadDip,
      -0.44 + this.viewKickZ,
    );
    this.viewmodelRoot.rotation.x = this.viewKickPitch + (round.weapon.reloading ? -0.35 : 0);
    this.viewmodelRoot.scale.x = handSign;

    if (this.muzzleFlashTimer > 0) {
      this.muzzleFlashTimer -= dt;
      this.muzzleFlashMesh.visible = !isSniperScoped;
      this.muzzleFlashMesh.rotation.z += dt * 40;
    } else {
      this.muzzleFlashMesh.visible = false;
    }

    // Sync bots
    const aliveIds = new Set<number>();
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

      if (bot.hitFlashTimer > 0) {
        bundle.headMat.emissive.set('#ff4655');
        bundle.headMat.emissiveIntensity = 0.85;
      } else if (bundle.shape === 'humanoid') {
        bundle.headMat.emissive.set('#1e3a5f');
        bundle.headMat.emissiveIntensity = 0.25;
      }
    }

    for (const [id, bundle] of this.botMeshes.entries()) {
      if (!aliveIds.has(id)) {
        this.botGroup.remove(bundle.group);
        this.botGroup.remove(bundle.xrayGroup);
        this.botMeshes.delete(id);
      }
    }

    // Sync active flash orbs
    const activeFlashIds = new Set<number>();
    for (const flash of round.flashes) {
      if (flash.popped) continue;
      activeFlashIds.add(flash.id);
      let mesh = this.flashMeshes.get(flash.id);
      if (!mesh) {
        mesh = new THREE.Mesh(
          this.flashGeo,
          new THREE.MeshBasicMaterial({ color: '#fff799' }),
        );
        this.flashMeshes.set(flash.id, mesh);
        this.fxGroup.add(mesh);
      }
      mesh.position.set(flash.position.x, flash.position.y, flash.position.z);
      mesh.scale.setScalar(1 + Math.sin(flash.age * 28) * 0.25);
    }
    for (const [id, mesh] of this.flashMeshes.entries()) {
      if (!activeFlashIds.has(id)) {
        this.fxGroup.remove(mesh);
        this.flashMeshes.delete(id);
      }
    }

    // Step tracer & impact lifetimes
    for (let i = this.tracers.length - 1; i >= 0; i--) {
      const tr = this.tracers[i];
      tr.life -= dt;
      if (tr.life <= 0) {
        this.fxGroup.remove(tr.line);
        tr.line.geometry.dispose();
        (tr.line.material as THREE.Material).dispose();
        this.tracers.splice(i, 1);
      } else {
        (tr.line.material as THREE.LineBasicMaterial).opacity = tr.life / tr.maxLife;
      }
    }
    for (let i = this.impacts.length - 1; i >= 0; i--) {
      const imp = this.impacts[i];
      imp.life -= dt;
      if (imp.life <= 0) {
        this.fxGroup.remove(imp.mesh);
        (imp.mesh.material as THREE.Material).dispose();
        this.impacts.splice(i, 1);
      } else {
        const ratio = imp.life / imp.maxLife;
        (imp.mesh.material as THREE.MeshBasicMaterial).opacity = ratio;
      }
    }

    this.renderer.render(this.scene, this.camera);
  }

  renderLobbyBackdrop(t: number): void {
    this.viewmodelRoot.visible = false;
    this.camera.position.set(Math.sin(t * 0.16) * 5.5, 2.9, 10.5 + Math.cos(t * 0.12) * 1.5);
    this.camera.lookAt(0, 1.6, -4);
    this.renderer.render(this.scene, this.camera);
  }

  private clearBotsAndFx(): void {
    for (const bundle of this.botMeshes.values()) {
      this.botGroup.remove(bundle.group);
      this.botGroup.remove(bundle.xrayGroup);
    }
    this.botMeshes.clear();
    for (const mesh of this.flashMeshes.values()) {
      this.fxGroup.remove(mesh);
    }
    this.flashMeshes.clear();
    for (const tr of this.tracers) this.fxGroup.remove(tr.line);
    this.tracers = [];
    for (const imp of this.impacts) this.fxGroup.remove(imp.mesh);
    this.impacts = [];
  }

  private clearGroup(group: THREE.Group): void {
    while (group.children.length > 0) {
      group.remove(group.children[0]);
    }
  }
}
