// One place for every number the mine needs, so the light, roof and world modules cannot drift apart.
// Blocks are plain integers in a Uint8Array grid; AIR is the only empty cell.

export const STEP = 1 / 60;
export const VIEW = { width: 960, height: 540 };
export const TILE = 24; // screen pixels per world cell; the camera works in these units

export const BEST_KEY = 'veinlight.best';

export const AIR = 0;
export const STONE = 1;
export const DIRT = 2;
export const LAVA = 3;
export const GEM = 4;

export const PLAYER = {
  width: 0.8,
  height: 1.6,
  speed: 6,
  jump: 13,
  gravity: 32,
  reach: 5,
};

// The lamp is the only light down here: digging burns it, the dark burns it, and climbing back
// toward fresh air gives some back. `max` is what a full lamp holds at the surface.
export const LAMP = {
  max: 100,
  drainPerBlock: 3,       // light spent by one block at the first depth tier
  drainPerTier: 2,        // extra cost for every tier deeper, since the rock is hungrier
  burnPerSecond: 0.5,     // the flame itself, so standing still is not free
  surfaceZone: 12,        // blocks below the surface that still breathe; climbing into them helps
  surfaceBonusPerBlock: 1.5,
  criticalRatio: 0.25,    // at or below this share of max the lamp is critical
};

// How much of the lamp's light the rock swallows at each depth tier; index = depth tier.
export const AMBIENT = {
  tierHeight: 12,
  darkness: [0.12, 0.3, 0.48, 0.66],
};

// Gems are the win condition: carry this many to the surface before the lamp dies.
export const ORE = {
  target: 6,
  minTier: 1,             // no gems in the first tier, so the trip always goes down
};

// A roof cell holds less as it gets deeper, and gives way at a share of its strength.
// `stressPerGap` is the load each empty cell directly below adds; `maxGaps` bounds the count.
export const ROOF = {
  strength: [14, 12, 10, 8],
  collapseAt: [0.8, 0.72, 0.64, 0.56],
  stressPerGap: 2,
  maxGaps: 8,
};
