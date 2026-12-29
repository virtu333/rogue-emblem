// hollowSunBeats.js — what happens, and when, in the living picture of the prologue's ending
// (hollowSunEnding.js paints it; ui/HollowSunPicture.js mounts it; data/prologue.json
// `ending.scenes[].beats` says which line of dialogue each beat belongs to). Pure: the
// clock is handed in, nothing here draws.
//
// The picture is a handful of numbers (`REST`), and a beat is a list of moves of those
// numbers: [key, to, after ms, over ms, ease]. A player who taps on before a beat is done
// never sees a jump: its moves go on, and the next beat's bend them on their way.
// Playing the day backward (`rewind`) is only a beat whose moves end that morning.

/** The picture before anything is wrong: the hour the gate is won, later the same day. */
export const REST = Object.freeze({
  early: 0, // the hour: that day's light, or the morning's the thread leads back to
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
  gold: 0, // the light of the morning it leads back to
});

export const EASES = Object.freeze({
  linear: (f) => f,
  in: (f) => f * f * f,
  out: (f) => 1 - (1 - f) ** 3,
  both: (f) => (f < 0.5 ? 4 * f * f * f : 1 - (-2 * f + 2) ** 3 / 2),
});

/**
 * The beats. `hold`: a wordless beat, shown for that long with no dialogue over it (a tap
 * moves on); `still`: how long it holds under Reduce motion, as one picture. `cue`: the
 * stinger and when it sounds; `sfx`, `buzz`: likewise. `shot`: the picture it cuts to.
 * `glance`: how long the beat is shown when its scene's lines are not (they were seen
 * before, or skipped), so the story still reads.
 */
export const BEATS = Object.freeze({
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
  // No words: her thread, and the day run backward to the morning she reached him.
  rewind: {
    hold: 4300,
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
      ['early', 1, 1900, 950, 'both'],
      ['ring', 0, 1700, 600, 'both'],
      ['light', 0, 2100, 500, 'both'],
      ['column', 0, 0, 1, 'linear'],
      ['gold', 1, 3000, 1150, 'both'],
    ],
  },
});

/** A wordless beat a tap cut short still arrives, this fast. */
export const HURRY_MS = 350;

const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);

/** When the last move of `beat` is over, in ms from its start. */
export function beatLength(name) {
  const beat = BEATS[name];
  return beat ? Math.max(0, ...beat.moves.map(([, , after, over]) => after + over)) : 0;
}

/**
 * The picture's state over time.
 * @param {object} o
 * @param {() => number} o.now  ms
 * @param {() => boolean} [o.still]  Reduce motion: every value is already at its end
 */
export function createBeatPlayer({ now, still = () => false }) {
  const base = { ...REST };
  const tracks = {}; // key -> [{ at, ms, to, ease }], by when they start
  let shot = 'fens';
  let shotAt = -Infinity;

  const read = (key, t) => {
    let v = base[key];
    for (const seg of tracks[key] || []) {
      if (still()) v = seg.to;
      else if (t < seg.at) break;
      else v += (seg.to - v) * EASES[seg.ease](clamp01((t - seg.at) / Math.max(1, seg.ms)));
    }
    return v;
  };
  /** Moves that are over become the ground the next ones start from. */
  const settle = (t) => {
    for (const [key, list] of Object.entries(tracks))
      while (list.length && t >= list[0].at + list[0].ms) base[key] = list.shift().to;
  };

  return {
    /** Begin a beat; returns its record from BEATS, or null for an unknown name. */
    play(name) {
      const beat = Object.hasOwn(BEATS, name) ? BEATS[name] : null;
      if (!beat) return null;
      const t = now();
      settle(t);
      for (const [key, to, after, over, ease] of beat.moves) {
        // A tap ahead of time: what an earlier beat had not begun by then is not wanted now.
        const list = (tracks[key] || []).filter((seg) => seg.at < t + after);
        tracks[key] = [...list, { at: t + after, ms: over, to, ease }];
      }
      if (beat.shot && beat.shot !== shot) {
        shot = beat.shot;
        shotAt = t;
      }
      return beat;
    },
    /** A tap during a held beat: everything still moving arrives in HURRY_MS. */
    finish() {
      const t = now();
      for (const [key, list] of Object.entries(tracks)) {
        if (!list.length) continue;
        base[key] = read(key, t);
        tracks[key] = [{ at: t, ms: HURRY_MS, to: list[list.length - 1].to, ease: 'both' }];
      }
    },
    /** The state at this moment: every key of REST, `shot`, and ms since the last cut. */
    state() {
      const t = now();
      const out = { shot, sinceCut: still() ? Infinity : t - shotAt };
      for (const key of Object.keys(REST)) out[key] = read(key, t);
      return out;
    },
  };
}
