// The 3D voxel world and its generation. Cells live in one flat Uint8Array indexed by (x, y, z),
// y pointing up. Opaque() knows that air, glass and a flower pot let the face behind them show, and
// the buildWorld() pass below lays out rolling grass hills, caves, a small timber cafe and a few trees.
import {
  AIR,
  DIRT,
  FLOWER_POT,
  GLASS,
  GRASS,
  GRAVEL,
  LEAVES,
  MANTLE,
  PLANK,
  STONE,
  WOOD,
  WOOL_BLACK,
  WOOL_WHITE,
  WORLD,
} from './config.js';

// The lawn around the cafe is levelled so the building stands on flat ground; the tree line sits
// outside it and the cave mouth is cut well away from both.
const PLOT = { x0: 38, x1: 58, z0: 40, z1: 64 };
const CAFE = { x0: 42, x1: 54, z0: 42, z1: 52 };
const SPAWN = { x: 48.5, z: 58.5 };
const TREE_SPOTS = [
  [32, 54], [62, 50], [60, 68], [34, 70], [68, 36], [28, 42], [64, 28], [30, 62], [72, 58],
];
// Two pots flank the cafe door; the other two dress the lawn by the spawn.
const POT_SPOTS = [[45, 53], [51, 53], [41, 60], [55, 60]];

export function createWorld(width, height, depth) {
  const cells = new Uint8Array(width * height * depth);
  const strideZ = width;
  const strideY = width * depth;

  function inside(x, y, z) {
    return x >= 0 && x < width && y >= 0 && y < height && z >= 0 && z < depth;
  }

  function get(x, y, z) {
    if (!inside(x, y, z)) return AIR;
    return cells[y * strideY + z * strideZ + x];
  }

  function set(x, y, z, block) {
    if (!inside(x, y, z)) return;
    cells[y * strideY + z * strideZ + x] = block;
  }

  function solid(x, y, z) {
    return get(x, y, z) !== AIR;
  }

  // A face can be skipped when the cell behind it is fully opaque. Glass and a flower pot are not:
  // the renderer must keep the faces behind them alive so they show through.
  function opaque(x, y, z) {
    const kind = get(x, y, z);
    return kind !== AIR && kind !== GLASS && kind !== FLOWER_POT;
  }

  /** The highest solid row in a column, or -1 for an empty column. */
  function topAt(x, z) {
    for (let y = height - 1; y >= 0; y -= 1) if (solid(x, y, z)) return y;
    return -1;
  }

  return { width, height, depth, get, set, solid, opaque, topAt, inside };
}

/* ------------------------------------------------------------------ noise */

function hash2(x, z, seed) {
  let h = Math.imul(x, 374761393) ^ Math.imul(z, 668265263) ^ Math.imul(seed, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function hash3(x, y, z, seed) {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 2246822519) ^ Math.imul(seed, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function smooth(t) {
  return t * t * (3 - 2 * t);
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function noise2(x, z, seed) {
  const x0 = Math.floor(x);
  const z0 = Math.floor(z);
  const fx = smooth(x - x0);
  const fz = smooth(z - z0);
  const a = hash2(x0, z0, seed);
  const b = hash2(x0 + 1, z0, seed);
  const c = hash2(x0, z0 + 1, seed);
  const d = hash2(x0 + 1, z0 + 1, seed);
  return lerp(lerp(a, b, fx), lerp(c, d, fx), fz);
}

function noise3(x, y, z, seed) {
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const z0 = Math.floor(z);
  const fx = smooth(x - x0);
  const fy = smooth(y - y0);
  const fz = smooth(z - z0);
  const n000 = hash3(x0, y0, z0, seed);
  const n100 = hash3(x0 + 1, y0, z0, seed);
  const n010 = hash3(x0, y0 + 1, z0, seed);
  const n110 = hash3(x0 + 1, y0 + 1, z0, seed);
  const n001 = hash3(x0, y0, z0 + 1, seed);
  const n101 = hash3(x0 + 1, y0, z0 + 1, seed);
  const n011 = hash3(x0, y0 + 1, z0 + 1, seed);
  const n111 = hash3(x0 + 1, y0 + 1, z0 + 1, seed);
  const low = lerp(lerp(n000, n100, fx), lerp(n010, n110, fx), fy);
  const high = lerp(lerp(n001, n101, fx), lerp(n011, n111, fx), fy);
  return lerp(low, high, fz);
}

/** Rolling ground: a broad ridge, a medium swell and a little surface roughness. */
function heightAt(x, z, seed) {
  const ridge = noise2(x * 0.028, z * 0.028, seed) - 0.5;
  const swell = noise2(x * 0.07, z * 0.07, seed + 17) - 0.5;
  const grit = noise2(x * 0.17, z * 0.17, seed + 31) - 0.5;
  return Math.round(28 + ridge * 16 + swell * 5 + grit * 1.5);
}

/** Two octaves of 3D noise: the caves are the places where it climbs over its threshold. */
function caveNoise(x, y, z, seed) {
  return noise3(x * 0.085, y * 0.13, z * 0.085, seed + 77) * 0.72
    + noise3(x * 0.19, y * 0.26, z * 0.19, seed + 91) * 0.28;
}

/* --------------------------------------------------------------- building */

function carveSphere(world, cx, cy, cz, radius) {
  const x0 = Math.floor(cx - radius);
  const x1 = Math.ceil(cx + radius);
  const y0 = Math.max(1, Math.floor(cy - radius));
  const y1 = Math.ceil(cy + radius);
  const z0 = Math.floor(cz - radius);
  const z1 = Math.ceil(cz + radius);
  for (let y = y0; y <= y1; y += 1) {
    for (let z = z0; z <= z1; z += 1) {
      for (let x = x0; x <= x1; x += 1) {
        const dx = x + 0.5 - cx;
        const dy = y + 0.5 - cy;
        const dz = z + 0.5 - cz;
        if (dx * dx + dy * dy + dz * dz <= radius * radius) world.set(x, y, z, AIR);
      }
    }
  }
}

/** A slanted tunnel from the surface down into the cave layer, so the underground is walkable in. */
function carveEntrance(world, heights, random) {
  const startX = 68;
  const startZ = 74;
  let cx = startX + 0.5;
  let cz = startZ + 0.5;
  let cy = heights[startZ * world.width + startX] + 1;
  for (let i = 0; i < 46 && cy > 8; i += 1) {
    carveSphere(world, cx, cy, cz, 1.7);
    cx += (random() - 0.5) * 1.2;
    cz += (random() - 0.5) * 1.2;
    cy -= 0.55;
  }
}

/** Grass over dirt over stone for every column, then carve the caves out of the rock below. */
function layTerrain(world, seed) {
  const { width, depth, height } = world;
  const heights = new Int16Array(width * depth);
  for (let z = 0; z < depth; z += 1) {
    for (let x = 0; x < width; x += 1) {
      const h = Math.max(8, Math.min(height - 12, heightAt(x, z, seed)));
      heights[z * width + x] = h;
      for (let y = 0; y <= h; y += 1) {
        let block = STONE;
        if (y === h) block = GRASS;
        else if (y >= h - 3) block = DIRT;
        world.set(x, y, z, block);
      }
    }
  }
  for (let z = 0; z < depth; z += 1) {
    for (let x = 0; x < width; x += 1) {
      const h = heights[z * width + x];
      for (let y = 1; y < h - 5; y += 1) {
        if (caveNoise(x, y, z, seed) > 0.63) world.set(x, y, z, AIR);
      }
    }
  }
  return heights;
}

/** Level the lawn under and around the cafe: fresh grass on top, packed soil and rock below. */
function levelPlot(world, baseY) {
  for (let z = PLOT.z0; z <= PLOT.z1; z += 1) {
    for (let x = PLOT.x0; x <= PLOT.x1; x += 1) {
      for (let y = 0; y < baseY; y += 1) world.set(x, y, z, y >= baseY - 3 ? DIRT : STONE);
      world.set(x, baseY, z, GRASS);
      for (let y = baseY + 1; y < world.height; y += 1) world.set(x, y, z, AIR);
    }
  }
}

/**
 * A small cafe on a wood frame: plank walls, two glass windows either side of the door, a striped
 * wool awning, a wooden pergola with a hanging lantern, benches and flower pots. Every piece rests
 * on the ground or on the building, and the door opening stays clear so the player can walk through.
 */
function buildCafe(world, baseY) {
  const { x0, x1, z0, z1 } = CAFE;
  const wallBase = baseY + 1;
  const wallTop = baseY + 3;

  for (let z = z0; z <= z1; z += 1) {
    for (let x = x0; x <= x1; x += 1) world.set(x, baseY, z, PLANK);
  }

  for (let y = wallBase; y <= wallTop; y += 1) {
    for (let x = x0; x <= x1; x += 1) {
      const frame = (x === x0 || x === x1) && (y === wallBase || y === wallTop);
      world.set(x, y, z0, frame ? WOOD : PLANK);
      world.set(x, y, z1, frame ? WOOD : PLANK);
    }
    for (let z = z0; z <= z1; z += 1) {
      const frame = (z === z0 || z === z1) && (y === wallBase || y === wallTop);
      world.set(x0, y, z, frame ? WOOD : PLANK);
      world.set(x1, y, z, frame ? WOOD : PLANK);
    }
  }

  // Two windows either side of the door on the front wall, plus one on each side wall.
  for (const x of [43, 44, 52, 53]) world.set(x, baseY + 2, z1, GLASS);
  for (const x of [44, 52]) world.set(x, baseY + 2, z0, GLASS);
  for (const z of [46, 49]) {
    world.set(x0, baseY + 2, z, GLASS);
    world.set(x1, baseY + 2, z, GLASS);
  }

  // A two-block doorway in the south wall, centred on the gravel path, with a wood frame and lintel.
  world.set(48, baseY + 1, z1, AIR);
  world.set(48, baseY + 2, z1, AIR);
  for (let y = wallBase; y <= wallTop; y += 1) {
    world.set(47, y, z1, WOOD);
    world.set(49, y, z1, WOOD);
  }
  world.set(48, wallTop, z1, WOOD);

  // Roof with one block of overhang at the sides and back; the front stays clear so the striped
  // awning is not hidden under the eaves.
  for (let z = z0 - 1; z <= z1; z += 1) {
    for (let x = x0 - 1; x <= x1 + 1; x += 1) {
      const edge = x === x0 - 1 || x === x1 + 1 || z === z0 - 1 || z === z1;
      world.set(x, wallTop + 1, z, edge ? WOOD : PLANK);
    }
  }

  // A striped wool awning over the door and both windows, one course below the eaves.
  for (let x = x0 + 1; x <= x1 - 1; x += 1) {
    world.set(x, wallTop, z1 + 1, (x - x0) % 2 === 0 ? WOOL_BLACK : WOOL_WHITE);
  }

  // Wooden pergola on two posts. The beam and rafters sit on the post tops, and the lantern hangs
  // from the rafter, so nothing floats.
  for (const x of [45, 51]) {
    for (let y = wallBase; y <= wallTop; y += 1) world.set(x, y, z1 + 2, WOOD);
  }
  for (let x = 45; x <= 51; x += 1) world.set(x, wallTop + 1, z1 + 2, WOOD);
  for (let x = 46; x <= 50; x += 1) world.set(x, wallTop + 1, z1 + 3, WOOD);
  world.set(48, wallTop + 1, z1 + 3, WOOL_BLACK);
  world.set(48, wallTop, z1 + 3, GLASS);

  // Leafy planters under the awning and on the pergola posts.
  world.set(44, baseY + 2, z1 + 1, LEAVES);
  world.set(52, baseY + 2, z1 + 1, LEAVES);
  world.set(45, wallTop, z1 + 3, LEAVES);
  world.set(51, wallTop, z1 + 3, LEAVES);

  // Two wooden benches face the path from across the lawn: a plank seat with a wood back in front
  // of it, so the seat reads from the spawn side and no part of the bench floats.
  for (const x of [43, 44, 45, 51, 52, 53]) {
    world.set(x, baseY + 1, z1 + 4, WOOD);
    world.set(x, baseY + 2, z1 + 4, WOOD);
    world.set(x, baseY + 1, z1 + 5, PLANK);
  }
}

/** A gravelled path from the doorway to the spawn, and flower pots along the edge of the lawn. */
function buildYard(world, baseY) {
  for (let z = CAFE.z1 + 1; z <= 58; z += 1) {
    for (let x = 47; x <= 49; x += 1) world.set(x, baseY, z, GRAVEL);
  }
  world.set(48, baseY, 59, GRAVEL);
  world.set(48, baseY, 60, GRAVEL);
  for (const [x, z] of POT_SPOTS) world.set(x, baseY + 1, z, FLOWER_POT);
}

/** A wooden trunk under a trimmed leaf canopy. Only air is replaced, so nothing is overwritten. */
function plantTree(world, x, z, random) {
  const ground = world.topAt(x, z);
  if (ground < 4) return;
  const trunk = 4 + Math.floor(random() * 3);
  for (let i = 1; i <= trunk; i += 1) world.set(x, ground + i, z, WOOD);
  const top = ground + trunk;
  for (let dy = -2; dy <= 2; dy += 1) {
    const radius = dy > 1 || dy < -1 ? 1 : 2;
    for (let dx = -radius; dx <= radius; dx += 1) {
      for (let dz = -radius; dz <= radius; dz += 1) {
        if (dx === 0 && dz === 0 && dy <= 0) continue; // the trunk is already there
        if (Math.abs(dx) === radius && Math.abs(dz) === radius) continue; // round the corners
        if (world.get(x + dx, top + dy, z + dz) === AIR) world.set(x + dx, top + dy, z + dz, LEAVES);
      }
    }
  }
}

/** Three mantle rings on open ground, each sat on its own surface so the ring lies flat. */
function scatterMantles(world) {
  const mantles = [];
  for (const [x, z] of MANTLE.spots) {
    const ground = world.topAt(x, z);
    if (ground < 1) continue;
    mantles.push({ x: x + 0.5, y: ground + 1, z: z + 0.5 });
  }
  return mantles;
}

/** Build the whole world and report where the player wakes up and where the cafe stands. */
export function buildWorld(random) {
  const seed = Math.floor(random() * 0xffffffff);
  const { width, height, depth } = WORLD;
  const world = createWorld(width, height, depth);
  const heights = layTerrain(world, seed);
  carveEntrance(world, heights, random);

  const baseY = heights[Math.floor(SPAWN.z) * width + Math.floor(SPAWN.x)];
  levelPlot(world, baseY);
  buildCafe(world, baseY);
  buildYard(world, baseY);
  for (const [x, z] of TREE_SPOTS) plantTree(world, x, z, random);

  return {
    world,
    spawn: { x: SPAWN.x, y: baseY + 1, z: SPAWN.z },
    baseY,
    cafe: { x: (CAFE.x0 + CAFE.x1 + 1) / 2, z: (CAFE.z0 + CAFE.z1 + 1) / 2 },
    mantles: scatterMantles(world),
  };
}
