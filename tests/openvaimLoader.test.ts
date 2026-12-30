import { describe, expect, it } from 'vitest';
import {
  ASSET_PACKS,
  OPENVAIM_AGENTS,
  OPENVAIM_WEAPONS,
  resolveLocalFileKey,
} from '../src/render/openVaimCatalog';
import {
  COMPACT_AGENT_UE_BONES,
  decodeOpenVaimAgentGeometry,
  decodeOpenVaimAgentRig,
  decodeViewmodelMeshGeometry,
} from '../src/render/openVaimLoader';

describe('openVaim Asset Pack Catalog & Binary Decoders', () => {
  it('resolves canonical local filenames for weapons, arms, and agents', () => {
    expect(resolveLocalFileKey('arms.png')?.key).toBe('viewmodel/arms.png');
    expect(resolveLocalFileKey('jett-player-arms.bin')?.key).toBe('arms/jett.bin');
    expect(resolveLocalFileKey('blackmarket-butterfly-jett-arms.png')?.key).toBe(
      'viewmodel/blackmarket-butterfly-jett-arms.png',
    );
    expect(resolveLocalFileKey('default-vandal.bin')?.key).toBe('viewmodel/vandal.bin');
    expect(resolveLocalFileKey('default-vandal.json')?.key).toBe('viewmodel/vandal.json');
    expect(resolveLocalFileKey('phantom.gun.png')?.key).toBe('viewmodel/phantom.gun.png');
    expect(resolveLocalFileKey('jett.3d8952ce.bin')?.key).toBe('agent/jett.bin');
    expect(resolveLocalFileKey('jett.3d8952ce.albedo.jpg')?.key).toBe('agent/jett.albedo.jpg');
    expect(resolveLocalFileKey('unknown-random.txt')).toBeNull();
  });

  it('defines all 11 weapons and 11 agents across prepared packs', () => {
    expect(Object.keys(OPENVAIM_WEAPONS)).toHaveLength(11);
    expect(Object.keys(OPENVAIM_AGENTS)).toHaveLength(11);
    expect(ASSET_PACKS.map((p) => p.id)).toEqual([
      'starter-weapons',
      'bot-agents',
      'agent-arms',
      'full-weapons',
    ]);
  });

  it('decodes synthetic 1P viewmodel SoA mesh binary accurately', () => {
    const verts = 3;
    const tris = 1;
    const buf = new ArrayBuffer(verts * 40 + tris * 6);
    const f32 = new Float32Array(buf, 0, verts * 8);
    // positions (0..8)
    f32.set([10, 20, 30, 40, 50, 60, 70, 80, 90], 0);
    // normals (9..17)
    f32.set([0, 0, 1, 0, 0, 1, 0, 0, 1], 9);
    // uvs (18..23)
    f32.set([0, 0, 1, 0, 0.5, 1], 18);
    // joints + weights
    const u8 = new Uint8Array(buf, verts * 32, verts * 8);
    u8.set([1, 0, 0, 0, 2, 0, 0, 0, 1, 0, 0, 0], 0);
    u8.set([255, 0, 0, 0, 255, 0, 0, 0, 255, 0, 0, 0], verts * 4);
    // indices
    const u16 = new Uint16Array(buf, verts * 40, tris * 3);
    u16.set([0, 1, 2]);

    const geo = decodeViewmodelMeshGeometry(buf, 0, buf.byteLength, { verts, tris });
    expect(geo.getAttribute('position').count).toBe(3);
    expect(geo.getAttribute('position').getX(1)).toBe(40);
    expect(geo.getAttribute('skinWeight').getX(0)).toBeCloseTo(1, 4);
    expect(geo.getIndex()?.count).toBe(3);
    geo.dispose();
  });

  it('decodes synthetic 3P quantized agent binary, grounds feet to y=0, and scales Head bone to 1.66m', () => {
    const verts = 14; // 0: foot, 1: knee, 2..13: 12 Head bone (8) vertices at 198cm
    const tris = 1;
    const posOff = 0;
    const nrmOff = verts * 6;
    const uvOff = nrmOff + verts * 3;
    const jntOff = uvOff + verts * 4;
    const wgtOff = jntOff + verts * 4;
    const idxOff = wgtOff + verts * 4;
    const endOff = idxOff + tris * 6;

    const buf = new ArrayBuffer(endOff);
    const dv = new DataView(buf);
    // Vertex 0 (foot): UE (x=10cm, y=20cm, z=0cm) -> raw Three (x=-0.2m, y=0m, z=-0.1m)
    dv.setInt16(posOff + 0, 100, true);
    dv.setInt16(posOff + 2, 200, true);
    dv.setInt16(posOff + 4, 0, true);
    // Vertex 1 (knee): UE (x=0, y=-20cm, z=50cm)
    dv.setInt16(posOff + 6, 0, true);
    dv.setInt16(posOff + 8, -200, true);
    dv.setInt16(posOff + 10, 500, true);
    // Vertices 2..13 (Head bone 8): UE z=198cm -> raw y=1.98m, normalized to exact 1.66m!
    for (let i = 2; i < verts; i++) {
      dv.setInt16(posOff + i * 6 + 0, 0, true);
      dv.setInt16(posOff + i * 6 + 2, 0, true);
      dv.setInt16(posOff + i * 6 + 4, 1980, true);
      dv.setUint8(jntOff + i * 4, 8);
      dv.setUint8(wgtOff + i * 4, 255);
    }

    for (let i = 0; i < verts; i++) {
      dv.setInt8(nrmOff + i * 3, 127);
    }

    dv.setUint16(idxOff + 0, 0, true);
    dv.setUint16(idxOff + 2, 1, true);
    dv.setUint16(idxOff + 4, 2, true);

    const geo = decodeOpenVaimAgentGeometry(
      { verts, tris, layout: [posOff, nrmOff, uvOff, jntOff, wgtOff, idxOff, endOff] },
      buf,
    );
    const pos = geo.getAttribute('position');
    const expectedScale = 1.66 / 1.98;
    expect(pos.getX(0)).toBeCloseTo(-0.2 * expectedScale, 4);
    expect(pos.getY(0)).toBeCloseTo(0, 4);
    expect(pos.getZ(0)).toBeCloseTo(-0.1 * expectedScale, 4);
    expect(pos.getY(2)).toBeCloseTo(1.66, 3);
    // Skinning attributes mapped to compact 22-bone rig (UE bone 8 = Head -> compact index 6)
    expect(geo.getAttribute('skinIndex').getX(2)).toBe(6);
    expect(geo.getAttribute('skinWeight').getX(2)).toBeCloseTo(1, 4);
    // Winding swapped {0, 2, 1}
    expect(Array.from(geo.getIndex()!.array)).toEqual([0, 2, 1]);
    geo.dispose();
  });

  it('decodes 22-bone character-space rest positions from 117-bone inverse-bind matrices', () => {
    const verts = 14;
    const tris = 1;
    const posOff = 0;
    const nrmOff = verts * 6;
    const uvOff = nrmOff + verts * 3;
    const jntOff = uvOff + verts * 4;
    const wgtOff = jntOff + verts * 4;
    const idxOff = wgtOff + verts * 4;
    const invOff = idxOff + tris * 6;
    const buf = new ArrayBuffer(invOff + 117 * 64);
    const dv = new DataView(buf);

    for (let i = 2; i < verts; i++) {
      dv.setInt16(posOff + i * 6 + 4, 1980, true);
      dv.setUint8(jntOff + i * 4, 8);
      dv.setUint8(wgtOff + i * 4, 255);
    }

    // Write identity matrices for all 117 bones, then set Head (bone 8) translation to z=-198cm
    for (let b = 0; b < 117; b++) {
      const base = invOff + b * 64;
      dv.setFloat32(base + 0, 1, true);
      dv.setFloat32(base + 20, 1, true);
      dv.setFloat32(base + 40, 1, true);
      dv.setFloat32(base + 60, 1, true);
    }
    // UE bone 8 (Head) at (0, 0, +198cm) -> inverse bind translation = (0, 0, -198)
    dv.setFloat32(invOff + 8 * 64 + 56, -198, true);

    const rig = decodeOpenVaimAgentRig(
      { verts, tris, layout: [posOff, nrmOff, uvOff, jntOff, wgtOff, idxOff, invOff] },
      buf,
    );
    expect(rig).not.toBeNull();
    expect(rig!.bindWorldPositions).toHaveLength(COMPACT_AGENT_UE_BONES.length);
    // Compact index 6 is Head -> normalized to exact 1.66m!
    expect(rig!.bindWorldPositions[6].y).toBeCloseTo(1.66, 3);
  });
});
