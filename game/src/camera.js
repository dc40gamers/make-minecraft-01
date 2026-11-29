// The first-person camera: a yaw around the vertical axis, a pitch up and down that stops at 89
// degrees so the view never flips over, and a perspective projection the renderer asks for one point
// at a time. The basis is cached in sync() because a frame projects thousands of cube corners.
import { CAMERA, VIEW } from './config.js';

const TAU = Math.PI * 2;

function wrapAngle(angle) {
  return ((((angle + Math.PI) % TAU) + TAU) % TAU) - Math.PI;
}

function clamp(value, low, high) {
  return Math.min(high, Math.max(low, value));
}

export function createCamera() {
  const camera = {
    x: 0,
    y: 0,
    z: 0,
    yaw: 0, // 0 looks toward -Z, positive yaw turns toward +X
    pitch: 0,
    fov: CAMERA.fov,
    focal: 1,
    right: { x: 1, y: 0, z: 0 },
    up: { x: 0, y: 1, z: 0 },
    forward: { x: 0, y: 0, z: -1 },

    /** Recompute the orthonormal basis and focal length after yaw, pitch or position changed. */
    sync() {
      const sinYaw = Math.sin(this.yaw);
      const cosYaw = Math.cos(this.yaw);
      const sinPitch = Math.sin(this.pitch);
      const cosPitch = Math.cos(this.pitch);

      this.forward = { x: sinYaw * cosPitch, y: sinPitch, z: -cosYaw * cosPitch };
      this.right = { x: cosYaw, y: 0, z: sinYaw };
      // up = right x forward; it tilts back as the view pitches up.
      this.up = {
        x: -sinYaw * sinPitch,
        y: cosPitch,
        z: cosYaw * sinPitch,
      };
      this.focal = VIEW.height / 2 / Math.tan(this.fov / 2);
    },

    /** Turn by a mouse delta in pixels. Pitch is clamped to 89 degrees either way. */
    look(dx, dy) {
      this.yaw = wrapAngle(this.yaw + dx * CAMERA.sensitivity);
      this.pitch = clamp(this.pitch - dy * CAMERA.sensitivity, -CAMERA.maxPitch, CAMERA.maxPitch);
      this.sync();
    },

    /** A world point in camera space: x right, y up the screen, z forward down the view ray. */
    toCamera(px, py, pz) {
      const dx = px - this.x;
      const dy = py - this.y;
      const dz = pz - this.z;
      return {
        x: dx * this.right.x + dy * this.right.y + dz * this.right.z,
        y: dx * this.up.x + dy * this.up.y + dz * this.up.z,
        z: dx * this.forward.x + dy * this.forward.y + dz * this.forward.z,
      };
    },

    /** Project a camera-space point onto the canvas, returning its depth too. */
    project(v) {
      return {
        x: VIEW.width / 2 + (v.x * this.focal) / v.z,
        y: VIEW.height / 2 - (v.y * this.focal) / v.z,
        z: v.z,
      };
    },
  };

  camera.sync();
  return camera;
}
