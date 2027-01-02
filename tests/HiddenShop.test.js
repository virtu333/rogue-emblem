// A battle map's hidden shop (engine/HiddenShop.js, docs/specs/hidden-shop.md). Ways it can go
// wrong, one test each:
//   - marking or placing one moves a road, a map or a foe, or reads Math.random;
//   - it shares a stop with a chest, or the opening battle has one;
//   - it offers a weapon nobody can wield, or a one-per-run weapon the run has had;
//   - its price lets a player buy and sell at a gain, or ignores the rung and the blessings;
//   - a refused purchase still takes the gold, or a second one is allowed.
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  HIDDEN_SHOP_ACTS,
  buyFromHiddenShop,
  canVisitHiddenShop,
  createHiddenShopState,
  hiddenShopBuyBlock,
  hiddenShopOffers,
  sanitizeHiddenShopState,
  validateHiddenShops,
} from '../src/engine/HiddenShop.js';
import { generateSeededBattle } from '../src/engine/BattleScout.js';
import { chestItemDestination } from '../src/engine/ChestSystem.js';
import { migrateSavedItemNames } from '../src/engine/ItemNameMigration.js';
import { getSellPrice } from '../src/engine/LootSystem.js';
import { validateBattleConfig } from '../src/engine/MapGenerator.js';
import { ownedLegendaryNames } from '../src/engine/LegendaryOwnership.js';
import { RunManager } from '../src/engine/RunManager.js';
import { canEquip } from '../src/engine/UnitManager.js';
import { loadGameData } from './testData.js';

const data = loadGameData();
afterEach(() => vi.restoreAllMocks());
const runOn = (seed, difficultyId = 'normal') => {
  const run = new RunManager(data);
  run.startRun({ runSeed: seed, difficultyId, applyBlessingsAtStart: false });
  return run;
};
const params = (act, battleSeed, extra = {}) => ({
  act,
  objective: 'rout',
  deployCount: 5,
  difficultyId: 'normal',
  row: 3,
  levelRange: act === 'act1' ? [2, 4] : [6, 9],
  battleSeed,
  ...extra,
});
const battleOf = (p) => generateSeededBattle(p, data, p.battleSeed);
const catalog = [...data.weapons, ...data.accessories, ...data.consumables];
const named = (name) => catalog.find((i) => i.name === name);

describe('which stops hold one', () => {
  const nodes = Array.from({ length: 60 }, (_, i) => runOn(500 + i * 41)).flatMap((run) => {
    const first = run.nodeMap.nodes;
    run.advanceAct();
    return [...first, ...run.nodeMap.nodes];
  });
  const shops = nodes.filter((n) => n.battleParams?.hasHiddenShop);

  it('a share of the ordinary battles, never beside a chest nor on the opening one', () => {
    expect(shops.length).toBeGreaterThan(30);
    for (const { type, row, battleParams: p } of shops) {
      expect([type, row > 0]).toEqual(['battle', true]);
      expect(p.hasChest || p.hasVillage || p.hasCaravan || p.setPiece || p.isRecruitBattle).toBeFalsy(); // prettier-ignore
    }
    const chests = nodes.filter((n) => n.battleParams?.hasChest);
    expect(shops.length).toBeLessThan(chests.length);
  });
});

describe('the stall on its map', () => {
  const CASES = ['act1', 'act2', 'act3', 'act4'].flatMap((act) =>
    Array.from({ length: 8 }, (_, i) => params(act, 700 + i * 23, { hasHiddenShop: true })),
  );

  it('adds a stall and changes nothing else', () => {
    for (const p of CASES) {
      const { hiddenShop, ...rest } = battleOf(p);
      expect(hiddenShop, `${p.act} ${p.battleSeed}`).toBeTruthy();
      expect(rest).toEqual(battleOf({ ...p, hasHiddenShop: false }));
      expect(battleOf(p).hiddenShop).toEqual(hiddenShop);
      expect(validateBattleConfig({ ...rest, hiddenShop }, data)).toEqual([]);
      const { playerSpawns } = rest;
      for (const s of playerSpawns)
        expect(Math.abs(s.col - hiddenShop.col) + Math.abs(s.row - hiddenShop.row)).toBeGreaterThan(2); // prettier-ignore
    }
  });
});

describe('the data', () => {
  it('has three shelves an act, all known and priced', () => {
    expect(validateHiddenShops(data)).toEqual([]);
    const lootTables = structuredClone(data.lootTables);
    lootTables.act1.hiddenShop[0] = { items: ['No Such Thing'] };
    delete lootTables.act3.hiddenShop[1].price;
    lootTables.act2.hiddenShop.pop();
    const issues = validateHiddenShops({ ...data, lootTables }).join('\n');
    expect(issues).toContain('unknown item "No Such Thing"');
    expect(issues).toContain('act3.hiddenShop "Ragnarok" has no price');
    expect(issues).toContain('act2.hiddenShop must have three shelves');
  });

  it('every ware can be stored by anyone, and none sells for what it cost', () => {
    const run = runOn(3);
    for (const act of HIDDEN_SHOP_ACTS) {
      for (const shelf of data.lootTables[act].hiddenShop) {
        const names = shelf.items || data.lootTables[shelf.of || act][shelf.from];
        for (const name of names) {
          const stall = { col: 1, row: 1, act, uid: 'itm_s', shelves: [{ wares: [name], price: shelf.price }] }; // prettier-ignore
          const state = { ...createHiddenShopState(stall, run, data), wares: [name] };
          const [offer] = hiddenShopOffers(state, stall, { run, catalogs: data });
          expect(offer.price, `${act} ${name}`).toBeGreaterThan(getSellPrice(offer.item));
          expect(chestItemDestination(run.roster[0], offer.item, run), name).toBeTruthy();
        }
      }
    }
  });
});

const stallOf = (wares, extra = {}) => ({
  col: 2,
  row: 2,
  act: 'act1',
  uid: 'itm_stall_x',
  shelves: wares.map((w) => ({ wares: [w].flat() })),
  ...extra,
});

describe('what it shows this army', () => {
  it('the first weapon someone can wield, and no one-per-run weapon the run has had', () => {
    const run = runOn(9);
    const usable = (name) => run.roster.some((u) => canEquip(u, named(name)));
    const epics = data.lootTables.act1.epicWeapons;
    const no = epics.find((n) => !usable(n));
    const yes = epics.filter(usable);
    expect([Boolean(no), yes.length > 1]).toEqual([true, true]);
    const wares = () => createHiddenShopState(stallOf([[no, ...yes]]), run, data).wares;
    expect(wares()).toEqual([yes[0]]);
    run.addToConvoy(structuredClone(named(yes[0])));
    expect(wares()).toEqual([yes[1]]);
  });

  it('an accessory or a scroll the army does not hold, or the first when it holds them all', () => {
    const run = runOn(9);
    const shelf = [['Guard Scroll', 'Umbra Scroll']];
    const wares = () => createHiddenShopState(stallOf(shelf), run, data).wares;
    run.scrolls.push(structuredClone(named('Guard Scroll')));
    expect(wares()).toEqual(['Umbra Scroll']);
    run.scrolls.push(structuredClone(named('Umbra Scroll')));
    expect(wares()).toEqual(['Guard Scroll']);
  });

  it('a name that changed in the catalog is renamed on the map and in the battle', () => {
    const old = { itemNamesRevision: 0, battleConfigsByNodeId: { a: { hiddenShop: stallOf(['Vulnerary']) } } }; // prettier-ignore
    migrateSavedItemNames(old, data);
    expect(old.battleConfigsByNodeId.a.hiddenShop.shelves[0].wares).toEqual(['Poultice']);
  });
});

describe('the price', () => {
  const priceOf = (run, act = 'act1') => {
    const stall = stallOf(['Guard Scroll'], { act });
    const state = createHiddenShopState(stall, run, data);
    return hiddenShopOffers(state, stall, { run, catalogs: data })[0];
  };
  it('is three quarters of the act’s shop price, on every rung', () => {
    // Guard Scroll: 2,500 in the catalog. Act II's shops ask 15% more, Nightfall 15% more again.
    expect(priceOf(runOn(1))).toMatchObject({ full: 2500, price: 1875 });
    expect(priceOf(runOn(1), 'act2')).toMatchObject({ full: 2875, price: 2156 });
    const run = runOn(1);
    vi.spyOn(run, 'getDifficultyModifier').mockReturnValue(1.15);
    expect(priceOf(run).full).toBe(2875);
    vi.spyOn(run, 'getShopPriceDiscount').mockReturnValue(0.2);
    expect(priceOf(run)).toMatchObject({ full: 2300, price: 1725 });
  });
});

describe('buying', () => {
  const setup = (gold = 5000) => {
    const run = runOn(5);
    run.gold = gold;
    const unit = Object.assign(run.roster[0], { col: 2, row: 2, faction: 'player' });
    const stall = stallOf(['Power Ring', 'Parrying Blade', 'Guard Scroll']);
    const state = createHiddenShopState(stall, run, data);
    return { run, unit, state, offers: hiddenShopOffers(state, stall, { run, catalogs: data }) };
  };

  it('takes the gold, hands the item over and closes the stall', () => {
    const random = vi.spyOn(Math, 'random');
    const { run, unit, state, offers } = setup();
    random.mockClear();
    const facts = buyFromHiddenShop(state, unit, offers[2], run);
    expect(random).not.toHaveBeenCalled();
    expect(facts).toMatchObject({ destination: 'scrolls', price: 1875 });
    expect(run.gold).toBe(3125);
    expect(run.scrolls.map((s) => [s.name, s.uid])).toEqual([['Guard Scroll', 'itm_stall_x_2']]);
    expect(state.status).toBe('sold');
    expect(canVisitHiddenShop(state, unit)).toBe(false);
    expect(buyFromHiddenShop(state, unit, offers[0], run)).toBeNull();
    expect(run.gold).toBe(3125);
  });

  it('is refused, with nothing changed, off the stall, short of gold, or with no room', () => {
    const { run, unit, state, offers } = setup(1874);
    expect(hiddenShopBuyBlock(state, unit, offers[2], run)).toBe('gold');
    expect(buyFromHiddenShop(state, unit, offers[2], run)).toBeNull();
    expect([run.gold, run.scrolls.length, state.status]).toEqual([1874, 0, 'open']);

    run.gold = 9000;
    unit.col = 3;
    expect(hiddenShopBuyBlock(state, unit, offers[2], run)).toBe('closed');
    unit.col = 2;
    expect(hiddenShopBuyBlock(state, { ...unit, faction: 'enemy' }, offers[2], run)).toBe('closed');

    const filler = named('Iron Sword');
    unit.inventory = Array.from({ length: 5 }, () => structuredClone(filler));
    while (run.addToConvoy(structuredClone(filler)));
    expect(hiddenShopBuyBlock(state, unit, offers[1], run)).toBe('full');
    expect(buyFromHiddenShop(state, unit, offers[1], run)).toBeNull();
    expect(run.gold).toBe(9000);
  });

  it('a one-per-run weapon stays out of the run’s later loot', () => {
    const { run, unit, state, offers } = setup();
    buyFromHiddenShop(state, unit, offers[1], run);
    // Held: counted. The ledger takes it at the victory, so a rewind can give it back.
    expect(ownedLegendaryNames(run)).toContain('Parrying Blade');
    expect(run.legendaryGrants).toEqual([]);
  });
});

it('a garbled saved stall reads as none', () => {
  const good = { col: 1, row: 2, status: 'open', wares: ['Guard Scroll', null] };
  expect(sanitizeHiddenShopState(good)).toEqual(good);
  for (const bad of [null, {}, { ...good, status: 'x' }, { ...good, wares: 'no' }, { ...good, col: 'a' }]) // prettier-ignore
    expect(sanitizeHiddenShopState(bad)).toBeNull();
});
