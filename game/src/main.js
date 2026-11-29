// Boot and the one loop: mouse look is applied per frame, the sandbox advances in fixed 1/60 s
// steps, and the renderer paints the world afterwards. Clicking the canvas captures the pointer and
// starts play; releasing it (Escape) freezes the world behind the entry card.
//
// ?seed=N fixes the world. ?shot=start|play|end (with &seed=N) stages that scene, paints it twice
// and sets window.__shotReady for a screenshot.
import { STEP } from './config.js';
import { createRandom } from './random.js';
import { createGame } from './game.js';
import { createInput } from './input.js';
import { createRenderer } from './render.js';
import { stageShot } from './shots.js';

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const game = createGame(createRandom(seed));
window.__game = game; // handle for the browser checks, the game itself never reads it
const renderer = createRenderer(canvas);

function runShot(name) {
  stageShot(name, game);
  window.__shotScene = name;
}

function runGame() {
  const input = createInput(canvas);
  let accumulator = 0;
  let last = performance.now();
  // Runes are read per frame but only the first fixed step of a frame applies them. Keep them here
  // when that frame runs no step at all, so a high-refresh display cannot swallow a press.
  let pendingRunes = [];

  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min((now - last) / 1000, 0.1);
    last = now;

    const look = input.takeLook();
    if (look.x !== 0 || look.y !== 0) game.camera.look(look.x, look.y);

    const locked = input.locked();
    if (locked) {
      const slot = input.takeSlot();
      pendingRunes.push(...input.takeRunes());
      const cancel = input.takeCancel();
      accumulator += dt;
      let stepCount = 0;
      while (accumulator >= STEP && stepCount < 5) {
        game.step(STEP, {
          move: input.move(game.camera.yaw),
          jump: input.jump(),
          dig: input.dig(),
          place: input.place(),
          slot: stepCount === 0 ? slot : -1,
          runes: stepCount === 0 ? pendingRunes : [],
          cancel: stepCount === 0 ? cancel : false,
        });
        if (stepCount === 0) pendingRunes = [];
        accumulator -= STEP;
        stepCount += 1;
      }
    } else {
      input.takeRunes();
      input.takeCancel();
      pendingRunes = [];
      accumulator = 0;
    }

    // A staged scene still renders the HUD unless it is the title card, and it keeps stepping so the
    // page stays playable: a screenshot URL used to paint twice and freeze, which killed every key.
    const showHud = window.__shotScene !== 'start';
    renderer.draw(game, locked || showHud);
    if (window.__shotScene) window.__shotReady = true;
  }

  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
runGame();
