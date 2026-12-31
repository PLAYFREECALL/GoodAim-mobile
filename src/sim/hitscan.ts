import type { AABB, HitZone, Vec3 } from './types';

export interface HitTarget {
  id: number;
  alive: boolean;
  shape: 'humanoid' | 'sphere';
  position: Vec3; // feet for humanoid, center for sphere
  radius: number;
  crouched?: boolean;
  headScale?: number;
}

export interface HitscanResult {
  hit: boolean;
  targetId?: number;
  zone?: HitZone;
  distance: number;
  point: Vec3;
  blockedByWall: boolean;
}

export function rayDirFromAngles(yawRad: number, pitchRad: number): Vec3 {
  const cosP = Math.cos(pitchRad);
  return {
    x: -Math.sin(yawRad) * cosP,
    y: Math.sin(pitchRad),
    z: -Math.cos(yawRad) * cosP,
  };
}

export function intersectRayAABB(origin: Vec3, dir: Vec3, box: AABB): number | null {
  let tmin = -Infinity;
  let tmax = Infinity;

  const axes: [number, number, number, number][] = [
    [origin.x, dir.x, box.minX, box.maxX],
    [origin.y, dir.y, box.minY, box.maxY],
    [origin.z, dir.z, box.minZ, box.maxZ],
  ];

  for (const [o, d, bmin, bmax] of axes) {
    if (Math.abs(d) < 1e-8) {
      if (o < bmin || o > bmax) return null;
    } else {
      const inv = 1 / d;
      let t1 = (bmin - o) * inv;
      let t2 = (bmax - o) * inv;
      if (t1 > t2) {
        const tmp = t1;
        t1 = t2;
        t2 = tmp;
      }
      if (t1 > tmin) tmin = t1;
      if (t2 < tmax) tmax = t2;
      if (tmin > tmax) return null;
    }
  }

  if (tmax < 0) return null;
  return tmin >= 0 ? tmin : tmax;
}

export function intersectRaySphere(
  origin: Vec3,
  dir: Vec3,
  center: Vec3,
  radius: number,
): number | null {
  const ocX = origin.x - center.x;
  const ocY = origin.y - center.y;
  const ocZ = origin.z - center.z;
  const b = ocX * dir.x + ocY * dir.y + ocZ * dir.z;
  const c = ocX * ocX + ocY * ocY + ocZ * ocZ - radius * radius;
  const disc = b * b - c;
  if (disc < 0) return null;
  const sqrtD = Math.sqrt(disc);
  const t1 = -b - sqrtD;
  if (t1 >= 0) return t1;
  const t2 = -b + sqrtD;
  return t2 >= 0 ? t2 : null;
}

/**
 * Evaluates a humanoid target using openVaim's Headshot Priority rule:
 * if a ray intersects the head sphere AND the body box, head always wins
 * while preserving the nearest contact distance for occlusion checks.
 */
function intersectTarget(
  origin: Vec3,
  dir: Vec3,
  target: HitTarget,
): { distance: number; zone: HitZone } | null {
  if (target.shape === 'sphere') {
    const t = intersectRaySphere(origin, dir, target.position, target.radius * (target.headScale ?? 1));
    return t !== null ? { distance: t, zone: 'head' } : null;
  }

  const crouchDrop = target.crouched ? 0.38 : 0;
  const headCenter: Vec3 = {
    x: target.position.x,
    y: target.position.y + 1.66 - crouchDrop,
    z: target.position.z,
  };
  const headRadius = 0.135 * (target.headScale ?? 1);

  const torsoBox: AABB = {
    minX: target.position.x - 0.23,
    maxX: target.position.x + 0.23,
    minY: target.position.y + 0.76 - crouchDrop * 0.6,
    maxY: target.position.y + 1.52 - crouchDrop,
    minZ: target.position.z - 0.17,
    maxZ: target.position.z + 0.17,
  };

  const legsBox: AABB = {
    minX: target.position.x - 0.2,
    maxX: target.position.x + 0.2,
    minY: target.position.y,
    maxY: target.position.y + 0.76 - crouchDrop * 0.6,
    minZ: target.position.z - 0.16,
    maxZ: target.position.z + 0.16,
  };

  const tHead = intersectRaySphere(origin, dir, headCenter, headRadius);
  const tBody = intersectRayAABB(origin, dir, torsoBox);
  const tLegs = intersectRayAABB(origin, dir, legsBox);

  // Headshot Priority (from openVaim hitscan.cpp)
  if (tHead !== null) {
    const minDist = Math.min(
      tHead,
      tBody ?? Infinity,
      tLegs ?? Infinity,
    );
    return { distance: minDist, zone: 'head' };
  }
  if (tBody !== null && (tLegs === null || tBody <= tLegs)) {
    return { distance: tBody, zone: 'body' };
  }
  if (tLegs !== null) {
    return { distance: tLegs, zone: 'legs' };
  }
  return null;
}

export function performHitscan(
  origin: Vec3,
  dir: Vec3,
  targets: HitTarget[],
  walls: AABB[],
  maxDistance = 120,
): HitscanResult {
  let closestWall = maxDistance;
  let hitWall = false;

  for (const wall of walls) {
    if (wall.collidable === false) continue;
    const t = intersectRayAABB(origin, dir, wall);
    if (t !== null && t < closestWall) {
      closestWall = t;
      hitWall = true;
    }
  }

  let bestTargetId: number | undefined;
  let bestZone: HitZone | undefined;
  let bestDist = closestWall;

  for (const target of targets) {
    if (!target.alive) continue;
    const hit = intersectTarget(origin, dir, target);
    if (hit !== null && hit.distance < bestDist) {
      bestDist = hit.distance;
      bestTargetId = target.id;
      bestZone = hit.zone;
    }
  }

  const point: Vec3 = {
    x: origin.x + dir.x * bestDist,
    y: origin.y + dir.y * bestDist,
    z: origin.z + dir.z * bestDist,
  };

  if (bestTargetId !== undefined && bestZone !== undefined) {
    return {
      hit: true,
      targetId: bestTargetId,
      zone: bestZone,
      distance: bestDist,
      point,
      blockedByWall: false,
    };
  }

  return {
    hit: false,
    distance: bestDist,
    point,
    blockedByWall: hitWall,
  };
}

export function hasLineOfSight(from: Vec3, to: Vec3, walls: AABB[]): boolean {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const dz = to.z - from.z;
  const dist = Math.hypot(dx, dy, dz);
  if (dist < 1e-4) return true;
  const dir: Vec3 = { x: dx / dist, y: dy / dist, z: dz / dist };
  for (const wall of walls) {
    if (wall.collidable === false) continue;
    const t = intersectRayAABB(from, dir, wall);
    if (t !== null && t < dist - 0.05) return false;
  }
  return true;
}
