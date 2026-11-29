// Roof collapse, kept deterministic: every roof cell at or past its load limit is collected in a
// fixed order (deepest first, then left to right) and only then removed. No random numbers here,
// so the same seed and the same dug blocks always bring down the same roof.
import { AIR, AMBIENT, ROOF } from './config.js';

function collapseTier(y) {
  const tier = Math.floor(Math.max(0, y) / AMBIENT.tierHeight);
  return Math.min(tier, ROOF.collapseAt.length - 1);
}

/** The load at which a roof cell gives way: its tier's strength times that tier's collapse share. */
export function roofLimitAt(world, x, y) {
  const strength = world.roofStrengthAt(x, y);
  if (strength === 0) return 0;
  return strength * ROOF.collapseAt[collapseTier(y)];
}

/**
 * Every roof cell that has reached its limit, deepest first so a lower cave opens before the
 * ceiling above it. Ties go left to right. The stress is read before anything is removed, so the
 * order only decides which cell falls first, not which cells qualify.
 */
export function unstableRoofCells(world) {
  const cells = [];
  for (let y = world.height - 1; y >= 0; y -= 1) {
    for (let x = 0; x < world.width; x += 1) {
      const limit = roofLimitAt(world, x, y);
      if (limit > 0 && world.stressAt(x, y) >= limit) cells.push({ x, y });
    }
  }
  cells.sort((a, b) => b.y - a.y || a.x - b.x);
  return cells;
}

/** Remove every unstable roof cell and return the blocks that should now fall from those cells. */
export function collapseRoof(world) {
  const falling = [];
  for (const { x, y } of unstableRoofCells(world)) {
    falling.push({ x, y, block: world.get(x, y) });
    world.set(x, y, AIR);
  }
  return falling;
}
