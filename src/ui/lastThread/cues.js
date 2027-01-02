// cues.js — which sounds and tracks the last thread's scenes use. Stand-ins from what the game
// already has: the pieces written for these moments take their places here, one key each.

/** The handbell, twice and then twice again. */
export const BELL = Object.freeze({
  sfx: 'sfx_chime',
  at: Object.freeze([0, 430, 1300, 1730]),
  ms: 3300,
});
/** How long a returning name has the air to itself: a lord's own notes, or only the word. */
export const NAME_MS = Object.freeze({ lord: 2100, other: 850 });
/** One violin, at the door, when he hears his name. */
export const NAMED_CUE = 'entity_answer';
/** Under the cloth, and on the shore. */
export const ENDING = Object.freeze({
  cloth: 'music_boss_entity_finale_hum',
  shore: 'music_run_win',
});
/**
 * It takes the fight back: how long everything runs backwards before it lands, in full and in
 * the short form, and the blow it lands with. (The sting written for it lands 4.8 s in.)
 */
export const TAKEN = Object.freeze({ ms: 2600, shortMs: 1300, hit: 'sfx_crit' });
