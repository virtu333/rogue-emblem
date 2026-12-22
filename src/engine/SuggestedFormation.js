// SuggestedFormation — where an army would stand if the player asked for advice: together, the
// sturdy in front, archers and mages behind them, healers and dancers at the back. The
// formation screen opens on it and Auto-place returns to it (ui/FormationController.js). A
// preference only: `autoFill` still decides who may stand where. Pure and deterministic, no
// random draw.

import { canUseStaff } from './Guidance.js';
import { getCombatWeapons } from './UnitManager.js';
import { parseRange } from './Combat.js';

/** DEF from which a unit holds the line whatever it carries (an armoured healer, an axe thrower). */
const STURDY_DEF = 8;

const distance = (a, b) => Math.abs(a.col - b.col) + Math.abs(a.row - b.row);

/** 0 stands in front, 1 fights from behind the line, 2 is kept safe. */
export function formationLine(unit) {
  const weapons = getCombatWeapons({ ...unit, inventory: unit?.inventory || [] });
  if (!weapons.length) return 2; // a healer, a dancer, a fighter with nothing to wield
  if (Number(unit.stats?.DEF) >= STURDY_DEF) return 0;
  if (canUseStaff(unit)) return 2;
  return weapons.every((weapon) => parseRange(weapon.range).max > 1) ? 1 : 0;
}

/** How much punishment a unit takes: its HP and twice its defences, DEF first. */
function sturdiness(unit) {
  const stats = unit?.stats || {};
  const hp = Number(unit?.currentHP ?? stats.HP) || 0;
  return hp + 2 * (Number(stats.DEF) || 0) + (Number(stats.RES) || 0);
}

/** Tile indices ordered from the most exposed to `threats` to the safest. */
function byExposure(tiles, threats) {
  const near = tiles.map((tile) =>
    threats.length ? Math.min(...threats.map((threat) => distance(tile, threat))) : 0,
  );
  const mean = tiles.map((tile) =>
    threats.reduce((sum, threat) => sum + distance(tile, threat), 0),
  );
  return (a, b) => near[a] - near[b] || mean[a] - mean[b] || a - b;
}

/** The `count` tiles that stand closest together; of equal groups, the one farther from foes. */
function closestGroup(tiles, count, threats) {
  let best = null;
  for (let anchor = 0; anchor < tiles.length; anchor++) {
    const group = tiles
      .map((_, t) => t)
      .sort(
        (a, b) => distance(tiles[a], tiles[anchor]) - distance(tiles[b], tiles[anchor]) || a - b,
      )
      .slice(0, count);
    let spread = 0;
    for (const a of group) for (const b of group) spread += distance(tiles[a], tiles[b]);
    const room = threats.length
      ? Math.min(...group.flatMap((t) => threats.map((threat) => distance(tiles[t], threat))))
      : 0;
    if (!best || spread < best.spread || (spread === best.spread && room > best.room))
      best = { group, spread, room };
  }
  return best?.group || [];
}

/**
 * @param {object[]} units
 * @param {{col:number,row:number}[]} tiles - the formation's tiles
 * @param {{col:number,row:number}[]} threats - what the army faces: the foes the player can see,
 *   or a point standing in for them under fog (never a hidden foe's tile)
 * @returns {{ seeds: number[], unitOrder: number[], tileOrder: number[] }} `autoFill` options
 */
export function suggestFormation(units, tiles, threats = []) {
  const exposure = byExposure(tiles, threats);
  const group = closestGroup(tiles, Math.min(units.length, tiles.length), threats).sort(exposure);
  const unitOrder = units
    .map((_, u) => u)
    .sort(
      (a, b) =>
        formationLine(units[a]) - formationLine(units[b]) ||
        sturdiness(units[b]) - sturdiness(units[a]) ||
        a - b,
    );
  const seeds = units.map(() => null);
  unitOrder.forEach((u, i) => {
    if (i < group.length) seeds[u] = group[i];
  });
  const rest = tiles.map((_, t) => t).filter((t) => !group.includes(t));
  return { seeds, unitOrder, tileOrder: [...group, ...rest] };
}
