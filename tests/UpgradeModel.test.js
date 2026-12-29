// What the Upgrades screen says (docs/ui-principles.md): one short line a row, the rule and
// the step in the detail, never the tier in words (the pips show it).
import { describe, expect, it, vi } from 'vitest';

vi.mock('phaser', () => ({ default: { Scene: class Scene {} } }));

import { MetaProgressionManager } from '../src/engine/MetaProgressionManager.js';
import { HomeBaseScene } from '../src/scenes/HomeBaseScene.js';
import {
  isSealed,
  sealedLines,
  upgradeBrief,
  upgradeDetail,
  upgradeNeeds,
} from '../src/ui/upgradeModel.js';
import { loadGameData } from './testData.js';

const { metaUpgrades } = loadGameData();
const byId = (id) => metaUpgrades.find((u) => u.id === id);
const scene = new HomeBaseScene();
const valuesAt = (upgrade, level) => scene._getValueTexts(upgrade, level);
const briefOf = (id, level = 0) => upgradeBrief(byId(id), level, valuesAt(byId(id), level));
const detailOf = (id, level = 0) => upgradeDetail(byId(id), level, valuesAt(byId(id), level));
/** Every state a row can be in: before each tier, and once all are owned. */
const states = metaUpgrades.flatMap((u) =>
  Array.from({ length: u.maxLevel + 1 }, (_, level) => [u, level]),
);

describe('an upgrade row', () => {
  it('says what the next tier gives in one short line, at every tier', () => {
    for (const [upgrade, level] of states) {
      const line = upgradeBrief(upgrade, level, valuesAt(upgrade, level));
      const where = `${upgrade.id} at ${level}`;
      expect(line, where).toMatch(/\S/);
      expect(line, where).not.toMatch(/[{}]|undefined|null|NaN/);
      // One line beside its price on a 390px phone, and never a sentence.
      expect(line.length, `${where}: ${line}`).toBeLessThanOrEqual(38);
      expect(line, where).not.toMatch(/\.$|\btier\b|per level/i);
    }
  });

  it('counts the tier it sells, then the one owned last', () => {
    expect(briefOf('recruit_hp_growth')).toBe('+3% HP growth');
    expect(briefOf('recruit_hp_growth', 3)).toBe('+12% HP growth');
    expect(briefOf('recruit_hp_growth', 5)).toBe('+15% HP growth');
    expect(briefOf('starting_gold')).toBe('+500 starting gold');
    expect(briefOf('lord_spd_flat')).toBe('+1 SPD');
  });
});

describe('an upgrade in detail', () => {
  it('shows the step only where tiers climb', () => {
    expect(detailOf('recruit_spd_growth', 2)).toEqual({
      about: 'Speed growth, every recruit',
      now: '+6%',
      next: '+9%',
    });
    expect(detailOf('recruit_spd_growth', 5)).toMatchObject({ now: '+15%', next: null });
    for (const upgrade of metaUpgrades.filter((u) => u.maxLevel === 1 && !u.repeatable))
      expect(detailOf(upgrade.id), upgrade.id).toMatchObject({ now: null, next: null });
  });

  it('starts from what a run has with nothing bought', () => {
    expect(detailOf('marked_blood')).toMatchObject({ now: '1 in 10', next: '1 in 6' });
    expect(detailOf('legendary_lord_chance')).toMatchObject({
      now: '5% chance',
      next: '10% chance',
    });
  });

  it('gives a rule that holds at every tier, the step beside it carrying the numbers', () => {
    for (const upgrade of metaUpgrades.filter((u) => u.maxLevel > 1))
      expect(detailOf(upgrade.id).about, upgrade.id).not.toMatch(/per (tier|level)|^\+\d/i);
  });
});

describe('what an upgrade waits for', () => {
  const manager = (owned = {}, milestones = []) => {
    const meta = new MetaProgressionManager(metaUpgrades);
    Object.assign(meta.purchasedUpgrades, owned);
    for (const m of milestones) meta.milestones.add(m);
    return meta;
  };

  it('names the upgrade and the tier, until it has it', () => {
    const flat = byId('recruit_spd_flat');
    expect(upgradeNeeds(flat, manager({ recruit_spd_growth: 2 }))).toBe('Needs Quick Feet, tier 3');
    expect(upgradeNeeds(flat, manager({ recruit_spd_growth: 3 }))).toBeNull();
    expect(upgradeNeeds(byId('apothecary_recipe'), manager())).toBe('Needs Field Supplies');
  });

  it('counts the sealed ones by the next thing to do', () => {
    const economy = metaUpgrades.filter((u) => u.category === 'economy');
    const fresh = manager();
    const sealed = economy.filter((u) => isSealed(u, fresh));
    expect(sealed.length).toBeGreaterThan(0);
    expect(sealedLines(economy, fresh)).toContain(`${sealed.length} more after you beat Act I`);
    expect(sealedLines(economy, manager({}, ['beatAct1']))).toEqual([]);
  });

  it('has words for every milestone the data names', () => {
    for (const line of sealedLines(metaUpgrades, manager()))
      expect(line).toMatch(/^\d+ more after you (beat Act I+|win a run)/);
  });

  it('never seals one the player already owns', () => {
    const gated = metaUpgrades.find((u) => u.requires?.milestones?.length);
    expect(isSealed(gated, manager())).toBe(true);
    expect(isSealed(gated, manager({ [gated.id]: 1 }))).toBe(false);
  });
});
