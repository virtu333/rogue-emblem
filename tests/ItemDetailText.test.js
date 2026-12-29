// An item's detail as the shop's pane and the battle rewards' sheet draw it: a weapon's
// numbers in tiles, its rule said once in words, its art on a card, its story in the lore
// line. The ways it can fail: a rule only a mouse could read (a tag's title), a rule or a
// number said twice, an art scroll that doesn't show its art, a staff with blank numbers.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { loadGameData } from './testData.js';
import { installMenuDom } from './helpers/menuDom.js';
import { appendItemDetail, itemDetailText } from '../src/ui/itemDetailView.js';
import { weaponRuleText } from '../src/ui/referenceDetailModel.js';

const data = loadGameData();
const weapon = (name) => structuredClone(data.weapons.find((w) => w.name === name));

beforeEach(() => installMenuDom(vi));
afterEach(() => vi.unstubAllGlobals());

const draw = (item) => {
  const copy = document.createElement('div');
  appendItemDetail(copy, item, { gameData: data });
  return copy;
};
const tiles = (copy) =>
  Object.fromEntries(
    copy
      .querySelectorAll('.rd-tile')
      .map((tile) => [tile.children[0].textContent, tile.children[1].textContent]),
  );
const rule = (copy) =>
  copy
    .querySelector('.shop-mechanics')
    .children.filter((n) => n.tagName === 'P')
    .map((p) => p.textContent);

describe('a weapon', () => {
  it('shows its numbers in tiles and its art on a card', () => {
    const copy = draw(weapon('Starfall'));
    expect(tiles(copy)).toEqual({
      Might: '12',
      Hit: '90',
      Crit: '10',
      Weight: '7',
      Range: '2-3',
      Uses: '12',
    });
    const card = copy.querySelector('.item-art-details').querySelector('.wa-card');
    expect(card.querySelector('.wa-cost').textContent).toContain('Costs 7 HP');
    // "Range 2-3" stands on a tag and a tile: no "Extended range" sentence besides.
    expect(rule(copy)).toEqual([]);
  });

  it("an Epic's rule is written out: its tags only name it", () => {
    const axe = weapon('Frightened Acclaim');
    expect(rule(draw(axe))).toEqual([axe.special]);
  });

  it('"Alone" on a tag gets its exact condition in words; a tag that says it all does not', () => {
    const bow = weapon("Hermit's Bow");
    const copy = draw(bow);
    expect(copy.querySelectorAll('.re-item-tag').map((t) => t.textContent)).toContain(
      'Alone: +4 STR, +4 SPD',
    );
    expect(rule(copy)).toEqual(['+4 STR, +4 SPD if no adjacent allies']);
    expect(rule(draw(weapon('Javelin')))).toEqual([]);
  });

  it('every weapon with a rule says it, on a tag or in words', () => {
    for (const item of data.weapons.filter((w) => w.special && w.type !== 'Scroll')) {
      const tags = draw(item).querySelectorAll('.re-item-tag');
      expect(tags.length > 0 || weaponRuleText(item) !== '', item.name).toBe(true);
    }
  });
});

describe('a scroll and a staff', () => {
  it('an art scroll says what to do with it and shows the art, name and need included', () => {
    const copy = draw(weapon('Lunge Scroll'));
    expect(rule(copy)[0]).toMatch(/^Weapon art scroll: binds Lunge to one Sword weapon/);
    expect(rule(copy)[0]).not.toContain('Cost');
    const card = copy.querySelector('.wa-card');
    expect(card.querySelector('h4').textContent).toBe('Lunge');
    expect(card.textContent).toContain('Sword · Proficient');
  });

  it('a staff says what it does and its reach, with no combat numbers', () => {
    const copy = draw(weapon('Solace'));
    expect(tiles(copy)).toEqual({});
    expect(rule(copy)).toEqual(['Heals MAG + 10 HP\nRange 1']);
  });
});

describe('itemDetailText', () => {
  it('a consumable says what it does and its uses; a stone its forge', () => {
    const vulnerary = structuredClone(data.consumables.find((c) => c.name === 'Poultice'));
    const text = itemDetailText({ item: vulnerary }, data);
    expect(text).toMatch(/\(\d+\/\d+ uses?\)$|\(\d+ uses?\)$/);
    expect(
      itemDetailText(
        { item: { name: 'Might Whetstone', type: 'Whetstone', forgeStat: 'might' } },
        data,
      ),
    ).toBe('Forge: +1 Mt');
  });
});
