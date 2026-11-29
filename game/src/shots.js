// The three screenshot scenes, staged through the real run state so the HUD and camera are the
// ones a player sees. Nothing is fetched and nothing random happens here: the same seed gives the
// same room, the same cracked ceiling and the same end screen every time.
import { AIR, PLAYER } from './config.js';
import { BURIED_REASON, MODE_LOST, MODE_PLAY, MODE_TITLE } from './game.js';

const NEUTRAL_INPUT = {
  move: 0,
  jump: false,
  slot: -1,
  dig: false,
  place: false,
  mouse: { x: 0, y: 0 },
};

// A low gallery under a three-cell-thick hollow: the ceiling cells sit at 94% of their collapse
// limit, so they crack hard without falling before the screenshot is taken.
const CHAMBER = {
  left: 27,
  width: 11,
  floorRow: 33,
  height: 3,
};

function carveChamber(game) {
  for (let y = CHAMBER.floorRow - CHAMBER.height; y < CHAMBER.floorRow; y += 1) {
    for (let x = CHAMBER.left; x < CHAMBER.left + CHAMBER.width; x += 1) {
      game.world.set(x, y, AIR);
    }
  }
}

function standInChamber(game) {
  const { body } = game.player;
  body.x = CHAMBER.left + CHAMBER.width / 2 - PLAYER.width / 2;
  body.y = CHAMBER.floorRow - PLAYER.height - 0.001;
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

function stageStart(game) {
  game.reset();
  game.run.mode = MODE_TITLE;
}

function stagePlay(game) {
  game.reset();
  carveChamber(game);
  standInChamber(game);
  game.run.time = 30;
  game.run.blocksDug = 10;
  game.run.gems = 3;
  settle(game);
}

function stageLost(game) {
  stagePlay(game);
  game.run.mode = MODE_LOST;
  game.run.reason = BURIED_REASON;
  game.run.time = 34;
  game.run.blocksDug = 23;
  game.run.gems = 4;
}

export function stageShot(name, game) {
  if (name === 'start') stageStart(game);
  else if (name === 'end') stageLost(game);
  else stagePlay(game);
  return 0;
}
