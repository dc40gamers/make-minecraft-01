// The sandbox rules, now read through the Rune grammar. step() advances the fixed simulation: it
// moves the player, syncs the camera, aims the raycast, reads queued runes into the open phrase and
// turns held mouse buttons into spells. Plain right click still builds from the pocket; every dig and
// every magical build is a composed phrase, paid for in CAHAYA, and digs pay out ESENSI.
import { AIR, GABEN, MAGIC, MANTLE, MARK, PARTICLE, PLAYER, POCKET, RUNE_COLOR, STARTER, STONE } from './config.js';
import { createCamera } from './camera.js';
import { createGabens } from './gaben.js';
import { createMagic } from './magic.js';
import { createPlayer } from './player.js';
import { raycastVoxel } from './raycast.js';
import { buildWorld } from './world.js';

const DIG_INTERVAL = 0.22; // holding the button repeats at this pace
const PLACE_INTERVAL = 0.22;
// A click that lands right after a rune press waits out this guard, so the rune reaches the open
// phrase before the click is resolved instead of being read as a plain dig.
const RUNE_CLICK_GUARD = 0.25;
const RARE = new Set(MAGIC.rareBlocks);

export function createGame(random) {
  const built = buildWorld(random);
  const { world, spawn } = built;
  const player = createPlayer(world);
  const camera = createCamera();
  const magic = createMagic();
  const gabens = createGabens();
  const particles = [];
  const marks = []; // rune seals left glowing on the faces a spell touched
  const mantles = built.mantles;

  const run = {
    time: 0,
    slots: [],
    selected: 0,
    target: null,
    digTimer: 0,
    placeTimer: 0,
    runeGuard: 0,
    pendingClick: null,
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

  /** A burst of fading rune sparks at a world point. */
  function burst(x, y, z, color, count = PARTICLE.burst) {
    for (let i = 0; i < count; i += 1) {
      const theta = random() * Math.PI * 2;
      const lift = random() * 2 - 0.6;
      const speed = PARTICLE.speed * (0.35 + random() * 0.65);
      particles.push({
        x,
        y,
        z,
        vx: Math.cos(theta) * speed,
        vy: lift * speed,
        vz: Math.sin(theta) * speed,
        life: PARTICLE.life * (0.6 + random() * 0.4),
        max: PARTICLE.life,
        color,
      });
    }
  }

  function updateParticles(dt) {
    for (let i = particles.length - 1; i >= 0; i -= 1) {
      const p = particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        particles.splice(i, 1);
        continue;
      }
      p.vy -= PARTICLE.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
    }
  }

  /**
   * A seal on the face a spell just worked on. The ring floats a hair off the block so it never
   * z-fights, and owns no world cell, so it cannot be dug and vanishes on its own.
   */
  function seal(x, y, z, nx, ny, nz, color) {
    if (marks.length >= MARK.max) marks.shift();
    marks.push({
      x: x + 0.5 + nx * 0.52,
      y: y + 0.5 + ny * 0.52,
      z: z + 0.5 + nz * 0.52,
      nx,
      ny,
      nz,
      color,
      life: MARK.life,
      max: MARK.life,
    });
  }

  function updateMarks(dt) {
    for (let i = marks.length - 1; i >= 0; i -= 1) {
      marks[i].life -= dt;
      if (marks[i].life <= 0) marks.splice(i, 1);
    }
  }

  /**
   * A normal dig can shake the ceiling loose: the rock above drops into the hole. KUKUH suppresses
   * this, which is the whole point of the sturdy phrase.
   */
  function collapseCeiling(x, y, z) {
    if (random() > MAGIC.collapseChance) return;
    let fillY = y;
    for (let depth = 0; depth < MAGIC.collapseDepth; depth += 1) {
      const sourceY = y + 1 + depth;
      if (!world.solid(x, sourceY, z)) break;
      if (!world.solid(x, sourceY + 1, z)) break; // a surface block, not a ceiling
      const kind = world.get(x, sourceY, z);
      world.set(x, sourceY, z, AIR);
      world.set(x, fillY, z, kind);
      fillY += 1;
    }
    burst(x + 0.5, y + 0.9, z + 0.5, '#b6a68a', 5);
  }

  /** Remove one cube by magic: into the pocket, plus essence, sparks, and maybe a collapse. */
  function digCube(hit, sturdy) {
    if (!hit) return false;
    const kind = world.get(hit.x, hit.y, hit.z);
    if (kind === AIR) return false;
    world.set(hit.x, hit.y, hit.z, AIR);
    pocket(kind);
    magic.gainEssence(RARE.has(kind) ? MAGIC.essencePerRare : MAGIC.essencePerCube);
    burst(hit.x + 0.5, hit.y + 0.5, hit.z + 0.5, RUNE_COLOR.BALIK);
    seal(hit.x, hit.y, hit.z, hit.nx, hit.ny, hit.nz, RUNE_COLOR.BALIK);
    if (!sturdy) collapseCeiling(hit.x, hit.y, hit.z);
    return true;
  }

  /** Build a line of cells against the hit face. `free` spends no pocket stock. */
  function placeLine(hit, count, free) {
    if (!hit) return false;
    let x = hit.x + hit.nx;
    let y = hit.y + hit.ny;
    let z = hit.z + hit.nz;
    let placed = false;

    for (let i = 0; i < count; i += 1) {
      const stack = run.slots[run.selected];
      if (!stack || stack.kind === AIR || stack.count <= 0) break;
      if (!world.inside(x, y, z)) break;
      if (world.get(x, y, z) !== AIR) break;
      if (player.overlapsBlock(x, y, z)) break; // never seal the builder inside a block

      world.set(x, y, z, stack.kind);
      if (!free) {
        stack.count -= 1;
        if (stack.count === 0) stack.kind = AIR;
      }
      burst(x + 0.5, y + 0.5, z + 0.5, RUNE_COLOR.JADI, 4);
      // The new cube's face toward the caster is the far side of the hit face's normal.
      seal(x, y, z, -hit.nx, -hit.ny, -hit.nz, RUNE_COLOR.JADI);
      placed = true;

      x += hit.nx;
      y += hit.ny;
      z += hit.nz;
    }
    return placed;
  }

  function dig(hit) {
    return digCube(hit, false);
  }

  function place(hit) {
    return placeLine(hit, 1, false);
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

  /** Pop every GABEN the BALIK aim ray passes through. */
  function clearGabens() {
    const killed = gabens.killOnRay(
      { x: camera.x, y: camera.y, z: camera.z },
      camera.forward,
      PLAYER.reach,
      GABEN.killRadius,
    );
    for (const g of killed) burst(g.x, g.y, g.z, '#a98cff', 12);
    return killed.length;
  }

  function misspell(reason) {
    gabens.spawnAhead(player, camera, random);
    magic.flash = 1;
    magic.say(reason === 'cahaya' ? 'CAHAYA TIDAK CUKUP' : 'EJAAN SALAH');
    magic.cancel();
  }

  /**
   * Close the phrase with a click. An empty phrase does nothing on a dig and plain-builds on a place;
   * a phrase outside the grammar, or one the battery cannot pay for, births a GABEN.
   */
  function cast(action, hit) {
    if (magic.dead) return;
    const spell = magic.resolve(action);

    if (spell.type === 'none') {
      if (action === 'place') place(hit);
      return;
    }
    if (spell.type === 'invalid') {
      misspell(spell.reason);
      return;
    }

    magic.spend(spell.cost);
    magic.cancel();

    if (spell.id !== 'jadi-place' && spell.id !== 'sulap-place') clearGabens();

    switch (spell.id) {
      case 'balik':
        dig(hit);
        break;
      case 'kukuh-balik':
        digCube(hit, true);
        break;
      case 'jadi-balik':
        if (hit && world.get(hit.x, hit.y, hit.z) !== AIR) {
          world.set(hit.x, hit.y, hit.z, STONE);
          burst(hit.x + 0.5, hit.y + 0.5, hit.z + 0.5, RUNE_COLOR.JADI, 10);
          seal(hit.x, hit.y, hit.z, hit.nx, hit.ny, hit.nz, RUNE_COLOR.JADI);
        }
        break;
      case 'sulap-balik': {
        let origin = { x: camera.x, y: camera.y, z: camera.z };
        let remaining = PLAYER.reach;
        for (let i = 0; i < 3; i += 1) {
          const next = raycastVoxel(world, origin, camera.forward, remaining);
          if (!next) break;
          digCube(next, false);
          const advance = next.distance + 0.05;
          origin = {
            x: origin.x + camera.forward.x * advance,
            y: origin.y + camera.forward.y * advance,
            z: origin.z + camera.forward.z * advance,
          };
          remaining -= advance;
          if (remaining <= 0.5) break;
        }
        break;
      }
      case 'jadi-place':
        placeLine(hit, 1, true);
        break;
      case 'sulap-place':
        placeLine(hit, 3, false);
        break;
      default:
        break;
    }
  }

  /** Standing on a mantle ring: within its radius and near its ground level. */
  function onMantle() {
    for (const mantle of mantles) {
      const dx = player.body.x - mantle.x;
      const dz = player.body.z - mantle.z;
      if (dx * dx + dz * dz <= MANTLE.radius * MANTLE.radius
        && Math.abs(player.body.y - mantle.y) <= MANTLE.height) return true;
    }
    return false;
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
    run.runeGuard = 0;
    run.pendingClick = null;
    magic.reset();
    gabens.clear();
    particles.length = 0;
    marks.length = 0;
    aim();
  }

  function dieFall() {
    player.spawn(spawn.x, spawn.y, spawn.z);
    camera.yaw = 0;
    camera.pitch = 0;
    player.syncCamera(camera);
    magic.die();
    run.digTimer = 0;
    run.placeTimer = 0;
    run.runeGuard = 0;
    run.pendingClick = null;
  }

  function step(dt, input) {
    run.time += dt;

    // Lean the view into the walk; a frozen body leans on nothing, so it eases level while dark.
    const walk = magic.dead ? { x: 0, z: 0 } : input.move;
    camera.lean(dt, walk.x, walk.z);

    if (!magic.dead) {
      if (input.slot >= 0 && input.slot < POCKET.size) run.selected = input.slot;

      player.update(dt, input.move.x, input.move.z, input.jump);
      if (player.body.y < -8) dieFall();
      player.syncCamera(camera);

      if (input.cancel) magic.cancel();
      for (const rune of input.runes) magic.addRune(rune);
      if (input.runes.length > 0) run.runeGuard = RUNE_CLICK_GUARD;

      magic.update(dt, onMantle());

      const hit = aim();

      run.runeGuard = Math.max(0, run.runeGuard - dt);
      run.digTimer = Math.max(0, run.digTimer - dt);
      run.placeTimer = Math.max(0, run.placeTimer - dt);

      if (run.runeGuard > 0) {
        // Hold the click until the rune guard expires; keep only the latest click so a double press
        // cannot turn into two casts when the guard lifts.
        if (input.dig) run.pendingClick = 'dig';
        if (input.place) run.pendingClick = 'place';
        run.digTimer = 0;
        run.placeTimer = 0;
      } else {
        let action = run.pendingClick;
        run.pendingClick = null;
        if (!action && input.dig && run.digTimer === 0) action = 'dig';
        if (!action && input.place && run.placeTimer === 0) action = 'place';

        if (action === 'dig') {
          cast('dig', hit);
          run.digTimer = DIG_INTERVAL;
        } else if (action === 'place') {
          cast('place', hit);
          run.placeTimer = PLACE_INTERVAL;
        }
      }
      if (!input.dig) run.digTimer = 0;
      if (!input.place) run.placeTimer = 0;
    } else {
      // Dark: the body and the phrase are frozen, only the wait for light moves.
      player.syncCamera(camera);
      magic.update(dt, false);
      run.digTimer = 0;
      run.placeTimer = 0;
      run.runeGuard = 0;
      run.pendingClick = null;
    }

    gabens.update(dt, player, magic);
    updateParticles(dt);
    updateMarks(dt);
  }

  reset();
  return {
    run,
    world,
    player,
    camera,
    magic,
    gabens,
    particles,
    marks,
    mantles,
    spawn: built.spawn,
    baseY: built.baseY,
    cafe: built.cafe,
    reset,
    step,
    aim,
  };
}
