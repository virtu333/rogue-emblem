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

it('tells every number that changes on the closed card, gains and losses apart', () => {
  // Failure: "Attack +3" alone hides that the heavier sword costs a second strike and hits less.
  installFakeDom(vi);
  const iron = { ...item('Iron Sword'), might: 5, hit: 90, crit: 0, weight: 3, range: '1' };
  const heavy = { ...iron, name: 'Heavy Sword', might: 8, hit: 80, crit: 10, weight: 5 };
  const glanceOf = (next) => {
    const [card] = weaponComparisons(next, {
      gameData: data,
      roster: [unit('Novice', 'Sword', iron)],
    });
    expect(card.open).toBeFalsy();
    return card.querySelector('.fold-glance');
  };
  const plain = (node) => node.textContent.replace(/\u00a0/g, ' ');
  // STR 6 carries 1 of the weight, so two more weigh two: SPD 5 (weight 3, then 5) gives 3, then 1.
  const glance = glanceOf(heavy);
  expect(plain(glance)).toBe('Atk +3 · AS \u22122 · Hit \u221210 · Crit +10');
  expect(glance.querySelectorAll('.mr-up').map((n) => n.textContent)).toEqual(['+3', '+10']);
  expect(glance.querySelectorAll('.mr-down')).toHaveLength(2);
  expect(plain(glanceOf({ ...iron, name: 'Long Sword', range: '1-2' }))).toBe('Range 1-2');
  expect(plain(glanceOf({ ...iron, name: 'Twin' }))).toBe('Same numbers');
});
