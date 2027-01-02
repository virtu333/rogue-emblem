// A battle map's treasure chest (engine/ChestSystem.js, engine/ChestStops.js,
// docs/specs/chests.md). Ways it can go wrong, one test each:
//   - marking or placing a chest moves a road, a map or a seed that had none, or reads
//     Math.random;
//   - a stop that promised a village, a recruit or a set piece gets one, or the opening battle;
//   - the chest stands on the road, seals ground off, or sits where a unit or an exit is;
//   - a unit without Steal, or a foe with it, can stand on the closed chest;
//   - Break works through a wall of range, without a usable weapon, or twice;
//   - the item is made, lost or doubled when the bag and convoy are full, or a second copy of a
//     one-per-run weapon appears, or a weapon skips the forge of Smith's Exile.
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  CHEST_ACTS,
  breakChest,
  canBreakChest,
  canStandOnChest,
  chestEntryNames,
  chestItem,
  chestItemDestination,
  chestPoolFor,
  chestTakeBlock,
  createChestState,
  sanitizeChestState,
  settleChestTake,
  validateChestPools,
} from '../src/engine/ChestSystem.js';
import { assignChests } from '../src/engine/ChestStops.js';
import { generateSeededBattle } from '../src/engine/BattleScout.js';
import { validateBattleConfig } from '../src/engine/MapGenerator.js';
import { twistPriceOf } from '../src/engine/EarnedBlessings.js';
import { movementOptionsFor } from '../src/engine/PassMovement.js';
import { redrawRoute } from '../src/engine/RouteRedraw.js';
import { RunManager } from '../src/engine/RunManager.js';
import { getClassInnateSkills } from '../src/engine/UnitManager.js';
import { HeadlessGrid } from './harness/HeadlessGrid.js';
import { loadGameData } from './testData.js';

const data = loadGameData();
const PLAIN = 0;
const CHEST = data.terrain.findIndex((t) => t.name === 'Chest');
afterEach(() => vi.restoreAllMocks());

function runOn(seed, difficultyId = 'normal') {
  const run = new RunManager(data);
  run.startRun({ runSeed: seed, difficultyId, applyBlessingsAtStart: false });
  return run;
}
const withoutChests = (nodeMap) => {
  const copy = structuredClone(nodeMap);
  for (const { battleParams } of copy.nodes) {
    delete battleParams?.hasChest;
    delete battleParams?.hasHiddenShop; // marked beside them (tests/HiddenShop.test.js)
  }
  return copy;
};
const chestNodes = (nodeMap) => nodeMap.nodes.filter((n) => n.battleParams?.hasChest);
const RUNS = Array.from({ length: 60 }, (_, i) => {
  const run = runOn(500 + i * 41);
  const maps = [run.nodeMap];
  run.advanceAct();
  return { run, maps: [...maps, run.nodeMap] };
});
const MAPS = RUNS.flatMap(({ maps }) => maps);

describe('which stops hold a chest', () => {
  it('about three in ten of the battles with nothing else of their own on the map', () => {
    const plain = MAPS.flatMap((m) => m.nodes).filter(
      (n) =>
        n.type === 'battle' &&
        n.row > 0 &&
        !n.battleParams.hasVillage &&
        !n.battleParams.hasCaravan &&
        !n.battleParams.setPiece &&
        !n.battleParams.isAmbush,
    );
    const share = plain.filter((n) => n.battleParams.hasChest).length / plain.length;
    expect(plain.length).toBeGreaterThan(400);
    expect(share).toBeGreaterThan(0.22);
    expect(share).toBeLessThan(0.36);
  });

  it('never the opening battle, a village, a merchant, a recruit, a boss or a set piece', () => {
    const marked = MAPS.flatMap(chestNodes);
    expect(marked.length).toBeGreaterThan(50);
    for (const { type, row, battleParams: p } of marked) {
      expect([type, row > 0]).toEqual(['battle', true]);
      expect(p.hasVillage || p.hasCaravan || p.setPiece || p.isRecruitBattle).toBeFalsy();
    }
  });

  it('marks and nothing else: the road, its seeds and the dice stay as they were', () => {
    const run = runOn(77);
    const before = withoutChests(run.nodeMap);
    const copy = structuredClone(before);
    const random = vi.spyOn(Math, 'random');
    const marked = assignChests(run, copy);
    expect(random).not.toHaveBeenCalled();
    expect(withoutChests(copy)).toEqual(before);
    expect(marked).toEqual(chestNodes(run.nodeMap).map((n) => n.id));
  });

  it('a redrawn road has chests of its own, and the stops behind the party keep theirs', () => {
    let fresh = 0;
    for (const seed of [11, 23, 37, 52]) {
      const run = runOn(seed);
      const behind = run.nodeMap.nodes.filter((n) => n.row === 0).map((n) => structuredClone(n));
      const result = redrawRoute(run);
      if (!result) continue;
      fresh += chestNodes(run.nodeMap).length;
      for (const node of behind)
        expect(run.nodeMap.nodes.find((n) => n.id === node.id)).toMatchObject({ row: 0 });
    }
    expect(fresh).toBeGreaterThan(0);
  });

  it('the prologue has none', () => {
    const run = { isPrologue: true, prologue: {} };
    const map = { nodes: [{ id: 'a', type: 'battle', row: 3, battleParams: { act: 'act1', battleSeed: 1 } }] }; // prettier-ignore
    const marks = Array.from({ length: 40 }, (_, seed) => {
      map.nodes[0].battleParams = { act: 'prologue', battleSeed: seed };
      return assignChests(run, map).length;
    });
    expect(marks.every((n) => n === 0)).toBe(true);
  });
});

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
const walk = (config, moveType, blocked = null) => {
  const seen = new Set();
  const queue = [config.playerSpawns[0]];
  while (queue.length) {
    const { col, row } = queue.pop();
    const key = `${col},${row}`;
    const cost = data.terrain[config.mapLayout[row]?.[col]]?.moveCost[moveType];
    if (seen.has(key) || cost === undefined || cost === '--') continue;
    if (blocked?.col === col && blocked?.row === row) continue;
    seen.add(key);
    queue.push({ col: col + 1, row }, { col: col - 1, row }, { col, row: row + 1 }, { col, row: row - 1 }); // prettier-ignore
  }
  return seen;
};

describe('the chest on its map', () => {
  const CASES = ['act1', 'act2', 'act3'].flatMap((act) =>
    Array.from({ length: 12 }, (_, i) => params(act, 900 + i * 17, { hasChest: true })),
  );

  it('changes only its own tile and the soldiers set to guard it', () => {
    for (const p of CASES) {
      const plain = battleOf({ ...p, hasChest: false });
      const held = battleOf(p);
      const { chest } = held;
      expect(chest, `${p.act} ${p.battleSeed}`).toBeTruthy();
      expect(held.mapLayout[chest.row][chest.col]).toBe(CHEST);
      const restored = structuredClone(held.mapLayout);
      restored[chest.row][chest.col] = chest.under;
      expect(restored).toEqual(plain.mapLayout);
      expect(held.playerSpawns).toEqual(plain.playerSpawns);
      // The same army, a few of them standing elsewhere on guard.
      const kit = ({ className, level, name }) => [className, level, name];
      expect(held.enemySpawns.map(kit)).toEqual(plain.enemySpawns.map(kit));
      const moved = held.enemySpawns.filter(
        (s, i) => s.col !== plain.enemySpawns[i].col || s.row !== plain.enemySpawns[i].row,
      );
      expect(moved.length).toBeLessThanOrEqual(2);
      for (const guard of moved) {
        expect(guard.aiMode).toBe('guard');
        expect(Math.abs(guard.col - chest.col) + Math.abs(guard.row - chest.row)).toBeLessThan(3);
      }
      expect(validateBattleConfig(held, data)).toEqual([]);
    }
  });

  it('is in reach, away from the army, and never seals ground off', () => {
    for (const p of CASES) {
      const { chest, ...config } = battleOf(p);
      const open = structuredClone(config);
      open.mapLayout[chest.row][chest.col] = chest.under;
      for (const moveType of ['Infantry', 'Armored', 'Cavalry']) {
        const before = walk(open, moveType);
        if (moveType === 'Infantry') expect(before.has(`${chest.col},${chest.row}`)).toBe(true);
        if (!before.delete(`${chest.col},${chest.row}`)) continue;
        expect(walk(open, moveType, chest)).toEqual(before);
      }
      const nearest = Math.min(
        ...config.playerSpawns.map((s) => Math.abs(s.col - chest.col) + Math.abs(s.row - chest.row)), // prettier-ignore
      );
      expect(nearest).toBeGreaterThanOrEqual(2);
      const tiles = [...config.playerSpawns, ...config.enemySpawns, config.thronePos].filter(Boolean); // prettier-ignore
      expect(tiles.some((t) => t.col === chest.col && t.row === chest.row)).toBe(false);
    }
  });

  it('holds something from the act’s chest list, the same each time the map is made', () => {
    for (const p of CASES) {
      const { chest } = battleOf(p);
      const names = chestPoolFor(data.lootTables, p.act).flatMap((entry) =>
        chestEntryNames(data.lootTables, p.act, entry),
      );
      for (const reward of chest.rewards) expect(names).toContain(reward);
      expect(battleOf(p).chest).toEqual(chest);
    }
  });
});

describe('what the pools may hold', () => {
  it('every act has one, and every name is in the catalogs', () => {
    for (const act of CHEST_ACTS) expect(chestPoolFor(data.lootTables, act).length).toBeGreaterThan(0); // prettier-ignore
    expect(validateChestPools(data)).toEqual([]);
  });
  it('a chest gives up everything its pool may hold, to anyone in the army', () => {
    const run = new RunManager(data);
    run.startRun();
    const catalog = [...data.weapons, ...data.consumables, ...data.accessories];
    for (const act of CHEST_ACTS) {
      for (const entry of chestPoolFor(data.lootTables, act)) {
        for (const name of chestEntryNames(data.lootTables, act, entry)) {
          const item = catalog.find((i) => i.name === name);
          for (const taker of run.roster)
            expect(chestItemDestination(taker, item, run), `${act}: ${name}`).toBeTruthy();
        }
      }
    }
  });
  it('the check names an unknown item, an empty list and a missing pool', () => {
    const lootTables = structuredClone(data.lootTables);
    lootTables.act1.chestPool = [{ weight: 1, item: 'No Such Thing' }];
    lootTables.act2.chestPool = [{ weight: 1, from: 'nothing' }];
    delete lootTables.act3.chestPool;
    const issues = validateChestPools({ ...data, lootTables }).join('\n');
    expect(issues).toContain('unknown item "No Such Thing"');
    expect(issues).toContain('act2.chestPool entry names nothing');
    expect(issues).toContain('act3.chestPool must list at least one entry');
  });
  it('Act I’s has no skill scroll: one sells for more than the run starts with', () => {
    const names = chestPoolFor(data.lootTables, 'act1').flatMap((entry) =>
      chestEntryNames(data.lootTables, 'act1', entry),
    );
    expect(names.filter((n) => data.lootTables.act2.skillScroll.includes(n))).toEqual([]);
  });
});

const sword = () => ({
  ...structuredClone(data.weapons.find((w) => w.name === 'Iron Sword')),
  uid: 'itm_sword',
});
const bow = () => ({
  ...structuredClone(data.weapons.find((w) => w.name === 'Iron Bow')),
  uid: 'itm_bow',
});
const unit = (extra = {}) => {
  const weapon = extra.weapon === undefined ? sword() : extra.weapon;
  return {
    name: 'Nyx',
    faction: 'player',
    className: 'Thief',
    tier: 'base',
    col: 1,
    row: 2,
    currentHP: 18,
    stats: { HP: 18, STR: 5, MAG: 0, SKL: 7, SPD: 9, LCK: 7, DEF: 2, RES: 2, MOV: 5 },
    moveType: 'Infantry',
    skills: [],
    proficiencies: [{ type: 'Sword', rank: 'Prof' }, { type: 'Bow', rank: 'Prof' }], // prettier-ignore
    consumables: [],
    inventory: weapon ? [weapon] : [],
    ...extra,
    weapon,
  };
};
const thief = (extra) => unit({ skills: ['steal'], ...extra });

describe('who may stand on a closed chest', () => {
  const layout = [
    [PLAIN, PLAIN, PLAIN],
    [PLAIN, CHEST, PLAIN],
    [PLAIN, PLAIN, PLAIN],
  ];
  const reach = (mover) =>
    new HeadlessGrid(3, 3, data.terrain, layout).getMovementRange(
      1,
      2,
      5,
      mover.moveType,
      new Map(),
      mover.faction,
      0,
      movementOptionsFor(mover),
    );

  it('a player unit with Steal walks onto it; nobody else does, nor a foe with Steal', () => {
    expect(reach(thief()).get('1,1')).toMatchObject({ cost: 1 });
    expect(reach(unit()).has('1,1')).toBe(false);
    expect(reach(unit({ moveType: 'Flying' })).has('1,1')).toBe(false);
    expect(reach(thief({ faction: 'enemy' })).has('1,1')).toBe(false);
    // Everyone still walks round it.
    expect(reach(unit()).get('1,0')).toMatchObject({ cost: 4 });
  });

  it('is the Thief, the Assassin and the Trickster, by the skill their classes bring', () => {
    // Learned with the Thief's class and kept by its two promotions (tests/Steal.test.js).
    expect(getClassInnateSkills('Thief', data.skills)).toContain('steal');
    const lines = data.classes.find((c) => c.name === 'Thief').promotesTo;
    expect([lines].flat().sort()).toEqual(['Assassin', 'Trickster']);
    for (const skills of [['steal'], ['canto', 'steal']])
      expect(canStandOnChest(unit({ skills }))).toBe(true);
    expect(canStandOnChest(unit({ skills: ['canto'] }))).toBe(false);
  });
});

describe('Break', () => {
  const state = () => createChestState({ col: 1, row: 1 });

  it('needs a usable weapon that reaches the chest', () => {
    expect(canBreakChest(state(), unit())).toBe(true);
    expect(canBreakChest(state(), unit({ weapon: null }))).toBe(false);
    expect(canBreakChest(state(), unit({ row: 3 }))).toBe(false); // a sword, two tiles away
    expect(canBreakChest(state(), unit({ row: 3, weapon: bow() }))).toBe(true);
    expect(canBreakChest(state(), unit({ weapon: bow() }))).toBe(false); // a bow, beside it
    expect(canBreakChest(state(), unit({ faction: 'enemy' }))).toBe(false);
    expect(canBreakChest(state(), unit(), { isOccupied: () => true })).toBe(false);
  });

  it('opens it once', () => {
    const chest = state();
    expect(breakChest(chest)).toBe(true);
    expect(chest.status).toBe('open');
    expect(breakChest(chest)).toBe(false);
    expect(canBreakChest(chest, unit())).toBe(false);
  });
});

describe('taking the item', () => {
  const chest = (rewards) => ({ col: 1, row: 1, under: 0, rewards, uid: 'itm_chest_7' });
  const on = (make, extra) => make({ col: 1, row: 1, ...extra });
  const run = (extra = {}) => {
    const held = [];
    return {
      held,
      accessories: [],
      canAddToConvoy: () => extra.convoy !== false,
      addToConvoy: (item) => extra.convoy !== false && Boolean(held.push(item)),
      ...extra,
    };
  };
  const open = () => ({ col: 1, row: 1, status: 'open' });
  const closed = () => ({ col: 1, row: 1, status: 'closed' });
  const weaponName = 'Steel Sword';
  const tonic = data.lootTables.act2.statBooster[0];

  it('a closed chest gives its item to Steal alone; a broken one to any unit on it', () => {
    const item = chestItem(chest([weaponName]), data);
    expect(chestTakeBlock(closed(), on(unit), item, run())).toBe('closed');
    expect(chestTakeBlock(closed(), on(thief), item, run())).toBeNull();
    expect(chestTakeBlock(open(), on(unit), item, run())).toBeNull();
    expect(chestTakeBlock(open(), unit(), item, run())).toBe('none'); // one tile away
    expect(chestTakeBlock(open(), on(unit, { faction: 'enemy' }), item, run())).toBe('none');
    expect(chestTakeBlock({ ...open(), status: 'taken' }, on(unit), item, run())).toBe('none');
  });

  it('a weapon they can use and a consumable go to the bag, an accessory to the army', () => {
    const cases = [
      [weaponName, (u) => u.inventory],
      [tonic, (u) => u.consumables],
      [data.accessories[0].name, (_u, r) => r.accessories],
    ];
    for (const [name, place] of cases) {
      const r = run();
      const taker = on(unit);
      const state = open();
      expect(settleChestTake(state, taker, chestItem(chest([name]), data), r), name).toBeTruthy();
      expect(state.status).toBe('taken');
      expect(place(taker, r).map((i) => [i.name, i.uid])).toContainEqual([name, 'itm_chest_7']);
      expect(settleChestTake(state, taker, chestItem(chest([name]), data), r)).toBeNull();
    }
  });

  it('a weapon they can’t use goes to the convoy, and to the bag only when that is full', () => {
    const axe = () => chestItem(chest(['Steel Axe']), data);
    const r = run();
    expect(settleChestTake(open(), on(unit), axe(), r)).toMatchObject({ destination: 'convoy' });
    expect(r.held).toHaveLength(1);
    const taker = on(unit);
    expect(settleChestTake(open(), taker, axe(), run({ convoy: false }))).toMatchObject({ destination: 'bag' }); // prettier-ignore
    expect(taker.inventory.map((i) => i.name)).toEqual(['Iron Sword', 'Steel Axe']);
  });

  it('with no room anywhere nothing changes, and the item stays on its tile', () => {
    const full = Array.from({ length: 5 }, sword);
    const taker = on(unit, { inventory: full });
    const state = open();
    const item = chestItem(chest([weaponName]), data);
    expect(chestTakeBlock(state, taker, item, run({ convoy: false }))).toBe('full');
    expect(settleChestTake(state, taker, item, run({ convoy: false }))).toBeNull();
    expect(state.status).toBe('open');
    expect(taker.inventory).toHaveLength(5);
  });

  it('a one-per-run weapon the run already has is replaced by the second choice', () => {
    const real = runOn(3);
    const legend = data.weapons.find((w) => w.tier === 'Legend');
    const pair = chest([legend.name, tonic]);
    expect(chestItem(pair, { ...data, run: real }).name).toBe(legend.name);
    real.convoy.weapons.push(structuredClone(legend));
    expect(chestItem(pair, { ...data, run: real }).name).toBe(tonic);
  });

  // Smith's Exile: every weapon the army finds is forged once (Might +1).
  it('a weapon is forged on the way, for a run under Smith’s Exile', () => {
    const real = runOn(3);
    const exile = data.blessings.blessings.find((b) => b.id === 'smiths_exile');
    real.addBlessingMidRun(exile.id, { earned: true, price: twistPriceOf(exile), source: 'act_boss' }); // prettier-ignore
    const plain = data.weapons.find((w) => w.name === weaponName);
    const item = chestItem(chest([weaponName]), { ...data, run: real });
    expect([item.might, item.uid]).toEqual([plain.might + 1, 'itm_chest_7']);
  });

  it('making the item draws nothing from the battle’s dice', () => {
    const random = vi.spyOn(Math, 'random');
    for (const name of [weaponName, tonic, ...data.accessories.map((a) => a.name)])
      expect(chestItem(chest([name]), data)?.name).toBe(name);
    expect(random).not.toHaveBeenCalled();
  });
});

describe('a saved chest', () => {
  it('reads back its own states and refuses anything else', () => {
    for (const status of ['closed', 'open', 'taken'])
      expect(sanitizeChestState({ col: 2, row: 3, status, more: 1 })).toEqual({ col: 2, row: 3, status }); // prettier-ignore
    for (const raw of [null, {}, { col: 1, row: 1 }, { col: 1, row: 'x', status: 'open' }, { col: 1, row: 1, status: 'lost' }]) // prettier-ignore
      expect(sanitizeChestState(raw)).toBeNull();
  });
});
