// hollowSunBeats.js — what happens, and when, in the living picture of the prologue's ending
// (hollowSunEnding.js paints it; ui/HollowSunPicture.js mounts it; data/prologue.json
// `ending.scenes[].beats` says which line of dialogue each beat belongs to). Pure: the
// clock is handed in, nothing here draws.
//
// How beats and their moves work is pictureBeats.js. Playing the week backward (`rewind`) is
// only a beat whose moves end on the night before the banner, and that night is where the first
// run opens (NIGHT_REST, NIGHT_BEATS; ui/RunOpening.js).

import { createPicturePlayer, lengthOf } from './pictureBeats.js';

export { EASES, HURRY_MS } from './pictureBeats.js';

/** The picture before anything is wrong: by day, at the gate they won. */
export const REST = Object.freeze({
  light: 0, // lights between the far stones, "where no village stands"
  ring: 0, // the ring of light, open to closed
  column: 0, // the pale column, from the stones up to the sun
  quake: 0, // how hard the ground shakes
  birds: 0, // the flock's flight, start to gone
  eat: 0, // the black in the middle of the sun, none to all but the ring
  drain: 0, // the sky's color going, outward from the sun
  wave: 0, // the shadow crossing the land, horizon to our feet
  gust: 0, // the wind it pushes ahead of it
  flare: 0, // the ring's fire
  stir: 0, // what turns over under the stones
  crack: 0, // the land coming apart, from the stones toward us
  near: 0, // the slow camera on the ridge
  thread: 0, // Sera's thread, from her hand to around the sun
  night: 0, // the sun set behind the far country, and the stars out
  fire: 0, // the campfire between them
  met: 1, // Sera and Tamsin in the picture: 0 not met yet
});

/** One night over the land, from `at` ms: it falls, they light a fire, and the day comes back. */
const night = (at, ms) => [
  ['night', 1, at, ms * 0.46, 'both'],
  ['fire', 1, at + ms * 0.2, ms * 0.2, 'out'],
  ['night', 0, at + ms * 0.54, ms * 0.46, 'both'],
  ['fire', 0, at + ms * 0.56, ms * 0.2, 'out'],
];

/**
 * The beats. `hold`: a wordless beat, shown for that long with no dialogue over it (a tap
 * moves on); `still`: how long it holds under Reduce motion, as one picture. `cue`: the
 * stinger and when it sounds; `sfx`, `buzz`: likewise. `shot`: the picture it cuts to.
 * `glance`: how long the beat is shown when its scene's lines are not (they were seen
 * before, or skipped), so the story still reads.
 */
export const BEATS = Object.freeze({
  // No words: two nights at the gate, and nobody on the road.
  nights: { hold: 2700, still: 500, moves: [...night(100, 1250), ...night(1350, 1250)] },
  // No words: four more.
  week: {
    hold: 3500,
    still: 500,
    moves: [0, 1, 2, 3].flatMap((i) => night(100 + i * 820, 820)),
  },
  // "There is light where no village stands."
  light: { shot: 'fens', glance: 900, moves: [['light', 1, 200, 1600, 'out']] },
  // "The ring has closed. They are finishing it."
  ring: {
    glance: 1400,
    moves: [
      ['light', 1, 0, 300, 'out'],
      ['ring', 1, 0, 1300, 'both'],
      ['column', 1, 1000, 1900, 'in'],
    ],
  },
  // "The ground. Hold on, all of you, the ground is moving!"
  quake: {
    glance: 1100,
    sfx: ['sfx_quake', 0],
    buzz: ['medium', 0],
    moves: [
      ['quake', 1, 0, 140, 'out'],
      ['birds', 1, 160, 5200, 'linear'],
      ['quake', 0.16, 900, 1700, 'both'],
    ],
  },
  // "The sun. Something is eating the sun."
  bite: {
    glance: 1500,
    moves: [
      ['quake', 0, 0, 900, 'both'],
      ['eat', 0.46, 150, 3400, 'both'],
    ],
  },
  // No words: the rest of the sun, the shadow over the land, then the ring takes fire.
  hollow: {
    hold: 5200,
    still: 1800,
    cue: ['eclipse', 2350],
    sfx: ['sfx_quake', 2500],
    buzz: ['heavy', 2550],
    moves: [
      ['eat', 1, 0, 1900, 'in'],
      ['drain', 1, 500, 2300, 'both'],
      ['wave', 1, 900, 1700, 'linear'],
      ['gust', 1, 2150, 260, 'out'],
      ['quake', 0.8, 2500, 90, 'out'],
      ['flare', 1, 2500, 240, 'out'],
      ['column', 0, 2500, 420, 'in'],
      ['ring', 0.35, 2600, 900, 'both'],
      ['quake', 0, 2650, 1100, 'both'],
      ['gust', 0.3, 2900, 1700, 'both'],
      ['flare', 0.34, 2900, 1900, 'both'],
    ],
  },
  // "Under the stones, what they fed is turning over."
  stir: {
    glance: 1500,
    moves: [
      ['stir', 1, 100, 2600, 'both'],
      ['quake', 0.14, 300, 900, 'both'],
    ],
  },
  // "On the far ridge. A pale man, watching us."
  ridge: {
    shot: 'ridge',
    glance: 2600,
    moves: [
      ['quake', 0, 0, 200, 'out'],
      ['near', 1, 0, 14000, 'linear'],
    ],
  },
  // "The Marches are coming apart."
  apart: {
    shot: 'fens',
    glance: 2400,
    sfx: ['sfx_quake', 150],
    buzz: ['medium', 200],
    moves: [
      ['quake', 0.75, 150, 200, 'out'],
      ['crack', 1, 250, 3600, 'both'],
      ['quake', 0.2, 1300, 2600, 'both'],
    ],
  },
  // No words: her thread, and the week run backward to the night before the banner.
  rewind: {
    hold: 5200,
    still: 1200,
    cue: ['rewind', 0],
    moves: [
      ['thread', 1, 0, 1700, 'both'],
      ['quake', 0, 0, 300, 'out'],
      ['crack', 0, 500, 1300, 'both'],
      ['stir', 0, 500, 900, 'both'],
      ['wave', 0, 1300, 1000, 'linear'],
      ['flare', 0, 1300, 700, 'both'],
      ['gust', 0, 1500, 900, 'both'],
      ['drain', 0, 1500, 1100, 'both'],
      ['eat', 0, 1700, 1000, 'out'],
      ['ring', 0, 1700, 600, 'both'],
      ['light', 0, 2100, 500, 'both'],
      ['column', 0, 0, 1, 'linear'],
      ...[0, 1, 2].flatMap((i) => night(2100 + i * 560, 560)),
      ['thread', 0, 3500, 700, 'both'],
      ['met', 0, 3800, 600, 'both'],
      ['night', 1, 3800, 700, 'both'],
      ['fire', 1, 4200, 400, 'out'],
    ],
  },
});

/** When the last move of `name` is over, in ms from its start. */
export const beatLength = (name) => lengthOf(BEATS[name]);

/** The picture's state over time (createPicturePlayer, with this picture's beats). */
export const createBeatPlayer = ({ now, still }) =>
  createPicturePlayer({ beats: BEATS, rest: REST, shot: 'fens', now, still });

/** The night before the banner: the same country, a fire, and she is not there yet. */
export const NIGHT_REST = Object.freeze({ ...REST, night: 1, fire: 1, met: 0 });

export const NIGHT_BEATS = Object.freeze({
  // "Your father's banner is in your pack."
  arrive: { hold: 1900, still: 300, glance: 1200, moves: [['met', 1, 500, 1300, 'out']] },
});

export const createNightPlayer = ({ now, still }) =>
  createPicturePlayer({ beats: NIGHT_BEATS, rest: NIGHT_REST, shot: 'fens', now, still });

/** Act I: he watches them from a ridge again, under a whole sun (ui/MarchScenes.js). */
export const WATCH_BEATS = Object.freeze({
  // "On the far ridge. A pale man, watching us."
  watch: { glance: 2600, moves: [['near', 1, 0, 14000, 'linear']] },
});

export const createWatchPlayer = ({ now, still }) =>
  createPicturePlayer({ beats: WATCH_BEATS, rest: REST, shot: 'watch', now, still });
