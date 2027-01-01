// LieutenantSightConfig — what the Lieutenant's sight does in his own battle and at his marked
// stops, by rung (the rules: LieutenantSight.js; docs/specs/lieutenant-sight.md). A leaf module: no imports, so
// DifficultyEngine and MapGenerator read it without the battle rules.
//
// difficulty.json, on every rung: `lieutenantSight` (his own battle) and `lieutenantMarkSight`
// (his marked stops, LieutenantMark.js), each:
//   doubleTurn  null, or { every }: in every `every`th enemy phase, while he lives, every foe
//               takes its turn twice. Counted down in the HUD from the first turn.
//   threads     null, or { every }: every `every` enemy phases red threads are laid on the five
//               tiles (a tile and its neighbours) that would catch the most of the army. They
//               show through the player's turn and close as the next enemy phase begins; whoever
//               still stands there is rooted through their next turn.
//
// RunManager.getBattleParams carries the rung's on a final-act or a marked battle's params (only
// when it holds something); MapGenerator locks it into the config of a map that seats whoever
// holds it: himself, or at a marked stop the captain (`by: 'captain'`).

export const LIEUTENANT_NAME = 'The Lieutenant';
export const DOUBLE_TURN_EVERY = Object.freeze([3, 6]);
export const THREADS_EVERY = Object.freeze([2, 6]);

const isRecord = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const wholeIn = (v, [lo, hi]) => Number.isInteger(v) && v >= lo && v <= hi;

/**
 * A rung's sight made whole, or null when it holds nothing. Anything malformed reads as off.
 * `by: 'captain'` (a marked stop's) is kept: the map's captain holds it, not the Lieutenant.
 * @returns {{ doubleTurn: { every: number } | null, threads: { every: number } | null,
 *   by?: 'captain' } | null}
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
  if (!doubleTurn && !threads) return null;
  return raw.by === 'captain' ? { doubleTurn, threads, by: 'captain' } : { doubleTurn, threads };
}

/**
 * What `battleParams` plays on a rung with these modifiers: his own table in the final act, the
 * marked stops' (held by their captain) at a marked stop, else null.
 */
export function lieutenantSightParam(modifiers, battleAct, battleParams) {
  if (battleAct === 'finalBoss') return sanitizeLieutenantSight(modifiers?.lieutenantSight);
  if (battleParams?.lieutenantMark !== true || !isRecord(modifiers?.lieutenantMarkSight))
    return null;
  return sanitizeLieutenantSight({ ...modifiers.lieutenantMarkSight, by: 'captain' });
}

/** Who holds `sight` among `units` (or map spawns): the Lieutenant, or a marked stop's captain. */
export function sightHolderAmong(units, sight) {
  return (units || []).find(
    (u) => u?.isBoss && (sight?.by === 'captain' || u.name === LIEUTENANT_NAME),
  );
}

/** The sight a locked battle config plays (null: he fights without it). */
export function lieutenantSightOf(config) {
  return sanitizeLieutenantSight(config?.lieutenantSight);
}

/** difficulty.json: every rung names both tables, whole (`npm run validate:data`). */
export function validateLieutenantSight(raw, path, key = 'lieutenantSight') {
  const at = `${path}.${key}`;
  if (!isRecord(raw)) return [`${at} must be an object ({ doubleTurn, threads })`];
  const errors = [];
  for (const name of Object.keys(raw))
    if (name !== 'doubleTurn' && name !== 'threads') errors.push(`${at}.${name} is unknown`);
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

/** The same for his marked stops: what they bring beside the elite fight. */
export function markSightSummaryLines(raw) {
  const sight = sanitizeLieutenantSight(raw);
  const lines = [];
  if (sight?.threads) lines.push('At his marked stops red threads root whoever stands on them');
  if (sight?.doubleTurn)
    lines.push(
      `At his marked stops foes act twice every ${sight.doubleTurn.every} turns until their captain falls`,
    );
  return lines;
}
