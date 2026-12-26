// PrologueTip — a prologue chapter's tip (a beat's `tip` action,
// docs/specs/prologue-chapter.md §2 "One voice"): one line in the coach's strip, in
// place of the goal. It never holds input or the simulation. It is read when the player
// closes it (or uses its action, "Rewind") or after it stayed on screen long enough; only
// then does the controller mark the HintManager ids it stands in for, so a tip that went
// unread leaves its lesson to Act 1's point-of-use note.
//
// Presentation only: no game state, no RNG.

/** One line: whatever breaks its copy has. */
export function tipText(text) {
  return String(text || '')
    .replace(/\s*\n\s*/g, ' ')
    .trim();
}

/**
 * Show a tip on the coach. Returns its handle ({ close(read), isRead(), onClose }), or
 * null without a coach (no DOM host), without text, or while the coach is folded.
 * @param {import('./PrologueCoach.js').PrologueCoach|null} coach
 * @param {{ id: string, text: string, unit?: object|null, actions?: Array<{label: string, onClick: Function}>, onRead?: Function }} opts
 */
export function showPrologueTip(coach, { id, text, unit = null, actions = [], onRead } = {}) {
  const line = tipText(text);
  if (!coach || !line) return null;
  return coach.showTip({ id, text: line, unit, actions, onRead });
}
