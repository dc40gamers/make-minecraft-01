// Mouse and keyboard for a first-person game. Clicking the canvas captures the pointer; while it is
// captured the mouse turns the view, WASD walks relative to where the camera looks, space jumps,
// the left button casts a dig spell, the right button casts a build spell and 1 to 5 pick a stack.
// Q, Shift+W, E and R press the four runes into the open phrase; Escape cancels the phrase. W stays
// walk-forward, so KUKUH needs Shift to be read as a rune rather than a step.
import { POCKET } from './config.js';

export function createInput(canvas) {
  const held = new Set();
  const buttons = { left: false, right: false };
  let lookX = 0;
  let lookY = 0;
  let slot = -1;
  let runes = [];
  let cancelSpell = false;

  function locked() {
    return document.pointerLockElement === canvas;
  }

  canvas.addEventListener('click', () => {
    if (locked()) return;
    const request = canvas.requestPointerLock();
    if (request && typeof request.catch === 'function') request.catch(() => {});
  });
  canvas.addEventListener('contextmenu', (event) => event.preventDefault());

  document.addEventListener('pointerlockchange', () => {
    if (!locked()) {
      buttons.left = false;
      buttons.right = false;
      runes = [];
      cancelSpell = true;
    }
  });

  document.addEventListener('mousemove', (event) => {
    if (!locked()) return;
    lookX += event.movementX || 0;
    lookY += event.movementY || 0;
  });

  document.addEventListener('mousedown', (event) => {
    if (!locked()) return;
    if (event.button === 0) buttons.left = true;
    if (event.button === 2) buttons.right = true;
  });

  document.addEventListener('mouseup', (event) => {
    if (event.button === 0) buttons.left = false;
    if (event.button === 2) buttons.right = false;
  });

  window.addEventListener('blur', () => {
    held.clear();
    buttons.left = false;
    buttons.right = false;
  });

  window.addEventListener('keydown', (event) => {
    held.add(event.code);
    const digit = /^Digit([1-9])$/.exec(event.code);
    if (digit) {
      const index = Number(digit[1]) - 1;
      if (index < POCKET.size) slot = index;
    }

    if (event.code === 'Escape') cancelSpell = true;
    if (locked() && !event.repeat) {
      if (event.code === 'KeyQ') runes.push('BALIK');
      else if (event.code === 'KeyW' && event.shiftKey) runes.push('KUKUH');
      else if (event.code === 'KeyE') runes.push('SULAP');
      else if (event.code === 'KeyR') runes.push('JADI');
    }

    if (event.code === 'Space' || event.code.startsWith('Arrow')) event.preventDefault();
  });

  window.addEventListener('keyup', (event) => held.delete(event.code));

  return {
    locked,
    /** Mouse movement since last frame, in pixels. */
    takeLook() {
      const look = { x: lookX, y: lookY };
      lookX = 0;
      lookY = 0;
      return look;
    },
    /** The hotbar slot pressed since last call, or -1. */
    takeSlot() {
      const taken = slot;
      slot = -1;
      return taken;
    },
    /** Rune names pressed since last call, in press order. */
    takeRunes() {
      const taken = runes;
      runes = [];
      return taken;
    },
    /** Whether the phrase was cancelled (Escape or losing the pointer) since last call. */
    takeCancel() {
      const taken = cancelSpell;
      cancelSpell = false;
      return taken;
    },
    /** A normalised walk direction in world space for the current yaw. */
    move(yaw) {
      const forward = (held.has('KeyW') || held.has('ArrowUp') ? 1 : 0)
        - (held.has('KeyS') || held.has('ArrowDown') ? 1 : 0);
      const strafe = (held.has('KeyD') || held.has('ArrowRight') ? 1 : 0)
        - (held.has('KeyA') || held.has('ArrowLeft') ? 1 : 0);
      if (forward === 0 && strafe === 0) return { x: 0, z: 0 };
      const sin = Math.sin(yaw);
      const cos = Math.cos(yaw);
      let x = sin * forward + cos * strafe;
      let z = -cos * forward + sin * strafe;
      const length = Math.hypot(x, z) || 1;
      x /= length;
      z /= length;
      return { x, z };
    },
    jump() {
      return held.has('Space');
    },
    dig() {
      return locked() && buttons.left;
    },
    place() {
      return locked() && buttons.right;
    },
  };
}
