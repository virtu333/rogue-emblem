// cues.js — which sounds and tracks the last thread's scenes use, and when in each the moment
// falls. The last battle's own are musicConfig's TRUE_FINALE.

import { TRUE_FINALE } from '../../utils/musicConfig.js';

/** The handbell, twice and then twice again: when each stroke falls in its cue. */
export const BELL = Object.freeze({
  cue: TRUE_FINALE.bell,
  at: Object.freeze([0, 326, 1304, 1630]),
  ms: 3300,
});
/** How long a returning name has the air to itself: a lord's own notes, or only the word. */
export const NAME_MS = Object.freeze({ lord: 2100, other: 850 });
/** Under the talk at his door, once he has heard his name. */
export const NAMED_TRACK = TRUE_FINALE.named;
/** Under the names, the cloth, and from the shore to the end. */
export const ENDING = Object.freeze({
  names: TRUE_FINALE.lent,
  cloth: TRUE_FINALE.named,
  shore: 'music_run_win',
});
/**
 * It takes the fight back: everything runs backwards for as long as its cue takes to reach the
 * blow. The short form has no room for the cue: the rewind's own, and a plain hit.
 */
export const TAKEN = Object.freeze({
  cue: TRUE_FINALE.tookBack,
  ms: TRUE_FINALE.blowMs,
  humMs: 700,
  short: Object.freeze({ cue: 'rewind', ms: 1300, hit: 'sfx_crit' }),
});
