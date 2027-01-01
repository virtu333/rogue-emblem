// BattleBanter — the short floating lines heroes and bosses say to each other mid-battle.
// Pure: no Phaser, no RNG, no writes. Flavor only: nothing here reads or changes what a
// battle does. BattleBeatsController decides when a line may play and draws it.
//
// dialogue.json:
//   lordBanter.<"A+B", names sorted>
//     kill.<Lord>   [opener, answer] pairs for when <Lord> fells a foe: the other lord of the
//                   pair opens, <Lord> answers
//     hurt.<Lord>   the same, for when <Lord> comes out of a combat badly hurt
//   bossBarks.<boss>
//     clash.<Lord>  [the boss's line, <Lord>'s answer], once a run, after their first blows
//     fells         said over a unit the boss has just felled
//     stone         said when one of its health bars breaks
//     enrage        said when turn pressure enrages it
//     again         the Lieutenant alone: said as his double turn begins (LieutenantSight.js)
// The Entity has no barks on purpose: it never speaks.

/** How near (in tiles) a lord must be to say something about another. */
export const BANTER_RADIUS = 2;
/** A lord at or below this share of max HP is "badly hurt". */
export const BANTER_HURT_RATIO = 1 / 3;

const LINE_MIN_MS = 1500;
const LINE_MAX_MS = 3200;

/** The dialogue key of two lords, whichever way round they are named. */
export function banterPairKey(a, b) {
  return [a, b].sort().join('+');
}

/** How long a floating line stays up: long enough to read, never long enough to nag. */
export function lineHoldMs(text) {
  const length = typeof text === 'string' ? text.length : 0;
  return Math.max(LINE_MIN_MS, Math.min(LINE_MAX_MS, 900 + length * 42));
}

const standing = (unit) => unit?.isLord === true && unit.currentHP > 0;
const exchanges = (list) =>
  (Array.isArray(list) ? list : []).filter(
    (pair) => Array.isArray(pair) && pair.length === 2 && pair.every((l) => typeof l === 'string'),
  );

/** Is this lord standing but badly hurt? */
export function isBadlyHurt(unit) {
  const max = Number(unit?.stats?.HP) || 0;
  return standing(unit) && max > 0 && unit.currentHP <= max * BANTER_HURT_RATIO;
}

/**
 * Who speaks up about `lord`: the nearest standing lord within BANTER_RADIUS with something
 * to say (ties by name), whose pair is not in `spoken`.
 * @param {'kill'|'hurt'} kind
 * @param {object} lord the lord who fell a foe, or is hurt
 * @param {object[]} units the army on the field
 * @param {object} pool dialogue.json `lordBanter`
 * @param {Set<string>} [spoken] pairs that have had their moment this battle
 * @returns {{ pair: string, opener: object, exchanges: string[][] } | null}
 */
export function planLordBanter(kind, lord, units, pool, spoken = new Set()) {
  if (!standing(lord)) return null;
  const distance = (u) => Math.abs(u.col - lord.col) + Math.abs(u.row - lord.row);
  const near = (Array.isArray(units) ? units : [])
    .filter((u) => u !== lord && standing(u) && distance(u) <= BANTER_RADIUS)
    .sort((a, b) => distance(a) - distance(b) || (a.name < b.name ? -1 : 1));
  for (const opener of near) {
    const pair = banterPairKey(lord.name, opener.name);
    if (spoken.has(pair)) continue;
    const list = exchanges(pool?.[pair]?.[kind]?.[lord.name]);
    if (list.length) return { pair, opener, exchanges: list };
  }
  return null;
}

/** What `bossName` and `lordName` say after their first blows, or null. */
export function bossClashExchange(barks, bossName, lordName) {
  return exchanges([barks?.[bossName]?.clash?.[lordName]])[0] || null;
}

/** A boss's lines for a moment ('fells' | 'stone' | 'enrage' | 'again'), or []. */
export function bossBarkPool(barks, bossName, moment) {
  const list = barks?.[bossName]?.[moment];
  return Array.isArray(list) ? list.filter((l) => typeof l === 'string' && l.trim()) : [];
}
