// The lamp model, kept pure: given how many blocks have been dug, how deep the digger is and how
// long the lamp has burned, it says how much light is left and whether that is critical or out.
// No timers and no state live here, so a screenshot scene and a live run compute the same answer.
import { AMBIENT, LAMP } from './config.js';

function clamp(value, low, high) {
  return Math.min(high, Math.max(low, value));
}

/** The depth tier at `depth` blocks below the surface, clamped to the deepest tier configured. */
export function depthTier(depth) {
  const tier = Math.floor(Math.max(0, depth) / AMBIENT.tierHeight);
  return Math.min(tier, AMBIENT.darkness.length - 1);
}

/** How dark the rock is at `depth`, from AMBIENT; 0..1, kept beside the lamp so both use one tier. */
export function darknessAt(depth) {
  return AMBIENT.darkness[depthTier(depth)];
}

/**
 * The lamp after `blocksDug` blocks, at `depth` blocks down, `elapsed` seconds since it was lit.
 * Cost grows with the tier because deep rock is expensive to cut; the surface zone returns a small
 * bonus so climbing back is a real decision rather than just walking. Returns the level clamped to
 * 0..max, its 0..1 ratio, the tier, and the `critical`/`out` flags the HUD and loss check read.
 */
export function lampState({ blocksDug, depth, elapsed }) {
  const tier = depthTier(depth);
  const drained = Math.max(0, blocksDug) * (LAMP.drainPerBlock + tier * LAMP.drainPerTier);
  const burned = Math.max(0, elapsed) * LAMP.burnPerSecond;
  const relief = Math.max(0, LAMP.surfaceZone - Math.max(0, depth)) * LAMP.surfaceBonusPerBlock;
  const level = clamp(LAMP.max - drained - burned + relief, 0, LAMP.max);
  const ratio = level / LAMP.max;
  return {
    level,
    ratio,
    tier,
    critical: level > 0 && ratio <= LAMP.criticalRatio,
    out: level <= 0,
  };
}
