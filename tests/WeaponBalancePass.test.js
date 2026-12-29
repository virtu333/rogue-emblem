// The December 2026 weapon balance pass (docs/specs/weapon-balance-2026-12.md): five weapons
// changed one number each, and copies already in a save take it on load.
//
// Ways it can fail, each caught below:
//   - an old copy keeps its old number, or loses its forge or wear steps;
//   - a second load changes it again;
//   - a new copy whose own steps bring it to the old number is taken for an old one;
//   - a copy in the convoy, a reward, a battle checkpoint or the Barracks is missed;
//   - a Weight forge the lighter weapon has no weight left for comes back as weight while a kept
//     weapon's forges sleep, so an NG+ copy changes on reload (outside review, 2026-12-29);
//   - a relic that strikes twice is again as strong per blow as its Silver weapon.
import { describe, expect, it } from 'vitest';
import { loadGameData } from './testData.js';
import { RunManager } from '../src/engine/RunManager.js';
import {
  applyForge,
  deforgeWeapon,
  forgePullsForward,
  forgeSlots,
  runForgeCount,
} from '../src/engine/ForgeSystem.js';
import { lullForges, wakeForges } from '../src/engine/KeptForges.js';
import { ngPlusRunEnd } from '../src/engine/NgPlusRun.js';
import { defaultNgPlusState, lordRecordId, runStartOf } from '../src/engine/NgPlusState.js';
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

it('an old Crownlight forged to no weight at all stays at 0, and the spent forge frees its slot', () => {
  const item = { ...catalog('Crownlight'), weight: 5 };
  for (const stat of ['might', 'weight', 'weight', 'weight', 'weight', 'weight', 'hit'])
    expect(applyForge(item, stat).success).toBe(true);
  expect(item.weight).toBe(0);
  const { price } = item;
  migrateSavedLegendaryRelics({ item });
  // Exactly the copy a new Crownlight can be forged into: four Weight forges, never five.
  const built = catalog('Crownlight');
  for (const stat of ['might', 'weight', 'weight', 'weight', 'weight', 'hit'])
    expect(applyForge(built, stat).success).toBe(true);
  expect(item).toMatchObject({
    name: 'Crownlight +6',
    weight: 0,
    might: built.might,
    hit: built.hit,
    _forgeBonuses: built._forgeBonuses,
  });
  expect(item._forgeHistory.map((step) => step.stat)).toEqual(
    built._forgeHistory.map((step) => step.stat),
  );
  expect(item.price).toBe(price); // what the forge cost stays in the weapon's worth
  const once = structuredClone(item);
  expect(migrateSavedLegendaryRelics({ item })).toBe(0);
  expect(item).toEqual(once);
});

describe('a kept copy in NG+ is the same before and after a reload, in every act', () => {
  const AWAKE = [2, 4, 6, 8, Infinity]; // difficulty.json ngPlus.keptForgeAwake, then all of them
  const UID = 'itm_kept_relic';
  const orders = (stat) => ({
    'the changed stat first': [...Array(5).fill(stat), 'hit', 'crit', 'hit', 'crit', 'hit'],
    'the changed stat last': ['hit', 'crit', 'hit', 'crit', 'hit', ...Array(5).fill(stat)],
    'the changed stat between': [stat, 'hit', stat, 'crit', stat, 'hit', stat, 'crit', stat],
  });
  const forged = (item, order) => {
    for (const stat of order) expect(applyForge(item, stat, 0, { free: true }).success).toBe(true);
    return { ...item, uid: UID };
  };
  /** The forges a copy keeps: a weapon that weighs `now` takes no more than `now` Weight forges. */
  const keptOrder = (order, stat, now) => {
    let room = stat === 'weight' ? now : Infinity;
    return order.filter((s) => s !== stat || room-- > 0);
  };
  const begin = (item) => {
    const state = defaultNgPlusState();
    state.barracks.push({
      id: lordRecordId('Sera'),
      kind: 'lord',
      name: 'Sera',
      keptSkills: [],
      skillKinds: {},
      keptItems: [item],
      rides: 1,
    });
    const run = new RunManager(data);
    run.startRun({
      runSeed: 7,
      applyBlessingsAtStart: false,
      difficultyId: 'lunatic',
      ngPlus: runStartOf(state),
    });
    return run;
  };
  const reload = (run) => RunManager.fromJSON(JSON.parse(JSON.stringify(run.toJSON())), data);
  const find = (run) =>
    [...run.roster.flatMap((u) => u.inventory || []), ...run.convoy.weapons].find(
      (item) => item.uid === UID,
    );
  const READ = ['name', 'might', 'hit', 'crit', 'weight', 'price', 'special'];
  const FORGES = ['_forgeLevel', '_forgeBonuses', '_forgeHistory', '_dormantForges'];
  const read = (item) =>
    Object.fromEntries([...READ, ...FORGES, '_keptForgeBase'].map((key) => [key, item[key]]));
  const cases = CHANGES.flatMap((row) =>
    Object.entries(orders(row[1])).map(([label, order]) => [row[0], label, row, order]),
  );

  it.each(cases)('%s, %s', (name, label, row, order) => {
    const [, stat, , now] = row;
    const step = stat === 'weight' ? -1 : 1;
    const kept = keptOrder(order, stat, now);
    const expectAct = (item, act) => {
      const awake = kept.slice(0, AWAKE[act]);
      const n = awake.filter((s) => s === stat).length;
      expect(item[stat], `act ${act + 1}`).toBe(now + n * step);
      expect(item.name).toBe(`${name} +${awake.length}`);
      expect(forgeSlots(item).total).toBe(kept.length);
    };
    // Twice round: what the first run hands back to the Barracks rides again.
    let item = forged(oldCopy(row), order);
    for (let ride = 0; ride < 2; ride++) {
      const run = begin(item);
      for (let act = 0; act < AWAKE.length; act++) {
        if (act > 0) run.advanceAct();
        expectAct(find(run), act);
        expect(read(find(reload(run))), `reload in act ${act + 1}`).toEqual(read(find(run)));
      }
      const stored = ngPlusRunEnd(run, { result: 'victory' }).refresh[0].keptItems;
      item = stored.find((copy) => copy.uid === UID);
    }
  });

  it('an old Crownlight with any mix of kept and run forges, saved in any act, settles once', () => {
    // Failure: the spent forge comes off the wrong end, so a run's forge is counted as a kept
    // one (it would sleep, or a kept one would never wake).
    const STATS = ['might', 'hit', 'crit', 'weight', 'weight'];
    const roll = (n) => Math.floor(Math.random() * n);
    const count = (steps) => steps.filter((s) => s.stat === 'weight').length;
    const bare = (steps) => steps.filter((s) => s.stat !== 'weight').map((s) => s.stat);
    let spent = 0;
    for (let trial = 0; trial < 400; trial++) {
      const item = { ...catalog('Crownlight'), weight: 5 };
      for (let i = roll(12); i >= 0; i--) applyForge(item, STATS[roll(5)], 0, { free: true });
      const kept = item._forgeHistory.map((step) => ({ ...step }));
      const act = roll(5);
      lullForges(item, AWAKE[act]);
      const before = item._forgeLevel;
      for (let i = roll(6); i > 0; i--) {
        const stat = STATS[roll(5)];
        if (!forgePullsForward(item, stat)) applyForge(item, stat, 0, { free: true });
      }
      const run = item._forgeHistory.slice(before).map((step) => ({ ...step }));
      const total = count(kept) + count(run);
      if (total > 4) spent += 1;
      migrateSavedLegendaryRelics({ item });
      const settled = structuredClone(item);
      migrateSavedLegendaryRelics({ item });
      expect(item).toEqual(settled);
      expect(item.weight).toBe(4 - count(item._forgeHistory));
      expect(bare(item._forgeHistory.slice(-runForgeCount(item) || Infinity))).toEqual(bare(run));
      wakeForges(item, Infinity);
      expect(item.weight).toBe(4 - Math.min(4, total));
      expect(bare(item._forgeHistory)).toEqual([...bare(kept), ...bare(run)]);
      expect(item._forgeLevel).toBe(kept.length + run.length - Math.max(0, total - 4));
    }
    expect(spent).toBeGreaterThan(20);
  });

  it.each(cases)('%s, %s: a run saved before the change', (name, label, row, order) => {
    const [, stat, , now] = row;
    const step = stat === 'weight' ? -1 : 1;
    for (let act = 0; act < AWAKE.length; act++) {
      const run = begin(forged(catalog('Iron Sword'), []));
      for (let i = 0; i < act; i++) run.advanceAct();
      // As the older build left it: the old number, its forges past the act's limit asleep, and
      // one forge of the run's own on top.
      const item = forged(oldCopy(row), order);
      lullForges(item, AWAKE[act]);
      expect(applyForge(item, 'crit', 0, { free: true }).success).toBe(true);
      const saved = JSON.parse(JSON.stringify(run.toJSON()));
      saved.convoy.weapons = [JSON.parse(JSON.stringify(item))];
      for (const unit of saved.roster)
        unit.inventory = (unit.inventory || []).filter((w) => w.uid !== UID);
      const loaded = RunManager.fromJSON(saved, data);
      for (let at = act; at < AWAKE.length; at++) {
        if (at > act) loaded.advanceAct();
        const kept = keptOrder(order, stat, now).slice(0, AWAKE[at]);
        const n = kept.filter((s) => s === stat).length;
        expect(find(loaded)[stat], `saved in act ${act + 1}, act ${at + 1}`).toBe(now + n * step);
        expect(find(loaded)._forgeHistory.at(-1).stat).toBe('crit');
        expect(read(find(reload(loaded))), `reload in act ${at + 1}`).toEqual(read(find(loaded)));
      }
    }
  });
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
