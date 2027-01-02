import { describe, it, expect } from 'vitest';
import {
  applyRewardTarget,
  applyRewardForge,
  applyRewardFor,
} from '../src/engine/LootRewardCommands.js';
import { loadGameData } from './testData.js';
function fixture() {
  const weapon = {
    name: 'Iron Sword',
    type: 'Sword',
    rankRequired: 'Prof',
    might: 5,
    hit: 90,
    crit: 0,
    weight: 5,
  };
  const unit = {
    inventory: [weapon],
    consumables: [],
    proficiencies: [{ type: 'Sword', rank: 'Prof' }],
    stats: { STR: 5 },
  };
  return { weapon, unit, run: { roster: [unit] } };
}
it('revalidates capacity and rank without awarding a blocked recipient', () => {
  const { weapon, unit, run } = fixture();
  expect(applyRewardTarget(run, { ...weapon, rankRequired: 'Mast' }, unit)).toEqual({
    ok: false,
    reason: 'Needs Sword Master rank',
  });
  expect(applyRewardTarget(run, { ...weapon, type: 'Axe' }, unit).reason).toBe(
    'Needs Axe proficiency',
  );
  unit.inventory = Array(5).fill(weapon);
  expect(applyRewardTarget(run, weapon, unit).ok).toBe(false);
  expect(unit.inventory).toHaveLength(5);
  unit.inventory = [];
  expect(applyRewardTarget(run, weapon, unit).ok).toBe(true);
  expect(unit.inventory[0]).not.toBe(weapon);
  run.roster = [];
  expect(applyRewardTarget(run, weapon, unit).ok).toBe(false);
});
it('rejects stale forge ownership, invalid choices and capped stats', () => {
  const { weapon, unit, run } = fixture();
  const stone = { forgeStat: 'choice' };
  expect(applyRewardForge(run, {}, stone, unit, weapon, 'invalid').ok).toBe(false);
  expect(applyRewardForge(run, {}, stone, unit, weapon, 'might').ok).toBe(true);
  expect(weapon.might).toBe(6);
  unit.inventory = [];
  expect(applyRewardForge(run, {}, stone, unit, weapon, 'hit').ok).toBe(false);
});
it('resolves imbues from the catalog and refuses repeat imbuing', () => {
  const { weapon, unit, run } = fixture();
  const data = { imbues: [{ id: 'test', adjective: 'Blessed' }] };
  const stone = { type: 'Whetstone', imbueId: 'choice' };
  expect(applyRewardForge(run, data, stone, unit, weapon, 'missing').ok).toBe(false);
  expect(applyRewardForge(run, data, stone, unit, weapon, 'test').ok).toBe(true);
  expect(weapon.name).toBe('Blessed Iron Sword');
  expect(applyRewardForge(run, data, stone, unit, weapon, 'test').ok).toBe(false);
});

it.each(['weight', 'choice'])(
  'rejects a no-op %s reward without mutation and permits a different upgrade',
  (forgeStat) => {
    const { weapon, unit, run } = fixture();
    weapon.weight = 0;
    const before = JSON.stringify(run);
    const result = applyRewardForge(run, {}, { forgeStat }, unit, weapon, 'weight');
    expect(result).toEqual({ ok: false, reason: 'Already at minimum weight.' });
    expect(JSON.stringify(run)).toBe(before);
    expect(applyRewardForge(run, {}, { forgeStat: 'choice' }, unit, weapon, 'might').ok).toBe(true);
  },
);

describe('a reward made for one unit (the prologue picks)', () => {
  const data = loadGameData();
  const named = (name) => structuredClone(data.weapons.find((w) => w.name === name));
  function army() {
    const iron = named('Iron Sword');
    const edric = {
      name: 'Edric',
      inventory: [iron],
      weapon: iron,
      consumables: [],
      skills: [],
      proficiencies: [{ type: 'Sword', rank: 'Prof' }],
      stats: { STR: 6 },
    };
    const convoy = [];
    const run = {
      roster: [{ name: 'Gaspar', inventory: [], consumables: [], skills: [] }, edric],
      scrolls: [],
      canAddToConvoy: () => true,
      addToConvoy: (item) => convoy.push(item) > 0,
    };
    return { run, edric, convoy };
  }
  const take = (run, name) => applyRewardFor(run, data, { for: 'Edric', item: named(name) });

  it('a weapon is in his hand at once, the old one still in his bag', () => {
    const { run, edric } = army();
    expect(take(run, 'Steel Sword').ok).toBe(true);
    expect(edric.weapon.name).toBe('Steel Sword');
    expect(edric.inventory.map((w) => w.name)).toEqual(['Steel Sword', 'Iron Sword']);
    expect(edric.inventory).toContain(edric.weapon);
  });

  it('a skill is learned and an art bound to the sword he holds, with no scroll left over', () => {
    const { run, edric } = army();
    take(run, 'Guard Scroll');
    take(run, 'Grim Stroke Scroll');
    expect(edric.skills).toEqual(['guard']);
    expect(edric.weapon.weaponArtIds).toEqual(['sword_wrath_strike']);
    expect(run.scrolls).toEqual([]);
  });

  it('nothing is lost when he cannot take it: a full bag sends the sword to the convoy, a known skill keeps its scroll', () => {
    const { run, edric, convoy } = army();
    while (edric.inventory.length < 5) edric.inventory.push(named('Iron Sword'));
    edric.skills.push('guard');
    expect(take(run, 'Jian').ok).toBe(true);
    expect(convoy.map((w) => w.name)).toEqual(['Jian']);
    expect(edric.weapon.name).toBe('Iron Sword');
    expect(take(run, 'Guard Scroll').ok).toBe(true);
    expect(run.scrolls.map((s) => s.name)).toEqual(['Guard Scroll']);
  });
});
