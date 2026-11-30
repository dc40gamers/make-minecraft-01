// The world and the pass that fills it. Every block lives in one flat Uint8Array of block ids,
// addressed as (y * depth + z) * width + x with y up, so the whole map costs one byte per cell and
// a column is a short run of adjacent bytes. Out-of-bounds reads answer AIR and out-of-bounds writes
// are dropped, which lets the builders below work without bounds checks of their own.
//
// Generation runs top-down in meaning but bottom-up in code: value noise gives the surface heights,
// strata fill every column, a 3D field hollows the caves, a bore cuts a walk-in tunnel, the lawn is
// flattened, the cafe and its yard are placed on that flat ground, trees are planted around it, and
// the mantle rings are found by asking the finished grid where their column tops ended up.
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

// The levelled grounds: the lawn is flat all the way out to the tree line, and the cafe stands on
// the inner rectangle. Keeping the plot larger than the building leaves a walkable skirt of grass
// and room for the path, benches and pots without cutting into the hills.
const LAWN = { x0: 38, x1: 58, z0: 40, z1: 64 };
const CAFE = { x0: 42, x1: 54, z0: 42, z1: 52 };
const SPAWN = { x: 48.5, z: 58.5 };

// Trees stand outside the lawn so their canopies never crowd the roof. The entrance tunnel is bored
// on the far side of the map, well clear of both.
const TREES = [
  [32, 54],
  [62, 50],
  [60, 68],
  [34, 70],
  [68, 36],
  [28, 42],
  [64, 28],
  [30, 62],
  [72, 58],
];

// Two pots flank the cafe door, two more dress the lawn beside the spawn path.
const POTS = [[45, 53], [51, 53], [41, 60], [55, 60]];

/** A fresh, empty grid. The accessors are the only way the rest of the game touches cells. */
export function createWorld(width, height, depth) {
  const cells = new Uint8Array(width * height * depth);
  const rowBytes = width;
  const sliceBytes = width * depth;

  function inside(x, y, z) {
    return x >= 0 && x < width && y >= 0 && y < height && z >= 0 && z < depth;
  }

  function get(x, y, z) {
    if (!inside(x, y, z)) return AIR;
    return cells[y * sliceBytes + z * rowBytes + x];
  }

  function set(x, y, z, block) {
    if (!inside(x, y, z)) return;
    cells[y * sliceBytes + z * rowBytes + x] = block;
  }

  function solid(x, y, z) {
    return get(x, y, z) !== AIR;
  }

  // Whether a cell hides the face touching it. Glass and flower pots are see-through, so the
  // renderer must keep the face behind them; everything else is opaque.
  function opaque(x, y, z) {
    const block = get(x, y, z);
    return block !== AIR && block !== GLASS && block !== FLOWER_POT;
  }

  /** Topmost solid cell of a column, or -1 if the column is empty. */
  function topAt(x, z) {
    for (let y = height - 1; y >= 0; y -= 1) {
      if (solid(x, y, z)) return y;
    }
    return -1;
  }

  return { width, height, depth, get, set, solid, opaque, topAt, inside };
}

/* --------------------------------------------------------------------- noise */

// A tiny integer hash. Two dimensions take the column coordinates, three add the row; both fold the
// result to [0, 1). The salts are arbitrary odd constants, picked so the bit mixing does not settle
// into visible stripes when the noise is sampled a whole block at a time.
function hash2(x, z, salt) {
  let h = Math.imul(x, 0x27d4eb2d) ^ Math.imul(z, 0x165667b1) ^ Math.imul(salt, 0x9e3779b1);
  h ^= h >>> 15;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

function hash3(x, y, z, salt) {
  let h = Math.imul(x, 0x27d4eb2d)
    ^ Math.imul(y, 0x9e3779b1)
    ^ Math.imul(z, 0x165667b1)
    ^ Math.imul(salt, 0x85ebca6b);
  h ^= h >>> 15;
  h = Math.imul(h, 0x27d4eb2d);
  h ^= h >>> 12;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

/** Smoothstep, used to ease the lattice values between whole cells. */
function ease(t) {
  return t * t * (3 - 2 * t);
}

function mix(a, b, t) {
  return a + (b - a) * t;
}

/** Bilinear value noise over the integer lattice. */
function noise2(x, z, salt) {
  const xi = Math.floor(x);
  const zi = Math.floor(z);
  const tx = ease(x - xi);
  const tz = ease(z - zi);
  const near = mix(hash2(xi, zi, salt), hash2(xi + 1, zi, salt), tx);
  const far = mix(hash2(xi, zi + 1, salt), hash2(xi + 1, zi + 1, salt), tx);
  return mix(near, far, tz);
}

/** Trilinear value noise, the cave field's one building block. */
function noise3(x, y, z, salt) {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const zi = Math.floor(z);
  const tx = ease(x - xi);
  const ty = ease(y - yi);
  const tz = ease(z - zi);

  const c000 = hash3(xi, yi, zi, salt);
  const c100 = hash3(xi + 1, yi, zi, salt);
  const c010 = hash3(xi, yi + 1, zi, salt);
  const c110 = hash3(xi + 1, yi + 1, zi, salt);
  const c001 = hash3(xi, yi, zi + 1, salt);
  const c101 = hash3(xi + 1, yi, zi + 1, salt);
  const c011 = hash3(xi, yi + 1, zi + 1, salt);
  const c111 = hash3(xi + 1, yi + 1, zi + 1, salt);

  const low = mix(mix(c000, c100, tx), mix(c010, c110, tx), ty);
  const high = mix(mix(c001, c101, tx), mix(c011, c111, tx), ty);
  return mix(low, high, tz);
}

/**
 * The ground height of a column: a broad ridge, a medium swell and a little grain, each at its own
 * frequency. Three octaves are enough to read as hills without making the lawn-sized cafe sit at an
 * angle; the plot is levelled afterwards anyway.
 */
function surfaceHeight(x, z, seed) {
  const ridge = noise2(x * 0.028, z * 0.028, seed) - 0.5;
  const swell = noise2(x * 0.07, z * 0.07, seed + 17) - 0.5;
  const grain = noise2(x * 0.17, z * 0.17, seed + 31) - 0.5;
  return Math.round(28 + ridge * 16 + swell * 5 + grain * 1.5);
}

/** Two octaves of a 3D field; cave cells are the ones where this climbs past the threshold. */
function caveField(x, y, z, seed) {
  const broad = noise3(x * 0.085, y * 0.13, z * 0.085, seed + 77);
  const detail = noise3(x * 0.19, y * 0.26, z * 0.19, seed + 91);
  return broad * 0.72 + detail * 0.28;
}

/* ------------------------------------------------------------------ terrain */

/** Hollow out a rough ball of air. Used for both the cave decoration and the entrance bore. */
function carveBall(world, cx, cy, cz, radius) {
  const x0 = Math.floor(cx - radius);
  const x1 = Math.ceil(cx + radius);
  const y0 = Math.max(1, Math.floor(cy - radius));
  const y1 = Math.ceil(cy + radius);
  const z0 = Math.floor(cz - radius);
  const z1 = Math.ceil(cz + radius);
  const radius2 = radius * radius;

  for (let y = y0; y <= y1; y += 1) {
    for (let z = z0; z <= z1; z += 1) {
      for (let x = x0; x <= x1; x += 1) {
        const dx = x + 0.5 - cx;
        const dy = y + 0.5 - cy;
        const dz = z + 0.5 - cz;
        if (dx * dx + dy * dy + dz * dz <= radius2) world.set(x, y, z, AIR);
      }
    }
  }
}

/** A wandering shaft from the far corner of the map down to the cave layer. */
function boreEntrance(world, tops, random) {
  let x = 68.5;
  let z = 74.5;
  let y = tops[74 * world.width + 68] + 1;

  // The bore drifts a little each bite, so it is walkable rather than a sheer drop, and stops
  // before it reaches the bottom of the world.
  for (let bite = 0; bite < 46 && y > 8; bite += 1) {
    carveBall(world, x, y, z, 1.7);
    x += (random() - 0.5) * 1.2;
    z += (random() - 0.5) * 1.2;
    y -= 0.55;
  }
}

/**
 * Fill every column: stone at the bottom, three rows of soil under the surface, grass on top, then
 * carve the caves out of the rock. Returns the height map so later passes can flatten the lawn at
 * the same level the spawn column came out at.
 */
function layStrata(world, seed) {
  const { width, height, depth } = world;
  const tops = new Int16Array(width * depth);

  for (let z = 0; z < depth; z += 1) {
    for (let x = 0; x < width; x += 1) {
      let top = surfaceHeight(x, z, seed);
      top = Math.max(8, Math.min(height - 12, top));
      tops[z * width + x] = top;

      for (let y = 0; y <= top; y += 1) {
        let block = STONE;
        if (y === top) block = GRASS;
        else if (y >= top - 3) block = DIRT;
        world.set(x, y, z, block);
      }
    }
  }

  // Caves stop short of the surface and of the very bottom, so the lawn never opens unexpectedly
  // and the world still has a floor.
  for (let z = 0; z < depth; z += 1) {
    for (let x = 0; x < width; x += 1) {
      const top = tops[z * width + x];
      for (let y = 1; y < top - 5; y += 1) {
        if (caveField(x, y, z, seed) > 0.63) world.set(x, y, z, AIR);
      }
    }
  }

  return tops;
}

/** Replace the hills under the cafe with a flat, honest lawn: grass, soil, then rock. */
function flattenLawn(world, ground) {
  for (let z = LAWN.z0; z <= LAWN.z1; z += 1) {
    for (let x = LAWN.x0; x <= LAWN.x1; x += 1) {
      for (let y = 0; y < ground; y += 1) {
        world.set(x, y, z, y >= ground - 3 ? DIRT : STONE);
      }
      world.set(x, ground, z, GRASS);
      for (let y = ground + 1; y < world.height; y += 1) world.set(x, y, z, AIR);
    }
  }
}

/* --------------------------------------------------------------------- cafe */

/**
 * The cafe, built the same way a player would build it: a plank floor, a post-and-plank frame three
 * rows tall, glass either side of a two-block doorway, a wooden roof with a one-block overhang, a
 * striped wool awning, a pergola carrying a glass lantern, planters, and two benches facing the
 * path. Every piece sits on the ground or on another piece, and the doorway is left clear.
 */
function buildCafe(world, ground) {
  const { x0, x1, z0, z1 } = CAFE;
  const wallBottom = ground + 1;
  const wallTop = ground + 3;

  // Floor.
  for (let z = z0; z <= z1; z += 1) {
    for (let x = x0; x <= x1; x += 1) world.set(x, ground, z, PLANK);
  }

  // Front and back walls: posts only at the four corners and at the top and bottom courses.
  for (let y = wallBottom; y <= wallTop; y += 1) {
    for (let x = x0; x <= x1; x += 1) {
      const corner = (x === x0 || x === x1) && (y === wallBottom || y === wallTop);
      world.set(x, y, z0, corner ? WOOD : PLANK);
      world.set(x, y, z1, corner ? WOOD : PLANK);
    }
    // Side walls, with the same post pattern at their ends.
    for (let z = z0; z <= z1; z += 1) {
      const corner = (z === z0 || z === z1) && (y === wallBottom || y === wallTop);
      world.set(x0, y, z, corner ? WOOD : PLANK);
      world.set(x1, y, z, corner ? WOOD : PLANK);
    }
  }

  // Four windows along the front, one either side of the door at the back, and two per side wall.
  for (const x of [43, 44, 52, 53]) world.set(x, ground + 2, z1, GLASS);
  for (const x of [44, 52]) world.set(x, ground + 2, z0, GLASS);
  for (const z of [46, 49]) {
    world.set(x0, ground + 2, z, GLASS);
    world.set(x1, ground + 2, z, GLASS);
  }

  // The doorway: two cells of air, framed by solid wood posts and a lintel.
  world.set(48, ground + 1, z1, AIR);
  world.set(48, ground + 2, z1, AIR);
  for (let y = wallBottom; y <= wallTop; y += 1) {
    world.set(47, y, z1, WOOD);
    world.set(49, y, z1, WOOD);
  }
  world.set(48, wallTop, z1, WOOD);

  // Roof: planks inside a wooden rim, overhanging one block on the sides and back. The front edge
  // is left as a plain rim so it reads as an eave over the awning instead of a second wall.
  for (let z = z0 - 1; z <= z1; z += 1) {
    for (let x = x0 - 1; x <= x1 + 1; x += 1) {
      const rim = x === x0 - 1 || x === x1 + 1 || z === z0 - 1 || z === z1;
      world.set(x, wallTop + 1, z, rim ? WOOD : PLANK);
    }
  }

  // The awning: alternating black and white wool, hanging one course below the eave and one block
  // proud of the front wall, so it shades the door and both front windows.
  for (let x = x0 + 1; x <= x1 - 1; x += 1) {
    const stripe = (x - x0) % 2 === 0 ? WOOL_BLACK : WOOL_WHITE;
    world.set(x, wallTop, z1 + 1, stripe);
  }

  // Pergola: two posts, a beam across them and a row of rafters. The lantern hangs from the middle
  // rafter on its own glass cell, under a black wool cap, so it never floats.
  for (const x of [45, 51]) {
    for (let y = wallBottom; y <= wallTop; y += 1) world.set(x, y, z1 + 2, WOOD);
  }
  for (let x = 45; x <= 51; x += 1) world.set(x, wallTop + 1, z1 + 2, WOOD);
  for (let x = 46; x <= 50; x += 1) world.set(x, wallTop + 1, z1 + 3, WOOD);
  world.set(48, wallTop + 1, z1 + 3, WOOL_BLACK);
  world.set(48, wallTop, z1 + 3, GLASS);

  // Planters: leaves in the front windows and at the pergola post heads.
  world.set(44, ground + 2, z1 + 1, LEAVES);
  world.set(52, ground + 2, z1 + 1, LEAVES);
  world.set(45, wallTop, z1 + 3, LEAVES);
  world.set(51, wallTop, z1 + 3, LEAVES);

  // Two benches face the path. The back stands one course behind the seat, so the seat is readable
  // from spawn and both parts rest on the ground rather than in the air.
  for (const x of [43, 44, 45, 51, 52, 53]) {
    world.set(x, ground + 1, z1 + 4, WOOD);
    world.set(x, ground + 2, z1 + 4, WOOD);
    world.set(x, ground + 1, z1 + 5, PLANK);
  }
}

/** A gravel path from the door to the spawn, with flower pots along the lawn edge. */
function buildYard(world, ground) {
  for (let z = CAFE.z1 + 1; z <= 58; z += 1) {
    for (let x = 47; x <= 49; x += 1) world.set(x, ground, z, GRAVEL);
  }
  // Two extra gravel cells past the lawn edge, so the path points at the spawn instead of ending
  // at the grass with no answer.
  world.set(48, ground, 59, GRAVEL);
  world.set(48, ground, 60, GRAVEL);

  for (const [x, z] of POTS) world.set(x, ground + 1, z, FLOWER_POT);
}

/* -------------------------------------------------------------------- trees */

/**
 * Roots: two cells of wood running outward under the grass, on each of the four sides. They are
 * cosmetic but they anchor the trunk: a tree on a slope no longer looks like it was dropped on the
 * hill, and digging out the soil beside it exposes a root rather than a floating canopy.
 */
function sinkRoots(world, x, z, ground) {
  for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    for (let step = 1; step <= 2; step += 1) {
      const rx = x + dx * step;
      const rz = z + dz * step;
      const surface = world.get(rx, ground, rz);
      if (surface !== GRASS && surface !== DIRT) break;

      world.set(rx, ground, rz, WOOD);
      if (world.get(rx, ground - 1, rz) === DIRT) world.set(rx, ground - 1, rz, WOOD);
    }
  }
}

/**
 * A trunk of four to six blocks under a trimmed leaf crown. The canopy is two blocks wide at its
 * waist and one at the tips, with corners removed so it reads as round; only air is replaced, so a
 * tree never punches a hole in the cafe or another tree.
 */
function plantTree(world, x, z, random) {
  const ground = world.topAt(x, z);
  if (ground < 4) return;

  const trunk = 4 + Math.floor(random() * 3);
  for (let i = 1; i <= trunk; i += 1) world.set(x, ground + i, z, WOOD);

  const crown = ground + trunk;
  for (let dy = -2; dy <= 2; dy += 1) {
    const reach = dy > 1 || dy < -1 ? 1 : 2;
    for (let dx = -reach; dx <= reach; dx += 1) {
      for (let dz = -reach; dz <= reach; dz += 1) {
        if (dx === 0 && dz === 0 && dy <= 0) continue; // the trunk already owns these cells
        if (Math.abs(dx) === reach && Math.abs(dz) === reach) continue; // clip the square corners
        if (world.get(x + dx, crown + dy, z + dz) === AIR) {
          world.set(x + dx, crown + dy, z + dz, LEAVES);
        }
      }
    }
  }

  sinkRoots(world, x, z, ground);
}

/* ------------------------------------------------------------------ mantles */

/** Place the three mantle rings on whatever ground their columns ended up with. */
function findMantles(world) {
  const rings = [];
  for (const [x, z] of MANTLE.spots) {
    const ground = world.topAt(x, z);
    if (ground < 1) continue;
    rings.push({ x: x + 0.5, y: ground + 1, z: z + 0.5 });
  }
  return rings;
}

/* ------------------------------------------------------------------- build */

/**
 * Build a whole world from one seeded random source and report the facts the rules need: the grid,
 * the spawn point, the level the lawn was flattened to, the cafe centre for the shot staging, and
 * the mantle rings.
 */
export function buildWorld(random) {
  const seed = Math.floor(random() * 0xffffffff);
  const { width, height, depth } = WORLD;
  const world = createWorld(width, height, depth);

  const tops = layStrata(world, seed);
  boreEntrance(world, tops, random);

  // The spawn column decides the lawn level, so the feet always land on grass.
  const ground = tops[Math.floor(SPAWN.z) * width + Math.floor(SPAWN.x)];
  flattenLawn(world, ground);
  buildCafe(world, ground);
  buildYard(world, ground);

  for (const [x, z] of TREES) plantTree(world, x, z, random);

  return {
    world,
    spawn: { x: SPAWN.x, y: ground + 1, z: SPAWN.z },
    baseY: ground,
    cafe: { x: (CAFE.x0 + CAFE.x1 + 1) / 2, z: (CAFE.z0 + CAFE.z1 + 1) / 2 },
    mantles: findMantles(world),
  };
}
