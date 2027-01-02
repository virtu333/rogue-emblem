// Act I's loot holds skill and art scrolls from the run's second battle on (data/lootTables.json
// `scrollsFromBattle`), only mild skills, and no Act I shop sells a skill scroll (`lootOnly`).
import { afterEach, describe, expect, it, vi } from 'vitest';
import { RunManager } from '../src/engine/RunManager.js';
import { prepareBattleRewards, rerollBattleReward } from '../src/engine/PendingBattleRewards.js';
import { generateShopInventory } from '../src/engine/LootSystem.js';
import { itemSources } from '../src/ui/compendiumHintModel.js';
import { createSeededRng } from '../src/engine/SeededRng.js';
import { loadGameData } from './testData.js';

const data = loadGameData();
const act1 = data.lootTables.act1;
const isScroll = (choice) => choice?.item?.type === 'Scroll';

afterEach(() => vi.restoreAllMocks());

function seeded(seed) {
  vi.restoreAllMocks();
  vi.spyOn(Math, 'random').mockImplementation(createSeededRng(seed));
}

/** The reward of the run's `battle`-th win, as the victory flow prepares it (win counted first). */
function rewardAfter(battle, seed, { metaEffects = {}, gameData = data } = {}) {
  seeded(seed);
  const run = new RunManager(gameData, metaEffects);
  run.startRun({ runSeed: seed, applyBlessingsAtStart: false });
  run.completedBattles = battle;
  const record = prepareBattleRewards(run, gameData, { goldEarned: 100, metaEffects });
  return { run, record };
}

describe('when Act I scrolls appear', () => {
  it('never in the first battle’s reward, often in the second’s', () => {
    let first = 0;
    let second = 0;
    for (let seed = 1; seed <= 200; seed++) {
      if (rewardAfter(1, seed).record.choices.some(isScroll)) first++;
      if (rewardAfter(2, seed).record.choices.some(isScroll)) second++;
    }
    expect(first).toBe(0);
    // 12 of 100 in the weights, three cards: about a third of rewards (allow wide sampling room).
    expect(second).toBeGreaterThan(35);
    expect(second).toBeLessThan(100);
  });

  it('a first reward drawn again by Branching Threads still holds none', () => {
    const metaEffects = { rewardRerolls: 3 };
    for (let seed = 1; seed <= 60; seed++) {
      const { run } = rewardAfter(1, seed, { metaEffects });
      expect(rerollBattleReward(run, data).ok, `seed ${seed}`).toBe(true);
      expect(run.pendingBattleReward.choices.some(isScroll), `seed ${seed}`).toBe(false);
    }
  });

  it('Studied Training still pays from the first battle: the player bought those', () => {
    const metaEffects = { lootCategoryWeightBonuses: { skillScroll: 40, weaponArtScroll: 40 } };
    let seen = 0;
    for (let seed = 1; seed <= 20; seed++)
      if (rewardAfter(1, seed, { metaEffects }).record.choices.some(isScroll)) seen++;
    expect(seen).toBeGreaterThan(0);
  });

  it('later acts never wait: their tables set no such battle', () => {
    for (const act of ['act2', 'act3', 'act4'])
      expect(data.lootTables[act].scrollsFromBattle, act).toBeUndefined();
  });
});

describe('which skills Act I can teach', () => {
  const skillOf = (name) => data.weapons.find((w) => w.name === name)?.skillId;

  it('none that changed the act’s odds by much when measured, and no healing on a kill', () => {
    const taught = act1.skillScroll.map(skillOf);
    expect(taught.length).toBeGreaterThan(4);
    for (const id of taught) expect(id).toBeTruthy();
    const strong = ['lifetaker', 'death_blow', 'drain', 'renewal', 'vigilance', 'colossus', 'duelist_stance']; // prettier-ignore
    for (const id of strong) {
      expect(
        data.skills.some((s) => s.id === id),
        id,
      ).toBe(true);
      expect(taught).not.toContain(id);
    }
    const healsOnKill = data.skills.filter((s) => s.effects?.healPercentMaxHp > 0).map((s) => s.id);
    expect(healsOnKill).toContain('lifetaker');
    for (const id of healsOnKill) expect(taught).not.toContain(id);
  });

  it('each is in Act II’s pool too, so the Compendium’s "from act to act" has no gap', () => {
    for (const name of act1.skillScroll) expect(data.lootTables.act2.skillScroll).toContain(name);
    for (const name of act1.accessories) {
      const acts = itemSources(
        data.accessories.find((a) => a.name === name),
        data,
      ).acts;
      const order = ['act1', 'act2', 'act3', 'act4'].map((act) => acts.includes(act));
      // Once an accessory leaves the pools it does not come back.
      expect(order.join(), name).not.toMatch(/false,(?:false,)*true/);
    }
  });
});

describe('Act I shops', () => {
  const stock = (gameData, seed) => {
    seeded(seed);
    return generateShopInventory(
      'act1',
      gameData.lootTables,
      gameData.weapons,
      gameData.consumables,
      gameData.accessories,
      null,
      null,
      { itemCountRange: { min: 12, max: 12 } },
    );
  };
  const skillScrolls = (items) =>
    items.filter((entry) => entry.item?.type === 'Scroll' && entry.item.skillId);

  it('sell no skill scroll, while the same table without `lootOnly` would', () => {
    const open = structuredClone(data.lootTables);
    delete open.act1.lootOnly;
    let kept = 0;
    let opened = 0;
    for (let seed = 1; seed <= 60; seed++) {
      kept += skillScrolls(stock(data, seed)).length;
      opened += skillScrolls(stock({ ...data, lootTables: open }, seed)).length;
    }
    expect(kept).toBe(0);
    expect(opened).toBeGreaterThan(0);
  });

  it('so the Compendium names a skill only Act I holds as spoils, never as sold', () => {
    const guard = data.weapons.find((w) => w.name === 'Guard Scroll');
    const only = { ...data, lootTables: { act1: data.lootTables.act1 } };
    expect(itemSources(guard, only)).toEqual({ acts: ['act1'], sold: false });
    expect(itemSources(guard, data).sold).toBe(true); // Act II's shops do sell it
  });
});
