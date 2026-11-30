// The rules of RUNEWRIGHT. The world has no hands to swing: a click closes the rune phrase held in
// magic, and the phrase plus the click side decides what happens. This module owns the state around
// that exchange — the pocket, the aim ray, the repeat timers, the seals and sparks, the cave-in
// chance, the respawn — and advances all of it one fixed step at a time.
//
// A step does five things in order: lean the view with the walk, move the body (unless the light has
// gone out), read the runes and the mantle ring into the magic meters, aim at whatever cube the
// crosshair is on, and finally close any click that is due into a spell. The order matters: a rune
// pressed in the same frame as a click has to reach the phrase before the click is read, so a short
// guard holds the click back and only the last click in that window survives.
import {
  AIR,
  GABEN,
  MAGIC,
  MANTLE,
  MARK,
  PARTICLE,
  PLAYER,
  POCKET,
  RUNE_COLOR,
  STARTER,
  STONE,
} from './config.js';
import { createCamera } from './camera.js';
import { createGabens } from './gaben.js';
import { createMagic } from './magic.js';
import { createPlayer } from './player.js';
import { raycastVoxel } from './raycast.js';
import { buildWorld } from './world.js';

// Holding a mouse button repeats its action at this pace. The two sides keep their own timer so a
// dig and a build do not starve each other when both buttons are down.
const DIG_REPEAT = 0.22;
const PLACE_REPEAT = 0.22;

// How long after a rune press a click is held. The rune enters the phrase first, then the click is
// resolved against the phrase the player meant, not the empty one they started with.
const RUNE_SETTLE = 0.25;

const RARE = new Set(MAGIC.rareBlocks);
const TAU = Math.PI * 2;

export function createGame(random) {
  const built = buildWorld(random);
  const { world, spawn } = built;
  const player = createPlayer(world);
  const camera = createCamera();
  const magic = createMagic();
  const gabens = createGabens();

  const particles = [];
  const marks = [];
  const mantles = built.mantles;

  // Everything a run carries between steps. `slots` is the five-stack pocket, `selected` is the
  // stack a build draws from, and the three timers pace clicks against rune presses.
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

  /* ---------------------------------------------------------------- pocket */

  function emptyPocket() {
    return Array.from({ length: POCKET.size }, () => ({ kind: AIR, count: 0 }));
  }

  /**
   * File one dug cube away: top up an existing stack of the same kind, otherwise take the first
   * empty slot. A full pocket silently loses the cube, which is the price of carrying no more.
   */
  function stow(kind) {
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

  /* --------------------------------------------------------------- effects */

  /** A short fountain of rune sparks. Colour is the rune that paid for the change. */
  function sparkBurst(x, y, z, color, count = PARTICLE.burst) {
    for (let i = 0; i < count; i += 1) {
      const angle = random() * TAU;
      const lift = random() * 2 - 0.6;
      const speed = PARTICLE.speed * (0.35 + random() * 0.65);
      particles.push({
        x,
        y,
        z,
        vx: Math.cos(angle) * speed,
        vy: lift * speed,
        vz: Math.sin(angle) * speed,
        life: PARTICLE.life * (0.6 + random() * 0.4),
        max: PARTICLE.life,
        color,
      });
    }
  }

  function advanceParticles(dt) {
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
   * A seal is the glowing ring a landed phrase leaves on the face it changed. It is not a cell and
   * cannot be dug; it floats just off the surface so it never z-fights, fades on its own, and the
   * oldest seal is dropped once the cap is reached.
   */
  function leaveSeal(x, y, z, nx, ny, nz, color) {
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

  function advanceMarks(dt) {
    for (let i = marks.length - 1; i >= 0; i -= 1) {
      marks[i].life -= dt;
      if (marks[i].life <= 0) marks.splice(i, 1);
    }
  }

  /* ----------------------------------------------------------------- world */

  /**
   * Rock above a fresh hole may shake loose. The block directly overhead drops into the hole, then
   * the next one, up to the configured depth, as long as each was covered by another block — a
   * surface stone falls, but a roof with open sky over it does not turn into a landslide. KUKUH
   * suppresses this entirely, which is what that phrase is for.
   */
  function caveIn(x, y, z) {
    if (random() > MAGIC.collapseChance) return;

    let landing = y;
    for (let depth = 0; depth < MAGIC.collapseDepth; depth += 1) {
      const from = y + 1 + depth;
      if (!world.solid(x, from, z)) break;
      if (!world.solid(x, from + 1, z)) break;
      const kind = world.get(x, from, z);
      world.set(x, from, z, AIR);
      world.set(x, landing, z, kind);
      landing += 1;
    }
    sparkBurst(x + 0.5, y + 0.9, z + 0.5, '#b6a68a', 5);
  }

  /**
   * Take one cube: into the pocket, essence into the purse, teal sparks and a seal on the face.
   * A braced dig skips the cave-in.
   */
  function breakCube(hit, braced) {
    if (!hit) return false;
    const kind = world.get(hit.x, hit.y, hit.z);
    if (kind === AIR) return false;

    world.set(hit.x, hit.y, hit.z, AIR);
    stow(kind);
    magic.gainEssence(RARE.has(kind) ? MAGIC.essencePerRare : MAGIC.essencePerCube);
    sparkBurst(hit.x + 0.5, hit.y + 0.5, hit.z + 0.5, RUNE_COLOR.BALIK);
    leaveSeal(hit.x, hit.y, hit.z, hit.nx, hit.ny, hit.nz, RUNE_COLOR.BALIK);
    if (!braced) caveIn(hit.x, hit.y, hit.z);
    return true;
  }

  /**
   * Build a line out from the hit face. Each cell must be air, inside the world, and clear of the
   * player box, so a build can never wall the wizard in. `free` places without spending the stack
   * (the JADI build), otherwise stock is drawn from the selected slot and the line stops as soon as
   * that slot runs dry.
   */
  function extendLine(hit, length, free) {
    if (!hit) return false;

    let x = hit.x + hit.nx;
    let y = hit.y + hit.ny;
    let z = hit.z + hit.nz;
    let placed = false;

    for (let i = 0; i < length; i += 1) {
      const stack = run.slots[run.selected];
      if (!stack || stack.kind === AIR || stack.count <= 0) break;
      if (!world.inside(x, y, z)) break;
      if (world.get(x, y, z) !== AIR) break;
      if (player.overlapsBlock(x, y, z)) break;

      world.set(x, y, z, stack.kind);
      if (!free) {
        stack.count -= 1;
        if (stack.count === 0) stack.kind = AIR;
      }

      sparkBurst(x + 0.5, y + 0.5, z + 0.5, RUNE_COLOR.JADI, 4);
      // The face of the new cube that looks back at the caster is the far side of the hit normal.
      leaveSeal(x, y, z, -hit.nx, -hit.ny, -hit.nz, RUNE_COLOR.JADI);
      placed = true;

      x += hit.nx;
      y += hit.ny;
      z += hit.nz;
    }

    return placed;
  }

  function dig(hit) {
    return breakCube(hit, false);
  }

  function place(hit) {
    return extendLine(hit, 1, false);
  }

  /** Cast the aim ray from the eye and keep the first cube it finds as the run's target. */
  function aim() {
    run.target = raycastVoxel(
      world,
      { x: camera.x, y: camera.y, z: camera.z },
      camera.forward,
      PLAYER.reach,
    );
    return run.target;
  }

  /** A successful dig-side phrase also sweeps any GABEN standing on the aim ray. */
  function sweepGabens() {
    const cleared = gabens.killOnRay(
      { x: camera.x, y: camera.y, z: camera.z },
      camera.forward,
      PLAYER.reach,
      GABEN.killRadius,
    );
    for (const g of cleared) sparkBurst(g.x, g.y, g.z, '#a98cff', 12);
    return cleared.length;
  }

  /**
   * A phrase the grammar does not know, or one the battery cannot pay for. Both are misspoken, so
   * both birth a GABEN, flash the HUD and throw the phrase away.
   */
  function blunder(reason) {
    // A short delay before the first GABEN is born, so the misspeaking player sees it rise.
    setTimeout(() => gabens.spawnAhead(player, camera, random), 250);
    magic.flash = 1;
    magic.say(reason === 'cahaya' ? 'CAHAYA TIDAK CUKUP' : 'EJAAN SALAH');
    magic.cancel();
  }

  /**
   * Resolve the open phrase for a click. There are three outcomes: an empty phrase (a plain build
   * on the place side, nothing on the dig side), an invalid or unaffordable phrase (a GABEN), or a
   * real spell, which is paid for and then performed. The battery is charged before the effect, so
   * a spell that empties it still lands before the view goes dark.
   */
  function castSpell(action, hit) {
    if (magic.dead) return;

    const spell = magic.resolve(action);

    if (spell.type === 'none') {
      if (action === 'place') place(hit);
      return;
    }

    if (spell.type === 'invalid') {
      blunder(spell.reason);
      return;
    }

    magic.spend(spell.cost);
    magic.cancel();

    // A build spell should not also clear creatures off the aim line; only the unmaking side does.
    if (spell.id !== 'jadi-place' && spell.id !== 'sulap-place') sweepGabens();

    switch (spell.id) {
      case 'balik':
        dig(hit);
        break;

      case 'kukuh-balik':
        breakCube(hit, true);
        break;

      case 'jadi-balik':
        if (hit && world.get(hit.x, hit.y, hit.z) !== AIR) {
          world.set(hit.x, hit.y, hit.z, STONE);
          sparkBurst(hit.x + 0.5, hit.y + 0.5, hit.z + 0.5, RUNE_COLOR.JADI, 10);
          leaveSeal(hit.x, hit.y, hit.z, hit.nx, hit.ny, hit.nz, RUNE_COLOR.JADI);
        }
        break;

      case 'sulap-balik': {
        // Walk the aim ray three cubes deep, re-casting from just past each hit so the same spell
        // opens a short tunnel instead of biting the same cube forever.
        let eye = { x: camera.x, y: camera.y, z: camera.z };
        let budget = PLAYER.reach;
        for (let bite = 0; bite < 3; bite += 1) {
          const next = raycastVoxel(world, eye, camera.forward, budget);
          if (!next) break;
          breakCube(next, false);
          const step = next.distance + 0.05;
          eye = {
            x: eye.x + camera.forward.x * step,
            y: eye.y + camera.forward.y * step,
            z: eye.z + camera.forward.z * step,
          };
          budget -= step;
          if (budget <= 0.5) break;
        }
        break;
      }

      case 'jadi-place':
        extendLine(hit, 1, true);
        break;

      case 'sulap-place':
        extendLine(hit, 3, false);
        break;

      default:
        break;
    }
  }

  /** Standing within a mantle ring's radius and near its own ground level. */
  function onMantle() {
    for (const ring of mantles) {
      const dx = player.body.x - ring.x;
      const dz = player.body.z - ring.z;
      if (dx * dx + dz * dz <= MANTLE.radius * MANTLE.radius
        && Math.abs(player.body.y - ring.y) <= MANTLE.height) return true;
    }
    return false;
  }

  /* ------------------------------------------------------------------ life */

  function reset() {
    player.spawn(spawn.x, spawn.y, spawn.z);
    camera.yaw = 0;
    camera.pitch = 0;
    camera.roll = 0;
    player.syncCamera(camera);

    run.time = 0;
    run.slots = emptyPocket();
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

  /**
   * Falling out of the world is the only death: back to the spawn with a full battery, half the
   * purse gone, the phrase forgotten and the pocket kept. The wait for light is not a death.
   */
  function fallOut() {
    player.spawn(spawn.x, spawn.y, spawn.z);
    camera.yaw = 0;
    camera.pitch = 0;
    camera.roll = 0;
    player.syncCamera(camera);

    magic.die();
    run.digTimer = 0;
    run.placeTimer = 0;
    run.runeGuard = 0;
    run.pendingClick = null;
  }

  /* ------------------------------------------------------------------ step */

  function step(dt, input) {
    run.time += dt;

    // A dead body leans on nothing; easing the roll level keeps the blackout from sitting crooked.
    const walking = magic.dead ? { x: 0, z: 0 } : input.move;
    camera.lean(dt, walking.x, walking.z);

    if (!magic.dead) {
      if (input.slot >= 0 && input.slot < POCKET.size) run.selected = input.slot;

      player.update(dt, input.move.x, input.move.z, input.jump);
      if (player.body.y < -8) fallOut();
      player.syncCamera(camera);

      if (input.cancel) magic.cancel();
      for (const rune of input.runes) magic.addRune(rune);
      if (input.runes.length > 0) run.runeGuard = RUNE_SETTLE;

      magic.update(dt, onMantle());
      // Keep the displayed light rounded and never negative.
      magic.light = Math.max(0, Math.round(magic.light * 100) / 100);

      const hit = aim();

      run.runeGuard = Math.max(0, run.runeGuard - dt);
      run.digTimer = Math.max(0, run.digTimer - dt);
      run.placeTimer = Math.max(0, run.placeTimer - dt);

      if (run.runeGuard > 0) {
        // Still inside the rune guard: remember at most one click per side, latest wins, and keep
        // both repeat timers at zero so the held button cannot fire early.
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
          castSpell('dig', hit);
          run.digTimer = DIG_REPEAT;
        } else if (action === 'place') {
          castSpell('place', hit);
          run.placeTimer = PLACE_REPEAT;
        }
      }

      // Releasing a button lets the next press fire immediately instead of waiting out the repeat.
      if (!input.dig) run.digTimer = 0;
      if (!input.place) run.placeTimer = 0;
    } else {
      // Dark: the body and the phrase are frozen; only the slow climb back to light moves.
      player.syncCamera(camera);
      magic.update(dt, false);
      magic.light = Math.max(0, Math.round(magic.light * 100) / 100);
      run.digTimer = 0;
      run.placeTimer = 0;
      run.runeGuard = 0;
      run.pendingClick = null;
    }

    gabens.update(dt, player, magic);
    advanceParticles(dt);
    advanceMarks(dt);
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
