// The shop's detail, the battle rewards and their sheet compare a weapon the same way: one
// folded card for each unit that can wield it. Failures this guards: a unit compared with the
// very weapon it holds, a unit that cannot wield it listed, the best gain buried, and the
// proficiency rule repeated over cards that already say who can.
import { afterEach, expect, it, vi } from 'vitest';
import { installFakeDom } from './helpers/fakeDom.js';
import { loadGameData } from './testData.js';
import { appendItemDetail } from '../src/ui/itemDetailView.js';
import { weaponComparisons } from '../src/ui/weaponComparisons.js';

const data = loadGameData();
const item = (name) => structuredClone(data.weapons.find((w) => w.name === name));
const unit = (name, type, weapon) => ({
  name,
  proficiencies: [{ type, rank: 'Prof' }],
  stats: { HP: 20, STR: 6, MAG: 0, SKL: 5, SPD: 5, DEF: 4, RES: 1, LCK: 3 },
  weapon,
  inventory: weapon ? [weapon] : [],
  skills: [],
});
const names = (cards) => cards.map((card) => card.querySelector('strong').textContent);

afterEach(() => vi.unstubAllGlobals());

it('lists who can wield it, the biggest gain first, never the unit already holding it', () => {
  installFakeDom(vi);
  const silver = item('Silver Sword');
  const roster = [
    unit('Spare', 'Sword', item('Steel Sword')),
    unit('Lancer', 'Lance', item('Iron Lance')),
    unit('Novice', 'Sword', item('Iron Sword')),
    unit('Holder', 'Sword', silver),
  ];
  roster.forEach((each) => (each.proficiencies[0].rank = 'Mast'));
  expect(names(weaponComparisons(silver, { gameData: data, roster }))).toEqual(['Novice', 'Spare']);
});

it('says the proficiency rule only when nobody can wield it', () => {
  const { doc } = installFakeDom(vi);
  const detail = (roster) => {
    const copy = doc.createElement('div');
    appendItemDetail(copy, item('Steel Sword'), { gameData: data, roster });
    return copy.textContent;
  };
  const sword = detail([unit('Novice', 'Sword', item('Iron Sword'))]);
  expect(sword).toContain('Novice');
  expect(sword).not.toContain('Needs Sword proficiency');
  const nobody = detail([unit('Lancer', 'Lance', item('Iron Lance'))]);
  expect(nobody).toContain('Needs Sword proficiency');
  expect(nobody).toContain('No one in your army can wield it yet.');
});
