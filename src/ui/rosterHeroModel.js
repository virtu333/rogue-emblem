// The Roster's unit page leads with the recruit card's look (docs/art-direction/choice-screens):
// the portrait, the kicker, the name, the class, level and HP and the weapon marks, then the
// attributes, each with its growth as a bar, and Move. This module is the pure part: what each piece says.
// The DOM is rosterHero.js; the sheet is MobileRosterSheet.

import { levelUpFallbackStat } from '../engine/UnitManager.js';
import { candidateStatBoard, CHOICE_STATS, unitMov, weaponMarks } from './choiceContent.js';

export const STAT_NAMES = Object.freeze({
  HP: 'HP',
  STR: 'Strength',
  MAG: 'Magic',
  SKL: 'Skill',
  SPD: 'Speed',
  DEF: 'Defense',
  RES: 'Resistance',
  LCK: 'Luck',
  MOV: 'Move',
});

// The stat list's order, down two columns: the body down the left (HP, Strength, Skill, Speed,
// Defense: the owner's playtest read the left column as the body stats), then Magic, Resistance,
// Luck and Move down the right.
export const HERO_STAT_ORDER = Object.freeze([
  'HP',
  'STR',
  'SKL',
  'SPD',
  'DEF',
  'MAG',
  'RES',
  'LCK',
  'MOV',
]);

// A growth's bar: bright from the first, quiet below the second.
export const GROWTH_TIERS = Object.freeze({ high: 60, mid: 30 });

// Mastery draws one pip per battle up to this many; a longer track is a bar.
export const MASTERY_PIP_LIMIT = 12;

const num = (value) => {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
};

/**
 * The units a stat is measured against: the shown unit's own side, so an enemy is
 * never "the best of the army". The unit itself is always in the group.
 */
export function statGroup(unit, units = []) {
  const side = (u) => u?.faction || 'player';
  const group = (Array.isArray(units) ? units : []).filter((u) => u && side(u) === side(unit));
  return group.includes(unit) ? group : [unit, ...group];
}

/** The kicker over the name: Lord or Boss, how it moves (infantry unsaid), Promoted. */
export function heroKicker(unit) {
  return [
    unit?.isLord && unit.className !== 'Lord' ? 'Lord' : unit?.isBoss ? 'Boss' : null,
    unit?.moveType && unit.moveType !== 'Infantry' ? unit.moveType : null,
    unit?.tier === 'promoted' ? 'Promoted' : null,
  ].filter(Boolean);
}

/** A growth (the chance the stat rises on a level-up): { value, fill: 0-1, tier }. */
export function growthOf(growths, stat) {
  if (growths?.[stat] == null) return null;
  const value = num(growths[stat]);
  const tier = value >= GROWTH_TIERS.high ? 'high' : value >= GROWTH_TIERS.mid ? 'mid' : 'low';
  return { value, fill: Math.max(0, Math.min(1, value / 100)), tier };
}

/** The stat a level-up raises when every roll fails, by name. */
export function growthFallbackName(growths) {
  const stat = levelUpFallbackStat(growths);
  return STAT_NAMES[stat] || stat;
}

/**
 * The stat rows in HERO_STAT_ORDER: the value, `best` when the unit leads its side in that stat
 * (never with fewer than two units) and `growth` (growthOf; null for a foe, whose growths
 * nobody knows, and for Move). `title` is the row's tooltip.
 */
export function heroStatRows(unit, units = []) {
  const group = statGroup(unit, units);
  const board = candidateStatBoard(group)[group.indexOf(unit)];
  const growths = unit?.faction === 'enemy' ? null : unit?.growths;
  return HERO_STAT_ORDER.map((stat) => {
    const name = STAT_NAMES[stat];
    // Move is ground covered, not a stat a unit leads its side in: never marked.
    if (stat === 'MOV') {
      const mov = unitMov(unit);
      return { stat, name, value: mov, best: false, growth: null, title: `${name} ${mov}` };
    }
    const row = stat === 'HP' ? board?.hp : board?.stats?.[CHOICE_STATS.indexOf(stat)];
    const value = row ? row.value : num(unit?.stats?.[stat]);
    const best = Boolean(row?.best);
    const growth = growthOf(growths, stat);
    const title = [
      `${name} ${value}`,
      growth ? `${growth.value}% chance to rise on a level-up` : '',
      best ? 'highest on its side' : '',
    ];
    return { stat, name, value, best, growth, title: title.filter(Boolean).join(' · ') };
  });
}

/** What the hero card shows (no DOM). */
export function rosterHeroModel(unit, { units = [], level = unit?.level } = {}) {
  const max = num(unit?.stats?.HP);
  const current = unit?.currentHP == null ? max : num(unit.currentHP);
  return {
    name: String(unit?.name || ''),
    className: String(unit?.className || ''),
    kicker: heroKicker(unit),
    level,
    hp: { current, max, fill: max > 0 ? Math.max(0, Math.min(1, current / max)) : 0 },
    facts: { level: `Lv ${level ?? '?'}`, hp: `${current}/${max}` },
    weapons: weaponMarks(unit),
    stats: heroStatRows(unit, units),
  };
}

/** What the unit brings to a fight, as five tiles: [{ key, label, value }]. */
export function combatTiles(combat = {}, avoid = 0) {
  return [
    { key: 'atk', label: 'Attack', value: num(combat.atk) },
    { key: 'hit', label: 'Hit', value: num(combat.hit) },
    { key: 'crit', label: 'Crit', value: num(combat.crit) },
    { key: 'avo', label: 'Avoid', value: num(avoid) },
    { key: 'as', label: 'Atk speed', value: num(combat.as) },
  ];
}

/**
 * Class mastery as a track: one pip per battle of the threshold (a bar past
 * MASTERY_PIP_LIMIT), the count ("3 / 8 battles") and the perk it unlocks or has.
 */
export function masteryTrack({ progress = 0, threshold = 0, mastered = false, perk = null } = {}) {
  const need = Math.max(0, Math.round(num(threshold)));
  const done = mastered ? need : Math.max(0, Math.min(need, Math.round(num(progress))));
  return {
    mastered: Boolean(mastered),
    done,
    need,
    pips: need > 0 && need <= MASTERY_PIP_LIMIT ? need : 0,
    fill: need > 0 ? done / need : 0,
    count: `${mastered ? need : Math.round(num(progress))} / ${need} battles`,
    perk: perk ? { name: perk.name, mods: perk.mods } : null,
  };
}

/** Weapon proficiencies as chips: [{ type, rank: 'Proficient' | 'Master', master }]. */
export function proficiencyChips(unit) {
  return weaponMarks(unit).map((mark) => ({
    type: mark.type,
    rank: mark.rank === 'M' ? 'Master' : 'Proficient',
    master: mark.rank === 'M',
  }));
}
