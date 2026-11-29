// The player is an axis-aligned box that walks, falls and jumps through the voxel grid. Each axis is
// moved and checked on its own, so sliding along a wall is free and nothing ever tunnels into a
// block. The camera rides at eye height above the feet.
import { PLAYER } from './config.js';

const EPS = 1e-4;

export function createPlayer(world) {
  const body = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, onGround: false };
  const half = PLAYER.width / 2;

  function spawn(x, y, z) {
    body.x = x;
    body.y = y;
    body.z = z;
    body.vx = 0;
    body.vy = 0;
    body.vz = 0;
    body.onGround = false;
  }

  /** Whether the body box at (x, y, z) overlaps any solid cell. */
  function collides(x, y, z) {
    const x0 = Math.floor(x - half + EPS);
    const x1 = Math.floor(x + half - EPS);
    const y0 = Math.floor(y + EPS);
    const y1 = Math.floor(y + PLAYER.height - EPS);
    const z0 = Math.floor(z - half + EPS);
    const z1 = Math.floor(z + half - EPS);
    for (let by = y0; by <= y1; by += 1) {
      for (let bz = z0; bz <= z1; bz += 1) {
        for (let bx = x0; bx <= x1; bx += 1) {
          if (world.solid(bx, by, bz)) return true;
        }
      }
    }
    return false;
  }

  /** Advance one fixed step. `moveX`/`moveZ` are a unit-length world-space walk direction. */
  function update(dt, moveX, moveZ, jump) {
    body.vx = moveX * PLAYER.speed;
    body.vz = moveZ * PLAYER.speed;
    if (jump && body.onGround) {
      body.vy = PLAYER.jump;
      body.onGround = false;
    }
    body.vy = Math.max(body.vy - PLAYER.gravity * dt, -PLAYER.terminal);

    const nextX = body.x + body.vx * dt;
    if (!collides(nextX, body.y, body.z)) body.x = nextX;
    else body.vx = 0;

    const nextZ = body.z + body.vz * dt;
    if (!collides(body.x, body.y, nextZ)) body.z = nextZ;
    else body.vz = 0;

    const nextY = body.y + body.vy * dt;
    body.onGround = false;
    if (!collides(body.x, nextY, body.z)) {
      body.y = nextY;
    } else {
      if (body.vy <= 0) {
        body.y = Math.floor(nextY) + 1; // land on the top of the block the feet entered
        body.onGround = true;
      } else {
        body.y = Math.floor(nextY + PLAYER.height) - PLAYER.height - 0.001; // bump the head
      }
      body.vy = 0;
    }

    // The world edge is a wall, not a cliff into nothing.
    body.x = Math.min(world.width - half - 0.02, Math.max(half + 0.02, body.x));
    body.z = Math.min(world.depth - half - 0.02, Math.max(half + 0.02, body.z));

    // If a placed block did end up inside the box, climb out rather than sticking.
    for (let guard = 0; guard < 4 && collides(body.x, body.y, body.z); guard += 1) body.y += 1;
  }

  /** Point the camera from the feet: eye height is 1.62 blocks up. */
  function syncCamera(camera) {
    camera.x = body.x;
    camera.y = body.y + PLAYER.eye;
    camera.z = body.z;
    camera.sync();
  }

  /** Whether a block cell overlaps the player box, so a block can never be placed inside them. */
  function overlapsBlock(bx, by, bz) {
    return bx + 1 > body.x - half + 0.001 && bx < body.x + half - 0.001
      && by + 1 > body.y + 0.001 && by < body.y + PLAYER.height - 0.001
      && bz + 1 > body.z - half + 0.001 && bz < body.z + half - 0.001;
  }

  return { body, spawn, update, syncCamera, overlapsBlock, collides };
}
