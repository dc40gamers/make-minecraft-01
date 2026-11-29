// The sandbox rules. step() advances the fixed simulation: it moves the player, syncs the camera,
// aims the raycast, and turns held mouse buttons into digs and placements. Dug blocks are filed into
// the five-stack pocket; the selected stack is what right click builds with.
import { AIR, PLAYER, POCKET, STARTER } from './config.js';
import { createCamera } from './camera.js';
import { createPlayer } from './player.js';
import { raycastVoxel } from './raycast.js';
import { buildWorld } from './world.js';

const DIG_INTERVAL = 0.22; // holding the button repeats at this pace
const PLACE_INTERVAL = 0.22;

export function createGame(random) {
  const built = buildWorld(random);
  const { world, spawn } = built;
  const player = createPlayer(world);
  const camera = createCamera();

  const run = {
    time: 0,
    slots: [],
    selected: 0,
    target: null,
    digTimer: 0,
    placeTimer: 0,
  };

  function emptySlots() {
    return Array.from({ length: POCKET.size }, () => ({ kind: AIR, count: 0 }));
  }

  /** File a dug block onto a matching stack, then into the first empty slot. Full pocket: lost. */
  function pocket(kind) {
    for (const stack of run.slots) {
      if (stack.kind === kind && stack.count < POCKET.stack) {
        stack.count += 1;
        return;
      }
    }
    for (const stack of run.slots) {
      if (stack.kind === AIR) {
        stack.kind = kind;
        stack.count = 1;
        return;
      }
    }
  }

  function aim() {
    const direction = camera.forward;
    run.target = raycastVoxel(
      world,
      { x: camera.x, y: camera.y, z: camera.z },
      direction,
      PLAYER.reach,
    );
    return run.target;
  }

  function dig(hit) {
    if (!hit) return;
    const kind = world.get(hit.x, hit.y, hit.z);
    if (kind === AIR) return;
    world.set(hit.x, hit.y, hit.z, AIR);
    pocket(kind);
  }

  function place(hit) {
    if (!hit) return;
    const stack = run.slots[run.selected];
    if (!stack || stack.kind === AIR || stack.count <= 0) return;
    const x = hit.x + hit.nx;
    const y = hit.y + hit.ny;
    const z = hit.z + hit.nz;
    if (!world.inside(x, y, z)) return;
    if (world.get(x, y, z) !== AIR) return;
    if (player.overlapsBlock(x, y, z)) return; // never seal the builder inside a block
    world.set(x, y, z, stack.kind);
    stack.count -= 1;
    if (stack.count === 0) stack.kind = AIR;
  }

  function reset() {
    player.spawn(spawn.x, spawn.y, spawn.z);
    camera.yaw = 0;
    camera.pitch = 0;
    player.syncCamera(camera);

    run.time = 0;
    run.slots = emptySlots();
    for (let i = 0; i < STARTER.length && i < POCKET.size; i += 1) {
      run.slots[i] = { kind: STARTER[i].kind, count: STARTER[i].count };
    }
    run.selected = 0;
    run.target = null;
    run.digTimer = 0;
    run.placeTimer = 0;
    aim();
  }

  function step(dt, input) {
    run.time += dt;

    if (input.slot >= 0 && input.slot < POCKET.size) run.selected = input.slot;

    player.update(dt, input.move.x, input.move.z, input.jump);
    if (player.body.y < -8) {
      player.spawn(spawn.x, spawn.y, spawn.z);
      camera.yaw = 0;
      camera.pitch = 0;
    }
    player.syncCamera(camera);

    const hit = aim();

    run.digTimer = Math.max(0, run.digTimer - dt);
    run.placeTimer = Math.max(0, run.placeTimer - dt);
    if (input.dig && hit && run.digTimer === 0) {
      dig(hit);
      run.digTimer = DIG_INTERVAL;
    }
    if (!input.dig) run.digTimer = 0;

    if (input.place && hit && run.placeTimer === 0) {
      place(hit);
      run.placeTimer = PLACE_INTERVAL;
    }
    if (!input.place) run.placeTimer = 0;
  }

  reset();
  return { run, world, player, camera, spawn: built.spawn, baseY: built.baseY, cabin: built.cabin, reset, step, aim };
}
