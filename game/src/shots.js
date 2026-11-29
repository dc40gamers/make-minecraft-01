// The three screenshot scenes, staged through the real run state so the HUD, camera and lamp meter
// are the ones a player sees. Nothing is fetched and nothing random happens here: `?seed=` builds
// the same mine, and these stages carve the same room into it every time.
import { AIR, GEM, PLAYER } from './config.js';
import { BURIED_REASON, MODE_LOST, MODE_PLAY } from './game.js';

const NEUTRAL_INPUT = {
  move: 0,
  jump: false,
  slot: -1,
  dig: false,
  place: false,
  mouse: { x: 0, y: 0 },
};

// A two-step gallery cut into stone. The tall half leaves three empty cells under its ceiling, which
// is about two thirds of the collapse limit at this depth, so those cells show clear cracks; the low
// half leaves two cells and only hairline cracks. Neither reaches 1.0, so the roof holds.
const GALLERY = {
  left: 26,
  right: 38,
  stepX: 32,
  ceilingRow: 28,
  tallFloor: 32,
  lowFloor: 31,
  standX: 29,
};

function carveGallery(game) {
  const { world } = game;
  for (let x = GALLERY.left; x <= GALLERY.right; x += 1) {
    const floor = x < GALLERY.stepX ? GALLERY.tallFloor : GALLERY.lowFloor;
    for (let y = GALLERY.ceilingRow + 1; y < floor; y += 1) world.set(x, y, AIR);
  }
  // A gem still embedded in the wall hints at what the lamp is being spent on.
  world.set(GALLERY.left - 2, GALLERY.ceilingRow + 1, GEM);
}

function standInGallery(game) {
  const { body } = game.player;
  body.x = GALLERY.standX + 0.5 - PLAYER.width / 2;
  body.y = GALLERY.tallFloor - PLAYER.height - 0.001;
  body.vx = 0;
  body.vy = 0;
  body.facing = 1;
  body.onGround = true;
}

/** Let the real step fill in the camera, depth and lamp from the staged position. */
function settle(game) {
  game.run.mode = MODE_PLAY;
  game.step(0, NEUTRAL_INPUT);
}

/** Full lamp, open sky, the digger at the mouth of the mine. */
function stageStart(game) {
  game.reset();
  settle(game);
}

/** Deep in the gallery: the lamp is critical and the ceiling above is cracked. */
function stagePlay(game) {
  game.reset();
  carveGallery(game);
  standInGallery(game);
  game.run.time = 30;
  game.run.blocksDug = 14;
  game.run.lightSpent = 76; // what fourteen stone blocks would have cost, so the lamp reads critical
  game.run.gems = 3;
  settle(game);
}

/** The same gallery, now the end screen: the roof came down and the reason reads plainly. */
function stageLost(game) {
  stagePlay(game);
  game.run.mode = MODE_LOST;
  game.run.reason = BURIED_REASON;
  game.run.time = 34;
  game.run.blocksDug = 23;
  game.run.lightSpent = 84;
  game.run.gems = 4;
}

export function stageShot(name, game) {
  if (name === 'start') stageStart(game);
  else if (name === 'end') stageLost(game);
  else stagePlay(game);
  return 0;
}
