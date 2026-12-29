// The December 2026 weapon balance pass (docs/specs/weapon-balance-2026-12.md): five weapons
// changed one number each, and copies already in a save take it on load.
//
// Ways it can fail, each caught below:
//   - an old copy keeps its old number, or loses its forge or wear steps;
//   - a second load changes it again;
//   - a new copy whose own steps bring it to the old number is taken for an old one;
//   - a copy in the convoy, a reward, a battle checkpoint or the Barracks is missed;
//   - a relic that strikes twice is again as strong per blow as its Silver weapon.
import { describe, expect, it } from 'vitest';
import { loadGameData } from './testData.js';
import { RunManager } from '../src/engine/RunManager.js';
import { applyForge, deforgeWeapon } from '../src/engine/ForgeSystem.js';
import { applyWear, repairWeapon } from '../src/engine/WeaponWear.js';
import { migrateSavedLegendaryRelics } from '../src/engine/LegendaryRelicMigration.js';
import { migrateSavedItemRules } from '../src/engine/SavedItemRules.js';

const data = loadGameData();
const catalog = (name) => structuredClone(data.weapons.find((w) => w.name === name));

/** Weapon, the stat that changed, the old number, the new one. */
const CHANGES = [
  ['Twinsworn', 'might', 11, 8],
  ['Wakelight', 'might', 5, 7],
  ["Pilgrim's Lamp", 'might', 5, 7],
  ['Conflagration', 'weight', 6, 5],
  ['Crownlight', 'weight', 5, 4],
];
const oldCopy = ([name, stat, old]) => ({ ...catalog(name), [stat]: old });

describe.each(CHANGES)('%s (%s %i to %i)', (name, stat, old, now) => {
  const row = [name, stat, old, now];
  const forgeStep = stat === 'weight' ? -1 : 1;

  it('has the new number in the catalog', () => {
    expect(catalog(name)[stat]).toBe(now);
  });

  it('an old copy takes it once, and nothing else on it changes', () => {
    const item = oldCopy(row);
    expect(migrateSavedLegendaryRelics({ item })).toBe(1);
    expect(item).toEqual(catalog(name));
    expect(migrateSavedLegendaryRelics({ item })).toBe(0);
    expect(item[stat]).toBe(now);
  });

  it('an old forged copy keeps its forges, and taking them off leaves the new number', () => {
    const item = oldCopy(row);
    expect(applyForge(item, stat).success).toBe(true);
    expect(applyForge(item, 'hit').success).toBe(true);
    expect(applyForge(item, stat).success).toBe(true);
    migrateSavedLegendaryRelics({ item });
    expect(item[stat]).toBe(now + 2 * forgeStep);
    expect(item.name).toBe(`${name} +3`);
    expect(migrateSavedLegendaryRelics({ item })).toBe(0);
    for (let i = 0; i < 3; i++) deforgeWeapon(item);
    expect(item[stat]).toBe(now);
  });

  it('an old worn copy keeps its wear, and mending it leaves the new number', () => {
    const item = oldCopy(row);
    expect(applyWear(item, stat).success).toBe(true);
    migrateSavedLegendaryRelics({ item });
    expect(item[stat]).toBe(now - forgeStep);
    expect(migrateSavedLegendaryRelics({ item })).toBe(0);
    repairWeapon(item);
    expect(item[stat]).toBe(now);
  });

  it('an old imbued copy is found under its adjective', () => {
    const item = { ...oldCopy(row), name: `Vampiric ${name}`, _imbueId: 'vampiric' };
    migrateSavedLegendaryRelics({ item });
    expect(item[stat]).toBe(now);
  });

  it('a new copy is never changed, even when its own steps bring it to the old number', () => {
    const item = catalog(name);
    expect(migrateSavedLegendaryRelics({ item })).toBe(0);
    // Forges lead to a raised Might, wear to a raised Weight or a lowered Might.
    const step = Math.sign(old - now) === forgeStep ? applyForge : applyWear;
    for (let i = 0; i < Math.abs(old - now); i++) expect(step(item, stat).success).toBe(true);
    expect(item[stat]).toBe(old);
    expect(migrateSavedLegendaryRelics({ item })).toBe(0);
    expect(item[stat]).toBe(old);
  });
});

it('an old Crownlight forged to no weight at all stays at 0', () => {
  const item = { ...catalog('Crownlight'), weight: 5 };
  for (let i = 0; i < 5; i++) expect(applyForge(item, 'weight').success).toBe(true);
  expect(item.weight).toBe(0);
  for (let load = 0; load < 2; load++) {
    migrateSavedLegendaryRelics({ item });
    expect(item.weight).toBe(0);
  }
});

it('a loaded run has the new numbers in the convoy, a reward and a battle checkpoint', () => {
  const rm = new RunManager(data);
  rm.startRun();
  const saved = JSON.parse(JSON.stringify(rm.toJSON()));
  const copies = () => CHANGES.map((row) => ({ ...oldCopy(row), uid: `itm_${row[1]}_${row[2]}` }));
  const [bag, reward] = [copies(), copies()];
  saved.convoy = { weapons: copies(), consumables: [] };
  saved.pendingBattleReward = {
    version: 1,
    choices: reward.map((item) => ({ type: 'weapon', item })),
  };
  saved.battleInProgress = { checkpoint: { playerUnits: [{ inventory: bag }] } };
  const run = RunManager.fromJSON(saved, data);
  const want = CHANGES.map(([, , , now]) => now);
  const numbers = (items) => items.map((item, i) => item[CHANGES[i][1]]);
  expect(numbers(run.convoy.weapons)).toEqual(want);
  expect(numbers(reward)).toEqual(want);
  expect(numbers(bag)).toEqual(want);
});

it('a kept item alone (a Barracks copy riding again) is converted the same', () => {
  const kept = { ...catalog('Twinsworn'), might: 11 };
  applyForge(kept, 'might');
  migrateSavedItemRules([kept], data);
  expect(kept.might).toBe(9);
});

it('every relic that strikes twice is at least 2 Might below the Silver weapon of its type', () => {
  const twice = data.weapons.filter(
    (w) => w.tier === 'Legend' && /^Attacks twice/.test(w.special || ''),
  );
  expect(twice.map((w) => w.name).sort()).toEqual(['Oathaxe', 'Oathbow', 'Oathlance', 'Twinsworn']);
  for (const w of twice)
    expect(catalog(`Silver ${w.type}`).might - w.might, w.name).toBeGreaterThanOrEqual(2);
});
