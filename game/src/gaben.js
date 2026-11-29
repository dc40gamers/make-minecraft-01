// GABEN: the small dark cube a misspoken spell shakes loose. It hovers toward the wizard, and while
// it is touching them it eats CAHAYA at a steady rate. It has no voxel body, so the world grid never
// sees it; a BALIK cast aimed through it pops it instead.
import { GABEN } from './config.js';

const TAU = Math.PI * 2;

export function createGabens() {
  const list = [];

  function spawn(x, y, z, random = Math.random) {
    if (list.length >= GABEN.max) return null;
    const gaben = {
      x,
      y,
      z,
      phase: random() * TAU,
      drift: 0,
    };
    list.push(gaben);
    return gaben;
  }

  /** A misspoken spell births one just in front of the wizard's eyes, where the click landed. */
  function spawnAhead(player, camera, random = Math.random) {
    const x = camera.x + camera.forward.x * GABEN.spawnAhead;
    const z = camera.z + camera.forward.z * GABEN.spawnAhead;
    const y = player.body.y + GABEN.spawnRise;
    return spawn(x, y, z, random);
  }

  /** Hover toward the body and drain light while touching. Frozen when the wizard is already dark. */
  function update(dt, player, magic) {
    const tx = player.body.x;
    const ty = player.body.y + 1.05;
    const tz = player.body.z;

    for (const g of list) {
      g.phase += dt * 2.2;
      const dx = tx - g.x;
      const dy = ty - g.y;
      const dz = tz - g.z;
      const distance = Math.hypot(dx, dy, dz);

      if (distance > GABEN.touch) {
        const stride = Math.min(distance, GABEN.speed * dt * (0.85 + 0.15 * Math.sin(g.phase)));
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
   * BALIK aimed through a GABEN pops it: any cube whose centre is within `radius` of the aim ray and
   * inside the reach is killed. Returns the killed list so the caller can spark them.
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
