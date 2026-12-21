// The Roster unit page's header (src/ui/rosterHeroModel.js): what the hero card, its stat
// bars, the combat tiles, the mastery track and the weapon chips say. Expected values are
// worked out by hand from the units below, never by calling the code under test twice.
import { describe, expect, it } from 'vitest';
import {
  combatTiles,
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
  it('runs the body down the left column and magic, resistance and luck down the right', () => {
    const rows = heroStatRows(unit('Kai', {}), []);
    // Column-major in a 2x4 grid: left STR SKL SPD DEF, right MAG RES LCK.
    expect(rows.map((r) => r.stat)).toEqual(['STR', 'SKL', 'SPD', 'DEF', 'MAG', 'RES', 'LCK']);
    expect(rows.map((r) => r.name)).toEqual([
      'Strength',
      'Skill',
      'Speed',
      'Defense',
      'Magic',
      'Resistance',
      'Luck',
    ]);
    // HP and Move live in the facts line and the meta row, not the bars.
    expect(rows.some((r) => r.stat === 'HP' || r.stat === 'MOV')).toBe(false);
  });

  it('measures a bar against its side, at least 10', () => {
    const kai = unit('Kai', { STR: 5, SPD: 7 });
    const ona = unit('Ona', { STR: 14, SPD: 3 });
    const rows = heroStatRows(kai, [kai, ona]);
    const str = rows.find((r) => r.stat === 'STR');
    const spd = rows.find((r) => r.stat === 'SPD');
    expect(str.value).toBe(5);
    expect(str.ratio).toBeCloseTo(5 / 14, 6); // Ona's 14 sets the scale
    expect(spd.ratio).toBeCloseTo(7 / 10, 6); // nobody past 10: the floor of 10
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
    const ally = unit('Kai', { STR: 20 });
    expect(statGroup(foe, [ally, foe])).toEqual([foe]);
    const str = heroStatRows(foe, [ally, foe]).find((r) => r.stat === 'STR');
    expect(str.ratio).toBeCloseTo(8 / 10, 6);
    // A unit missing from the list still counts itself.
    expect(statGroup(foe, [ally])).toEqual([foe]);
  });

  it('marks its two fastest-growing stats at 40% or more', () => {
    const kai = unit(
      'Kai',
      {},
      { growths: { HP: 70, STR: 45, MAG: 5, SKL: 50, SPD: 60, DEF: 20, RES: 10, LCK: 39 } },
    );
    const grows = heroStatRows(kai, [kai])
      .filter((r) => r.grows)
      .map((r) => r.stat);
    // The two fastest are HP (70) and SPD (60); HP has no bar here, so SPD alone is marked
    // and SKL (50, third) is not.
    expect(grows).toEqual(['SPD']);
    const rows = heroStatRows(kai, [kai]);
    expect(rows.find((r) => r.stat === 'SPD').title).toBe('Speed 7 · grows fast');
  });
});

describe('the hero card', () => {
  it('names the unit with its kicker, class and facts', () => {
    const lord = unit('Edric', {}, { isLord: true, className: 'Lord', currentHP: 13 });
    const model = rosterHeroModel(lord, { units: [lord], level: 5 });
    expect(model.name).toBe('Edric');
    expect(model.className).toBe('Lord');
    expect(model.kicker).toEqual(['Lord']);
    expect(model.facts).toBe('Lv 5 · HP 13/20');
    expect(model.hp).toEqual({ current: 13, max: 20, fill: 0.65 });
    expect(model.mov).toBe(5);
    expect(model.stats).toHaveLength(7);
  });

  it('reads full HP when the unit carries no current HP', () => {
    expect(rosterHeroModel(unit('Kai', {}), { level: 2 }).facts).toBe('Lv 2 · HP 20/20');
  });

  it('kicker: lord or boss, a move type other than infantry, promoted', () => {
    expect(heroKicker({ isLord: true, moveType: 'Infantry' })).toEqual(['Lord']);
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
  it('shows Atk, AS, Hit, Avo, Crit and Wt in that order', () => {
    const tiles = combatTiles({ atk: 11, as: 6, hit: 92, crit: 4, weight: 5 }, 21);
    expect(tiles.map((t) => `${t.label} ${t.value}`)).toEqual([
      'Atk 11',
      'AS 6',
      'Hit 92',
      'Avo 21',
      'Crit 4',
      'Wt 5',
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
