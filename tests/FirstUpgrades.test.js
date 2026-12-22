// The good first buys Home Base points a new save at, and the lost run's top-up that pays for one.
// The marks can go wrong by naming an upgrade that was renamed or locked, by costing more than a
// first run can earn, or by nagging after a purchase; the top-up by paying twice, paying a save
// that needs nothing, or leaving the save short of what it was meant to buy.
import { describe, expect, it, vi } from 'vitest';
import upgrades from '../data/metaUpgrades.json';
import {
  FIRST_UPGRADE_IDS,
  firstLossTopUpNote,
  firstUpgradePicks,
} from '../src/engine/FirstUpgrades.js';
import { MetaProgressionManager } from '../src/engine/MetaProgressionManager.js';
import { RunManager } from '../src/engine/RunManager.js';
import { loadGameData } from './testData.js';

const store = new Map();
vi.stubGlobal('localStorage', {
  getItem: (key) => store.get(key) ?? null,
  setItem: (key, value) => store.set(key, String(value)),
  removeItem: (key) => store.delete(key),
});
const fresh = () => new MetaProgressionManager(upgrades, 'first_upgrades_test');

describe('firstUpgradePicks', () => {
  it('a save that owns nothing gets all of them, each open and under 100', () => {
    const meta = fresh();
    expect(firstUpgradePicks(meta)).toEqual([...FIRST_UPGRADE_IDS]);
    for (const id of FIRST_UPGRADE_IDS) {
      expect(meta.meetsPrerequisites(id), id).toBe(true);
      expect(meta.getNextCost(id), id).toBeLessThanOrEqual(75);
    }
    const spends = new Set(FIRST_UPGRADE_IDS.map((id) => meta.getCurrencyForUpgrade(id)));
    expect(spends).toEqual(new Set(['valor', 'supply']));
  });

  it('none once any upgrade is owned, a pick or not', () => {
    const meta = fresh();
    meta.addSupply(100);
    meta.purchaseUpgrade('recruit_lck_growth');
    expect(meta.getUpgradeLevel('recruit_lck_growth')).toBe(1);
    expect(firstUpgradePicks(meta)).toEqual([]);
  });
});

describe('the first lost run buys an upgrade', () => {
  const gameData = loadGameData();
  let runs = 0;
  /** End a run worth `points` battle points, as the game does. */
  const endRun = (meta, result = 'defeat', points = 0) => {
    const rm = new RunManager(gameData);
    rm.startRun({ difficultyId: 'normal', runSeed: 100 + ++runs });
    rm.metaBattlePoints = points;
    if (result === 'defeat') rm.failRun({ defeatedBy: 'Fighter', wasBoss: false });
    if (result === 'abandon') rm.failRun();
    return { rm, summary: rm.settleEndRunRewards(meta, result === 'abandon' ? 'defeat' : result) };
  };
  const onSale = (meta) => upgrades.filter((u) => meta.canAfford(u.id)).map((u) => u.id);

  it('tops the purse up to exactly one upgrade, on disk, and says so', () => {
    store.clear();
    const meta = fresh();
    const { summary } = endRun(meta, 'defeat', 10); // 10 x 0.8 of each currency
    expect(summary).toMatchObject({ valor: 8, supply: 8 });
    // The cheapest upgrade in the game's data is 25 Supply.
    expect([meta.getTotalValor(), meta.getTotalSupply()]).toEqual([8, 25]);
    expect(onSale(meta)).toContain('recruit_hp_growth');
    expect(fresh().getTotalSupply()).toBe(25);
    expect(firstLossTopUpNote(summary)).toBe(
      'First fall: +17 Supply more, enough for one upgrade at Home Base.',
    );
  });

  it('never pays twice: not for the same run, unspent, or after the purchase', () => {
    store.clear();
    const meta = fresh();
    const { rm } = endRun(meta);
    rm.settleEndRunRewards(meta, 'defeat');
    expect(meta.getTotalSupply()).toBe(25);
    expect(firstLossTopUpNote(endRun(meta).summary)).toBe('');
    expect(meta.getTotalSupply()).toBe(25);
    expect(meta.purchaseUpgrade('recruit_hp_growth')).toBeTruthy();
    expect(meta.getUpgradeLevel('recruit_hp_growth')).toBe(1);
    endRun(meta);
    expect(meta.getTotalSupply()).toBe(0);
  });

  it('an abandoned run gets only what it earned, and keeps the top-up for a real loss', () => {
    store.clear();
    const meta = fresh();
    expect(firstLossTopUpNote(endRun(meta, 'abandon', 10).summary)).toBe('');
    expect([meta.getTotalValor(), meta.getTotalSupply()]).toEqual([8, 8]);
    endRun(meta);
    expect(meta.getTotalSupply()).toBe(25);
  });

  it('adds nothing to a run that already pays for one, or to a win', () => {
    store.clear();
    const rich = fresh();
    const { summary } = endRun(rich, 'defeat', 50); // 40 of each: over 25 Supply
    expect([rich.getTotalValor(), rich.getTotalSupply()]).toEqual([40, 40]);
    expect(firstLossTopUpNote(summary)).toBe('');
    store.clear();
    const won = fresh();
    const win = endRun(won, 'victory').summary;
    expect(won.getTotalSupply()).toBe(win.supply);
  });
});
