// The battle rewards upright: every spoil said in one line, the chosen one laid out in full
// (ui/rewardChosen.js).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { loadGameData } from './testData.js';
import { installMenuDom } from './helpers/menuDom.js';
import { chosenReward, pickName, rewardRowLine, rewardsForUnit } from '../src/ui/rewardChosen.js';

const gameData = loadGameData();
const accessories = gameData.accessories.accessories || gameData.accessories;
const whetstones = gameData.whetstones.whetstones || gameData.whetstones;
const all = [...gameData.weapons, ...gameData.consumables, ...accessories, ...whetstones];
const named = (name) => structuredClone(all.find((item) => item.name === name));
const typeOf = (item) =>
  ({ Accessory: 'accessory', Consumable: 'consumable', Scroll: 'skillScroll', Whetstone: 'forge' })[
    item.type
  ] || 'weapon';
const line = (name, more = {}) => {
  const item = named(name);
  return rewardRowLine({ type: typeOf(item), item, ...more }, gameData);
};

describe('a spoil in one line', () => {
  it('says what it gives, in words a new player reads', () => {
    expect(line('Steel Sword')).toBe('Might 8 · Hit 85');
    expect(line('Mightroot')).toBe('+2 Strength for good');
    expect(line('Skill Ring')).toBe('+3 Skill while worn');
    expect(line('Poultice', { quantity: 2 })).toBe('Restore 10 HP, 2 uses each');
    expect(line('Gale Cut Scroll')).toBe('Sword art: +10 Hit, No counterattack');
    expect(line('Might Whetstone')).toBe('+1 Might to a weapon');
  });

  it('tells plain gold, gold with XP and the skip apart', () => {
    const lines = [
      rewardRowLine({ type: 'gold', goldAmount: 500, xpAmount: 0 }, gameData),
      rewardRowLine({ type: 'gold', goldAmount: 500, xpAmount: 40 }, gameData),
      rewardRowLine({ type: 'skip' }, gameData),
    ];
    expect(lines).toEqual([
      'Added to your gold',
      'The whole army shares the XP',
      'Instead of an item',
    ]);
  });

  it("a pick made for one unit says its own plain line, under the skill's or art's name", () => {
    const picks = gameData.prologue.chapters.flatMap((chapter) =>
      (chapter.loot || []).map((entry) => ({
        item: named(entry.item),
        for: entry.for,
        note: entry.note,
      })),
    );
    expect(picks.map((pick) => pickName(pick, gameData))).toEqual([
      'Steel Sword',
      'Rapier',
      'Jian',
      'Guard',
      'Onslaught',
      'Grim Stroke',
    ]);
    for (const pick of picks) expect(rewardRowLine(pick, gameData)).toBe(pick.note);
    expect(rewardsForUnit(picks)).toBe('Edric');
    // A card for anyone among them, and it is a choice for the army again.
    expect(rewardsForUnit([...picks, { type: 'gold', goldAmount: 1 }])).toBe('');
    expect(rewardsForUnit([])).toBe('');
  });

  it('leaves no lootable item without a line', () => {
    const silent = all
      .filter((item) => typeOf(item) !== 'weapon' || item.price > 0 || item.tier === 'Legend')
      .filter((item) => {
        const said = rewardRowLine({ type: typeOf(item), item }, gameData);
        return !said || /undefined|NaN|\[object/.test(said);
      })
      .map((item) => item.name);
    expect(silent).toEqual([]);
  });
});

describe('the chosen spoil in full', () => {
  beforeEach(() => installMenuDom(vi));
  afterEach(() => vi.unstubAllGlobals());

  const unit = (name, type, held) => {
    const weapon = named(held);
    return {
      name,
      faction: 'player',
      className: 'Myrmidon',
      level: 5,
      stats: { HP: 20, STR: 8, MAG: 8, SKL: 8, SPD: 8, DEF: 5, RES: 5, LCK: 5, MOV: 5 },
      currentHP: 20,
      proficiencies: [{ type, rank: 'Mast' }],
      skills: [],
      inventory: [weapon],
      weapon,
      consumables: [],
    };
  };
  const chosen = (name, roster, more = {}) => {
    const item = named(name);
    return chosenReward(
      { type: typeOf(item), item, ...more },
      { name, scene: {}, gameData, run: { roster }, folds: { folds: new Set() } },
    );
  };
  const folds = (panel) =>
    panel.querySelectorAll('.rw-compare').map((card) => card.querySelector('strong').textContent);

  it('compares a weapon for each unit that can wield it, the biggest gain first', () => {
    const panel = chosen('Steel Sword', [
      unit('Holds silver', 'Sword', 'Silver Sword'),
      unit('Holds iron', 'Sword', 'Iron Sword'),
      unit('Archer', 'Bow', 'Iron Bow'),
    ]);
    expect(folds(panel)).toEqual(['Holds iron', 'Holds silver']);
    // The comparisons are the recipients: no sentence says them again, not even a worse one.
    expect(
      chosen('Steel Sword', [unit('A', 'Sword', 'Silver Sword')]).querySelector('.rw-whom'),
    ).toBe(null);
  });

  it('a pick made for one unit is compared for that unit alone', () => {
    const roster = [unit('Edric', 'Sword', 'Iron Sword'), unit('Gaspar', 'Sword', 'Iron Sword')];
    const panel = chosen('Steel Sword', roster, { for: 'Edric' });
    expect(panel.textContent).toContain('Edric');
    expect(panel.textContent).not.toContain('Gaspar');
  });

  it('says so when nobody can wield it', () => {
    const panel = chosen('Steel Sword', [unit('Archer', 'Bow', 'Iron Bow')]);
    expect(folds(panel)).toEqual([]);
    expect(panel.querySelector('.rw-whom').className).toContain('is-bad');
  });

  it("a legendary's ability is a sentence, and a scroll shows the art it teaches", () => {
    expect(chosen('Twinsworn', []).querySelector('.rw-rule').textContent).toMatch(/twice/);
    const scroll = chosen('Gale Cut Scroll', []);
    expect(scroll.querySelector('.wa-card').textContent).toContain('Costs 6 HP');
    expect(scroll.querySelector('.rd-tiles')).toBe(null);
  });
});
