// What the Records tab, the Home Base chip and the unlock card show (ui/achievementsModel.js).
//
// Ways this can fail, each pinned below:
// - a secret not yet earned gives away its name or its rule;
// - an earned secret still reads "???";
// - a counted achievement shows no progress, or keeps a bar once earned;
// - an achievement a newer build earned is counted (the total would read 70 / 69);
// - the retroactive pass shows a card per achievement instead of one summary;
// - an unknown id makes an empty card;
// - a set achievement shows ids, not names, or names a piece the player has not got.

import { describe, expect, it } from 'vitest';
import {
  HIDDEN_RULE,
  HIDDEN_TEXT,
  achievementChipText,
  achievementPieceNames,
  achievementsView,
  unlockCards,
} from '../src/ui/achievementsModel.js';
import {
  ACHIEVEMENT_SETS,
  achievementEntries,
  emptyAchievementState,
} from '../src/engine/Achievements.js';
import { achievementTotals } from '../src/engine/AchievementFacts.js';
import { loadGameData } from './testData.js';

const state = (earned = {}, extra = {}) => ({ ...emptyAchievementState(), earned, ...extra });
const rowOf = (view, id) => view.sections.flatMap((s) => s.rows).find((r) => r.id === id);

describe('the tab', () => {
  it('lists every entry once, in its section, counted', () => {
    const view = achievementsView(state());
    // One entry waits on the closed Bard (engine/ClosedContent.js): nobody can earn it.
    expect(view.total).toBe(achievementEntries().length - 1);
    expect(view.earned).toBe(0);
    expect(view.sections.map((s) => s.label)).toEqual([
      'The March',
      'The Field',
      'The Company',
      'The Road',
      'The Challenge',
      'Secrets',
    ]);
    expect(view.sections.reduce((n, s) => n + s.total, 0)).toBe(view.total);
    expect(view.byTier.map((t) => t.label)).toEqual(['Bronze', 'Silver', 'Gold', 'Black Sun']);
  });

  it('a secret reads ??? until earned, then its name, rule and date', () => {
    const locked = rowOf(achievementsView(state()), 'unfathomed');
    expect(locked).toMatchObject({ name: HIDDEN_TEXT, rule: HIDDEN_RULE, hidden: true });
    const at = Date.UTC(2026, 9, 17, 12);
    const open = rowOf(achievementsView(state({ unfathomed: { at } })), 'unfathomed');
    expect(open).toMatchObject({ name: 'Unfathomed', hidden: false, earned: true });
    expect(open.rule).toBe('Land a critical hit on the Entity.');
    expect(open.date).toMatch(/2026/);
    // An ordinary entry is never hidden.
    expect(rowOf(achievementsView(state()), 'first_blood').name).toBe('First Blood');
  });

  it('a counted entry shows its progress until earned', () => {
    const totals = { marks: ['ember', 'forge', 'hunt', 'road', 'veil'] };
    const s = state({}, { sets: { ...emptyAchievementState().sets, marks: ['forge', 'veil'] } });
    expect(rowOf(achievementsView(s, { totals }), 'five_marks').progress).toEqual({
      have: 2,
      goal: 5,
    });
    const done = { ...s, earned: { five_marks: { at: 1 } } };
    expect(rowOf(achievementsView(done, { totals }), 'five_marks').progress).toBeNull();
    // A set whose total the data does not give shows no bar (never "0 / 0").
    expect(rowOf(achievementsView(s), 'five_marks').progress).toBeNull();
  });

  it('a set lists what counts by name and only how many are left', () => {
    const gameData = loadGameData();
    const options = {
      totals: achievementTotals(gameData),
      names: achievementPieceNames(gameData),
    };
    const sets = {
      ...emptyAchievementState().sets,
      events: ['bad_map', 'toll_bridge'],
      marks: ['veil'],
      deeds: ['held_the_line'],
      rungs: ['lunatic', 'normal'],
      epics: ['Treatybreaker', 'A Later Build Weapon'],
    };
    const view = achievementsView(state({}, { sets }), options);
    const pieces = (id) => rowOf(view, id).pieces;
    expect(pieces('every_road_a_tale').found).toEqual(['The Toll Bridge', 'A Bad Map']);
    expect(pieces('five_marks')).toEqual({ found: ['Mark of the Veil'], missing: 4 });
    expect(pieces('every_deed').found).toEqual(['Held the Line']);
    expect(pieces('every_rung')).toEqual({ found: ['First Light', 'Black Sun'], missing: 2 });
    expect(pieces('armory_of_legends').found).toEqual(['Treatybreaker']);
    expect(pieces('kingslayers_ledger').found).toEqual([]);
    // The list and the count beside it always agree, and a tally has no list.
    for (const row of view.sections.flatMap((s) => s.rows).filter((r) => r.pieces))
      expect(row.pieces.found.length, row.id).toBe(row.progress.have);
    expect(pieces('cutpurse')).toBeNull();
    // Every piece of every set has a name of its own: no raw id ever shows.
    for (const kind of ACHIEVEMENT_SETS)
      for (const id of options.totals[kind])
        expect(options.names[kind]?.[id] ?? id, `${kind} ${id}`).not.toMatch(/^[a-z]|_/);
  });

  it("a newer build's achievement is kept but not counted", () => {
    const view = achievementsView(state({ first_blood: { at: 1 }, from_the_future: { at: 2 } }));
    expect(view.earned).toBe(1);
    expect(view.percent).toBe(Math.floor(100 / view.total));
  });

  it('one nobody can earn yet is left out, unless it was earned', () => {
    expect(rowOf(achievementsView(state()), 'encore')).toBeUndefined();
    const earned = achievementsView(state({ encore: { at: 1 } }));
    expect(rowOf(earned, 'encore').earned).toBe(true);
    expect(earned.total).toBe(achievementEntries().length);
  });

  it('the chip', () => {
    const chip = achievementChipText(state({ first_blood: { at: 1 } }));
    expect(chip).toEqual({
      label: 'Achievements',
      count: `1 / ${achievementEntries().length - 1}`,
    });
  });
});

describe('the unlock card', () => {
  it('one card per achievement, named with its tier', () => {
    expect(unlockCards(['first_blood', 'shatter'])).toEqual([
      {
        kind: 'unlock',
        id: 'first_blood',
        tier: 'bronze',
        heading: 'Achievement · Bronze',
        name: 'First Blood',
        rule: 'Win a battle in a run.',
      },
      expect.objectContaining({ id: 'shatter', tier: 'gold', heading: 'Achievement · Gold' }),
    ]);
  });

  it('the retroactive pass is one summary card at its best tier', () => {
    expect(unlockCards(['first_blood', 'into_the_dusk', 'deeper_roads'], { retro: true })).toEqual([
      {
        kind: 'retro',
        tier: 'gold',
        heading: 'From your past runs',
        name: '3 achievements earned',
        rule: 'See them in Records.',
      },
    ]);
    expect(unlockCards(['first_blood'], { retro: true })[0].name).toBe('1 achievement earned');
  });

  it('an unknown id makes no card', () => {
    expect(unlockCards(['not_a_thing'])).toEqual([]);
    expect(unlockCards(null)).toEqual([]);
  });
});
