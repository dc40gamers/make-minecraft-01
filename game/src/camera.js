// The eye of the wizard. Yaw turns around the vertical axis, pitch looks up and down and stops a
// degree short of the poles so the horizon never flips, and a small roll leans the view into a
// sideways walk. The orthonormal basis is derived once per sync() and cached, because a frame
// projects thousands of cube corners through it.
//
// Conventions: yaw 0 looks toward -Z and a positive yaw turns toward +X. Pitch is positive looking
// up. Roll is zero when level; a positive roll tips the camera's up axis toward its left, so strafing
// right (positive sideways) drives the roll negative and the horizon banks with the step.
import { CAMERA, VIEW } from './config.js';

const TAU = Math.PI * 2;

/** Fold an angle into (-PI, PI]. */
function wrapAngle(angle) {
  const wrapped = ((angle + Math.PI) % TAU + TAU) % TAU;
  return wrapped - Math.PI;
}

function clamp(value, low, high) {
  return Math.min(high, Math.max(low, value));
}

export function createCamera() {
  const camera = {
    x: 0,
    y: 0,
    z: 0,
    yaw: 0,
    pitch: 0,
    roll: 0,
    fov: CAMERA.fov,
    focal: 1,

    // Screen axes and view ray, in world space.
    right: { x: 1, y: 0, z: 0 },
    up: { x: 0, y: 1, z: 0 },
    forward: { x: 0, y: 0, z: -1 },

    /** Rebuild the basis and focal length; call after position, yaw, pitch or roll changed. */
    sync() {
      const sinYaw = Math.sin(this.yaw);
      const cosYaw = Math.cos(this.yaw);
      const sinPitch = Math.sin(this.pitch);
      const cosPitch = Math.cos(this.pitch);

      this.forward = {
        x: sinYaw * cosPitch,
        y: sinPitch,
        z: -cosYaw * cosPitch,
      };

      // The unrolled frame: right stays level with the ground and up leans back with the pitch.
      const levelRightX = cosYaw;
      const levelRightZ = sinYaw;
      const levelUpX = -sinYaw * sinPitch;
      const levelUpY = cosPitch;
      const levelUpZ = cosYaw * sinPitch;

      const cosRoll = Math.cos(this.roll);
      const sinRoll = Math.sin(this.roll);

      this.right = {
        x: levelRightX * cosRoll + levelUpX * sinRoll,
        y: levelUpY * sinRoll,
        z: levelRightZ * cosRoll + levelUpZ * sinRoll,
      };
      this.up = {
        x: levelUpX * cosRoll - levelRightX * sinRoll,
        y: levelUpY * cosRoll,
        z: levelUpZ * cosRoll - levelRightZ * sinRoll,
      };

      this.focal = VIEW.height / 2 / Math.tan(this.fov / 2);
    },

    /** Turn by a mouse delta in pixels; pitch is clamped so the view never passes vertical. */
    look(dx, dy) {
      this.yaw = wrapAngle(this.yaw + dx * CAMERA.sensitivity);
      this.pitch = clamp(this.pitch - dy * CAMERA.sensitivity, -CAMERA.maxPitch, CAMERA.maxPitch);
      this.sync();
    },

    /**
     * Ease the roll toward the walk direction. `moveX`/`moveZ` are a world-space unit walk vector,
     * so its sideways component is what turns a strafe into a lean: full strafe reaches leanMax and
     * standing still eases back to level. Call once per simulation step, before sync().
     */
    lean(dt, moveX, moveZ) {
      const sideways = moveX * Math.cos(this.yaw) + moveZ * Math.sin(this.yaw);
      const target = -sideways * CAMERA.leanMax;
      const ease = 1 - Math.exp(-CAMERA.leanSpeed * Math.max(0, dt));
      this.roll += (target - this.roll) * ease;
    },

    /** A world point in camera space: x right on screen, y up the screen, z down the view ray. */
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

    /** Paint a camera-space point onto the canvas, keeping its depth for the caller's sorting. */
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
