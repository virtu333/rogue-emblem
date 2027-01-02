// The More Info guide's par pages quote turnBonus.json and the maps' parBonus.
// Each test fails when that tuning moves and the guide is left behind.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';
import { HELP_TABS } from '../src/data/helpContent.js';
import { GOLD_PAR_BONUS_MULTIPLIER } from '../src/utils/constants.js';

const dataDir = join(dirname(fileURLToPath(import.meta.url)), '..', 'data');
const load = (name) => JSON.parse(readFileSync(join(dataDir, name), 'utf-8'));
const turnBonus = load('turnBonus.json');

function pageLines(title) {
  const page = HELP_TABS.find((t) => t.label === 'Goals')?.pages.find((p) => p.title === title);
  expect(page, title).toBeTruthy();
  return page.lines.map((l) => l.text ?? l.cells.join(' | '));
}

const bracket = (rating) => turnBonus.brackets.find((b) => b.rating === rating);

describe('More Info: Par & Turn Ratings', () => {
  const lines = pageLines('Par & Turn Ratings');

  it('states each rating band and its EXP multiplier', () => {
    // S at 3+ under, A at par or under, B up to 3 over, C beyond.
    expect(bracket('S').threshold).toBe(-3);
    expect(bracket('A').threshold).toBe(0);
    expect(bracket('B').threshold).toBe(3);
    const xp = (rating) => `x${turnBonus.parXpMultipliers[rating].toFixed(2)}`;
    expect(lines).toContain(`S | 3+ turns under par | ${xp('S')}`);
    expect(lines).toContain(`A | par or under | ${xp('A')}`);
    expect(lines).toContain(`B | 1-3 turns over | ${xp('B')}`);
    expect(lines).toContain(`C | 4+ turns over | ${xp('C')}`);
  });

  it("names every objective whose base par starts above a rout's", () => {
    // turnBonus.json: rout 2; seize, escape and defeat 4. The guide lists the higher ones in
    // the data's order: a new objective with a higher base must be added to the page.
    const base = turnBonus.objectiveBasePar;
    const higher = Object.keys(base)
      .filter((kind) => base[kind] > base.rout)
      .map((kind) => kind[0].toUpperCase() + kind.slice(1));
    expect(higher).toEqual(['Seize', 'Escape', 'Defeat']);
    const text = lines.join(' ').replace(/\s+/g, ' ');
    const list = `${higher.slice(0, -1).join(', ')} and ${higher.at(-1)}`;
    expect(text).toContain(`${list} start higher`);
    // ... and the page never claims a rout starts higher.
    expect(text).not.toMatch(/Rout[^.]*start higher/);
  });

  it('names every map that adds par turns, and adds 1-3', () => {
    const templates = load('mapTemplates.json');
    const all = Object.values(templates).flat();
    // A switched-off template (`enabled: false`) is never met in a run, so the page leaves it out
    // until it is turned on.
    const added = all
      .filter((t) => t && t.parBonus && t.enabled !== false)
      .map((t) => [t.id, t.parBonus]);
    expect(added.sort()).toEqual([
      ['castle_ruins', 2],
      ['corridor_siege', 1],
      ['great_hall', 1],
      ['long_road', 2],
      ['mire_crossing', 2],
      ['rescue_camp', 1],
      ['rescue_cells', 1],
      ['rescue_stockade', 1],
      ['three_roads', 3],
      ['three_roads_hall', 3],
      ['three_roads_keep', 1],
      ['two_camps', 1],
      ['two_camps_hall', 1],
      ['warband', 2],
      ['warband_hall', 2],
      ['warband_mire', 3],
    ]);
    const pieces = load('setPieces.json').setPieces;
    // Only the set pieces that add par turns (of the Descent's, the Vigil: its circles take turns).
    expect(pieces.filter((p) => p.parBonus).map((p) => [p.id, p.parBonus])).toEqual([
      ['toll_house', 2],
      ['toll_crossing', 2],
      ['the_vigil', 2],
      ['guardian_hall', 2],
      ['guardian_hall_dark', 2],
    ]);
    const text = lines.join(' ').replace(/\s+/g, ' ');
    expect(text).toContain(
      'Castles, Mire Crossing, Three Roads, its Keep, the Long Road, the Warband, Two Camps,',
    );
    expect(text).toContain(
      "a prisoner stop, the Toll-House, Toll Crossing, the Guardian's hall and the Vigil add 1-3.",
    );
  });
});

describe('More Info: Par Rewards', () => {
  const lines = pageLines('Par Rewards');

  it('quotes the par gold paid per act and rating', () => {
    const acts = ['act1', 'act2', 'act3', 'act4', 'finalBoss'];
    for (const rating of ['S', 'A', 'B']) {
      const golds = acts.map((act) =>
        Math.floor(
          turnBonus.baseBonusGold[act] *
            bracket(rating).bonusMultiplier *
            GOLD_PAR_BONUS_MULTIPLIER,
        ),
      );
      expect(lines).toContain([rating, ...golds].join(' | '));
    }
    expect(bracket('C').bonusMultiplier).toBe(0);
    expect(lines).toContain('C | 0 | 0 | 0 | 0 | 0');
  });

  it('states when late pressure starts, how it steps and where it bottoms out', () => {
    const lp = turnBonus.latePressure;
    // "3+ turns over par": pressure starts once turns over par exceeds startOverPar.
    expect(lp.startOverPar).toBe(2);
    expect(lp.stepTurns).toBe(2);
    expect(lp.xpMultipliers.at(-1)).toBe(0.1);
    expect(lp.goldMultipliers.at(-1)).toBe(0.1);
    const text = lines.join(' ').replace(/\s+/g, ' ');
    expect(text).toContain('Running long (3+ turns over par)');
    expect(text).toContain('Every 2 more turns cut deeper, to x0.1.');
  });

  it('states the boss enrage turn', () => {
    const lp = turnBonus.latePressure;
    expect([lp.bossEnrageOverPar, lp.bossEnrageTurn, lp.bossEnrageMinOverPar]).toEqual([2, 12, 1]);
    const text = lines.join(' ').replace(/\s+/g, ' ');
    expect(text).toContain(
      'A boss enrages at par +2, or turn 12 if sooner, but never before par +1.',
    );
  });
});
