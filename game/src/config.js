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
