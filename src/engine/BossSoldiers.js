// BossSoldiers.js - how an act boss's garrison leans to his own kind (docs/specs/act-bosses.md).
// Pure, a leaf: no Phaser, no draw.
//
// `soldierWeights` on his enemies.json entry makes some classes likelier when a slot's class is
// drawn (MapGenerator.weightedClassPick, over the map's own weights). His kind is the class or
// classes weighted highest. A handful of foes can still miss them all, so a quarter of the
// garrison at least is his: when only as many slots are left as he is short of, the class a slot
// drew is swapped for his of the same tier. No draw is made for it, so how many foes there are,
// their levels and their gear rolls are the ones the act's plain fight would have.

/** The least share of the garrison that is his own kind (rounded to the nearest soldier). */
export const LEAST_KIND_SHARE = 0.25;

/**
 * The seated boss's weights, by class name, or null: only for the boss the act's road chose
 * (ActBoss.js), so a boss stop saved before that plays as it was.
 * @param {{ name: string, bossDef: object, isEliteCaptain: boolean }} seat
 * @param {object} params battle params
 */
export function bossSoldierWeights(seat, params) {
  if (!seat || seat.isEliteCaptain || params?.actBoss !== seat.name) return null;
  return seat.bossDef.soldierWeights || null;
}

/** His kind: the classes his weights favour most. */
export function bossKind(weights) {
  const most = Math.max(...Object.values(weights));
  return Object.keys(weights).filter((name) => weights[name] === most);
}

/**
 * The class a garrison slot takes: `className`, or one of his own while he would end short.
 * @param {string} className the class the map drew
 * @param {object|null} weights bossSoldierWeights
 * @param {{ spawns: Array<{ className: string, isBoss?: boolean }>, slotsLeft: number,
 *   total: number, pool: { base: string[], promoted: string[] } }} garrison the spawns so far,
 *   the slots still to fill (this one counted), its head count and the act's pool
 */
export function classAtBossStop(className, weights, { spawns, slotsLeft, total, pool }) {
  if (!weights) return className;
  const kind = bossKind(weights);
  if (kind.includes(className)) return className;
  const count = (names) => spawns.filter((s) => !s.isBoss && names.includes(s.className)).length;
  if (slotsLeft > Math.round(total * LEAST_KIND_SHARE) - count(kind)) return className;
  const tier = (pool.promoted || []).includes(className) ? pool.promoted : pool.base;
  const his = kind.filter((name) => tier.includes(name));
  // The rarer of two so far; the first listed on a tie.
  return his.sort((a, b) => count([a]) - count([b]))[0] || className;
}
