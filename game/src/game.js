// The mine's rules. step() is the only place that advances a run: the digger moves, the lamp burns,
// the roof is checked every fixed step, and the run ends with exactly one readable reason.
// Rendering and input only read this state or call into it, so a seed plus the same inputs always
// replay the same run.
import { AIR, AMBIENT, DIRT, GEM, ORE, PLAYER, STONE, TILE, VIEW } from './config.js';
import { lampState } from './lamp.js';
import { createPlayer } from './player.js';
import { collapseRoof } from './roof.js';
import { createWorld } from './world.js';

export const MODE_TITLE = 'title';
export const MODE_PLAY = 'play';
export const MODE_PAUSED = 'paused';
export const MODE_WON = 'won';
export const MODE_LOST = 'lost';

// The two losses must stay distinct strings: the HUD and the end screen show the reason verbatim,
// so a cave-in can never be mistaken for a dead lamp.
export const BURIED_REASON = 'Buried under the roof';
export const DARK_REASON = 'The lamp went dark';

const MINE = {
  width: 64,
  height: 72,
  surfaceRow: 8, // open sky above this row, solid ground below it
  soilRows: 5, // dirt before the stone starts
  spawnX: 32,
  edge: 3, // keep gems away from the world border
};

function clamp(value, low, high) {
  return Math.min(high, Math.max(low, value));
}

/** Flat sky over layered rock, with the target gems hidden below the first depth tier. */
function buildWorld(random) {
  const world = createWorld(MINE.width, MINE.height, (x, y) => {
    if (y < MINE.surfaceRow) return AIR;
    if (y < MINE.surfaceRow + MINE.soilRows) return DIRT;
    return STONE;
  });

  const firstGemRow = MINE.surfaceRow + ORE.minTier * AMBIENT.tierHeight;
  const lastGemRow = MINE.height - MINE.edge - 1;
  let placed = 0;
  while (placed < ORE.target) {
    const x = MINE.edge + Math.floor(random() * (MINE.width - MINE.edge * 2));
    const y = firstGemRow + Math.floor(random() * (lastGemRow - firstGemRow + 1));
    if (world.get(x, y) === GEM) continue;
    world.set(x, y, GEM);
    placed += 1;
  }
  return world;
}

export function createGame(random) {
  const world = buildWorld(random);
  const pristine = world.snapshot();
  const player = createPlayer(world);
  const camera = { x: 0, y: 0 }; // the renderer's window into the mine; input maps through it
  const falls = [];

  const run = {
    mode: MODE_TITLE,
    time: 0,
    blocksDug: 0,
    gems: 0,
    depth: 0,
    reason: '',
    lamp: lampState({ blocksDug: 0, depth: 0, elapsed: 0 }),
  };

  function updateCamera() {
    const viewW = VIEW.width / TILE;
    const viewH = VIEW.height / TILE;
    camera.x = clamp(player.body.x + PLAYER.width / 2 - viewW / 2, 0, Math.max(0, world.width - viewW));
    camera.y = clamp(player.body.y + PLAYER.height / 2 - viewH / 2, 0, Math.max(0, world.height - viewH));
  }

  function finish(mode, reason) {
    run.mode = mode;
    run.reason = reason;
  }

  /** The world cell under a mouse position measured in VIEW pixels. */
  function cellAt(mouse) {
    return {
      x: Math.floor(mouse.x / TILE + camera.x),
      y: Math.floor(mouse.y / TILE + camera.y),
    };
  }

  function dig(mouse) {
    const { x, y } = cellAt(mouse);
    if (!player.reaches(x, y)) return;
    const block = world.get(x, y);
    if (block === AIR) return;
    world.set(x, y, AIR);
    run.blocksDug += 1;
    if (block === GEM) run.gems += 1;
  }

  function place(mouse) {
    const { x, y } = cellAt(mouse);
    if (!player.reaches(x, y) || world.get(x, y) !== AIR || player.overlaps(x, y)) return;
    world.set(x, y, STONE);
  }

  /**
   * Falling blocks drop one cell per step so the player can see them come. A block that lands in
   * the player's box buries the run; the reason is set here, not by the caller.
   */
  function advanceFalls() {
    for (let i = falls.length - 1; i >= 0; i -= 1) {
      const fall = falls[i];
      const nextY = fall.y + 1;
      if (world.solid(fall.x, nextY)) {
        if (world.get(fall.x, fall.y) === AIR) world.set(fall.x, fall.y, fall.block);
        falls.splice(i, 1);
        if (player.overlaps(fall.x, fall.y)) {
          finish(MODE_LOST, BURIED_REASON);
          return true;
        }
      } else {
        fall.y = nextY;
        if (player.overlaps(fall.x, fall.y)) {
          finish(MODE_LOST, BURIED_REASON);
          return true;
        }
      }
    }
    return false;
  }

  function reset() {
    world.restore(pristine);
    falls.length = 0;
    player.spawn(MINE.spawnX);
    run.mode = MODE_TITLE;
    run.time = 0;
    run.blocksDug = 0;
    run.gems = 0;
    run.depth = 0;
    run.reason = '';
    run.lamp = lampState({ blocksDug: 0, depth: 0, elapsed: 0 });
    updateCamera();
  }

  function step(dt, input) {
    if (run.mode !== MODE_PLAY) return;
    run.time += dt;

    if (input.dig) dig(input.mouse);
    if (input.place) place(input.mouse);
    player.update(dt, input.move, input.jump);
    updateCamera();

    const feet = player.body.y + PLAYER.height;
    const depth = Math.max(0, feet - MINE.surfaceRow);
    run.depth = depth;
    run.lamp = lampState({ blocksDug: run.blocksDug, depth, elapsed: run.time });
    if (run.lamp.out) {
      finish(MODE_LOST, DARK_REASON);
      return;
    }

    // The roof is part of the fixed step, not the frame loop, so collapse timing never depends on
    // the monitor's refresh rate.
    const dropped = collapseRoof(world);
    if (dropped.length > 0) falls.push(...dropped);
    advanceFalls();
    if (run.mode !== MODE_PLAY) return;

    if (run.gems >= ORE.target && feet <= MINE.surfaceRow + 0.01) {
      finish(MODE_WON, 'Six gems and open sky');
    }
  }

  reset();
  return { run, world, player, falls, camera, reset, step, cellAt };
}
