// Deterministic pseudo-random numbers. Everything random in the game — the terrain, the caves, the
// trees, the spark bursts and the GABEN's spawn offset — comes from one factory created with a seed.
// The same seed therefore replays the exact same world and the exact same screenshot scenes.
//
// The generator is a counter run through SplitMix32's finalizer: add a fixed odd step, then avalanche
// the word with two multiplications. It is not cryptographic and does not need to be; it only needs
// to be cheap, well-spread, and identical on every machine, which 32-bit integer maths gives us.

const GOLDEN = 0x9e3779b9;
const MIX_A = 0x21f0aaad;
const MIX_B = 0x735a2d97;

export function createRandom(seed) {
  // Fold the seed into the counter's first state; >>> 0 keeps negative or float seeds well-defined.
  let counter = (Number(seed) >>> 0) ^ 0x85ebca6b;

  function nextWord() {
    counter = (counter + GOLDEN) | 0;
    let word = counter;
    word = Math.imul(word ^ (word >>> 16), MIX_A);
    word = Math.imul(word ^ (word >>> 15), MIX_B);
    return (word ^ (word >>> 15)) >>> 0;
  }

  /** A number in [0, 1), never 1, like Math.random. */
  function random() {
    return nextWord() / 0x100000000;
  }

  // A seed of 0 is a perfectly good seed, so no special case is needed: the finalizer spreads it.
  return random;
}
