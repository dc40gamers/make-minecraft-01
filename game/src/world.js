// The mine grid and the queries the game asks of it. Cells are integers in one flat Uint8Array, so
// the whole mine is a single allocation that can be copied for a restart. Anything that is not AIR
// is solid. The two roof queries are the twist's weak-point model: strength comes from the row's
// depth tier, stress comes from the empty space hanging directly below a cell.
import { AIR, AMBIENT, ROOF } from './config.js';

/** The roof tier for a row: deeper rows are weaker and give way at a lower share of strength. */
function tierAt(y) {
  const tier = Math.floor(Math.max(0, y) / AMBIENT.tierHeight);
  return Math.min(tier, ROOF.strength.length - 1);
}

/**
 * Make a `width` x `height` grid. `fill` is a block id or a function of (x, y); the game builds its
 * cave with the function, while screenshot scenes and checks can fill a flat layer in one call.
 */
export function createWorld(width, height, fill = AIR) {
  const cells = new Uint8Array(width * height);
  if (typeof fill === 'function') {
    for (let y = 0; y < height; y += 1) for (let x = 0; x < width; x += 1) cells[y * width + x] = fill(x, y);
  } else {
    cells.fill(fill);
  }

  /** Read a cell; outside the grid is air above and solid rock on the other three edges. */
  function get(x, y) {
    if (x < 0 || x >= width || y < 0 || y >= height) return AIR;
    return cells[y * width + x];
  }

  function set(x, y, block) {
    if (x < 0 || x >= width || y < 0 || y >= height) return;
    cells[y * width + x] = block;
  }

  /** Collision test: open sky above the mine, solid rock on every other edge. */
  function solid(x, y) {
    if (y < 0) return false;
    if (x < 0 || x >= width || y >= height) return true;
    return cells[y * width + x] !== AIR;
  }

  /** The first solid row in a column, or the floor row when the column is all air. */
  function topAt(x) {
    for (let y = 0; y < height; y += 1) if (cells[y * width + x] !== AIR) return y;
    return height;
  }

  /** A copy of the grid, so a run restarts from the same untouched mine. */
  function snapshot() {
    return cells.slice();
  }

  function restore(saved) {
    cells.set(saved);
  }

  /**
   * The load a roof cell at (x, y) can bear. Only solid cells are roof; the deeper the row's tier,
   * the less it holds, which is what makes the lower galleries the dangerous ones.
   */
  function roofStrengthAt(x, y) {
    if (!solid(x, y)) return 0;
    return ROOF.strength[tierAt(y)];
  }

  /**
   * The load hanging under a roof cell: every empty cell in the column below it, up to the next
   * solid cell, adds `stressPerGap`. Counting downward rather than the whole column means a sealed
   * pocket does not add load, and the cap keeps a full-height shaft from making stress unbounded.
   */
  function stressAt(x, y) {
    if (!solid(x, y)) return 0;
    let gaps = 0;
    for (let cy = y + 1; cy < height && !solid(x, cy); cy += 1) gaps += 1;
    return Math.min(gaps, ROOF.maxGaps) * ROOF.stressPerGap;
  }

  return { width, height, get, set, solid, topAt, snapshot, restore, roofStrengthAt, stressAt };
}
