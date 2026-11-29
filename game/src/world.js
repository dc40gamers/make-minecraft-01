// The mine grid and the queries the game asks of it. Cells are integers in a flat Uint8Array;
// anything that is not AIR is solid. The two roof queries are the twist's weak-point model:
// strength comes from how deep the cell sits, stress comes from the empty space hanging below it.
import { AIR, AMBIENT, ROOF } from './config.js';

/** The roof tier for a row: deeper rows are weaker and collapse at a lower share of strength. */
function tierAt(y) {
  const tier = Math.floor(Math.max(0, y) / AMBIENT.tierHeight);
  return Math.min(tier, ROOF.strength.length - 1);
}

/**
 * Make a `width` x `height` grid. `fill` is either one block id or a function of (x, y); the game
 * will build the cave with the latter, while tests and screenshot scenes can fill it flat.
 */
export function createWorld(width, height, fill = AIR) {
  const cells = new Uint8Array(width * height);
  if (typeof fill === 'function') {
    for (let y = 0; y < height; y += 1) for (let x = 0; x < width; x += 1) cells[y * width + x] = fill(x, y);
  } else {
    cells.fill(fill);
  }

  function get(x, y) {
    if (x < 0 || x >= width || y < 0 || y >= height) return AIR;
    return cells[y * width + x];
  }

  function set(x, y, block) {
    if (x < 0 || x >= width || y < 0 || y >= height) return;
    cells[y * width + x] = block;
  }

  /** Open sky above the mine, solid rock on every other edge: the digger cannot leave the grid. */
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

  /** A copy of the grid, so a run can be restarted from the same untouched mine. */
  function snapshot() {
    return cells.slice();
  }

  function restore(saved) {
    cells.set(saved);
  }

  /**
   * The load a roof cell at (x, y) can bear. Only solid cells are roof; the deeper tier it sits in,
   * the less it holds, which is what makes the lower galleries the dangerous ones.
   */
  function roofStrengthAt(x, y) {
    if (!solid(x, y)) return 0;
    return ROOF.strength[tierAt(y)];
  }

  /**
   * The load hanging under a roof cell: each empty cell directly beneath it until the next solid
   * cell adds `stressPerGap`, so a tall open cave pushes harder on its ceiling than a low one.
   * The count is capped so one shaft through the whole map cannot make the stress unbounded.
   */
  function stressAt(x, y) {
    if (!solid(x, y)) return 0;
    let gaps = 0;
    for (let cy = y + 1; cy < height && !solid(x, cy); cy += 1) gaps += 1;
    return Math.min(gaps, ROOF.maxGaps) * ROOF.stressPerGap;
  }

  return { width, height, get, set, solid, topAt, snapshot, restore, roofStrengthAt, stressAt };
}
