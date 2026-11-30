// All tuning for RUNEWRIGHT in one place. The world grid, the body box, the pocket, the camera and
// every spell read their numbers from here, so a balance change is a one-file change and no module
// can quietly drift out of step with another.
//
// Two groups live below: the physical sandbox first (blocks, sizes, movement, view, fog), then the
// magic on top of it (runes, CAHAYA, GABEN, seals, mantle rings, sparks).

/* --------------------------------------------------------------- the sandbox */

/** One simulation tick: the loop runs at 60 fixed steps a second. */
export const STEP = 1 / 60;

/** The canvas is drawn at this size and stretched to the window by CSS. */
export const VIEW = { width: 960, height: 540 };

// Block ids. AIR is the empty cell; every other id fills one. Glass and a flower pot are readable
// through, so the renderer keeps drawing whatever stands behind them.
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

/** Hotbar labels, so a chosen stack reads as a material name and not just a number. */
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

/** Cells across, up and deep. The playable lawn and cafe sit comfortably inside it. */
export const WORLD = {
  width: 96,
  height: 64,
  depth: 96,
};

// A human-sized box: 0.6 wide, 1.8 tall, eyes 1.62 above the feet. Reach is shared by the raycast,
// a dig and a build, so nothing can be touched outside it.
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

// Five pocket stacks. One kind fills a stack to `stack`, then spills into the next free slot; an
// empty slot is AIR with count 0.
export const POCKET = {
  size: 5,
  stack: 64,
};

/** Starting kit, so a plain right click builds something before the first dig. */
export const STARTER = [
  { kind: PLANK, count: 24 },
  { kind: GLASS, count: 6 },
  { kind: WOOL_WHITE, count: 8 },
];

// First person view: 70 degrees vertically, a pitch clamp just short of straight up/down so the
// horizon never flips, and mouse sensitivity in radians per pixel. Walking sideways rolls the view a
// few degrees (leanMax at full strafe), smoothed at leanSpeed and eased back to level when still.
export const CAMERA = {
  fov: (70 * Math.PI) / 180,
  near: 0.05,
  sensitivity: 0.0022,
  maxPitch: (89 * Math.PI) / 180,
  leanMax: 0.045,
  leanSpeed: 9,
};

// Draw distance and haze. Faces past `distance` are skipped; from fogStart to fogEnd their colour
// blends into the sky so the world edge dissolves instead of ending in a wall.
export const RENDER = {
  distance: 22,
  fogStart: 11,
  fogEnd: 22,
  skyTop: '#58aee8',
  skyMid: '#a6dcff',
  skyBottom: '#e2f5ff',
  fog: '#cfeafd',
};

/* ----------------------------------------------------------------- RUNEWRIGHT */

// The four runes in grammar order. Q, Shift+W, E and R press them; plain W still walks, so KUKUH
// needs the Shift to be read as a word instead of a step.
export const RUNES = ['BALIK', 'KUKUH', 'SULAP', 'JADI'];
export const RUNE_KEY = { BALIK: 'Q', KUKUH: 'W', SULAP: 'E', JADI: 'R' };
export const RUNE_COLOR = {
  BALIK: '#63f5d6',
  KUKUH: '#f2c14e',
  SULAP: '#b78cff',
  JADI: '#ff8a5c',
};

// CAHAYA: the light battery. It starts full, every rune costs the same 8, and three runes fit in one
// phrase. At zero the body freezes and the view goes black until the slow deadRegen climbs back to
// reviveAt. Open sky gives a quiet sunRegen trickle; a mantle ring is several times quicker.
//
// ESENSI: the purse. A dug cube pays 1, a rare material pays 2, and the mantle rings spend 1 a
// second to turn essence into light. A fall costs half the purse and returns a full battery.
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

// GABEN: the creature a misspoken phrase births. It appears spawnAheadMin..spawnAheadMax blocks in
// front, offset sideways so it is not hidden by the crosshair, rises out of the floor over riseTime,
// then drifts at a walking-pace deficit toward the body. Touching drains light; a BALIK aim ray
// removes one (or three, with SULAP BALIK). Ten at once is the ceiling.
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

// A rune seal: the glowing ring a landed phrase leaves on the face it touched. Seals own no cell;
// they fade on their own and the oldest is dropped once max are alive.
export const MARK = {
  life: 0.65,
  radius: 0.62,
  width: 2.6,
  max: 48,
};

// Three mantle rings out on the lawn. Standing within radius of the centre and near its ground
// level trades essencePerSec for lightPerSec.
export const MANTLE = {
  spots: [[36, 68], [64, 62], [28, 48]],
  radius: 1.7,
  height: 2.6,
  lightPerSec: 6,
  essencePerSec: 1,
};

// Spell sparks: a short, noisy burst so every cast is visible even in daylight.
export const PARTICLE = {
  burst: 9,
  life: 0.85,
  speed: 2.4,
  gravity: 7,
  size: 0.06,
};
