// A Compendium entry in parts (referenceDetailModel.js, drawn by referenceDetail.js and
// weaponArtCard.js). The ways it can fail: an art's cost, bonus or effect left off its card, a
// need said again on the weapon that already has it, "0 gold" on what no shop sells, a raw id
// or trigger shown, the story drawn like a rule, or a search word with no mark in the entry.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { loadGameData } from './testData.js';
import { installMenuDom } from './helpers/menuDom.js';
import { appendReferenceDetail } from '../src/ui/referenceDetail.js';
import { detailLines, referenceDetail } from '../src/ui/referenceDetailModel.js';
import { mysteryDetail } from '../src/ui/compendiumHintModel.js';
import { weaponArtCard } from '../src/ui/weaponArtCard.js';
import {
  weaponArtBonuses,
  weaponArtEffectRows,
  weaponArtStrikeRules,
} from '../src/ui/weaponArtDisplay.js';

const gameData = loadGameData();
const weapon = (name) => gameData.weapons.find((w) => w.name === name);
const detailOf = (key, item, extra) => referenceDetail(key, item, { gameData, ...extra });

beforeEach(() => installMenuDom(vi));
afterEach(() => vi.unstubAllGlobals());

const draw = (key, item, extra) => {
  const article = document.createElement('article');
  appendReferenceDetail(article, { name: item.name, detail: detailOf(key, item, extra) });
  return article;
};
const texts = (root, selector) => root.querySelectorAll(selector).map((n) => n.textContent);

describe('the weapon art card', () => {
  it('every art keeps its cost, every bonus, every effect and its flavour', () => {
    for (const entry of gameData.weaponArts.arts) {
      const card = weaponArtCard(entry);
      const said = texts(card, 'dd');
      expect(card.querySelector('.wa-cost').textContent, entry.id).toContain(
        `Costs ${entry.hpCost || 0} HP`,
      );
      expect(texts(card, '.wa-bonus'), entry.id).toEqual(
        weaponArtBonuses(entry).map(({ label, value }) => `${value}${label}`),
      );
      for (const { text } of weaponArtEffectRows(entry)) expect(said, entry.id).toContain(text);
      for (const text of weaponArtStrikeRules(entry)) expect(said, entry.id).toContain(text);
      expect(texts(card, '.wa-lore'), entry.id).toEqual(
        entry.description ? [entry.description] : [],
      );
    }
  });

  it("says who can use it only where the weapon doesn't already", () => {
    const lunge = gameData.weaponArts.arts.find((a) => a.name === 'Lunge');
    const need = (options) => texts(weaponArtCard(lunge, options), 'dt');
    expect(need({})).toContain('Needs');
    expect(need({ weapon: weapon('Iron Sword') })).not.toContain('Needs');
    expect(need({ weapon: weapon('Iron Axe') })).toContain('Needs');
    // A Master art on a weapon anyone proficient can hold still says so.
    const master = gameData.weaponArts.arts.find(
      (a) => a.requiredRank === 'Mast' && a.weaponType === 'Sword',
    );
    expect(texts(weaponArtCard(master, { weapon: weapon('Iron Sword') }), 'dt')).toContain('Needs');
  });

  it("a unit's own cost leads, the usual one beside it", () => {
    const lunge = gameData.weaponArts.arts.find((a) => a.name === 'Lunge');
    const cost = (hpCost) => weaponArtCard(lunge, { hpCost }).querySelector('.wa-cost').textContent;
    expect(cost(lunge.hpCost)).not.toContain('usually');
    expect(cost(0)).toContain('Costs 0 HP');
    expect(cost(0)).toContain(`usually ${lunge.hpCost} HP`);
  });
});

describe('an entry', () => {
  it('no weapon or item shows a price of nothing', () => {
    for (const key of ['weapons', 'items'])
      for (const item of [
        ...(key === 'weapons'
          ? gameData.weapons
          : [...gameData.consumables, ...gameData.accessories]),
      ])
        expect(detailOf(key, item).meta.join(' '), item.name).not.toMatch(/(^| )0 ?g/);
  });

  it('Twinsworn: its need once, its numbers in tiles, its story in italics, its art on a card', () => {
    const item = weapon('Twinsworn');
    const entry = draw('weapons', item);
    expect(entry.textContent.match(/Master rank/g)).toHaveLength(1);
    expect(texts(entry, '.rd-tile')).toContain(`Might${item.might}`);
    expect(texts(entry, '.rd-lore')).toEqual([item.lore]);
    expect(entry.querySelectorAll('.wa-card')).toHaveLength(1);
    // The same words are what search reads.
    expect(detailLines(detailOf('weapons', item))).toContain(item.lore);
  });

  it('a skill says when it acts in words, never its trigger id', () => {
    for (const skill of gameData.skills) {
      const { kicker } = detailOf('skills', skill);
      expect(kicker, skill.id).not.toBe('');
      expect(kicker, skill.id).not.toMatch(/-|%/);
    }
  });

  it('a skill\'s story is drawn apart from its rules, and stays off its "???" page', () => {
    for (const skill of gameData.skills) {
      const entry = draw('skills', skill);
      expect(texts(entry, '.rd-lore'), skill.id).toEqual(skill.lore ? [skill.lore] : []);
      expect(entry.textContent, skill.id).toContain(skill.description);
      if (!skill.lore) continue;
      const mystery = JSON.stringify(mysteryDetail('skills', skill, gameData));
      expect(mystery.includes(JSON.stringify(skill.lore).slice(1, -1)), skill.id).toBe(false);
    }
  });

  it('a promoted class shows what promotion adds, not a row of dashes', () => {
    const promoted = gameData.classes.find((c) => c.promotionBonuses && !c.baseStats);
    const entry = draw('classes', promoted);
    expect(entry.textContent).toContain('On promotion');
    const values = texts(entry, 'dd');
    expect(values.length).toBeGreaterThan(0);
    expect(values.every((v) => /^[+-]\d+$/.test(v))).toBe(true);
  });
});
