// AreaDamage — who an area weapon art hits and how hard (docs/specs/aoe-weapon-arts.md
// §2.2-2.3). Pure and RNG-free: execution (PostCombatEffects), the preview and the enemy
// AI all call the same planner, each with the units it may see.
//
// An area blow is the art's own strike against each victim: the attacker's flat combat
// mods (skills, accessories, art, imbue, timed buffs), the victim's own DEF or RES,
// terrain, weapon-triangle matchup and weapon stat bonuses. It always lands, never crits,
// strike skills never trigger on it, and its effectiveness stops at 3× (only the primary
// target of a combat can reach the 5× cap).
//
// Threadbind (docs/specs/threadbind.md) differs twice: its blow is a share of its user's stat
// that no defence lowers (`damage.kind: 'stat_share'`), and each victim is rolled for
// (`area.hitRoll`). The planner names the Hit; only execution rolls it.

import { areaStrikeHit, strikeDamage } from './Combat.js';
import { getFootprint } from './EntitySystem.js';
import { areaTilesFor, unitEntriesOnTiles } from './AreaShapes.js';
import { timedBuffCombatMods } from './TimedWeaponArtBuffs.js';

/** Weapon/art effectiveness an area blow can reach (owner decision 2026-10-01). */
export const AREA_EFFECTIVENESS_CAP = 3;

const isLive = (unit) => Boolean(unit) && !unit._removing && Number(unit.currentHP) > 0;

/** The board an area shape reads: size, and walls nothing crosses (impassable to fliers). */
export function areaBounds(world) {
  return {
    cols: world?.cols ?? 0,
    rows: world?.rows ?? 0,
    isSolid: (col, row) =>
      typeof world?.getMoveCost === 'function' &&
      !Number.isFinite(world.getMoveCost(col, row, 'Flying')),
  };
}

/**
 * One blow of `area` from `source` on `victim` (before any HP floor), struck with
 * `weapon` (the art's weapon; the equipped one when not given).
 */
export function areaBlowDamage(
  source,
  victim,
  area,
  strikeMods,
  world,
  weapon = source?.weapon,
  tileMultiplier = 1,
) {
  const damage = area?.damage;
  if (!damage || !source || !victim) return 0;
  // A tile's own share (a cone's rows): applied after the art-wide multiplier.
  const share = Number.isFinite(tileMultiplier) && tileMultiplier >= 0 ? tileMultiplier : 1;
  if (damage.kind === 'fixed')
    return Math.max(0, Math.floor((Math.trunc(damage.amount) || 0) * share));
  if (damage.kind === 'stat_share') {
    // A warded Voice (engine/Vigil.js) turns it aside, as any blow.
    if (victim.warded === true) return 0;
    const stat = Math.max(0, Number(source.stats?.[damage.stat]) || 0);
    return Math.max(1, Math.floor((stat / damage.divisor) * share));
  }
  const buffs = timedBuffCombatMods(victim);
  const terrain = world?.getTerrainAt?.(victim.col, victim.row) ?? null;
  let blow = strikeDamage(
    source,
    weapon,
    victim,
    victim.weapon || null,
    terrain,
    strikeMods,
    { defBonus: buffs.defBonus, resBonus: buffs.resBonus },
    { effectivenessCap: AREA_EFFECTIVENESS_CAP },
  );
  // One of a multi-hit art's strikes carries that art's per-strike factor.
  const multiHit = strikeMods?.multiHit;
  if (blow > 0 && multiHit?.damageMultiplier > 0 && multiHit.damageMultiplier < 1)
    blow = Math.max(1, Math.floor(blow * multiHit.damageMultiplier));
  return Math.max(0, Math.floor(blow * (Number(damage.multiplier) || 0) * share));
}

/**
 * The Hit `area`'s blow is rolled at against `victim`, or null when the art always lands: the
 * user's own on the aimed tile, `besidePenalty` less on every other. A body the center touches
 * (the Entity's 3x3) counts as standing on it.
 */
export function areaBlowHit(source, victim, area, center, strikeMods, world, weapon) {
  if (!area?.hitRoll || !source || !victim) return null;
  const aimed =
    Boolean(center) &&
    getFootprint(victim).some((t) => t.col === center.col && t.row === center.row);
  const { avoidBonus = 0 } = timedBuffCombatMods(victim) || {};
  return areaStrikeHit(
    source,
    weapon || source.weapon,
    victim,
    world?.getTerrainAt?.(victim.col, victim.row) ?? null,
    { strikeMods, targetMods: { avoidBonus }, penalty: aimed ? 0 : area.hitRoll.besidePenalty },
  );
}

function lowestHpPctFirst(a, b) {
  const aPct = (Number(a.currentHP) || 0) / Math.max(1, Number(a.stats?.HP) || 1);
  const bPct = (Number(b.currentHP) || 0) / Math.max(1, Number(b.stats?.HP) || 1);
  if (aPct !== bPct) return aPct - bPct;
  if (a.row !== b.row) return a.row - b.row;
  if (a.col !== b.col) return a.col - b.col;
  return String(a.name || '').localeCompare(String(b.name || ''));
}

/**
 * The live units of `units` on the tiles `area` covers, in area order, the primary and the
 * source never among them. Geometry and `units` only: who is a victim is decided here and
 * nowhere else (the blows and Override's push both ask).
 */
export function areaVictims({ source, primary = null, center = null, area, units = [], world }) {
  return areaVictimEntries({ source, primary, center, area, units, world }).map((e) => e.unit);
}

/** areaVictims with the tile that reached each one (`{ unit, tile }`). */
export function areaVictimEntries({
  source,
  primary = null,
  center = null,
  area,
  units = [],
  world,
}) {
  if (!source || !area) return [];
  const tiles = areaTilesFor(
    area,
    { attacker: source, target: primary, center },
    areaBounds(world),
  );
  return unitEntriesOnTiles(tiles, (units || []).filter(isLive), { exclude: [primary, source] });
}

/**
 * The victims of one use of an area art and each one's blow.
 * @param {object} p
 * @param {object} p.source       the art's user
 * @param {object|null} p.primary the combat's target (normal_attack); never a victim
 * @param {object|null} p.center  the chosen tile (chosen_center)
 * @param {object} p.area         a normalized area (WeaponArtSystem.getWeaponArtArea)
 * @param {object[]} p.units      candidate victims: every hostile for execution and the
 *                                AI, only the known ones for a preview
 * @param {object} p.world        { cols, rows, getMoveCost, getTerrainAt? }
 * @param {object|null} p.strikeMods the attacker's merged combat mods
 * @param {object|null} [p.weapon]  the weapon the art strikes with (default: equipped)
 * @returns {{ unit: object, damage: number, hit?: number }[]} in area order; `hit` (the Hit
 *   the blow is rolled at) only for an area that rolls
 */
export function planAreaBlows({
  source,
  primary = null,
  center = null,
  area,
  units = [],
  world,
  strikeMods = null,
  weapon = null,
}) {
  if (!source || !area) return [];
  let entries = areaVictimEntries({ source, primary, center, area, units, world });
  if (area.pick === 'lowest_hp_pct')
    entries = [...entries].sort((a, b) => lowestHpPctFirst(a.unit, b.unit));
  if (area.maxTargets > 0) entries = entries.slice(0, area.maxTargets);
  return entries.map(({ unit, tile }) => ({
    unit,
    damage: areaBlowDamage(
      source,
      unit,
      area,
      strikeMods,
      world,
      weapon || source.weapon,
      Number.isFinite(tile?.multiplier) ? tile.multiplier : 1,
    ),
    ...(area.hitRoll
      ? { hit: areaBlowHit(source, unit, area, center, strikeMods, world, weapon) }
      : {}),
  }));
}
