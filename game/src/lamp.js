// The lamp model, kept pure: given how much has been dug, how deep the digger is and how long the
// lamp has burned, it says how much light is left and whether that counts as critical or out.
// No timers and no state live here; the game passes its own counters every call.
import { AMBIENT, LAMP } from './config.js';

/** The depth tier at `depth` blocks below the surface, clamped to the deepest tier configured. */
export function depthTier(depth) {
  const tier = Math.floor(Math.max(0, depth) / AMBIENT.tierHeight);
  return Math.min(tier, AMBIENT.darkness.length - 1);
}

function clamp(value, low, high) {
  return Math.min(high, Math.max(low, value));
}

/**
 * The lamp after `blocksDug` blocks, at `depth` blocks down, `elapsed` seconds since it was lit.
 * Deeper tiers make every dug block cost more, while the shallow surface zone returns the small
 * bonus that makes climbing back feel like fresh air. Returns a level clamped to 0..max, its
 * 0..1 ratio, the depth tier, and the `critical`/`out` markers the HUD reads.
 */
export function lampState({ blocksDug, depth, elapsed }) {
  const tier = depthTier(depth);
  const drained = blocksDug * (LAMP.drainPerBlock + tier * LAMP.drainPerTier);
  const burned = elapsed * LAMP.burnPerSecond;
  const relief = Math.max(0, LAMP.surfaceZone - depth) * LAMP.surfaceBonusPerBlock;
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
