// The spell grammar and the two meters. A spell is one to three runes read in order and closed
// with a click; the click side (dig or place) and the sequence together name the effect. CAHAYA is
// the battery (8 light per rune), ESENSI is the purse the mantle rings burn to refill light. A
// phrase outside the grammar, or one the battery cannot pay for, is a misspoken spell.
import { MAGIC, MANTLE, RUNES } from './config.js';

// action/sequence -> spell id. Only these six exact phrases are words; every other order is a
// misspelling that will birth a GABEN.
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

  /** Press one rune into the open phrase. Ignored at the three-rune cap, never misfired. */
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
   * builds); `invalid` means the phrase is not a spell or the light cannot pay for it.
   */
  function resolve(action) {
    if (state.draft.length === 0) return { type: 'none' };
    const key = `${action}/${state.draft.join('+')}`;
    const id = SPELLS[key];
    if (!id) {
      return { type: 'invalid', id: null, reason: 'ejaan', cost: spellCost(state.draft) };
    }
    const cost = spellCost(state.draft);
    if (state.light < cost) {
      return { type: 'invalid', id: null, reason: 'cahaya', cost };
    }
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

  /** A hostile drain (a GABEN touching). Takes only light, never the purse. */
  function drain(amount) {
    state.light = Math.max(0, state.light - amount);
    if (state.light <= 0) {
      state.light = 0;
      state.dead = true;
      state.draft.length = 0;
    }
  }

  /**
   * Advance the meters one fixed step. While dark, only the slow wait for light happens. On a
   * mantle ring, essence is traded for light at the configured rates. Under open sky a small
   * trickle creeps back so an over-spent wizard can walk outside instead of standing still.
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

  /** Fall death: back to spawn with a full battery, half the purse burnt, runes untouched. */
  function die() {
    state.light = MAGIC.lightMax;
    state.essence = Math.floor(state.essence / 2);
    state.draft.length = 0;
    state.dead = false;
    say('BALIK KE AWAL', 2);
  }

  /** Full restart used by game reset and screenshot staging. */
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
