// mirrorBeats.js — what happens, and when, in the two pictures of the Lieutenant's mirrors:
// before his battle and after his fall (hallOfMirrors.js paints them, ui/BossPictures.js shows
// them). How beats work: pictureBeats.js.

import { SINK_MS, STRIKES } from './fallingSword.js';

/** How long one mirror takes to crack and fall; `break*` runs 0 to 1 over it. */
export const BREAK_MS = 1700;
/** The part of that in which it only cracks. */
export const CRACKING = 0.2;

/** He stands with his back to us, and so does every one of him. */
export const MIRROR_REST = Object.freeze({
  tilt: 0, // the camera: 0 on the black sun, 1 on him
  big: 0, // his great reflection: 0 its back, 1 half round, 2 facing us
  man: 0, // and he himself
  inner: 0, // the reflections in the side mirrors, nearest first: 0 their backs, 1 facing us
  middle: 0,
  outer: 0,
  stir: 0, // how much the great mirror ripples
  kneel: 0, // 1: after his battle
  break1: 0, // each side mirror, from whole (0) to fallen (1), outermost first
  break2: 0,
  break3: 0,
  break4: 0,
  break5: 0,
  break6: 0,
  break7: 0, // the great one
  stark: 0, // the blow: two tones only
  gone: 0, // he is not there anymore
  fall: 0, // his sword, left standing: 1 lies in the water
  sunk: 0, // and from its splash (0) until the water is still again (1)
  beyond: 0, // the light of what is behind the last mirror, over the hall
  quake: 0,
});

/** After his battle: he kneels, and all of them still stand and look at us. */
export const MIRROR_AFTER = Object.freeze({
  ...MIRROR_REST,
  tilt: 1,
  big: 2,
  man: 2,
  inner: 1,
  middle: 1,
  outer: 1,
  kneel: 1,
});

/** One mirror breaking: its cracks run from `at`, and it falls when they are done. */
const breaks = (n, at) => [`break${n}`, 1, at, BREAK_MS, 'linear'];
const FALLS = BREAK_MS * CRACKING; // when the glass gives, after its first crack

const TOLD = {
  // No words. His reflection turns before he does; then he; then all the rest.
  enter: {
    hold: 7000,
    still: 2000,
    sfx: [
      ['sfx_mirror_stir', 3350],
      ['sfx_cloak_turn', 4650],
    ],
    buzz: [['light', 3650]],
    moves: [
      ['tilt', 1, 500, 2500, 'both'],
      ['stir', 1, 3350, 250, 'out'],
      ['big', 2, 3620, 300, 'linear'],
      ['stir', 0, 3900, 1100, 'both'],
      ['man', 2, 4650, 300, 'linear'],
      ['inner', 1, 5250, 200, 'linear'],
      ['middle', 1, 5500, 200, 'linear'],
      ['outer', 1, 5750, 200, 'linear'],
    ],
  },
  // The same for a save that has met him.
  enterAgain: {
    hold: 2900,
    still: 1200,
    sfx: [
      ['sfx_mirror_stir', 250],
      ['sfx_cloak_turn', 1150],
    ],
    buzz: [['light', 450]],
    moves: [
      ['tilt', 1, 0, 1100, 'both'],
      ['stir', 1, 250, 200, 'out'],
      ['big', 2, 420, 280, 'linear'],
      ['stir', 0, 700, 900, 'both'],
      ['man', 2, 1150, 280, 'linear'],
      ['inner', 1, 1600, 150, 'linear'],
      ['middle', 1, 1750, 150, 'linear'],
      ['outer', 1, 1900, 150, 'linear'],
    ],
  },
  // His battle is lost: the mirrors go one by one, from the far ones in. The last of him turns away.
  shatter: {
    hold: 6000,
    still: 1600,
    sfx: [
      ['sfx_mirror_break_far', 700 + FALLS],
      ['sfx_mirror_break_far', 1250 + FALLS],
      ['sfx_mirror_break', 1800 + FALLS],
      ['sfx_mirror_break', 2300 + FALLS],
      ['sfx_mirror_break', 2850 + FALLS],
      ['sfx_mirror_break', 3300 + FALLS],
      ['sfx_mirror_stir', 4750],
    ],
    buzz: [
      ['light', 700 + FALLS],
      ['light', 1250 + FALLS],
      ['light', 1800 + FALLS],
      ['light', 2300 + FALLS],
      ['medium', 2850 + FALLS],
      ['medium', 3300 + FALLS],
    ],
    moves: [
      breaks(1, 700),
      breaks(2, 1250),
      breaks(3, 1800),
      breaks(4, 2300),
      breaks(5, 2850),
      breaks(6, 3300),
      ['stir', 0.8, 4750, 200, 'out'],
      ['big', 0, 4900, 320, 'linear'],
      ['stir', 0, 5200, 800, 'both'],
    ],
  },
};

// His last words are said. The last mirror goes, and he with it; behind it is what he hid.
// His sword is left standing on its point, and does not stand long.
const LEANS = FALLS + 1150;
const TOPPLES = 1300;
const LANDS = Math.round(LEANS + TOPPLES * STRIKES);
const LAST = {
  hold: 7600,
  still: 2600,
  buzz: [
    ['heavy', FALLS],
    ['medium', FALLS + 260],
    ['light', LANDS],
  ],
  moves: [
    breaks(7, 0),
    ['stark', 1, FALLS, 10, 'linear'],
    ['stark', 0, FALLS + 420, 10, 'linear'],
    ['gone', 1, FALLS + 420, 10, 'linear'],
    ['quake', 1, FALLS, 30, 'linear'],
    ['quake', 0, FALLS + 60, 700, 'both'],
    ['fall', 1, LEANS, TOPPLES, 'linear'],
    ['sunk', 1, LANDS, SINK_MS, 'linear'],
    ['beyond', 0.56, FALLS + 400, 10, 'linear'],
    ['beyond', 1, FALLS + 480, 2400, 'both'],
  ],
};
/** The last mirror, on what lies behind it: daylight, or the door he was guarding. */
const opensOn = (sfx) => ({
  ...LAST,
  sfx: [
    ['sfx_mirror_break_last', FALLS],
    [sfx, FALLS + 420],
    ['sfx_sword_sinks', LANDS],
  ],
});

/** The same beat for a save that has seen it: every time in it, `k` times as long. */
const quicker = (beat, k) => {
  const at = (list) => list?.map(([what, ms]) => [what, Math.round(ms * k)]);
  return {
    ...beat,
    hold: Math.round(beat.hold * k),
    sfx: at(beat.sfx),
    buzz: at(beat.buzz),
    moves: beat.moves.map(([key, to, after, over, ease]) => [
      key,
      to,
      Math.round(after * k),
      Math.round(over * k),
      ease,
    ]),
  };
};

export const MIRROR_BEATS = Object.freeze({
  ...TOLD,
  shatterAgain: quicker(TOLD.shatter, 0.5),
  lastDay: opensOn('sfx_mirror_day'),
  lastDoor: opensOn('sfx_mirror_door'),
  lastDayAgain: quicker(opensOn('sfx_mirror_day'), 0.62),
  lastDoorAgain: quicker(opensOn('sfx_mirror_door'), 0.62),
});
