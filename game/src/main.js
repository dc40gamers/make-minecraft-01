// Boot the voxel sandbox: capture the canvas, build the world from a seed, wire input and the
// renderer, then drive one fixed 1/60 s simulation loop with mouse look applied per frame.
// Clicking the canvas captures the pointer and starts play; releasing it (Escape) freezes the
// world behind the entry card. ?seed=N fixes the world; ?shot=start|play|end stages a scene.
import { STEP } from './config.js';
import { createRandom } from './random.js';
import { createGame } from './game.js';
import { createInput } from './input.js';
import { createRenderer } from './render.js';
import { stageShot } from './shots.js';

const params = new URLSearchParams(window.location.search);
const shotName = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 0x100000000);

const canvas = document.getElementById('game');
const game = createGame(createRandom(seed));
window.__game = game;
const renderer = createRenderer(canvas);

if (shotName) {
  stageShot(shotName, game);
  window.__shotScene = shotName;
}

const input = createInput(canvas);

let accumulator = 0;
let lastTime = performance.now();
let pendingRunes = [];

function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min((now - lastTime) / 1000, 0.1);
  lastTime = now;

  const look = input.takeLook();
  if (look.x !== 0 || look.y !== 0) game.camera.look(look.x, look.y);

  const locked = input.locked();
  if (locked) {
    const slot = input.takeSlot();
    pendingRunes.push(...input.takeRunes());
    const cancel = input.takeCancel();
    accumulator += dt;
    let steps = 0;
    while (accumulator >= STEP && steps < 5) {
      game.step(STEP, {
        move: input.move(game.camera.yaw),
        jump: input.jump(),
        dig: input.dig(),
        place: input.place(),
        slot: steps === 0 ? slot : -1,
        runes: steps === 0 ? pendingRunes : [],
        cancel: steps === 0 ? cancel : false,
      });
      if (steps === 0) pendingRunes = [];
      accumulator -= STEP;
      steps += 1;
    }
  } else {
    input.takeRunes();
    input.takeCancel();
    pendingRunes = [];
    accumulator = 0;
  }

  const showHud = window.__shotScene !== 'start';
  renderer.draw(game, locked || showHud);
  if (window.__shotScene) window.__shotReady = true;
}

requestAnimationFrame(frame);
