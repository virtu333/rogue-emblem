// What a battle's reward draw takes from Home Base upgrades and from a late win.
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { generateLootChoices } = vi.hoisted(() => ({ generateLootChoices: vi.fn() }));
vi.mock('../src/engine/LootSystem.js', async (importActual) => ({
  ...(await importActual()),
  generateLootChoices,
}));

import { prepareBattleRewards } from '../src/engine/PendingBattleRewards.js';
import { applyRewardTarget } from '../src/engine/LootRewardCommands.js';
import { RunManager } from '../src/engine/RunManager.js';
import { loadGameData } from './testData.js';

const gameData = loadGameData();
const QUALITY_ARG = 5;
const OPTIONS_ARG = 13;

function prepare(ctx = {}) {
  const run = new RunManager(gameData);
  run.startRun({ runSeed: 4242 });
  const goldBefore = run.gold;
  const record = prepareBattleRewards(run, gameData, ctx);
  return { run, record, goldBefore, args: generateLootChoices.mock.calls[0] };
}

beforeEach(() => {
  generateLootChoices.mockReset();
  generateLootChoices.mockReturnValue([]);
});

describe('the reward draw and Home Base upgrades', () => {
  it('hands the weapon quality bonus and the category weights to the draw', () => {
    const lootCategoryWeightBonuses = { weapon: 2, healing: -1 };
    const { args } = prepare({
      metaEffects: { lootWeaponQualityBonus: 10, lootCategoryWeightBonuses },
    });
    expect(args[QUALITY_ARG]).toBe(10);
    expect(args[OPTIONS_ARG].lootCategoryWeightBonuses).toEqual(lootCategoryWeightBonuses);
  });

  it('reads a run saved under the old bonus name, and none as 0', () => {
    expect(prepare({ metaEffects: { lootWeaponWeightBonus: 12 } }).args[QUALITY_ARG]).toBe(12);
    generateLootChoices.mockClear();
    expect(prepare({ metaEffects: {} }).args[QUALITY_ARG]).toBe(0);
  });
});

describe('gold in the reward draw', () => {
  const goldCard = () => [{ type: 'gold', goldAmount: 500 }];

  it('a gold card is worth what the draw said, once', () => {
    generateLootChoices.mockReturnValue(goldCard());
    const { run, record, goldBefore } = prepare();
    expect(record.choices[0].goldAmount).toBe(500);
    expect(run.gold).toBe(goldBefore); // offered, not paid
  });

  it('a late win shrinks the gold card by its pressure', () => {
    generateLootChoices.mockReturnValue(goldCard());
    const { record } = prepare({ victoryPressureState: { goldMultiplier: 0.6 } });
    expect(record.choices[0].goldAmount).toBe(300);
  });
});

describe('a stat booster taken as a reward', () => {
  it('raises the chosen unit at once and never enters a bag', () => {
    const { run } = prepare();
    const [unit] = run.roster;
    const before = { STR: unit.stats.STR, bag: unit.consumables.length };
    const mightroot = {
      name: 'Mightroot',
      type: 'Consumable',
      effect: 'statBoost',
      stat: 'STR',
      value: 2,
    };
    expect(applyRewardTarget(run, mightroot, unit).ok).toBe(true);
    expect(unit.stats.STR).toBe(before.STR + 2);
    expect(unit.consumables).toHaveLength(before.bag);
  });
});
