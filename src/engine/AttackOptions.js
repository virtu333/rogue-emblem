// AttackOptions — pure attack planning for the target-first Attack flow.
//
// Attack → every enemy attackable from the current tile with ANY usable weapon
// is highlighted (the range union) → the player picks a target → the forecast
// opens on a default weapon the player can switch. These helpers answer, without
// Phaser and without touching RNG or unit state:
//   - which carried weapons can attack at all (proficiency, silence, uses),
//   - each weapon's effective range (skills, weapon-art overrides),
//   - which weapons reach a given distance, and
//   - the FE-style default: the equipped weapon when it can hit that target,
//     otherwise the first weapon in inventory order that can.

import { canCounter, parseRange, hasPerBattleUsesLeft, isStaff } from './Combat.js';
import { getWeaponRangeBonus } from './SkillSystem.js';
import { isSilenced, isSleeping } from './StatusConditionSystem.js';
import { getWeaponArtCombatMods } from './WeaponArtSystem.js';
import { getCombatWeapons, inventoryDisplayOrder } from './UnitManager.js';
import { weaponSwapLocked } from './WeaponSwapLock.js';

/** Weapon types a Silenced unit cannot attack with. */
export const SILENCE_BLOCKED_TYPES = new Set(['Tome', 'Light', 'Staff', 'Breath']);

export function isSilenceBlockedWeapon(weapon) {
  return Boolean(weapon && SILENCE_BLOCKED_TYPES.has(weapon.type));
}

/**
 * True if the unit may initiate combat with this carried weapon right now:
 * a proficient combat weapon (not a staff/scroll/consumable), not magic while
 * silenced, and not a weapon with no uses left this battle (Breachbolt, durability).
 */
export function canAttackWithWeapon(unit, weapon) {
  if (!unit || !weapon || isStaff(weapon)) return false;
  if (!getCombatWeapons(unit).includes(weapon)) return false;
  if (isSilenced(unit) && isSilenceBlockedWeapon(weapon)) return false;
  if (!hasPerBattleUsesLeft(weapon, unit)) return false;
  return true;
}

/**
 * Weapons the unit can attack with, equipped first then inventory order.
 * `equipped` overrides which weapon counts as equipped.
 */
export function getAttackWeapons(unit, { equipped = unit?.weapon } = {}) {
  const ordered = inventoryDisplayOrder({ ...unit, weapon: equipped }, unit?.inventory);
  // Oathbound Steel (engine/WeaponSwapLock.js): a locked unit fights with the weapon it holds.
  const locked = weaponSwapLocked(unit);
  return ordered.filter(
    (weapon) => canAttackWithWeapon(unit, weapon) && (!locked || weapon === unit.weapon),
  );
}

/** Effective {min,max} attack range, matching combat resolution. */
export function getAttackRange(unit, weapon, { skillsData = null, weaponArt = null } = {}) {
  const { min: baseMin, max: baseMax } = parseRange(weapon?.range);
  const skillBonus = getWeaponRangeBonus(unit, weapon, skillsData);
  let min = Math.max(1, baseMin);
  let max = Math.max(min, baseMax + skillBonus);
  if (weaponArt) {
    const mods = getWeaponArtCombatMods(weaponArt);
    if (mods.rangeOverride) {
      min = Math.max(1, Number(mods.rangeOverride.min) || min);
      max = Math.max(min, Number(mods.rangeOverride.max) || min);
    } else if (mods.rangeBonus) {
      max = Math.max(min, max + mods.rangeBonus);
    }
  }
  return { min, max };
}

export function weaponReachesDistance(unit, weapon, distance, options = {}) {
  const { min, max } = getAttackRange(unit, weapon, options);
  return distance >= min && distance <= max;
}

/** Weapons (from `weapons`, order kept) that can attack at `distance`. */
export function weaponsForDistance(unit, weapons, distance, options = {}) {
  return (weapons || []).filter((weapon) => weaponReachesDistance(unit, weapon, distance, options));
}

/**
 * The range union: each enemy attackable with at least one usable weapon, with
 * the weapons that reach it (equipped first). `distanceTo(enemy)` supplies the
 * combat distance (entity footprints aware) and `isTargetable(enemy)` the fog /
 * liveness gate; both come from the caller so this stays grid-free.
 */
export function planAttackTargets(
  unit,
  enemies,
  { distanceTo, isTargetable = () => true, skillsData = null, equipped = unit?.weapon } = {},
) {
  const weapons = getAttackWeapons(unit, { equipped });
  if (!weapons.length || typeof distanceTo !== 'function') return [];
  const plan = [];
  for (const target of enemies || []) {
    if (!target || !isTargetable(target)) continue;
    const distance = distanceTo(target);
    const reach = weaponsForDistance(unit, weapons, distance, { skillsData });
    if (reach.length) plan.push({ target, distance, weapons: reach });
  }
  return plan;
}

/**
 * Stable cycling order for target selection: nearest first, then reading order
 * (row, col). Cursor/keyboard cycling steps through this list and wraps.
 */
export function orderAttackTargets(unit, targets, distanceTo) {
  const dist = (t) => (typeof distanceTo === 'function' ? distanceTo(t) : 0);
  return [...(targets || [])].sort((a, b) => dist(a) - dist(b) || a.row - b.row || a.col - b.col);
}

/** Next target in `ordered` after `current` (wrapping); first when absent. */
export function stepTarget(ordered, current, direction = 1) {
  if (!ordered?.length) return null;
  const index = ordered.indexOf(current);
  if (index < 0) return direction < 0 ? ordered[ordered.length - 1] : ordered[0];
  const step = direction < 0 ? -1 : 1;
  return ordered[(index + step + ordered.length) % ordered.length];
}

/**
 * Whether `foe`, as it stands and with the weapon it holds, could strike back at `distance`.
 * For choosing where to fight from: the forecast has the last word (an art or a boon can
 * still stop a counter).
 */
export function foeCanAnswer(foe, distance) {
  if (!foe || isSleeping(foe)) return false;
  if (isSilenced(foe) && isSilenceBlockedWeapon(foe.weapon)) return false;
  return canCounter(foe, foe.weapon, distance);
}

/**
 * Move-then-attack from a pre-move selection (desktop: click an enemy while a unit is
 * selected). The tile from which `unit` can attack `target` with any usable weapon,
 * or null. Candidates are the unit's own tile and every stoppable, free destination
 * of `movementRange` (Grid.getMovementRange entries: `{ cost, stoppable? }`).
 *
 * The own tile wins whenever the unit can already strike from it. Otherwise, most important
 * first — predictable rather than clever:
 *   1. the equipped weapon reaches (the forecast then opens on it),
 *   2. the target can't strike back from there (`foeAnswers`),
 *   3. least movement,
 *   4. not a tile this unit has no use for (`keepOff`: the throne, for a unit that isn't a lord),
 *   5. better terrain (`terrainScore`, e.g. Def + Avoid),
 *   6. reading order (row, then column) for a stable tie-break.
 * `distanceFrom(col, row)` is the combat distance to the target from that tile
 * (entity footprints aware); `isFree(col, row)` rejects occupied tiles. What the callbacks
 * answer is the caller's: only what the player knows.
 */
export function chooseAttackTile(
  unit,
  target,
  movementRange,
  {
    distanceFrom,
    isFree = () => true,
    foeAnswers = () => false,
    keepOff = () => false,
    terrainScore = () => 0,
    skillsData = null,
  } = {},
) {
  if (!unit || !target || typeof distanceFrom !== 'function') return null;
  const weapons = getAttackWeapons(unit);
  if (!weapons.length) return null;
  const equipped = weapons.includes(unit.weapon) ? unit.weapon : null;
  const candidates = new Map([[`${unit.col},${unit.row}`, { cost: 0 }]]);
  for (const [key, entry] of movementRange || [])
    if (!candidates.has(key)) candidates.set(key, entry);
  let best = null;
  for (const [key, entry] of candidates) {
    const [col, row] = key.split(',').map(Number);
    const own = col === unit.col && row === unit.row;
    if (!own && (entry?.stoppable === false || !isFree(col, row))) continue;
    const reach = weaponsForDistance(unit, weapons, distanceFrom(col, row), { skillsData });
    if (!reach.length) continue;
    if (own) return { col, row, cost: 0 };
    const candidate = {
      col,
      row,
      cost: Number(entry?.cost) || 0,
      equipped: Boolean(equipped && reach.includes(equipped)),
      answered: Boolean(foeAnswers(col, row)),
      keepOff: Boolean(keepOff(col, row)),
      terrain: Number(terrainScore(col, row)) || 0,
    };
    if (!best || compareAttackTiles(candidate, best) < 0) best = candidate;
  }
  return best ? { col: best.col, row: best.row, cost: best.cost } : null;
}

function compareAttackTiles(a, b) {
  return (
    Number(b.equipped) - Number(a.equipped) ||
    Number(a.answered) - Number(b.answered) ||
    a.cost - b.cost ||
    Number(a.keepOff) - Number(b.keepOff) ||
    b.terrain - a.terrain ||
    a.row - b.row ||
    a.col - b.col
  );
}
