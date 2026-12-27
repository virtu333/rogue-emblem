// Math.random for tests: every test draws the same numbers on every run, so a test that
// rolls dice without fixing them passes always or fails always, never one run in fifty.
//
// The stream is seeded from the test's own file and name: a test sees the same numbers alone,
// in the full run and in any order. A test that wants dice of its own still replaces
// Math.random as before. RANDOM_TESTS=1 leaves the real dice in, to go looking for a roll the
// fixed ones never show.

/** A 32-bit seed from a text (FNV-1a). */
export function seedFrom(text) {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash = Math.imul(hash ^ text.charCodeAt(i), 0x01000193);
  }
  return hash >>> 0;
}

/** A Math.random stand-in (mulberry32) whose stream `reseed(text)` starts over. */
export function createReseedableRandom(text) {
  let state = seedFrom(text);
  const random = () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let r = Math.imul(state ^ (state >>> 15), 1 | state);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
  const reseed = (next) => {
    state = seedFrom(next);
  };
  return { random, reseed };
}
