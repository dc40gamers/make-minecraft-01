// GABEN: the small dark creature a misspoken spell shakes loose. It has no voxel body, so the
// terrain never blocks it. Born three to four blocks ahead and a little off-centre so the whole
// creature reads against the world, it climbs out of the floor, drifts toward the wizard and eats
// CAHAYA while touching them. A BALIK cast aimed through it pops it into violet sparks.
import { GABEN } from './config.js';

const TAU = Math.PI * 2;

export function createGabens() {
  const list = [];

  /** Birth at a floor point; `baseY` is where it finishes climbing out over GABEN.riseTime. */
  function spawn(x, floorY, z, random = Math.random) {
    if (list.length >= GABEN.max) return null;
    const gaben = {
      x,
      y: floorY,
      z,
      floorY,
      baseY: floorY + GABEN.spawnHeight,
      rise: GABEN.riseTime,
      phase: random() * TAU,
    };
    list.push(gaben);
    return gaben;
  }

  /**
   * A misspoken spell births one three to four blocks out and a little to the side: far enough
   * that the whole cube is in frame, off the centre line so it is not hidden behind the crosshair,
   * and on the floor so it can climb up out of the ground instead of appearing against the lens.
   */
  function spawnAhead(player, camera, random = Math.random) {
    const forward = camera.forward;
    const distance =
      GABEN.spawnAheadMin + random() * (GABEN.spawnAheadMax - GABEN.spawnAheadMin);
    const side = (random() * 2 - 1) * GABEN.spawnSide;
    const x = camera.x + forward.x * distance - forward.z * side;
    const z = camera.z + forward.z * distance + forward.x * side;
    return spawn(x, player.body.y + 0.05, z, random);
  }

  /** Climb out of the floor first, then hover toward the body; drain light while touching. */
  function update(dt, player, magic) {
    const tx = player.body.x;
    const ty = player.body.y + 1.05;
    const tz = player.body.z;

    for (const g of list) {
      g.phase += dt * 2.2;

      // The slow rise is the birth animation: no steering until the cube is fully out.
      if (g.rise > 0) {
        g.rise = Math.max(0, g.rise - dt);
        const t = 1 - g.rise / GABEN.riseTime;
        const ease = t * (2 - t);
        g.y = g.floorY + (g.baseY - g.floorY) * ease;
        continue;
      }

      const dx = tx - g.x;
      const dy = ty - g.y;
      const dz = tz - g.z;
      const distance = Math.hypot(dx, dy, dz);

      if (distance > GABEN.touch) {
        const stride = Math.min(distance, GABEN.speed * dt);
        if (distance > 0) {
          g.x += (dx / distance) * stride;
          g.y += (dy / distance) * stride;
          g.z += (dz / distance) * stride;
        }
      } else if (!magic.dead) {
        magic.drain(GABEN.drain * dt);
      }
    }
  }

  /**
   * BALIK aimed through a GABEN pops it: any creature whose centre is within `radius` of the aim
   * ray and inside the reach is killed. Returns the killed list so the caller can spark them.
   */
  function killOnRay(origin, direction, maxDistance, radius = GABEN.killRadius) {
    const killed = [];
    for (let i = list.length - 1; i >= 0; i -= 1) {
      const g = list[i];
      const dx = g.x - origin.x;
      const dy = g.y - origin.y;
      const dz = g.z - origin.z;
      const along = dx * direction.x + dy * direction.y + dz * direction.z;
      if (along < 0 || along > maxDistance) continue;
      const px = dx - direction.x * along;
      const py = dy - direction.y * along;
      const pz = dz - direction.z * along;
      if (Math.hypot(px, py, pz) > radius) continue;
      killed.push(g);
      list.splice(i, 1);
    }
    return killed;
  }

  function clear() {
    list.length = 0;
  }

  return { list, spawn, spawnAhead, update, killOnRay, clear };
}
