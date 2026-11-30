// Every tuning number the voxel sandbox is built from, in one file. The world grid, the player box,
// the pocket and the first-person camera all read their sizes and speeds from here, so a change in
// one place cannot leave another module out of step.

export const STEP = 1 / 60;
export const VIEW = { width: 960, height: 540 };

// Block ids. Anything that is not AIR fills a cell; GLASS and FLOWER_POT are see-through, so the
// renderer keeps drawing the faces behind them.
export const AIR = 0;
export const GRASS = 1;
export const DIRT = 2;
export const STONE = 3;
export const COBBLE = 4;
export const GRAVEL = 5;
export const WOOD = 6;
export const PLANK = 7;
export const GLASS = 8;
export const WOOL_WHITE = 9;
export const WOOL_BLACK = 10;
export const LEAVES = 11;
export const FLOWER_POT = 12;

// Names for the hotbar label, so a selected stack reads as a material rather than a number.
export const BLOCK_NAME = {
  [AIR]: 'Empty',
  [GRASS]: 'Grass',
  [DIRT]: 'Dirt',
  [STONE]: 'Stone',
  [COBBLE]: 'Cobble',
  [GRAVEL]: 'Gravel',
  [WOOD]: 'Log',
  [PLANK]: 'Planks',
  [GLASS]: 'Glass',
  [WOOL_WHITE]: 'White wool',
  [WOOL_BLACK]: 'Black wool',
  [LEAVES]: 'Leaves',
  [FLOWER_POT]: 'Flower pot',
};

export const WORLD = {
  width: 96,
  height: 64,
  depth: 96,
};

// A Minecraft-proportioned body: 0.6 wide, 1.8 tall, eyes at 1.62 above the feet. The reach is the
// five blocks the raycast may travel, so digging and placing share one limit.
export const PLAYER = {
  width: 0.6,
  height: 1.8,
  eye: 1.62,
  speed: 5.4,
  jump: 9,
  gravity: 28,
  terminal: 40,
  reach: 5,
};

// The pocket: five stacks the digger carries. Same-kind blocks share a stack up to `stack`, then
// spill into the next free slot; an empty slot has kind AIR and count 0.
export const POCKET = {
  size: 5,
  stack: 64,
};

// A few blocks to build with before the first dig, so right click does something on the first click.
export const STARTER = [
  { kind: PLANK, count: 24 },
  { kind: GLASS, count: 6 },
  { kind: WOOL_WHITE, count: 8 },
];

// First-person view: 70 degree vertical field of view, eyes that never roll past straight up or
// down, and a mouse sensitivity in radians per pixel.
export const CAMERA = {
  fov: (70 * Math.PI) / 180,
  near: 0.05,
  sensitivity: 0.0022,
  maxPitch: (89 * Math.PI) / 180,
};

// Faces beyond `distance` are not drawn at all; between fogStart and fogEnd they fade into the sky
// colour, so the edge of the loaded world disappears into haze instead of ending in a hard line.
export const RENDER = {
  distance: 22,
  fogStart: 11,
  fogEnd: 22,
  skyTop: '#58aee8',
  skyMid: '#a6dcff',
  skyBottom: '#e2f5ff',
  fog: '#cfeafd',
};

/* ------------------------------------------------------------- RUNEWRIGHT */

// The four runes the player carries, in the order they read in the spell grammar. Q, (Shift+)W, E
// and R press them; W stays walk-forward, so KUKUH takes Shift to start a phrase without walking.
export const RUNES = ['BALIK', 'KUKUH', 'SULAP', 'JADI'];
export const RUNE_KEY = { BALIK: 'Q', KUKUH: 'W', SULAP: 'E', JADI: 'R' };
export const RUNE_COLOR = {
  BALIK: '#63f5d6',
  KUKUH: '#f2c14e',
  SULAP: '#b78cff',
  JADI: '#ff8a5c',
};

// CAHAYA is the battery every spell burns: 8 light per rune, so a three-rune phrase costs 24. At 0
// the screen goes black and the wizard can only wait for the slow dead regen to bring it back.
// Standing under open sky also earns a quiet trickle, so daylight is the slow way back instead of a
// dead end; the mantle circles are still four times faster. ESENSI is the purse: 1 per dug cube, 2 for
// a rare one, and the mantle circles burn 1 per second.
export const MAGIC = {
  lightMax: 100,
  runeCost: 8,
  maxDraft: 3,
  essencePerCube: 1,
  essencePerRare: 2,
  rareBlocks: [GLASS, WOOL_BLACK, FLOWER_POT],
  collapseChance: 0.28,
  collapseDepth: 2,
  deadRegen: 2.5,
  sunRegen: 1.4,
  reviveAt: 8,
};

// GABEN: a small dark cube born from a misspoken phrase. It is born three to four blocks out and a
// little to the side, so it reads as a creature rather than a smudge on the lens, then climbs out of
// the floor over `riseTime`. It drifts toward the player slower than they walk, and only eats light
// once it is properly touching; BALIK aimed at it pops it.
export const GABEN = {
  speed: 0.75,
  drain: 3,
  touch: 0.55,
  spawnAheadMin: 3,
  spawnAheadMax: 4,
  spawnSide: 1.1,
  spawnHeight: 1.15,
  riseTime: 1.0,
  killRadius: 0.9,
  max: 10,
  size: 0.45,
};

// A rune seal: when a phrase lands, the touched cube wears a glowing ring on its face for a moment.
export const MARK = {
  life: 0.65,
  radius: 0.62,
  width: 2.6,
  max: 48,
};

// MANTEL rings: standing in one refills light 6 a second while it eats 1 essence a second.
export const MANTLE = {
  spots: [[36, 68], [64, 62], [28, 48]],
  radius: 1.7,
  height: 2.6,
  lightPerSec: 6,
  essencePerSec: 1,
};

// Magic-made rubble: bright rune sparks that fade, so every spell is visibly noisy.
export const PARTICLE = {
  burst: 9,
  life: 0.85,
  speed: 2.4,
  gravity: 7,
  size: 0.06,
};
