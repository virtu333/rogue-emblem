// LieutenantSightConfig — what the Lieutenant's sight does in his own battle, by rung (the
// rules: LieutenantSight.js; docs/specs/lieutenant-sight.md). A leaf module: no imports, so
// DifficultyEngine and MapGenerator read it without the battle rules.
//
// difficulty.json `lieutenantSight`, on every rung:
//   doubleTurn  null, or { every }: in every `every`th enemy phase, while he lives, every foe
//               takes its turn twice. Counted down in the HUD from the first turn.
//   threads     null, or { every }: every `every` enemy phases red threads are laid on the five
//               tiles (a tile and its neighbours) that would catch the most of the army. They
//               show through the player's turn and close as the next enemy phase begins; whoever
//               still stands there is rooted through their next turn.
//
// RunManager.getBattleParams carries the rung's on a final-act battle's params (only when it
// holds something); MapGenerator locks it into the config of a map that seats him.

export const LIEUTENANT_NAME = 'The Lieutenant';
export const DOUBLE_TURN_EVERY = Object.freeze([3, 6]);
export const THREADS_EVERY = Object.freeze([2, 6]);

const isRecord = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const wholeIn = (v, [lo, hi]) => Number.isInteger(v) && v >= lo && v <= hi;

/**
 * A rung's sight made whole, or null when it holds nothing. Anything malformed reads as off.
 * @returns {{ doubleTurn: { every: number } | null, threads: { every: number } | null } | null}
 */
export function sanitizeLieutenantSight(raw) {
  if (!isRecord(raw)) return null;
  const doubleTurn =
    isRecord(raw.doubleTurn) && wholeIn(raw.doubleTurn.every, DOUBLE_TURN_EVERY)
      ? { every: raw.doubleTurn.every }
      : null;
  const threads =
    isRecord(raw.threads) && wholeIn(raw.threads.every, THREADS_EVERY)
      ? { every: raw.threads.every }
      : null;
  return doubleTurn || threads ? { doubleTurn, threads } : null;
}

/** The sight a locked battle config plays (null: he fights without it). */
export function lieutenantSightOf(config) {
  return sanitizeLieutenantSight(config?.lieutenantSight);
}

/** difficulty.json: every rung names `lieutenantSight`, whole (`npm run validate:data`). */
export function validateLieutenantSight(raw, path) {
  const at = `${path}.lieutenantSight`;
  if (!isRecord(raw)) return [`${at} must be an object ({ doubleTurn, threads })`];
  const errors = [];
  for (const key of Object.keys(raw))
    if (key !== 'doubleTurn' && key !== 'threads') errors.push(`${at}.${key} is unknown`);
  const part = (name, field, range) => {
    const value = raw[name];
    if (value === null) return;
    if (!isRecord(value) || Object.keys(value).some((key) => key !== field))
      errors.push(`${at}.${name} must be null or { ${field} }`);
    else if (!wholeIn(value[field], range))
      errors.push(`${at}.${name}.${field} must be a whole number ${range[0]}-${range[1]}`);
  };
  part('doubleTurn', 'every', DOUBLE_TURN_EVERY);
  part('threads', 'every', THREADS_EVERY);
  return errors;
}

/** The difficulty screen's lines for a rung (none when it holds nothing). */
export function lieutenantSightSummaryLines(raw) {
  const sight = sanitizeLieutenantSight(raw);
  const lines = [];
  if (sight?.threads) lines.push("The Lieutenant's red threads root whoever stands on them");
  if (sight?.doubleTurn)
    lines.push(`While the Lieutenant lives, foes act twice every ${sight.doubleTurn.every} turns`);
  return lines;
}
