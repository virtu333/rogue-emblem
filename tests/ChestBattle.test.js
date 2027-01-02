// A treasure chest in the battle scene (src/ui/ChestController.js): the unit menu's rows, one
// action for each way in, and its item across the save, a resume and a Vision rewind. Spec
// docs/specs/chests.md: "the item is in exactly one place, always". Each test reads every place
// it can be by its uid: the units' bags, the convoy, the army's accessories and scrolls.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import './harness/JourneyTestSetup.js';

const pickers = vi.hoisted(() => []);
vi.mock('../src/ui/VisionRewindPicker.js', () => ({
  VisionRewindPicker: class {
    constructor(scene, options) {
      this.options = options;
      pickers.push(this);
    }
    destroy() {}
  },
}));

import { RunDriver, JourneyStorage } from './harness/RunDriver.js';
import { journeyBattleScene } from './harness/JourneyBattleScene.js';
import { CHEST_HINT, ChestController } from '../src/ui/ChestController.js';
import { showContextualHint } from '../src/ui/HintDisplay.js';
import { VisionRewindController } from '../src/ui/VisionRewindController.js';
import { BattleSuspendController } from '../src/ui/BattleSuspendController.js';
import { TurnManager } from '../src/engine/TurnManager.js';
import { RunManager } from '../src/engine/RunManager.js';
import { battleEntryRevertPatch } from '../src/engine/RunSaves.js';
import { createChestState } from '../src/engine/ChestSystem.js';
import { TERRAIN } from '../src/utils/constants.js';
import { installSeed, restoreMathRandom } from '../sim/lib/SeededRNG.js';

const UID = 'itm_chest_test';
let storage;
beforeEach(() => {
  pickers.length = 0;
  storage = new JourneyStorage();
  vi.stubGlobal('localStorage', storage);
  installSeed(42);
});
afterEach(() => {
  restoreMathRandom();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

/** A Fighter (0,1) and a Thief (2,1) either side of the chest (1,1); a foe far off. */
function fixture({ reward = 'Poultice', full = false } = {}) {
  const driver = new RunDriver(storage, { seed: 42 });
  const { run } = driver;
  run.visionChargesRemaining = 3;
  const chest = { col: 1, row: 1, under: TERRAIN.Sand, rewards: [reward], uid: UID };
  run.beginBattleInProgress(run.nodeMap.nodes[0].id, { battleParams: {} });
  const scene = journeyBattleScene(run, driver.data);
  const template = run.roster.find((u) => u.weapon);
  const make = (name, col, row, extra = {}) => {
    const unit = { ...structuredClone(template), name, col, row, hasActed: false, faction: 'player', skills: [], consumables: [], ...extra }; // prettier-ignore
    delete unit.battleEntityId;
    unit.weapon = unit.inventory.find((w) => w.type === template.weapon.type) || null;
    return unit;
  };
  const fighter = make('Fighter', 0, 1, { isCommander: true });
  const nyx = make('Nyx', 2, 1, { skills: ['steal'] });
  scene.playerUnits = [fighter, nyx];
  scene.enemyUnits = [make('Bandit', 3, 3, { faction: 'enemy' })];
  for (const unit of [...scene.playerUnits, ...scene.enemyUnits]) scene.addUnitGraphic(unit);
  scene._battleCommanderId = fighter.battleEntityId;
  Object.assign(scene.grid, { fogEnabled: false, getMoveCost: () => 1 });
  scene.grid.mapLayout[1][1] = TERRAIN.Chest;
  scene.battleConfig = { chest };
  scene.getUnitAt = (col, row) =>
    [...scene.playerUnits, ...scene.enemyUnits].find((u) => u.col === col && u.row === row) || null;
  scene._chestState = createChestState(chest);
  scene.showBriefBanner = vi.fn();
  scene._chestCtrl = new ChestController(scene);
  if (full) {
    const filler = driver.data.consumables.find((c) => c.name === 'Herb');
    for (const unit of scene.playerUnits)
      unit.consumables = [0, 1, 2].map((i) => ({ ...structuredClone(filler), uid: `itm_${unit.name}${i}` })); // prettier-ignore
    while (run.addToConvoy(structuredClone(filler)));
  }
  scene._visionController = new VisionRewindController(scene, run);
  vi.spyOn(scene._visionController, 'playRewindEffect').mockImplementation(() => {});
  scene.captureVisionSnapshot();
  scene._timelineBoundary = 'turn_start';
  expect(scene._captureSuspendCheckpoint({ session: scene._battleSession })).toBe(true);
  return { driver, scene, run, fighter, nyx, chest };
}

const rowsOf = (scene, unit) => scene._chestCtrl.commandsFor(unit);
const places = (scene, run) => {
  const found = [];
  const note = (where, items) => {
    for (const item of items || []) if (item?.uid === UID) found.push(where);
  };
  for (const u of scene.playerUnits) {
    note(`${u.name}.bag`, u.consumables);
    note(`${u.name}.bag`, u.inventory);
  }
  note('convoy', run.convoy.consumables);
  note('convoy', run.convoy.weapons);
  note('accessories', run.accessories);
  note('scrolls', run.scrolls);
  return found;
};
const savedRun = () => JSON.parse(storage.getItem('emblem_rogue_slot_1_run'));

function resume({ driver, chest }) {
  const saved = savedRun();
  const { checkpoint } = saved.battleInProgress;
  const run = RunManager.fromJSON(saved, driver.data);
  const scene = journeyBattleScene(run, driver.data);
  scene._battleSession = 1;
  scene.scene = { isActive: () => true };
  scene._addConditionIcon = () => {};
  scene.battleConfig = { chest };
  const suspend = new BattleSuspendController(scene);
  suspend.applyUnits(checkpoint);
  scene.turnManager = new TurnManager({ onPhaseChange: () => {}, checkBattleEnd: () => false });
  scene.turnManager.init(scene.playerUnits, scene.enemyUnits, scene.npcUnits);
  suspend.finalizeResume(checkpoint);
  return { scene, run };
}

async function act(scene, unit, id) {
  const row = rowsOf(scene, unit).find((r) => r.id === id);
  expect(row, `${unit.name}: ${id}`).toBeTruthy();
  expect(await row.run()).toBe(true);
  scene.battleState = 'PLAYER_IDLE';
}
/** Walk there and end the action (the walk itself is the grid's, tests/ChestSystem.test.js). */
function endOn(scene, unit, col, row) {
  Object.assign(unit, { col, row, hasMoved: true });
  scene.selectedUnit = unit;
  scene.finishUnitAction(unit, { session: scene._battleSession });
  scene.battleState = 'PLAYER_IDLE';
}
const rewindTo = (scene, title) => {
  pickers.length = 0;
  scene._visionController.openRewind();
  const { rows } = pickers.at(-1).options.listing;
  const row = rows.find((r) => r.title === title);
  expect(
    row,
    rows.map((r) => r.title),
  ).toBeTruthy();
  pickers.at(-1).options.onConfirm(row.id);
  scene.battleState = 'PLAYER_IDLE';
};

describe('the note that explains a chest', () => {
  it('is asked for on a map with one, and not again on a resume', () => {
    const { scene } = fixture();
    showContextualHint.mockClear();
    scene._chestCtrl.create();
    expect(showContextualHint).toHaveBeenCalledExactlyOnceWith(scene, 'battle_chest', CHEST_HINT);
    // Both steps: breaking it, then picking up what was inside.
    expect(CHEST_HINT).toMatch(/Break it.*end an action on its tile/);
    scene._resumeCheckpoint = {};
    scene._chestCtrl.create();
    expect(showContextualHint).toHaveBeenCalledOnce();
  });
});

describe('the unit menu', () => {
  it('offers Break beside the chest, and Steal only to a Steal unit standing on it', () => {
    const { scene, fighter, nyx } = fixture();
    expect(rowsOf(scene, fighter).map((r) => r.label)).toEqual(['Break Chest']);
    expect(rowsOf(scene, nyx).map((r) => r.label)).toEqual(['Break Chest']);
    nyx.col = 1;
    expect(rowsOf(scene, nyx).map((r) => r.label)).toEqual(['Steal: Chest']);
    // A unit standing on the chest keeps it from being broken under it.
    expect(rowsOf(scene, fighter)).toEqual([]);
  });

  it('greys Steal, and warns under Wait, when nobody has room', () => {
    const { scene, nyx } = fixture({ full: true });
    nyx.col = 1;
    expect(rowsOf(scene, nyx)[0]).toMatchObject({ blocked: 'Bag and convoy full' });
    scene._chestState.status = 'open';
    expect(scene._chestCtrl.getWaitNote(nyx)).toBe('Bag and convoy full');
    endOn(scene, nyx, 1, 1);
    expect(scene._chestState.status).toBe('open');
  });
});

describe('breaking it', () => {
  it('spends the action, gives the ground back, and the next unit to stop there takes the item', async () => {
    const f = fixture();
    const { scene, run, fighter, nyx } = f;
    await act(scene, fighter, 'breakChest');
    expect(fighter.hasActed).toBe(true);
    expect(scene._chestState.status).toBe('open');
    expect(scene.grid.mapLayout[1][1]).toBe(TERRAIN.Sand);
    expect(places(scene, run)).toEqual([]);
    // The item is not theirs yet, and the game says what is left to do.
    expect(scene.showBriefBanner.mock.calls.at(-1)[0]).toMatch(/End an action on its tile/);

    expect(scene._chestCtrl.getWaitNote({ ...nyx, col: 1 })).toBe('Takes the item');
    endOn(scene, nyx, 1, 1);
    expect(places(scene, run)).toEqual(['Nyx.bag']);
    expect(scene._chestState.status).toBe('taken');
    expect(scene.showBriefBanner.mock.calls.at(-1)[0]).toBe('Chest: Poultice');

    // The save made by that action already holds the item, and no second one can be had.
    const back = resume(f);
    expect(places(back.scene, back.run)).toEqual(['Nyx.bag']);
    expect(back.scene._chestState.status).toBe('taken');
    expect(back.scene.grid.mapLayout[1][1]).toBe(TERRAIN.Sand);
  });

  it('a resume between the two steps finds it broken, with the item still there', async () => {
    const f = fixture();
    await act(f.scene, f.fighter, 'breakChest');
    const back = resume(f);
    expect(back.scene._chestState).toEqual({ col: 1, row: 1, status: 'open' });
    expect(back.scene.grid.mapLayout[1][1]).toBe(TERRAIN.Sand);
    expect(places(back.scene, back.run)).toEqual([]);
  });

  it('a rewind closes it again and takes the item back, and it can be opened once more', async () => {
    const f = fixture();
    const { scene, run } = f;
    await act(scene, f.fighter, 'breakChest');
    endOn(scene, f.nyx, 1, 1);
    rewindTo(scene, 'Before Fighter’s chest');
    expect(scene._chestState.status).toBe('closed');
    expect(scene.grid.mapLayout[1][1]).toBe(TERRAIN.Chest);
    expect(places(scene, run)).toEqual([]);
    const fighter = scene.playerUnits.find((u) => u.name === 'Fighter');
    await act(scene, fighter, 'breakChest');
    const nyx = scene.playerUnits.find((u) => u.name === 'Nyx');
    endOn(scene, nyx, 1, 1);
    expect(places(scene, run)).toEqual(['Nyx.bag']);
  });
});

describe('stealing from it', () => {
  it('is one action: the item in the bag, the chest gone, across a resume and a rewind', async () => {
    const f = fixture();
    const { scene, run, nyx } = f;
    nyx.col = 1;
    await act(scene, nyx, 'stealChest');
    expect(nyx.hasActed).toBe(true);
    expect(scene._chestState.status).toBe('taken');
    expect(scene.grid.mapLayout[1][1]).toBe(TERRAIN.Sand);
    expect(places(scene, run)).toEqual(['Nyx.bag']);

    const back = resume(f);
    expect(places(back.scene, back.run)).toEqual(['Nyx.bag']);
    expect(back.scene._chestState.status).toBe('taken');

    rewindTo(scene, 'Before Nyx’s chest');
    expect(places(scene, run)).toEqual([]);
    expect(scene._chestState.status).toBe('closed');
    expect(scene.grid.mapLayout[1][1]).toBe(TERRAIN.Chest);
  });

  it('an accessory goes to the army, and a rewind takes it back from there', async () => {
    const f = fixture();
    const accessory = f.driver.data.accessories[0].name;
    f.scene.battleConfig.chest.rewards = [accessory];
    f.nyx.col = 1;
    await act(f.scene, f.nyx, 'stealChest');
    expect(places(f.scene, f.run)).toEqual(['accessories']);
    const back = resume(f);
    expect(places(back.scene, back.run)).toEqual(['accessories']);
    rewindTo(f.scene, 'Before Nyx’s chest');
    expect(places(f.scene, f.run)).toEqual([]);
  });

  it('a scroll goes to the army’s scrolls, full bags or not, and every way back takes it out', async () => {
    const f = fixture({ full: true });
    const { scene, run, nyx } = f;
    scene.battleConfig.chest.rewards = ['Guard Scroll'];
    nyx.col = 1;
    expect(rowsOf(scene, nyx)[0]).toMatchObject({ id: 'stealChest', blocked: null });
    await act(scene, nyx, 'stealChest');
    expect(places(scene, run)).toEqual(['scrolls']);
    expect(scene.showBriefBanner.mock.calls.at(-1)[0]).toBe(
      'Chest: Guard Scroll (with the army’s scrolls)',
    );
    const back = resume(f);
    expect(places(back.scene, back.run)).toEqual(['scrolls']);

    // "Continue from map" gives the whole battle back, in the run and in its save.
    const left = RunManager.fromJSON(savedRun(), f.driver.data);
    left.revertBattleInProgressToEntry();
    expect(left.scrolls.filter((s) => s.uid === UID)).toEqual([]);
    expect(battleEntryRevertPatch(savedRun().battleInProgress).scrolls).toEqual([]);

    rewindTo(scene, 'Before Nyx’s chest');
    expect(places(scene, run)).toEqual([]);
    expect(savedRun().scrolls.filter((s) => s.uid === UID)).toEqual([]);
    expect(scene._chestState.status).toBe('closed');
  });
});
