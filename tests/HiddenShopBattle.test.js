// The hidden shop in the battle scene (src/ui/HiddenShopController.js): looking costs nothing, a
// purchase is one action, and the gold, the item and the stall move together through the save, a
// resume and a Vision rewind (docs/specs/hidden-shop.md, "Saves").
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import './harness/JourneyTestSetup.js';

const { pickers, menus } = vi.hoisted(() => ({ pickers: [], menus: [] }));
vi.mock('../src/ui/VisionRewindPicker.js', () => ({
  VisionRewindPicker: class {
    constructor(scene, options) {
      this.options = options;
      pickers.push(this);
    }
    destroy() {}
  },
}));
vi.mock('../src/ui/HiddenShopMenu.js', () => ({
  HiddenShopMenu: class {
    constructor(controller, unit, { onClose }) {
      Object.assign(this, { controller, unit, onClose, offers: controller.offers() });
      this.destroy = vi.fn();
      menus.push(this);
    }
  },
}));

import { RunDriver, JourneyStorage } from './harness/RunDriver.js';
import { journeyBattleScene } from './harness/JourneyBattleScene.js';
import { HIDDEN_SHOP_HINT, HiddenShopController } from '../src/ui/HiddenShopController.js';
import { showContextualHint } from '../src/ui/HintDisplay.js';
import { VisionRewindController } from '../src/ui/VisionRewindController.js';
import { BattleSuspendController } from '../src/ui/BattleSuspendController.js';
import { TurnManager } from '../src/engine/TurnManager.js';
import { RunManager } from '../src/engine/RunManager.js';
import { recordVictoryFeats, runFeat } from '../src/engine/RunFeats.js';
import { installSeed, restoreMathRandom } from '../sim/lib/SeededRNG.js';

const STALL = { col: 1, row: 1, act: 'act1', uid: 'itm_stall_t', shelves: [{ wares: ['Power Ring'] }, { wares: ['Parrying Blade'] }, { wares: ['Guard Scroll'] }] }; // prettier-ignore
let storage;
beforeEach(() => {
  pickers.length = 0;
  menus.length = 0;
  storage = new JourneyStorage();
  vi.stubGlobal('localStorage', storage);
  installSeed(42);
});
afterEach(() => {
  restoreMathRandom();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

/** A Fighter on the stall (1,1), an ally beside it, a foe far off, and 2,000 gold. */
function fixture() {
  const driver = new RunDriver(storage, { seed: 42 });
  const { run } = driver;
  run.visionChargesRemaining = 3;
  run.gold = 2000;
  run.beginBattleInProgress(run.nodeMap.nodes[0].id, { battleParams: {} });
  const scene = journeyBattleScene(run, driver.data);
  const template = run.roster.find((u) => u.weapon);
  const make = (name, col, row, extra = {}) => {
    const unit = { ...structuredClone(template), name, col, row, hasActed: false, faction: 'player', skills: [], consumables: [], ...extra }; // prettier-ignore
    delete unit.battleEntityId;
    unit.weapon = unit.inventory.find((w) => w.type === template.weapon.type) || null;
    return unit;
  };
  const buyer = make('Buyer', 1, 1, { isCommander: true });
  const friend = make('Friend', 2, 1);
  scene.playerUnits = [buyer, friend];
  scene.enemyUnits = [make('Bandit', 3, 3, { faction: 'enemy' })];
  for (const unit of [...scene.playerUnits, ...scene.enemyUnits]) scene.addUnitGraphic(unit);
  scene._battleCommanderId = buyer.battleEntityId;
  Object.assign(scene.grid, { fogEnabled: false, getMoveCost: () => 1 });
  scene.battleConfig = { hiddenShop: STALL };
  scene._hiddenShopState = HiddenShopController.initialState(scene, STALL);
  scene.showBriefBanner = vi.fn();
  scene.cleanupTradeUI = function () {
    this.battleTradeMenu?.destroy();
    this.battleTradeMenu = null;
  };
  scene._hiddenShopCtrl = new HiddenShopController(scene);
  scene._visionController = new VisionRewindController(scene, run);
  vi.spyOn(scene._visionController, 'playRewindEffect').mockImplementation(() => {});
  scene.captureVisionSnapshot();
  scene._timelineBoundary = 'turn_start';
  expect(scene._captureSuspendCheckpoint({ session: scene._battleSession })).toBe(true);
  return { driver, scene, run, buyer, friend };
}
const savedRun = () => JSON.parse(storage.getItem('emblem_rogue_slot_1_run'));

function resume({ driver }) {
  const saved = savedRun();
  const { checkpoint } = saved.battleInProgress;
  const run = RunManager.fromJSON(saved, driver.data);
  const scene = journeyBattleScene(run, driver.data);
  scene._battleSession = 1;
  scene.scene = { isActive: () => true };
  scene._addConditionIcon = () => {};
  scene.battleConfig = { hiddenShop: STALL };
  const suspend = new BattleSuspendController(scene);
  suspend.applyUnits(checkpoint);
  scene.turnManager = new TurnManager({ onPhaseChange: () => {}, checkBattleEnd: () => false });
  scene.turnManager.init(scene.playerUnits, scene.enemyUnits, scene.npcUnits);
  suspend.finalizeResume(checkpoint);
  return { scene, run };
}
const holdings = (scene, run) => ({
  gold: run.gold,
  ring: run.accessories.filter((a) => a.uid === 'itm_stall_t_0').length,
  blade: [...scene.playerUnits.flatMap((u) => u.inventory), ...run.convoy.weapons].filter((w) => w.uid === 'itm_stall_t_1').length, // prettier-ignore
  scroll: run.scrolls.filter((s) => s.uid === 'itm_stall_t_2').length,
  stall: scene._hiddenShopState.status,
});
const NOTHING = { gold: 2000, ring: 0, blade: 0, scroll: 0, stall: 'open' };
async function buy(scene, unit, shelf) {
  scene._hiddenShopCtrl.open(unit);
  const offer = menus.at(-1).offers.find((o) => o.shelf === shelf);
  const done = await scene._hiddenShopCtrl.buy(unit, offer);
  scene.battleState = 'PLAYER_IDLE';
  return done;
}

describe('looking', () => {
  it('is offered to a player unit on the stall alone', () => {
    const { scene, buyer, friend } = fixture();
    expect(scene._hiddenShopCtrl.canOpen(buyer)).toBe(true);
    expect(scene._hiddenShopCtrl.canOpen(friend)).toBe(false);
    expect(scene._hiddenShopCtrl.canOpen({ ...buyer, faction: 'enemy' })).toBe(false);
  });

  it('costs nothing, and goes back to the unit’s menu', () => {
    const { scene, run, buyer } = fixture();
    scene.showActionMenu = vi.fn(() => (scene.battleState = 'UNIT_ACTION_MENU'));
    scene._hiddenShopCtrl.open(buyer);
    expect(scene.battleState).toBe('TRADING');
    menus[0].onClose();
    expect(menus[0].destroy).toHaveBeenCalled();
    expect(scene.showActionMenu).toHaveBeenCalledWith(buyer);
    expect(buyer.hasActed).toBe(false);
    expect(holdings(scene, run)).toEqual(NOTHING);
  });

  it('is explained once, on a map with a stall', () => {
    const { scene } = fixture();
    showContextualHint.mockClear();
    scene._hiddenShopCtrl.create();
    expect(showContextualHint).toHaveBeenCalledExactlyOnceWith(
      scene,
      'battle_hidden_shop',
      HIDDEN_SHOP_HINT,
    );
  });
});

describe('buying', () => {
  // Catalog prices 1,500, 1,500 and 2,500, a quarter off.
  it.each([
    [0, { gold: 875, ring: 1 }],
    [1, { gold: 875, blade: 1 }],
    [2, { gold: 125, scroll: 1 }],
  ])('shelf %i: one action, kept by a resume, given back by a rewind', async (shelf, has) => {
    const f = fixture();
    const { scene, run, buyer } = f;
    expect(await buy(scene, buyer, shelf)).toBe(true);
    const after = { ...NOTHING, ...has, stall: 'sold' };
    expect(buyer.hasActed).toBe(true);
    expect(holdings(scene, run)).toEqual(after);
    expect(scene._hiddenShopCtrl.canOpen({ ...buyer, hasActed: false })).toBe(false);

    const back = resume(f);
    expect(holdings(back.scene, back.run)).toEqual(after);

    // "Continue from map" gives the battle back whole.
    const left = RunManager.fromJSON(savedRun(), f.driver.data);
    left.revertBattleInProgressToEntry();
    expect([left.gold, left.accessories.length, left.scrolls.length]).toEqual([2000, 0, 0]);

    scene._visionController.openRewind();
    const { rows } = pickers.at(-1).options.listing;
    const row = rows.find((r) => r.title === 'Before Buyer’s purchase');
    expect(
      row,
      rows.map((r) => r.title),
    ).toBeTruthy();
    pickers.at(-1).options.onConfirm(row.id);
    expect(holdings(scene, run)).toEqual(NOTHING);
    // And it can be bought again, a one-per-run weapon too.
    const again = scene.playerUnits.find((u) => u.name === 'Buyer');
    expect(await buy(scene, again, shelf)).toBe(true);
    expect(holdings(scene, run)).toEqual(after);
  });

  it('a purchase the purse no longer covers changes nothing', async () => {
    const { scene, run, buyer } = fixture();
    scene.showActionMenu = vi.fn();
    scene._hiddenShopCtrl.open(buyer);
    const offer = menus[0].offers[2];
    run.gold = 100;
    expect(await scene._hiddenShopCtrl.buy(buyer, offer)).toBe(false);
    expect(holdings(scene, run)).toEqual({ ...NOTHING, gold: 100 });
    expect(buyer.hasActed).toBe(false);
    expect(scene.showActionMenu).toHaveBeenCalledWith(buyer);
  });
});

it('a won battle’s purchase counts as a shop’s (Self-Reliant)', () => {
  const run = {};
  recordVictoryFeats(run, {});
  expect(runFeat(run, 'shopBuys')).toBe(0);
  recordVictoryFeats(run, { fieldBuys: 1 });
  expect(runFeat(run, 'shopBuys')).toBe(1);
});
