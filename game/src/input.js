// Mouse and keyboard for a first-person game. Clicking the canvas captures the pointer; while it is
// captured the mouse turns the view, WASD walks relative to where the camera looks, space jumps,
// the left button digs, the right button places and 1 to 5 pick a pocket stack.
import { POCKET } from './config.js';

export function createInput(canvas) {
  const held = new Set();
  const buttons = { left: false, right: false };
  let lookX = 0;
  let lookY = 0;
  let slot = -1;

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
