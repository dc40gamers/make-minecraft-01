// Every number the mine is tuned by, in one file, so the lamp, the roof and the world cannot drift
// apart. Depth is counted in blocks below the surface and grouped into tiers; a tier is an index
// into the LAMP/AMBIENT/ROOF arrays, clamped so the deepest gallery reuses the last entry.

export const STEP = 1 / 60;
export const VIEW = { width: 960, height: 540 };
export const TILE = 24; // screen pixels per world cell; the camera works in these units

export const BEST_KEY = 'veinlight.best';

export const AIR = 0;
export const STONE = 1;
export const DIRT = 2;
export const LAVA = 3;
export const GEM = 4;
export const GRASS = 5;
export const COBBLE = 6;
export const WOOD = 7;
export const PLANK = 8;
export const GRAVEL = 9;
export const ROOT = 10;

// Light spent cutting one block, by kind. Soil is the cheapest thing in the mine and stone is three
// times dearer; the pocket does not care what a block costs, but the lamp does.
export const BLOCK_COST = {
  [GRASS]: 1,
  [DIRT]: 1,
  [GRAVEL]: 1,
  [ROOT]: 1,
  [WOOD]: 2,
  [PLANK]: 2,
  [STONE]: 3,
  [COBBLE]: 3,
  [GEM]: 3,
  [LAVA]: 4,
};
export const DEFAULT_BLOCK_COST = 1;

// The pocket: five stacks the digger carries. Same-kind blocks share a stack up to `stack`, then
// spill into the next free slot; an empty slot has kind AIR and count 0.
export const POCKET = {
  size: 5,
  stack: 64,
};

export const PLAYER = {
  width: 0.8,
  height: 1.6,
  speed: 6,
  jump: 13,
  gravity: 32,
  reach: 5,
};

// The lamp is the only light source. Digging spends it at the cut block's own price from BLOCK_COST,
// the flame spends it slowly on its own, and the shallow surface zone gives a little back so that
// climbing out reads as relief. Cheap soil still costs travel and burn, so depth stays a budget.
export const LAMP = {
  max: 100,
  burnPerSecond: 0.5, // the flame burns even when nothing is being dug
  surfaceZone: 12, // blocks below the surface that still breathe
  surfaceBonusPerBlock: 1.5, // light returned per block of that zone the digger is standing in
  criticalRatio: 0.25, // at or below this share of max the HUD warns
};

// How much light the rock swallows at each tier; index = depth tier. The renderer darkens by this,
// and the lamp model uses the same tier so light and darkness always agree.
export const AMBIENT = {
  tierHeight: 12, // blocks per depth tier
  darkness: [0.12, 0.3, 0.48, 0.66],
};

// Gems are the win condition: carry this many back to the surface before the lamp dies. Keeping the
// first tier gem-free forces the trip to go down instead of farming the safe layer.
export const ORE = {
  target: 6,
  minTier: 1,
};

// A roof cell bears load according to what it is made of and how deep it sits, and gives way at a
// share of that strength. Soil is the frailest ceiling in the mine, stone and cobble the strongest,
// so the cheap ground is the one that comes down on you: a bare soil ceiling over four dug cells
// gives way where stone holds until six. Each empty cell directly below adds `stressPerGap`, so a
// tall cave pushes harder on its ceiling than a low one; `maxGaps` caps the count so one shaft
// cannot make the stress unbounded.
export const ROOF = {
  strength: {
    [GRASS]: 9,
    [DIRT]: 8,
    [GRAVEL]: 6,
    [ROOT]: 9,
    [WOOD]: 10,
    [PLANK]: 9,
    [STONE]: 14,
    [COBBLE]: 13,
  },
  fallbackStrength: 10, // gem, lava and any unlisted kind
  depthScale: [1, 0.9, 0.8, 0.7], // bearing multiplier per depth tier, clamped at the last
  collapseAt: [0.8, 0.72, 0.64, 0.56],
  stressPerGap: 2,
  maxGaps: 8,
};
