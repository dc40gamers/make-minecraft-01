// Roof collapse, kept fully deterministic. Every roof cell at or past its load limit is collected
// in a fixed order (deepest row first, then left to right) before anything is removed, so the same
// seed and the same dug blocks always bring down the same roof. No random numbers live here.
import { AIR, AMBIENT, ROOF } from './config.js';

/** The collapse share for a row's depth tier, clamped to the deepest tier configured. */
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

/** Stress as a share of the collapse limit; 0 for air. Above 1 the cell is due to fall. */
export function roofRatioAt(world, x, y) {
  const limit = roofLimitAt(world, x, y);
  if (limit <= 0) return 0;
  return world.stressAt(x, y) / limit;
}

/**
 * Every roof cell that has reached its limit, deepest first so a lower gallery opens before the
 * ceiling above it, ties left to right. Stress is read for all cells before any removal, so the
 * order decides which cell falls first, never which cells qualify.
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

/** Remove every unstable cell and return its block, to be dropped by the game one step at a time. */
export function collapseRoof(world) {
  const falling = [];
  for (const { x, y } of unstableRoofCells(world)) {
    falling.push({ x, y, block: world.get(x, y) });
    world.set(x, y, AIR);
  }
  return falling;
}
