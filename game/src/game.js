// The mine's rules. step() is the only place that advances a run: the digger moves, the lamp burns,
// the roof is checked every fixed step, and the run ends with exactly one readable reason.
// Rendering and input only read this state or call into it, so a seed plus the same inputs always
// replay the same run.
import {
  AIR,
  AMBIENT,
  BLOCK_COST,
  COBBLE,
  DEFAULT_BLOCK_COST,
  DIRT,
  GEM,
  GRASS,
  GRAVEL,
  ORE,
  PLANK,
  PLAYER,
  POCKET,
  ROOT,
  STONE,
  TILE,
  VIEW,
  WOOD,
} from './config.js';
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
  soilMin: 3, // dirt rows under the grass crust; each column picks its own depth
  soilMax: 5,
  spawnX: 32,
  edge: 3, // keep gems away from the world border
};

function clamp(value, low, high) {
  return Math.min(high, Math.max(low, value));
}

const SOIL_TOP = MINE.surfaceRow + 1; // first dirt row under the grass crust
const SOIL_BOTTOM = MINE.surfaceRow + MINE.soilMax; // deepest row soil can reach

/**
 * Break up the soil band the way packed earth actually sits: strands of stone, pockets of loose
 * gravel and old roots threading down from the grass. Only DIRT is replaced, so every vein stays
 * inside the band and the stone floor below it is left as it is.
 */
function mixSoil(random, world) {
  // Stone veins: short, mostly horizontal strands of rock that never leave the soil.
  for (let i = 0; i < 7; i += 1) {
    let x = MINE.edge + Math.floor(random() * (MINE.width - MINE.edge * 2));
    let y = SOIL_TOP + Math.floor(random() * MINE.soilMax);
    let dir = random() < 0.5 ? -1 : 1;
    const length = 4 + Math.floor(random() * 4);
    for (let step = 0; step < length; step += 1) {
      if (world.get(x, y) === DIRT) world.set(x, y, STONE);
      if (random() < 0.35) y = clamp(y + (random() < 0.5 ? -1 : 1), SOIL_TOP, SOIL_BOTTOM);
      x += dir;
      if (x <= MINE.edge || x >= MINE.width - MINE.edge) {
        x = clamp(x, MINE.edge + 1, MINE.width - MINE.edge - 1);
        dir = -dir;
      }
    }
  }

  // Gravel pockets: loose grit that reads as crumbs rather than a clean block.
  for (let i = 0; i < 14; i += 1) {
    const cx = MINE.edge + Math.floor(random() * (MINE.width - MINE.edge * 2));
    const cy = SOIL_TOP + Math.floor(random() * MINE.soilMax);
    const w = 1 + Math.floor(random() * 2);
    const h = 1 + Math.floor(random() * 2);
    for (let y = cy; y < cy + h; y += 1) {
      for (let x = cx; x < cx + w; x += 1) {
        if (world.get(x, y) === DIRT) world.set(x, y, GRAVEL);
      }
    }
  }

  // Roots: thin strands of old timber dropping from the crust, drifting sideways as they go.
  for (let i = 0; i < 12; i += 1) {
    let x = MINE.edge + Math.floor(random() * (MINE.width - MINE.edge * 2));
    const length = 2 + Math.floor(random() * 4);
    for (let step = 0; step < length; step += 1) {
      const y = SOIL_TOP + step;
      if (world.get(x, y) === DIRT) world.set(x, y, ROOT);
      if (random() < 0.5) x = clamp(x + (random() < 0.5 ? -1 : 1), MINE.edge, MINE.width - MINE.edge - 1);
    }
  }
}

/**
 * Flat sky over layered earth: a grass crust, three to five rows of soil chosen per column, then
 * stone. Cobble seams and a timber headframe near the spawn give every block kind a place to be
 * seen and taken, and the shallow ground is the cheap, fragile side of the mine.
 */
function buildWorld(random) {
  const soilDepth = new Uint8Array(MINE.width);
  for (let x = 0; x < MINE.width; x += 1) {
    soilDepth[x] = MINE.soilMin + Math.floor(random() * (MINE.soilMax - MINE.soilMin + 1));
  }

  const world = createWorld(MINE.width, MINE.height, (x, y) => {
    if (y < MINE.surfaceRow) return AIR;
    if (y === MINE.surfaceRow) return GRASS;
    if (y <= MINE.surfaceRow + soilDepth[x]) return DIRT;
    return STONE;
  });

  mixSoil(random, world);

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

  // Small clusters of cobble in the upper stone, so the rough stone look is met while digging.
  const cobbleTop = MINE.surfaceRow + MINE.soilMin + 1;
  for (let i = 0; i < 12; i += 1) {
    const cx = MINE.edge + Math.floor(random() * (MINE.width - MINE.edge * 2));
    const cy = cobbleTop + Math.floor(random() * 10);
    const w = 2 + Math.floor(random() * 2);
    const h = 2 + Math.floor(random() * 2);
    for (let y = cy; y < cy + h; y += 1) {
      for (let x = cx; x < cx + w; x += 1) {
        if (world.get(x, y) === STONE) world.set(x, y, COBBLE);
      }
    }
  }

  buildHeadframe(world);
  return world;
}

/**
 * A small ruined timber headframe standing on the grass beside the spawn: two posts, a plank roof
 * and a plank sill. It is the first wooden thing on screen, and the only place wood is easy to
 * find without digging deep.
 */
function buildHeadframe(world) {
  const left = MINE.spawnX - 11;
  const right = MINE.spawnX - 6;
  const ground = MINE.surfaceRow;
  for (let x = left - 1; x <= right + 1; x += 1) world.set(x, ground - 3, PLANK);
  for (const x of [left, right]) {
    world.set(x, ground - 2, WOOD);
    world.set(x, ground - 1, WOOD);
  }
  for (let x = left + 1; x < right; x += 1) world.set(x, ground - 1, PLANK);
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
    lightSpent: 0, // sum of BLOCK_COST over every block dug; the lamp is charged this, not a count
    gems: 0,
    depth: 0,
    reason: '',
    lamp: lampState({ spent: 0, depth: 0, elapsed: 0 }),
    slots: [],
    selected: 0,
  };

  function emptySlots() {
    return Array.from({ length: POCKET.size }, () => ({ kind: AIR, count: 0 }));
  }

  /**
   * File a dug block into the pocket: onto a matching stack first, then into the first empty slot
   * once that stack is full. A pocket with no room and no match leaves the block behind.
   */
  function pocket(block) {
    for (const slot of run.slots) {
      if (slot.kind === block && slot.count < POCKET.stack) {
        slot.count += 1;
        return;
      }
    }
    for (const slot of run.slots) {
      if (slot.kind === AIR) {
        slot.kind = block;
        slot.count = 1;
        return;
      }
    }
  }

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
    // Soil costs one light, stone three: the price comes from the block kind, never a flat rate.
    run.lightSpent += BLOCK_COST[block] ?? DEFAULT_BLOCK_COST;
    if (block === GEM) run.gems += 1;
    else pocket(block); // dug blocks are carried, not erased
  }

  /** Put the selected stack's block into an empty cell and spend one of it. */
  function place(mouse) {
    const slot = run.slots[run.selected];
    if (!slot || slot.kind === AIR || slot.count <= 0) return;
    const { x, y } = cellAt(mouse);
    if (!player.reaches(x, y) || world.get(x, y) !== AIR || player.overlaps(x, y)) return;
    world.set(x, y, slot.kind);
    slot.count -= 1;
    if (slot.count === 0) slot.kind = AIR;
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
    run.lightSpent = 0;
    run.gems = 0;
    run.depth = 0;
    run.reason = '';
    run.lamp = lampState({ spent: 0, depth: 0, elapsed: 0 });
    run.slots = emptySlots();
    run.selected = 0;
    updateCamera();
  }

  function step(dt, input) {
    if (run.mode !== MODE_PLAY) return;
    run.time += dt;

    if (input.slot >= 0 && input.slot < POCKET.size) run.selected = input.slot;
    if (input.dig) dig(input.mouse);
    if (input.place) place(input.mouse);
    player.update(dt, input.move, input.jump);
    updateCamera();

    const feet = player.body.y + PLAYER.height;
    const depth = Math.max(0, feet - MINE.surfaceRow);
    run.depth = depth;
    run.lamp = lampState({ spent: run.lightSpent, depth, elapsed: run.time });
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
