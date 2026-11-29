// Voxel raycast using Amanatides & Woo's DDA grid traversal. Walks from the eye along the view
// direction and reports the first solid block, the face it was entered through (as a unit normal),
// the distance travelled along the ray and the block kind. Nothing beyond `maxDistance` (5 blocks
// by default) is reported, so digging and placing share one reach.
import { AIR, PLAYER } from './config.js';

export function raycastVoxel(world, origin, direction, maxDistance = PLAYER.reach) {
  // The cell the ray starts in. If it is already solid the ray is inside a block and reports
  // nothing, so the player can never dig the ground out from under their own feet.
  let cx = Math.floor(origin.x);
  let cy = Math.floor(origin.y);
  let cz = Math.floor(origin.z);
  if (world.get(cx, cy, cz) !== AIR) return null;

  // Step direction per axis: +1, -1 or 0 when the ray is parallel to that axis.
  const stepX = direction.x > 0 ? 1 : direction.x < 0 ? -1 : 0;
  const stepY = direction.y > 0 ? 1 : direction.y < 0 ? -1 : 0;
  const stepZ = direction.z > 0 ? 1 : direction.z < 0 ? -1 : 0;

  // Distance along the ray between consecutive grid planes on each axis.
  const tDeltaX = stepX !== 0 ? Math.abs(1 / direction.x) : Infinity;
  const tDeltaY = stepY !== 0 ? Math.abs(1 / direction.y) : Infinity;
  const tDeltaZ = stepZ !== 0 ? Math.abs(1 / direction.z) : Infinity;

  // Distance along the ray to the first grid plane in each axis.
  let tMaxX = stepX > 0
    ? (Math.floor(origin.x) + 1 - origin.x) / direction.x
    : stepX < 0
      ? (origin.x - Math.floor(origin.x)) / -direction.x
      : Infinity;
  let tMaxY = stepY > 0
    ? (Math.floor(origin.y) + 1 - origin.y) / direction.y
    : stepY < 0
      ? (origin.y - Math.floor(origin.y)) / -direction.y
      : Infinity;
  let tMaxZ = stepZ > 0
    ? (Math.floor(origin.z) + 1 - origin.z) / direction.z
    : stepZ < 0
      ? (origin.z - Math.floor(origin.z)) / -direction.z
      : Infinity;

  // The normal of the face the ray most recently crossed, negated so it points outward of the
  // block that will be hit.
  let nx = 0;
  let ny = 0;
  let nz = 0;

  for (let guard = 0; guard < 1024; guard += 1) {
    // Advance across whichever axis plane is closest next.
    if (tMaxX < tMaxY && tMaxX < tMaxZ) {
      cx += stepX;
      const distance = tMaxX;
      tMaxX += tDeltaX;
      nx = -stepX;
      ny = 0;
      nz = 0;
      if (distance > maxDistance) return null;
    } else if (tMaxY < tMaxZ) {
      cy += stepY;
      const distance = tMaxY;
      tMaxY += tDeltaY;
      nx = 0;
      ny = -stepY;
      nz = 0;
      if (distance > maxDistance) return null;
    } else {
      cz += stepZ;
      const distance = tMaxZ;
      tMaxZ += tDeltaZ;
      nx = 0;
      ny = 0;
      nz = -stepZ;
      if (distance > maxDistance) return null;
    }

    const kind = world.get(cx, cy, cz);
    if (kind !== AIR) {
      // Recompute the distance for the axis we just crossed.
      let distance;
      if (nx !== 0) distance = tMaxX - tDeltaX;
      else if (ny !== 0) distance = tMaxY - tDeltaY;
      else distance = tMaxZ - tDeltaZ;
      return { x: cx, y: cy, z: cz, nx, ny, nz, distance, kind };
    }
  }
  return null;
}
