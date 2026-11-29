// A voxel raycast: Amanatides and Woo's grid walk from the eye along the view direction. It reports
// the first solid block, the face it was entered through (as a unit normal), the distance travelled
// and the block kind, which is everything digging, placing and the target outline need.
import { AIR, PLAYER } from './config.js';

export function raycastVoxel(world, origin, direction, maxDistance = PLAYER.reach) {
  const dir = direction;
  let x = Math.floor(origin.x);
  let y = Math.floor(origin.y);
  let z = Math.floor(origin.z);

  // Standing inside a block should not target it, or the player could dig the ground out from under
  // their own feet before the ray has left the cell.
  if (world.get(x, y, z) !== AIR) return null;

  const stepX = dir.x > 0 ? 1 : dir.x < 0 ? -1 : 0;
  const stepY = dir.y > 0 ? 1 : dir.y < 0 ? -1 : 0;
  const stepZ = dir.z > 0 ? 1 : dir.z < 0 ? -1 : 0;

  const deltaX = stepX !== 0 ? Math.abs(1 / dir.x) : Infinity;
  const deltaY = stepY !== 0 ? Math.abs(1 / dir.y) : Infinity;
  const deltaZ = stepZ !== 0 ? Math.abs(1 / dir.z) : Infinity;

  // Distance along the ray to the first grid plane in each axis.
  let maxX = stepX > 0 ? (Math.floor(origin.x) + 1 - origin.x) / dir.x
    : stepX < 0 ? (origin.x - Math.floor(origin.x)) / -dir.x : Infinity;
  let maxY = stepY > 0 ? (Math.floor(origin.y) + 1 - origin.y) / dir.y
    : stepY < 0 ? (origin.y - Math.floor(origin.y)) / -dir.y : Infinity;
  let maxZ = stepZ > 0 ? (Math.floor(origin.z) + 1 - origin.z) / dir.z
    : stepZ < 0 ? (origin.z - Math.floor(origin.z)) / -dir.z : Infinity;

  let normal = { x: 0, y: 0, z: 0 };
  for (let guard = 0; guard < 512; guard += 1) {
    let distance;
    if (maxX < maxY && maxX < maxZ) {
      x += stepX;
      distance = maxX;
      maxX += deltaX;
      normal = { x: -stepX, y: 0, z: 0 };
    } else if (maxY < maxZ) {
      y += stepY;
      distance = maxY;
      maxY += deltaY;
      normal = { x: 0, y: -stepY, z: 0 };
    } else {
      z += stepZ;
      distance = maxZ;
      maxZ += deltaZ;
      normal = { x: 0, y: 0, z: -stepZ };
    }

    if (distance > maxDistance) return null;

    const kind = world.get(x, y, z);
    if (kind !== AIR) {
      return {
        x,
        y,
        z,
        nx: normal.x,
        ny: normal.y,
        nz: normal.z,
        distance,
        kind,
      };
    }
  }
  return null;
}
