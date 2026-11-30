// Player input, collected rather than acted on. Nothing in this file moves the wizard or casts a
// spell: it only records what happened since the last frame, and the loop asks for it once and
// consumes it. That split keeps a fixed simulation step from seeing the same key twice.
//
// Pointer lock is the gate for everything aimed: a click on the canvas captures the mouse, mouse
// movement turns the view while captured, and losing the lock drops every held key and button and
// cancels any open phrase. The four runes are pressed with Q, Shift+W, E and R so that plain W can
// stay walk-forward. 1-5 choose a pocket stack; Escape closes and cancels.
import { POCKET } from './config.js';

/** Canvas-relative pointer lock check; the canvas is the only element allowed to hold it. */
function isLocked(canvas) {
  return document.pointerLockElement === canvas;
}

export function createInput(canvas) {
  const keys = new Set();
  const mouse = { left: false, right: false };
  const look = { x: 0, y: 0 };
  let slot = -1;
  let runes = [];
  let cancelled = false;

  /** Forget transient aim state; called when the pointer is lost or the window loses focus. */
  function release() {
    keys.clear();
    mouse.left = false;
    mouse.right = false;
    look.x = 0;
    look.y = 0;
    runes = [];
    cancelled = true;
  }

  canvas.addEventListener('click', () => {
    if (isLocked(canvas)) return;
    const request = canvas.requestPointerLock();
    if (request && typeof request.catch === 'function') request.catch(() => {});
  });

  canvas.addEventListener('contextmenu', (event) => event.preventDefault());

  document.addEventListener('pointerlockchange', () => {
    if (!isLocked(canvas)) release();
  });

  document.addEventListener('mousemove', (event) => {
    if (!isLocked(canvas)) return;
    look.x += event.movementX || 0;
    look.y += event.movementY || 0;
  });

  document.addEventListener('mousedown', (event) => {
    if (!isLocked(canvas)) return;
    if (event.button === 0) mouse.left = true;
    else if (event.button === 2) mouse.right = true;
  });

  document.addEventListener('mouseup', (event) => {
    if (event.button === 0) mouse.left = false;
    else if (event.button === 2) mouse.right = false;
  });

  window.addEventListener('blur', release);

  window.addEventListener('keydown', (event) => {
    keys.add(event.code);

    const digit = /^Digit([1-9])$/.exec(event.code);
    if (digit) {
      const index = Number(digit[1]) - 1;
      if (index < POCKET.size) slot = index;
    }

    if (event.code === 'Escape') cancelled = true;

    // Runes are a held-note, pressed once per key down: holding a key must not fill the phrase with
    // repeats of the same word. W needs Shift so it never doubles as a step.
    if (isLocked(canvas) && !event.repeat) {
      if (event.code === 'KeyQ') runes.push('BALIK');
      else if (event.code === 'KeyW' && event.shiftKey) runes.push('KUKUH');
      else if (event.code === 'KeyE') runes.push('SULAP');
      else if (event.code === 'KeyR') runes.push('JADI');
    }

    // Space and the arrows would otherwise scroll the page while they are steering.
    if (event.code === 'Space' || event.code.startsWith('Arrow')) event.preventDefault();
  });

  window.addEventListener('keyup', (event) => keys.delete(event.code));

  return {
    locked() {
      return isLocked(canvas);
    },

    /** Mouse delta since the last call, in screen pixels. */
    takeLook() {
      const taken = { x: look.x, y: look.y };
      look.x = 0;
      look.y = 0;
      return taken;
    },

    /** The stack key pressed since the last call, or -1 when none was. */
    takeSlot() {
      const taken = slot;
      slot = -1;
      return taken;
    },

    /** Rune names in the order they were pressed since the last call. */
    takeRunes() {
      const taken = runes;
      runes = [];
      return taken;
    },

    /** Whether Escape or a lost pointer asked to close the phrase since the last call. */
    takeCancel() {
      const taken = cancelled;
      cancelled = false;
      return taken;
    },

    /** Unit-length walk direction in world space for a yaw, or a zero vector when standing. */
    move(yaw) {
      const forward = (keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0)
        - (keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0);
      const strafe = (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0)
        - (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0);
      if (forward === 0 && strafe === 0) return { x: 0, z: 0 };

      // Yaw 0 faces -Z, so forward is (sin yaw, -cos yaw) and strafe is the perpendicular.
      const sin = Math.sin(yaw);
      const cos = Math.cos(yaw);
      const x = sin * forward + cos * strafe;
      const z = -cos * forward + sin * strafe;
      const length = Math.hypot(x, z) || 1;
      return { x: x / length, z: z / length };
    },

    jump() {
      return keys.has('Space');
    },

    /** The left button, held down, while the pointer is captured. */
    dig() {
      return mouse.left && isLocked(canvas);
    },

    /** The right button, held down, while the pointer is captured. */
    place() {
      return mouse.right && isLocked(canvas);
    },
  };
}
