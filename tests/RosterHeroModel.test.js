// The Roster unit page's header (src/ui/rosterHeroModel.js): what the hero card, its stat
// bars, the combat tiles, the mastery track and the weapon chips say. Expected values are
// worked out by hand from the units below, never by calling the code under test twice.
import { describe, expect, it } from 'vitest';
import {
  combatTiles,
  growthFallbackName,
  heroKicker,
  heroStatRows,
  masteryTrack,
  MASTERY_PIP_LIMIT,
  proficiencyChips,
  rosterHeroModel,
  statGroup,
} from '../src/ui/rosterHeroModel.js';

const unit = (name, stats, extra = {}) => ({
  name,
  className: 'Myrmidon',
  faction: 'player',
  level: 4,
  stats: { HP: 20, STR: 5, MAG: 0, SKL: 6, SPD: 7, DEF: 4, RES: 1, LCK: 3, MOV: 5, ...stats },
  ...extra,
});

describe('the hero stat list', () => {
  it('runs HP and the body down the left column, magic, resistance, luck and Move down the right', () => {
    const rows = heroStatRows(unit('Kai', {}), []);
    // Column-major in a 2x5 grid: left HP STR SKL SPD DEF, right MAG RES LCK MOV.
    expect(rows.map((r) => r.stat)).toEqual([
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
    expect(rows.map((r) => r.name)).toEqual([
      'HP',
      'Strength',
      'Skill',
      'Speed',
      'Defense',
      'Magic',
      'Resistance',
      'Luck',
      'Move',
    ]);
    // Move is never marked (a rider does not lead its side in it) and never grows.
    const rider = unit('Ona', { MOV: 8 });
    const move = heroStatRows(rider, [rider, unit('Kai', {})]).find((r) => r.stat === 'MOV');
    expect(move).toMatchObject({ value: 8, best: false, growth: null });
  });

  it("a bar is the stat's growth: its chance out of a hundred, bright from 60, quiet below 30", () => {
    const growths = { HP: 115, STR: 60, MAG: -5, SKL: 59, SPD: 30, DEF: 29, RES: 0, LCK: 21 };
    const rows = heroStatRows(unit('Kai', {}, { growths }), []);
    const growth = Object.fromEntries(rows.map((r) => [r.stat, r.growth]));
    expect(growth).toEqual({
      HP: { value: 115, fill: 1, tier: 'high' },
      STR: { value: 60, fill: 0.6, tier: 'high' },
      SKL: { value: 59, fill: 0.59, tier: 'mid' },
      SPD: { value: 30, fill: 0.3, tier: 'mid' },
      DEF: { value: 29, fill: 0.29, tier: 'low' },
      MAG: { value: -5, fill: 0, tier: 'low' },
      RES: { value: 0, fill: 0, tier: 'low' },
      LCK: { value: 21, fill: 0.21, tier: 'low' },
      MOV: null,
    });
    expect(rows.find((r) => r.stat === 'STR').title).toBe(
      'Strength 5 · 60% chance to rise on a level-up',
    );
  });

  it("a foe's growths are nobody's to know; a unit without any has no bars", () => {
    const growths = { HP: 80, STR: 50 };
    const foe = unit('Brigand', {}, { faction: 'enemy', growths });
    expect(heroStatRows(foe, [foe]).every((r) => r.growth === null)).toBe(true);
    expect(heroStatRows(unit('Kai', {}), []).every((r) => r.growth === null)).toBe(true);
  });

  it('names the stat a level-up falls back to: the highest growth', () => {
    expect(growthFallbackName({ HP: 40, STR: 75, SPD: 49 })).toBe('Strength');
    expect(growthFallbackName({ HP: 92, STR: 75 })).toBe('HP');
  });

  it('marks the side leader in a stat, never a lone unit or a stat everyone ties', () => {
    const kai = unit('Kai', { SPD: 9, DEF: 4 });
    const ona = unit('Ona', { SPD: 6, DEF: 4 });
    const both = heroStatRows(kai, [kai, ona]);
    expect(both.find((r) => r.stat === 'SPD').best).toBe(true);
    expect(both.find((r) => r.stat === 'SPD').title).toBe('Speed 9 · highest on its side');
    expect(both.find((r) => r.stat === 'DEF').best).toBe(false); // 4 and 4: all tied
    expect(heroStatRows(ona, [kai, ona]).find((r) => r.stat === 'SPD').best).toBe(false);
    // Alone, nothing to lead.
    expect(heroStatRows(kai, [kai]).some((r) => r.best)).toBe(false);
  });

  it('measures a foe against foes, never the army', () => {
    const foe = unit('Brigand', { STR: 8 }, { faction: 'enemy' });
    const other = unit('Reaver', { STR: 6 }, { faction: 'enemy' });
    const ally = unit('Kai', { STR: 20 });
    expect(statGroup(foe, [ally, foe])).toEqual([foe]);
    const str = heroStatRows(foe, [ally, foe, other]).find((r) => r.stat === 'STR');
    expect(str.best).toBe(true); // 8 leads the foes; Kai's 20 is not theirs
    // A unit missing from the list still counts itself.
    expect(statGroup(foe, [ally])).toEqual([foe]);
  });
});

describe('the hero card', () => {
  it('names the unit with its kicker, class and facts', () => {
    const lord = unit('Edric', {}, { isLord: true, className: 'Light Sage', currentHP: 13 });
    const model = rosterHeroModel(lord, { units: [lord], level: 5 });
    expect(model.name).toBe('Edric');
    expect(model.className).toBe('Light Sage');
    expect(model.kicker).toEqual(['Lord']);
    expect(model.facts).toEqual({ level: 'Lv 5', hp: '13/20' });
    expect(model.hp).toEqual({ current: 13, max: 20, fill: 0.65 });
    expect(model.stats).toHaveLength(9);
  });

  it('reads full HP when the unit carries no current HP', () => {
    expect(rosterHeroModel(unit('Kai', {}), { level: 2 }).facts.hp).toBe('20/20');
  });

  it('kicker: lord or boss, a move type other than infantry, promoted', () => {
    expect(heroKicker({ isLord: true, moveType: 'Infantry' })).toEqual(['Lord']);
    // The class line already says it.
    expect(heroKicker({ isLord: true, className: 'Lord' })).toEqual([]);
    expect(heroKicker({ isBoss: true, moveType: 'Armored', tier: 'promoted' })).toEqual([
      'Boss',
      'Armored',
      'Promoted',
    ]);
    expect(heroKicker({ moveType: 'Flying' })).toEqual(['Flying']);
    expect(heroKicker({ moveType: 'Infantry' })).toEqual([]);
  });
});

describe('the combat tiles', () => {
  it("shows Attack, Hit, Crit, Avoid and attack speed; the weight is the weapon's own", () => {
    const tiles = combatTiles({ atk: 11, as: 6, hit: 92, crit: 4, weight: 5 }, 21);
    expect(tiles.map((t) => `${t.label} ${t.value}`)).toEqual([
      'Attack 11',
      'Hit 92',
      'Crit 4',
      'Avoid 21',
      'Atk speed 6',
    ]);
  });
});

describe('the mastery track', () => {
  it('lights a pip per battle up to the threshold', () => {
    const track = masteryTrack({ progress: 3, threshold: 8, mastered: false });
    expect(track).toMatchObject({ pips: 8, done: 3, need: 8, count: '3 / 8 battles' });
    expect(track.fill).toBeCloseTo(3 / 8, 6);
  });

  it('turns into a bar past the pip limit', () => {
    const need = MASTERY_PIP_LIMIT + 3;
    const track = masteryTrack({ progress: 5, threshold: need });
    expect(track.pips).toBe(0);
    expect(track.fill).toBeCloseTo(5 / need, 6);
    expect(track.count).toBe(`5 / ${need} battles`);
  });

  it('a mastered class fills the track; progress never overfills it', () => {
    expect(masteryTrack({ progress: 2, threshold: 8, mastered: true })).toMatchObject({
      done: 8,
      count: '8 / 8 battles',
      mastered: true,
    });
    expect(masteryTrack({ progress: 11, threshold: 8 }).done).toBe(8);
  });
});

describe('the weapon chips', () => {
  it('one chip per proficiency, Master or Proficient', () => {
    const chips = proficiencyChips({
      proficiencies: [
        { type: 'Sword', rank: 'Mast' },
        { type: 'Lance', rank: 'Prof' },
      ],
    });
    expect(chips).toEqual([
      { type: 'Sword', rank: 'Master', master: true },
      { type: 'Lance', rank: 'Proficient', master: false },
    ]);
    expect(proficiencyChips({})).toEqual([]);
  });
});
