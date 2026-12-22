// The formation screen opens on a suggested formation. Ways it can go wrong:
//   - the healer or an archer stands nearer the enemy than the armoured front;
//   - the army is split between two corners of the start zone;
//   - the front faces away from the enemy when the board is entered from the other side;
//   - under fog the suggestion gives away where a hidden foe stands (FormationController.suggest).
import { describe, expect, it, vi } from 'vitest';
vi.mock('phaser', () => ({ default: {} }));
import { formationLine, suggestFormation } from '../src/engine/SuggestedFormation.js';
import { FormationController } from '../src/ui/FormationController.js';

const blade = (type, range = '1') => ({
  name: type,
  type,
  range,
  might: 5,
  tier: 'Iron',
  rankRequired: 'Prof',
});
const unit = (name, { DEF = 5, HP = 20, RES = 2, weapon = null, ranks = [] } = {}) => ({
  name,
  faction: 'player',
  currentHP: HP,
  stats: { HP, DEF, RES, STR: 6, MAG: 6, SKL: 5, SPD: 5, LCK: 3 },
  proficiencies: ranks.map((type) => ({ type, rank: 'Prof' })),
  inventory: weapon ? [weapon] : [],
  weapon,
});
const knight = unit('Knight', { DEF: 11, HP: 24, weapon: blade('Lance'), ranks: ['Lance'] });
const lord = unit('Lord', { DEF: 6, weapon: blade('Sword'), ranks: ['Sword'] });
const archer = unit('Archer', { DEF: 4, weapon: blade('Bow', '2'), ranks: ['Bow'] });
const healer = unit('Healer', { DEF: 2, HP: 16, ranks: ['Staff'] });
const dancer = unit('Dancer', { DEF: 3, HP: 16 });

const block = (cols, rows) => cols.flatMap((col) => rows.map((row) => ({ col, row })));
const toFoe = (tile, foe) => Math.abs(tile.col - foe.col) + Math.abs(tile.row - foe.row);

describe('formationLine', () => {
  it('fighters in front, bows behind, healers, dancers and the unarmed at the back', () => {
    expect([knight, lord, archer, healer, dancer].map(formationLine)).toEqual([0, 0, 1, 2, 2]);
  });
});

describe('suggestFormation', () => {
  for (const [side, foe] of [
    ['right', { col: 14, row: 1 }],
    ['left', { col: -12, row: 1 }],
  ])
    it(`keeps the sturdy nearest the enemy and the healer farthest (enemy on the ${side})`, () => {
      const tiles = block([0, 1], [0, 1]);
      const army = [healer, archer, lord, knight];
      const { seeds } = suggestFormation(army, tiles, [foe]);
      const far = Object.fromEntries(army.map((u, i) => [u.name, toFoe(tiles[seeds[i]], foe)]));
      expect(new Set(seeds).size).toBe(4);
      expect(far.Knight).toBeLessThanOrEqual(far.Lord);
      expect(far.Lord).toBeLessThan(far.Archer);
      expect(far.Archer).toBeLessThanOrEqual(far.Healer);
    });

  it('keeps the army together when the start tiles lie in two places', () => {
    const tiles = [{ col: 0, row: 9 }, ...block([4, 5], [2, 3]), { col: 12, row: 0 }];
    const { seeds } = suggestFormation([knight, lord, healer], tiles, [{ col: 9, row: 3 }]);
    for (const seed of seeds) expect([1, 2, 3, 4]).toContain(seed);
  });

  it('is the same every time and never leaves a unit without advice while tiles last', () => {
    const tiles = block([0, 1, 2], [0, 1]);
    const army = [healer, dancer, archer, lord, knight];
    const first = suggestFormation(army, tiles, [{ col: 9, row: 0 }]);
    expect(first.seeds).not.toContain(null);
    expect(suggestFormation(army, tiles, [{ col: 9, row: 0 }])).toEqual(first);
    // More units than tiles: the sturdiest get them.
    const short = suggestFormation(army, tiles.slice(0, 2), []);
    expect(short.seeds.filter((t) => t !== null)).toHaveLength(2);
    expect(short.seeds[4]).not.toBeNull();
  });
});

describe('FormationController.suggest under fog', () => {
  const suggest = (foes, fogEnabled) =>
    FormationController.prototype.suggest.call({
      scene: { grid: { fogEnabled, cols: 16, rows: 10 }, enemyUnits: foes },
      units: [knight, healer],
      tiles: block([7, 8], [4, 5]),
    });
  it('hidden foes never move it; seen foes do', () => {
    const west = [{ col: 0, row: 4 }];
    const east = [{ col: 15, row: 4 }];
    expect(suggest(west, true)).toEqual(suggest(east, true));
    expect(suggest(west, false).seeds).not.toEqual(suggest(east, false).seeds);
  });
});
