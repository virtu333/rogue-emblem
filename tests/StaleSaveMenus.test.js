// Save Slots and the save helpers in a tab that was left open while another tab used the
// slot. What the player's card or question showed is what they agreed to, and no more.
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('phaser', () => ({ default: { Scene: class {} } }));
vi.mock('../src/utils/SceneRouter.js', () => ({
  TRANSITION_REASONS: {},
  transitionToScene: vi.fn(async () => true),
}));
vi.mock('../src/utils/audioUnlock.js', () => ({ ensureAudioUnlocked: async () => {} }));
vi.mock('../src/ui/RunFlowMenus.js', () => ({
  slotMenu: () => ({ root: {}, render() {}, destroy() {} }),
  slotDialog: (_scene, title, _copy, actions) => ({
    title,
    press: (label) => actions.find(([text]) => text.startsWith(label))[1](),
    destroy() {},
  }),
}));

import { installFakeStorage } from './helpers/fakeStorage.js';
import { loadGameData } from './testData.js';
import { SlotPickerScene } from '../src/scenes/SlotPickerScene.js';
import { NodeMapScene } from '../src/scenes/NodeMapScene.js';
import { transitionToScene } from '../src/utils/SceneRouter.js';
import { MetaProgressionManager } from '../src/engine/MetaProgressionManager.js';
import { deleteSlot, getMetaKey, getRunKey, getSlotSummary } from '../src/engine/SlotManager.js';
import { onRunSuperseded } from '../src/engine/RunSaveOwnership.js';
import { RunManager, saveRun } from '../src/engine/RunManager.js';
import { saveServiceRun } from '../src/ui/serviceSave.js';

const gameData = loadGameData();
let store, scene, notice, clock;

const run = () => store.getItem(getRunKey(1));
const meta = () => store.getItem(getMetaKey(1));

/** Another tab's save, written straight to storage: this tab's modules know nothing of it. */
function otherTabSaves({ gold, valor = 150, id = 'other' }) {
  const rm = new RunManager(gameData);
  rm.startRun({ runSeed: 44 });
  rm.gold = gold;
  clock += 1000;
  store.setItem(
    getMetaKey(1),
    JSON.stringify({ runsStarted: 1, totalValor: valor, savedAt: clock }),
  );
  store.setItem(getRunKey(1), JSON.stringify({ ...rm.toJSON(), runRecordId: id, savedAt: clock }));
}

beforeEach(() => {
  store = installFakeStorage();
  clock = Date.now();
  notice = vi.fn();
  onRunSuperseded(notice);
  transitionToScene.mockClear();
  scene = new SlotPickerScene();
  scene.init({ gameData });
  scene.registry = new Map();
  scene.slotMenu = { root: {}, render: vi.fn() };
});

describe('Delete', () => {
  it.each([
    ['another run', { gold: 900, id: 'new' }],
    ['the same run, played on', { gold: 900 }],
  ])('keeps the slot when it now holds %s, and asks again', (_, next) => {
    otherTabSaves({ gold: 100 });
    scene.confirmDelete(1, getSlotSummary(1));
    otherTabSaves(next);
    const kept = [run(), meta()];
    scene.nativeDialog.press('Delete save');
    expect([run(), meta()]).toEqual(kept);
    expect(scene.nativeDialog.title).toBe('Slot 1 has changed');
    expect(scene.slotMenu.render).toHaveBeenCalled();
    // The card drawn anew shows this save: now Delete means this one.
    scene.confirmDelete(1, getSlotSummary(1));
    scene.nativeDialog.press('Delete save');
    expect([run(), meta()]).toEqual([null, null]);
  });

  it('does not even ask from a card that is already out of date', () => {
    otherTabSaves({ gold: 100 });
    const card = getSlotSummary(1);
    otherTabSaves({ gold: 900 });
    scene.confirmDelete(1, card);
    expect(scene.nativeDialog.title).toBe('Slot 1 has changed');
  });

  it('keeps upgrades earned elsewhere on a slot with no run', () => {
    store.setItem(getMetaKey(1), JSON.stringify({ runsStarted: 1, totalValor: 5 }));
    scene.confirmDelete(1, getSlotSummary(1));
    store.setItem(getMetaKey(1), JSON.stringify({ runsStarted: 1, totalValor: 500 }));
    scene.nativeDialog.press('Delete save');
    expect(JSON.parse(meta()).totalValor).toBe(500);
  });

  it('still deletes at once after the slot was opened and closed in this tab', async () => {
    otherTabSaves({ gold: 100 });
    const card = getSlotSummary(1);
    const saved = JSON.parse(run());
    saved.battleInProgress = { nodeId: 'x', checkpoint: {} };
    store.setItem(getRunKey(1), JSON.stringify(saved));
    await scene.selectSlot(1, getSlotSummary(1)); // stages the slot, then asks how to continue
    expect(scene.nativeDialog.title).toMatch(/^Battle/);
    scene.requestCancel({ allowExit: false });
    scene.confirmDelete(1, card);
    scene.nativeDialog.press('Delete save');
    expect([run(), meta()]).toEqual([null, null]);
  });

  it('never blames another tab for the credit an old save gets when it is opened', async () => {
    otherTabSaves({ gold: 100 });
    const saved = JSON.parse(run());
    saved.battleInProgress = { nodeId: 'x', checkpoint: {} };
    store.setItem(getRunKey(1), JSON.stringify(saved));
    // Bought before the prices fell: every upgrade at its first tier, no balance revision.
    // The act it cleared earns an achievement as it opens, and that write carries the credit.
    const purchasedUpgrades = Object.fromEntries(gameData.metaUpgrades.map(({ id }) => [id, 1]));
    store.setItem(
      getMetaKey(1),
      JSON.stringify({ ...JSON.parse(meta()), purchasedUpgrades, milestones: ['beatAct1'] }),
    );
    let card;
    scene.slotMenu.render = () => (card = getSlotSummary(1));
    scene.drawSlots();
    const before = card.valor;
    await scene.selectSlot(1, card);
    expect(getSlotSummary(1).valor).toBeGreaterThan(before); // the credit
    scene.requestCancel({ allowExit: false });
    scene.confirmDelete(1, card);
    scene.nativeDialog.press('Delete save');
    expect([run(), meta()]).toEqual([null, null]);
  });
});

describe('a card drawn empty', () => {
  it('opens nothing over a run begun since', async () => {
    const card = getSlotSummary(1);
    expect(card).toBeNull();
    otherTabSaves({ gold: 900 });
    const kept = run();
    await scene.selectSlot(1, card);
    expect(scene.nativeDialog.title).toBe('Slot 1 has changed');
    expect(transitionToScene).not.toHaveBeenCalled();
    expect(run()).toBe(kept);
  });

  it.each(['Skip', 'Play'])('its offer (%s) never replaces a run begun since', async (label) => {
    await scene.selectSlot(1, null);
    otherTabSaves({ gold: 900 });
    const kept = run();
    await scene.nativeDialog.press(label);
    expect(run()).toBe(kept);
    expect(transitionToScene).not.toHaveBeenCalled();
    expect(notice.mock.calls).toEqual([[{ runRemains: true, beginning: true }]]);
  });

  it.each(['Skip', 'Play'])('starts as ever when nothing changed (%s)', async (label) => {
    await scene.selectSlot(1, null);
    await scene.nativeDialog.press(label);
    expect(transitionToScene).toHaveBeenCalledOnce();
    const { runManager } = transitionToScene.mock.calls[0][2];
    expect(saveRun(runManager, null, 1).ok).toBe(true);
    expect(notice).not.toHaveBeenCalled();
  });
});

it('Continue from Map keeps the other run and opens no map', async () => {
  const rm = new RunManager(gameData);
  rm.startRun({ runSeed: 7 });
  rm.beginBattleInProgress(rm.getAvailableNodes()[0].id, {});
  saveRun(rm, null, 1);
  scene._showSuspendedBattleChoice(1, rm);
  otherTabSaves({ gold: 900 });
  const kept = run();
  const { title } = scene.nativeDialog;
  await scene.nativeDialog.press('Continue from Map');
  expect(title).toBe('Battle in progress');
  expect(run()).toBe(kept);
  expect(transitionToScene).not.toHaveBeenCalled();
  expect(notice).toHaveBeenCalledOnce();
  expect(scene.nativeDialog).toBeNull(); // the stop screen, not the question again
});

it.each(['map', 'service'])('a refused %s save writes no progress into a deleted slot', (where) => {
  const rm = new RunManager(gameData);
  rm.startRun({ runSeed: 7 });
  const progress = new MetaProgressionManager(gameData.metaUpgrades, getMetaKey(1));
  progress.addValor(123);
  const host = {
    gameData,
    runManager: rm,
    registry: new Map([
      ['meta', progress],
      ['activeSlot', 1],
    ]),
  };
  const save = () =>
    where === 'map' ? NodeMapScene.prototype.persistRunSave.call(host) : saveServiceRun(host);
  save();
  expect(run()).not.toBeNull();
  deleteSlot(1);
  rm.convoy.weapons.push({ name: 'Silver Sword' });
  save();
  expect([run(), meta()]).toEqual([null, null]);
});
