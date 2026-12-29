// eyeBeats.js — what happens, and when, in the picture before the last battle: the thing below
// wakes (eyeWakes.js paints it, ui/BossPictures.js shows it). How beats work: pictureBeats.js.

/** The bottom of the stair before anything has woken. */
export const EYE_REST = Object.freeze({
  lamp: 1, // the lantern left on the stair
  breath: 0.35, // how deeply the wall breathes
  quake: 0,
  seam: 0, // light in the shut lids' line
  open: 0, // the lids, shut to wide (as wide as this waking lets them)
  fire: 0, // the iris, dark to burning
  lookX: -0.85, // where the eye looks, -1 left to 1 right; 0 is at us
  lookY: 0.12,
  narrow: 0, // the pupil, wide to a slit
  light: 0, // the eye's light over the folds
  many: 0, // the small eyes, none to all that open this time
  stare: 0, // the small eyes: looking about, or every one at us
});

export const EYE_BEATS = Object.freeze({
  // No words. It breathes; the line in it glows; one eye opens, looks about, and finds us.
  // Then the rest of them.
  wake: {
    hold: 9000,
    still: 2200,
    sfx: [
      ['sfx_eye_wakes', 1300],
      ['sfx_eye_finds', 5330],
      ['sfx_eyes_open', 5950],
    ],
    buzz: [
      ['medium', 1500],
      ['heavy', 5450],
      ['medium', 8050],
    ],
    moves: [
      ['breath', 1, 300, 1400, 'both'],
      ['quake', 0.5, 1500, 160, 'out'],
      ['seam', 1, 1500, 800, 'both'],
      ['quake', 0.1, 1750, 900, 'both'],
      ['open', 0.3, 2350, 650, 'out'],
      ['fire', 1, 2850, 1000, 'both'],
      ['open', 1, 3500, 850, 'both'],
      ['light', 1, 3500, 1300, 'both'],
      ['lookX', 0.8, 4650, 240, 'both'],
      ['lookX', 0, 5330, 150, 'both'],
      ['lookY', 0, 5330, 150, 'both'],
      ['narrow', 1, 5450, 170, 'out'],
      ['quake', 0.6, 5450, 70, 'out'],
      ['quake', 0, 5560, 800, 'both'],
      ['many', 1, 5950, 1950, 'linear'],
      ['lamp', 0, 6900, 450, 'in'],
      ['stare', 1, 8050, 110, 'out'],
    ],
  },
  // The same, for a save that has stood here before: it knows us, and does not look about.
  again: {
    hold: 4300,
    still: 1400,
    sfx: [
      ['sfx_quake', 100],
      ['sfx_eye_finds', 1450],
      ['sfx_eyes_open', 1400],
    ],
    buzz: [
      ['heavy', 1500],
      ['medium', 3500],
    ],
    moves: [
      ['breath', 1, 0, 500, 'both'],
      ['quake', 0.5, 100, 120, 'out'],
      ['seam', 1, 100, 400, 'both'],
      ['quake', 0, 400, 900, 'both'],
      ['lookX', 0, 500, 10, 'linear'],
      ['lookY', 0, 500, 10, 'linear'],
      ['open', 1, 700, 800, 'both'],
      ['fire', 1, 800, 650, 'both'],
      ['light', 1, 900, 1000, 'both'],
      ['narrow', 1, 1500, 170, 'out'],
      ['many', 1, 1700, 1700, 'linear'],
      ['lamp', 0, 2300, 450, 'in'],
      ['stare', 1, 3500, 110, 'out'],
    ],
  },
});

/**
 * How much of it wakes, by what the Voices got to say (the Rite's tier; none on a road
 * without one): how wide the lids go, and how many small eyes open of every hundred.
 */
export const EYE_WAKING = Object.freeze({
  broken: { lids: 0.5, share: 0.05 },
  spoken: { lids: 1, share: 0.34 },
  answered: { lids: 1, share: 1 },
});
export const eyeWakingFor = (band) => EYE_WAKING[band] || EYE_WAKING.spoken;

/** Its beats as this waking sounds: where few eyes open, few are heard. */
export function eyeBeatsFor(band) {
  if (eyeWakingFor(band) !== EYE_WAKING.broken) return EYE_BEATS;
  const few = ([name, ms]) => [name === 'sfx_eyes_open' ? 'sfx_eyes_few' : name, ms];
  return Object.fromEntries(
    Object.entries(EYE_BEATS).map(([name, beat]) => [name, { ...beat, sfx: beat.sfx.map(few) }]),
  );
}
