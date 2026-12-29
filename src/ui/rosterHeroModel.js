// The Roster's unit page leads with the recruit card's look (docs/art-direction/choice-screens):
// the portrait, the kicker, the name, the class, level and HP and the weapon marks, then the
// seven combat stats and Move as bars. This module is the pure part: what each piece says.
// The DOM is rosterHero.js; the sheet is MobileRosterSheet.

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

// The stat list's order, down two columns: the body down the left (Strength, Skill, Speed,
// Defense: the owner's playtest read the left column as the body stats), magic and luck down
// the right (Magic beside Strength, then Resistance, Luck), and Move last beside Defense.
export const HERO_STAT_ORDER = Object.freeze([
  'STR',
  'SKL',
  'SPD',
  'DEF',
  'MAG',
  'RES',
  'LCK',
  'MOV',
]);

// Mastery draws one pip per battle up to this many; a longer track is a bar.
export const MASTERY_PIP_LIMIT = 12;

const num = (value) => {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
};

/**
 * The units a stat bar is measured against: the shown unit's own side, so an enemy is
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

/**
 * Eight stat rows in HERO_STAT_ORDER, each with its bar against the unit's side
 * (`ratio`: the side's highest value, at least 10), `best` when the unit alone leads its
 * side in that stat (never with fewer than two units) and `grows` for its fastest-growing
 * stats. `title` is the row's tooltip.
 */
export function heroStatRows(unit, units = []) {
  const group = statGroup(unit, units);
  const board = candidateStatBoard(group)[group.indexOf(unit)];
  return HERO_STAT_ORDER.map((stat) => {
    // Move is ground covered, not a stat a unit leads its side in: no mark, a bar out of ten.
    if (stat === 'MOV') {
      const mov = unitMov(unit);
      const ratio = Math.max(0, Math.min(1, mov / 10));
      const name = STAT_NAMES.MOV;
      return { stat, name, value: mov, ratio, best: false, grows: false, title: `${name} ${mov}` };
    }
    const row = board?.stats?.[CHOICE_STATS.indexOf(stat)] || {
      stat,
      value: num(unit?.stats?.[stat]),
      ratio: 0,
    };
    const name = STAT_NAMES[stat];
    const notes = [row.grows ? 'grows fast' : '', row.best ? 'highest on its side' : ''];
    return {
      stat,
      name,
      value: row.value,
      ratio: row.ratio,
      best: Boolean(row.best),
      grows: Boolean(row.grows),
      title: [`${name} ${row.value}`, ...notes.filter(Boolean)].join(' · '),
    };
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
