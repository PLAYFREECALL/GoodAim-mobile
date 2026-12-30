import * as THREE from 'three';
import type { HitZone } from '@sim/types';
import { AGENT_BONE, type CompactAgentRigData } from './openVaimLoader';

export interface SkinnedAgentRigInstance {
  rootBone: THREE.Bone;
  bones: THREE.Bone[];
  skeleton: THREE.Skeleton;
  bindLocalPositions: THREE.Vector3[];
  rifleGroup: THREE.Group;
  dispose: () => void;
}

export interface ArticulatedProceduralRig {
  root: THREE.Group;
  pelvis: THREE.Group;
  spine: THREE.Group;
  head: THREE.Group;
  leftHip: THREE.Group;
  leftKnee: THREE.Group;
  rightHip: THREE.Group;
  rightKnee: THREE.Group;
  leftShoulder: THREE.Group;
  rightShoulder: THREE.Group;
  rifleGroup: THREE.Group;
  xrayPelvis: THREE.Group;
}

export interface BotAnimState {
  age: number;
  seed: number;
  stridePhase: number;
  moveBlend: number;
  flinchTimer: number;
  flinchZone: HitZone;
  leanSide?: number;
  leanFwd?: number;
  stopDip?: number;
  crouchSmooth?: number;
}

export interface BotAnimInput {
  dt: number;
  velX: number;
  velZ: number;
  accelX?: number;
  accelZ?: number;
  crouchRatio?: number;
  yaw: number;
  hitFlashTimer: number;
  lastHitZone?: HitZone;
}

const TMP_WORLD_QUAT = new THREE.Quaternion();
const TMP_AIM_QUAT = new THREE.Quaternion();
const TMP_DESIRED_QUAT = new THREE.Quaternion();
const TMP_EULER = new THREE.Euler(0, 0, 0, 'YXZ');
const STRIDE_LENGTH_METERS = 0.72; // half-cycle distance per step for grounded feet

// Shared low-poly rifle geometries so dozens of bots share GPU buffers
let sharedRifleGeos: {
  receiver: THREE.BoxGeometry;
  barrel: THREE.CylinderGeometry;
  mag: THREE.BoxGeometry;
  stock: THREE.BoxGeometry;
  sight: THREE.BoxGeometry;
  matBody: THREE.MeshStandardMaterial;
  matDark: THREE.MeshStandardMaterial;
  matAccent: THREE.MeshStandardMaterial;
} | null = null;

function getSharedRifleAssets() {
  if (!sharedRifleGeos) {
    const barrel = new THREE.CylinderGeometry(0.014, 0.016, 0.42, 8);
    barrel.rotateX(Math.PI / 2);
    sharedRifleGeos = {
      receiver: new THREE.BoxGeometry(0.055, 0.095, 0.46),
      barrel,
      mag: new THREE.BoxGeometry(0.036, 0.14, 0.068),
      stock: new THREE.BoxGeometry(0.048, 0.085, 0.22),
      sight: new THREE.BoxGeometry(0.03, 0.032, 0.075),
      matBody: new THREE.MeshStandardMaterial({ color: '#2b3441', roughness: 0.42, metalness: 0.62 }),
      matDark: new THREE.MeshStandardMaterial({ color: '#141a22', roughness: 0.36, metalness: 0.78 }),
      matAccent: new THREE.MeshStandardMaterial({ color: '#ff4655', roughness: 0.4, metalness: 0.2 }),
    };
  }
  return sharedRifleGeos;
}

/**
 * Low-poly tactical rifle oriented along -Z (bot forward) with grip at origin.
 */
export function createBotRifleMesh(): THREE.Group {
  const a = getSharedRifleAssets();
  const g = new THREE.Group();

  const receiver = new THREE.Mesh(a.receiver, a.matBody);
  receiver.position.set(0, 0.02, -0.14);

  const barrel = new THREE.Mesh(a.barrel, a.matDark);
  barrel.position.set(0, 0.032, -0.44);

  const mag = new THREE.Mesh(a.mag, a.matDark);
  mag.position.set(0, -0.075, -0.16);
  mag.rotation.x = 0.25;

  const stock = new THREE.Mesh(a.stock, a.matDark);
  stock.position.set(0, 0.01, 0.17);

  const sight = new THREE.Mesh(a.sight, a.matAccent);
  sight.position.set(0, 0.082, -0.08);

  g.add(receiver, barrel, mag, stock, sight);
  return g;
}

/**
 * Instantiates a fresh 22-bone THREE.Skeleton for one 3P openVaim Agent bot.
 * All bones share character-space identity bind orientation (+X=left, +Y=up, -Z=forward)
 * so boneInverses are pure translations -P[b] and rest pose matches geometry 1:1.
 */
export function createSkinnedAgentRigInstance(
  rigData: CompactAgentRigData,
): SkinnedAgentRigInstance {
  const count = rigData.bindWorldPositions.length;
  const bones: THREE.Bone[] = [];
  const bindLocalPositions: THREE.Vector3[] = [];
  const boneInverses: THREE.Matrix4[] = [];

  for (let i = 0; i < count; i++) {
    const b = new THREE.Bone();
    const wp = rigData.bindWorldPositions[i];
    const parentIdx = rigData.parents[i];
    const localPos =
      parentIdx < 0 ? wp.clone() : wp.clone().sub(rigData.bindWorldPositions[parentIdx]);
    b.position.copy(localPos);
    b.quaternion.identity();
    bones.push(b);
    bindLocalPositions.push(localPos);
    boneInverses.push(new THREE.Matrix4().makeTranslation(-wp.x, -wp.y, -wp.z));
  }

  let rootBone = bones[0];
  for (let i = 0; i < count; i++) {
    const p = rigData.parents[i];
    if (p < 0) rootBone = bones[i];
    else bones[p].add(bones[i]);
  }
  rootBone.updateMatrixWorld(true);

  const skeleton = new THREE.Skeleton(bones, boneInverses);
  const rifleGroup = createBotRifleMesh();
  // Grip positioned cleanly inside the right hand palm
  rifleGroup.position.set(0, -0.02, -0.02);
  bones[AGENT_BONE.R_HAND].add(rifleGroup);

  return {
    rootBone,
    bones,
    skeleton,
    bindLocalPositions,
    rifleGroup,
    dispose: () => {
      skeleton.dispose();
    },
  };
}

/**
 * Updates animation state timers (stride phase, velocity blend, directional flinch).
 */
export function stepBotAnimState(state: BotAnimState, input: BotAnimInput): {
  speed: number;
  localFwd: number;
  localSide: number;
  leanSide: number;
  leanFwd: number;
  stopDip: number;
  crouch: number;
  flinchWeight: number;
} {
  const dt = Math.max(0, Math.min(0.05, input.dt));
  state.age += dt;

  // Trigger directional flinch impulse when bot takes a hit
  if (input.hitFlashTimer > 0.13 && state.flinchTimer <= 0.02) {
    state.flinchTimer = 0.18;
    state.flinchZone = input.lastHitZone ?? 'body';
  }
  if (state.flinchTimer > 0) {
    state.flinchTimer = Math.max(0, state.flinchTimer - dt);
  }
  const flinchWeight =
    state.flinchTimer > 0 ? Math.sin((state.flinchTimer / 0.18) * Math.PI) : 0;

  // Convert world velocity & acceleration into bot-local space (forward = -Z, left = +X)
  const fwdX = -Math.sin(input.yaw);
  const fwdZ = -Math.cos(input.yaw);
  const leftX = Math.cos(input.yaw);
  const leftZ = -Math.sin(input.yaw);
  const localFwd = input.velX * fwdX + input.velZ * fwdZ;
  const localSide = input.velX * leftX + input.velZ * leftZ;
  const speed = Math.hypot(input.velX, input.velZ);

  const ax = input.accelX ?? 0;
  const az = input.accelZ ?? 0;
  const localAccelFwd = ax * fwdX + az * fwdZ;
  const localAccelSide = ax * leftX + az * leftZ;

  const targetBlend = speed > 0.15 ? Math.min(1, speed / 3.8) : 0;
  state.moveBlend += (targetBlend - state.moveBlend) * Math.min(1, dt * 13);

  // Distance-synced stride phase prevents foot skating during accel/braking/tagging
  if (speed > 0.15) {
    state.stridePhase += (speed * dt * Math.PI) / STRIDE_LENGTH_METERS;
  }

  // Smooth inertia lean driven by BOTH sustained strafe velocity and sharp ADAD acceleration
  const targetLeanSide = THREE.MathUtils.clamp(-localSide * 0.022 - localAccelSide * 0.0042, -0.19, 0.19);
  const targetLeanFwd = THREE.MathUtils.clamp(localFwd * 0.014 + localAccelFwd * 0.0032, -0.14, 0.14);
  const leanSmooth = Math.min(1, dt * 14);
  const curLeanSide = state.leanSide ?? 0;
  const curLeanFwd = state.leanFwd ?? 0;
  state.leanSide = curLeanSide + (targetLeanSide - curLeanSide) * leanSmooth;
  state.leanFwd = curLeanFwd + (targetLeanFwd - curLeanFwd) * leanSmooth;

  // Counter-strafe braking knee dip when acceleration opposes current velocity
  const velDotAccel = input.velX * ax + input.velZ * az;
  const targetDip = speed > 0.8 && velDotAccel < -4.0 ? Math.min(0.065, -velDotAccel * 0.00055) : 0;
  const curDip = state.stopDip ?? 0;
  state.stopDip = curDip + (targetDip - curDip) * Math.min(1, dt * 16);

  // Smooth crouch transition matching hitscan.ts crouchDrop = 0.38m
  const targetCrouch = Math.max(0, Math.min(1, input.crouchRatio ?? 0));
  const curCrouch = state.crouchSmooth ?? 0;
  state.crouchSmooth = curCrouch + (targetCrouch - curCrouch) * Math.min(1, dt * 14);

  return {
    speed,
    localFwd,
    localSide,
    leanSide: state.leanSide,
    leanFwd: state.leanFwd,
    stopDip: state.stopDip,
    crouch: state.crouchSmooth,
    flinchWeight,
  };
}

/**
 * Drives the 22-bone skinned openVaim Agent into a grounded tactical combat stance
 * with velocity-synced leg stride, counter-strafe lean, rifle hold, breathing, and hit-flinch.
 */
export function animateSkinnedAgent(
  rig: SkinnedAgentRigInstance,
  state: BotAnimState,
  input: BotAnimInput,
): void {
  const { localFwd, localSide, leanSide, leanFwd, stopDip, crouch, flinchWeight } = stepBotAnimState(state, input);
  const b = rig.bones;
  const bp = rig.bindLocalPositions;

  // Reset local positions & rotations
  for (let i = 0; i < b.length; i++) {
    b[i].position.copy(bp[i]);
    b[i].rotation.set(0, 0, 0);
  }

  const move = state.moveBlend;
  const s = Math.sin(state.stridePhase);
  const c = Math.cos(state.stridePhase);
  const fwdDir = Math.abs(localFwd) > 0.35 ? Math.sign(localFwd) : 1;
  const sideNorm = THREE.MathUtils.clamp(localSide / 4.2, -1, 1);

  // Subtle idle breathing (adapted from openVaim agent_motion.cpp)
  const breath = Math.sin(state.age * 2.15 + state.seed);
  const idleSway = Math.sin(state.age * 1.05 + state.seed * 1.7);

  // 1. Pelvis / Splitter root height, crouch drop (0.38m hitbox sync), stop dip & stride bob
  const splitter = b[AGENT_BONE.SPLITTER];
  splitter.position.y += -0.028 + Math.abs(s) * 0.042 * move - stopDip - crouch * 0.36;
  splitter.position.x += idleSway * 0.01 * (1 - move * 0.6);

  // 2. Legs — athletic combat bend + stride cycle + crouch knee fold (knees ALWAYS <= 0!)
  const lHip = b[AGENT_BONE.L_HIP];
  const rHip = b[AGENT_BONE.R_HIP];
  const lKnee = b[AGENT_BONE.L_KNEE];
  const rKnee = b[AGENT_BONE.R_KNEE];
  const lFoot = b[AGENT_BONE.L_FOOT];
  const rFoot = b[AGENT_BONE.R_FOOT];

  const strafeAbs = Math.abs(sideNorm);
  const strideFwdWeight = 1 - strafeAbs * 0.45;
  const hipSwing = s * (0.64 * strideFwdWeight + 0.16) * fwdDir * move * (1 - crouch * 0.35);
  const dipBend = stopDip * 2.4 + crouch * 0.58;
  lHip.rotation.x = 0.14 + hipSwing + dipBend;
  rHip.rotation.x = 0.18 - hipSwing + dipBend * 0.92;

  // Lateral abduction for crisp side-to-side ADAD strafing
  lHip.rotation.z = move * (sideNorm * 0.28 * Math.max(0, c) + 0.04);
  rHip.rotation.z = move * (sideNorm * 0.28 * Math.max(0, -c) - 0.04);

  lKnee.rotation.x = -0.22 - dipBend * 1.45 - move * Math.max(0, -s * fwdDir) * 0.86;
  rKnee.rotation.x = -0.26 - dipBend * 1.35 - move * Math.max(0, s * fwdDir) * 0.86;
  lFoot.rotation.x = 0.08 + dipBend * 0.5 + move * Math.max(0, -s * fwdDir) * 0.34;
  rFoot.rotation.x = 0.08 + dipBend * 0.5 + move * Math.max(0, s * fwdDir) * 0.34;

  b[AGENT_BONE.PELVIS].rotation.y = s * 0.12 * move;

  // 3. Tactical upper torso blading + breathing + acceleration inertia lean
  const spine1 = b[AGENT_BONE.SPINE1];
  const spine2 = b[AGENT_BONE.SPINE2];
  const spine3 = b[AGENT_BONE.SPINE3];
  const spine4 = b[AGENT_BONE.SPINE4];
  const neck = b[AGENT_BONE.NECK];
  const head = b[AGENT_BONE.HEAD];

  spine1.rotation.set(0.06 + leanFwd + crouch * 0.16, -0.18, leanSide);
  spine2.rotation.set(0.03 + 0.014 * breath + leanFwd * 0.45, -0.1, leanSide * 0.42);
  spine3.rotation.set(0.016 * breath, -0.04, 0);
  spine4.rotation.set(-0.02, 0.02, 0);
  // Counter-rotate neck & head so eyes lock dead-center onto player
  neck.rotation.set(-0.04 - leanFwd * 0.4 - crouch * 0.08, 0.14, -leanSide * 0.35);
  head.rotation.set(-0.03 - 0.014 * breath - leanFwd * 0.35 - crouch * 0.06, 0.16, -leanSide * 0.25);

  // 4. Arms raised into realistic two-hand rifle hold
  const rClav = b[AGENT_BONE.R_CLAVICLE];
  const rSh = b[AGENT_BONE.R_SHOULDER];
  const rEl = b[AGENT_BONE.R_ELBOW];
  const rHand = b[AGENT_BONE.R_HAND];
  rClav.rotation.set(0.06, 0.1, 0);
  rSh.rotation.set(0.95 + s * 0.035 * move + 0.012 * breath, -0.12, 0.34);
  rEl.rotation.set(0.45, -0.16, 0.06);
  rHand.rotation.set(-0.18, 0.08, 0);

  const lClav = b[AGENT_BONE.L_CLAVICLE];
  const lSh = b[AGENT_BONE.L_SHOULDER];
  const lEl = b[AGENT_BONE.L_ELBOW];
  const lHand = b[AGENT_BONE.L_HAND];
  lClav.rotation.set(0.08, -0.16, 0);
  lSh.rotation.set(0.86 - s * 0.035 * move + 0.012 * breath, 0.24, -0.52);
  lEl.rotation.set(0.72, 0.44, -0.12);
  lHand.rotation.set(-0.16, -0.14, 0);

  // 5. Directional Hit-Flinch
  if (flinchWeight > 0.001) {
    const sideSign = Math.sin(state.seed * 7.3) >= 0 ? 1 : -1;
    if (state.flinchZone === 'head') {
      head.rotation.x += 0.45 * flinchWeight;
      neck.rotation.x += 0.2 * flinchWeight;
      spine3.rotation.x += 0.12 * flinchWeight;
    } else if (state.flinchZone === 'legs') {
      splitter.position.y -= 0.075 * flinchWeight;
      lKnee.rotation.x -= 0.32 * flinchWeight;
      rKnee.rotation.x -= 0.32 * flinchWeight;
    } else {
      spine2.rotation.x += 0.25 * flinchWeight;
      spine3.rotation.y += 0.22 * sideSign * flinchWeight;
      rSh.rotation.x -= 0.18 * flinchWeight;
    }
  }

  // Keep rifle barrel locked smoothly forward (-Z in bot local space) with ZERO allocations
  rig.rootBone.updateMatrixWorld(true);
  rHand.getWorldQuaternion(TMP_WORLD_QUAT);
  if (rig.rootBone.parent) {
    rig.rootBone.parent.getWorldQuaternion(TMP_DESIRED_QUAT);
  } else {
    TMP_DESIRED_QUAT.identity();
  }
  TMP_EULER.set(-0.02 + 0.02 * breath + (flinchWeight > 0 ? 0.14 * flinchWeight : 0), 0.02, 0);
  TMP_DESIRED_QUAT.multiply(TMP_AIM_QUAT.setFromEuler(TMP_EULER));
  rig.rifleGroup.quaternion.copy(TMP_WORLD_QUAT.invert().multiply(TMP_DESIRED_QUAT));
}

/**
 * Builds an articulated humanoid procedural bot (zero downloaded assets needed)
 * facing -Z with visor at +1.66m head height, bent elbows holding a 3D rifle,
 * and hinged hips/knees for full animated stride and death collapse.
 */
export function createArticulatedProceduralBot(
  headMat: THREE.MeshStandardMaterial,
  bodyMat: THREE.MeshStandardMaterial,
  outlineMat: THREE.MeshBasicMaterial,
  xrayMat: THREE.MeshBasicMaterial,
): ArticulatedProceduralRig {
  const root = new THREE.Group();
  const pelvis = new THREE.Group();
  pelvis.position.set(0, 0.92, 0);
  root.add(pelvis);

  const spine = new THREE.Group();
  spine.position.set(0, 0.04, 0);
  pelvis.add(spine);

  const torsoGeo = new THREE.BoxGeometry(0.44, 0.64, 0.26);
  const torsoHaloGeo = new THREE.BoxGeometry(0.49, 0.69, 0.31);
  const torso = new THREE.Mesh(torsoGeo, bodyMat);
  torso.position.set(0, 0.28, 0);
  const torsoHalo = new THREE.Mesh(torsoHaloGeo, outlineMat);
  torsoHalo.position.set(0, 0.28, 0);
  spine.add(torso, torsoHalo);

  // Head pivot centered so sphere sits at exact y = 1.66m when standing
  const head = new THREE.Group();
  head.position.set(0, 0.7, 0);
  const headGeo = new THREE.SphereGeometry(0.135, 16, 14);
  const headHaloGeo = new THREE.SphereGeometry(0.155, 14, 12);
  const headMesh = new THREE.Mesh(headGeo, headMat);
  const headHalo = new THREE.Mesh(headHaloGeo, outlineMat);
  const visorMat = new THREE.MeshBasicMaterial({ color: '#38bdf8' });
  const visor = new THREE.Mesh(new THREE.BoxGeometry(0.19, 0.055, 0.07), visorMat);
  visor.position.set(0, 0.01, -0.125); // Facing -Z (forward toward player!)
  head.add(headMesh, headHalo, visor);
  spine.add(head);

  // Arms
  const upperArmGeo = new THREE.BoxGeometry(0.12, 0.32, 0.13);
  const foreArmGeo = new THREE.BoxGeometry(0.1, 0.28, 0.11);

  const leftShoulder = new THREE.Group();
  leftShoulder.position.set(0.28, 0.52, 0);
  const lUpper = new THREE.Mesh(upperArmGeo, bodyMat);
  lUpper.position.set(0, -0.15, 0);
  const lFore = new THREE.Mesh(foreArmGeo, bodyMat);
  lFore.position.set(-0.08, -0.26, -0.16);
  lFore.rotation.set(1.25, -0.35, 0);
  leftShoulder.add(lUpper, lFore);
  spine.add(leftShoulder);

  const rightShoulder = new THREE.Group();
  rightShoulder.position.set(-0.28, 0.52, 0);
  const rUpper = new THREE.Mesh(upperArmGeo, bodyMat);
  rUpper.position.set(0, -0.15, 0);
  const rFore = new THREE.Mesh(foreArmGeo, bodyMat);
  rFore.position.set(0.06, -0.24, -0.18);
  rFore.rotation.set(1.4, 0.2, 0);
  const rifleGroup = createBotRifleMesh();
  rifleGroup.position.set(0.12, -0.24, -0.28);
  rightShoulder.add(rUpper, rFore, rifleGroup);
  spine.add(rightShoulder);

  // Articulated legs (thigh -> knee -> shin)
  const thighGeo = new THREE.BoxGeometry(0.16, 0.44, 0.18);
  const shinGeo = new THREE.BoxGeometry(0.14, 0.44, 0.16);
  const bootGeo = new THREE.BoxGeometry(0.15, 0.1, 0.24);

  const leftHip = new THREE.Group();
  leftHip.position.set(0.12, -0.02, 0);
  const lThigh = new THREE.Mesh(thighGeo, bodyMat);
  lThigh.position.set(0, -0.22, 0);
  const leftKnee = new THREE.Group();
  leftKnee.position.set(0, -0.44, 0);
  const lShin = new THREE.Mesh(shinGeo, bodyMat);
  lShin.position.set(0, -0.22, 0);
  const lBoot = new THREE.Mesh(bootGeo, bodyMat);
  lBoot.position.set(0, -0.42, -0.04);
  leftKnee.add(lShin, lBoot);
  leftHip.add(lThigh, leftKnee);
  pelvis.add(leftHip);

  const rightHip = new THREE.Group();
  rightHip.position.set(-0.12, -0.02, 0);
  const rThigh = new THREE.Mesh(thighGeo, bodyMat);
  rThigh.position.set(0, -0.22, 0);
  const rightKnee = new THREE.Group();
  rightKnee.position.set(0, -0.44, 0);
  const rShin = new THREE.Mesh(shinGeo, bodyMat);
  rShin.position.set(0, -0.22, 0);
  const rBoot = new THREE.Mesh(bootGeo, bodyMat);
  rBoot.position.set(0, -0.42, -0.04);
  rightKnee.add(rShin, rBoot);
  rightHip.add(rThigh, rightKnee);
  pelvis.add(rightHip);

  // Matching X-Ray silhouette
  const xrayPelvis = new THREE.Group();
  const xHead = new THREE.Mesh(headGeo, xrayMat);
  xHead.position.set(0, 1.66, 0);
  const xTorso = new THREE.Mesh(torsoGeo, xrayMat);
  xTorso.position.set(0, 1.24, 0);
  xrayPelvis.add(xHead, xTorso);

  return {
    root,
    pelvis,
    spine,
    head,
    leftHip,
    leftKnee,
    rightHip,
    rightKnee,
    leftShoulder,
    rightShoulder,
    rifleGroup,
    xrayPelvis,
  };
}

export function animateProceduralBot(
  rig: ArticulatedProceduralRig,
  state: BotAnimState,
  input: BotAnimInput,
): void {
  const { localFwd, localSide, leanSide, leanFwd, stopDip, crouch, flinchWeight } = stepBotAnimState(state, input);
  const move = state.moveBlend;
  const s = Math.sin(state.stridePhase);
  const fwdDir = Math.abs(localFwd) > 0.35 ? Math.sign(localFwd) : 1;
  const breath = Math.sin(state.age * 2.15 + state.seed);
  const dipBend = stopDip * 2.4 + crouch * 0.56;

  rig.pelvis.position.set(0, 0.9 + Math.abs(s) * 0.04 * move - stopDip - crouch * 0.36, 0);
  rig.pelvis.rotation.set(0, s * 0.1 * move, 0);

  rig.spine.rotation.set(0.04 + 0.018 * breath + leanFwd + crouch * 0.14, -0.12, leanSide);
  rig.head.rotation.set(-0.02 - 0.016 * breath - leanFwd * 0.35 - crouch * 0.08, 0.12, -leanSide * 0.3);

  const swing = s * 0.56 * fwdDir * move * (1 - crouch * 0.3);
  rig.leftHip.rotation.set(0.1 + swing + dipBend, 0, move * (localSide > 0.4 ? 0.14 : 0.03));
  rig.rightHip.rotation.set(0.14 - swing + dipBend * 0.92, 0, move * (localSide < -0.4 ? -0.14 : -0.03));
  rig.leftKnee.rotation.set(-0.18 - dipBend * 1.4 - move * Math.max(0, -s * fwdDir) * 0.72, 0, 0);
  rig.rightKnee.rotation.set(-0.22 - dipBend * 1.3 - move * Math.max(0, s * fwdDir) * 0.72, 0, 0);

  rig.rightShoulder.rotation.set(0.88 + s * 0.04 * move, -0.08, 0.12);
  rig.leftShoulder.rotation.set(0.8 - s * 0.04 * move, 0.25, -0.25);

  if (flinchWeight > 0.001) {
    if (state.flinchZone === 'head') {
      rig.head.rotation.x += 0.48 * flinchWeight;
      rig.spine.rotation.x += 0.15 * flinchWeight;
    } else if (state.flinchZone === 'legs') {
      rig.pelvis.position.y -= 0.08 * flinchWeight;
      rig.leftKnee.rotation.x -= 0.35 * flinchWeight;
      rig.rightKnee.rotation.x -= 0.35 * flinchWeight;
    } else {
      rig.spine.rotation.x += 0.28 * flinchWeight;
    }
  }
}

/**
 * Smooth 0.48s death collapse animation for both skinned openVaim Agents and procedural bots.
 */
export function animateDeathCollapse(
  skinned: SkinnedAgentRigInstance | null,
  proc: ArticulatedProceduralRig | null,
  mat: THREE.Material,
  progress01: number,
  seed: number,
): void {
  const p = 1 - Math.pow(1 - Math.max(0, Math.min(1, progress01)), 2.2);
  const fallDir = Math.sin(seed * 5.7) >= 0 ? 1 : -1;

  if (skinned) {
    const b = skinned.bones;
    b[AGENT_BONE.SPLITTER].rotation.x = 1.48 * p;
    b[AGENT_BONE.SPLITTER].rotation.z = 0.22 * fallDir * p;
    b[AGENT_BONE.SPLITTER].position.y = Math.max(0.16, skinned.bindLocalPositions[0].y * (1 - 0.8 * p));
    b[AGENT_BONE.L_KNEE].rotation.x = -0.78 * p;
    b[AGENT_BONE.R_KNEE].rotation.x = -0.62 * p;
    b[AGENT_BONE.L_SHOULDER].rotation.set(0.3 * (1 - p), 0, 0.85 * p);
    b[AGENT_BONE.R_SHOULDER].rotation.set(0.25 * (1 - p), 0, -0.78 * p);
    b[AGENT_BONE.HEAD].rotation.x = 0.35 * p;
  } else if (proc) {
    proc.pelvis.rotation.x = 1.48 * p;
    proc.pelvis.rotation.z = 0.2 * fallDir * p;
    proc.pelvis.position.y = 0.92 * (1 - 0.8 * p);
    proc.leftKnee.rotation.x = -0.7 * p;
    proc.rightKnee.rotation.x = -0.58 * p;
    proc.rightShoulder.rotation.z = -0.65 * p;
    proc.leftShoulder.rotation.z = 0.65 * p;
  }

  if (progress01 > 0.62) {
    const fade = Math.max(0, 1 - (progress01 - 0.62) / 0.38);
    mat.transparent = true;
    mat.opacity = fade;
  }
}
