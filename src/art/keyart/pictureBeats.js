// pictureBeats.js — time for a living picture (hollowSunBeats.js, mirrorBeats.js, eyeBeats.js
// say what happens; ui/LivingPicture.js mounts and sounds them). Pure: the clock is handed in.
//
// A picture is a handful of numbers (`rest`), and a beat is a list of moves of those numbers:
// [key, to, after ms, over ms, ease]. A player who taps on before a beat is done never sees a
// jump: its moves go on, and the next beat's bend them on their way.
//
// A beat also says: `hold`, a wordless beat, shown for that long with no dialogue over it (a
// tap moves on); `still`, how long it holds under Reduce motion, as one picture; `cue`, `sfx`,
// `buzz`, what sounds and when ([name, ms], or a list of them); `shot`, the picture it cuts to;
// `glance`, how long it is shown when its scene's lines are not.

export const EASES = Object.freeze({
  linear: (f) => f,
  in: (f) => f * f * f,
  out: (f) => 1 - (1 - f) ** 3,
  both: (f) => (f < 0.5 ? 4 * f * f * f : 1 - (-2 * f + 2) ** 3 / 2),
});

/** A wordless beat a tap cut short still arrives, this fast. */
export const HURRY_MS = 350;

const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);

/** When the last move of a beat is over, in ms from its start. */
export const lengthOf = (beat) =>
  beat ? Math.max(0, ...beat.moves.map(([, , after, over]) => after + over)) : 0;

/**
 * A picture's state over time.
 * @param {object} o
 * @param {Record<string, object>} o.beats
 * @param {Record<string, number>} o.rest  every number of the picture, before anything happens
 * @param {string} [o.shot]  the shot it opens on
 * @param {() => number} o.now  ms
 * @param {() => boolean} [o.still]  Reduce motion: every value is already at its end
 */
export function createPicturePlayer({
  beats,
  rest,
  shot: first = 'only',
  now,
  still = () => false,
}) {
  const base = { ...rest };
  const tracks = {}; // key -> [{ at, ms, to, ease }], by when they start
  let shot = first;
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
    /** Begin a beat; returns its record, or null for an unknown name. */
    play(name) {
      const beat = Object.hasOwn(beats, name) ? beats[name] : null;
      if (!beat) return null;
      const t = now();
      settle(t);
      for (const [key, to, after, over, ease] of beat.moves) {
        // A tap ahead of time: what an earlier beat had not begun by then is not wanted now.
        // (A beat's own moves of one number are listed in the order they start.)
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
    /** The state at this moment: every number of the picture, `shot`, and ms since the last cut. */
    state() {
      const t = now();
      const out = { shot, sinceCut: still() ? Infinity : t - shotAt };
      for (const key of Object.keys(rest)) out[key] = read(key, t);
      return out;
    },
  };
}
