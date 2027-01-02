// What a village gives (engine/VillageKinds.js, docs/specs/village-kinds.md). Ways it can go
// wrong, one test each:
//   - giving a stop a kind moves its map or its bandits, or reads Math.random;
//   - a gift nobody can use, or one the army holds, when the village had another;
//   - Wait promises one thing and the visit gives another;
//   - the healer raises the dead, or a lingering injury outlives its village;
//   - a resume or a Vision rewind keeps half of a visit.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import './harness/JourneyTestSetup.js';

const { pickers } = vi.hoisted(() => ({ pickers: [] }));
vi.mock('../src/ui/VisionRewindPicker.js', () => ({
  VisionRewindPicker: class {
    constructor(scene, options) {
      this.options = options;
      pickers.push(this);
    }
    destroy() {}
  },
}));

import { terrainAsSeen } from '../src/art/placeLooks.js';
import { generateSeededBattle } from '../src/engine/BattleScout.js';
import { addBurden, settlementLines } from '../src/engine/Burdens.js';
import { migrateSavedItemNames } from '../src/engine/ItemNameMigration.js';
import { validateBattleConfig } from '../src/engine/MapGenerator.js';
import { RunManager } from '../src/engine/RunManager.js';
import { TurnManager } from '../src/engine/TurnManager.js';
import { createVillageState } from '../src/engine/VillageSystem.js';
import {
  VILLAGE_KINDS,
  healerVisited,
  settleVillageVisit,
  validateVillageGifts,
  villageKindFor,
  villageTitle,
  villageVisitMessage,
  villageWaitNote,
} from '../src/engine/VillageKinds.js';
import { BattleSuspendController } from '../src/ui/BattleSuspendController.js';
import { sideObjectiveInputs, secondaryObjectiveStatus } from '../src/ui/battleSidebarDisplay.js';
import { VillageController } from '../src/ui/VillageController.js';
import { VisionRewindController } from '../src/ui/VisionRewindController.js';
import { TERRAIN, VILLAGE_GOLD_BY_ACT } from '../src/utils/constants.js';
import { installSeed, restoreMathRandom } from '../sim/lib/SeededRNG.js';
import { journeyBattleScene } from './harness/JourneyBattleScene.js';
import { JourneyStorage, RunDriver } from './harness/RunDriver.js';
import { loadGameData } from './testData.js';

const data = loadGameData();
const named = (list, name) => structuredClone(list.find((entry) => entry.name === name));
afterEach(() => {
  restoreMathRandom();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const startRun = (runSeed = 7, difficultyId = 'normal') => {
  const run = new RunManager(data);
  run.startRun({ runSeed, difficultyId, applyBlessingsAtStart: false });
  return run;
};
const TILE = { col: 2, row: 2 };
/** A run's roster on the map, its first unit on a village of `kind`, and the visit. */
function visit(kind, { act = 'act1', wares, run = startRun(), change = () => {} } = {}) {
  const tile = { ...TILE, ...(kind ? { kind, uid: 'itm_village_t' } : {}), ...(wares ? { wares } : {}) }; // prettier-ignore
  const units = structuredClone(run.roster);
  for (const u of units) u.weapon = u.inventory.find((w) => w.name === u.weapon?.name) || null;
  const [unit] = units;
  Object.assign(unit, TILE);
  change({ run, units, unit });
  const state = createVillageState(tile);
  const ctx = { act, run, units, catalogs: data };
  const note = villageWaitNote(tile, unit, ctx);
  const facts = settleVillageVisit(state, tile, unit, ctx);
  const message = facts && villageVisitMessage(facts, { unitName: unit.name });
  return { run, units, unit, state, tile, ctx, note, facts, message };
}

describe('the stop and its map', () => {
  const params = (battleSeed, villageKind) => ({
    act: 'act2',
    objective: 'rout',
    deployCount: 5,
    difficultyId: 'normal',
    row: 3,
    battleSeed,
    hasVillage: true,
    ...(villageKind ? { villageKind } : {}),
  });

  it('a kind changes nothing of the map but the village’s own words', () => {
    for (let seed = 1; seed <= 12; seed++) {
      const plain = generateSeededBattle(params(seed), data, seed);
      for (const kind of VILLAGE_KINDS) {
        const signed = generateSeededBattle(params(seed, kind), data, seed);
        expect(validateBattleConfig(signed, data)).toEqual([]);
        if (!plain.villageTile) continue;
        const { kind: given, wares = [], uid, ...tile } = signed.villageTile;
        expect({ ...signed, villageTile: tile }).toEqual(plain);
        expect([given, typeof uid]).toEqual([kind, 'string']);
        const type = { scholar: 'Scroll', hunter: 'Accessory' }[kind];
        expect(wares).toHaveLength(type ? 8 : 0);
        for (const name of wares)
          expect([...data.weapons, ...data.accessories].find((i) => i.name === name).type).toBe(
            type,
          );
      }
    }
  });

  it('each kind and the plain village come up about as often, without the battle’s dice', () => {
    const dice = vi.spyOn(Math, 'random');
    const seen = {};
    for (let seed = 1; seed <= 2000; seed++) {
      const kind = String(villageKindFor(seed * 7919));
      seen[kind] = (seen[kind] || 0) + 1;
    }
    expect(dice).not.toHaveBeenCalled();
    expect(Object.keys(seen).sort()).toEqual(['healer', 'hunter', 'null', 'scholar', 'smith']);
    for (const count of Object.values(seen)) expect(Math.abs(count - 400)).toBeLessThan(80);
  });

  it('only a stop with a village has a kind, and never a chest or a shop beside it', () => {
    let signed = 0;
    for (let seed = 1; seed <= 25; seed++) {
      for (const { battleParams: b } of startRun(seed * 31).nodeMap.nodes) {
        if (!b?.villageKind) continue;
        signed++;
        expect([b.hasVillage, b.hasChest, b.hasHiddenShop]).toEqual([true, undefined, undefined]);
      }
    }
    expect(signed).toBeGreaterThan(5);
  });

  it('the loot tables name real scrolls and accessories, and a wrong one is caught', () => {
    expect(validateVillageGifts(data)).toEqual([]);
    const lootTables = structuredClone(data.lootTables);
    lootTables.act1.villageGifts.scholar = [{ items: ['Iron Sword'] }];
    expect(validateVillageGifts({ ...data, lootTables })).toHaveLength(1);
  });

  it('Act I’s scholar sells for less than a skill scroll', () => {
    for (const name of data.lootTables.act1.villageGifts.scholar.flatMap((l) => l.items)) {
      const scroll = named(data.weapons, name);
      expect([name, Boolean(scroll.teachesWeaponArtId), scroll.price]).toEqual([name, true, 1200]);
    }
  });
});

describe('the visit', () => {
  beforeEach(() => installSeed(3));

  it('plain: the act’s gold and a consumable, as it always was', () => {
    const { facts, note, run, state } = visit(null, { act: 'act2' });
    expect(note).toBe('Visits village');
    expect(facts).toMatchObject({ kind: null, gold: VILLAGE_GOLD_BY_ACT.act2, destination: 'convoy' }); // prettier-ignore
    expect(run.convoy.consumables.map((c) => c.name)).toEqual([facts.item.name]);
    expect(state.status).toBe('visited');
  });

  it('smith: the weapon in hand gains 1 Might for nothing, and keeps its price', () => {
    const { facts, note, unit, message } = visit('smith');
    expect(note).toBe('Free +1 Might');
    expect(unit.weapon).toMatchObject({ name: 'Iron Sword +1', might: 6, price: named(data.weapons, 'Iron Sword').price }); // prettier-ignore
    expect([facts.gold, facts.item]).toEqual([0, null]);
    expect(message).toBe(`Village saved! ${unit.name}’s Iron Sword forged: +1 Might`);
  });

  it('smith: the next weapon when the one in hand is at its limit, the gold when none can', () => {
    const full = ({ unit }) => {
      unit.weapon._forgeLevel = 5;
      unit.weapon._forgeBonuses = { might: 5, crit: 0, hit: 0, weight: 0 };
      unit.weapon._forgeHistory = Array.from({ length: 5 }, () => ({ stat: 'might', cost: 0 }));
    };
    const spare = visit('smith', {
      change(all) {
        full(all);
        all.unit.inventory = [all.unit.weapon, named(data.weapons, 'Steel Sword')];
      },
    });
    expect(spare.note).toBe('Forges Steel Sword');
    expect(spare.facts.forged.weapon.name).toBe('Steel Sword +1');

    const none = visit('smith', {
      act: 'act3',
      change(all) {
        full(all);
        all.unit.inventory = [all.unit.weapon];
      },
    });
    expect(none.note).toBe('Takes 500 gold');
    expect(none.facts).toMatchObject({ gold: 500, forged: null, item: null });
    expect(none.message).toBe('Village saved! +500g');
  });

  it('scholar: the first scroll the army can use and lacks', () => {
    // Edric wields swords; nobody at the start wields an axe, and Guard is already in the bag.
    const run = startRun();
    run.scrolls.push(named(data.weapons, 'Guard Scroll'));
    const { facts, note, message } = visit('scholar', {
      run,
      wares: ['Smash Scroll', 'Guard Scroll', 'Precise Cut Scroll', 'Umbra Scroll'],
    });
    expect(note).toBe('New scroll');
    expect(facts).toMatchObject({ gold: 0, destination: 'scrolls', item: { name: 'Precise Cut Scroll', uid: 'itm_village_t' } }); // prettier-ignore
    expect(run.scrolls.map((s) => s.name)).toEqual(['Guard Scroll', 'Precise Cut Scroll']);
    expect(message).toBe('Village saved! Precise Cut Scroll');
  });

  it('scholar: a skill everyone knows gives way to the next', () => {
    const { facts } = visit('scholar', {
      wares: ['Guard Scroll', 'Umbra Scroll'],
      change({ run, units }) {
        for (const u of [...units, ...run.roster]) u.skills = [...(u.skills || []), 'guard'];
      },
    });
    expect(facts.item.name).toBe('Umbra Scroll');
  });

  it('hunter: an accessory the army lacks, in hand or in the pool', () => {
    const run = startRun();
    run.accessories.push(named(data.accessories, 'Shield Ring'));
    run.roster[1].accessory = named(data.accessories, 'Forest Charm');
    const { facts, note } = visit('hunter', {
      run,
      wares: ['Shield Ring', 'Forest Charm', 'Soothing Stone'],
    });
    expect(note).toBe('New accessory');
    expect(facts.item.name).toBe('Soothing Stone');
    expect(run.accessories.map((a) => a.name)).toEqual(['Shield Ring', 'Soothing Stone']);
  });

  it('healer: the living to full HP, never the fallen or the Wounded, and supplies', () => {
    const { facts, note, units, run, message } = visit('healer', {
      change({ units: all }) {
        all.splice(2, Infinity, structuredClone(all[0]), structuredClone(all[0]));
        all[0].currentHP = 3;
        all[2].currentHP = 0;
        all[3].currentHP = 4;
        all[3]._conditions = [{ id: 'wounded', turnsRemaining: 2 }];
      },
    });
    expect(note).toBe('Heals the army');
    expect(units.map((u) => u.currentHP)).toEqual([units[0].stats.HP, units[1].stats.HP, 0, 4]);
    expect(facts.healed).toEqual([units[0]]);
    expect(run.convoy.consumables).toHaveLength(1);
    expect(message).toBe(`Village saved! The army is healed, ${facts.item.name} sent to convoy`);
  });

  it('gives once', () => {
    const first = visit('smith');
    expect(settleVillageVisit(first.state, first.tile, first.unit, first.ctx)).toBeNull();
    expect(first.unit.weapon.might).toBe(6);
  });

  it('a renamed item’s name is carried along in a saved map', () => {
    const saved = { villageTile: { kind: 'hunter', wares: ['Vulnerary', 'Shield Ring'] } };
    migrateSavedItemNames(saved, data);
    expect(saved.villageTile.wares).toEqual(['Poultice', 'Shield Ring']);
  });
});

describe('the injury', () => {
  const injured = () => {
    const run = startRun();
    run.ensureUnitUids();
    const [unit] = run.roster;
    addBurden(run, 'wounded', { unitUid: unit.unitUid, unitName: unit.name, stat: 'STR', value: -2, battles: 4 }); // prettier-ignore
    return run;
  };
  const win = (run, options) => {
    run.completeBattle(structuredClone(run.roster), run.nodeMap.startNodeId, 0, options);
    return [run.burdens.map((b) => b.id), settlementLines(run.lastBurdenSettlement)];
  };

  it('ends with the victory of a battle whose healer was reached, and the band says so', () => {
    expect(win(injured(), {})).toEqual([['wounded'], []]);
    expect(win(injured(), { mendsInjury: true })).toEqual([[], ["Edric's lingering injury mends"]]);
  });

  it('needs the healer, and the visit', () => {
    const at = (status, kind) => healerVisited({ status }, { ...TILE, kind });
    expect([at('visited', 'healer'), at('intact', 'healer'), at('razed', 'healer'), at('visited', 'smith')]).toEqual([true, false, false, false]); // prettier-ignore
  });
});

describe('the words', () => {
  it('the tile says who lives there and what they give; a plain one keeps its own', () => {
    const village = data.terrain[TERRAIN.Village];
    const seen = (tile) => terrainAsSeen({ battleConfig: { villageTile: tile } }, village);
    expect(seen({ ...TILE })).toBe(village);
    for (const kind of VILLAGE_KINDS) {
      const { special } = seen({ ...TILE, kind });
      expect(special).toContain(`The ${kind} `);
      expect(special).not.toContain('gold');
    }
  });

  it('the side objective names it', () => {
    const tile = { ...TILE, kind: 'smith' };
    const scene = { battleConfig: { villageTile: tile }, _villageState: createVillageState(tile) };
    expect(villageTitle(tile)).toBe('Smith village');
    expect(secondaryObjectiveStatus(sideObjectiveInputs(scene))[0].text).toBe(
      'Smith village intact',
    );
  });
});

describe('through the save and a rewind', () => {
  function battle(kind, wares) {
    const storage = new JourneyStorage();
    vi.stubGlobal('localStorage', storage);
    installSeed(42);
    pickers.length = 0;
    const driver = new RunDriver(storage, { seed: 42 });
    const { run } = driver;
    run.visionChargesRemaining = 3;
    run.beginBattleInProgress(run.nodeMap.nodes[0].id, { battleParams: {} });
    const scene = journeyBattleScene(run, driver.data);
    const template = run.roster.find((u) => u.weapon?.type === 'Sword');
    const make = (name, col, row, extra = {}) => {
      const unit = { ...structuredClone(template), name, col, row, hasActed: false, faction: 'player', skills: [], consumables: [], ...extra }; // prettier-ignore
      delete unit.battleEntityId;
      unit.weapon = unit.inventory.find((w) => w.type === 'Sword');
      return unit;
    };
    scene.playerUnits = [make('Guest', 1, 1, { isCommander: true }), make('Friend', 2, 1)];
    scene.playerUnits[1].currentHP = 5;
    scene.enemyUnits = [make('Bandit', 3, 3, { faction: 'enemy' })];
    for (const u of [...scene.playerUnits, ...scene.enemyUnits]) scene.addUnitGraphic(u);
    scene._battleCommanderId = scene.playerUnits[0].battleEntityId;
    Object.assign(scene.grid, { fogEnabled: false, getMoveCost: () => 1 });
    const villageTile = { col: 1, row: 1, kind, uid: 'itm_village_t', ...(wares ? { wares } : {}) };
    scene.battleConfig = { villageTile };
    scene._villageState = createVillageState(villageTile);
    scene.showBriefBanner = vi.fn();
    scene._villageController = new VillageController(scene);
    scene._visionController = new VisionRewindController(scene, run);
    vi.spyOn(scene._visionController, 'playRewindEffect').mockImplementation(() => {});
    scene.captureVisionSnapshot();
    scene._timelineBoundary = 'turn_start';
    expect(scene._captureSuspendCheckpoint({ session: scene._battleSession })).toBe(true);
    return { scene, run, storage, driver, villageTile };
  }
  const holdings = (scene, run) => ({
    village: scene._villageState.status,
    might: scene.playerUnits[0].weapon.might,
    hp: scene.playerUnits[1].currentHP,
    found: [...run.scrolls, ...run.accessories].map((i) => i.name),
    supplies: run.convoy.consumables.length,
  });
  function resume({ storage, driver, villageTile }) {
    const saved = JSON.parse(storage.getItem('emblem_rogue_slot_1_run'));
    const { checkpoint } = saved.battleInProgress;
    const run = RunManager.fromJSON(saved, driver.data);
    const scene = journeyBattleScene(run, driver.data);
    Object.assign(scene, { _battleSession: 1, scene: { isActive: () => true } });
    scene._addConditionIcon = () => {};
    scene.battleConfig = { villageTile };
    const suspend = new BattleSuspendController(scene);
    suspend.applyUnits(checkpoint);
    scene.turnManager = new TurnManager({ onPhaseChange: () => {}, checkBattleEnd: () => false });
    scene.turnManager.init(scene.playerUnits, scene.enemyUnits, scene.npcUnits);
    suspend.finalizeResume(checkpoint);
    return holdings(scene, run);
  }

  it.each([
    ['smith', null, (b) => ({ might: b.might + 1 })],
    ['scholar', ['Precise Cut Scroll'], () => ({ found: ['Precise Cut Scroll'] })],
    ['hunter', ['Shield Ring'], () => ({ found: ['Shield Ring'] })],
    ['healer', null, (b, full) => ({ hp: full, supplies: 1 })],
  ])('%s: kept by a resume, taken back whole by a rewind', async (kind, wares, gain) => {
    const fixture = battle(kind, wares);
    const { scene, run } = fixture;
    const before = holdings(scene, run);
    const after = { ...before, village: 'visited', ...gain(before, scene.playerUnits[1].stats.HP) };
    await scene.finishUnitAction(scene.playerUnits[0], { session: scene._battleSession });
    expect(holdings(scene, run)).toEqual(after);
    expect(resume(fixture)).toEqual(after);

    scene._visionController.openRewind();
    const { rows } = pickers.at(-1).options.listing;
    const row = rows.find((r) => /Guest/.test(r.title));
    expect(
      row,
      rows.map((r) => r.title),
    ).toBeTruthy();
    pickers.at(-1).options.onConfirm(row.id);
    expect(holdings(scene, run)).toEqual(before);
  });
});
