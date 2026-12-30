import * as THREE from 'three';
import {
  OPENVAIM_PLAYER_ARMS,
  type OpenVaimAgentAssetSpec,
  type OpenVaimWeaponAssetSpec,
  type PlayableAgentId,
} from './openVaimCatalog';
import type { AssetPackStore } from '@state/assetPackStore';

export interface OpenVaimSkeletonSpec {
  names: string[];
  parents: number[];
  t: number[];
  q: number[];
}

export interface OpenVaimMeshGroupSpec {
  start: number;
  count: number;
  materialIndex: number;
}

export interface OpenVaimMeshSpec {
  verts: number;
  tris: number;
  skeleton?: OpenVaimSkeletonSpec;
  texture?: string;
  groups?: OpenVaimMeshGroupSpec[];
  tangentOffset?: number;
}

export interface OpenVaimAnimSpec {
  rig: 'arms' | 'gun';
  frames: number;
  duration: number;
  sampleDuration?: number;
  format?: string;
  bones: (number | string)[];
}

export interface OpenVaimSkinMaterialSpec {
  name?: string;
  baseColorFactor?: number[];
  materialMaps?: {
    map?: string | null;
    normalMap?: string | null;
    aoMap?: string | null;
    roughnessMap?: string | null;
    metalnessMap?: string | null;
  };
  alphaMode?: string;
  alphaCutoff?: number;
  doubleSided?: boolean;
}

export interface OpenVaimViewmodelManifest {
  toViewQuat: [number, number, number, number];
  camera: [number, number, number];
  attach: { bone: string; q: [number, number, number, number] };
  gun: OpenVaimMeshSpec;
  arms: OpenVaimMeshSpec;
  magazine?: OpenVaimMeshSpec;
  silencer?: OpenVaimMeshSpec;
  scope?: OpenVaimMeshSpec;
  optic?: OpenVaimMeshSpec;
  skinMaterials?: OpenVaimSkinMaterialSpec[];
  anims: Record<string, OpenVaimAnimSpec>;
  offsets: Record<string, [number, number]>;
}

interface BuiltRig {
  root: THREE.Bone;
  bones: THREE.Bone[];
  index: Map<string, number>;
  bindPos: THREE.Vector3[];
  bindQuat: THREE.Quaternion[];
}

interface DecodedClip {
  rig: 'arms' | 'gun';
  bones: number[];
  frames: number;
  duration: number;
  stride: number;
  values: Float32Array;
}

export interface ViewmodelAnimInput {
  dt: number;
  moveSpeed: number;
  grounded: boolean;
  reloading: boolean;
  reloadProgress: number;
  ads: boolean;
}

export interface LoadedOpenVaimViewmodel {
  root: THREE.Group;
  muzzleBone: THREE.Bone | null;
  triggerFire: () => void;
  update: (input: ViewmodelAnimInput) => void;
  dispose: () => void;
}

export const COMPACT_AGENT_UE_BONES = [
  2, 3, 4, 5, 6, 7, 8, 22, 23, 24, 25, 48, 49, 50, 51, 84, 87, 88, 90, 95, 96, 98,
] as const;

export const COMPACT_AGENT_PARENTS = [
  -1, 0, 1, 2, 3, 4, 5, 4, 7, 8, 9, 4, 11, 12, 13, 0, 15, 16, 17, 15, 19, 20,
] as const;

export const AGENT_BONE = {
  SPLITTER: 0,
  SPINE1: 1,
  SPINE2: 2,
  SPINE3: 3,
  SPINE4: 4,
  NECK: 5,
  HEAD: 6,
  L_CLAVICLE: 7,
  L_SHOULDER: 8,
  L_ELBOW: 9,
  L_HAND: 10,
  R_CLAVICLE: 11,
  R_SHOULDER: 12,
  R_ELBOW: 13,
  R_HAND: 14,
  PELVIS: 15,
  L_HIP: 16,
  L_KNEE: 17,
  L_FOOT: 18,
  R_HIP: 19,
  R_KNEE: 20,
  R_FOOT: 21,
} as const;

const UE_TO_COMPACT_BONE = new Uint8Array(256);
for (let i = 0; i < COMPACT_AGENT_UE_BONES.length; i++) {
  UE_TO_COMPACT_BONE[COMPACT_AGENT_UE_BONES[i]] = i;
}

export interface CompactAgentRigData {
  bindWorldPositions: THREE.Vector3[];
  parents: readonly number[];
}

export interface LoadedOpenVaimAgent {
  id: string;
  geometry: THREE.BufferGeometry;
  rig: CompactAgentRigData | null;
  albedoTex: THREE.Texture;
  ormTex: THREE.Texture | null;
  dispose: () => void;
}

const TMP_POS_A = new THREE.Vector3();
const TMP_POS_B = new THREE.Vector3();
const TMP_QUAT_A = new THREE.Quaternion();
const TMP_QUAT_B = new THREE.Quaternion();
const TMP_QUAT_OUT = new THREE.Quaternion();

function alignedSlice(buf: ArrayBuffer, offset: number, byteLen: number): ArrayBuffer {
  return buf.slice(offset, offset + byteLen);
}

/**
 * Decodes an openVaim 1P Viewmodel mesh section (Struct-of-Arrays float32 pos/nrm/uv + uint8 skin + uint16 idx).
 */
export function decodeViewmodelMeshGeometry(
  bin: ArrayBuffer,
  sectionOffset: number,
  sectionLength: number,
  spec: OpenVaimMeshSpec,
): THREE.BufferGeometry {
  const verts = spec.verts;
  const tris = spec.tris;
  const needed = verts * 40 + tris * 6;
  if (sectionOffset < 0 || sectionOffset + needed > bin.byteLength || needed > sectionLength + 8) {
    throw new Error(`Invalid viewmodel mesh section (verts=${verts}, tris=${tris})`);
  }

  const slice = alignedSlice(bin, sectionOffset, needed);
  let cursor = 0;
  const positions = new Float32Array(slice, cursor, verts * 3);
  cursor += verts * 12;
  const normals = new Float32Array(slice, cursor, verts * 3);
  cursor += verts * 12;
  const uvs = new Float32Array(slice, cursor, verts * 2);
  cursor += verts * 8;
  const jointsRaw = new Uint8Array(slice, cursor, verts * 4);
  cursor += verts * 4;
  const weightsRaw = new Uint8Array(slice, cursor, verts * 4);
  cursor += verts * 4;
  const indices = new Uint16Array(slice, cursor, tris * 3);

  const weights = new Float32Array(verts * 4);
  for (let i = 0; i < weights.length; i++) {
    weights[i] = weightsRaw[i] / 255;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(new Uint16Array(jointsRaw), 4));
  geo.setAttribute('skinWeight', new THREE.BufferAttribute(weights, 4));
  geo.setIndex(new THREE.BufferAttribute(indices, 1));

  if (spec.groups && spec.groups.length > 0) {
    for (const g of spec.groups) {
      geo.addGroup(g.start, g.count, g.materialIndex);
    }
  }
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Decodes an openVaim 3P Agent `.bin` file (quantized int16 pos /10, int8 nrm /127, uint16 uv /65535, uint16 idx)
 * directly into Three.js Y-up meters facing +Z with feet on y=0.
 */
export function decodeOpenVaimAgentGeometry(
  spec: Pick<OpenVaimAgentAssetSpec, 'verts' | 'tris' | 'layout'>,
  bin: ArrayBuffer,
): THREE.BufferGeometry {
  const { verts, tris, layout } = spec;
  if (layout[5] + tris * 6 > bin.byteLength) {
    throw new Error(`Truncated agent binary (verts=${verts}, tris=${tris})`);
  }

  const view = new DataView(bin);
  const positions = new Float32Array(verts * 3);
  const normals = new Float32Array(verts * 3);
  const uvs = new Float32Array(verts * 2);
  const indices = new Uint16Array(tris * 3);

  const posOff = layout[0];
  const nrmOff = layout[1];
  const uvOff = layout[2];
  const jntOff = layout[3];
  const wgtOff = layout[4];
  const idxOff = layout[5];

  let minY = Infinity;
  let maxY = -Infinity;
  for (let i = 0; i < verts; i++) {
    // UE space: cm, Z-up, -X front, -Y right -> Three.js: m, Y-up, +Z front, +X right
    const ux = view.getInt16(posOff + i * 6, true) / 10;
    const uy = view.getInt16(posOff + i * 6 + 2, true) / 10;
    const uz = view.getInt16(posOff + i * 6 + 4, true) / 10;

    const tx = -uy * 0.01;
    const ty = uz * 0.01;
    const tz = -ux * 0.01;
    if (ty < minY) minY = ty;
    if (ty > maxY) maxY = ty;

    positions[i * 3] = tx;
    positions[i * 3 + 1] = ty;
    positions[i * 3 + 2] = tz;

    const nx = view.getInt8(nrmOff + i * 3) / 127;
    const ny = view.getInt8(nrmOff + i * 3 + 1) / 127;
    const nz = view.getInt8(nrmOff + i * 3 + 2) / 127;
    const nLen = Math.hypot(-ny, nz, -nx) || 1;
    normals[i * 3] = -ny / nLen;
    normals[i * 3 + 1] = nz / nLen;
    normals[i * 3 + 2] = -nx / nLen;

    uvs[i * 2] = view.getUint16(uvOff + i * 4, true) / 65535;
    uvs[i * 2 + 1] = view.getUint16(uvOff + i * 4 + 2, true) / 65535;
  }

  // Ground feet cleanly at y = 0
  if (Number.isFinite(minY) && Math.abs(minY) > 0.001) {
    for (let i = 0; i < verts; i++) {
      positions[i * 3 + 1] -= minY;
    }
    maxY -= minY;
  }

  // Align real 3P Agent head bone (bone index 8 = "Head") to exact hitbox head center (1.66m).
  // Raw UE models are ~2.09-2.13m tall (head at ~1.96m), which would misalign headshots onto the chest!
  let normScale = 1;
  if (maxY > 1.88 && wgtOff + verts * 4 <= bin.byteLength) {
    let headSumY = 0;
    let headCount = 0;
    for (let i = 0; i < verts; i++) {
      const py = positions[i * 3 + 1];
      if (py < 1.75) continue; // exclude long hair/ponytail strands hanging below the neck
      let maxW = 0;
      let maxB = 0;
      for (let k = 0; k < 4; k++) {
        const w = view.getUint8(wgtOff + i * 4 + k);
        if (w > maxW) {
          maxW = w;
          maxB = view.getUint8(jntOff + i * 4 + k);
        }
      }
      if (maxB === 8 && maxW >= 120) {
        headSumY += py;
        headCount++;
      }
    }
    const rawHeadCenter = headCount >= 12 ? headSumY / headCount : maxY * 0.925;
    normScale = Math.max(0.76, Math.min(0.95, 1.66 / rawHeadCenter));
    for (let i = 0; i < verts * 3; i++) {
      positions[i] *= normScale;
    }
  }

  // Remap UE bone indices (0..116) into compact 22-bone humanoid rig (0..21)
  const skinIndices = new Uint16Array(verts * 4);
  const skinWeights = new Float32Array(verts * 4);
  if (jntOff + verts * 4 <= bin.byteLength && wgtOff + verts * 4 <= bin.byteLength) {
    for (let i = 0; i < verts; i++) {
      const base = i * 4;
      let wSum = 0;
      for (let k = 0; k < 4; k++) {
        const rawB = view.getUint8(jntOff + base + k);
        const rawW = view.getUint8(wgtOff + base + k);
        skinIndices[base + k] = UE_TO_COMPACT_BONE[rawB];
        skinWeights[base + k] = rawW;
        wSum += rawW;
      }
      if (wSum > 0) {
        const inv = 1 / wSum;
        skinWeights[base] *= inv;
        skinWeights[base + 1] *= inv;
        skinWeights[base + 2] *= inv;
        skinWeights[base + 3] *= inv;
      } else {
        skinIndices[base] = AGENT_BONE.SPLITTER;
        skinWeights[base] = 1;
      }
    }
  } else {
    for (let i = 0; i < verts; i++) {
      skinIndices[i * 4] = AGENT_BONE.SPLITTER;
      skinWeights[i * 4] = 1;
    }
  }
  void normScale;

  for (let i = 0; i < tris * 3; i += 3) {
    const a = view.getUint16(idxOff + i * 2, true);
    const b = view.getUint16(idxOff + (i + 1) * 2, true);
    const c = view.getUint16(idxOff + (i + 2) * 2, true);
    indices[i] = a;
    indices[i + 1] = c;
    indices[i + 2] = b;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinIndices, 4));
  geo.setAttribute('skinWeight', new THREE.BufferAttribute(skinWeights, 4));
  geo.setIndex(new THREE.BufferAttribute(indices, 1));
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Extracts exact 22-bone character-space rest positions from an openVaim 3P Agent `.bin`
 * inverse-bind matrix table (`layout[6]`), transformed identically to `decodeOpenVaimAgentGeometry`.
 */
export function decodeOpenVaimAgentRig(
  spec: Pick<OpenVaimAgentAssetSpec, 'verts' | 'tris' | 'layout'>,
  bin: ArrayBuffer,
): CompactAgentRigData | null {
  const { verts, layout } = spec;
  const invOff = layout[6];
  if (invOff === undefined || invOff + 117 * 64 > bin.byteLength) return null;

  const view = new DataView(bin);
  const posOff = layout[0];
  const jntOff = layout[3];
  const wgtOff = layout[4];

  let minY = Infinity;
  let maxY = -Infinity;
  const rawYs = new Float32Array(verts);
  for (let i = 0; i < verts; i++) {
    const uz = view.getInt16(posOff + i * 6 + 4, true) / 10;
    const ty = uz * 0.01;
    rawYs[i] = ty;
    if (ty < minY) minY = ty;
    if (ty > maxY) maxY = ty;
  }
  const groundShift = Number.isFinite(minY) && Math.abs(minY) > 0.001 ? minY : 0;
  maxY -= groundShift;

  let normScale = 1;
  if (maxY > 1.88 && wgtOff + verts * 4 <= bin.byteLength) {
    let headSumY = 0;
    let headCount = 0;
    for (let i = 0; i < verts; i++) {
      const py = rawYs[i] - groundShift;
      if (py < 1.75) continue;
      let maxW = 0;
      let maxB = 0;
      for (let k = 0; k < 4; k++) {
        const w = view.getUint8(wgtOff + i * 4 + k);
        if (w > maxW) {
          maxW = w;
          maxB = view.getUint8(jntOff + i * 4 + k);
        }
      }
      if (maxB === 8 && maxW >= 120) {
        headSumY += py;
        headCount++;
      }
    }
    const rawHeadCenter = headCount >= 12 ? headSumY / headCount : maxY * 0.925;
    normScale = Math.max(0.76, Math.min(0.95, 1.66 / rawHeadCenter));
  }

  const bindWorldPositions: THREE.Vector3[] = [];
  for (let i = 0; i < COMPACT_AGENT_UE_BONES.length; i++) {
    const ueBone = COMPACT_AGENT_UE_BONES[i];
    const base = invOff + ueBone * 64;
    // Column-major orthonormal inverse bind matrix: R^T * (-p) = t -> p = -R^T * t
    const m0 = view.getFloat32(base + 0, true);
    const m1 = view.getFloat32(base + 4, true);
    const m2 = view.getFloat32(base + 8, true);
    const m4 = view.getFloat32(base + 16, true);
    const m5 = view.getFloat32(base + 20, true);
    const m6 = view.getFloat32(base + 24, true);
    const m8 = view.getFloat32(base + 32, true);
    const m9 = view.getFloat32(base + 36, true);
    const m10 = view.getFloat32(base + 40, true);
    const tx = view.getFloat32(base + 48, true);
    const ty = view.getFloat32(base + 52, true);
    const tz = view.getFloat32(base + 56, true);

    const px = -(m0 * tx + m1 * ty + m2 * tz);
    const py = -(m4 * tx + m5 * ty + m6 * tz);
    const pz = -(m8 * tx + m9 * ty + m10 * tz);

    bindWorldPositions.push(
      new THREE.Vector3(
        -py * 0.01 * normScale,
        (pz * 0.01 - groundShift) * normScale,
        -px * 0.01 * normScale,
      ),
    );
  }

  return {
    bindWorldPositions,
    parents: COMPACT_AGENT_PARENTS,
  };
}

function buildRig(skel: OpenVaimSkeletonSpec): BuiltRig {
  const bones: THREE.Bone[] = [];
  const bindPos: THREE.Vector3[] = [];
  const bindQuat: THREE.Quaternion[] = [];
  const index = new Map<string, number>();

  for (let i = 0; i < skel.names.length; i++) {
    const b = new THREE.Bone();
    b.name = skel.names[i];
    const p = new THREE.Vector3(skel.t[i * 3], skel.t[i * 3 + 1], skel.t[i * 3 + 2]);
    const q = new THREE.Quaternion(
      skel.q[i * 4],
      skel.q[i * 4 + 1],
      skel.q[i * 4 + 2],
      skel.q[i * 4 + 3],
    ).normalize();
    b.position.copy(p);
    b.quaternion.copy(q);
    bones.push(b);
    bindPos.push(p);
    bindQuat.push(q);
    index.set(b.name, i);
  }

  let root = bones[0];
  for (let i = 0; i < bones.length; i++) {
    const parent = skel.parents[i];
    if (parent < 0) root = bones[i];
    else bones[parent].add(bones[i]);
  }
  // Crucial: compute bind-pose world matrices in local rig space before THREE.Skeleton computes inverses!
  root.updateMatrixWorld(true);
  return { root, bones, index, bindPos, bindQuat };
}

function resetRigToBind(rig: BuiltRig): void {
  for (let i = 0; i < rig.bones.length; i++) {
    rig.bones[i].position.copy(rig.bindPos[i]);
    rig.bones[i].quaternion.copy(rig.bindQuat[i]);
  }
}

function decodeClip(
  name: string,
  spec: OpenVaimAnimSpec,
  manifest: OpenVaimViewmodelManifest,
  bin: ArrayBuffer,
  rig: BuiltRig,
): DecodedClip | null {
  const range = manifest.offsets[`${name}.anim`];
  if (!range) return null;
  const stride = spec.format === 'trs32' ? 10 : 7;
  const bones = spec.bones.map((b) => (typeof b === 'string' ? (rig.index.get(b) ?? -1) : b));
  const totalFloats = spec.frames * bones.length * stride;
  if (totalFloats <= 0 || range[0] + totalFloats * 4 > bin.byteLength) return null;

  const slice = alignedSlice(bin, range[0], totalFloats * 4);
  return {
    rig: spec.rig,
    bones,
    frames: spec.frames,
    duration: spec.sampleDuration ?? spec.duration,
    stride,
    values: new Float32Array(slice),
  };
}

function sampleClipOntoRig(
  clip: DecodedClip,
  timeSec: number,
  loop: boolean,
  rig: BuiltRig,
  blend = 1,
): void {
  if (clip.frames < 1 || clip.bones.length === 0) return;
  const dur = Math.max(0.001, clip.duration);
  const t = loop ? ((timeSec % dur) + dur) % dur : Math.max(0, Math.min(dur, timeSec));
  const f = clip.frames > 1 ? (t / dur) * (clip.frames - 1) : 0;
  const a = Math.min(clip.frames - 1, Math.floor(f));
  const b = Math.min(clip.frames - 1, a + 1);
  const alpha = f - a;

  const stride = clip.stride;
  const boneCount = clip.bones.length;
  const vals = clip.values;

  for (let i = 0; i < boneCount; i++) {
    const bi = clip.bones[i];
    if (bi < 0 || bi >= rig.bones.length) continue;
    const bone = rig.bones[bi];
    const offA = (a * boneCount + i) * stride;
    const offB = (b * boneCount + i) * stride;

    TMP_POS_A.set(vals[offA], vals[offA + 1], vals[offA + 2]);
    TMP_POS_B.set(vals[offB], vals[offB + 1], vals[offB + 2]);
    TMP_POS_A.lerp(TMP_POS_B, alpha);

    TMP_QUAT_A.set(vals[offA + 3], vals[offA + 4], vals[offA + 5], vals[offA + 6]).normalize();
    TMP_QUAT_B.set(vals[offB + 3], vals[offB + 4], vals[offB + 5], vals[offB + 6]).normalize();
    TMP_QUAT_OUT.copy(TMP_QUAT_A).slerp(TMP_QUAT_B, alpha);

    if (blend >= 0.999) {
      bone.position.copy(TMP_POS_A);
      bone.quaternion.copy(TMP_QUAT_OUT);
    } else {
      bone.position.lerp(TMP_POS_A, blend);
      bone.quaternion.slerp(TMP_QUAT_OUT, blend);
    }
  }
}

export async function loadTextureFromBytes(
  bytes: ArrayBuffer,
  contentType: string,
  srgb: boolean,
): Promise<THREE.Texture> {
  const blob = new Blob([bytes], { type: contentType });
  const url = URL.createObjectURL(blob);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Failed to decode texture image'));
      el.src = url;
    });
    const tex = new THREE.Texture(img);
    tex.flipY = false;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    tex.needsUpdate = true;
    return tex;
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function loadOpenVaimViewmodel(
  spec: OpenVaimWeaponAssetSpec,
  store: AssetPackStore,
  selectedAgent: PlayableAgentId = 'jett',
): Promise<LoadedOpenVaimViewmodel | null> {
  const manifest = await store.getJson<OpenVaimViewmodelManifest>(spec.jsonKey);
  const binRec = await store.getFile(spec.binKey);
  if (!manifest || !binRec) return null;

  const bin = binRec.bytes;
  const loadedTextures: THREE.Texture[] = [];
  const loadedGeos: THREE.BufferGeometry[] = [];
  const loadedMats: THREE.Material[] = [];

  const getTex = async (fileName: string | null | undefined, srgb = true): Promise<THREE.Texture | null> => {
    if (!fileName) return null;
    const key = fileName.includes('/') ? fileName : `viewmodel/${fileName}`;
    const rec = await store.getFile(key);
    if (!rec) return null;
    try {
      const tex = await loadTextureFromBytes(rec.bytes, rec.contentType, srgb);
      loadedTextures.push(tex);
      return tex;
    } catch {
      return null;
    }
  };

  // Root transform matching openVaim Three.js viewer (`DXHU7cEs.js`)
  const root = new THREE.Group();
  const toViewQuat = new THREE.Quaternion(...manifest.toViewQuat);
  root.quaternion.copy(toViewQuat);
  root.scale.setScalar(0.01);
  root.position
    .set(...manifest.camera)
    .applyQuaternion(toViewQuat)
    .multiplyScalar(0.01)
    .negate();

  // Check if the selected Agent's custom 1P arms mesh + texture are installed in IndexedDB
  let armsSpec = manifest.arms;
  let armsBin = bin;
  let armsOffset = manifest.offsets['arms.mesh'][0];
  let armsLength = manifest.offsets['arms.mesh'][1];
  let armsTexKey: string = manifest.arms.texture ?? 'arms.png';

  const customArms = OPENVAIM_PLAYER_ARMS[selectedAgent];
  if (customArms && store.hasAgentArms(selectedAgent)) {
    const customJson = await store.getJson<{ arms?: OpenVaimMeshSpec }>(customArms.jsonKey);
    const customBin = await store.getFile(customArms.binKey);
    if (customJson?.arms?.skeleton && customBin) {
      armsSpec = customJson.arms;
      armsBin = customBin.bytes;
      armsOffset = 0;
      armsLength = customBin.bytes.byteLength;
      armsTexKey = customArms.textureKey;
    }
  }

  // Arms rig & SkinnedMesh (compute skeleton inverses BEFORE attaching under root transform)
  const armsRig = buildRig(armsSpec.skeleton!);
  const armsSkeleton = new THREE.Skeleton(armsRig.bones);
  const armsTex = await getTex(armsTexKey, true);
  const armsMat = new THREE.MeshStandardMaterial({
    map: armsTex ?? undefined,
    color: armsTex ? '#ffffff' : customArms?.gloveColor ?? '#3a4654',
    roughness: 0.78,
    metalness: 0.08,
    side: THREE.DoubleSide,
  });
  loadedMats.push(armsMat);

  const armsGeo = decodeViewmodelMeshGeometry(armsBin, armsOffset, armsLength, armsSpec);
  loadedGeos.push(armsGeo);
  const armsMesh = new THREE.SkinnedMesh(armsGeo, armsMat);
  armsMesh.frustumCulled = false;
  root.add(armsRig.root);
  root.add(armsMesh);
  armsMesh.bind(armsSkeleton, new THREE.Matrix4());

  // Weapon materials (handles both multi-material `skinMaterials` like default-vandal and single-texture guns)
  let weaponMat: THREE.Material | THREE.Material[];
  if (manifest.skinMaterials && manifest.skinMaterials.length > 0) {
    const mats: THREE.Material[] = [];
    for (const sm of manifest.skinMaterials) {
      const mapTex = await getTex(sm.materialMaps?.map, true);
      const isTransparent = sm.alphaMode === 'MASK' && (sm.baseColorFactor?.[3] ?? 1) === 0;
      const m = new THREE.MeshStandardMaterial({
        map: mapTex ?? undefined,
        color: mapTex ? '#ffffff' : '#4a5565',
        emissive: mapTex ? new THREE.Color('#1c222b') : new THREE.Color('#000000'),
        emissiveIntensity: mapTex ? 0.35 : 0,
        roughness: 0.48,
        metalness: 0.16,
        transparent: isTransparent,
        opacity: isTransparent ? 0 : 1,
        side: THREE.DoubleSide,
      });
      loadedMats.push(m);
      mats.push(m);
    }
    weaponMat = mats;
  } else {
    const gunTex = await getTex(manifest.gun.texture, true);
    const m = new THREE.MeshStandardMaterial({
      map: gunTex ?? undefined,
      color: gunTex ? '#ffffff' : '#4a5565',
      emissive: gunTex ? new THREE.Color('#181f28') : new THREE.Color('#000000'),
      emissiveIntensity: gunTex ? 0.25 : 0,
      roughness: 0.48,
      metalness: 0.16,
      side: THREE.DoubleSide,
    });
    loadedMats.push(m);
    weaponMat = m;
  }

  // Gun rig & attachment to `MasterWeapon` bone on arms
  // Create Skeleton while gunRig.root is still in local bind space (exact match to openVaim DXHU7cEs.js!)
  const gunRig = buildRig(manifest.gun.skeleton!);
  const gunSkeleton = new THREE.Skeleton(gunRig.bones);

  const attachNode = new THREE.Group();
  attachNode.quaternion.set(...manifest.attach.q);
  const attachBoneIdx = armsRig.index.get(manifest.attach.bone);
  if (attachBoneIdx !== undefined) {
    armsRig.bones[attachBoneIdx].add(attachNode);
  } else {
    root.add(attachNode);
  }
  attachNode.add(gunRig.root);

  const addGunPart = async (key: 'gun' | 'magazine' | 'silencer' | 'scope' | 'optic') => {
    const partSpec = manifest[key];
    const range = manifest.offsets[`${key}.mesh`];
    if (!partSpec || !range) return;

    let mat: THREE.Material | THREE.Material[] = weaponMat;
    if (partSpec.texture && key !== 'gun') {
      const pt = await getTex(partSpec.texture, true);
      if (pt) {
        const pm = new THREE.MeshStandardMaterial({
          map: pt,
          color: '#ffffff',
          emissive: new THREE.Color('#181f28'),
          emissiveIntensity: 0.25,
          roughness: 0.48,
          metalness: 0.18,
          side: THREE.DoubleSide,
        });
        loadedMats.push(pm);
        mat = pm;
      }
    }

    const geo = decodeViewmodelMeshGeometry(bin, range[0], range[1], partSpec);
    loadedGeos.push(geo);
    const mesh = new THREE.SkinnedMesh(geo, mat);
    mesh.frustumCulled = false;
    attachNode.add(mesh);
    mesh.bind(gunSkeleton, new THREE.Matrix4());
  };

  await addGunPart('gun');
  await addGunPart('magazine');
  await addGunPart('silencer');
  await addGunPart('scope');
  await addGunPart('optic');

  // Locate Muzzle bone on gun skeleton so bullet tracers & muzzle flash emerge from the real 3D barrel tip!
  let muzzleBone: THREE.Bone | null = null;
  for (const b of gunRig.bones) {
    if (b.name.toLowerCase().includes('muzzle')) {
      muzzleBone = b;
      break;
    }
  }

  // Decode key animation clips
  const clips: Record<string, DecodedClip> = {};
  for (const [animName, animSpec] of Object.entries(manifest.anims ?? {})) {
    const rig = animSpec.rig === 'gun' ? gunRig : armsRig;
    const decoded = decodeClip(animName, animSpec, manifest, bin, rig);
    if (decoded) clips[animName] = decoded;
  }

  // Initial pose so first frame looks right immediately
  resetRigToBind(armsRig);
  resetRigToBind(gunRig);
  if (clips.armsIdle) sampleClipOntoRig(clips.armsIdle, 0, true, armsRig, 1);

  let walkClock = 0;
  let fireClock = -1;
  let adsBlend = 0;

  return {
    root,
    muzzleBone,
    triggerFire: () => {
      fireClock = 0;
    },
    update: ({ dt, moveSpeed, grounded, reloading, reloadProgress, ads }) => {
      resetRigToBind(armsRig);
      resetRigToBind(gunRig);

      adsBlend += ((ads ? 1 : 0) - adsBlend) * Math.min(1, dt * 16);

      if (reloading && clips.armsReload) {
        const t = reloadProgress * clips.armsReload.duration;
        sampleClipOntoRig(clips.armsReload, t, false, armsRig, 1);
        if (clips.gunReload) {
          sampleClipOntoRig(clips.gunReload, reloadProgress * clips.gunReload.duration, false, gunRig, 1);
        }
        return;
      }

      if (clips.armsIdle) {
        sampleClipOntoRig(clips.armsIdle, 0, true, armsRig, 1);
      }

      if (grounded && moveSpeed > 0.6 && clips.armsWalk) {
        walkClock += dt * Math.min(1.3, moveSpeed / 4.8);
        const w = Math.min(0.65, (moveSpeed / 5.4) * 0.65) * (1 - adsBlend * 0.6);
        sampleClipOntoRig(clips.armsWalk, walkClock, true, armsRig, w);
      }

      if (adsBlend > 0.02 && clips.armsAds) {
        sampleClipOntoRig(clips.armsAds, 0, false, armsRig, adsBlend);
      }

      if (fireClock >= 0) {
        fireClock += dt;
        const maxDur = Math.max(clips.armsFire?.duration ?? 0, clips.gunFire?.duration ?? 0);
        if (maxDur > 0 && fireClock <= maxDur) {
          if (clips.armsFire) sampleClipOntoRig(clips.armsFire, fireClock, false, armsRig, 0.85);
          if (clips.gunFire) sampleClipOntoRig(clips.gunFire, fireClock, false, gunRig, 1);
        } else {
          fireClock = -1;
        }
      }
    },
    dispose: () => {
      for (const g of loadedGeos) g.dispose();
      for (const m of loadedMats) m.dispose();
      for (const t of loadedTextures) t.dispose();
    },
  };
}

export async function loadOpenVaimAgent(
  spec: OpenVaimAgentAssetSpec,
  store: AssetPackStore,
): Promise<LoadedOpenVaimAgent | null> {
  const binRec = await store.getFile(spec.binKey);
  const albedoRec = await store.getFile(spec.albedoKey);
  if (!binRec || !albedoRec) return null;

  const geometry = decodeOpenVaimAgentGeometry(spec, binRec.bytes);
  const rig = decodeOpenVaimAgentRig(spec, binRec.bytes);
  const albedoTex = await loadTextureFromBytes(albedoRec.bytes, albedoRec.contentType, true);
  let ormTex: THREE.Texture | null = null;
  const ormRec = await store.getFile(spec.ormKey);
  if (ormRec) {
    try {
      ormTex = await loadTextureFromBytes(ormRec.bytes, ormRec.contentType, false);
    } catch {
      ormTex = null;
    }
  }

  return {
    id: spec.id,
    geometry,
    rig,
    albedoTex,
    ormTex,
    dispose: () => {
      geometry.dispose();
      albedoTex.dispose();
      ormTex?.dispose();
    },
  };
}
