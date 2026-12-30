// The accessory pass of December 2026 (docs/specs/accessory-balance-2026-12.md).
// The ways it can fail, each caught below:
//   - a saved copy keeps its old numbers (worn, pool, shop, reward), or a ride's kept one does;
//   - the wearer's stats move with the item, so taking it off leaves them wrong;
//   - the copy loses its own state (uid, bound skill, price), or a second load changes it again;
//   - an accessory that did not change is touched;
//   - the Anchor Stone's Defense never reaches a fight, or its text leaves it out.
import { describe, expect, it } from 'vitest';
import { loadGameData } from './testData.js';
import { RunManager } from '../src/engine/RunManager.js';
import { migrateSavedAccessoryNumbers } from '../src/engine/AccessoryCatalogMigration.js';
import { migrateSavedItemRules } from '../src/engine/SavedItemRules.js';
import { getSkillCombatMods } from '../src/engine/SkillSystem.js';
import { equipAccessory, unequipAccessory } from '../src/engine/UnitManager.js';
import { formatAccessoryCombatEffect } from '../src/utils/accessoryText.js';

const gameData = loadGameData();
const fresh = (name) => structuredClone(gameData.accessories.find((a) => a.name === name));

// What each held before the pass, and after it.
const CHANGED = {
  'Anchor Stone': [
    { atkBonus: 2, anchored: true },
    { atkBonus: 2, defBonus: 2, anchored: true },
  ],
  "Bounty Hunter's Mark": [{ goldPerKill: 300 }, { goldPerKill: 100 }],
  'Phalanx Band': [
    { defBonus: 2, resBonus: 2, hitBonus: 10, condition: 'adjacent_ally' },
    { defBonus: 3, resBonus: 3, hitBonus: 10, condition: 'adjacent_ally' },
  ],
};
const old = (name, extra = {}) => ({
  ...fresh(name),
  combatEffects: structuredClone(CHANGED[name][0]),
  uid: `itm_${name}`,
  ...extra,
});
const reload = (rm) => RunManager.fromJSON(JSON.parse(JSON.stringify(rm.toJSON())), gameData);

describe('the catalog', () => {
  it.each(Object.entries(CHANGED))('%s has the new bonuses', (name, [, now]) => {
    expect(fresh(name).combatEffects).toEqual(now);
  });

  it("prices Sisters' Mantle and Fatethread Pendant with the Shield Ring", () => {
    expect(fresh("Sisters' Mantle").price).toBe(1500);
    expect(fresh('Fatethread Pendant').price).toBe(1500);
  });
});

describe('copies in a saved run', () => {
  it.each(Object.entries(CHANGED))('%s takes them wherever it is kept', (name, [, now]) => {
    const rm = new RunManager(gameData);
    rm.startRun();
    equipAccessory(rm.roster[0], old(name, { uid: 'itm_worn', _boundSkill: 'pass', price: 3000 }));
    rm.accessories = [old(name, { uid: 'itm_pool' }), fresh('Vanguard Crest')];
    rm.shopStateByNodeId = { n1: { items: [{ item: old(name), price: 2000 }] } };
    const loaded = reload(rm);

    const worn = loaded.roster[0].accessory;
    expect(worn.combatEffects).toEqual(now);
    expect(worn).toMatchObject({ uid: 'itm_worn', _boundSkill: 'pass', price: 3000 });
    expect(loaded.accessories[0].combatEffects).toEqual(now);
    expect(loaded.accessories[1].combatEffects).toEqual(fresh('Vanguard Crest').combatEffects);
    expect(loaded.shopStateByNodeId.n1.items[0].item.combatEffects).toEqual(now);

    const again = JSON.parse(JSON.stringify(loaded.toJSON()));
    expect(migrateSavedAccessoryNumbers(again)).toBe(0);
  });

  it("leaves an Anchor Stone wearer's stats as they were, on and off", () => {
    const rm = new RunManager(gameData);
    rm.startRun();
    const bare = structuredClone(rm.roster[0].stats);
    equipAccessory(rm.roster[0], old('Anchor Stone'));
    const wearing = structuredClone(rm.roster[0].stats);
    const [unit] = reload(rm).roster;
    expect(unit.stats).toEqual(wearing);
    unequipAccessory(unit);
    expect(unit.stats).toEqual(bare);
  });

  it('an item kept for a ride is converted alone', () => {
    const kept = old('Phalanx Band');
    migrateSavedItemRules([kept], gameData);
    expect(kept.combatEffects).toEqual(CHANGED['Phalanx Band'][1]);
  });
});

describe('Anchor Stone', () => {
  it('gives +2 Atk and +2 Def in a fight, and says so', () => {
    const at = (col, faction) => ({
      name: faction,
      faction,
      col,
      row: 1,
      currentHP: 20,
      stats: { HP: 20, STR: 5, MAG: 0, SKL: 5, SPD: 5, LCK: 5, DEF: 5, RES: 5, MOV: 5 },
      skills: [],
      accessory: null,
    });
    const foe = at(2, 'enemy');
    const mods = (accessory) => {
      const wearer = { ...at(1, 'player'), accessory };
      return getSkillCombatMods(wearer, foe, [wearer], [foe], gameData.skills, null, false);
    };
    const [none, anchored] = [mods(null), mods(fresh('Anchor Stone'))];
    expect(anchored.atkBonus - none.atkBonus).toBe(2);
    expect(anchored.defBonus - none.defBonus).toBe(2);
    expect(formatAccessoryCombatEffect(fresh('Anchor Stone'))).toContain('+2 Def');
  });
});
