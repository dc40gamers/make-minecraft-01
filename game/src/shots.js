// The three screenshot scenes, staged through the real world and camera so the view, target
// outline and hotbar are the ones a player sees. `?seed=` builds the same terrain every time.
import { AIR, FLOWER_POT, GLASS, LEAVES, PLANK, WOOD, WOOL_BLACK } from './config.js';

/** Stand on the highest solid block in a column and face the given way. */
function standOn(game, x, z, yaw, pitch) {
  const ground = game.world.topAt(Math.floor(x), Math.floor(z));
  const { body } = game.player;
  body.x = x;
  body.z = z;
  body.y = ground + 1;
  body.vx = 0;
  body.vy = 0;
  body.vz = 0;
  body.onGround = true;
  game.camera.yaw = yaw;
  game.camera.pitch = pitch;
  game.player.syncCamera(game.camera);
  game.aim();
}

/** Full pocket, a little of each decorative material, so the hotbar reads as a kit. */
function fillPocket(game) {
  game.run.slots = [
    { kind: PLANK, count: 24 },
    { kind: WOOD, count: 12 },
    { kind: GLASS, count: 9 },
    { kind: LEAVES, count: 16 },
    { kind: AIR, count: 0 },
  ];
  game.run.slots[4] = { kind: WOOL_BLACK, count: 8 };
  game.run.selected = 2;
}

/** At spawn, facing the cabin door: the opening view. */
function stageStart(game) {
  game.reset();
}

/** Beside the flower pots, looking across the lawn at the cabin. */
function stagePlay(game) {
  game.reset();
  fillPocket(game);
  standOn(game, 44.5, 62.5, Math.atan2(48 - 44.5, 62.5 - 47), -0.06);
  game.run.slots[4] = { kind: FLOWER_POT, count: 2 };
}

/** On the roof, looking down over the build toward the hills. */
function stageEnd(game) {
  game.reset();
  fillPocket(game);
  const { body } = game.player;
  body.x = 48.5;
  body.z = 47.5;
  body.y = game.baseY + 5;
  body.vx = 0;
  body.vy = 0;
  body.vz = 0;
  body.onGround = true;
  game.camera.yaw = -2.2;
  game.camera.pitch = -0.12;
  game.player.syncCamera(game.camera);
  game.aim();
}

export function stageShot(name, game) {
  if (name === 'start') stageStart(game);
  else if (name === 'end') stageEnd(game);
  else stagePlay(game);
}
