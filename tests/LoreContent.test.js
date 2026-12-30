// Lore content contract — every item/class/boss ships with a flavor blurb that
// fits its UI surfaces. Budgets are derived from real layout constraints:
//  - items: one ellipsized Compendium row line (530px ≈ 88 chars incl. quotes)
//    and ≤3 wrapped lines in the narrowest tooltip (UnitDetailOverlay, 192px)
//  - classes: two wrapped Foes-tab lines at 84 chars
//  - bosses: three wrapped Foes-tab lines at 84 chars
import { describe, it, expect } from 'vitest';
import { loadGameData } from './testData.js';

const gameData = loadGameData();

const ITEM_BUDGET = 85;
const SKILL_BUDGET = 110;
const CLASS_BUDGET = 160;
const BOSS_BUDGET = 240;

function expectValidLore(entry, budget, label) {
  expect(typeof entry.lore, `${label}: lore must be a string`).toBe('string');
  expect(entry.lore.trim().length, `${label}: lore must be non-empty`).toBeGreaterThan(0);
  expect(entry.lore.length, `${label}: lore exceeds ${budget} chars`).toBeLessThanOrEqual(budget);
  expect(entry.lore.includes('\n'), `${label}: lore must be single-line`).toBe(false);
}

describe('lore content contract', () => {
  it('every weapon (incl. scrolls) has lore within the item budget', () => {
    expect(gameData.weapons.length).toBeGreaterThan(0);
    for (const weapon of gameData.weapons) {
      expectValidLore(weapon, ITEM_BUDGET, `weapon "${weapon.name}"`);
    }
  });

  it('every consumable has lore within the item budget', () => {
    expect(gameData.consumables.length).toBeGreaterThan(0);
    for (const item of gameData.consumables) {
      expectValidLore(item, ITEM_BUDGET, `consumable "${item.name}"`);
    }
  });

  it('every accessory has lore within the item budget', () => {
    expect(gameData.accessories.length).toBeGreaterThan(0);
    for (const item of gameData.accessories) {
      expectValidLore(item, ITEM_BUDGET, `accessory "${item.name}"`);
    }
  });

  it('every deed has lore within the item budget, in voices from the world', () => {
    const deeds = gameData.deeds.deeds;
    expect(deeds.length).toBeGreaterThan(0);
    for (const deed of deeds) {
      expectValidLore(deed, ITEM_BUDGET, `deed "${deed.id}"`);
      // The UI wraps lore in quotes: speech uses single quotes.
      expect(deed.lore.includes('"'), `deed "${deed.id}": double quote`).toBe(false);
      // A deed's lore is not its title restated.
      expect(deed.lore.toLowerCase()).not.toContain(deed.epithet.text.toLowerCase());
    }
    // Style guide v2: ≤25% open on "A/An", ≤15% semicolon/em-dash antithesis.
    const bareA = deeds.filter((d) => /^(A|An) /.test(d.lore)).length;
    expect(bareA / deeds.length).toBeLessThanOrEqual(0.25);
    const antithesis = deeds.filter((d) => /[;—]/.test(d.lore)).length;
    expect(antithesis / deeds.length).toBeLessThanOrEqual(0.15);
  });

  it('every whetstone has lore within the item budget', () => {
    expect(gameData.whetstones.length).toBeGreaterThan(0);
    for (const item of gameData.whetstones) {
      expectValidLore(item, ITEM_BUDGET, `whetstone "${item.name}"`);
    }
  });

  it('every blessing has lore distinct from its mechanical description', () => {
    const blessings = gameData.blessings.blessings;
    expect(blessings.length).toBeGreaterThan(0);
    for (const blessing of blessings) {
      expectValidLore(blessing, ITEM_BUDGET, `blessing "${blessing.name}"`);
      expect(
        blessing.lore,
        `blessing "${blessing.name}": lore must not repeat description`,
      ).not.toBe(blessing.description);
    }
  });

  it('a skill with lore keeps it to one line that is neither its rules nor its name', () => {
    // Optional: a plain skill has none on purpose (docs/lore-style-guide.md).
    const told = gameData.skills.filter((skill) => 'lore' in skill);
    expect(told.length).toBeGreaterThan(0);
    for (const skill of told) {
      const label = `skill "${skill.name}"`;
      expectValidLore(skill, SKILL_BUDGET, label);
      expect(skill.lore.includes('"'), `${label}: double quote`).toBe(false);
      expect(skill.lore, `${label}: lore must not repeat description`).not.toBe(skill.description);
      expect(skill.lore.toLowerCase(), label).not.toContain(skill.name.toLowerCase());
    }
    expect(new Set(told.map((skill) => skill.lore)).size).toBe(told.length);
  });

  it("a lord's own skill says whose it is, since its page does not", () => {
    for (const lord of gameData.lords) {
      const name = lord.personalSkill.split(':')[0];
      const skill = gameData.skills.find((entry) => entry.name === name);
      expect(skill?.lore, `${lord.name}: ${name}`).toContain(lord.name);
    }
  });

  it('every class has lore distinct from its mechanical description', () => {
    expect(gameData.classes.length).toBeGreaterThan(0);
    for (const klass of gameData.classes) {
      expectValidLore(klass, CLASS_BUDGET, `class "${klass.name}"`);
      expect(klass.lore, `class "${klass.name}": lore must not repeat description`).not.toBe(
        klass.description,
      );
    }
  });

  it('all 11 bosses (incl. both finalBoss variants) have lore', () => {
    const bosses = Object.values(gameData.enemies.bosses).flat();
    expect(bosses.length).toBe(11);
    for (const boss of bosses) {
      expectValidLore(boss, BOSS_BUDGET, `boss "${boss.name}"`);
    }
    const finalBosses = gameData.enemies.bosses.finalBoss;
    expect(finalBosses.some((b) => b.difficultyFilter?.includes('normal'))).toBe(true);
    expect(finalBosses.some((b) => b.difficultyFilter?.includes('lunatic'))).toBe(true);
  });
});

// Traits are stat-line text (clarity over variety — see the style guide), read
// on recruit cards, the roster sheet and the unit-details tooltip: one line,
// item budget, a short distinct name, and one consistent stat vocabulary.
describe('trait text contract', () => {
  it('every trait has a one-line description within the item budget', () => {
    expect(gameData.traits.length).toBeGreaterThan(0);
    for (const trait of gameData.traits) {
      const label = `trait "${trait.id}"`;
      expect(typeof trait.description, label).toBe('string');
      expect(trait.description.trim().length, label).toBeGreaterThan(0);
      expect(trait.description.length, `${label} exceeds ${ITEM_BUDGET}`).toBeLessThanOrEqual(
        ITEM_BUDGET,
      );
      expect(trait.description.includes('\n'), label).toBe(false);
      expect(trait.description.endsWith('.'), `${label} ends on a full stop`).toBe(true);
    }
  });

  it('trait names are short and unique', () => {
    const names = gameData.traits.map((t) => t.name);
    expect(new Set(names).size).toBe(names.length);
    for (const name of names) expect(name.length, name).toBeLessThanOrEqual(18);
  });

  it('descriptions use the combat vocabulary (Atk/Def/Res/Spd…), never shouted stat caps', () => {
    for (const trait of gameData.traits)
      expect(trait.description, trait.id).not.toMatch(/\b(ATK|DEF|RES|SPD|STR|MAG|SKL|LCK)\b/);
  });
});
