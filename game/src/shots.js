// The three screenshot scenes. Each one is staged through the real game — the actual world, body,
// camera and HUD — so a screenshot shows what a player would see, not a separate mock-up. With
// `?shot=start|play|end` and a fixed `?seed=`, the same frame is produced every time: no random
// calls, no clock, and every position is either the spawn or a hand-picked cell.
import { FLOWER_POT, GLASS, LEAVES, PLANK, WOOL_BLACK, WOOD } from './config.js';

/** Point the view and settle the camera, then aim so the target outline matches the shot. */
function face(game, yaw, pitch) {
  game.camera.yaw = yaw;
  game.camera.pitch = pitch;
  game.camera.roll = 0;
  game.player.syncCamera(game.camera);
  game.aim();
}

/** Put the feet on the highest solid cell of a column, still and grounded, and face a direction. */
function stand(game, x, z, yaw, pitch) {
  const ground = game.world.topAt(Math.floor(x), Math.floor(z));
  const { body } = game.player;
  body.x = x;
  body.z = z;
  body.y = ground + 1;
  body.vx = 0;
  body.vy = 0;
  body.vz = 0;
  body.onGround = true;
  face(game, yaw, pitch);
}

/** A full pocket of building materials, so the hotbar reads as a kit rather than an empty hand. */
function stockPocket(game, last, selected) {
  game.run.slots = [
    { kind: PLANK, count: 24 },
    { kind: WOOD, count: 12 },
    { kind: GLASS, count: 9 },
    { kind: LEAVES, count: 16 },
    last,
  ];
  game.run.selected = selected;
}

/** At spawn, facing the cafe door: the view the entry card is laid over. */
function stageStart(game) {
  game.reset();
  face(game, 0, 0);
}

/**
 * On the gravel path a few steps from the cafe, looking at its front wall. BALIK is already pressed
 * into the open phrase, so the HUD shows the one-rune price of an ordinary dig.
 */
function stagePlay(game) {
  game.reset();
  stockPocket(game, { kind: WOOL_BLACK, count: 8 }, 2);
  stand(game, 47.5, 56.5, -0.4636, -0.03);
  game.magic.addRune('BALIK');
}

/** Up on the cafe roof, looking back over the awning and lawn toward the hills. */
function stageEnd(game) {
  game.reset();
  stockPocket(game, { kind: FLOWER_POT, count: 3 }, 4);
  stand(game, 48.5, 47.5, -2.2, -0.12);
}

/** Stage one named scene; an unknown name falls back to `play`, the most representative view. */
export function stageShot(name, game) {
  if (name === 'start') stageStart(game);
  else if (name === 'end') stageEnd(game);
  else stagePlay(game);
}
