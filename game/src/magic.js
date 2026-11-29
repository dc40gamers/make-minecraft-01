// RUNEWRIGHT: the spell grammar and the two meters. A spell is one to three runes read in order and
// closed with a click; the sequence picks the effect. CAHAYA is the battery (8 per rune), ESENSI is
// the purse the mantle circles burn to refill light. A phrase that is not in the grammar, or that the
// battery cannot pay for, is a misspoken spell and lets a GABEN loose.
import { MAGIC, MANTLE, RUNES } from './config.js';

// action/sequence -> spell id. Only these exact phrases do something; every other order is a mistake.
export const SPELLS = {
  'dig/BALIK': 'balik',
  'dig/SULAP+BALIK': 'sulap-balik',
  'dig/KUKUH+BALIK': 'kukuh-balik',
  'dig/JADI+BALIK': 'jadi-balik',
  'place/JADI': 'jadi-place',
  'place/SULAP': 'sulap-place',
};

/** Light a phrase costs: every rune in it drains the same amount. */
export function spellCost(runes) {
  return runes.length * MAGIC.runeCost;
}

export function createMagic() {
  const state = {
    light: MAGIC.lightMax,
    essence: 0,
    draft: [],
    dead: false,
    flash: 0,
    message: '',
    messageTimer: 0,
  };

  function say(message, seconds = 1.6) {
    state.message = message;
    state.messageTimer = seconds;
  }

  /** Add one rune to the open phrase. At the three-rune cap the press is ignored, not misfired. */
  function addRune(name) {
    if (state.dead) return false;
    if (!RUNES.includes(name)) return false;
    if (state.draft.length >= MAGIC.maxDraft) return false;
    state.draft.push(name);
    return true;
  }

  function cancel() {
    state.draft.length = 0;
  }

  /**
   * Read the open phrase for a click. `none` means nothing was composed (plain right click still
   * builds), `invalid` means the phrase is not a spell or the light cannot pay for it.
   */
  function resolve(action) {
    if (state.draft.length === 0) return { type: 'none' };
    const key = `${action}/${state.draft.join('+')}`;
    const id = SPELLS[key];
    if (!id) return { type: 'invalid', id: null, reason: 'ejaan', cost: spellCost(state.draft) };
    const cost = spellCost(state.draft);
    if (state.light < cost) return { type: 'invalid', id: null, reason: 'cahaya', cost };
    return { type: 'spell', id, cost, runes: state.draft.slice() };
  }

  /** Pay for a cast. Running the battery to exactly zero snuffs the view out at once. */
  function spend(cost) {
    state.light = Math.max(0, state.light - cost);
    if (state.light <= 0) {
      state.light = 0;
      state.dead = true;
      state.draft.length = 0;
      say('CAHAYA PADAM', 2.4);
    }
  }

  function gainEssence(amount) {
    state.essence += amount;
  }

  /** A hostile drain (a GABEN touching). Never takes the purse, only the battery. */
  function drain(amount) {
    state.light = Math.max(0, state.light - amount);
    if (state.light <= 0) {
      state.dead = true;
      state.draft.length = 0;
    }
  }

  /**
   * Advance the meters one fixed step. While dark the only thing that happens is the slow wait for
   * light; on a mantle ring, essence is traded for light at the configured rates; under open sky a
   * small trickle creeps back, so a wizard who over-spent can walk outside instead of standing still.
   */
  function update(dt, standing, sunlit = false) {
    state.flash = Math.max(0, state.flash - dt * 2.5);
    state.messageTimer = Math.max(0, state.messageTimer - dt);

    if (state.dead) {
      state.light = Math.min(MAGIC.lightMax, state.light + MAGIC.deadRegen * dt);
      if (state.light >= MAGIC.reviveAt) {
        state.dead = false;
        say('CAHAYA KEMBALI', 1.8);
      }
      return;
    }

    if (standing && state.essence > 0) {
      const want = MANTLE.essencePerSec * dt;
      const used = Math.min(want, state.essence);
      state.essence -= used;
      const ratio = want > 0 ? used / want : 0;
      state.light = Math.min(
        MAGIC.lightMax,
        state.light + MANTLE.lightPerSec * dt * ratio,
      );
    } else if (sunlit && state.light < MAGIC.lightMax) {
      state.light = Math.min(MAGIC.lightMax, state.light + MAGIC.sunRegen * dt);
    }
  }

  /** Fall death: back to the spawn with a full battery, half the purse burnt, runes untouched. */
  function die() {
    state.light = MAGIC.lightMax;
    state.essence = Math.floor(state.essence / 2);
    state.draft.length = 0;
    state.dead = false;
    say('BALIK KE AWAL', 2);
  }

  /** Full restart (the game reset and the screenshot staging call this). */
  function reset() {
    state.light = MAGIC.lightMax;
    state.essence = 0;
    state.draft.length = 0;
    state.dead = false;
    state.flash = 0;
    state.message = '';
    state.messageTimer = 0;
  }

  return Object.assign(state, {
    addRune,
    cancel,
    resolve,
    spend,
    gainEssence,
    drain,
    update,
    die,
    reset,
    say,
  });
}
