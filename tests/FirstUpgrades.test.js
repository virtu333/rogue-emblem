// The good first buys Home Base points a new save at. They can go wrong by naming an upgrade that
// was renamed or locked, by costing more than a first run can earn, or by nagging after a purchase.
import { describe, expect, it, vi } from 'vitest';
import upgrades from '../data/metaUpgrades.json';
import { FIRST_UPGRADE_IDS, firstUpgradePicks } from '../src/engine/FirstUpgrades.js';
import { MetaProgressionManager } from '../src/engine/MetaProgressionManager.js';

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
